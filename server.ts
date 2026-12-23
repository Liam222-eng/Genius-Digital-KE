import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Basic in-memory sliding-window rate limiter per IP
const rateBuckets = new Map<string, number[]>();
function isRateLimited(key: string, maxRequests: number, windowMs: number): boolean {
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

// Cleanup stale buckets periodically
setInterval(() => {
  const now = Date.now();
  for (const [k, list] of rateBuckets.entries()) {
    const fresh = list.filter((ts) => now - ts < 120_000);
    if (fresh.length === 0) rateBuckets.delete(k);
    else rateBuckets.set(k, fresh);
  }
}, 60_000).unref();

const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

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
        .max(20)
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

function sanitizeText(raw: string): string {
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

function buildFaqFallback(
  message: string,
  faqs: Array<{ question: string; answer: string }>,
  services: Array<{ title: string; shortSummary: string; startingPriceKes: number; unitLabel: string }>,
  whatsapp: string,
  email: string,
): { reply: string; unresolved: boolean; suggestedRoute: string | null } {
  const lower = message.toLowerCase();
  const words = lower.split(/\s+/).filter((w) => w.length > 2);

  let bestFaq: { question: string; answer: string } | null = null;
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
    return {
      reply: `You can reach Genius Digital in Nairobi, Kenya via WhatsApp at ${whatsapp} or by email at ${email}. You can also submit a project brief directly through our Request a Quote or Contact pages.`,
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

  return {
    reply: `I don't have a confirmed answer for that in our approved business guide. Please reach our team directly on WhatsApp (${whatsapp}) or email (${email}), or leave your question below so a team member can follow up.`,
    unresolved: true,
    suggestedRoute: 'contact',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // --- Server-Side Admin Portal Auth (scrypt + in-memory Bearer sessions) ---
  const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  const SESSION_TTL_MS = 4 * 60 * 60 * 1000;
  const adminSessions = new Map<string, { username: string; expiresAt: number }>();

  let claimedAdminCredential: {
    username: string;
    saltHex: string;
    hashHex: string;
  } | null = null;

  const adminLoginSchema = z.object({
    username: z.string().trim().min(2).max(80),
    password: z.string().min(6).max(200),
  });

  function hashPasswordScrypt(password: string, saltHex: string): string {
    return crypto.scryptSync(password, saltHex, 64).toString('hex');
  }

  function safeCompareStrings(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  function getEnvAdminCreds(): { username: string; password: string } | null {
    const u = (process.env.ADMIN_USERNAME || '').trim();
    const p = process.env.ADMIN_PASSWORD || '';
    if (u.length >= 2 && p.length >= 1) {
      return { username: u, password: p };
    }
    return null;
  }

  function extractBearerToken(req: express.Request): string | null {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return null;
    const token = header.slice(7).trim();
    return token.length > 16 ? token : null;
  }

  function verifyAdminSession(req: express.Request): { username: string } | null {
    const token = extractBearerToken(req);
    if (!token) return null;
    const digest = crypto.createHmac('sha256', sessionSecret).update(token).digest('hex');
    const entry = adminSessions.get(digest);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      adminSessions.delete(digest);
      return null;
    }
    return { username: entry.username };
  }

  function createAdminSession(username: string): string {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const digest = crypto.createHmac('sha256', sessionSecret).update(rawToken).digest('hex');
    adminSessions.set(digest, { username, expiresAt: Date.now() + SESSION_TTL_MS });
    return rawToken;
  }

  setInterval(() => {
    const now = Date.now();
    for (const [k, s] of adminSessions.entries()) {
      if (now > s.expiresAt) adminSessions.delete(k);
    }
  }, 10 * 60_000).unref();

  app.get('/api/admin/status', (req, res) => {
    const envCreds = getEnvAdminCreds();
    const mode = envCreds ? 'env' : claimedAdminCredential ? 'claimed' : 'setup-required';
    const session = verifyAdminSession(req);
    res.json({
      mode,
      authenticated: Boolean(session),
      username: session ? session.username : null,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`admin-setup:${clientIp}`, 10, 5 * 60_000)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
      return;
    }

    if (getEnvAdminCreds() || claimedAdminCredential) {
      res.status(409).json({ error: 'Admin credentials are already configured.' });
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

    const token = createAdminSession(claimedAdminCredential.username);
    res.json({ token, username: claimedAdminCredential.username, mode: 'claimed' });
  });

  app.post('/api/admin/login', (req, res) => {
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
      const token = createAdminSession(envCreds.username);
      res.json({ token, username: envCreds.username, mode: 'env' });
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

    const token = createAdminSession(claimedAdminCredential.username);
    res.json({ token, username: claimedAdminCredential.username, mode: 'claimed' });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const digest = crypto.createHmac('sha256', sessionSecret).update(token).digest('hex');
      adminSessions.delete(digest);
    }
    res.json({ ok: true });
  });

  // Authoritative server-side quote calculation (KES integers/2dp)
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
      const lineAmountKes = unitPriceKes * quantity;
      return {
        serviceId: sanitizeText(item.serviceId),
        title: sanitizeText(item.title),
        unitLabel: sanitizeText(item.unitLabel),
        unitPriceKes,
        quantity,
        lineAmountKes,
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
    const location = knowledge.location || 'Nairobi, Kenya';
    const email = knowledge.email || 'geniusdigitalcreatives@gmail.com';
    const whatsapp = knowledge.whatsappDisplay || '+254 790 774 787';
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
      let suggestedRoute: string | null = null;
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

  // --- Client Project Portal & Future M-Pesa Daraja Readiness ---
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

  const mpesaStkSchema = z.object({
    phone: z.string().regex(/^254[17][0-9]{8}$/, 'Use Kenyan format 2547XXXXXXXX or 2541XXXXXXXX'),
    amountKes: z.number().finite().min(1).max(150_000),
    invoiceNumber: z.string().trim().min(2).max(40),
    portalToken: z.string().trim().min(32).max(128),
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

    // Real Safaricom Daraja OAuth + STK Push request hooks in here once credentials are approved.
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
    // Always verify Daraja ResultCode === 0 server-side before recording a verified payment.
    const stkCallback = req.body?.Body?.stkCallback;
    const resultCode = typeof stkCallback?.ResultCode === 'number' ? stkCallback.ResultCode : null;
    if (resultCode === null) {
      res.status(400).json({ error: 'Invalid callback payload.' });
      return;
    }
    res.json({ ResultCode: 0, ResultDesc: 'Accepted for server-side reconciliation' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api/')) {
        const indexHtml = path.join(distDir, 'index.html');
        if (fs.existsSync(indexHtml)) {
          res.sendFile(indexHtml);
          return;
        }
      }
      next();
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Genius Digital server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
