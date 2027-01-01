import express from 'express';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { fetchPublicMediaOgImage, renderServiceOgHtml, renderSitemapXml } from './service-og.mjs';
import { createAnalyticsStore, getUtcDateKey } from './analytics-store.mjs';
import {
  checkAdminAnalyticsAccess,
  extractBearerToken,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  isVerifiedAdminBearer,
  resolveAdminAccessFromToken,
  verifyFirebaseIdToken,
} from './firebase-auth.mjs';
import {
  createMemoryRedisClient,
  createSecurityStateStore,
  createUpstashRedisClient,
} from './redis-store.mjs';
import {
  createResendMailer,
  DEFAULT_BUSINESS_NOTIFICATION_RECIPIENTS,
  isResendConfigured,
  isValidEmailAddress,
  maskEmailAddress,
  resolveNotificationRecipients,
} from './email.mjs';
import { createOtpStore } from './otp-store.mjs';

dotenv.config();

// Basic in-memory sliding-window rate limiter per IP (best-effort in serverless).
// Each bucket retains its own maximum configured windowMs so cleanup never truncates longer windows (e.g. 5 min).
export function createRateLimiter() {
  const buckets = new Map();

  function isLimited(key, maxRequests, windowMs, now = Date.now()) {
    const safeWindow = Math.max(1_000, windowMs);
    const prev = buckets.get(key);
    const prevTimestamps = prev ? prev.timestamps : [];
    const fresh = prevTimestamps.filter((ts) => now - ts < safeWindow);
    const maxWindowMs = prev ? Math.max(prev.maxWindowMs, safeWindow) : safeWindow;
    if (fresh.length >= maxRequests) {
      buckets.set(key, { timestamps: fresh, maxWindowMs });
      return true;
    }
    fresh.push(now);
    buckets.set(key, { timestamps: fresh, maxWindowMs });
    return false;
  }

  function cleanup(now = Date.now()) {
    for (const [k, bucket] of buckets.entries()) {
      const retentionMs = Math.max(5 * 60_000, bucket.maxWindowMs || 0);
      const fresh = bucket.timestamps.filter((ts) => now - ts < retentionMs);
      if (fresh.length === 0) buckets.delete(k);
      else buckets.set(k, { timestamps: fresh, maxWindowMs: bucket.maxWindowMs });
    }
  }

  return { isLimited, cleanup, _buckets: buckets };
}

const defaultRateLimiter = createRateLimiter();
const isRateLimited = (key, maxRequests, windowMs) =>
  defaultRateLimiter.isLimited(key, maxRequests, windowMs);

const cleanupTimer = setInterval(() => {
  defaultRateLimiter.cleanup();
}, 60_000);
if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

/**
 * Validates that SESSION_SECRET provides at least 32 bytes of independent key material
 * and is never derived from or equal to ADMIN_PASSWORD / ADMIN_USERNAME.
 */
export function validateSessionSecret(rawSecret, envCreds = null) {
  const trimmed = typeof rawSecret === 'string' ? rawSecret.trim() : '';
  if (!trimmed) {
    return { valid: false, code: 'session-secret-missing', message: 'SESSION_SECRET is not configured.' };
  }
  if (envCreds) {
    if (envCreds.password && trimmed === envCreds.password) {
      return { valid: false, code: 'session-secret-invalid', message: 'SESSION_SECRET must be independent from ADMIN_PASSWORD.' };
    }
    if (envCreds.username && trimmed === envCreds.username) {
      return { valid: false, code: 'session-secret-invalid', message: 'SESSION_SECRET must be independent from ADMIN_USERNAME.' };
    }
  }

  let effectiveBytes = 0;
  if (/^[0-9a-f]+$/i.test(trimmed)) {
    effectiveBytes = Math.floor(trimmed.length / 2);
  } else if (/^[A-Za-z0-9+/_-]+=*$/.test(trimmed) && trimmed.length >= 43) {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    effectiveBytes = Buffer.from(normalized, 'base64').length;
  } else {
    effectiveBytes = Buffer.byteLength(trimmed, 'utf8');
  }

  if (effectiveBytes < 32) {
    return {
      valid: false,
      code: 'session-secret-invalid',
      message: 'SESSION_SECRET must contain at least 32 random bytes.',
    };
  }

  const distinctChars = new Set(trimmed).size;
  if (distinctChars < 8) {
    return {
      valid: false,
      code: 'session-secret-invalid',
      message: 'SESSION_SECRET has insufficient entropy.',
    };
  }

  return { valid: true, secret: trimmed };
}

/**
 * Strict CSRF check for cookie-authenticated state-changing endpoints.
 * - Bearer-authenticated requests bypass cookie CSRF checks.
 * - Cross-site Sec-Fetch-Site is always rejected.
 * - When Origin is present, it must match the expected request host (never overridden by X-Requested-With).
 * - When Origin is absent, falls back to same-origin Referer check or Sec-Fetch-Site: same-origin.
 * - Never trusts X-Requested-With alone.
 */
export function evaluateCookieCsrfGuard(req) {
  const headers = req?.headers || {};
  const secFetchSite = String(headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const expectedHost = String(headers['x-forwarded-host'] || headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) {
    return false;
  }

  const originHeader = typeof headers.origin === 'string' ? headers.origin.trim() : '';
  if (originHeader) {
    if (originHeader.toLowerCase() === 'null') return false;
    try {
      const originUrl = new URL(originHeader);
      if (originUrl.protocol !== 'https:' && originUrl.protocol !== 'http:') return false;
      return originUrl.host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  const refererHeader = typeof headers.referer === 'string' ? headers.referer.trim() : '';
  if (refererHeader) {
    try {
      const refererUrl = new URL(refererHeader);
      if (refererUrl.protocol !== 'https:' && refererUrl.protocol !== 'http:') return false;
      return refererUrl.host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  if (secFetchSite === 'same-origin') {
    return true;
  }

  return false;
}

export function evaluateCsrfGuard(req) {
  const headers = req?.headers || {};
  const authHeader = String(headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ') && authHeader.length > 10) {
    return true;
  }
  return evaluateCookieCsrfGuard(req);
}

const calculateSchema = z.object({
  items: z
    .array(
      z.object({
        serviceId: z.string().min(1).max(128),
        title: z.string().min(1).max(120),
        unitLabel: z.string().max(60).default('Project'),
        unitPriceKes: z.number().finite().min(0).max(50_000_000),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(12),
  taxRatePct: z.number().finite().min(0).max(35).default(0),
});

const chatRequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(1500),
      }),
    )
    .max(10)
    .optional(),
  knowledge: z
    .object({
      businessName: z.string().max(100).optional(),
      location: z.string().max(140).optional(),
      email: z.string().max(160).optional(),
      whatsappDisplay: z.string().max(40).optional(),
      taxRatePct: z.number().min(0).max(35).optional(),
      services: z
        .array(
          z.object({
            title: z.string().max(120),
            shortSummary: z.string().max(320),
            startingPriceKes: z.number().min(0),
            unitLabel: z.string().max(60),
          }),
        )
        .max(60)
        .optional(),
      faqs: z
        .array(
          z.object({
            question: z.string().max(240),
            answer: z.string().max(1400),
          }),
        )
        .max(30)
        .optional(),
    })
    .optional(),
});

const adminLoginSchema = z.object({
  username: z.string().trim().min(2).max(80),
  password: z.string().min(6).max(200),
});

const mpesaStkSchema = z.object({
  phone: z.string().regex(/^254[17][0-9]{8}$/, 'Use Kenyan format 2547XXXXXXXX or 2541XXXXXXXX'),
  amountKes: z.number().finite().min(1).max(150_000),
  invoiceNumber: z.string().trim().min(2).max(40),
  portalToken: z.string().trim().min(32).max(128),
});

function sanitizeText(raw) {
  return String(raw).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

function hashPasswordScrypt(password, saltHex) {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function safeCompareStrings(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function buildFaqFallback(message, faqs, services, whatsapp, email) {
  const lower = message.toLowerCase();
  const words = lower.split(/\s+/).filter((w) => w.length > 2);

  let bestFaq = null;
  let bestScore = 0;
  for (const faq of faqs) {
    const hay = `${faq.question} ${faq.answer}`.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (hay.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestFaq = faq;
    }
  }

  if (bestFaq && bestScore >= 2) {
    return {
      reply: bestFaq.answer,
      unresolved: false,
      suggestedRoute: lower.includes('quote') || lower.includes('price') ? 'quote' : null,
    };
  }

  if (lower.includes('quote') || lower.includes('estimate') || lower.includes('cost') || lower.includes('price')) {
    const listPreview = services
      .slice(0, 4)
      .map((s) => `${s.title} (from KES ${Math.round(s.startingPriceKes).toLocaleString('en-KE')})`)
      .join(', ');
    return {
      reply: `You can build an itemised KES estimate on our Request a Quote page${listPreview ? `. Examples of current starting guides include: ${listPreview}.` : '.'} Displayed figures are estimates only and final pricing depends on confirmed scope.`,
      unresolved: false,
      suggestedRoute: 'quote',
    };
  }

  if (lower.includes('contact') || lower.includes('whatsapp') || lower.includes('email') || lower.includes('phone') || lower.includes('where')) {
    const channels = [
      whatsapp ? `WhatsApp at ${whatsapp}` : '',
      email ? `email at ${email}` : '',
    ].filter(Boolean);
    return {
      reply: channels.length
        ? `You can reach Genius Digital via ${channels.join(' or ')}. You can also submit a project brief directly through our Request a Quote or Contact pages.`
        : 'You can reach Genius Digital directly through our Request a Quote or Contact pages.',
      unresolved: false,
      suggestedRoute: 'contact',
    };
  }

  if (lower.includes('service') || lower.includes('offer') || lower.includes('do you do')) {
    const names = services.map((s) => s.title).join(', ');
    return {
      reply: names
        ? `Genius Digital offers: ${names}. Visit the Services page to review deliverables and select services for a quote.`
        : 'Visit the Services page to browse our full service catalogue and request a quote.',
      unresolved: false,
      suggestedRoute: 'services',
    };
  }

  const fallbackChannels = [
    whatsapp ? `WhatsApp (${whatsapp})` : '',
    email ? `email (${email})` : '',
  ].filter(Boolean);
  return {
    reply: fallbackChannels.length
      ? `I don't have a confirmed answer for that in our approved business guide. Please reach our team directly on ${fallbackChannels.join(' or ')}, or leave your question below so a team member can follow up.`
      : "I don't have a confirmed answer for that in our approved business guide. Please reach our team via the Contact page or leave your question below so a team member can follow up.",
    unresolved: true,
    suggestedRoute: 'contact',
  };
}

export function createApiApp(options = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => Date.now();
  const isVercel = Boolean(process.env.VERCEL);
  const isProduction =
    typeof options.isProductionOverride === 'boolean'
      ? options.isProductionOverride
      : Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const verifyIdTokenFn =
    typeof options.verifyIdToken === 'function' ? options.verifyIdToken : verifyFirebaseIdToken;
  const fetchImpl = typeof options.fetchFn === 'function' ? options.fetchFn : fetch;

  const aiClient = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

  // --- Persistent HMAC-signed HttpOnly Admin Session Cookies (10-min inactivity timeout, 7-day absolute cap) ---
  const SESSION_COOKIE_NAME = 'gd_admin_session';
  const IDLE_TIMEOUT_SEC = 10 * 60; // 10 minutes of inactivity expires the session
  const IDLE_TIMEOUT_MS = IDLE_TIMEOUT_SEC * 1000;
  const MAX_SESSION_SEC = 7 * 24 * 60 * 60; // 7-day absolute session lifetime while active
  const MAX_SESSION_MS = MAX_SESSION_SEC * 1000;
  const devFallbackBootSecret = isProduction ? null : crypto.randomBytes(32).toString('hex');
  let claimedAdminCredential = null;

  // --- Persistent Redis Security State & Transactional Email OTP ---
  const envUpstashClient = createUpstashRedisClient();
  const redisConfigured = Boolean(options.redis) || envUpstashClient.isConfigured();
  const redisClient = options.redis
    ? options.redis
    : envUpstashClient.isConfigured()
      ? envUpstashClient
      : isProduction
        ? envUpstashClient // Fails closed on every operation when unconfigured in production
        : createMemoryRedisClient({ nowFn });

  const rateLimitSalt = process.env.SESSION_SECRET
    ? crypto.createHash('sha256').update(`gd-rl:${process.env.SESSION_SECRET}`).digest('hex').slice(0, 32)
    : 'gd-rl-dev-v1';
  const securityStore = createSecurityStateStore({
    redis: redisClient,
    hashSalt: rateLimitSalt,
    failClosed: true,
  });

  const mailer = options.mailer || createResendMailer({ fetchFn: fetchImpl });
  const emailConfigured =
    typeof mailer.isConfigured === 'function' ? Boolean(mailer.isConfigured()) : isResendConfigured();
  const otpConfigured = Boolean(redisConfigured && emailConfigured);
  const otpRequired = isProduction ? true : otpConfigured;

  function getEnvAdminCreds() {
    const u = (process.env.ADMIN_USERNAME || '').trim();
    const p = process.env.ADMIN_PASSWORD || '';
    if (u.length >= 2 && p.length >= 1) {
      return { username: u, password: p };
    }
    return null;
  }

  function resolveSessionSigningSecret() {
    const envCreds = getEnvAdminCreds();
    const check = validateSessionSecret(process.env.SESSION_SECRET, envCreds);
    if (check.valid) {
      return { ok: true, secret: check.secret };
    }
    if (isProduction) {
      return { ok: false, code: check.code, error: check.message };
    }
    // Non-production local/preview fallback uses an independent random boot secret (never ADMIN_PASSWORD).
    return { ok: true, secret: devFallbackBootSecret };
  }

  function getSigningSecret() {
    const resolved = resolveSessionSigningSecret();
    return resolved.ok ? resolved.secret : null;
  }

  function getConfigMissing() {
    const missing = [];
    const envCreds = getEnvAdminCreds();
    if (isProduction) {
      if (!(process.env.ADMIN_USERNAME || '').trim()) missing.push('ADMIN_USERNAME');
      if (!process.env.ADMIN_PASSWORD) missing.push('ADMIN_PASSWORD');
    }
    const secretCheck = validateSessionSecret(process.env.SESSION_SECRET, envCreds);
    if (isProduction && !secretCheck.valid) {
      missing.push('SESSION_SECRET');
    }
    if (isProduction) {
      if (!emailConfigured) {
        if (!(process.env.RESEND_API_KEY || '').trim()) missing.push('RESEND_API_KEY');
        if (!(process.env.OTP_FROM_EMAIL || '').trim()) missing.push('OTP_FROM_EMAIL');
      }
      if (!redisConfigured) {
        if (!(process.env.UPSTASH_REDIS_REST_URL || '').trim()) missing.push('UPSTASH_REDIS_REST_URL');
        if (!(process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()) missing.push('UPSTASH_REDIS_REST_TOKEN');
      }
    }
    return missing;
  }

  const otpStore = createOtpStore({
    redis: redisClient,
    getSigningSecret,
    nowFn,
  });

  async function enforceRateLimit(res, scope, identifier, maxRequests, windowMs, message) {
    const result = await securityStore.checkRateLimit(scope, identifier, maxRequests, windowMs);
    if (result.unavailable) {
      res.status(503).json({
        ok: false,
        code: 'storage-unavailable',
        error: 'Security verification service is temporarily unavailable. Please try again shortly.',
      });
      return false;
    }
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'rate-limited',
        retryAfterSec: result.retryAfterSec,
        error: message,
      });
      return false;
    }
    return true;
  }

  function isHttpsRequest(req) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    return Boolean(req.secure || proto === 'https');
  }

  function parseCookies(req) {
    const header = req.headers.cookie;
    if (!header || typeof header !== 'string') return {};
    const out = {};
    for (const pair of header.split(';')) {
      const idx = pair.indexOf('=');
      if (idx <= 0) continue;
      const key = pair.slice(0, idx).trim();
      const rawVal = pair.slice(idx + 1).trim();
      try {
        out[key] = decodeURIComponent(rawVal);
      } catch {
        out[key] = rawVal;
      }
    }
    return out;
  }

  function setSessionCookie(req, res, token, maxAgeSec = IDLE_TIMEOUT_SEC) {
    const safeMaxAge = Math.max(1, Math.min(MAX_SESSION_SEC, Math.floor(maxAgeSec)));
    const parts = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      `Max-Age=${safeMaxAge}`,
      `Expires=${new Date(nowFn() + safeMaxAge * 1000).toUTCString()}`,
    ];
    if (isHttpsRequest(req)) {
      parts.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      parts.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  function clearSessionCookie(req, res) {
    const parts = [
      `${SESSION_COOKIE_NAME}=`,
      'Path=/',
      'HttpOnly',
      'Max-Age=0',
      'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    ];
    if (isHttpsRequest(req)) {
      parts.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      parts.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  function hasValidCsrfGuard(req) {
    return evaluateCsrfGuard(req);
  }

  function hasValidCookieCsrfGuard(req) {
    return evaluateCookieCsrfGuard(req);
  }

  function createAdminSession(
    username,
    existingSid = null,
    existingAbsExp = null,
    extra = { otp: false, uid: null },
  ) {
    const signing = resolveSessionSigningSecret();
    if (!signing.ok || !signing.secret) {
      return null;
    }
    const now = nowFn();
    const sid = existingSid || crypto.randomBytes(16).toString('hex');
    const absExp = existingAbsExp && existingAbsExp > now ? existingAbsExp : now + MAX_SESSION_MS;
    const idleExp = Math.min(absExp, now + IDLE_TIMEOUT_MS);
    const otpVerified = extra?.otp === true;
    const otpUid = otpVerified && typeof extra?.uid === 'string' ? extra.uid : null;
    const payload = Buffer.from(
      JSON.stringify({
        u: username,
        sid,
        la: now,
        exp: absExp,
        otp: otpVerified,
        uid: otpUid,
      }),
      'utf8',
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', signing.secret).update(payload).digest('base64url');
    const maxAgeSec = Math.max(1, Math.floor((idleExp - now) / 1000));
    return {
      token: `${payload}.${sig}`,
      sid,
      otp: otpVerified,
      uid: otpUid,
      expiresAt: idleExp,
      absExpiresAt: absExp,
      maxAgeSec,
      lastActive: now,
    };
  }

  function extractCookieSessionToken(req) {
    const cookies = parseCookies(req);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    return typeof cookieToken === 'string' && cookieToken.length > 20 ? cookieToken : null;
  }

  function extractSessionToken(req, { cookieOnly = false } = {}) {
    if (!cookieOnly) {
      const header = req.headers.authorization || '';
      if (header.startsWith('Bearer ')) {
        const bearer = header.slice(7).trim();
        if (bearer.length > 20) return bearer;
      }
    }
    return extractCookieSessionToken(req);
  }

  async function inspectAdminSessionAsync(req, { cookieOnly = false } = {}) {
    const secret = getSigningSecret();
    const token = extractSessionToken(req, { cookieOnly });
    if (!secret) {
      return { session: null, reason: 'config-error', hasCookie: Boolean(token) };
    }
    if (!token) return { session: null, reason: 'missing', hasCookie: false };

    const parts = token.split('.');
    if (parts.length !== 2) return { session: null, reason: 'invalid', hasCookie: true };
    const [payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return { session: null, reason: 'invalid', hasCookie: true };

    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(payloadB64)
      .digest('base64url');
    if (!safeCompareStrings(sigB64, expectedSig)) {
      return { session: null, reason: 'invalid', hasCookie: true };
    }

    let parsed;
    try {
      parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
      return { session: null, reason: 'invalid', hasCookie: true };
    }

    if (
      !parsed ||
      typeof parsed.u !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.la !== 'number' ||
      typeof parsed.sid !== 'string'
    ) {
      return { session: null, reason: 'invalid', hasCookie: true };
    }

    const now = nowFn();
    if (now >= parsed.exp) {
      return { session: null, reason: 'expired', hasCookie: true };
    }
    if (now - parsed.la >= IDLE_TIMEOUT_MS) {
      return { session: null, reason: 'idle-timeout', hasCookie: true };
    }

    const revocationCheck = await securityStore.isSessionRevoked(parsed.sid);
    if (revocationCheck.unavailable) {
      return { session: null, reason: 'storage-unavailable', hasCookie: true };
    }
    if (revocationCheck.revoked) {
      return { session: null, reason: 'revoked', hasCookie: true };
    }

    const idleExp = Math.min(parsed.exp, parsed.la + IDLE_TIMEOUT_MS);
    const otpVerified = parsed.otp === true;
    const otpUid = otpVerified && typeof parsed.uid === 'string' ? parsed.uid : null;
    return {
      session: {
        username: parsed.u,
        sid: parsed.sid,
        otp: otpVerified,
        uid: otpUid,
        lastActive: parsed.la,
        absExp: parsed.exp,
        expiresAt: new Date(idleExp).toISOString(),
        absExpiresAt: new Date(parsed.exp).toISOString(),
      },
      reason: null,
      hasCookie: true,
    };
  }

  // Prevent browser/CDN caching of admin session endpoints
  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', runtime: isVercel ? 'vercel-serverless' : 'node-express' });
  });

  // Crawler-ready initial HTML for /services/:slug and /cyber-services/:slug
  app.get('/api/og/service', async (req, res) => {
    const rawSlug = typeof req.query.slug === 'string' ? req.query.slug : '';
    const kind = req.query.type === 'cyber' ? 'cyber' : 'service';
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const reqOrigin = host ? `${proto}://${host}` : '';

    try {
      const { status, html } = await renderServiceOgHtml({ slug: rawSlug, kind, reqOrigin });
      res.status(status);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=120');
      res.send(html);
    } catch {
      res.status(500).setHeader('Content-Type', 'text/plain; charset=utf-8').send('Unable to render service metadata.');
    }
  });

  // Dynamic XML sitemap ready for automated inclusion of all published services
  app.get('/api/sitemap.xml', async (_req, res) => {
    try {
      const xml = await renderSitemapXml();
      res.status(200);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
      res.send(xml);
    } catch {
      res.status(500).setHeader('Content-Type', 'text/plain; charset=utf-8').send('Unable to generate XML sitemap.');
    }
  });

  // Public HTTPS raster proxy for CMS-hosted service preview images (/media/<assetId>)
  app.get('/api/media-og/:assetId', async (req, res) => {
    try {
      const media = await fetchPublicMediaOgImage(req.params.assetId);
      if (!media) {
        res.redirect(302, '/og-image.png');
        return;
      }
      const isVersioned = typeof req.query.v === 'string' && req.query.v.trim().length > 0;
      res.status(200);
      res.setHeader('Content-Type', media.mimeType);
      res.setHeader(
        'Cache-Control',
        isVersioned
          ? 'public, max-age=86400, s-maxage=604800'
          : 'public, max-age=0, s-maxage=60, must-revalidate',
      );
      res.send(media.buffer);
    } catch {
      res.redirect(302, '/og-image.png');
    }
  });

  app.get('/api/admin/status', async (req, res) => {
    const envCreds = getEnvAdminCreds();
    const signing = resolveSessionSigningSecret();
    const configMissing = getConfigMissing();
    if (!signing.ok || (isProduction && configMissing.length > 0)) {
      res.json({
        mode: 'env-missing',
        authenticated: false,
        otpRequired,
        otpConfigured,
        otpVerified: false,
        otpUid: null,
        redisConfigured,
        emailConfigured,
        storageMode: securityStore.storageMode,
        configMissing,
        reason: !signing.ok ? signing.code || 'session-secret-missing' : 'env-missing',
        username: null,
        expiresAt: null,
        idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
        mediaBlobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
        passwordResetMode: envCreds ? 'env-var' : 'google-account',
      });
      return;
    }
    const mode = envCreds
      ? 'env'
      : claimedAdminCredential
        ? 'claimed'
        : isVercel
          ? 'env-missing'
          : 'setup-required';
    const { session, reason, hasCookie } = await inspectAdminSessionAsync(req);
    if (!session && hasCookie && reason !== 'storage-unavailable') {
      clearSessionCookie(req, res);
    }
    res.json({
      mode,
      authenticated: Boolean(session),
      otpRequired,
      otpConfigured,
      otpVerified: Boolean(session?.otp),
      otpUid: session?.otp ? session.uid : null,
      redisConfigured,
      emailConfigured,
      storageMode: securityStore.storageMode,
      configMissing,
      reason: session ? null : reason === 'missing' ? null : reason,
      username: session ? session.username : null,
      expiresAt: session ? session.expiresAt : null,
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
      mediaBlobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      passwordResetMode: envCreds ? 'env-var' : 'google-account',
    });
  });

  app.post('/api/admin/touch', async (req, res) => {
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const clientIp = req.ip || 'unknown';
    const allowed = await enforceRateLimit(
      res,
      'admin-touch',
      clientIp,
      30,
      60_000,
      'Too many session renewal requests.',
    );
    if (!allowed) return;

    const { session, reason } = await inspectAdminSessionAsync(req);
    if (reason === 'storage-unavailable') {
      res.status(503).json({
        authenticated: false,
        reason: 'storage-unavailable',
        error: 'Session verification storage is temporarily unavailable. Please try again shortly.',
      });
      return;
    }
    if (!session) {
      clearSessionCookie(req, res);
      res.status(401).json({
        authenticated: false,
        reason: reason || 'expired',
        error:
          reason === 'idle-timeout'
            ? 'Session expired after 10 minutes of inactivity.'
            : 'Your admin session is no longer valid.',
      });
      return;
    }

    const renewed = createAdminSession(session.username, session.sid, session.absExp, {
      otp: session.otp,
      uid: session.uid,
    });
    if (!renewed) {
      res.status(503).json({
        error:
          'Server session configuration error: SESSION_SECRET must be set to at least 32 random bytes.',
      });
      return;
    }
    setSessionCookie(req, res, renewed.token, renewed.maxAgeSec);
    res.json({
      authenticated: true,
      otpVerified: renewed.otp,
      otpUid: renewed.uid,
      username: session.username,
      expiresAt: new Date(renewed.expiresAt).toISOString(),
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
    });
  });

  app.post('/api/admin/setup', async (req, res) => {
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const clientIp = req.ip || 'unknown';
    const allowed = await enforceRateLimit(
      res,
      'admin-setup',
      clientIp,
      10,
      5 * 60_000,
      'Too many attempts. Please wait a few minutes and try again.',
    );
    if (!allowed) return;

    const signing = resolveSessionSigningSecret();
    if (!signing.ok) {
      res.status(503).json({
        error:
          'Server session configuration error: set an independent SESSION_SECRET of at least 32 random bytes in environment variables.',
      });
      return;
    }

    if (getEnvAdminCreds() || claimedAdminCredential) {
      res.status(409).json({ error: 'Admin credentials are already configured.' });
      return;
    }

    if (isVercel || isProduction) {
      res.status(503).json({
        error:
          'In production, configure ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET, RESEND_API_KEY, OTP_FROM_EMAIL, UPSTASH_REDIS_REST_URL, and UPSTASH_REDIS_REST_TOKEN in environment variables.',
      });
      return;
    }

    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a username (min 2 chars) and password (min 6 chars).' });
      return;
    }

    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashPasswordScrypt(parsed.data.password, saltHex);
    claimedAdminCredential = {
      username: sanitizeText(parsed.data.username),
      saltHex,
      hashHex,
    };

    const created = createAdminSession(claimedAdminCredential.username, null, null, {
      otp: false,
      uid: null,
    });
    if (!created) {
      res.status(503).json({
        error:
          'Server session configuration error: set an independent SESSION_SECRET of at least 32 random bytes in environment variables.',
      });
      return;
    }
    setSessionCookie(req, res, created.token, created.maxAgeSec);
    res.json({
      authenticated: true,
      otpRequired,
      otpConfigured,
      otpVerified: false,
      otpUid: null,
      username: claimedAdminCredential.username,
      mode: 'claimed',
      expiresAt: new Date(created.expiresAt).toISOString(),
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
    });
  });

  app.post('/api/admin/login', async (req, res) => {
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const clientIp = req.ip || 'unknown';
    const allowed = await enforceRateLimit(
      res,
      'admin-login',
      clientIp,
      10,
      5 * 60_000,
      'Too many login attempts. Please wait 5 minutes and try again.',
    );
    if (!allowed) return;

    const signing = resolveSessionSigningSecret();
    const configMissing = getConfigMissing();
    if (!signing.ok) {
      res.status(503).json({
        error:
          'Server session configuration error: set an independent SESSION_SECRET of at least 32 random bytes in environment variables.',
      });
      return;
    }
    if (isProduction && configMissing.length > 0) {
      res.status(503).json({
        error: `Required server environment variables are missing: ${configMissing.join(', ')}.`,
        configMissing,
      });
      return;
    }

    const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const passwordRaw = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!usernameRaw || !passwordRaw) {
      res.status(400).json({ error: 'Please enter both username and password.' });
      return;
    }

    const envCreds = getEnvAdminCreds();
    if (envCreds) {
      const userMatch = safeCompareStrings(usernameRaw, envCreds.username);
      const passMatch = safeCompareStrings(passwordRaw, envCreds.password);
      if (!userMatch || !passMatch) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      const created = createAdminSession(envCreds.username, null, null, {
        otp: false,
        uid: null,
      });
      if (!created) {
        res.status(503).json({
          error:
            'Server session configuration error: set an independent SESSION_SECRET of at least 32 random bytes in environment variables.',
        });
        return;
      }
      setSessionCookie(req, res, created.token, created.maxAgeSec);
      res.json({
        authenticated: true,
        otpRequired,
        otpConfigured,
        otpVerified: false,
        otpUid: null,
        username: envCreds.username,
        mode: 'env',
        expiresAt: new Date(created.expiresAt).toISOString(),
        idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
      });
      return;
    }

    if (isVercel || isProduction) {
      res.status(503).json({
        error:
          'ADMIN_USERNAME, ADMIN_PASSWORD, and SESSION_SECRET are not set in environment variables yet. Add them and redeploy.',
      });
      return;
    }

    if (!claimedAdminCredential) {
      res.status(409).json({ error: 'Admin login has not been set up yet.' });
      return;
    }

    const userMatch = safeCompareStrings(usernameRaw, claimedAdminCredential.username);
    const derived = hashPasswordScrypt(passwordRaw, claimedAdminCredential.saltHex);
    const passMatch = safeCompareStrings(derived, claimedAdminCredential.hashHex);
    if (!userMatch || !passMatch) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const created = createAdminSession(claimedAdminCredential.username, null, null, {
      otp: false,
      uid: null,
    });
    if (!created) {
      res.status(503).json({
        error:
          'Server session configuration error: set an independent SESSION_SECRET of at least 32 random bytes in environment variables.',
      });
      return;
    }
    setSessionCookie(req, res, created.token, created.maxAgeSec);
    res.json({
      authenticated: true,
      otpRequired,
      otpConfigured,
      otpVerified: false,
      otpUid: null,
      username: claimedAdminCredential.username,
      mode: 'claimed',
      expiresAt: new Date(created.expiresAt).toISOString(),
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
    });
  });

  async function requireVerifiedStep2ForOtp(req, res) {
    if (!hasValidCookieCsrfGuard(req)) {
      res.status(403).json({ ok: false, error: 'Invalid request origin.' });
      return null;
    }
    if (!redisConfigured || !emailConfigured) {
      res.status(503).json({
        ok: false,
        code: 'otp-not-configured',
        error:
          'Email verification is not configured on this server yet. Contact the administrator to configure Resend and Upstash Redis.',
      });
      return null;
    }

    const { session, reason } = await inspectAdminSessionAsync(req, { cookieOnly: true });
    if (reason === 'storage-unavailable') {
      res.status(503).json({
        ok: false,
        code: 'storage-unavailable',
        error: 'Verification storage is temporarily unavailable. Please try again shortly.',
      });
      return null;
    }
    if (!session) {
      clearSessionCookie(req, res);
      res.status(401).json({
        ok: false,
        code: reason || 'expired',
        error: 'Your admin sign-in session has expired. Please start again from Step 1.',
      });
      return null;
    }

    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({
        ok: false,
        code: 'missing-token',
        error: 'Verified Google sign-in token is required.',
      });
      return null;
    }

    let decoded;
    try {
      decoded = await verifyIdTokenFn(idToken);
    } catch {
      decoded = null;
    }
    if (!decoded || !decoded.uid || decoded.emailVerified !== true || !decoded.email) {
      res.status(401).json({
        ok: false,
        code: 'unverified-email',
        error: 'A verified Google account is required to receive a one-time verification code.',
      });
      return null;
    }

    const access = await resolveAdminAccessFromToken(idToken, decoded, { fetchFn: fetchImpl });
    if (!access.allowed) {
      res.status(403).json({
        ok: false,
        code: 'forbidden',
        error: access.reason || 'This Google account is not authorised for administrator access.',
      });
      return null;
    }

    return { session, decoded, access };
  }

  app.post('/api/admin/otp/request', async (req, res) => {
    const authCtx = await requireVerifiedStep2ForOtp(req, res);
    if (!authCtx) return;

    const { session, decoded } = authCtx;
    const clientIp = req.ip || 'unknown';
    const ipOk = await enforceRateLimit(
      res,
      'otp-req-ip',
      clientIp,
      15,
      15 * 60_000,
      'Too many verification code requests from this network. Please try again later.',
    );
    if (!ipOk) return;

    const uidOk = await enforceRateLimit(
      res,
      'otp-req-uid',
      decoded.uid,
      5,
      15 * 60_000,
      'Too many verification code requests for this account. Please wait before trying again.',
    );
    if (!uidOk) return;

    const challenge = await otpStore.createChallenge({
      uid: decoded.uid,
      sid: session.sid,
      email: decoded.email,
    });
    if (!challenge.ok) {
      if (challenge.retryAfterSec) {
        res.setHeader('Retry-After', String(challenge.retryAfterSec));
      }
      res.status(challenge.status || 429).json({
        ok: false,
        code: challenge.code,
        retryAfterSec: challenge.retryAfterSec,
        error: challenge.error,
      });
      return;
    }

    const delivery = await mailer.sendOtpEmail({
      to: decoded.email,
      code: challenge.code,
      expiresMinutes: 5,
    });
    if (!delivery.ok) {
      await challenge.rollback();
      res.status(delivery.code === 'email-not-configured' ? 503 : 502).json({
        ok: false,
        code: delivery.code || 'email-delivery-failed',
        error:
          delivery.error ||
          'Could not deliver the verification email right now. Please try again shortly.',
      });
      return;
    }

    res.json({
      ok: true,
      maskedEmail: maskEmailAddress(decoded.email),
      expiresInSeconds: challenge.expiresInSeconds,
      resendAfterSeconds: challenge.resendAfterSeconds,
    });
  });

  app.post('/api/admin/otp/verify', async (req, res) => {
    const authCtx = await requireVerifiedStep2ForOtp(req, res);
    if (!authCtx) return;

    const { session, decoded } = authCtx;
    const clientIp = req.ip || 'unknown';
    const ipOk = await enforceRateLimit(
      res,
      'otp-ver-ip',
      clientIp,
      25,
      15 * 60_000,
      'Too many verification attempts from this network. Please try again later.',
    );
    if (!ipOk) return;

    const uidOk = await enforceRateLimit(
      res,
      'otp-ver-uid',
      decoded.uid,
      10,
      15 * 60_000,
      'Too many verification attempts for this account. Please wait before trying again.',
    );
    if (!uidOk) return;

    const result = await otpStore.verifyChallenge({
      uid: decoded.uid,
      sid: session.sid,
      email: decoded.email,
      code: req.body?.code,
    });
    if (!result.ok) {
      res.status(result.status || 401).json({
        ok: false,
        code: result.code,
        remainingAttempts:
          typeof result.remainingAttempts === 'number' ? result.remainingAttempts : undefined,
        error: result.error,
      });
      return;
    }

    // Revoke the pre-OTP session ID and issue a brand-new sid bound to this verified Firebase uid
    const remainingAbsTtlSec = Math.max(60, Math.ceil((session.absExp - nowFn()) / 1000));
    const revokeOld = await securityStore.revokeSessionId(session.sid, remainingAbsTtlSec);
    if (!revokeOld.ok) {
      res.status(503).json({
        ok: false,
        code: 'storage-unavailable',
        error: 'Could not finalize secure session upgrade. Please sign in again shortly.',
      });
      return;
    }

    const upgraded = createAdminSession(session.username, null, session.absExp, {
      otp: true,
      uid: decoded.uid,
    });
    if (!upgraded) {
      res.status(503).json({
        ok: false,
        code: 'config-error',
        error: 'Server session configuration error.',
      });
      return;
    }

    setSessionCookie(req, res, upgraded.token, upgraded.maxAgeSec);
    res.json({
      ok: true,
      authenticated: true,
      otpVerified: true,
      otpUid: decoded.uid,
      username: session.username,
      expiresAt: new Date(upgraded.expiresAt).toISOString(),
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
    });
  });

  app.post('/api/admin/logout', async (req, res) => {
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const { session, reason } = await inspectAdminSessionAsync(req);
    let revokeFailed = false;
    if (reason === 'storage-unavailable') {
      revokeFailed = true;
    } else if (session?.sid) {
      const remainingAbsTtlSec = Math.max(60, Math.ceil((session.absExp - nowFn()) / 1000));
      const revoked = await securityStore.revokeSessionId(session.sid, remainingAbsTtlSec);
      if (!revoked.ok) {
        revokeFailed = true;
      }
    }
    clearSessionCookie(req, res);
    if (revokeFailed && isProduction) {
      res.status(503).json({
        ok: false,
        authenticated: false,
        error: 'Session cookie cleared, but persistent session revocation storage is temporarily unavailable.',
      });
      return;
    }
    res.json({ ok: true, authenticated: false });
  });

  // Authoritative server-side quote calculation (KES)
  app.post('/api/quotes/calculate', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`calc:${clientIp}`, 60, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }

    const parsed = calculateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quote calculation payload.' });
      return;
    }

    const lines = parsed.data.items.map((item) => {
      const unitPriceKes = Math.round(item.unitPriceKes);
      const quantity = item.quantity;
      return {
        serviceId: sanitizeText(item.serviceId),
        title: sanitizeText(item.title),
        unitLabel: sanitizeText(item.unitLabel),
        unitPriceKes,
        quantity,
        lineAmountKes: unitPriceKes * quantity,
      };
    });

    const subtotalKes = lines.reduce((sum, l) => sum + l.lineAmountKes, 0);
    const taxRatePct = parsed.data.taxRatePct;
    const taxAmountKes = Math.round((subtotalKes * taxRatePct) / 100);
    const totalKes = subtotalKes + taxAmountKes;

    res.json({
      currency: 'KES',
      lines,
      subtotalKes,
      taxRatePct,
      taxAmountKes,
      totalKes,
      note: 'Working estimate only. Final pricing depends on confirmed scope and owner approval.',
    });
  });

  // Server-side grounded Genius Digital support chatbot
  const submissionSettingsCache = { data: null, expiresAt: 0 };
  const localNotificationDedupe = new Map();
  const SUBMISSION_DEDUPE_TTL_MS = 24 * 60 * 60_000;

  async function loadPublicEmailSettings() {
    const now = nowFn();
    if (submissionSettingsCache.data && submissionSettingsCache.expiresAt > now) {
      return submissionSettingsCache.data;
    }
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID,
    )}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/settings/site`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4_000);
    try {
      const res = await fetchImpl(url, { signal: controller.signal });
      if (!res.ok) return null;
      const body = await res.json();
      const fields = body?.fields || {};
      const readStr = (key) =>
        typeof fields[key]?.stringValue === 'string' ? fields[key].stringValue.trim() : '';
      const readBool = (key) =>
        typeof fields[key]?.booleanValue === 'boolean' ? fields[key].booleanValue : undefined;

      const rawEmail = readStr('email');
      const normalizedEmail =
        !rawEmail ||
        rawEmail.toLowerCase() === 'geniusdigital@gmail.com' ||
        rawEmail.toLowerCase() === 'geniusdigitalcreatives@gmail.com'
          ? 'info@geniusdigital.co.ke'
          : rawEmail;

      const parsed = {
        businessName: readStr('businessName') || 'Genius Digital',
        email: normalizedEmail,
        enquiryNotificationEmail: readStr('enquiryNotificationEmail'),
        emailSenderName: readStr('emailSenderName'),
        enquiryNotificationsEnabled: readBool('enquiryNotificationsEnabled'),
      };
      submissionSettingsCache.data = parsed;
      submissionSettingsCache.expiresAt = now + 30_000;
      return parsed;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function claimNotificationDedupe(referenceId) {
    const key = `gd:notify:sent:${referenceId}`;
    if (redisConfigured && typeof redisClient?.exec === 'function') {
      try {
        const res = await redisClient.exec(['SET', key, '1', 'NX', 'EX', 86_400]);
        return res === 'OK';
      } catch {
        // Fall through to bounded in-memory dedupe when Redis is unreachable
      }
    }
    const now = nowFn();
    for (const [k, exp] of localNotificationDedupe.entries()) {
      if (exp <= now) localNotificationDedupe.delete(k);
    }
    if (localNotificationDedupe.size > 5_000) {
      localNotificationDedupe.clear();
    }
    if (localNotificationDedupe.has(referenceId)) return false;
    localNotificationDedupe.set(referenceId, now + SUBMISSION_DEDUPE_TTL_MS);
    return true;
  }

  const submissionNotifySchema = z.object({
    type: z.enum(['enquiry', 'quote', 'cyber', 'cyber_service']),
    referenceId: z.string().trim().regex(/^[A-Za-z0-9_-]{6,64}$/),
    fullName: z.string().trim().min(1).max(120),
    email: z.string().trim().max(160).optional(),
    phone: z.string().trim().max(40).optional(),
    organisation: z.string().trim().max(140).optional(),
    subject: z.string().trim().max(160).optional(),
    message: z.string().trim().max(3000).optional(),
    projectTitle: z.string().trim().max(160).optional(),
    projectType: z.string().trim().max(80).optional(),
    estimatedBudget: z.string().trim().max(80).optional(),
    preferredContact: z.string().trim().max(32).optional(),
    totalKes: z.number().finite().min(0).max(100_000_000).optional(),
    servicesSummary: z.string().trim().max(600).optional(),
    serviceTitle: z.string().trim().max(140).optional(),
    serviceCategory: z.string().trim().max(80).optional(),
    documentsNote: z.string().trim().max(500).optional(),
    preferredTimeframe: z.string().trim().max(120).optional(),
    targetUrl: z.string().trim().max(400).optional(),
    authorizationConfirmed: z.boolean().optional(),
  });

  const localInteractionAlertDedupe = new Map();
  const localDailyReportDedupe = new Map();
  const INTERACTION_ALERT_COOLDOWN_MS = 5 * 60_000; // 5-min cooldown per session+button
  const DAILY_REPORT_DEDUPE_TTL_MS = 48 * 60 * 60_000;

  function resolveBusinessRecipients(siteSettings) {
    const extras = [];
    if (isValidEmailAddress(siteSettings?.enquiryNotificationEmail)) {
      extras.push(siteSettings.enquiryNotificationEmail);
    }
    if (isValidEmailAddress(siteSettings?.email)) {
      extras.push(siteSettings.email);
    }
    return resolveNotificationRecipients(DEFAULT_BUSINESS_NOTIFICATION_RECIPIENTS, extras);
  }

  function isValidCronRequest(req) {
    const configuredSecret = String(options.cronSecret ?? process.env.CRON_SECRET ?? '').trim();
    if (!configuredSecret) return false;
    const token = extractBearerToken(req);
    if (!token || token.length !== configuredSecret.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(configuredSecret));
    } catch {
      return false;
    }
  }

  async function claimInteractionAlertDedupe(sessionId, type) {
    const bucketKey = `${sessionId}:${type}`;
    const redisKey = `gd:notify:click:${bucketKey}`;
    if (redisConfigured && typeof redisClient?.exec === 'function') {
      try {
        const res = await redisClient.exec(['SET', redisKey, '1', 'NX', 'EX', 300]);
        return res === 'OK';
      } catch {
        // Fall through to bounded in-memory dedupe
      }
    }
    const now = nowFn();
    for (const [k, exp] of localInteractionAlertDedupe.entries()) {
      if (exp <= now) localInteractionAlertDedupe.delete(k);
    }
    if (localInteractionAlertDedupe.size > 5_000) localInteractionAlertDedupe.clear();
    if (localInteractionAlertDedupe.has(bucketKey)) return false;
    localInteractionAlertDedupe.set(bucketKey, now + INTERACTION_ALERT_COOLDOWN_MS);
    return true;
  }

  async function claimDailyReportDedupe(dateKey) {
    const redisKey = `gd:notify:daily_report:${dateKey}`;
    if (redisConfigured && typeof redisClient?.exec === 'function') {
      try {
        const res = await redisClient.exec(['SET', redisKey, '1', 'NX', 'EX', 172_800]);
        return res === 'OK';
      } catch {
        // Fall through to bounded in-memory dedupe
      }
    }
    const now = nowFn();
    for (const [k, exp] of localDailyReportDedupe.entries()) {
      if (exp <= now) localDailyReportDedupe.delete(k);
    }
    if (localDailyReportDedupe.has(dateKey)) return false;
    localDailyReportDedupe.set(dateKey, now + DAILY_REPORT_DEDUPE_TTL_MS);
    return true;
  }

  function resolvePortalBaseUrl(req) {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const hostOnly = rawHost.split(':')[0].toLowerCase();
    const isAllowedHost =
      hostOnly === 'geniusdigital.co.ke' ||
      hostOnly.endsWith('.geniusdigital.co.ke') ||
      hostOnly === 'localhost' ||
      hostOnly === '127.0.0.1';
    const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    return isAllowedHost
      ? `${proto === 'http' ? 'http' : 'https'}://${rawHost}`
      : 'https://www.geniusdigital.co.ke';
  }

  app.post('/api/notifications/submission', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, private');
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ ok: false, error: 'Invalid request origin.' });
      return;
    }

    const clientIp = req.ip || 'unknown';
    const allowed = await enforceRateLimit(
      res,
      'submission-notify',
      clientIp,
      8,
      10 * 60_000,
      'Too many notification requests. Please wait before trying again.',
    );
    if (!allowed) return;

    const parsed = submissionNotifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid submission notification payload.' });
      return;
    }

    if (!emailConfigured || typeof mailer.sendNotificationEmail !== 'function') {
      res.status(200).json({ ok: false, sent: false, skipped: true, code: 'email-not-configured' });
      return;
    }

    const d = parsed.data;
    const isFresh = await claimNotificationDedupe(d.referenceId);
    if (!isFresh) {
      res.status(200).json({ ok: true, sent: false, skipped: true, reason: 'duplicate' });
      return;
    }

    const siteSettings = await loadPublicEmailSettings();
    if (siteSettings?.enquiryNotificationsEnabled === false) {
      res.status(200).json({ ok: true, sent: false, skipped: true, reason: 'notifications-disabled' });
      return;
    }

    const recipients = resolveBusinessRecipients(siteSettings);
    if (recipients.length === 0) {
      res.status(200).json({ ok: false, sent: false, skipped: true, reason: 'no-recipient-configured' });
      return;
    }

    const senderName = siteSettings?.emailSenderName || siteSettings?.businessName || 'Genius Digital';
    const rows = [
      { label: 'Name', value: d.fullName },
      { label: 'Email', value: d.email },
      { label: 'Phone / WhatsApp', value: d.phone },
      { label: 'Organisation', value: d.organisation },
      { label: 'Preferred Contact', value: d.preferredContact },
      { label: 'Subject', value: d.subject },
      { label: 'Service', value: d.serviceTitle },
      { label: 'Category', value: d.serviceCategory },
      { label: 'Project Title', value: d.projectTitle },
      { label: 'Project Type', value: d.projectType },
      { label: 'Estimated Budget', value: d.estimatedBudget },
      {
        label: 'Estimated Total',
        value:
          typeof d.totalKes === 'number'
            ? `KES ${Math.round(d.totalKes).toLocaleString('en-KE')}`
            : undefined,
      },
      { label: 'Selected Services', value: d.servicesSummary },
      { label: 'Preferred Timeframe', value: d.preferredTimeframe },
      { label: 'Target URL', value: d.targetUrl, isUrl: true },
      {
        label: 'Authorization Confirmed',
        value:
          typeof d.authorizationConfirmed === 'boolean'
            ? d.authorizationConfirmed
              ? 'Yes'
              : 'No'
            : undefined,
      },
      { label: 'Documents Note', value: d.documentsNote },
    ];

    const tabMap = {
      enquiry: 'enquiries',
      quote: 'quotes',
      cyber: 'cyber',
      cyber_service: 'cyber',
    };
    const portalUrl = `${resolvePortalBaseUrl(req)}/admin/${tabMap[d.type]}`;

    const result = await mailer.sendNotificationEmail({
      to: recipients,
      replyTo: d.email && isValidEmailAddress(d.email) ? d.email : undefined,
      senderName,
      type: d.type,
      referenceId: d.referenceId,
      rows,
      message: d.message || '',
      portalUrl,
    });

    if (!result.ok) {
      res.status(200).json({
        ok: false,
        sent: false,
        code: result.code || 'email-delivery-failed',
        recipientCount: recipients.length,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      sent: true,
      recipientCount: recipients.length,
    });
  });

  app.post('/api/chat', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`chat:${clientIp}`, 25, 60_000)) {
      res.status(429).json({ error: 'Rate limit reached. Please try again in a minute or message us on WhatsApp.' });
      return;
    }

    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid question.' });
      return;
    }

    const userMessage = sanitizeText(parsed.data.message);
    const knowledge = parsed.data.knowledge || {};
    const businessName = knowledge.businessName || 'Genius Digital';
    const location = knowledge.location || '';
    const email = knowledge.email || '';
    const whatsapp = knowledge.whatsappDisplay || '';
    const taxRatePct = typeof knowledge.taxRatePct === 'number' ? knowledge.taxRatePct : 0;
    const services = knowledge.services || [];
    const faqs = knowledge.faqs || [];

    const fallback = buildFaqFallback(userMessage, faqs, services, whatsapp, email);

    if (!aiClient) {
      res.json({
        reply: fallback.reply,
        source: 'approved-faq',
        unresolved: fallback.unresolved,
        suggestedRoute: fallback.suggestedRoute,
      });
      return;
    }

    try {
      const servicesText = services
        .map(
          (s) =>
            `- ${sanitizeText(s.title)}: ${sanitizeText(s.shortSummary)} (Guide from KES ${Math.round(s.startingPriceKes).toLocaleString('en-KE')} ${sanitizeText(s.unitLabel)})`,
        )
        .join('\n');

      const faqsText = faqs
        .map((f) => `Q: ${sanitizeText(f.question)}\nA: ${sanitizeText(f.answer)}`)
        .join('\n\n');

      const historyText = (parsed.data.history || [])
        .slice(-6)
        .map((h) => `${h.role === 'user' ? 'Visitor' : 'Assistant'}: ${sanitizeText(h.text)}`)
        .join('\n');

      const systemInstruction = `You are the official website assistant for ${businessName}, based in ${location}.
Strict rules:
1. Answer ONLY using the approved business information below. Do NOT invent prices, turnaround guarantees, testimonials, client names, awards, years in business, or legal/tax policies.
2. Never claim a quote is approved, a payment received, or a project booked.
3. Never ask for passwords, card details, M-Pesa PINs, or sensitive personal data.
4. Working tax rate is currently ${taxRatePct}% until confirmed by the owner. All displayed prices are estimates in KES and final pricing depends on confirmed scope.
5. Keep replies concise (2 to 4 clear sentences), warm, and practical. Point visitors to relevant pages (Services, Portfolio, Pricing, Request a Quote, or Contact).
6. If the visitor asks something outside the approved facts, clearly say you don't have a confirmed answer in the approved business guide and offer WhatsApp (${whatsapp}) or email (${email}) handoff. Begin that exact refusal with "[UNRESOLVED]" so the interface can offer follow-up.

Approved contact details:
- Email: ${email}
- WhatsApp: ${whatsapp}
- Location: ${location}

Approved services and current KES estimate guides:
${servicesText || 'No service list supplied.'}

Approved FAQs:
${faqsText || 'No FAQs supplied.'}`;

      const promptInput = historyText
        ? `Conversation context:\n${historyText}\n\nLatest visitor question: ${userMessage}`
        : userMessage;

      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: promptInput,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const rawReply = (interaction.output_text || '').trim();
      if (!rawReply) {
        res.json({
          reply: fallback.reply,
          source: 'approved-faq',
          unresolved: fallback.unresolved,
          suggestedRoute: fallback.suggestedRoute,
        });
        return;
      }

      const unresolved = rawReply.startsWith('[UNRESOLVED]');
      const cleanReply = rawReply.replace(/^\[UNRESOLVED\]\s*/, '').trim();
      const lowerReply = cleanReply.toLowerCase();
      let suggestedRoute = null;
      if (lowerReply.includes('request a quote') || lowerReply.includes('quotation')) {
        suggestedRoute = 'quote';
      } else if (lowerReply.includes('portfolio')) {
        suggestedRoute = 'portfolio';
      } else if (lowerReply.includes('services page')) {
        suggestedRoute = 'services';
      } else if (lowerReply.includes('contact page')) {
        suggestedRoute = 'contact';
      }

      res.json({
        reply: cleanReply,
        source: 'ai-assistant',
        unresolved,
        suggestedRoute,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upstream assistant unavailable';
      console.error('Chat endpoint fallback triggered:', msg);
      res.json({
        reply: fallback.reply,
        source: 'approved-faq',
        unresolved: fallback.unresolved,
        suggestedRoute: fallback.suggestedRoute,
      });
    }
  });

  // Client Project Portal & Future M-Pesa Daraja Readiness
  const mpesaConfigured = Boolean(
    process.env.MPESA_CONSUMER_KEY &&
      process.env.MPESA_CONSUMER_SECRET &&
      process.env.MPESA_SHORTCODE &&
      process.env.MPESA_PASSKEY &&
      process.env.MPESA_CALLBACK_URL,
  );

  app.get('/api/portal/info', (_req, res) => {
    res.json({
      hashRouting: true,
      mpesaConfigured,
      blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      maxInlineFileBytes: 600 * 1024,
    });
  });

  app.get('/api/mpesa/status', (_req, res) => {
    res.json({
      configured: mpesaConfigured,
      environment: mpesaConfigured
        ? process.env.MPESA_ENV === 'production'
          ? 'production'
          : 'sandbox'
        : 'not-configured',
    });
  });

  app.post('/api/mpesa/stk-push', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`mpesa:${clientIp}`, 10, 60_000)) {
      res.status(429).json({ error: 'Too many payment requests. Please wait a minute and try again.' });
      return;
    }

    const parsed = mpesaStkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment initiation request.' });
      return;
    }

    if (!mpesaConfigured) {
      res.status(501).json({
        configured: false,
        error:
          'M-Pesa STK Push is not yet configured on this server. No payment has been initiated or marked paid. Contact Genius Digital via WhatsApp or Email for verified payment details.',
      });
      return;
    }

    res.status(501).json({
      configured: true,
      error:
        'M-Pesa environment variables are present, awaiting owner activation of the live Safaricom Daraja STK endpoint.',
    });
  });

  app.post('/api/mpesa/callback', (req, res) => {
    const expectedSecret = process.env.MPESA_WEBHOOK_TOKEN || '';
    if (expectedSecret) {
      const provided = String(req.headers['x-webhook-token'] || '');
      if (!safeCompareStrings(provided, expectedSecret)) {
        res.status(401).json({ error: 'Unauthorized callback.' });
        return;
      }
    }
    const stkCallback = req.body?.Body?.stkCallback;
    const resultCode = typeof stkCallback?.ResultCode === 'number' ? stkCallback.ResultCode : null;
    if (resultCode === null) {
      res.status(400).json({ error: 'Invalid callback payload.' });
      return;
    }
    res.json({ ResultCode: 0, ResultDesc: 'Accepted for server-side reconciliation' });
  });

  // --- Module 05: Authenticated Media Validation & SVG Sanitization ---
  const MAX_INLINE_BYTES = 500 * 1024;
  const MAX_COMPRESSIBLE_IMAGE_BYTES = 15 * 1024 * 1024;

  const SERVER_IMAGE_MIMES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml',
  ]);
  const SERVER_VIDEO_MIMES = new Set([
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'video/ogg',
  ]);
  const SERVER_DOC_MIMES = new Set([
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ]);
  const BLOCKED_EXT_RE = /\.(php|phtml|js|mjs|cjs|ts|tsx|jsx|sh|bash|exe|bat|cmd|com|scr|msi|dll|html|htm|xhtml|xml|asp|aspx|jsp|jar|ps1|vbs|py|rb|pl|cgi)(?:\.|$)/i;

  function sanitizeSafeFileName(raw) {
    const base = String(raw || '')
      .replace(/\0/g, '')
      .replace(/^.*[\\/]/, '')
      .replace(/[^a-zA-Z0-9._\- ]+/g, '-')
      .replace(/\.{2,}/g, '.')
      .trim()
      .slice(0, 160);
    return base || 'media-file';
  }

  function sanitizeSvgMarkup(rawSvg) {
    let svg = String(rawSvg || '').replace(/\0/g, '').trim();
    if (!svg) return { ok: false, error: 'SVG file is empty.' };
    if (/<!\s*(doctype|entity)\b/i.test(svg)) {
      return { ok: false, error: 'SVG files containing DOCTYPE or XML entities are blocked for security.' };
    }
    const openMatch = svg.match(/<svg\b[\s\S]*?>/i);
    if (!openMatch || !/<\/svg\s*>/i.test(svg)) {
      return { ok: false, error: 'File does not contain a valid <svg> root element.' };
    }

    // Slice to root SVG element only (strips leading/trailing HTML or XML processing instructions)
    const startIdx = svg.search(/<svg\b/i);
    const endIdx = svg.toLowerCase().lastIndexOf('</svg>');
    svg = svg.slice(startIdx, endIdx + 6);

    // Remove dangerous container & executable tags
    const dangerousTags = [
      'script',
      'foreignObject',
      'iframe',
      'object',
      'embed',
      'applet',
      'link',
      'meta',
      'base',
      'handler',
      'animate',
      'animateTransform',
      'animateMotion',
      'set',
    ];
    for (const tag of dangerousTags) {
      const pairRe = new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
      const selfRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
      svg = svg.replace(pairRe, '').replace(selfRe, '');
    }

    // Strip dangerous CSS constructs inside <style> tags
    svg = svg.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_full, css) => {
      const lowerCss = String(css || '').toLowerCase();
      if (
        lowerCss.includes('@import') ||
        lowerCss.includes('javascript:') ||
        lowerCss.includes('vbscript:') ||
        lowerCss.includes('expression(') ||
        /url\s*\(\s*['"]?\s*(https?:|data:|javascript:|vbscript:)/i.test(lowerCss)
      ) {
        return '';
      }
      return `<style>${String(css).replace(/<\/?/g, '')}</style>`;
    });

    // Remove inline event handler attributes (on*=)
    svg = svg.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

    // Remove unsafe href / xlink:href / src / action / formaction attribute values
    svg = svg.replace(
      /\s+((?:xlink:)?href|src|action|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (match, attr, dVal, sVal, uVal) => {
        const val = String(dVal ?? sVal ?? uVal ?? '').trim();
        if (!val || val.startsWith('#')) return match;
        return '';
      },
    );

    // Strip inline style attributes carrying dangerous urls
    svg = svg.replace(/\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (match, dVal, sVal) => {
      const val = String(dVal ?? sVal ?? '').toLowerCase();
      if (
        val.includes('javascript:') ||
        val.includes('vbscript:') ||
        val.includes('expression(') ||
        val.includes('url(')
      ) {
        return '';
      }
      return match;
    });

    if (/<script\b|\bon[a-z]+\s*=|javascript:/i.test(svg)) {
      return { ok: false, error: 'SVG contained unsafe executable markup and was rejected.' };
    }

    const sizeBytes = Buffer.byteLength(svg, 'utf8');
    if (sizeBytes <= 0 || sizeBytes > MAX_INLINE_BYTES) {
      return {
        ok: false,
        error: `Sanitized SVG must be 500 KB or smaller (got ${Math.ceil(sizeBytes / 1024)} KB).`,
      };
    }

    return { ok: true, sanitizedSvg: svg, sizeBytes };
  }

  async function requireMediaAdmin(req, res) {
    res.setHeader('Cache-Control', 'no-store, private');
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ ok: false, error: 'Forbidden: invalid request origin or header.' });
      return null;
    }
    const { session, reason } = await inspectAdminSessionAsync(req);
    if (reason === 'storage-unavailable') {
      res.status(503).json({ ok: false, error: 'Session verification storage is temporarily unavailable.' });
      return null;
    }
    if (!session) {
      res.status(401).json({ ok: false, error: 'Administrator sign-in is required to manage media.' });
      return null;
    }
    if (otpRequired && !session.otp) {
      res.status(403).json({
        ok: false,
        code: 'otp-required',
        error: 'Complete two-factor email verification before managing media.',
      });
      return null;
    }
    return session;
  }

  app.post('/api/media/validate', async (req, res) => {
    const session = await requireMediaAdmin(req, res);
    if (!session) return;

    const rawName = String(req.body?.fileName || '');
    const mimeType = String(req.body?.mimeType || '').toLowerCase().trim();
    const sizeBytes = Number(req.body?.sizeBytes);
    const folder = sanitizeText(req.body?.folder || 'General Media').slice(0, 60);

    if (!rawName || rawName.includes('..') || rawName.includes('\0') || /[\\/]/.test(rawName)) {
      res.status(400).json({ ok: false, error: 'Invalid filename rejected for security.' });
      return;
    }
    if (BLOCKED_EXT_RE.test(rawName)) {
      res.status(400).json({ ok: false, error: 'Executable or script file types are blocked.' });
      return;
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      res.status(400).json({ ok: false, error: 'Selected file appears empty or has an invalid size.' });
      return;
    }

    let mediaKind = null;
    if (SERVER_IMAGE_MIMES.has(mimeType)) mediaKind = 'image';
    else if (SERVER_VIDEO_MIMES.has(mimeType)) mediaKind = 'video';
    else if (SERVER_DOC_MIMES.has(mimeType)) mediaKind = 'document';

    if (!mediaKind) {
      res.status(415).json({ ok: false, error: `Unsupported file type: ${mimeType || 'unknown'}.` });
      return;
    }

    const cloudBlobConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
    const isCompressibleImage =
      mimeType === 'image/png' || mimeType === 'image/jpeg' || mimeType === 'image/webp';

    if (mediaKind === 'video' && !cloudBlobConfigured) {
      res.status(413).json({
        ok: false,
        error:
          'Direct binary video uploads require external object storage (BLOB_READ_WRITE_TOKEN is not configured). Register an HTTPS video URL instead.',
      });
      return;
    }
    if (isCompressibleImage && sizeBytes > MAX_COMPRESSIBLE_IMAGE_BYTES) {
      res.status(413).json({
        ok: false,
        error: 'Image exceeds the 15 MB upload limit. Please compress it first or link an HTTPS URL.',
      });
      return;
    }
    if (!isCompressibleImage && sizeBytes > MAX_INLINE_BYTES && !cloudBlobConfigured) {
      res.status(413).json({
        ok: false,
        error: `Inline persistent storage supports up to 500 KB for this file type (${Math.ceil(sizeBytes / 1024)} KB selected). Link an HTTPS URL or configure BLOB_READ_WRITE_TOKEN for larger files.`,
      });
      return;
    }

    const safeFileName = sanitizeSafeFileName(rawName);
    const visibility = folder.toLowerCase() === 'client documents' ? 'private' : 'public';

    res.json({
      ok: true,
      safeFileName,
      mediaKind,
      visibility,
      maxInlineBytes: MAX_INLINE_BYTES,
      cloudBlobConfigured,
    });
  });

  async function requireMediaAdminMiddleware(req, res, next) {
    const session = await requireMediaAdmin(req, res);
    if (!session) return;
    req.adminSession = session;
    next();
  }

  app.post(
    '/api/media/sanitize-svg',
    requireMediaAdminMiddleware,
    express.json({ limit: '700kb' }),
    async (req, res) => {
      const clientIp = req.ip || 'unknown';
      const allowed = await enforceRateLimit(
        res,
        'svg',
        clientIp,
        30,
        60_000,
        'Too many SVG sanitization requests. Wait a moment.',
      );
      if (!allowed) return;

    const rawSvg = req.body?.svg;
    if (typeof rawSvg !== 'string') {
      res.status(400).json({ ok: false, error: 'SVG text payload is required.' });
      return;
    }
    if (Buffer.byteLength(rawSvg, 'utf8') > MAX_INLINE_BYTES + 100_000) {
      res.status(413).json({ ok: false, error: 'SVG exceeds maximum allowed size (500 KB).' });
      return;
    }

    const result = sanitizeSvgMarkup(rawSvg);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }

    res.json({
      ok: true,
      sanitizedSvg: result.sanitizedSvg,
      sizeBytes: result.sizeBytes,
    });
  });

  // --- First-Party Website Analytics Ingestion & Protected Admin Endpoints ---
  const analyticsStore = options.analyticsStore || createAnalyticsStore({ persistentFile: !isVercel });

  const analyticsCollectSchema = z
    .object({
      type: z.enum(['page_view', 'service_view', 'quote_click', 'whatsapp_click', 'heartbeat', 'leave']),
      path: z.string().trim().min(1).max(120),
      landingPath: z.string().trim().min(1).max(120).optional(),
      serviceId: z.string().trim().max(80).optional(),
      serviceTitle: z.string().trim().max(120).optional(),
      actionLabel: z.string().trim().max(80).optional(),
      targetUrl: z.string().trim().max(240).optional(),
      visitorId: z
        .string()
        .trim()
        .regex(/^[a-zA-Z0-9_-]{8,64}$/, 'Invalid anonymous visitor identifier'),
      sessionId: z
        .string()
        .trim()
        .regex(/^[a-zA-Z0-9_-]{8,64}$/, 'Invalid anonymous session identifier'),
      referrer: z.string().trim().max(500).optional(),
      utmSource: z.string().trim().max(80).optional(),
      utmMedium: z.string().trim().max(80).optional(),
      utmCampaign: z.string().trim().max(80).optional(),
      device: z.enum(['Mobile', 'Tablet', 'Desktop']).optional(),
      browser: z
        .enum(['Chrome', 'Safari', 'Firefox', 'Edge', 'Opera', 'Samsung Internet', 'Other'])
        .optional(),
      isReturning: z.boolean().optional(),
      clientTimestamp: z.union([z.number().finite(), z.string().max(40)]).optional(),
      isAdmin: z.boolean().optional(),
    })
    .strict();

  function isAllowedAnalyticsOrigin(req) {
    const originHeader = String(req.headers.origin || '').trim();
    if (!originHeader) return true; // sendBeacon / non-CORS same-origin navigations may omit Origin
    try {
      const originUrl = new URL(originHeader);
      const originHost = originUrl.hostname.toLowerCase();
      const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .split(':')[0]
        .trim()
        .toLowerCase();
      if (reqHost && originHost === reqHost) return true;
      if (originHost === 'localhost' || originHost === '127.0.0.1') return true;
      if (originHost === 'geniusdigital.co.ke' || originHost.endsWith('.geniusdigital.co.ke')) {
        return true;
      }
      if (originHost.endsWith('.run.app')) return true;
      return false;
    } catch {
      return false;
    }
  }

  async function dispatchInteractionAlert(req, payload, recorded) {
    if (!emailConfigured || typeof mailer.sendNotificationEmail !== 'function') return;
    const isFresh = await claimInteractionAlertDedupe(payload.sessionId, payload.type);
    if (!isFresh) return;

    const siteSettings = await loadPublicEmailSettings();
    if (siteSettings?.enquiryNotificationsEnabled === false) return;

    const recipients = resolveBusinessRecipients(siteSettings);
    if (recipients.length === 0) return;

    const eventLabel =
      payload.type === 'whatsapp_click'
        ? 'WhatsApp Contact Button Clicked'
        : 'Request a Quote Button Clicked';
    const refId = `CLICK-${payload.type === 'whatsapp_click' ? 'WA' : 'QT'}-${String(recorded.eventId || '')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(-8)
      .toUpperCase()}`;

    await mailer.sendNotificationEmail({
      to: recipients,
      senderName: siteSettings?.emailSenderName || siteSettings?.businessName || 'Genius Digital',
      type: payload.type,
      referenceId: refId,
      rows: [
        { label: 'Event Type', value: eventLabel },
        { label: 'Timestamp (UTC)', value: recorded.createdAt || new Date().toISOString() },
        { label: 'Page Visited', value: recorded.path || payload.path },
        { label: 'Button Label', value: recorded.actionLabel || payload.actionLabel },
        { label: 'Traffic Source', value: recorded.source === 'Search' ? 'Organic Search' : recorded.source },
        { label: 'Device Category', value: recorded.device },
        { label: 'Browser Category', value: recorded.browser },
        { label: 'Visitor Type', value: recorded.visitorType === 'returning' ? 'Returning Visitor' : 'New Visitor' },
        ...(recorded.targetUrl ? [{ label: 'Target Link', value: recorded.targetUrl, isUrl: true }] : []),
      ],
      message: '',
      portalUrl: `${resolvePortalBaseUrl(req)}/admin/analytics`,
    });
  }

  app.post(
    '/api/analytics/collect',
    express.text({ type: 'text/plain', limit: '8kb' }),
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store, private');
      if (!isAllowedAnalyticsOrigin(req)) {
        res.status(403).json({ ok: false, error: 'Forbidden origin.' });
        return;
      }

      // Respect explicit Do Not Track / Global Privacy Control headers
      const dnt = String(req.headers.dnt || '').trim();
      const gpc = String(req.headers['sec-gpc'] || '').trim();
      if (dnt === '1' || gpc === '1') {
        res.status(202).json({ ok: true, ignored: true, reason: 'privacy_opt_out' });
        return;
      }

      let rawBody = req.body;
      if (typeof rawBody === 'string') {
        if (Buffer.byteLength(rawBody, 'utf8') > 8 * 1024) {
          res.status(413).json({ ok: false, error: 'Payload too large.' });
          return;
        }
        try {
          rawBody = JSON.parse(rawBody);
        } catch {
          res.status(400).json({ ok: false, error: 'Invalid JSON payload.' });
          return;
        }
      }

      const parsed = analyticsCollectSchema.safeParse(rawBody);
      if (!parsed.success) {
        res.status(400).json({ ok: false, error: 'Invalid analytics event payload.' });
        return;
      }

      const payload = parsed.data;
      const cookieSessionCheck = await inspectAdminSessionAsync(req);
      const hasAdminCookie = Boolean(cookieSessionCheck.session);
      const hasOwnerBearer = hasAdminCookie ? true : await isVerifiedAdminBearer(req);
      const isAdminExcluded = Boolean(payload.isAdmin || hasAdminCookie || hasOwnerBearer);

      const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim();

      const result = analyticsStore.ingestEvent({
        type: payload.type,
        rawPath: payload.path,
        rawLandingPath: payload.landingPath,
        serviceId: payload.serviceId,
        serviceTitle: payload.serviceTitle,
        actionLabel: payload.actionLabel,
        targetUrl: payload.targetUrl,
        visitorId: payload.visitorId,
        sessionId: payload.sessionId,
        rawReferrer: payload.referrer,
        utmSource: payload.utmSource,
        utmMedium: payload.utmMedium,
        utmCampaign: payload.utmCampaign,
        deviceHint: payload.device,
        browserHint: payload.browser,
        isReturningHint: payload.isReturning,
        clientTimestamp: payload.clientTimestamp,
        userAgent: req.headers['user-agent'] || '',
        requestHost,
        rawIp: req.ip || 'unknown',
        isAdminExcluded,
      });

      if (!result.ok) {
        res.status(result.status || 400).json({ ok: false, error: result.error });
        return;
      }

      // Trigger non-blocking immediate alert email for key button clicks (Quote / WhatsApp)
      if (
        result.action === 'recorded' &&
        (payload.type === 'quote_click' || payload.type === 'whatsapp_click')
      ) {
        void dispatchInteractionAlert(req, payload, result).catch(() => {
          // Best-effort alert; delivery errors are safely logged in server/email.mjs
        });
      }

      res.status(202).json(result);
    },
  );

  async function requireAnalyticsAdmin(req, res) {
    res.setHeader('Cache-Control', 'no-store, private');
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ ok: false, error: 'Administrator Google authentication token required.' });
      return null;
    }
    try {
      const decoded = await verifyIdTokenFn(idToken);
      if (!decoded) {
        res.status(401).json({ ok: false, error: 'Invalid or expired authentication token.' });
        return null;
      }
      const access = await checkAdminAnalyticsAccess(idToken, decoded);
      if (!access.allowed) {
        res.status(403).json({ ok: false, error: access.reason || 'Forbidden.' });
        return null;
      }
      return access;
    } catch {
      res.status(401).json({ ok: false, error: 'Unable to authenticate request.' });
      return null;
    }
  }

  app.get('/api/analytics/live', async (req, res) => {
    const access = await requireAnalyticsAdmin(req, res);
    if (!access) return;
    res.json({
      ok: true,
      live: analyticsStore.getLiveSnapshot(),
      storageMode: analyticsStore.getStorageMode(),
    });
  });

  app.get('/api/analytics/summary', async (req, res) => {
    const access = await requireAnalyticsAdmin(req, res);
    if (!access) return;
    const rawDays = Number(req.query.days);
    const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(365, Math.round(rawDays))) : 365;
    res.json({
      ok: true,
      days,
      events: analyticsStore.getEvents(days),
      live: analyticsStore.getLiveSnapshot(),
      storageMode: analyticsStore.getStorageMode(),
      emailConfigured,
      notificationRecipients: DEFAULT_BUSINESS_NOTIFICATION_RECIPIENTS,
    });
  });

  async function handleDailyReport(req, res) {
    res.setHeader('Cache-Control', 'no-store, private');
    const isCronAuth = isValidCronRequest(req);
    if (!isCronAuth) {
      const access = await requireAnalyticsAdmin(req, res);
      if (!access) return;
    }

    const input = req.method === 'POST' ? { ...(req.query || {}), ...(req.body || {}) } : req.query || {};
    const requestedDate = typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : (() => {
          // Scheduled cron defaults to yesterday UTC (completed day); admin preview defaults to today UTC
          const d = new Date(nowFn());
          if (isCronAuth) d.setUTCDate(d.getUTCDate() - 1);
          return getUtcDateKey(d);
        })();

    const dryRun =
      input.dryRun === '1' || input.dryRun === 'true' || input.dryRun === true;
    const force =
      !isCronAuth && (input.force === '1' || input.force === 'true' || input.force === true);

    const summary = analyticsStore.getDailySummary(requestedDate);
    const siteSettings = await loadPublicEmailSettings();
    const recipients = resolveBusinessRecipients(siteSettings);

    if (dryRun) {
      res.json({
        ok: true,
        dateKey: requestedDate,
        summary,
        email: {
          configured: emailConfigured,
          sent: false,
          skipped: true,
          reason: 'dry_run',
          recipientCount: recipients.length,
        },
        notificationRecipients: recipients,
      });
      return;
    }

    if (!emailConfigured || typeof mailer.sendDailyVisitorReportEmail !== 'function') {
      res.json({
        ok: false,
        dateKey: requestedDate,
        summary,
        email: {
          configured: false,
          sent: false,
          skipped: true,
          reason: 'email-not-configured',
          recipientCount: recipients.length,
        },
        notificationRecipients: recipients,
      });
      return;
    }

    if (!force) {
      const isFresh = await claimDailyReportDedupe(requestedDate);
      if (!isFresh) {
        res.json({
          ok: true,
          dateKey: requestedDate,
          summary,
          email: {
            configured: true,
            sent: false,
            skipped: true,
            reason: 'already-sent-for-date',
            recipientCount: recipients.length,
          },
          notificationRecipients: recipients,
        });
        return;
      }
    }

    const sendResult = await mailer.sendDailyVisitorReportEmail({
      to: recipients,
      senderName: siteSettings?.emailSenderName || siteSettings?.businessName || 'Genius Digital',
      summary,
      portalUrl: `${resolvePortalBaseUrl(req)}/admin/analytics`,
    });

    res.json({
      ok: Boolean(sendResult.ok),
      dateKey: requestedDate,
      summary,
      email: {
        configured: true,
        sent: Boolean(sendResult.ok),
        skipped: false,
        ...(sendResult.code ? { code: sendResult.code } : {}),
        recipientCount: recipients.length,
        ...(Array.isArray(sendResult.recipientsMasked)
          ? { recipientsMasked: sendResult.recipientsMasked }
          : {}),
      },
      notificationRecipients: recipients,
    });
  }

  app.get('/api/analytics/daily-report', handleDailyReport);
  app.post('/api/analytics/daily-report', handleDailyReport);

  return app;
}
