import crypto from 'node:crypto';

const DEFAULT_TIMEOUT_MS = 5_000;

function isSafeRedisUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function hashRateLimitKey(raw, salt = 'gd-rl-v1') {
  return crypto
    .createHmac('sha256', salt)
    .update(String(raw || 'unknown'))
    .digest('hex')
    .slice(0, 32);
}

/**
 * Upstash Redis REST client supporting single commands and atomic Lua scripts.
 * Never logs credentials, tokens, or command payloads.
 */
export function createUpstashRedisClient(config = {}) {
  const rawUrl = String(config.url ?? process.env.UPSTASH_REDIS_REST_URL ?? '').trim();
  const token = String(config.token ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? '').trim();
  const fetchFn = typeof config.fetchFn === 'function' ? config.fetchFn : fetch;
  const baseUrl = rawUrl.replace(/\/+$/, '');
  const configured = Boolean(baseUrl && token && isSafeRedisUrl(baseUrl));

  async function exec(command) {
    if (!configured) {
      throw new Error('REDIS_NOT_CONFIGURED');
    }
    if (!Array.isArray(command) || command.length === 0) {
      throw new Error('REDIS_INVALID_COMMAND');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetchFn(baseUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(command),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`REDIS_HTTP_${res.status}`);
      }
      const data = await res.json();
      if (data && typeof data.error === 'string' && data.error) {
        throw new Error('REDIS_COMMAND_ERROR');
      }
      return data ? data.result : null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function evalScript(script, keys = [], args = []) {
    return exec(['EVAL', script, String(keys.length), ...keys, ...args.map(String)]);
  }

  return {
    kind: 'upstash',
    isConfigured: () => configured,
    exec,
    evalScript,
  };
}

/**
 * Single-process in-memory Redis-compatible adapter used ONLY for:
 *  - Automated multi-instance unit tests (sharing one adapter instance simulates Redis)
 *  - Non-production local preview when Upstash env vars are not set yet
 *
 * Production (VERCEL or NODE_ENV=production) NEVER uses this adapter.
 */
export function createMemoryRedisClient(options = {}) {
  const nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => Date.now();
  let forceUnavailable = Boolean(options.unavailable);
  const store = new Map(); // key -> { value: string, expiresAt: number | null }

  function readEntry(key) {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= nowFn()) {
      store.delete(key);
      return null;
    }
    return entry;
  }

  function assertAvailable() {
    if (forceUnavailable) {
      throw new Error('REDIS_UNAVAILABLE');
    }
  }

  function parseSetOptions(args) {
    let nx = false;
    let xx = false;
    let ttlMs = null;
    for (let i = 0; i < args.length; i++) {
      const flag = String(args[i]).toUpperCase();
      if (flag === 'NX') nx = true;
      else if (flag === 'XX') xx = true;
      else if (flag === 'EX' && i + 1 < args.length) {
        ttlMs = Math.max(1, Number(args[++i])) * 1000;
      } else if (flag === 'PX' && i + 1 < args.length) {
        ttlMs = Math.max(1, Number(args[++i]));
      }
    }
    return { nx, xx, ttlMs };
  }

  async function exec(command) {
    assertAvailable();
    const op = String(command[0] || '').toUpperCase();
    const now = nowFn();

    switch (op) {
      case 'GET': {
        const entry = readEntry(String(command[1]));
        return entry ? entry.value : null;
      }
      case 'SET': {
        const key = String(command[1]);
        const value = String(command[2]);
        const { nx, xx, ttlMs } = parseSetOptions(command.slice(3));
        const existing = readEntry(key);
        if (nx && existing) return null;
        if (xx && !existing) return null;
        store.set(key, {
          value,
          expiresAt: ttlMs !== null ? now + ttlMs : null,
        });
        return 'OK';
      }
      case 'DEL': {
        let deleted = 0;
        for (const k of command.slice(1)) {
          if (store.delete(String(k))) deleted += 1;
        }
        return deleted;
      }
      case 'EXISTS': {
        let count = 0;
        for (const k of command.slice(1)) {
          if (readEntry(String(k))) count += 1;
        }
        return count;
      }
      case 'INCR': {
        const key = String(command[1]);
        const existing = readEntry(key);
        const next = existing ? Number(existing.value) + 1 : 1;
        store.set(key, {
          value: String(next),
          expiresAt: existing ? existing.expiresAt : null,
        });
        return next;
      }
      case 'PEXPIRE': {
        const key = String(command[1]);
        const ms = Math.max(1, Number(command[2]));
        const existing = readEntry(key);
        if (!existing) return 0;
        existing.expiresAt = now + ms;
        store.set(key, existing);
        return 1;
      }
      case 'EXPIRE': {
        const key = String(command[1]);
        const sec = Math.max(1, Number(command[2]));
        const existing = readEntry(key);
        if (!existing) return 0;
        existing.expiresAt = now + sec * 1000;
        store.set(key, existing);
        return 1;
      }
      case 'PTTL': {
        const existing = readEntry(String(command[1]));
        if (!existing) return -2;
        if (existing.expiresAt === null) return -1;
        return Math.max(0, existing.expiresAt - now);
      }
      case 'TTL': {
        const existing = readEntry(String(command[1]));
        if (!existing) return -2;
        if (existing.expiresAt === null) return -1;
        return Math.max(0, Math.ceil((existing.expiresAt - now) / 1000));
      }
      default:
        throw new Error(`MEMORY_REDIS_UNSUPPORTED_${op}`);
    }
  }

  async function evalScript(script, keys = [], args = []) {
    assertAvailable();
    // Deterministic single-threaded emulation for the exact Lua scripts used by this app.
    if (script.includes('GD_RATE_LIMIT')) {
      const key = String(keys[0]);
      const windowMs = Math.max(1000, Number(args[0]));
      const count = await exec(['INCR', key]);
      if (count === 1) {
        await exec(['PEXPIRE', key, windowMs]);
      }
      let pttl = await exec(['PTTL', key]);
      if (pttl < 0) {
        await exec(['PEXPIRE', key, windowMs]);
        pttl = windowMs;
      }
      return [count, pttl];
    }

    if (script.includes('GD_RELEASE_LOCK')) {
      const key = String(keys[0]);
      const token = String(args[0]);
      const current = await exec(['GET', key]);
      if (current === token) {
        return exec(['DEL', key]);
      }
      return 0;
    }

    if (script.includes('GD_COMPARE_AND_SET_EX')) {
      const key = String(keys[0]);
      const expected = String(args[0]);
      const nextValue = String(args[1]);
      const ttlSec = Math.max(1, Number(args[2]));
      const current = await exec(['GET', key]);
      if (current === expected) {
        await exec(['SET', key, nextValue, 'EX', ttlSec]);
        return 1;
      }
      return 0;
    }

    throw new Error('MEMORY_REDIS_UNKNOWN_SCRIPT');
  }

  return {
    kind: 'memory',
    isConfigured: () => true,
    setUnavailable(flag) {
      forceUnavailable = Boolean(flag);
    },
    exec,
    evalScript,
  };
}

const RATE_LIMIT_LUA = `-- GD_RATE_LIMIT
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local pttl = redis.call('PTTL', KEYS[1])
if pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return { current, pttl }`;

export const RELEASE_LOCK_LUA = `-- GD_RELEASE_LOCK
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0`;

export const COMPARE_AND_SET_EX_LUA = `-- GD_COMPARE_AND_SET_EX
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
end
return 0`;

/**
 * Persistent Redis-backed security primitives:
 *  - Atomic fixed-window rate limiting across serverless instances
 *  - Persistent session revocation across serverless instances (fail-closed on outage)
 */
export function createSecurityStateStore({ redis, hashSalt = 'gd-sec-v1', failClosed = true }) {
  async function checkRateLimit(scope, identifier, maxRequests, windowMs) {
    const safeWindow = Math.max(1_000, Math.floor(windowMs));
    const hashed = hashRateLimitKey(identifier, hashSalt);
    const key = `gd:rl:${scope}:${hashed}`;
    try {
      const result = await redis.evalScript(RATE_LIMIT_LUA, [key], [safeWindow]);
      const count = Number(result?.[0] ?? 0);
      const pttl = Number(result?.[1] ?? safeWindow);
      const retryAfterSec = Math.max(1, Math.ceil(pttl / 1000));
      return {
        allowed: count <= maxRequests,
        unavailable: false,
        count,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSec,
      };
    } catch {
      return {
        allowed: !failClosed,
        unavailable: true,
        count: 0,
        remaining: 0,
        retryAfterSec: 30,
      };
    }
  }

  async function revokeSessionId(sid, ttlSeconds) {
    if (!sid || typeof sid !== 'string') return { ok: false, error: 'INVALID_SID' };
    const safeTtl = Math.max(60, Math.min(8 * 24 * 60 * 60, Math.ceil(ttlSeconds)));
    const key = `gd:revoked:sid:${sid}`;
    try {
      await redis.exec(['SET', key, '1', 'EX', safeTtl]);
      return { ok: true };
    } catch {
      return { ok: false, unavailable: true };
    }
  }

  async function isSessionRevoked(sid) {
    if (!sid || typeof sid !== 'string') return { revoked: true, unavailable: false };
    const key = `gd:revoked:sid:${sid}`;
    try {
      const exists = await redis.exec(['EXISTS', key]);
      return { revoked: Number(exists) > 0, unavailable: false };
    } catch {
      // Fail closed when persistent revocation storage cannot be reached.
      return { revoked: failClosed, unavailable: true };
    }
  }

  return {
    storageMode: redis.kind === 'upstash' ? 'upstash_redis' : 'memory_dev_only',
    checkRateLimit,
    revokeSessionId,
    isSessionRevoked,
  };
}
