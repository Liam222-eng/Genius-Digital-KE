import crypto from 'node:crypto';
import { COMPARE_AND_SET_EX_LUA, RELEASE_LOCK_LUA } from './redis-store.mjs';

export const OTP_TTL_SEC = 5 * 60; // 5 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SEC = 60;

function generateSixDigitOtp() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

function hashOtpCode({ secret, uid, sid, salt, code }) {
  return crypto
    .createHmac('sha256', secret)
    .update(`gd-admin-otp-v1:${uid}:${sid}:${salt}:${code}`)
    .digest('hex');
}

function constantTimeHexEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Redis-backed single-use Email OTP challenge manager.
 * - Binds every challenge to both Firebase `uid` and Step 1 session `sid`.
 * - Stores only a keyed HMAC hash with a random per-challenge salt.
 * - Uses atomic Redis locks + compare-and-set so concurrent verify requests cannot race or double-spend.
 * - Never returns or logs raw OTP codes.
 */
export function createOtpStore({ redis, getSigningSecret, nowFn = () => Date.now() }) {
  const challengeKey = (uid, sid) => `gd:otp:challenge:${uid}:${sid}`;
  const cooldownKey = (uid) => `gd:otp:cooldown:${uid}`;
  const lockKey = (uid, sid) => `gd:otp:lock:${uid}:${sid}`;

  async function acquireLock(uid, sid) {
    const token = crypto.randomBytes(12).toString('hex');
    const res = await redis.exec(['SET', lockKey(uid, sid), token, 'NX', 'PX', 5000]);
    if (res !== 'OK') return null;
    return token;
  }

  async function releaseLock(uid, sid, token) {
    if (!token) return;
    try {
      await redis.evalScript(RELEASE_LOCK_LUA, [lockKey(uid, sid)], [token]);
    } catch {
      // Lock auto-expires after 5s
    }
  }

  async function createChallenge({ uid, sid, email }) {
    const secret = getSigningSecret();
    if (!secret) {
      return {
        ok: false,
        status: 503,
        code: 'config-error',
        error: 'Server session configuration is incomplete.',
      };
    }

    const cKey = challengeKey(uid, sid);
    const cdKey = cooldownKey(uid);

    // Atomically reserve the 60-second resend cooldown for this verified administrator
    let cooldownClaimed = false;
    try {
      const claim = await redis.exec(['SET', cdKey, '1', 'NX', 'EX', OTP_RESEND_COOLDOWN_SEC]);
      if (claim !== 'OK') {
        const ttl = await redis.exec(['TTL', cdKey]);
        const retryAfterSec = Math.max(1, Number(ttl) > 0 ? Number(ttl) : OTP_RESEND_COOLDOWN_SEC);
        return {
          ok: false,
          status: 429,
          code: 'cooldown',
          retryAfterSec,
          error: `Please wait ${retryAfterSec} seconds before requesting another verification code.`,
        };
      }
      cooldownClaimed = true;
    } catch {
      return {
        ok: false,
        status: 503,
        code: 'storage-unavailable',
        error: 'Verification storage is temporarily unavailable. Please try again shortly.',
      };
    }

    const now = nowFn();
    const code = generateSixDigitOtp();
    const salt = crypto.randomBytes(16).toString('hex');
    const challengeId = crypto.randomBytes(12).toString('hex');
    const emailHash = crypto
      .createHmac('sha256', secret)
      .update(String(email || '').trim().toLowerCase())
      .digest('hex')
      .slice(0, 32);
    const hash = hashOtpCode({ secret, uid, sid, salt, code });
    const record = {
      challengeId,
      hash,
      salt,
      emailHash,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      createdAt: now,
      expiresAt: now + OTP_TTL_SEC * 1000,
    };

    try {
      await redis.exec(['SET', cKey, JSON.stringify(record), 'EX', OTP_TTL_SEC]);
    } catch {
      if (cooldownClaimed) {
        try {
          await redis.exec(['DEL', cdKey]);
        } catch {
          // Best-effort cleanup
        }
      }
      return {
        ok: false,
        status: 503,
        code: 'storage-unavailable',
        error: 'Verification storage is temporarily unavailable. Please try again shortly.',
      };
    }

    return {
      ok: true,
      code, // Returned ONLY to server caller for Resend email dispatch; never sent to HTTP client
      challengeId,
      expiresInSeconds: OTP_TTL_SEC,
      resendAfterSeconds: OTP_RESEND_COOLDOWN_SEC,
      rollback: async () => {
        try {
          await redis.exec(['DEL', cKey, cdKey]);
        } catch {
          // Best-effort cleanup if email delivery fails
        }
      },
    };
  }

  async function verifyChallenge({ uid, sid, email, code }) {
    const cleanCode = String(code || '').trim();
    if (!/^[0-9]{6}$/.test(cleanCode)) {
      return {
        ok: false,
        status: 400,
        code: 'invalid-format',
        error: 'Enter the 6-digit verification code from your email.',
      };
    }

    const secret = getSigningSecret();
    if (!secret) {
      return {
        ok: false,
        status: 503,
        code: 'config-error',
        error: 'Server session configuration is incomplete.',
      };
    }

    const cKey = challengeKey(uid, sid);
    let lockToken = null;
    try {
      lockToken = await acquireLock(uid, sid);
      if (!lockToken) {
        return {
          ok: false,
          status: 409,
          code: 'busy',
          error: 'Another verification attempt is in progress. Please wait a moment and try again.',
        };
      }

      const raw = await redis.exec(['GET', cKey]);
      if (!raw) {
        return {
          ok: false,
          status: 410,
          code: 'expired',
          error: 'Your verification code has expired or was already used. Request a new code.',
        };
      }

      let record;
      try {
        record = JSON.parse(raw);
      } catch {
        await redis.exec(['DEL', cKey]);
        return {
          ok: false,
          status: 410,
          code: 'expired',
          error: 'Verification challenge is no longer valid. Request a new code.',
        };
      }

      const now = nowFn();
      if (!record || typeof record.expiresAt !== 'number' || now >= record.expiresAt) {
        await redis.exec(['DEL', cKey]);
        return {
          ok: false,
          status: 410,
          code: 'expired',
          error: 'Your verification code has expired. Request a new code.',
        };
      }

      const expectedEmailHash = crypto
        .createHmac('sha256', secret)
        .update(String(email || '').trim().toLowerCase())
        .digest('hex')
        .slice(0, 32);
      if (!constantTimeHexEqual(record.emailHash, expectedEmailHash)) {
        await redis.exec(['DEL', cKey]);
        return {
          ok: false,
          status: 401,
          code: 'mismatch',
          error: 'This verification code does not match your signed-in Google account.',
        };
      }

      const maxAttempts = Number(record.maxAttempts) || OTP_MAX_ATTEMPTS;
      const attempts = Number(record.attempts) || 0;
      if (attempts >= maxAttempts) {
        await redis.exec(['DEL', cKey]);
        return {
          ok: false,
          status: 429,
          code: 'max-attempts',
          remainingAttempts: 0,
          error: 'Maximum incorrect attempts reached. Request a new verification code.',
        };
      }

      const candidateHash = hashOtpCode({
        secret,
        uid,
        sid,
        salt: record.salt,
        code: cleanCode,
      });

      if (constantTimeHexEqual(candidateHash, record.hash)) {
        // Atomic single-use consumption: delete immediately before returning success
        const deleted = await redis.exec(['DEL', cKey]);
        if (Number(deleted) !== 1) {
          return {
            ok: false,
            status: 410,
            code: 'expired',
            error: 'This verification code has already been used. Request a new code.',
          };
        }
        return {
          ok: true,
          challengeId: record.challengeId,
        };
      }

      const nextAttempts = attempts + 1;
      const remainingAttempts = Math.max(0, maxAttempts - nextAttempts);
      if (remainingAttempts <= 0) {
        await redis.exec(['DEL', cKey]);
        return {
          ok: false,
          status: 429,
          code: 'max-attempts',
          remainingAttempts: 0,
          error: 'Too many incorrect attempts. This code has been invalidated—request a new code.',
        };
      }

      const remainingTtlSec = Math.max(1, Math.ceil((record.expiresAt - now) / 1000));
      const updatedRaw = JSON.stringify({ ...record, attempts: nextAttempts });
      await redis.evalScript(COMPARE_AND_SET_EX_LUA, [cKey], [raw, updatedRaw, remainingTtlSec]);

      return {
        ok: false,
        status: 401,
        code: 'incorrect',
        remainingAttempts,
        error: `Incorrect verification code. ${remainingAttempts} ${
          remainingAttempts === 1 ? 'attempt' : 'attempts'
        } remaining.`,
      };
    } catch {
      return {
        ok: false,
        status: 503,
        code: 'storage-unavailable',
        error: 'Verification storage is temporarily unavailable. Please try again shortly.',
      };
    } finally {
      await releaseLock(uid, sid, lockToken);
    }
  }

  return {
    createChallenge,
    verifyChallenge,
  };
}
