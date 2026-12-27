import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import type {
  AnalyticsDevice,
  AnalyticsEventRecord,
  AnalyticsSource,
} from '../types/models';
import { db } from './firebase';

const VISITOR_KEY = 'gd_analytics_vid_v1';
const DEDUPE_PREFIX = 'gd_analytics_seen_';

function getDateKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getVisitorId(): string {
  try {
    const existing = window.sessionStorage.getItem(VISITOR_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const rand =
      typeof crypto !== 'undefined' && crypto.getRandomValues
        ? Array.from(crypto.getRandomValues(new Uint8Array(10)))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const id = `v_${rand}`;
    window.sessionStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch {
    return `v_${Date.now().toString(36)}`;
  }
}

function detectDevice(): AnalyticsDevice {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/iPad|Tablet/i.test(ua) || (w >= 640 && w < 1024)) return 'Tablet';
  if (/Mobi|Android|iPhone/i.test(ua) || w < 640) return 'Mobile';
  return 'Desktop';
}

function detectSource(): AnalyticsSource {
  try {
    const params = new URLSearchParams(window.location.search);
    const utm = (params.get('utm_source') || '').toLowerCase();
    const ref = (document.referrer || '').toLowerCase();
    const signal = `${utm} ${ref}`;
    if (signal.includes('whatsapp') || signal.includes('wa.me')) return 'WhatsApp';
    if (
      /facebook|instagram|tiktok|linkedin|twitter|x\.com|t\.co|youtube/.test(signal)
    ) {
      return 'Social';
    }
    if (/google|bing|duckduckgo|yahoo|yandex|baidu/.test(signal)) return 'Search';
    if (ref && !ref.includes(window.location.hostname.toLowerCase())) return 'Referral';
    return 'Direct';
  } catch {
    return 'Direct';
  }
}

function shouldSkipDuplicate(key: string, ttlMs = 30_000): boolean {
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

export function trackPageView(route: string): void {
  if (typeof window === 'undefined') return;
  const cleanRoute = route.trim().toLowerCase().slice(0, 64);
  if (
    !cleanRoute ||
    cleanRoute === 'admin' ||
    cleanRoute === 'admin-login' ||
    cleanRoute === 'portal' ||
    cleanRoute === 'not-found'
  ) {
    return;
  }
  const path = cleanRoute === 'home' ? '/' : `/${cleanRoute}`;
  if (shouldSkipDuplicate(`pv:${path}`, 45_000)) return;

  void addDoc(collection(db, 'analyticsEvents'), {
    type: 'page_view',
    path,
    visitorId: getVisitorId(),
    source: detectSource(),
    device: detectDevice(),
    dateKey: getDateKey(),
    createdAt: serverTimestamp(),
  }).catch(() => {
    // Non-blocking analytics failure should never interrupt visitors
  });
}

export function trackServiceView(serviceId: string, serviceTitle: string): void {
  if (typeof window === 'undefined') return;
  const cleanId = serviceId.trim().slice(0, 80);
  const cleanTitle = serviceTitle.trim().slice(0, 120);
  if (!cleanId || !cleanTitle) return;
  if (shouldSkipDuplicate(`sv:${cleanId}`, 60_000)) return;

  void addDoc(collection(db, 'analyticsEvents'), {
    type: 'service_view',
    path: '/services',
    serviceId: cleanId,
    serviceTitle: cleanTitle,
    visitorId: getVisitorId(),
    source: detectSource(),
    device: detectDevice(),
    dateKey: getDateKey(),
    createdAt: serverTimestamp(),
  }).catch(() => {
    // Non-blocking analytics failure should never interrupt visitors
  });
}

function tsToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

export async function fetchAnalyticsEvents(days = 90): Promise<AnalyticsEventRecord[]> {
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - Math.max(1, Math.min(365, days)));
  const cutoffKey = getDateKey(cutoff);
  try {
    const snap = await getDocs(
      query(
        collection(db, 'analyticsEvents'),
        where('dateKey', '>=', cutoffKey),
        orderBy('dateKey', 'desc'),
        limit(2000),
      ),
    );
    return snap.docs.map((d) => ({
      ...(d.data() as AnalyticsEventRecord),
      id: d.id,
      createdAt: tsToIso(d.data().createdAt),
    }));
  } catch (err) {
    console.warn('Analytics query skipped (collection may still be empty or indexing):', err);
    return [];
  }
}
