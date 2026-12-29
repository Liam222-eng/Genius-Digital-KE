import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import type {
  AnalyticsDevice,
  AnalyticsEventRecord,
  LiveVisitorSnapshot,
} from '../types/models';
import { resolveCurrentAdminAccess, type AdminReadAccess } from './adminAccess';
import { auth, db } from './firebase';

const VISITOR_KEY = 'gd_analytics_vid_v2';
const SESSION_KEY = 'gd_analytics_sid_v2';
const SESSION_LAST_KEY = 'gd_analytics_sid_last_v2';
const LANDING_KEY = 'gd_analytics_landing_v2';
const DEDUPE_PREFIX = 'gd_analytics_seen_v2_';
const OPT_OUT_KEY = 'gd_analytics_opt_out';
const ADMIN_FLAG_KEY = 'gd_admin_session_active';

const SESSION_IDLE_MS = 30 * 60 * 1000; // 30 minutes inactivity starts a new session
const HEARTBEAT_INTERVAL_MS = 45_000; // 45s visible-tab heartbeat (server expires at 3 min)
const COLLECT_ENDPOINT = '/api/analytics/collect';

let lastTrackedPath = '/';
let heartbeatTimer: number | null = null;
let listenersAttached = false;
let currentPresenceActive = false;

function getDateKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeRandomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = Array.from(crypto.getRandomValues(new Uint8Array(12)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${prefix}_${bytes}`;
  }
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function isPrivacyOptedOut(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (window.localStorage.getItem(OPT_OUT_KEY) === '1') return true;
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.doNotTrack === '1' || nav.globalPrivacyControl === true) return true;
  } catch {
    // Ignore storage read errors
  }
  return false;
}

export function setAnalyticsAdminMode(isAdmin: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (isAdmin) {
      window.sessionStorage.setItem(ADMIN_FLAG_KEY, '1');
      sendLeaveBeacon();
      stopAnalyticsPresence();
    } else {
      window.sessionStorage.removeItem(ADMIN_FLAG_KEY);
    }
  } catch {
    // Non-fatal
  }
}

function isExcludedAdminVisitor(): boolean {
  if (typeof window === 'undefined') return true;
  const pathname = (window.location.pathname || '/').toLowerCase();
  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/portal') ||
    pathname.startsWith('/api')
  ) {
    return true;
  }
  if (auth.currentUser) {
    // Any authenticated Firebase Auth admin/user browsing the public site is excluded from public counts
    try {
      const email = (auth.currentUser.email || '').trim();
      if (email) return true;
    } catch {
      return true;
    }
  }
  try {
    if (window.sessionStorage.getItem(ADMIN_FLAG_KEY) === '1') return true;
  } catch {
    // Non-fatal
  }
  return false;
}

/**
 * Privacy-conscious anonymous first-party visitor identifier (localStorage so repeat
 * visits by the same browser are counted as 1 unique visitor without storing any PII).
 */
function getVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const id = makeRandomId('v');
    window.localStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch {
    return makeRandomId('v');
  }
}

/**
 * Rolling 30-minute anonymous session identifier (sessionStorage).
 */
function getOrCreateSession(currentPath: string): { sessionId: string; landingPath: string } {
  const now = Date.now();
  try {
    const existingId = window.sessionStorage.getItem(SESSION_KEY);
    const lastMs = Number(window.sessionStorage.getItem(SESSION_LAST_KEY) || '0');
    const existingLanding = window.sessionStorage.getItem(LANDING_KEY);

    if (
      existingId &&
      /^[a-zA-Z0-9_-]{8,64}$/.test(existingId) &&
      lastMs > 0 &&
      now - lastMs < SESSION_IDLE_MS
    ) {
      window.sessionStorage.setItem(SESSION_LAST_KEY, String(now));
      return {
        sessionId: existingId,
        landingPath: existingLanding || currentPath,
      };
    }

    const freshId = makeRandomId('s');
    window.sessionStorage.setItem(SESSION_KEY, freshId);
    window.sessionStorage.setItem(SESSION_LAST_KEY, String(now));
    window.sessionStorage.setItem(LANDING_KEY, currentPath);
    return { sessionId: freshId, landingPath: currentPath };
  } catch {
    return { sessionId: makeRandomId('s'), landingPath: currentPath };
  }
}

function detectDevice(): AnalyticsDevice {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/iPad|Tablet/i.test(ua) || (w >= 640 && w < 1024)) return 'Tablet';
  if (/Mobi|Android|iPhone/i.test(ua) || w < 640) return 'Mobile';
  return 'Desktop';
}

function readUtmParams(): {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = (params.get('utm_source') || '').trim().slice(0, 60) || undefined;
    const utmMedium = (params.get('utm_medium') || '').trim().slice(0, 60) || undefined;
    const utmCampaign = (params.get('utm_campaign') || '').trim().slice(0, 60) || undefined;
    return { utmSource, utmMedium, utmCampaign };
  } catch {
    return {};
  }
}

function shouldSkipDuplicate(key: string, ttlMs = 45_000): boolean {
  try {
    const storageKey = `${DEDUPE_PREFIX}${key}`;
    const last = Number(window.sessionStorage.getItem(storageKey) || '0');
    const now = Date.now();
    if (last && now - last < ttlMs) return true;
    window.sessionStorage.setItem(storageKey, String(now));
    return false;
  } catch {
    return false;
  }
}

function postAnalyticsEvent(payload: Record<string, unknown>, useBeacon = false): void {
  const body = JSON.stringify({
    ...payload,
    clientTimestamp: Date.now(),
  });

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
      const queued = navigator.sendBeacon(COLLECT_ENDPOINT, blob);
      if (queued) return;
    } catch {
      // Fall through to keepalive fetch
    }
  }

  void fetch(COLLECT_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    keepalive: true,
    body,
  }).catch(() => {
    // Non-blocking analytics failure should never interrupt public visitors
  });
}

function sendHeartbeat(): void {
  if (!currentPresenceActive) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  if (isPrivacyOptedOut() || isExcludedAdminVisitor()) return;

  const { sessionId, landingPath } = getOrCreateSession(lastTrackedPath);
  postAnalyticsEvent({
    type: 'heartbeat',
    path: lastTrackedPath,
    landingPath,
    visitorId: getVisitorId(),
    sessionId,
    device: detectDevice(),
  });
}

function sendLeaveBeacon(): void {
  try {
    const sessionId = window.sessionStorage.getItem(SESSION_KEY);
    if (!sessionId) return;
    postAnalyticsEvent(
      {
        type: 'leave',
        path: lastTrackedPath,
        visitorId: getVisitorId(),
        sessionId,
      },
      true,
    );
  } catch {
    // Non-fatal
  }
}

function handleVisibilityChange(): void {
  if (document.visibilityState === 'visible') {
    sendHeartbeat();
  }
}

function handlePageHide(): void {
  sendLeaveBeacon();
}

export function startAnalyticsPresence(): void {
  if (typeof window === 'undefined') return;
  if (isPrivacyOptedOut() || isExcludedAdminVisitor()) {
    stopAnalyticsPresence();
    return;
  }
  currentPresenceActive = true;

  if (!listenersAttached) {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    listenersAttached = true;
  }

  if (heartbeatTimer === null) {
    heartbeatTimer = window.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
  }
}

export function stopAnalyticsPresence(): void {
  currentPresenceActive = false;
  if (heartbeatTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (listenersAttached && typeof window !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
    listenersAttached = false;
  }
}

function normalizeRouteToPath(route: string): string | null {
  const cleanRoute = route.trim().toLowerCase().replace(/^\/+/, '').slice(0, 80);
  if (
    !cleanRoute ||
    cleanRoute === 'admin' ||
    cleanRoute.startsWith('admin/') ||
    cleanRoute === 'admin-login' ||
    cleanRoute === 'portal' ||
    cleanRoute.startsWith('portal/') ||
    cleanRoute === 'not-found'
  ) {
    return null;
  }
  return cleanRoute === 'home' ? '/' : `/${cleanRoute}`;
}

export function trackPageView(route: string): void {
  if (typeof window === 'undefined') return;
  const path = normalizeRouteToPath(route);
  if (!path) {
    // Entering admin/portal stops public tracking and drops live visitor presence
    stopAnalyticsPresence();
    sendLeaveBeacon();
    return;
  }

  if (isPrivacyOptedOut() || isExcludedAdminVisitor()) {
    stopAnalyticsPresence();
    sendLeaveBeacon();
    return;
  }

  lastTrackedPath = path;
  startAnalyticsPresence();

  if (shouldSkipDuplicate(`pv:${path}`, 45_000)) return;

  const { sessionId, landingPath } = getOrCreateSession(path);
  const utm = readUtmParams();

  postAnalyticsEvent({
    type: 'page_view',
    path,
    landingPath,
    visitorId: getVisitorId(),
    sessionId,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    ...utm,
    device: detectDevice(),
  });
}

export function trackServiceView(serviceId: string, serviceTitle: string): void {
  if (typeof window === 'undefined') return;
  if (isPrivacyOptedOut() || isExcludedAdminVisitor()) return;
  const cleanId = serviceId.trim().slice(0, 80);
  const cleanTitle = serviceTitle.trim().slice(0, 120);
  if (!cleanId || !cleanTitle) return;
  if (shouldSkipDuplicate(`sv:${cleanId}`, 60_000)) return;

  const { sessionId, landingPath } = getOrCreateSession(lastTrackedPath);
  const utm = readUtmParams();

  postAnalyticsEvent({
    type: 'service_view',
    path: '/services',
    landingPath,
    serviceId: cleanId,
    serviceTitle: cleanTitle,
    visitorId: getVisitorId(),
    sessionId,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    ...utm,
    device: detectDevice(),
  });
}

function tsToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

async function getBearerAuthHeaders(): Promise<Record<string, string> | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    const token = await user.getIdToken();
    if (!token) return null;
    return { Authorization: `Bearer ${token}` };
  } catch {
    return null;
  }
}

export interface AnalyticsSummaryBundle {
  events: AnalyticsEventRecord[];
  live: LiveVisitorSnapshot | null;
  storageMode: 'server_file' | 'memory_ephemeral' | 'firestore_only';
}

async function fetchServerAnalyticsSummary(days: number): Promise<AnalyticsSummaryBundle | null> {
  const headers = await getBearerAuthHeaders();
  if (!headers) return null;
  try {
    const res = await fetch(`/api/analytics/summary?days=${encodeURIComponent(String(days))}`, {
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok) return null;
    return {
      events: Array.isArray(data.events) ? (data.events as AnalyticsEventRecord[]) : [],
      live: (data.live as LiveVisitorSnapshot) || null,
      storageMode: data.storageMode === 'server_file' ? 'server_file' : 'memory_ephemeral',
    };
  } catch {
    return null;
  }
}

function mergeEvents(
  serverEvents: AnalyticsEventRecord[],
  firestoreEvents: AnalyticsEventRecord[],
): AnalyticsEventRecord[] {
  const seen = new Set<string>();
  const combined: AnalyticsEventRecord[] = [];
  for (const ev of [...serverEvents, ...firestoreEvents]) {
    if (!ev || !ev.id) continue;
    if (seen.has(ev.id)) continue;
    seen.add(ev.id);
    combined.push(ev);
  }
  return combined.sort((a, b) => {
    const am = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
    const bm = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
    return bm - am;
  });
}

export async function fetchAnalyticsBundle(
  days = 365,
  accessOverride?: AdminReadAccess | boolean,
): Promise<AnalyticsSummaryBundle> {
  const allowed =
    typeof accessOverride === 'boolean'
      ? accessOverride
      : (accessOverride ?? (await resolveCurrentAdminAccess())).canReadAnalytics;
  if (!allowed) {
    return { events: [], live: null, storageMode: 'firestore_only' };
  }

  const safeDays = Math.max(1, Math.min(365, days));
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - safeDays);
  const cutoffKey = getDateKey(cutoff);

  const [firestoreRes, serverRes] = await Promise.allSettled([
    getDocs(
      query(
        collection(db, 'analyticsEvents'),
        where('dateKey', '>=', cutoffKey),
        orderBy('dateKey', 'desc'),
        limit(2000),
      ),
    ),
    fetchServerAnalyticsSummary(safeDays),
  ]);

  let firestoreEvents: AnalyticsEventRecord[] = [];
  if (firestoreRes.status === 'fulfilled') {
    firestoreEvents = firestoreRes.value.docs.map((d) => ({
      ...(d.data() as AnalyticsEventRecord),
      id: d.id,
      createdAt: tsToIso(d.data().createdAt),
    }));
  } else {
    console.warn('Legacy Firestore analytics query skipped:', firestoreRes.reason);
  }

  const serverBundle = serverRes.status === 'fulfilled' ? serverRes.value : null;
  if (serverBundle) {
    return {
      events: mergeEvents(serverBundle.events, firestoreEvents),
      live: serverBundle.live,
      storageMode: serverBundle.storageMode,
    };
  }

  return {
    events: firestoreEvents,
    live: null,
    storageMode: 'firestore_only',
  };
}

export async function fetchAnalyticsEvents(
  days = 90,
  accessOverride?: AdminReadAccess | boolean,
): Promise<AnalyticsEventRecord[]> {
  const bundle = await fetchAnalyticsBundle(days, accessOverride);
  return bundle.events;
}

export async function fetchLiveVisitors(
  accessOverride?: AdminReadAccess | boolean,
): Promise<LiveVisitorSnapshot | null> {
  const allowed =
    typeof accessOverride === 'boolean'
      ? accessOverride
      : (accessOverride ?? (await resolveCurrentAdminAccess())).canReadAnalytics;
  if (!allowed) return null;

  const headers = await getBearerAuthHeaders();
  if (!headers) return null;

  try {
    const res = await fetch('/api/analytics/live', {
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok || !data?.live) return null;
    return {
      ...(data.live as LiveVisitorSnapshot),
      storageMode: data.storageMode,
    };
  } catch {
    return null;
  }
}
