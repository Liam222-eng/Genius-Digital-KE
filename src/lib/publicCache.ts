import type {
  BlogPostRecord,
  FaqItem,
  HomepageConfigRecord,
  PortfolioCategoryRecord,
  PortfolioItem,
  PricingPackageRecord,
  ServiceCategoryRecord,
  ServiceItem,
  SiteSettings,
  TeamMemberRecord,
  WebsiteInfoContentRecord,
} from '../types/models';

const CACHE_KEY = 'gd_public_content_cache_v1';
const CACHE_VERSION = 1;
const MAX_CACHE_BYTES = 1_500_000; // ~1.5 MB safety cap to avoid localStorage quota errors
const MAX_CACHE_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days stale-while-revalidate window

export interface PublicContentCache {
  version: number;
  savedAt: string;
  settings?: SiteSettings | null;
  homepageConfig?: HomepageConfigRecord | null;
  services?: ServiceItem[];
  portfolio?: PortfolioItem[];
  faqs?: FaqItem[];
  pricingPackages?: PricingPackageRecord[];
  blogPosts?: BlogPostRecord[];
  serviceCategories?: ServiceCategoryRecord[];
  portfolioCategories?: PortfolioCategoryRecord[];
  websiteInfo?: WebsiteInfoContentRecord | null;
  teamMembers?: TeamMemberRecord[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeArray<T>(value: unknown): T[] | undefined {
  return Array.isArray(value) ? (value as T[]) : undefined;
}

export function readPublicCache(): PublicContentCache | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isObject(parsed) || parsed.version !== CACHE_VERSION) return null;

    const savedAt = typeof parsed.savedAt === 'string' ? parsed.savedAt : '';
    const savedMs = savedAt ? Date.parse(savedAt) : 0;
    if (!savedMs || Number.isNaN(savedMs) || Date.now() - savedMs > MAX_CACHE_AGE_MS) {
      return null;
    }

    const cache: PublicContentCache = {
      version: CACHE_VERSION,
      savedAt,
    };

    if (isObject(parsed.settings)) {
      cache.settings = parsed.settings as unknown as SiteSettings;
    }
    if (isObject(parsed.homepageConfig)) {
      cache.homepageConfig = parsed.homepageConfig as unknown as HomepageConfigRecord;
    }
    if (isObject(parsed.websiteInfo) && parsed.websiteInfo.status === 'published') {
      cache.websiteInfo = parsed.websiteInfo as unknown as WebsiteInfoContentRecord;
    }

    cache.services = sanitizeArray<ServiceItem>(parsed.services);
    cache.portfolio = sanitizeArray<PortfolioItem>(parsed.portfolio);
    cache.faqs = sanitizeArray<FaqItem>(parsed.faqs);
    cache.pricingPackages = sanitizeArray<PricingPackageRecord>(parsed.pricingPackages);
    cache.blogPosts = sanitizeArray<BlogPostRecord>(parsed.blogPosts);
    cache.serviceCategories = sanitizeArray<ServiceCategoryRecord>(parsed.serviceCategories);
    cache.portfolioCategories = sanitizeArray<PortfolioCategoryRecord>(parsed.portfolioCategories);
    cache.teamMembers = sanitizeArray<TeamMemberRecord>(parsed.teamMembers);

    return cache;
  } catch {
    return null;
  }
}

let pendingPatch: Partial<Omit<PublicContentCache, 'version' | 'savedAt'>> = {};
let flushTimer: number | null = null;

function flushPublicCache(): void {
  flushTimer = null;
  if (typeof window === 'undefined') return;
  try {
    const existing = readPublicCache();
    const merged: PublicContentCache = {
      ...(existing || {}),
      ...pendingPatch,
      version: CACHE_VERSION,
      savedAt: new Date().toISOString(),
    };
    pendingPatch = {};

    const serialized = JSON.stringify(merged);
    if (serialized.length > MAX_CACHE_BYTES) {
      // Drop secondary heavy arrays first so critical settings & homepage remain cached
      const slim: PublicContentCache = {
        version: CACHE_VERSION,
        savedAt: merged.savedAt,
        settings: merged.settings,
        homepageConfig: merged.homepageConfig,
        services: merged.services,
        portfolio: merged.portfolio,
        faqs: merged.faqs,
      };
      const slimSerialized = JSON.stringify(slim);
      if (slimSerialized.length <= MAX_CACHE_BYTES) {
        window.localStorage.setItem(CACHE_KEY, slimSerialized);
      }
      return;
    }

    window.localStorage.setItem(CACHE_KEY, serialized);
  } catch {
    pendingPatch = {};
  }
}

/**
 * Coalesces verified live published Firestore updates into a single debounced
 * localStorage write so repeat visits render immediately (stale-while-revalidate).
 * Never caches admin drafts or unpublished documents.
 */
export function writePublicCache(
  patch: Partial<Omit<PublicContentCache, 'version' | 'savedAt'>>,
): void {
  if (typeof window === 'undefined') return;
  pendingPatch = { ...pendingPatch, ...patch };
  if (flushTimer !== null) return;
  flushTimer = window.setTimeout(flushPublicCache, 400);
}

export function clearPublicCache(): void {
  if (typeof window === 'undefined') return;
  try {
    pendingPatch = {};
    if (flushTimer !== null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    window.localStorage.removeItem(CACHE_KEY);
  } catch {
    // ignore storage errors
  }
}
