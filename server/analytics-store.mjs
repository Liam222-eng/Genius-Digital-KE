import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LIVE_SESSION_TIMEOUT_MS = 180_000; // 3 minutes inactivity expires live sessions
const MAX_STORED_EVENTS = 25_000;
const PAGE_VIEW_DEDUPE_MS = 30_000;
const SERVICE_VIEW_DEDUPE_MS = 45_000;
const BUTTON_CLICK_DEDUPE_MS = 15_000;
const MAX_SEEN_VISITORS = 50_000;
const CLIENT_TS_MAX_SKEW_MS = 5 * 60_000; // Reject replayed/future client timestamps beyond +-5 min
const FLUSH_DEBOUNCE_MS = 1_500;

const DATA_DIR = path.join(__dirname, '.data');
const DATA_FILE = path.join(DATA_DIR, 'analytics-events.json');

const BOT_UA_RE =
  /bot|crawl|spider|slurp|mediapartners|adsbot|bingpreview|facebookexternalhit|facebot|whatsapp|telegrambot|twitterbot|linkedinbot|embedly|quora|pinterest|slackbot|discordbot|applebot|duckduckbot|yandex|baiduspider|ahrefs|semrush|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|anthropic-ai|ccbot|perplexitybot|headlesschrome|phantomjs|puppeteer|playwright|selenium|webdriver|curl\/|wget\/|python-requests|python-urllib|go-http-client|java\/|apache-httpclient|axios\/|node-fetch|undici|postmanruntime|insomnia|uptimerobot|pingdom|statuscake|lighthouse|gtmetrix|pagespeed|gt-bot/i;

const EXCLUDED_PUBLIC_PREFIXES = ['/admin', '/admin-login', '/portal', '/api', '/not-found'];

const INTERNAL_HOST_SUFFIXES = ['geniusdigital.co.ke', 'localhost', '127.0.0.1'];

export function isBotUserAgent(userAgent) {
  const ua = String(userAgent || '').trim();
  if (ua.length < 10) return true;
  return BOT_UA_RE.test(ua);
}

export function normalizePublicPath(rawPath) {
  const clean = String(rawPath || '').trim().split('?')[0].split('#')[0];
  if (!clean) return null;
  let normalized = clean.startsWith('/') ? clean : `/${clean}`;
  normalized = normalized.replace(/\/+/g, '/').toLowerCase();
  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  if (normalized.length > 80) return null;
  if (!/^\/[a-z0-9\-_/]*$/.test(normalized)) return null;
  for (const prefix of EXCLUDED_PUBLIC_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) return null;
  }
  return normalized || '/';
}

export function extractReferrerHost(rawReferrer, currentHost = '') {
  const raw = String(rawReferrer || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const refHost = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!refHost) return '';

    const normalizedCurrent = String(currentHost || '')
      .split(':')[0]
      .trim()
      .toLowerCase()
      .replace(/^www\./, '');
    if (normalizedCurrent && refHost === normalizedCurrent) return '';

    for (const suffix of INTERNAL_HOST_SUFFIXES) {
      if (refHost === suffix || refHost.endsWith(`.${suffix}`)) {
        // Treat same-site navigation as direct unless it's explicitly a different run.app app
        if (refHost === normalizedCurrent || suffix === 'geniusdigital.co.ke') return '';
        if (suffix === 'localhost' || suffix === '127.0.0.1') return '';
      }
    }
    return refHost.slice(0, 100);
  } catch {
    return '';
  }
}

export function sanitizeUtmTag(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._\-+]/g, '')
    .slice(0, 60);
  return clean || undefined;
}

export function sanitizeActionLabel(raw) {
  const clean = String(raw || '')
    .replace(/[\r\n\t\0]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 80);
  return clean || undefined;
}

export function sanitizeActionTargetUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) {
    return normalizePublicPath(trimmed) || undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    // Strip query string and hash so phone messages, emails, or tokens are never persisted
    return `${parsed.protocol}//${parsed.hostname}${parsed.pathname}`.slice(0, 180);
  } catch {
    return undefined;
  }
}

/**
 * Authoritative server-side traffic source classification.
 * Never classifies every visitor as organic — inspects actual referrer host and UTM tags.
 */
export function classifyTrafficSource({ referrerHost = '', utmSource = '', utmMedium = '', utmCampaign = '' }) {
  const ref = String(referrerHost || '').toLowerCase();
  const src = String(utmSource || '').toLowerCase();
  const med = String(utmMedium || '').toLowerCase();
  const cmp = String(utmCampaign || '').toLowerCase();
  const combined = `${src} ${med} ${ref}`;

  // 1. WhatsApp
  if (/(^|\.)(wa\.me|whatsapp\.com|whatsapp\.net)$/.test(ref) || combined.includes('whatsapp') || src === 'wa') {
    return 'WhatsApp';
  }

  // 2. Social platforms
  if (
    /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|tiktok\.com|linkedin\.com|lnkd\.in|twitter\.com|x\.com|t\.co|youtube\.com|youtu\.be|pinterest\.com|reddit\.com|threads\.net|snapchat\.com|t\.me|telegram\.org)$/.test(
      ref,
    ) ||
    /\b(facebook|instagram|tiktok|linkedin|twitter|social|youtube|pinterest|reddit|threads|telegram)\b/.test(
      `${src} ${med}`,
    )
  ) {
    return 'Social';
  }

  // 3. Organic Search engines (note: exclude explicit paid mediums like cpc/ppc/paidsearch)
  const isPaidMedium = /\b(cpc|ppc|cpm|paid|display|banner|ad|ads|sponsored|affiliate|email|newsletter)\b/.test(
    med,
  );
  if (
    !isPaidMedium &&
    (/\b(google|bing|duckduckgo|yahoo|yandex|baidu|ecosia|startpage|qwant|brave)\./.test(ref) ||
      /^(google|bing|duckduckgo|yahoo|yandex|baidu|ecosia)$/.test(src) ||
      med === 'organic')
  ) {
    return 'Search';
  }

  // 4. Tagged marketing / email / paid campaigns
  if (isPaidMedium || Boolean(cmp) || (Boolean(src) && !ref)) {
    return 'Campaign';
  }

  // 5. External referral websites
  if (ref) {
    return 'Referral';
  }

  // 6. Direct navigation (no referrer, no campaign tags)
  return 'Direct';
}

export function getUtcDateKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function detectDeviceFromUaAndHint(userAgent, deviceHint) {
  const ua = String(userAgent || '');
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return 'Tablet';
  if (/Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return 'Mobile';
  if (deviceHint === 'Mobile' || deviceHint === 'Tablet' || deviceHint === 'Desktop') {
    return deviceHint;
  }
  return 'Desktop';
}

export function detectBrowserFromUa(userAgent, browserHint) {
  const ua = String(userAgent || '');
  if (/SamsungBrowser\//i.test(ua)) return 'Samsung Internet';
  if (/EdgA?\/|EdgiOS\/|Edge\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera\//i.test(ua)) return 'Opera';
  if (/Firefox\/|FxiOS\//i.test(ua)) return 'Firefox';
  if (/CriOS\/|Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua) && !/Chrome\/|CriOS\/|Chromium|Android/i.test(ua)) return 'Safari';
  if (
    typeof browserHint === 'string' &&
    ['Chrome', 'Safari', 'Firefox', 'Edge', 'Opera', 'Samsung Internet', 'Other'].includes(browserHint)
  ) {
    return browserHint;
  }
  return 'Other';
}

export function createAnalyticsStore({ persistentFile = true } = {}) {
  /** @type {Array<Record<string, unknown>>} */
  let events = [];
  /** @type {Map<string, Record<string, unknown>>} */
  const liveSessions = new Map();
  /** @type {Map<string, number>} */
  const dedupeCache = new Map();
  /** @type {Map<string, number[]>} */
  const rateBuckets = new Map();
  /** @type {Map<string, string>} visitorId -> earliest sessionId seen */
  const visitorFirstSession = new Map();

  // Ephemeral daily-rotating secret for hashing IPs strictly for in-memory rate limiting.
  // Raw IP addresses are NEVER persisted or logged.
  let rateSaltDate = getUtcDateKey();
  let rateSaltSecret = crypto.randomBytes(32).toString('hex');

  function hashIpEphemeral(rawIp) {
    const today = getUtcDateKey();
    if (today !== rateSaltDate) {
      rateSaltDate = today;
      rateSaltSecret = crypto.randomBytes(32).toString('hex');
    }
    return crypto
      .createHmac('sha256', rateSaltSecret)
      .update(String(rawIp || 'unknown'))
      .digest('hex')
      .slice(0, 24);
  }

  function isRateLimited(bucketKey, maxRequests, windowMs) {
    const now = Date.now();
    const list = rateBuckets.get(bucketKey) || [];
    const fresh = list.filter((ts) => now - ts < windowMs);
    if (fresh.length >= maxRequests) {
      rateBuckets.set(bucketKey, fresh);
      return true;
    }
    fresh.push(now);
    rateBuckets.set(bucketKey, fresh);
    return false;
  }

  const canUseDisk = persistentFile && !process.env.VERCEL;
  let flushTimer = null;

  if (canUseDisk) {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          events = parsed.slice(-MAX_STORED_EVENTS);
          for (const ev of events) {
            const vid = typeof ev?.visitorId === 'string' ? ev.visitorId : '';
            const sid = typeof ev?.sessionId === 'string' ? ev.sessionId : '';
            if (vid && sid && !visitorFirstSession.has(vid)) {
              visitorFirstSession.set(vid, sid);
            }
          }
        }
      }
    } catch {
      events = [];
    }
  }

  function scheduleFlush() {
    if (!canUseDisk || flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      try {
        if (!fs.existsSync(DATA_DIR)) {
          fs.mkdirSync(DATA_DIR, { recursive: true });
        }
        const tmpFile = `${DATA_FILE}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(events), 'utf8');
        fs.renameSync(tmpFile, DATA_FILE);
      } catch {
        // Non-fatal persistence error; events remain available in memory
      }
    }, FLUSH_DEBOUNCE_MS);
    if (typeof flushTimer.unref === 'function') flushTimer.unref();
  }

  function pruneExpiredSessions(nowMs = Date.now()) {
    for (const [sid, session] of liveSessions.entries()) {
      if (nowMs - Number(session.lastSeenMs || 0) > LIVE_SESSION_TIMEOUT_MS) {
        liveSessions.delete(sid);
      }
    }
  }

  function pruneDedupeAndRate(nowMs = Date.now()) {
    for (const [k, exp] of dedupeCache.entries()) {
      if (nowMs >= exp) dedupeCache.delete(k);
    }
    for (const [k, list] of rateBuckets.entries()) {
      const fresh = list.filter((ts) => nowMs - ts < 120_000);
      if (fresh.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, fresh);
    }
  }

  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    pruneExpiredSessions(now);
    pruneDedupeAndRate(now);
  }, 60_000);
  if (typeof cleanupInterval.unref === 'function') cleanupInterval.unref();

  function ingestEvent({
    type,
    rawPath,
    rawLandingPath,
    serviceId,
    serviceTitle,
    actionLabel,
    targetUrl,
    visitorId,
    sessionId,
    rawReferrer,
    utmSource,
    utmMedium,
    utmCampaign,
    deviceHint,
    browserHint,
    isReturningHint,
    clientTimestamp,
    userAgent,
    requestHost,
    rawIp,
    isAdminExcluded,
    nowMs = Date.now(),
    skipBotCheck = false,
  }) {
    // 1. Admin exclusion: remove any live presence and never record public visit
    if (isAdminExcluded) {
      if (sessionId) liveSessions.delete(sessionId);
      return { ok: true, ignored: true, reason: 'admin_excluded' };
    }

    // 2. Leave beacon: drop live session immediately without inflating counts
    if (type === 'leave') {
      if (sessionId) liveSessions.delete(sessionId);
      return { ok: true, ignored: false, action: 'left' };
    }

    // 3. Bot filtering
    if (!skipBotCheck && isBotUserAgent(userAgent)) {
      return { ok: true, ignored: true, reason: 'bot' };
    }

    // 4. Timestamp validation (prevent stale/replayed/future forged payloads)
    if (clientTimestamp !== undefined && clientTimestamp !== null) {
      const parsedMs = typeof clientTimestamp === 'number' ? clientTimestamp : Date.parse(String(clientTimestamp));
      if (!Number.isFinite(parsedMs) || Math.abs(nowMs - parsedMs) > CLIENT_TS_MAX_SKEW_MS) {
        return { ok: false, status: 400, error: 'Timestamp out of acceptable window.' };
      }
    }

    // 5. Public route enforcement (never record /admin, /portal, /api)
    const pathClean = normalizePublicPath(rawPath);
    if (!pathClean) {
      return { ok: true, ignored: true, reason: 'excluded_path' };
    }
    const landingClean = normalizePublicPath(rawLandingPath) || pathClean;

    // 6. Privacy-preserving rate limiting (ephemeral hashed IP + sessionId)
    const ipHash = hashIpEphemeral(rawIp);
    const isHeartbeat = type === 'heartbeat';
    if (isHeartbeat) {
      if (
        isRateLimited(`hb_ip:${ipHash}`, 20, 60_000) ||
        isRateLimited(`hb_sid:${sessionId}`, 8, 60_000)
      ) {
        return { ok: false, status: 429, error: 'Rate limit exceeded.' };
      }
    } else if (
      isRateLimited(`ev_ip:${ipHash}`, 40, 60_000) ||
      isRateLimited(`ev_sid:${sessionId}`, 20, 60_000)
    ) {
      return { ok: false, status: 429, error: 'Rate limit exceeded.' };
    }

    // 7. Authoritative server-side attribution, device, browser & new/returning classification
    const referrerHost = extractReferrerHost(rawReferrer, requestHost);
    const cleanUtmSource = sanitizeUtmTag(utmSource);
    const cleanUtmMedium = sanitizeUtmTag(utmMedium);
    const cleanUtmCampaign = sanitizeUtmTag(utmCampaign);
    const device = detectDeviceFromUaAndHint(userAgent, deviceHint);
    const browser = detectBrowserFromUa(userAgent, browserHint);

    const existingLive = liveSessions.get(sessionId);
    const knownFirstSession = visitorFirstSession.get(visitorId);
    let visitorType = 'new';
    if (knownFirstSession && knownFirstSession !== sessionId) {
      visitorType = 'returning';
    } else if (!knownFirstSession && isReturningHint === true) {
      visitorType = 'returning';
    } else if (existingLive && (existingLive.visitorType === 'new' || existingLive.visitorType === 'returning')) {
      visitorType = String(existingLive.visitorType);
    }

    const source =
      existingLive && existingLive.source && !referrerHost && !cleanUtmSource && !cleanUtmMedium && !cleanUtmCampaign
        ? String(existingLive.source)
        : classifyTrafficSource({
            referrerHost,
            utmSource: cleanUtmSource,
            utmMedium: cleanUtmMedium,
            utmCampaign: cleanUtmCampaign,
          });

    // Update live session presence (timeout resets on every genuine event or heartbeat)
    liveSessions.set(sessionId, {
      sessionId,
      visitorId,
      path: pathClean,
      landingPath: existingLive ? existingLive.landingPath : landingClean,
      source,
      device,
      browser,
      visitorType,
      referrerHost: existingLive && existingLive.referrerHost ? existingLive.referrerHost : referrerHost,
      utmSource: cleanUtmSource || (existingLive ? existingLive.utmSource : undefined),
      utmMedium: cleanUtmMedium || (existingLive ? existingLive.utmMedium : undefined),
      utmCampaign: cleanUtmCampaign || (existingLive ? existingLive.utmCampaign : undefined),
      startedAtMs: existingLive ? existingLive.startedAtMs : nowMs,
      lastSeenMs: nowMs,
    });

    // Heartbeats refresh live presence only — never written as page views
    if (isHeartbeat) {
      return { ok: true, ignored: false, action: 'heartbeat' };
    }

    // 8. Server-side duplicate event prevention
    const cleanServiceId = type === 'service_view' ? String(serviceId || '').trim().slice(0, 80) : '';
    const cleanServiceTitle =
      type === 'service_view' ? String(serviceTitle || '').trim().slice(0, 120) : '';
    const isButtonClick = type === 'quote_click' || type === 'whatsapp_click';
    const cleanActionLabel = isButtonClick ? sanitizeActionLabel(actionLabel) : undefined;
    const cleanTargetUrl = isButtonClick ? sanitizeActionTargetUrl(targetUrl) : undefined;

    const dedupeKey = `${sessionId}:${type}:${pathClean}:${cleanServiceId}`;
    const ttlMs =
      type === 'service_view'
        ? SERVICE_VIEW_DEDUPE_MS
        : isButtonClick
          ? BUTTON_CLICK_DEDUPE_MS
          : PAGE_VIEW_DEDUPE_MS;
    const existingExp = dedupeCache.get(dedupeKey);
    if (existingExp && nowMs < existingExp) {
      return { ok: true, ignored: true, reason: 'duplicate' };
    }
    dedupeCache.set(dedupeKey, nowMs + ttlMs);

    if (!visitorFirstSession.has(visitorId)) {
      if (visitorFirstSession.size >= MAX_SEEN_VISITORS) {
        const oldestKey = visitorFirstSession.keys().next().value;
        if (oldestKey) visitorFirstSession.delete(oldestKey);
      }
      visitorFirstSession.set(visitorId, sessionId);
    }

    const serverDate = new Date(nowMs);
    const event = {
      id: `srv_${crypto.randomBytes(10).toString('hex')}`,
      type,
      path: pathClean,
      landingPath: existingLive ? existingLive.landingPath : landingClean,
      ...(cleanServiceId ? { serviceId: cleanServiceId } : {}),
      ...(cleanServiceTitle ? { serviceTitle: cleanServiceTitle } : {}),
      ...(cleanActionLabel ? { actionLabel: cleanActionLabel } : {}),
      ...(cleanTargetUrl ? { targetUrl: cleanTargetUrl } : {}),
      visitorId,
      sessionId,
      source,
      device,
      browser,
      visitorType,
      ...(referrerHost ? { referrerHost } : {}),
      ...(cleanUtmSource ? { utmSource: cleanUtmSource } : {}),
      ...(cleanUtmMedium ? { utmMedium: cleanUtmMedium } : {}),
      ...(cleanUtmCampaign ? { utmCampaign: cleanUtmCampaign } : {}),
      dateKey: getUtcDateKey(serverDate),
      createdAt: serverDate.toISOString(),
    };

    events.push(event);
    if (events.length > MAX_STORED_EVENTS) {
      events = events.slice(-MAX_STORED_EVENTS);
    }
    scheduleFlush();

    return {
      ok: true,
      ignored: false,
      action: 'recorded',
      eventId: event.id,
      type,
      path: pathClean,
      source,
      device,
      browser,
      visitorType,
      createdAt: event.createdAt,
      ...(cleanActionLabel ? { actionLabel: cleanActionLabel } : {}),
      ...(cleanTargetUrl ? { targetUrl: cleanTargetUrl } : {}),
    };
  }

  function getLiveSnapshot(nowMs = Date.now()) {
    pruneExpiredSessions(nowMs);
    const sessions = Array.from(liveSessions.values())
      .sort((a, b) => Number(b.lastSeenMs) - Number(a.lastSeenMs))
      .map((s) => ({
        sessionId: s.sessionId,
        path: s.path,
        landingPath: s.landingPath,
        source: s.source,
        device: s.device,
        browser: s.browser || 'Other',
        visitorType: s.visitorType === 'returning' ? 'returning' : 'new',
        referrerHost: s.referrerHost || '',
        startedAt: new Date(Number(s.startedAtMs)).toISOString(),
        lastSeenAt: new Date(Number(s.lastSeenMs)).toISOString(),
      }));
    const uniqueLiveVisitors = new Set(Array.from(liveSessions.values()).map((s) => s.visitorId)).size;
    return {
      count: uniqueLiveVisitors,
      activeSessions: sessions.length,
      timeoutSeconds: Math.round(LIVE_SESSION_TIMEOUT_MS / 1000),
      sessions: sessions.slice(0, 50),
      asOf: new Date(nowMs).toISOString(),
    };
  }

  function getEvents(days = 90) {
    const safeDays = Math.max(1, Math.min(365, Number(days) || 90));
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - safeDays);
    const cutoffKey = getUtcDateKey(cutoff);
    return events
      .filter((ev) => String(ev.dateKey || '') >= cutoffKey)
      .slice(-2000)
      .reverse();
  }

  function getDailySummary(targetDateKey = getUtcDateKey()) {
    const safeDateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(targetDateKey || ''))
      ? String(targetDateKey)
      : getUtcDateKey();

    const dayEvents = events.filter((ev) => String(ev.dateKey || '') === safeDateKey);
    const pageViews = dayEvents.filter((ev) => ev.type === 'page_view');
    const serviceViews = dayEvents.filter((ev) => ev.type === 'service_view');
    const quoteClicks = dayEvents.filter((ev) => ev.type === 'quote_click');
    const whatsappClicks = dayEvents.filter((ev) => ev.type === 'whatsapp_click');

    const uniqueVisitorMap = new Map();
    const uniqueSessions = new Set();
    const pageMap = new Map();
    const serviceMap = new Map();
    const sourceMap = new Map();
    const deviceMap = new Map();
    const browserMap = new Map();

    for (const ev of pageViews) {
      const vid = String(ev.visitorId || '');
      if (vid) {
        const existingType = uniqueVisitorMap.get(vid);
        if (!existingType || ev.visitorType === 'returning') {
          uniqueVisitorMap.set(vid, ev.visitorType === 'returning' ? 'returning' : 'new');
        }
      }
      const sid = String(ev.sessionId || `${vid}:${safeDateKey}`);
      if (sid) uniqueSessions.add(sid);

      const pagePath = String(ev.path || '/');
      pageMap.set(pagePath, (pageMap.get(pagePath) || 0) + 1);

      const srcLabel = ev.source === 'Search' ? 'Organic Search' : String(ev.source || 'Direct');
      sourceMap.set(srcLabel, (sourceMap.get(srcLabel) || 0) + 1);

      const devLabel = String(ev.device || 'Desktop');
      deviceMap.set(devLabel, (deviceMap.get(devLabel) || 0) + 1);

      const browserLabel = String(ev.browser || 'Other');
      browserMap.set(browserLabel, (browserMap.get(browserLabel) || 0) + 1);
    }

    for (const ev of serviceViews) {
      const label = String(ev.serviceTitle || ev.serviceId || 'Service');
      serviceMap.set(label, (serviceMap.get(label) || 0) + 1);
    }

    let newVisitors = 0;
    let returningVisitors = 0;
    for (const vType of uniqueVisitorMap.values()) {
      if (vType === 'returning') returningVisitors += 1;
      else newVisitors += 1;
    }

    const toSortedList = (map, maxItems = 10) =>
      Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, maxItems)
        .map(([label, count]) => ({ label, count }));

    return {
      dateKey: safeDateKey,
      totalVisits: pageViews.length,
      uniqueVisitors: uniqueVisitorMap.size,
      uniqueSessions: uniqueSessions.size,
      newVisitors,
      returningVisitors,
      serviceViews: serviceViews.length,
      topPages: toSortedList(pageMap, 10),
      topServices: toSortedList(serviceMap, 8),
      trafficSources: toSortedList(sourceMap, 8),
      deviceCategories: toSortedList(deviceMap, 6),
      browserCategories: toSortedList(browserMap, 8),
      buttonClicks: {
        quoteClick: quoteClicks.length,
        whatsappClick: whatsappClicks.length,
        total: quoteClicks.length + whatsappClicks.length,
      },
    };
  }

  function getStorageMode() {
    return canUseDisk ? 'server_file' : 'memory_ephemeral';
  }

  return {
    ingestEvent,
    getLiveSnapshot,
    getEvents,
    getDailySummary,
    getStorageMode,
  };
}
