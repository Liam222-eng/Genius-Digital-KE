import {
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  DEFAULT_BLOG_POSTS,
  DEFAULT_FAQS,
  DEFAULT_PORTFOLIO,
  DEFAULT_PRICING_PACKAGES,
  DEFAULT_SERVICES,
  DEFAULT_SITE_SETTINGS,
  makeConfigurableStarterService,
} from '../data/defaults';
import type {
  BlogPostRecord,
  FaqItem,
  PortfolioItem,
  PricingPackageRecord,
  ServiceItem,
  SiteSettings,
} from '../types/models';
import { db } from './firebase';
import { logAudit } from './repository';
import { normalizeSocialUrl } from './format';

export type StarterCategoryId =
  | 'identity'
  | 'homepage'
  | 'services'
  | 'portfolio'
  | 'pricing'
  | 'blog'
  | 'footer'
  | 'faqs';

export type StarterRecordState = 'missing' | 'default' | 'customized';

export const IDENTITY_SETTING_KEYS: Array<keyof SiteSettings> = [
  'businessName',
  'location',
  'tagline',
  'aboutOverview',
  'missionStatement',
  'metaTitle',
  'metaDescription',
];

export const HOMEPAGE_SETTING_KEYS: Array<keyof SiteSettings> = [
  'heroEyebrow',
  'heroHeadline',
  'heroDescription',
  'heroPrimaryCta',
  'heroPrimaryCtaRoute',
  'heroSecondaryCta',
  'heroSecondaryCtaRoute',
  'servicesSectionHeading',
  'servicesSectionDesc',
  'portfolioSectionHeading',
  'portfolioSectionDesc',
  'processSectionHeading',
  'ctaHeading',
  'ctaDescription',
];

export const FOOTER_SETTING_KEYS: Array<keyof SiteSettings> = [
  'email',
  'whatsappDisplay',
  'whatsappDigits',
  'phoneDisplay',
  'footerNote',
  'tiktokUrl',
  'xUrl',
  'instagramUrl',
  'linkedinUrl',
  'facebookUrl',
];

function cleanOptional<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function normalizeText(val: unknown): string {
  return String(val ?? '').trim();
}

export interface StarterInitFailure {
  category: StarterCategoryId;
  id: string;
  title: string;
  error: string;
}

export interface StarterInitReport {
  startedAt: string;
  finishedAt: string;
  created: number;
  skipped: number;
  updated: number;
  failed: StarterInitFailure[];
  backupId?: string;
  categories: StarterCategoryId[];
  summary: string;
}

export interface StarterRestoreTarget {
  category: StarterCategoryId;
  id: string;
  title: string;
}

export interface StarterBackupSnapshot {
  id: string;
  createdAt: string;
  label: string;
  reason: 'restore' | 'manual';
  recordCount: number;
  data: {
    settings?: SiteSettings | null;
    services?: ServiceItem[];
    portfolio?: PortfolioItem[];
    pricingPackages?: PricingPackageRecord[];
    blogPosts?: BlogPostRecord[];
    faqs?: FaqItem[];
  };
}

function backupStorageKey(adminUid?: string): string {
  return `gd_starter_backups_${adminUid || 'admin'}`;
}

export function loadStarterBackups(adminUid?: string): StarterBackupSnapshot[] {
  try {
    const raw = window.localStorage.getItem(backupStorageKey(adminUid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStarterBackupSnapshot(
  snapshot: StarterBackupSnapshot,
  adminUid?: string,
): StarterBackupSnapshot[] {
  const existing = loadStarterBackups(adminUid);
  const next = [snapshot, ...existing].slice(0, 15);
  try {
    window.localStorage.setItem(backupStorageKey(adminUid), JSON.stringify(next));
  } catch {
    // Storage quota fallback: keep fewer snapshots
    try {
      window.localStorage.setItem(backupStorageKey(adminUid), JSON.stringify(next.slice(0, 5)));
    } catch {
      // Ignore if localStorage is blocked
    }
  }
  return next;
}

export function deleteStarterBackup(backupId: string, adminUid?: string): StarterBackupSnapshot[] {
  const next = loadStarterBackups(adminUid).filter((b) => b.id !== backupId);
  try {
    window.localStorage.setItem(backupStorageKey(adminUid), JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function makeBackupSnapshot(params: {
  label: string;
  reason: 'restore' | 'manual';
  settings?: SiteSettings | null;
  services?: ServiceItem[];
  portfolio?: PortfolioItem[];
  pricingPackages?: PricingPackageRecord[];
  blogPosts?: BlogPostRecord[];
  faqs?: FaqItem[];
}): StarterBackupSnapshot {
  const recordCount =
    (params.settings ? 1 : 0) +
    (params.services?.length || 0) +
    (params.portfolio?.length || 0) +
    (params.pricingPackages?.length || 0) +
    (params.blogPosts?.length || 0) +
    (params.faqs?.length || 0);

  return {
    id: `bak-${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    label: params.label,
    reason: params.reason,
    recordCount,
    data: {
      settings: params.settings ? { ...params.settings } : undefined,
      services: params.services?.map((s) => ({ ...s })),
      portfolio: params.portfolio?.map((p) => ({ ...p })),
      pricingPackages: params.pricingPackages?.map((p) => ({ ...p })),
      blogPosts: params.blogPosts?.map((b) => ({ ...b })),
      faqs: params.faqs?.map((f) => ({ ...f })),
    },
  };
}

// --- Customization / Diff Detection ---

export function getSettingsGroupState(
  settings: SiteSettings,
  settingsExists: boolean,
  keys: Array<keyof SiteSettings>,
): { state: StarterRecordState; filledCount: number; missingKeys: Array<keyof SiteSettings> } {
  const missingKeys: Array<keyof SiteSettings> = [];
  let filledCount = 0;
  let customized = false;

  for (const key of keys) {
    const cur = normalizeText(settings[key]);
    const def = normalizeText(DEFAULT_SITE_SETTINGS[key]);
    if (cur) filledCount += 1;
    else if (def) missingKeys.push(key);
    if (settingsExists && cur && cur !== def) {
      customized = true;
    }
  }

  if (!settingsExists) return { state: 'missing', filledCount, missingKeys };
  if (customized) return { state: 'customized', filledCount, missingKeys };
  return { state: 'default', filledCount, missingKeys };
}

export function getServiceDiffState(live: ServiceItem | undefined, def: ServiceItem): StarterRecordState {
  if (!live) return 'missing';
  const differs =
    normalizeText(live.title) !== normalizeText(def.title) ||
    normalizeText(live.category) !== normalizeText(def.category) ||
    normalizeText(live.shortSummary) !== normalizeText(def.shortSummary) ||
    normalizeText(live.description) !== normalizeText(def.description) ||
    Boolean(live.active) !== Boolean(def.active) ||
    Boolean(live.archived) ||
    (Number(live.startingPriceKes) !== 0 && Number(live.startingPriceKes) !== Number(def.startingPriceKes));
  return differs ? 'customized' : 'default';
}

export function getPortfolioDiffState(live: PortfolioItem | undefined, def: PortfolioItem): StarterRecordState {
  if (!live) return 'missing';
  const differs =
    normalizeText(live.title) !== normalizeText(def.title) ||
    normalizeText(live.category) !== normalizeText(def.category) ||
    normalizeText(live.summary) !== normalizeText(def.summary) ||
    normalizeText(live.description) !== normalizeText(def.description) ||
    Boolean(live.active) !== Boolean(def.active) ||
    Boolean(live.isSample) !== Boolean(def.isSample);
  return differs ? 'customized' : 'default';
}

export function getPricingDiffState(live: PricingPackageRecord | undefined, def: PricingPackageRecord): StarterRecordState {
  if (!live) return 'missing';
  const differs =
    normalizeText(live.name) !== normalizeText(def.name) ||
    normalizeText(live.description) !== normalizeText(def.description) ||
    Number(live.priceKes) !== Number(def.priceKes) ||
    Boolean(live.quoteOnly) !== Boolean(def.quoteOnly) ||
    Boolean(live.active) !== Boolean(def.active) ||
    Boolean(live.featured) !== Boolean(def.featured);
  return differs ? 'customized' : 'default';
}

export function getBlogDiffState(live: BlogPostRecord | undefined, def: BlogPostRecord): StarterRecordState {
  if (!live) return 'missing';
  const differs =
    normalizeText(live.title) !== normalizeText(def.title) ||
    normalizeText(live.excerpt) !== normalizeText(def.excerpt) ||
    normalizeText(live.content) !== normalizeText(def.content) ||
    Boolean(live.published) !== Boolean(def.published);
  return differs ? 'customized' : 'default';
}

export function getFaqDiffState(live: FaqItem | undefined, def: FaqItem): StarterRecordState {
  if (!live) return 'missing';
  const differs =
    normalizeText(live.question) !== normalizeText(def.question) ||
    normalizeText(live.answer) !== normalizeText(def.answer) ||
    Boolean(live.active) !== Boolean(def.active);
  return differs ? 'customized' : 'default';
}

const ALLOWED_SETTINGS_KEYS: ReadonlySet<string> = new Set([
  'businessName', 'tradingName', 'country', 'operatingInfo',
  'siteUrl', 'defaultLanguage', 'defaultTimezone', 'siteVisibility',
  'location', 'email', 'phoneDisplay', 'altPhoneDisplay',
  'physicalAddress', 'googleMapsUrl', 'workingHours', 'contactPageIntro',
  'whatsappDisplay', 'whatsappDigits',
  'tagline', 'aboutOverview', 'missionStatement', 'footerNote', 'currency', 'taxRatePct',
  'quoteValidityDays', 'quoteTerms', 'documentPrefix', 'tiktokUrl', 'xUrl',
  'instagramUrl', 'linkedinUrl', 'facebookUrl', 'youtubeUrl', 'otherSocialLinks',
  'privacyRetentionDays', 'showPricingPublic', 'heroEyebrow', 'heroHeadline',
  'heroDescription', 'heroPrimaryCta', 'heroPrimaryCtaRoute', 'heroSecondaryCta',
  'heroSecondaryCtaRoute', 'heroBgImageUrl', 'heroLaptopImageUrl', 'heroPhoneImageUrl',
  'promoBannerActive', 'promoBannerText', 'promoBannerCtaLabel', 'promoBannerCtaRoute',
  'servicesSectionHeading', 'servicesSectionDesc', 'portfolioSectionHeading',
  'portfolioSectionDesc', 'processSectionHeading', 'ctaHeading', 'ctaDescription',
  'homeSections', 'navLabels', 'metaTitle', 'metaDescription', 'metaKeywords',
  'ogImageUrl', 'googleSiteVerification', 'googleAnalyticsId', 'robotsIndexing',
  'enquiryNotificationEmail', 'emailSenderName', 'enquiryNotificationsEnabled',
  'logoUrl', 'footerLogoUrl', 'faviconUrl', 'defaultTheme', 'brandAccentColor',
  'maintenanceMode', 'maintenanceMessage', 'updatedAt',
]);

function buildSettingsPayload(raw: SiteSettings): Record<string, unknown> {
  const merged = cleanOptional({
    ...DEFAULT_SITE_SETTINGS,
    ...raw,
    businessName: (raw.businessName || DEFAULT_SITE_SETTINGS.businessName).trim().slice(0, 100),
    location: (raw.location || DEFAULT_SITE_SETTINGS.location).trim().slice(0, 140),
    email: (raw.email || DEFAULT_SITE_SETTINGS.email).trim().slice(0, 160),
    whatsappDisplay: (raw.whatsappDisplay || DEFAULT_SITE_SETTINGS.whatsappDisplay).trim().slice(0, 32),
    whatsappDigits: (raw.whatsappDigits || DEFAULT_SITE_SETTINGS.whatsappDigits).replace(/[^0-9]/g, '').slice(0, 20),
    currency: 'KES',
    taxRatePct: Math.max(0, Math.min(35, Number(raw.taxRatePct) || 0)),
    quoteValidityDays: Math.max(1, Math.min(180, Math.round(Number(raw.quoteValidityDays) || 30))),
    quoteTerms: (raw.quoteTerms || DEFAULT_SITE_SETTINGS.quoteTerms).slice(0, 2500),
    tiktokUrl: normalizeSocialUrl('tiktok', raw.tiktokUrl),
    xUrl: normalizeSocialUrl('x', raw.xUrl),
    instagramUrl: normalizeSocialUrl('instagram', raw.instagramUrl),
    linkedinUrl: normalizeSocialUrl('linkedin', raw.linkedinUrl),
    facebookUrl: normalizeSocialUrl('facebook', raw.facebookUrl),
    updatedAt: serverTimestamp(),
  });
  const allowed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(merged)) {
    if (ALLOWED_SETTINGS_KEYS.has(k)) {
      allowed[k] = v;
    }
  }
  return allowed;
}

function sanitizeServicePayload(svc: ServiceItem): Record<string, unknown> {
  return cleanOptional({
    id: svc.id,
    title: svc.title.trim().slice(0, 120),
    slug: svc.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 100) || svc.id,
    category: svc.category.trim().slice(0, 80),
    shortSummary: svc.shortSummary.trim().slice(0, 320),
    description: svc.description.trim().slice(0, 1600),
    deliverables: (svc.deliverables || []).map((d) => d.trim()).filter(Boolean).slice(0, 10),
    processNote: svc.processNote?.trim().slice(0, 500) || undefined,
    startingPriceKes: Math.max(0, Math.min(50_000_000, Math.round(Number(svc.startingPriceKes) || 0))),
    unitLabel: (svc.unitLabel || 'Custom quote').trim().slice(0, 60),
    scopeNote: svc.scopeNote?.trim().slice(0, 320) || undefined,
    pricingType: svc.pricingType || undefined,
    quoteOnly: typeof svc.quoteOnly === 'boolean' ? svc.quoteOnly : undefined,
    imageUrl: svc.imageUrl?.trim().slice(0, 1000) || undefined,
    galleryUrls: svc.galleryUrls?.filter(Boolean).slice(0, 8) || undefined,
    featuredOnHome: typeof svc.featuredOnHome === 'boolean' ? svc.featuredOnHome : undefined,
    archived: typeof svc.archived === 'boolean' ? svc.archived : undefined,
    sortOrder: Math.max(0, Math.min(1000, Math.round(Number(svc.sortOrder) || 0))),
    active: Boolean(svc.active),
    updatedAt: serverTimestamp(),
  });
}

function sanitizePortfolioPayload(item: PortfolioItem): Record<string, unknown> {
  return cleanOptional({
    id: item.id,
    title: item.title.trim().slice(0, 140),
    category: item.category.trim().slice(0, 80),
    summary: item.summary.trim().slice(0, 360),
    description: item.description.trim().slice(0, 2000),
    coverImageUrl: (item.coverImageUrl || '').trim().slice(0, 1000),
    galleryUrls: (item.galleryUrls || []).filter(Boolean).slice(0, 8),
    videoUrl: item.videoUrl?.trim().slice(0, 500) || undefined,
    documentUrl: item.documentUrl?.trim().slice(0, 1000) || undefined,
    documentLabel: item.documentLabel?.trim().slice(0, 120) || undefined,
    deliverablesLabel: item.deliverablesLabel?.trim().slice(0, 200) || undefined,
    isSample: Boolean(item.isSample),
    sortOrder: Math.max(0, Math.min(1000, Math.round(Number(item.sortOrder) || 0))),
    active: Boolean(item.active),
    updatedAt: serverTimestamp(),
  });
}

function sanitizePricingPayload(pkg: PricingPackageRecord): Record<string, unknown> {
  const status = pkg.publicationStatus || (pkg.active ? 'published' : 'draft');
  return cleanOptional({
    id: pkg.id,
    name: pkg.name.trim().slice(0, 120),
    category: pkg.category.trim().slice(0, 80),
    description: pkg.description.trim().slice(0, 2000),
    priceKes: Math.max(0, Math.min(100_000_000, Math.round(Number(pkg.priceKes) || 0))),
    quoteOnly: Boolean(pkg.quoteOnly),
    billingLabel: pkg.billingLabel.trim().slice(0, 60),
    features: (pkg.features || []).map((f) => f.trim()).filter(Boolean).slice(0, 24),
    featured: Boolean(pkg.featured),
    publicationStatus: status,
    active: status === 'published',
    sortOrder: Math.max(0, Math.min(1000, Math.round(Number(pkg.sortOrder) || 0))),
    updatedAt: serverTimestamp(),
  });
}

function sanitizeBlogPayload(post: BlogPostRecord): Record<string, unknown> {
  return cleanOptional({
    id: post.id,
    title: post.title.trim().slice(0, 180),
    slug: post.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 120) || post.id,
    category: (post.category || 'Insights').trim().slice(0, 60),
    excerpt: post.excerpt.trim().slice(0, 400),
    content: post.content.trim().slice(0, 12000),
    featuredImageUrl: post.featuredImageUrl?.trim().slice(0, 1000) || undefined,
    authorName: (post.authorName || 'Genius Digital').trim().slice(0, 100),
    publishedAt: (post.publishedAt || new Date().toISOString().slice(0, 10)).trim().slice(0, 32),
    seoTitle: post.seoTitle?.trim().slice(0, 120) || undefined,
    seoDescription: post.seoDescription?.trim().slice(0, 300) || undefined,
    published: Boolean(post.published),
    updatedAt: serverTimestamp(),
  });
}

function sanitizeFaqPayload(faq: FaqItem): Record<string, unknown> {
  return cleanOptional({
    id: faq.id,
    question: faq.question.trim().slice(0, 240),
    answer: faq.answer.trim().slice(0, 1400),
    category: faq.category.trim().slice(0, 60),
    keywords: (faq.keywords || []).map((k) => k.trim()).filter(Boolean).slice(0, 8),
    sortOrder: Math.max(0, Math.min(1000, Math.round(Number(faq.sortOrder) || 0))),
    active: Boolean(faq.active),
    updatedAt: serverTimestamp(),
  });
}

// --- Safe, Idempotent Initialization ---

export async function initializeStarterCategories(params: {
  categories: StarterCategoryId[];
  leaveServicePricesConfigurable: boolean;
  existingServices: ServiceItem[];
  existingPortfolio: PortfolioItem[];
  existingPricing: PricingPackageRecord[];
  existingBlogs: BlogPostRecord[];
  existingFaqs: FaqItem[];
  settingsExists: boolean;
  onProgress?: (done: number, total: number, currentLabel: string) => void;
}): Promise<StarterInitReport> {
  const startedAt = new Date().toISOString();
  const failed: StarterInitFailure[] = [];
  let created = 0;
  let skipped = 0;
  let updated = 0;

  const existingServiceIds = new Set(params.existingServices.map((x) => x.id));
  const existingPortfolioIds = new Set(params.existingPortfolio.map((x) => x.id));
  const existingPricingIds = new Set(params.existingPricing.map((x) => x.id));
  const existingBlogIds = new Set(params.existingBlogs.map((x) => x.id));
  const existingFaqIds = new Set(params.existingFaqs.map((x) => x.id));

  const settingsGroupsToInit: Array<{ cat: StarterCategoryId; keys: Array<keyof SiteSettings>; label: string }> = [];
  if (params.categories.includes('identity')) {
    settingsGroupsToInit.push({ cat: 'identity', keys: IDENTITY_SETTING_KEYS, label: 'Website Identity' });
  }
  if (params.categories.includes('homepage')) {
    settingsGroupsToInit.push({ cat: 'homepage', keys: HOMEPAGE_SETTING_KEYS, label: 'Homepage Content' });
  }
  if (params.categories.includes('footer')) {
    settingsGroupsToInit.push({ cat: 'footer', keys: FOOTER_SETTING_KEYS, label: 'Footer & Contact' });
  }

  const missingServices = params.categories.includes('services')
    ? DEFAULT_SERVICES.filter((s) => !existingServiceIds.has(s.id))
    : [];
  const missingPortfolio = params.categories.includes('portfolio')
    ? DEFAULT_PORTFOLIO.filter((p) => !existingPortfolioIds.has(p.id))
    : [];
  const missingPricing = params.categories.includes('pricing')
    ? DEFAULT_PRICING_PACKAGES.filter((p) => !existingPricingIds.has(p.id))
    : [];
  const missingBlogs = params.categories.includes('blog')
    ? DEFAULT_BLOG_POSTS.filter((b) => !existingBlogIds.has(b.id))
    : [];
  const missingFaqs = params.categories.includes('faqs')
    ? DEFAULT_FAQS.filter((f) => !existingFaqIds.has(f.id))
    : [];

  // Count skipped existing records
  if (params.categories.includes('services')) skipped += DEFAULT_SERVICES.length - missingServices.length;
  if (params.categories.includes('portfolio')) skipped += DEFAULT_PORTFOLIO.length - missingPortfolio.length;
  if (params.categories.includes('pricing')) skipped += DEFAULT_PRICING_PACKAGES.length - missingPricing.length;
  if (params.categories.includes('blog')) skipped += DEFAULT_BLOG_POSTS.length - missingBlogs.length;
  if (params.categories.includes('faqs')) skipped += DEFAULT_FAQS.length - missingFaqs.length;

  const totalSteps =
    (settingsGroupsToInit.length > 0 ? 1 : 0) +
    missingServices.length +
    missingPortfolio.length +
    missingPricing.length +
    missingBlogs.length +
    missingFaqs.length;
  let done = 0;

  // 1. Settings transaction: only fills missing/empty fields; never overwrites customized fields
  if (settingsGroupsToInit.length > 0) {
    params.onProgress?.(done, Math.max(1, totalSteps), 'Website Identity / Homepage / Footer settings');
    try {
      const outcome = await runTransaction(db, async (tx) => {
        const ref = doc(db, 'settings', 'site');
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          tx.set(ref, buildSettingsPayload(DEFAULT_SITE_SETTINGS));
          return 'created';
        }
        const live = snap.data() as Partial<SiteSettings>;
        const merged: SiteSettings = { ...DEFAULT_SITE_SETTINGS, ...live };
        let changed = false;

        for (const group of settingsGroupsToInit) {
          for (const key of group.keys) {
            const liveVal = normalizeText(live[key]);
            const defVal = normalizeText(DEFAULT_SITE_SETTINGS[key]);
            if (!liveVal && defVal) {
              (merged as unknown as Record<string, unknown>)[key] = DEFAULT_SITE_SETTINGS[key];
              changed = true;
            }
          }
        }
        if (!changed) return 'skipped';
        tx.set(ref, buildSettingsPayload(merged));
        return 'updated';
      });
      if (outcome === 'created') created += 1;
      else if (outcome === 'updated') updated += 1;
      else skipped += 1;
    } catch (err) {
      failed.push({
        category: settingsGroupsToInit[0].cat,
        id: 'settings/site',
        title: 'Website Settings',
        error: err instanceof Error ? err.message : 'Transaction failed',
      });
    }
    done += 1;
  }

  // 2. Services (never invent prices when leaveServicePricesConfigurable is true)
  for (const rawSvc of missingServices) {
    const svc = params.leaveServicePricesConfigurable ? makeConfigurableStarterService(rawSvc) : rawSvc;
    params.onProgress?.(done, Math.max(1, totalSteps), svc.title);
    try {
      await setDoc(doc(db, 'services', svc.id), sanitizeServicePayload(svc));
      created += 1;
    } catch (err) {
      failed.push({
        category: 'services',
        id: svc.id,
        title: svc.title,
        error: err instanceof Error ? err.message : 'Write failed',
      });
    }
    done += 1;
  }

  // 3. Portfolio concept previews
  for (const item of missingPortfolio) {
    params.onProgress?.(done, Math.max(1, totalSteps), item.title);
    try {
      await setDoc(doc(db, 'portfolio', item.id), sanitizePortfolioPayload(item));
      created += 1;
    } catch (err) {
      failed.push({
        category: 'portfolio',
        id: item.id,
        title: item.title,
        error: err instanceof Error ? err.message : 'Write failed',
      });
    }
    done += 1;
  }

  // 4. Pricing package templates (drafts, quoteOnly: true, priceKes: 0)
  for (const pkg of missingPricing) {
    params.onProgress?.(done, Math.max(1, totalSteps), pkg.name);
    try {
      await setDoc(doc(db, 'pricingPackages', pkg.id), sanitizePricingPayload(pkg));
      created += 1;
    } catch (err) {
      failed.push({
        category: 'pricing',
        id: pkg.id,
        title: pkg.name,
        error: err instanceof Error ? err.message : 'Write failed',
      });
    }
    done += 1;
  }

  // 5. Blog educational drafts (published: false)
  for (const post of missingBlogs) {
    params.onProgress?.(done, Math.max(1, totalSteps), post.title);
    try {
      await setDoc(doc(db, 'blogPosts', post.id), sanitizeBlogPayload(post));
      created += 1;
    } catch (err) {
      failed.push({
        category: 'blog',
        id: post.id,
        title: post.title,
        error: err instanceof Error ? err.message : 'Write failed',
      });
    }
    done += 1;
  }

  // 6. Chatbot FAQs
  for (const faq of missingFaqs) {
    params.onProgress?.(done, Math.max(1, totalSteps), faq.question);
    try {
      await setDoc(doc(db, 'faqs', faq.id), sanitizeFaqPayload(faq));
      created += 1;
    } catch (err) {
      failed.push({
        category: 'faqs',
        id: faq.id,
        title: faq.question,
        error: err instanceof Error ? err.message : 'Write failed',
      });
    }
    done += 1;
  }

  params.onProgress?.(totalSteps, Math.max(1, totalSteps), 'Completed');

  const finishedAt = new Date().toISOString();
  const summary = `Initialized [${params.categories.join(', ')}]: ${created} created, ${updated} updated (missing fields only), ${skipped} skipped (preserved), ${failed.length} failed.`;

  if (created > 0 || updated > 0 || failed.length > 0) {
    await logAudit('init_starter_content', 'starter', 'bulk', summary).catch(() => undefined);
  }

  return {
    startedAt,
    finishedAt,
    created,
    skipped,
    updated,
    failed,
    categories: params.categories,
    summary,
  };
}

// --- Safe Restore with Backup Snapshot ---

export async function restoreStarterRecords(params: {
  targets: StarterRestoreTarget[];
  preserveMedia: boolean;
  leaveServicePricesConfigurable: boolean;
  liveSettings: SiteSettings;
  settingsExists: boolean;
  liveServices: ServiceItem[];
  livePortfolio: PortfolioItem[];
  livePricing: PricingPackageRecord[];
  liveBlogs: BlogPostRecord[];
  liveFaqs: FaqItem[];
  adminUid?: string;
}): Promise<StarterInitReport> {
  const startedAt = new Date().toISOString();
  const failed: StarterInitFailure[] = [];
  let updated = 0;
  let created = 0;

  // Snapshot all affected live records BEFORE overwriting anything
  const targetSvcIds = new Set(params.targets.filter((t) => t.category === 'services').map((t) => t.id));
  const targetPortIds = new Set(params.targets.filter((t) => t.category === 'portfolio').map((t) => t.id));
  const targetPriceIds = new Set(params.targets.filter((t) => t.category === 'pricing').map((t) => t.id));
  const targetBlogIds = new Set(params.targets.filter((t) => t.category === 'blog').map((t) => t.id));
  const targetFaqIds = new Set(params.targets.filter((t) => t.category === 'faqs').map((t) => t.id));
  const restoreSettings = params.targets.some((t) => t.category === 'identity' || t.category === 'homepage' || t.category === 'footer');

  const backup = makeBackupSnapshot({
    label: `Pre-restore (${params.targets.length} item${params.targets.length === 1 ? '' : 's'})`,
    reason: 'restore',
    settings: restoreSettings && params.settingsExists ? params.liveSettings : undefined,
    services: params.liveServices.filter((s) => targetSvcIds.has(s.id)),
    portfolio: params.livePortfolio.filter((p) => targetPortIds.has(p.id)),
    pricingPackages: params.livePricing.filter((p) => targetPriceIds.has(p.id)),
    blogPosts: params.liveBlogs.filter((b) => targetBlogIds.has(b.id)),
    faqs: params.liveFaqs.filter((f) => targetFaqIds.has(f.id)),
  });
  saveStarterBackupSnapshot(backup, params.adminUid);

  // Restore selected settings groups inside a transaction (preserving media if checked)
  if (restoreSettings) {
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, 'settings', 'site');
        const snap = await tx.get(ref);
        const live = (snap.exists() ? snap.data() : {}) as Partial<SiteSettings>;
        const next: SiteSettings = { ...DEFAULT_SITE_SETTINGS, ...live };

        if (params.targets.some((t) => t.category === 'identity')) {
          for (const k of IDENTITY_SETTING_KEYS) {
            (next as unknown as Record<string, unknown>)[k] = DEFAULT_SITE_SETTINGS[k];
          }
        }
        if (params.targets.some((t) => t.category === 'homepage')) {
          for (const k of HOMEPAGE_SETTING_KEYS) {
            (next as unknown as Record<string, unknown>)[k] = DEFAULT_SITE_SETTINGS[k];
          }
        }
        if (params.targets.some((t) => t.category === 'footer')) {
          for (const k of FOOTER_SETTING_KEYS) {
            // Preserve verified contact details when already set on restore
            if (!normalizeText(live[k]) || k === 'footerNote') {
              (next as unknown as Record<string, unknown>)[k] = DEFAULT_SITE_SETTINGS[k];
            }
          }
        }
        tx.set(ref, buildSettingsPayload(next));
      });
      updated += params.targets.filter((t) => ['identity', 'homepage', 'footer'].includes(t.category)).length;
    } catch (err) {
      failed.push({
        category: 'identity',
        id: 'settings/site',
        title: 'Site Settings',
        error: err instanceof Error ? err.message : 'Restore failed',
      });
    }
  }

  // Services
  for (const t of params.targets.filter((x) => x.category === 'services')) {
    const def = DEFAULT_SERVICES.find((s) => s.id === t.id);
    if (!def) continue;
    const live = params.liveServices.find((s) => s.id === t.id);
    const payload = params.leaveServicePricesConfigurable ? makeConfigurableStarterService(def) : { ...def };
    if (params.preserveMedia && live) {
      if (live.imageUrl) payload.imageUrl = live.imageUrl;
      if (live.galleryUrls?.length) payload.galleryUrls = live.galleryUrls;
    }
    try {
      await setDoc(doc(db, 'services', t.id), sanitizeServicePayload(payload));
      if (live) updated += 1;
      else created += 1;
    } catch (err) {
      failed.push({ category: 'services', id: t.id, title: t.title, error: err instanceof Error ? err.message : 'Restore failed' });
    }
  }

  // Portfolio
  for (const t of params.targets.filter((x) => x.category === 'portfolio')) {
    const def = DEFAULT_PORTFOLIO.find((p) => p.id === t.id);
    if (!def) continue;
    const live = params.livePortfolio.find((p) => p.id === t.id);
    const payload: PortfolioItem = { ...def };
    if (params.preserveMedia && live) {
      if (live.coverImageUrl) payload.coverImageUrl = live.coverImageUrl;
      if (live.galleryUrls?.length) payload.galleryUrls = live.galleryUrls;
    }
    try {
      await setDoc(doc(db, 'portfolio', t.id), sanitizePortfolioPayload(payload));
      if (live) updated += 1;
      else created += 1;
    } catch (err) {
      failed.push({ category: 'portfolio', id: t.id, title: t.title, error: err instanceof Error ? err.message : 'Restore failed' });
    }
  }

  // Pricing packages
  for (const t of params.targets.filter((x) => x.category === 'pricing')) {
    const def = DEFAULT_PRICING_PACKAGES.find((p) => p.id === t.id);
    if (!def) continue;
    const live = params.livePricing.find((p) => p.id === t.id);
    try {
      await setDoc(doc(db, 'pricingPackages', t.id), sanitizePricingPayload(def));
      if (live) updated += 1;
      else created += 1;
    } catch (err) {
      failed.push({ category: 'pricing', id: t.id, title: t.title, error: err instanceof Error ? err.message : 'Restore failed' });
    }
  }

  // Blog posts
  for (const t of params.targets.filter((x) => x.category === 'blog')) {
    const def = DEFAULT_BLOG_POSTS.find((b) => b.id === t.id);
    if (!def) continue;
    const live = params.liveBlogs.find((b) => b.id === t.id);
    const payload: BlogPostRecord = { ...def };
    if (params.preserveMedia && live?.featuredImageUrl) {
      payload.featuredImageUrl = live.featuredImageUrl;
    }
    try {
      await setDoc(doc(db, 'blogPosts', t.id), sanitizeBlogPayload(payload));
      if (live) updated += 1;
      else created += 1;
    } catch (err) {
      failed.push({ category: 'blog', id: t.id, title: t.title, error: err instanceof Error ? err.message : 'Restore failed' });
    }
  }

  // FAQs
  for (const t of params.targets.filter((x) => x.category === 'faqs')) {
    const def = DEFAULT_FAQS.find((f) => f.id === t.id);
    if (!def) continue;
    const live = params.liveFaqs.find((f) => f.id === t.id);
    try {
      await setDoc(doc(db, 'faqs', t.id), sanitizeFaqPayload(def));
      if (live) updated += 1;
      else created += 1;
    } catch (err) {
      failed.push({ category: 'faqs', id: t.id, title: t.title, error: err instanceof Error ? err.message : 'Restore failed' });
    }
  }

  const finishedAt = new Date().toISOString();
  const categories = Array.from(new Set(params.targets.map((t) => t.category)));
  const summary = `Restored starter defaults (${updated} restored, ${created} created, ${failed.length} failed; backup ${backup.id}; preserve media: ${params.preserveMedia ? 'yes' : 'no'}).`;

  await logAudit('restore_starter_content', 'starter', backup.id, summary).catch(() => undefined);

  return {
    startedAt,
    finishedAt,
    created,
    skipped: 0,
    updated,
    failed,
    backupId: backup.id,
    categories,
    summary,
  };
}

// --- Rollback from Backup Snapshot ---

export async function restoreFromBackupSnapshot(snapshot: StarterBackupSnapshot): Promise<StarterInitReport> {
  const startedAt = new Date().toISOString();
  const failed: StarterInitFailure[] = [];
  let updated = 0;

  if (snapshot.data.settings) {
    try {
      await setDoc(doc(db, 'settings', 'site'), buildSettingsPayload(snapshot.data.settings));
      updated += 1;
    } catch (err) {
      failed.push({ category: 'identity', id: 'settings/site', title: 'Site Settings', error: err instanceof Error ? err.message : 'Rollback failed' });
    }
  }
  for (const svc of snapshot.data.services || []) {
    try {
      await setDoc(doc(db, 'services', svc.id), sanitizeServicePayload(svc));
      updated += 1;
    } catch (err) {
      failed.push({ category: 'services', id: svc.id, title: svc.title, error: err instanceof Error ? err.message : 'Rollback failed' });
    }
  }
  for (const item of snapshot.data.portfolio || []) {
    try {
      await setDoc(doc(db, 'portfolio', item.id), sanitizePortfolioPayload(item));
      updated += 1;
    } catch (err) {
      failed.push({ category: 'portfolio', id: item.id, title: item.title, error: err instanceof Error ? err.message : 'Rollback failed' });
    }
  }
  for (const pkg of snapshot.data.pricingPackages || []) {
    try {
      await setDoc(doc(db, 'pricingPackages', pkg.id), sanitizePricingPayload(pkg));
      updated += 1;
    } catch (err) {
      failed.push({ category: 'pricing', id: pkg.id, title: pkg.name, error: err instanceof Error ? err.message : 'Rollback failed' });
    }
  }
  for (const post of snapshot.data.blogPosts || []) {
    try {
      await setDoc(doc(db, 'blogPosts', post.id), sanitizeBlogPayload(post));
      updated += 1;
    } catch (err) {
      failed.push({ category: 'blog', id: post.id, title: post.title, error: err instanceof Error ? err.message : 'Rollback failed' });
    }
  }
  for (const faq of snapshot.data.faqs || []) {
    try {
      await setDoc(doc(db, 'faqs', faq.id), sanitizeFaqPayload(faq));
      updated += 1;
    } catch (err) {
      failed.push({ category: 'faqs', id: faq.id, title: faq.question, error: err instanceof Error ? err.message : 'Rollback failed' });
    }
  }

  const finishedAt = new Date().toISOString();
  const summary = `Rolled back snapshot ${snapshot.id} (${updated} restored, ${failed.length} failed).`;
  await logAudit('rollback_starter_backup', 'starter', snapshot.id, summary).catch(() => undefined);

  return {
    startedAt,
    finishedAt,
    created: 0,
    skipped: 0,
    updated,
    failed,
    backupId: snapshot.id,
    categories: [],
    summary,
  };
}

// --- Single-Record Publish / Archive / Delete Helpers ---

export async function toggleStarterRecordPublished(params: {
  category: 'services' | 'portfolio' | 'pricing' | 'blog' | 'faqs';
  id: string;
  title: string;
  nextPublished: boolean;
}): Promise<void> {
  const collectionName =
    params.category === 'pricing'
      ? 'pricingPackages'
      : params.category === 'blog'
      ? 'blogPosts'
      : params.category;

  const field = params.category === 'blog' ? 'published' : 'active';
  const patch: Record<string, unknown> = {
    [field]: params.nextPublished,
    updatedAt: serverTimestamp(),
  };
  if (params.category === 'services' && params.nextPublished) {
    patch.archived = false;
  }

  await updateDoc(doc(db, collectionName, params.id), patch);
  await logAudit(
    params.nextPublished ? 'publish_starter_record' : 'unpublish_starter_record',
    params.category,
    params.id,
    `${params.nextPublished ? 'Published' : 'Unpublished'} "${params.title}" from Starter Content.`,
  );
}

export async function archiveStarterService(id: string, title: string): Promise<void> {
  await updateDoc(doc(db, 'services', id), {
    archived: true,
    active: false,
    updatedAt: serverTimestamp(),
  });
  await logAudit('archive_service', 'services', id, `Archived service "${title}" from Starter Content.`);
}

export async function deleteStarterRecord(params: {
  category: 'services' | 'portfolio' | 'pricing' | 'blog' | 'faqs';
  id: string;
  title: string;
}): Promise<void> {
  const collectionName =
    params.category === 'pricing'
      ? 'pricingPackages'
      : params.category === 'blog'
      ? 'blogPosts'
      : params.category;

  await deleteDoc(doc(db, collectionName, params.id));
  await logAudit(
    `delete_${params.category}_starter`,
    params.category,
    params.id,
    `Deleted unused starter record "${params.title}" (${params.category}).`,
  );
}
