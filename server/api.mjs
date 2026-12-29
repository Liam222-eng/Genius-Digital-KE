import express from 'express';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { fetchPublicMediaOgImage, renderServiceOgHtml, renderSitemapXml } from './service-og.mjs';

dotenv.config();

// Basic in-memory sliding-window rate limiter per IP (best-effort in serverless)
const rateBuckets = new Map();
function isRateLimited(key, maxRequests, windowMs) {
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const fresh = prev.filter((ts) => now - ts < windowMs);
  if (fresh.length >= maxRequests) {
    rateBuckets.set(key, fresh);
    return true;
  }
  fresh.push(now);
  rateBuckets.set(key, fresh);
  return false;
}

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, list] of rateBuckets.entries()) {
    const fresh = list.filter((ts) => now - ts < 120_000);
    if (fresh.length === 0) rateBuckets.delete(k);
    else rateBuckets.set(k, fresh);
  }
}, 60_000);
if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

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

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const isVercel = Boolean(process.env.VERCEL);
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
  const fallbackBootSecret = crypto.randomBytes(32).toString('hex');
  const revokedSessionIds = new Set();
  let claimedAdminCredential = null;

  function getEnvAdminCreds() {
    const u = (process.env.ADMIN_USERNAME || '').trim();
    const p = process.env.ADMIN_PASSWORD || '';
    if (u.length >= 2 && p.length >= 1) {
      return { username: u, password: p };
    }
    return null;
  }

  function getSigningSecret() {
    if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
      return process.env.SESSION_SECRET;
    }
    const envCreds = getEnvAdminCreds();
    if (envCreds) {
      return crypto
        .createHmac('sha256', envCreds.password)
        .update(`gd-admin-session-v1:${envCreds.username}`)
        .digest('hex');
    }
    return fallbackBootSecret;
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
      `Expires=${new Date(Date.now() + safeMaxAge * 1000).toUTCString()}`,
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
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) return true;
    if (req.headers['x-requested-with']) return true;
    const origin = req.headers.origin;
    if (!origin) return false;
    try {
      const originHost = new URL(String(origin)).host.toLowerCase();
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      return Boolean(expectedHost && originHost === expectedHost);
    } catch {
      return false;
    }
  }

  function createAdminSession(username, existingSid = null, existingAbsExp = null) {
    const now = Date.now();
    const sid = existingSid || crypto.randomBytes(16).toString('hex');
    const absExp = existingAbsExp && existingAbsExp > now ? existingAbsExp : now + MAX_SESSION_MS;
    const idleExp = Math.min(absExp, now + IDLE_TIMEOUT_MS);
    const payload = Buffer.from(
      JSON.stringify({
        u: username,
        sid,
        la: now,
        exp: absExp,
      }),
      'utf8',
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
    const maxAgeSec = Math.max(1, Math.floor((idleExp - now) / 1000));
    return {
      token: `${payload}.${sig}`,
      expiresAt: idleExp,
      absExpiresAt: absExp,
      maxAgeSec,
      lastActive: now,
    };
  }

  function extractSessionToken(req) {
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      const bearer = header.slice(7).trim();
      if (bearer.length > 20) return bearer;
    }
    const cookies = parseCookies(req);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    return typeof cookieToken === 'string' && cookieToken.length > 20 ? cookieToken : null;
  }

  function inspectAdminSession(req) {
    const token = extractSessionToken(req);
    if (!token) return { session: null, reason: 'missing', hasCookie: false };

    const parts = token.split('.');
    if (parts.length !== 2) return { session: null, reason: 'invalid', hasCookie: true };
    const [payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return { session: null, reason: 'invalid', hasCookie: true };

    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadB64)
      .digest('base64url');
    if (!safeCompareStrings(sigB64, expectedSig)) {
      return { session: null, reason: 'invalid', hasCookie: true };
    }

    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
      if (
        !parsed ||
        typeof parsed.u !== 'string' ||
        typeof parsed.exp !== 'number' ||
        typeof parsed.la !== 'number' ||
        typeof parsed.sid !== 'string'
      ) {
        return { session: null, reason: 'invalid', hasCookie: true };
      }

      if (revokedSessionIds.has(parsed.sid)) {
        return { session: null, reason: 'revoked', hasCookie: true };
      }

      const now = Date.now();
      if (now >= parsed.exp) {
        return { session: null, reason: 'expired', hasCookie: true };
      }
      if (now - parsed.la >= IDLE_TIMEOUT_MS) {
        return { session: null, reason: 'idle-timeout', hasCookie: true };
      }

      const idleExp = Math.min(parsed.exp, parsed.la + IDLE_TIMEOUT_MS);
      return {
        session: {
          username: parsed.u,
          sid: parsed.sid,
          lastActive: parsed.la,
          absExp: parsed.exp,
          expiresAt: new Date(idleExp).toISOString(),
          absExpiresAt: new Date(parsed.exp).toISOString(),
        },
        reason: null,
        hasCookie: true,
      };
    } catch {
      return { session: null, reason: 'invalid', hasCookie: true };
    }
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

  app.get('/api/admin/status', (req, res) => {
    const envCreds = getEnvAdminCreds();
    const mode = envCreds
      ? 'env'
      : claimedAdminCredential
        ? 'claimed'
        : isVercel
          ? 'env-missing'
          : 'setup-required';
    const { session, reason, hasCookie } = inspectAdminSession(req);
    if (!session && hasCookie) {
      clearSessionCookie(req, res);
    }
    res.json({
      mode,
      authenticated: Boolean(session),
      reason: session ? null : reason === 'missing' ? null : reason,
      username: session ? session.username : null,
      expiresAt: session ? session.expiresAt : null,
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
      mediaBlobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      passwordResetMode: envCreds ? 'env-var' : 'google-account',
    });
  });

  app.post('/api/admin/touch', (req, res) => {
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`admin-touch:${clientIp}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many session renewal requests.' });
      return;
    }
    const { session, reason } = inspectAdminSession(req);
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

    const renewed = createAdminSession(session.username, session.sid, session.absExp);
    setSessionCookie(req, res, renewed.token, renewed.maxAgeSec);
    res.json({
      authenticated: true,
      username: session.username,
      expiresAt: new Date(renewed.expiresAt).toISOString(),
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`admin-setup:${clientIp}`, 10, 5 * 60_000)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
      return;
    }

    if (getEnvAdminCreds() || claimedAdminCredential) {
      res.status(409).json({ error: 'Admin credentials are already configured.' });
      return;
    }

    if (isVercel) {
      res.status(503).json({
        error:
          'On Vercel, set ADMIN_USERNAME and ADMIN_PASSWORD in Project Settings → Environment Variables, then redeploy.',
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

    const created = createAdminSession(claimedAdminCredential.username);
    setSessionCookie(req, res, created.token, created.maxAgeSec);
    res.json({
      authenticated: true,
      username: claimedAdminCredential.username,
      mode: 'claimed',
      expiresAt: new Date(created.expiresAt).toISOString(),
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
    });
  });

  app.post('/api/admin/login', (req, res) => {
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`admin-login:${clientIp}`, 10, 5 * 60_000)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait 5 minutes and try again.' });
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
      const created = createAdminSession(envCreds.username);
      setSessionCookie(req, res, created.token, created.maxAgeSec);
      res.json({
        authenticated: true,
        username: envCreds.username,
        mode: 'env',
        expiresAt: new Date(created.expiresAt).toISOString(),
        idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
      });
      return;
    }

    if (isVercel) {
      res.status(503).json({
        error:
          'ADMIN_USERNAME and ADMIN_PASSWORD are not set in Vercel Environment Variables yet. Add them and redeploy.',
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

    const created = createAdminSession(claimedAdminCredential.username);
    setSessionCookie(req, res, created.token, created.maxAgeSec);
    res.json({
      authenticated: true,
      username: claimedAdminCredential.username,
      mode: 'claimed',
      expiresAt: new Date(created.expiresAt).toISOString(),
      idleTimeoutSeconds: IDLE_TIMEOUT_SEC,
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const { session } = inspectAdminSession(req);
    if (session?.sid) {
      revokedSessionIds.add(session.sid);
      if (revokedSessionIds.size > 5000) revokedSessionIds.clear();
    }
    clearSessionCookie(req, res);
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

  function requireMediaAdmin(req, res) {
    res.setHeader('Cache-Control', 'no-store, private');
    if (!hasValidCsrfGuard(req)) {
      res.status(403).json({ ok: false, error: 'Forbidden: invalid request origin or header.' });
      return null;
    }
    const { session } = inspectAdminSession(req);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Administrator sign-in is required to manage media.' });
      return null;
    }
    return session;
  }

  app.post('/api/media/validate', (req, res) => {
    const session = requireMediaAdmin(req, res);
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

  app.post('/api/media/sanitize-svg', express.json({ limit: '700kb' }), (req, res) => {
    const session = requireMediaAdmin(req, res);
    if (!session) return;

    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`svg:${clientIp}`, 30, 60_000)) {
      res.status(429).json({ ok: false, error: 'Too many SVG sanitization requests. Wait a moment.' });
      return;
    }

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

  return app;
}
