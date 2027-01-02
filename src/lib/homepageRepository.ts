import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { buildHomepageConfigFromSettings, DEFAULT_HOMEPAGE_CONFIG } from '../data/defaults';
import type {
  HomepageConfigRecord,
  HomepageRevisionRecord,
  HomepageSectionConfig,
  HomepageSectionStatus,
  HomepageSectionType,
  PageRoute,
  SiteSettings,
} from '../types/models';
import {
  DEFAULT_HOME_SECTIONS,
  HOMEPAGE_SECTION_STATUSES,
  HOMEPAGE_SECTION_TYPES,
} from '../types/models';
import { auth, db, formatFirestoreErrorMessage, handleFirestoreError, OperationType } from './firebase';
import { isValidSafeUrl } from './format';
import { logAudit, saveSiteSettings } from './repository';

/**
 * Exact subset of settings/site keys synchronized by Homepage CMS publish/unpublish.
 * Must stay strictly synchronized with canSyncHomepageSettings() in /firestore.rules.
 */
export const HOMEPAGE_SYNCED_SETTINGS_KEYS: readonly (keyof SiteSettings)[] = [
  'heroEyebrow',
  'heroHeadline',
  'heroDescription',
  'heroPrimaryCta',
  'heroPrimaryCtaRoute',
  'heroSecondaryCta',
  'heroSecondaryCtaRoute',
  'heroBgImageUrl',
  'heroLaptopImageUrl',
  'heroPhoneImageUrl',
  'promoBannerActive',
  'promoBannerText',
  'promoBannerCtaLabel',
  'promoBannerCtaRoute',
  'servicesSectionHeading',
  'servicesSectionDesc',
  'portfolioSectionHeading',
  'portfolioSectionDesc',
  'processSectionHeading',
  'ctaHeading',
  'ctaDescription',
  'metaTitle',
  'metaDescription',
  'homeSections',
];

export const ALLOWED_HOMEPAGE_ROUTES: ReadonlyArray<{ value: PageRoute; label: string }> = [
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'quote', label: 'Request a Quote' },
  { value: 'services', label: 'Services' },
  { value: 'about', label: 'About Us' },
  { value: 'pricing', label: 'Pricing' },
  { value: 'blog', label: 'Blog & Guides' },
  { value: 'contact', label: 'Contact' },
  { value: 'home', label: 'Home' },
];

const VALID_ROUTE_SET = new Set<string>(ALLOWED_HOMEPAGE_ROUTES.map((r) => r.value));
const MAX_URL_LEN = 1000;

function tsToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function validateRoute(val: unknown, fallback: string): string {
  const s = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return VALID_ROUTE_SET.has(s) ? s : fallback;
}

function sanitizeSafeUrl(val: unknown, label: string): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!s) return '';
  if (s.startsWith('data:')) {
    throw new Error(`${label} cannot store inline base64 data. Please upload via the Media Library or use an HTTPS link.`);
  }
  if (!isValidSafeUrl(s)) {
    throw new Error(`${label} must start with https://, http://, or /`);
  }
  if (s.length > MAX_URL_LEN) {
    throw new Error(`${label} is too long (maximum ${MAX_URL_LEN} characters).`);
  }
  return s;
}

function sanitizeHttpsUrl(val: unknown, label: string, maxLen = 1000): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!s) return '';
  if (!/^https:\/\/\S+/i.test(s)) {
    throw new Error(`${label} must be an absolute https:// URL.`);
  }
  if (s.length > maxLen) {
    throw new Error(`${label} is too long (maximum ${maxLen} characters).`);
  }
  return s;
}

function cleanSectionType(val: unknown): HomepageSectionType {
  return HOMEPAGE_SECTION_TYPES.includes(val as HomepageSectionType)
    ? (val as HomepageSectionType)
    : 'about';
}

function cleanSectionStatus(val: unknown): HomepageSectionStatus {
  return HOMEPAGE_SECTION_STATUSES.includes(val as HomepageSectionStatus)
    ? (val as HomepageSectionStatus)
    : 'draft';
}

export function normalizeHomepageConfig(
  raw: Partial<HomepageConfigRecord> | null | undefined,
  fallbackSettings?: SiteSettings,
): HomepageConfigRecord {
  const base = fallbackSettings
    ? buildHomepageConfigFromSettings(fallbackSettings)
    : DEFAULT_HOMEPAGE_CONFIG;
  if (!raw || typeof raw !== 'object') return base;

  const rawSections = Array.isArray(raw.sections) ? raw.sections : base.sections;
  const sections: HomepageSectionConfig[] = rawSections
    .slice(0, 15)
    .map((sec, idx) => ({
      id: clampStr(sec?.id, 64, `sec-${idx}`) || `sec-${idx}`,
      type: cleanSectionType(sec?.type),
      label: clampStr(sec?.label, 80, 'Section') || 'Section',
      enabled: Boolean(sec?.enabled),
      status: cleanSectionStatus(sec?.status),
      order: typeof sec?.order === 'number' && Number.isFinite(sec.order) ? sec.order : idx,
    }))
    .sort((a, b) => a.order - b.order)
    .map((s, idx) => ({ ...s, order: idx }));

  const speed = raw.hero?.animation?.speed;
  const cleanSpeed = speed === 'slow' || speed === 'fast' ? speed : 'normal';

  return {
    versionNumber: Math.max(1, Math.min(100000, Math.round(Number(raw.versionNumber) || 1))),
    status: raw.status === 'draft' ? 'draft' : 'published',
    sections: sections.length > 0 ? sections : base.sections,
    promoBanner: {
      text: clampStr(raw.promoBanner?.text, 240, base.promoBanner.text),
      ctaLabel: clampStr(raw.promoBanner?.ctaLabel, 60, base.promoBanner.ctaLabel),
      ctaRoute: validateRoute(raw.promoBanner?.ctaRoute, base.promoBanner.ctaRoute),
    },
    hero: {
      eyebrow: clampStr(raw.hero?.eyebrow, 120, base.hero.eyebrow),
      headline: clampStr(raw.hero?.headline, 180, base.hero.headline),
      description: clampStr(raw.hero?.description, 600, base.hero.description),
      primaryCtaText: clampStr(raw.hero?.primaryCtaText, 60, base.hero.primaryCtaText),
      primaryCtaRoute: validateRoute(raw.hero?.primaryCtaRoute, base.hero.primaryCtaRoute),
      secondaryCtaText: clampStr(raw.hero?.secondaryCtaText, 60, base.hero.secondaryCtaText),
      secondaryCtaRoute: validateRoute(raw.hero?.secondaryCtaRoute, base.hero.secondaryCtaRoute),
      bgImageUrl: clampStr(raw.hero?.bgImageUrl, MAX_URL_LEN, ''),
      mobileBgImageUrl: clampStr(raw.hero?.mobileBgImageUrl, MAX_URL_LEN, ''),
      laptopImageUrl: clampStr(raw.hero?.laptopImageUrl, MAX_URL_LEN, ''),
      phoneImageUrl: clampStr(raw.hero?.phoneImageUrl, MAX_URL_LEN, ''),
      locationNote: clampStr(raw.hero?.locationNote, 200, base.hero.locationNote),
      showHeroCards: raw.hero?.showHeroCards !== false,
      featuredHeroServiceIds: Array.isArray(raw.hero?.featuredHeroServiceIds)
        ? raw.hero.featuredHeroServiceIds.filter((x) => typeof x === 'string' && x.trim()).slice(0, 4)
        : [],
      animation: {
        enableFloating: raw.hero?.animation?.enableFloating !== false,
        speed: cleanSpeed,
        enableMovement: raw.hero?.animation?.enableMovement !== false,
        enableGlows: raw.hero?.animation?.enableGlows !== false,
        networkOpacity: clampNum(raw.hero?.animation?.networkOpacity, 0, 1, 1),
        bgOverlayOpacity: clampNum(raw.hero?.animation?.bgOverlayOpacity, 0, 0.9, 0.2),
      },
    },
    about: {
      eyebrow: clampStr(raw.about?.eyebrow, 80, base.about.eyebrow),
      heading: clampStr(raw.about?.heading, 180, base.about.heading),
      description: clampStr(raw.about?.description, 1600, base.about.description),
      supportingContent: clampStr(raw.about?.supportingContent, 1200, base.about.supportingContent),
      imageUrl: clampStr(raw.about?.imageUrl, MAX_URL_LEN, ''),
      ctaText: clampStr(raw.about?.ctaText, 60, base.about.ctaText),
      ctaRoute: validateRoute(raw.about?.ctaRoute, base.about.ctaRoute),
    },
    servicesPreview: {
      eyebrow: clampStr(raw.servicesPreview?.eyebrow, 80, base.servicesPreview.eyebrow),
      heading: clampStr(raw.servicesPreview?.heading, 160, base.servicesPreview.heading),
      description: clampStr(raw.servicesPreview?.description, 400, base.servicesPreview.description),
      featuredServiceIds: Array.isArray(raw.servicesPreview?.featuredServiceIds)
        ? raw.servicesPreview.featuredServiceIds.filter((x) => typeof x === 'string' && x.trim()).slice(0, 12)
        : [],
      maxCount: Math.round(clampNum(raw.servicesPreview?.maxCount, 3, 12, 6)),
    },
    portfolioPreview: {
      eyebrow: clampStr(raw.portfolioPreview?.eyebrow, 80, base.portfolioPreview.eyebrow),
      heading: clampStr(raw.portfolioPreview?.heading, 160, base.portfolioPreview.heading),
      description: clampStr(raw.portfolioPreview?.description, 400, base.portfolioPreview.description),
      featuredPortfolioIds: Array.isArray(raw.portfolioPreview?.featuredPortfolioIds)
        ? raw.portfolioPreview.featuredPortfolioIds.filter((x) => typeof x === 'string' && x.trim()).slice(0, 8)
        : [],
      maxCount: Math.round(clampNum(raw.portfolioPreview?.maxCount, 2, 8, 4)),
    },
    whyChooseUs: {
      eyebrow: clampStr(raw.whyChooseUs?.eyebrow, 80, base.whyChooseUs.eyebrow),
      heading: clampStr(raw.whyChooseUs?.heading, 160, base.whyChooseUs.heading),
      description: clampStr(raw.whyChooseUs?.description, 400, base.whyChooseUs.description),
      items: (Array.isArray(raw.whyChooseUs?.items) ? raw.whyChooseUs.items : base.whyChooseUs.items)
        .slice(0, 12)
        .map((item, idx) => ({
          id: clampStr(item?.id, 64, `why-${idx}`) || `why-${idx}`,
          title: clampStr(item?.title, 100, ''),
          description: clampStr(item?.description, 400, ''),
          imageUrl: clampStr(item?.imageUrl, MAX_URL_LEN, ''),
          order: idx,
        })),
    },
    process: {
      eyebrow: clampStr(raw.process?.eyebrow, 80, base.process.eyebrow),
      heading: clampStr(raw.process?.heading, 160, base.process.heading),
      steps: (Array.isArray(raw.process?.steps) ? raw.process.steps : base.process.steps)
        .slice(0, 12)
        .map((step, idx) => ({
          id: clampStr(step?.id, 64, `step-${idx}`) || `step-${idx}`,
          numberLabel: clampStr(step?.numberLabel, 12, `${String(idx + 1).padStart(2, '0')}.`),
          title: clampStr(step?.title, 100, ''),
          description: clampStr(step?.description, 400, ''),
          imageUrl: clampStr(step?.imageUrl, MAX_URL_LEN, ''),
          order: idx,
        })),
    },
    testimonials: {
      eyebrow: clampStr(raw.testimonials?.eyebrow, 80, base.testimonials.eyebrow),
      heading: clampStr(raw.testimonials?.heading, 160, base.testimonials.heading),
      description: clampStr(raw.testimonials?.description, 400, base.testimonials.description),
      items: (Array.isArray(raw.testimonials?.items) ? raw.testimonials.items : [])
        .slice(0, 20)
        .map((item, idx) => ({
          id: clampStr(item?.id, 64, `test-${idx}`) || `test-${idx}`,
          quote: clampStr(item?.quote, 600, ''),
          clientName: clampStr(item?.clientName, 100, ''),
          clientRole: clampStr(item?.clientRole, 100, ''),
          company: clampStr(item?.company, 120, ''),
          imageUrl: clampStr(item?.imageUrl, MAX_URL_LEN, ''),
          permissionVerified: Boolean(item?.permissionVerified),
          published: Boolean(item?.published),
          order: idx,
        })),
    },
    statistics: {
      eyebrow: clampStr(raw.statistics?.eyebrow, 80, base.statistics.eyebrow),
      heading: clampStr(raw.statistics?.heading, 160, base.statistics.heading),
      description: clampStr(raw.statistics?.description, 400, base.statistics.description),
      items: (Array.isArray(raw.statistics?.items) ? raw.statistics.items : [])
        .slice(0, 12)
        .map((item, idx) => ({
          id: clampStr(item?.id, 64, `stat-${idx}`) || `stat-${idx}`,
          value: clampStr(item?.value, 32, ''),
          label: clampStr(item?.label, 80, ''),
          note: clampStr(item?.note, 160, ''),
          verifiedByAdmin: Boolean(item?.verifiedByAdmin),
          order: idx,
        })),
    },
    blogPreview: {
      eyebrow: clampStr(raw.blogPreview?.eyebrow, 80, base.blogPreview.eyebrow),
      heading: clampStr(raw.blogPreview?.heading, 160, base.blogPreview.heading),
      description: clampStr(raw.blogPreview?.description, 400, base.blogPreview.description),
      featuredBlogIds: Array.isArray(raw.blogPreview?.featuredBlogIds)
        ? raw.blogPreview.featuredBlogIds.filter((x) => typeof x === 'string' && x.trim()).slice(0, 6)
        : [],
      maxCount: Math.round(clampNum(raw.blogPreview?.maxCount, 2, 6, 3)),
    },
    cta: {
      heading: clampStr(raw.cta?.heading, 180, base.cta.heading),
      description: clampStr(raw.cta?.description, 400, base.cta.description),
      primaryButtonText: clampStr(raw.cta?.primaryButtonText, 60, base.cta.primaryButtonText),
      primaryButtonRoute: validateRoute(raw.cta?.primaryButtonRoute, base.cta.primaryButtonRoute),
      showWhatsAppButton: raw.cta?.showWhatsAppButton !== false,
      whatsAppLabel: clampStr(raw.cta?.whatsAppLabel, 60, base.cta.whatsAppLabel),
      bgImageUrl: clampStr(raw.cta?.bgImageUrl, MAX_URL_LEN, ''),
    },
    seo: {
      seoTitle: clampStr(raw.seo?.seoTitle, 120, base.seo.seoTitle),
      metaDescription: clampStr(raw.seo?.metaDescription, 300, base.seo.metaDescription),
      canonicalUrl: clampStr(raw.seo?.canonicalUrl, 300, base.seo.canonicalUrl),
      ogTitle: clampStr(raw.seo?.ogTitle, 120, base.seo.ogTitle),
      ogDescription: clampStr(raw.seo?.ogDescription, 300, base.seo.ogDescription),
      ogImageUrl: clampStr(raw.seo?.ogImageUrl, MAX_URL_LEN, base.seo.ogImageUrl),
      twitterImageUrl: clampStr(raw.seo?.twitterImageUrl, MAX_URL_LEN, base.seo.twitterImageUrl),
    },
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : undefined,
    updatedByEmail: typeof raw.updatedByEmail === 'string' ? raw.updatedByEmail : undefined,
    updatedAt: tsToIso(raw.updatedAt),
  };
}

function sanitizeForFirestore(
  config: HomepageConfigRecord,
  status: 'draft' | 'published',
  versionNumber: number,
  actorUid: string,
  actorEmail: string,
): Record<string, unknown> {
  // Validate all URLs strictly before writing
  const heroBg = sanitizeSafeUrl(config.hero.bgImageUrl, 'Hero Desktop Background');
  const heroMobileBg = sanitizeSafeUrl(config.hero.mobileBgImageUrl, 'Hero Mobile Background');
  const heroLaptop = sanitizeSafeUrl(config.hero.laptopImageUrl, 'Hero Laptop Screen Image');
  const heroPhone = sanitizeSafeUrl(config.hero.phoneImageUrl, 'Hero Smartphone Screen Image');
  const aboutImg = sanitizeSafeUrl(config.about.imageUrl, 'About Section Image');
  const ctaBg = sanitizeSafeUrl(config.cta.bgImageUrl, 'CTA Background Image');
  const canonicalUrl = sanitizeHttpsUrl(config.seo.canonicalUrl, 'Canonical URL', 300);
  const ogImageUrl = sanitizeHttpsUrl(config.seo.ogImageUrl, 'Open Graph Image URL');
  const twitterImageUrl = sanitizeHttpsUrl(config.seo.twitterImageUrl, 'Twitter/X Image URL');

  const whyItems = config.whyChooseUs.items.slice(0, 12).map((item, idx) => ({
    id: clampStr(item.id, 64, `why-${idx}`) || `why-${idx}`,
    title: clampStr(item.title, 100),
    description: clampStr(item.description, 400),
    imageUrl: sanitizeSafeUrl(item.imageUrl, `Why Choose Us item #${idx + 1} image`),
    order: idx,
  }));

  const processSteps = config.process.steps.slice(0, 12).map((step, idx) => ({
    id: clampStr(step.id, 64, `step-${idx}`) || `step-${idx}`,
    numberLabel: clampStr(step.numberLabel, 12, `${String(idx + 1).padStart(2, '0')}.`),
    title: clampStr(step.title, 100),
    description: clampStr(step.description, 400),
    imageUrl: sanitizeSafeUrl(step.imageUrl, `Process step #${idx + 1} image`),
    order: idx,
  }));

  const testimonialItems = config.testimonials.items.slice(0, 20).map((item, idx) => ({
    id: clampStr(item.id, 64, `test-${idx}`) || `test-${idx}`,
    quote: clampStr(item.quote, 600),
    clientName: clampStr(item.clientName, 100),
    clientRole: clampStr(item.clientRole, 100),
    company: clampStr(item.company, 120),
    imageUrl: sanitizeSafeUrl(item.imageUrl, `Testimonial #${idx + 1} image`),
    permissionVerified: Boolean(item.permissionVerified),
    published: Boolean(item.published && item.permissionVerified),
    order: idx,
  }));

  const statItems = config.statistics.items.slice(0, 12).map((item, idx) => ({
    id: clampStr(item.id, 64, `stat-${idx}`) || `stat-${idx}`,
    value: clampStr(item.value, 32),
    label: clampStr(item.label, 80),
    note: clampStr(item.note, 160),
    verifiedByAdmin: Boolean(item.verifiedByAdmin),
    order: idx,
  }));

  const sections = config.sections
    .slice(0, 15)
    .sort((a, b) => a.order - b.order)
    .map((sec, idx) => ({
      id: clampStr(sec.id, 64, `sec-${idx}`) || `sec-${idx}`,
      type: cleanSectionType(sec.type),
      label: clampStr(sec.label, 80, 'Section') || 'Section',
      enabled: Boolean(sec.enabled),
      status: cleanSectionStatus(sec.status),
      order: idx,
    }));

  return {
    versionNumber: Math.max(1, Math.min(100000, Math.round(versionNumber))),
    status,
    sections,
    promoBanner: {
      text: clampStr(config.promoBanner.text, 240),
      ctaLabel: clampStr(config.promoBanner.ctaLabel, 60),
      ctaRoute: validateRoute(config.promoBanner.ctaRoute, 'quote'),
    },
    hero: {
      eyebrow: clampStr(config.hero.eyebrow, 120),
      headline: clampStr(config.hero.headline, 180),
      description: clampStr(config.hero.description, 600),
      primaryCtaText: clampStr(config.hero.primaryCtaText, 60),
      primaryCtaRoute: validateRoute(config.hero.primaryCtaRoute, 'portfolio'),
      secondaryCtaText: clampStr(config.hero.secondaryCtaText, 60),
      secondaryCtaRoute: validateRoute(config.hero.secondaryCtaRoute, 'quote'),
      bgImageUrl: heroBg,
      mobileBgImageUrl: heroMobileBg,
      laptopImageUrl: heroLaptop,
      phoneImageUrl: heroPhone,
      locationNote: clampStr(config.hero.locationNote, 200),
      showHeroCards: Boolean(config.hero.showHeroCards),
      featuredHeroServiceIds: config.hero.featuredHeroServiceIds
        .filter((x) => typeof x === 'string' && x.trim())
        .slice(0, 4),
      animation: {
        enableFloating: Boolean(config.hero.animation.enableFloating),
        speed:
          config.hero.animation.speed === 'slow' || config.hero.animation.speed === 'fast'
            ? config.hero.animation.speed
            : 'normal',
        enableMovement: Boolean(config.hero.animation.enableMovement),
        enableGlows: Boolean(config.hero.animation.enableGlows),
        networkOpacity: clampNum(config.hero.animation.networkOpacity, 0, 1, 1),
        bgOverlayOpacity: clampNum(config.hero.animation.bgOverlayOpacity, 0, 0.9, 0.2),
      },
    },
    about: {
      eyebrow: clampStr(config.about.eyebrow, 80),
      heading: clampStr(config.about.heading, 180),
      description: clampStr(config.about.description, 1600),
      supportingContent: clampStr(config.about.supportingContent, 1200),
      imageUrl: aboutImg,
      ctaText: clampStr(config.about.ctaText, 60),
      ctaRoute: validateRoute(config.about.ctaRoute, 'about'),
    },
    servicesPreview: {
      eyebrow: clampStr(config.servicesPreview.eyebrow, 80),
      heading: clampStr(config.servicesPreview.heading, 160),
      description: clampStr(config.servicesPreview.description, 400),
      featuredServiceIds: config.servicesPreview.featuredServiceIds
        .filter((x) => typeof x === 'string' && x.trim())
        .slice(0, 12),
      maxCount: Math.round(clampNum(config.servicesPreview.maxCount, 3, 12, 6)),
    },
    portfolioPreview: {
      eyebrow: clampStr(config.portfolioPreview.eyebrow, 80),
      heading: clampStr(config.portfolioPreview.heading, 160),
      description: clampStr(config.portfolioPreview.description, 400),
      featuredPortfolioIds: config.portfolioPreview.featuredPortfolioIds
        .filter((x) => typeof x === 'string' && x.trim())
        .slice(0, 8),
      maxCount: Math.round(clampNum(config.portfolioPreview.maxCount, 2, 8, 4)),
    },
    whyChooseUs: {
      eyebrow: clampStr(config.whyChooseUs.eyebrow, 80),
      heading: clampStr(config.whyChooseUs.heading, 160),
      description: clampStr(config.whyChooseUs.description, 400),
      items: whyItems,
    },
    process: {
      eyebrow: clampStr(config.process.eyebrow, 80),
      heading: clampStr(config.process.heading, 160),
      steps: processSteps,
    },
    testimonials: {
      eyebrow: clampStr(config.testimonials.eyebrow, 80),
      heading: clampStr(config.testimonials.heading, 160),
      description: clampStr(config.testimonials.description, 400),
      items: testimonialItems,
    },
    statistics: {
      eyebrow: clampStr(config.statistics.eyebrow, 80),
      heading: clampStr(config.statistics.heading, 160),
      description: clampStr(config.statistics.description, 400),
      items: statItems,
    },
    blogPreview: {
      eyebrow: clampStr(config.blogPreview.eyebrow, 80),
      heading: clampStr(config.blogPreview.heading, 160),
      description: clampStr(config.blogPreview.description, 400),
      featuredBlogIds: config.blogPreview.featuredBlogIds
        .filter((x) => typeof x === 'string' && x.trim())
        .slice(0, 6),
      maxCount: Math.round(clampNum(config.blogPreview.maxCount, 2, 6, 3)),
    },
    cta: {
      heading: clampStr(config.cta.heading, 180),
      description: clampStr(config.cta.description, 400),
      primaryButtonText: clampStr(config.cta.primaryButtonText, 60),
      primaryButtonRoute: validateRoute(config.cta.primaryButtonRoute, 'quote'),
      showWhatsAppButton: Boolean(config.cta.showWhatsAppButton),
      whatsAppLabel: clampStr(config.cta.whatsAppLabel, 60),
      bgImageUrl: ctaBg,
    },
    seo: {
      seoTitle: clampStr(config.seo.seoTitle, 120),
      metaDescription: clampStr(config.seo.metaDescription, 300),
      canonicalUrl,
      ogTitle: clampStr(config.seo.ogTitle, 120),
      ogDescription: clampStr(config.seo.ogDescription, 300),
      ogImageUrl,
      twitterImageUrl,
    },
    updatedByUid: clampStr(actorUid, 128, 'admin'),
    updatedByEmail: clampStr(actorEmail, 160, ''),
  };
}

export function diffHomepageSections(
  base: HomepageConfigRecord,
  next: HomepageConfigRecord,
): string[] {
  const changed: string[] = [];
  if (JSON.stringify(base.sections) !== JSON.stringify(next.sections)) {
    changed.push('Section Order & Visibility');
  }
  if (JSON.stringify(base.promoBanner) !== JSON.stringify(next.promoBanner)) {
    changed.push('Announcement Banner');
  }
  if (JSON.stringify(base.hero) !== JSON.stringify(next.hero)) {
    changed.push('Hero Section');
  }
  if (JSON.stringify(base.about) !== JSON.stringify(next.about)) {
    changed.push('About Preview');
  }
  if (JSON.stringify(base.servicesPreview) !== JSON.stringify(next.servicesPreview)) {
    changed.push('Services Preview');
  }
  if (JSON.stringify(base.portfolioPreview) !== JSON.stringify(next.portfolioPreview)) {
    changed.push('Portfolio Preview');
  }
  if (JSON.stringify(base.whyChooseUs) !== JSON.stringify(next.whyChooseUs)) {
    changed.push('Why Choose Us');
  }
  if (JSON.stringify(base.process) !== JSON.stringify(next.process)) {
    changed.push('Our Process');
  }
  if (JSON.stringify(base.testimonials) !== JSON.stringify(next.testimonials)) {
    changed.push('Testimonials');
  }
  if (JSON.stringify(base.statistics) !== JSON.stringify(next.statistics)) {
    changed.push('Statistics');
  }
  if (JSON.stringify(base.blogPreview) !== JSON.stringify(next.blogPreview)) {
    changed.push('Blog Preview');
  }
  if (JSON.stringify(base.cta) !== JSON.stringify(next.cta)) {
    changed.push('Call to Action');
  }
  if (JSON.stringify(base.seo) !== JSON.stringify(next.seo)) {
    changed.push('SEO & Social Sharing');
  }
  return changed;
}

async function ensureVerifiedHomepageActor(): Promise<{ uid: string; email: string }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in with a verified administrator Google account to modify the Homepage CMS.');
  }
  try {
    const tokenResult = await user.getIdTokenResult(true);
    if (tokenResult.claims.email_verified !== true) {
      throw new Error(
        'Your Google sign-in token does not include a verified email claim. Sign out, sign back in with your verified Google account, and try again.',
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('verified email claim')) {
      throw err;
    }
    // Transient refresh failure: let Firestore evaluate and return the authoritative error.
  }
  return {
    uid: user.uid,
    email: user.email || '',
  };
}

function generateRevisionId(status: string, versionNumber: number): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `rev-v${versionNumber}-${status}-${Date.now().toString(36)}-${rand}`
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
}

/**
 * Public read — STRICTLY fetches ONLY `homepageConfigs/published`.
 * Never reads drafts so unpublished content can never leak publicly.
 */
export async function fetchPublishedHomepageConfig(): Promise<HomepageConfigRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'homepageConfigs', 'published'));
    if (!snap.exists()) return null;
    const raw = snap.data() as Partial<HomepageConfigRecord>;
    if (raw.status !== 'published') return null;
    return normalizeHomepageConfig(raw);
  } catch (err) {
    console.warn('Published homepage config fetch skipped or initializing:', err);
    return null;
  }
}

export async function fetchAdminHomepageState(fallbackSettings: SiteSettings): Promise<{
  published: HomepageConfigRecord | null;
  draft: HomepageConfigRecord;
  revisions: HomepageRevisionRecord[];
  hasDraftDoc: boolean;
}> {
  try {
    const [pubSnap, draftSnap, revSnap] = await Promise.all([
      getDoc(doc(db, 'homepageConfigs', 'published')).catch((err) =>
        handleFirestoreError(err, OperationType.GET, 'homepageConfigs/published'),
      ),
      getDoc(doc(db, 'homepageConfigs', 'draft')).catch((err) =>
        handleFirestoreError(err, OperationType.GET, 'homepageConfigs/draft'),
      ),
      getDocs(
        query(collection(db, 'homepageRevisions'), orderBy('createdAt', 'desc'), limit(25)),
      ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'homepageRevisions')),
    ]);

    const published = pubSnap.exists()
      ? normalizeHomepageConfig(pubSnap.data() as Partial<HomepageConfigRecord>, fallbackSettings)
      : null;

    const draft = draftSnap.exists()
      ? normalizeHomepageConfig(draftSnap.data() as Partial<HomepageConfigRecord>, fallbackSettings)
      : published
        ? { ...published, status: 'draft' as const }
        : { ...buildHomepageConfigFromSettings(fallbackSettings), status: 'draft' as const };

    const revisions: HomepageRevisionRecord[] = revSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const status =
        data.status === 'published' || data.status === 'restored' || data.status === 'unpublished'
          ? data.status
          : 'draft';
      return {
        id: d.id,
        versionNumber: Number(data.versionNumber) || 1,
        status,
        actorUid: typeof data.actorUid === 'string' ? data.actorUid : '',
        actorEmail: typeof data.actorEmail === 'string' ? data.actorEmail : '',
        changedSections: Array.isArray(data.changedSections)
          ? data.changedSections.filter((x): x is string => typeof x === 'string')
          : [],
        note: typeof data.note === 'string' ? data.note : '',
        snapshot: normalizeHomepageConfig(data.snapshot as Partial<HomepageConfigRecord>, fallbackSettings),
        createdAt: tsToIso(data.createdAt),
      };
    });

    return {
      published,
      draft,
      revisions,
      hasDraftDoc: draftSnap.exists(),
    };
  } catch (err) {
    return handleFirestoreError(err, OperationType.GET, 'homepageConfigs');
  }
}

export async function saveHomepageDraft(
  config: HomepageConfigRecord,
  changedSections: string[],
  note = 'Saved homepage draft',
): Promise<{ versionNumber: number; revisionId: string }> {
  const actor = await ensureVerifiedHomepageActor();
  const nextVersion = Math.max(1, (config.versionNumber || 1) + 1);
  const payload = sanitizeForFirestore(config, 'draft', nextVersion, actor.uid, actor.email);
  const revId = generateRevisionId('draft', nextVersion);

  try {
    await setDoc(doc(db, 'homepageConfigs', 'draft'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, 'homepageConfigs/draft');
  }

  try {
    await setDoc(doc(db, 'homepageRevisions', revId), {
      id: revId,
      versionNumber: nextVersion,
      status: 'draft',
      actorUid: actor.uid,
      actorEmail: actor.email,
      changedSections: changedSections.slice(0, 20),
      note: clampStr(note, 300, 'Saved homepage draft'),
      snapshot: payload,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    return handleFirestoreError(err, OperationType.CREATE, `homepageRevisions/${revId}`);
  }

  try {
    await logAudit(
      'save_homepage_draft',
      'homepageConfigs',
      'draft',
      `Saved homepage draft v${nextVersion}${changedSections.length ? `: ${changedSections.slice(0, 4).join(', ')}` : ''}`,
    );
  } catch (auditErr) {
    console.warn('Homepage draft saved, but audit log entry could not be written:', auditErr);
  }

  return { versionNumber: nextVersion, revisionId: revId };
}

export async function publishHomepageDraft(
  config: HomepageConfigRecord,
  currentSettings: SiteSettings,
  changedSections: string[],
  note = 'Published homepage live',
): Promise<{
  versionNumber: number;
  revisionId: string;
  settingsSynced: boolean;
  settingsSyncWarning?: string;
}> {
  const actor = await ensureVerifiedHomepageActor();
  const nextVersion = Math.max(1, (config.versionNumber || 1) + 1);

  // Promote any enabled 'draft' sections to 'published' cleanly when publishing live
  const promotedConfig: HomepageConfigRecord = {
    ...config,
    sections: config.sections.map((sec) => ({
      ...sec,
      status: sec.enabled && sec.status === 'draft' ? 'published' : sec.status,
    })),
  };

  const publishedPayload = sanitizeForFirestore(
    promotedConfig,
    'published',
    nextVersion,
    actor.uid,
    actor.email,
  );
  const draftPayload = {
    ...publishedPayload,
    status: 'draft',
  };
  const revId = generateRevisionId('published', nextVersion);

  try {
    await setDoc(doc(db, 'homepageConfigs', 'published'), {
      ...publishedPayload,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, 'homepageConfigs/published');
  }

  try {
    await setDoc(doc(db, 'homepageConfigs', 'draft'), {
      ...draftPayload,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, 'homepageConfigs/draft');
  }

  try {
    await setDoc(doc(db, 'homepageRevisions', revId), {
      id: revId,
      versionNumber: nextVersion,
      status: 'published',
      actorUid: actor.uid,
      actorEmail: actor.email,
      changedSections: changedSections.slice(0, 20),
      note: clampStr(note, 300, 'Published homepage live'),
      snapshot: publishedPayload,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    return handleFirestoreError(err, OperationType.CREATE, `homepageRevisions/${revId}`);
  }

  // Keep shared site settings synchronized with published homepage copy (scoped to homepage keys)
  const isSectionLive = (type: HomepageSectionType) =>
    promotedConfig.sections.some((s) => s.type === type && s.enabled && s.status === 'published');

  let settingsSynced = true;
  let settingsSyncWarning: string | undefined;
  try {
    await saveSiteSettings(
      {
        ...currentSettings,
        heroEyebrow: promotedConfig.hero.eyebrow,
        heroHeadline: promotedConfig.hero.headline,
        heroDescription: promotedConfig.hero.description,
        heroPrimaryCta: promotedConfig.hero.primaryCtaText,
        heroPrimaryCtaRoute: promotedConfig.hero.primaryCtaRoute,
        heroSecondaryCta: promotedConfig.hero.secondaryCtaText,
        heroSecondaryCtaRoute: promotedConfig.hero.secondaryCtaRoute,
        heroBgImageUrl: promotedConfig.hero.bgImageUrl,
        heroLaptopImageUrl: promotedConfig.hero.laptopImageUrl,
        heroPhoneImageUrl: promotedConfig.hero.phoneImageUrl,
        promoBannerActive: isSectionLive('promo_banner') && Boolean(promotedConfig.promoBanner.text),
        promoBannerText: promotedConfig.promoBanner.text,
        promoBannerCtaLabel: promotedConfig.promoBanner.ctaLabel,
        promoBannerCtaRoute: promotedConfig.promoBanner.ctaRoute,
        servicesSectionHeading: promotedConfig.servicesPreview.heading,
        servicesSectionDesc: promotedConfig.servicesPreview.description,
        portfolioSectionHeading: promotedConfig.portfolioPreview.heading,
        portfolioSectionDesc: promotedConfig.portfolioPreview.description,
        processSectionHeading: promotedConfig.process.heading,
        ctaHeading: promotedConfig.cta.heading,
        ctaDescription: promotedConfig.cta.description,
        metaTitle: promotedConfig.seo.seoTitle || currentSettings.metaTitle,
        metaDescription: promotedConfig.seo.metaDescription || currentSettings.metaDescription,
        homeSections: {
          ...DEFAULT_HOME_SECTIONS,
          showHeroCards: promotedConfig.hero.showHeroCards,
          showPromoBanner: isSectionLive('promo_banner'),
          showServices: isSectionLive('services'),
          showPortfolio: isSectionLive('portfolio'),
          showProcess: isSectionLive('process'),
          showCta: isSectionLive('cta'),
        },
      },
      'Homepage CMS publish sync',
      { changedKeys: [...HOMEPAGE_SYNCED_SETTINGS_KEYS] },
    );
  } catch (syncErr) {
    settingsSynced = false;
    settingsSyncWarning = formatFirestoreErrorMessage(
      syncErr,
      'Published homepage saved, but Website Settings sync failed.',
    );
    console.warn('Homepage published, but settings/site sync failed:', syncErr);
  }

  try {
    await logAudit(
      'publish_homepage',
      'homepageConfigs',
      'published',
      `Published homepage v${nextVersion} live${changedSections.length ? `: ${changedSections.slice(0, 4).join(', ')}` : ''}`,
    );
  } catch (auditErr) {
    console.warn('Homepage published, but audit log entry could not be written:', auditErr);
  }

  return { versionNumber: nextVersion, revisionId: revId, settingsSynced, settingsSyncWarning };
}

/**
 * Unpublishes the live homepage by archiving its snapshot to homepageRevisions,
 * removing homepageConfigs/published (so zero unpublished content is served publicly),
 * and disabling synced homepage section flags in settings/site while keeping
 * homepageConfigs/draft intact for continued editing.
 */
export async function unpublishHomepage(
  publishedConfig: HomepageConfigRecord,
  currentSettings: SiteSettings,
  note = 'Unpublished live homepage',
): Promise<{
  versionNumber: number;
  revisionId: string;
  settingsSynced: boolean;
  settingsSyncWarning?: string;
}> {
  const actor = await ensureVerifiedHomepageActor();
  const nextVersion = Math.max(1, (publishedConfig.versionNumber || 1) + 1);
  const snapshotPayload = sanitizeForFirestore(
    publishedConfig,
    'published',
    publishedConfig.versionNumber || 1,
    actor.uid,
    actor.email,
  );
  const revId = generateRevisionId('unpublished', nextVersion);

  try {
    await setDoc(doc(db, 'homepageRevisions', revId), {
      id: revId,
      versionNumber: nextVersion,
      status: 'unpublished',
      actorUid: actor.uid,
      actorEmail: actor.email,
      changedSections: ['Unpublished Live Homepage'],
      note: clampStr(note, 300, 'Unpublished live homepage'),
      snapshot: snapshotPayload,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    return handleFirestoreError(err, OperationType.CREATE, `homepageRevisions/${revId}`);
  }

  try {
    await deleteDoc(doc(db, 'homepageConfigs', 'published'));
  } catch (err) {
    return handleFirestoreError(err, OperationType.DELETE, 'homepageConfigs/published');
  }

  let settingsSynced = true;
  let settingsSyncWarning: string | undefined;
  try {
    await saveSiteSettings(
      {
        ...currentSettings,
        promoBannerActive: false,
        homeSections: {
          showHeroCards: false,
          showPromoBanner: false,
          showServices: false,
          showPortfolio: false,
          showProcess: false,
          showCta: false,
        },
      },
      'Homepage CMS unpublish sync',
      { changedKeys: ['promoBannerActive', 'homeSections'] },
    );
  } catch (syncErr) {
    settingsSynced = false;
    settingsSyncWarning = formatFirestoreErrorMessage(
      syncErr,
      'Live homepage unpublished, but Website Settings section flags could not be updated.',
    );
    console.warn('Homepage unpublished, but settings/site sync failed:', syncErr);
  }

  try {
    await logAudit(
      'unpublish_homepage',
      'homepageConfigs',
      'published',
      `Unpublished live homepage (archived snapshot v${publishedConfig.versionNumber || 1}). Draft preserved.`,
    );
  } catch (auditErr) {
    console.warn('Homepage unpublished, but audit log entry could not be written:', auditErr);
  }

  return { versionNumber: nextVersion, revisionId: revId, settingsSynced, settingsSyncWarning };
}

export async function restoreHomepageRevision(
  revision: HomepageRevisionRecord,
): Promise<{ versionNumber: number; revisionId: string; restoredConfig: HomepageConfigRecord }> {
  const actor = await ensureVerifiedHomepageActor();
  const nextVersion = Math.max(1, (revision.versionNumber || 1) + 1);
  const restoredPayload = sanitizeForFirestore(
    revision.snapshot,
    'draft',
    nextVersion,
    actor.uid,
    actor.email,
  );
  const revId = generateRevisionId('restored', nextVersion);

  try {
    await setDoc(doc(db, 'homepageConfigs', 'draft'), {
      ...restoredPayload,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, 'homepageConfigs/draft');
  }

  try {
    await setDoc(doc(db, 'homepageRevisions', revId), {
      id: revId,
      versionNumber: nextVersion,
      status: 'restored',
      actorUid: actor.uid,
      actorEmail: actor.email,
      changedSections: [`Restored from v${revision.versionNumber}`],
      note: `Restored v${revision.versionNumber} (${revision.status}) into draft without overwriting history.`,
      snapshot: restoredPayload,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    return handleFirestoreError(err, OperationType.CREATE, `homepageRevisions/${revId}`);
  }

  try {
    await logAudit(
      'restore_homepage_revision',
      'homepageConfigs',
      'draft',
      `Restored homepage revision v${revision.versionNumber} into draft (v${nextVersion})`,
    );
  } catch (auditErr) {
    console.warn('Homepage revision restored, but audit log entry could not be written:', auditErr);
  }

  return {
    versionNumber: nextVersion,
    revisionId: revId,
    restoredConfig: normalizeHomepageConfig(restoredPayload as Partial<HomepageConfigRecord>),
  };
}
