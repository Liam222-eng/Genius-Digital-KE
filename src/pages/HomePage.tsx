import React from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Share2,
} from 'lucide-react';
import type {
  BlogPostRecord,
  HomepageConfigRecord,
  HomepageSectionConfig,
  PageRoute,
  PortfolioItem,
  ServiceCategoryRecord,
  ServiceItem,
  SiteSettings,
  WebsiteInfoContentRecord,
} from '../types/models';
import {
  getOrderedServiceCategories,
  getServiceCategoryRank,
  getShortServiceCategoryLabel,
  resolveCanonicalServiceCategory,
} from '../lib/serviceCategoryOrder';
import {
  buildHomepageConfigFromSettings,
  CATEGORY_DESCRIPTIONS,
  getServiceImage,
  HERO_STUDIO_IMAGE,
} from '../data/defaults';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  isValidSafeUrl,
  resolvePublicContactEmails,
} from '../lib/format';
import { OFFICIAL_BUSINESS_DESCRIPTION } from '../lib/seo';
import { getProjectDisplayImage, isPortfolioPubliclyVisible } from '../lib/portfolioRepository';
import { BrandedMedia } from '../components/BrandedMedia';
import { CmsImage } from '../components/CmsImage';
import { NetworkBackground } from '../components/NetworkBackground';
import { TestimonialsCarouselSection } from '../components/TestimonialsCarouselSection';
import { ServiceShareModal } from '../components/ServiceShareModal';
import { buildRoutePath, isPlainLeftClick } from '../lib/routing';
import type { ShareableService } from '../lib/share';

interface HomePageProps {
  settings?: SiteSettings | null;
  services: ServiceItem[];
  serviceCategories?: ServiceCategoryRecord[];
  portfolio: PortfolioItem[];
  blogPosts?: BlogPostRecord[];
  homepageConfig?: HomepageConfigRecord | null;
  websiteInfo?: WebsiteInfoContentRecord | null;
  isDraftPreview?: boolean;
  isInitialLoading?: boolean;
  servicesLoading?: boolean;
  portfolioLoading?: boolean;
  catalogError?: boolean;
  retrying?: boolean;
  onRetry?: () => void;
  onNavigate: (route: PageRoute) => void;
  onStartQuoteWithService: (serviceId: string) => void;
  onOpenProject: (item: PortfolioItem) => void;
  onOpenServicesCategory: (category: string) => void;
  onOpenServiceDetail?: (slug: string) => void;
}

const VALID_NAV_ROUTES = new Set<string>([
  'home',
  'about',
  'services',
  'portfolio',
  'pricing',
  'blog',
  'quote',
  'contact',
  'privacy',
]);

function safeRoute(route: string | undefined, fallback: PageRoute): PageRoute {
  const cleaned = (route || '').trim().toLowerCase();
  return VALID_NAV_ROUTES.has(cleaned) ? (cleaned as PageRoute) : fallback;
}

const SHORT_CATEGORY_TITLES: Record<string, string> = {
  'Online, Cyber & Government Services': 'Cyber & Gov',
  'Software & Technology Services': 'Software & Tech',
  'Creative & Digital Design Services': 'Creative & Design',
  'Digital Marketing & Business Growth Services': 'Marketing & Growth',
  'IT Support & Data Services': 'IT & Data',
  // Legacy keys
  'Software Development and Technology': 'Software & Tech',
  'Creative and Brand Design': 'Creative & Design',
  'Data and Digital Solutions': 'IT & Data',
  'Online Cyber and Government Services': 'Cyber & Gov',
};

export function HomePage({
  settings,
  services,
  serviceCategories = [],
  portfolio,
  blogPosts = [],
  homepageConfig,
  websiteInfo,
  isDraftPreview = false,
  isInitialLoading = false,
  servicesLoading = false,
  portfolioLoading = false,
  catalogError = false,
  retrying = false,
  onRetry,
  onNavigate,
  onStartQuoteWithService,
  onOpenProject,
  onOpenServicesCategory,
  onOpenServiceDetail,
}: HomePageProps) {
  const [shareService, setShareService] = React.useState<ShareableService | null>(null);
  const hasPublishedShellData = Boolean(homepageConfig || settings);
  const businessName = settings?.businessName || 'Genius Digital';
  const showHeroSkeleton = !hasPublishedShellData && isInitialLoading;
  const showHeroUnavailable = !hasPublishedShellData && !isInitialLoading;

  // Immediate branded homepage shell for cold starts or unreachable database
  if (!hasPublishedShellData) {
    return (
      <div className="pb-10">
        <section className="relative overflow-hidden gd-ambient-hero border-b border-[#DCE5EE]">
          <div className="gd-liquid-sheen-layer" aria-hidden="true" />
          <NetworkBackground variant="hero" opacity={0.95} />

          <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-12 lg:pt-16 lg:pb-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-5 flex flex-col justify-center relative z-20 space-y-6">
                {showHeroSkeleton ? (
                  <div className="space-y-6" role="status" aria-live="polite" aria-label="Loading published homepage content">
                    <div className="flex items-center gap-3">
                      <span className="h-px w-8 bg-[#00BFA5] shrink-0" aria-hidden="true" />
                      <div className="h-3.5 w-48 rounded bg-[#091929]/10 animate-pulse" />
                    </div>
                    <div className="space-y-3">
                      <div className="h-10 sm:h-12 w-full rounded-lg bg-[#091929]/10 animate-pulse" />
                      <div className="h-10 sm:h-12 w-5/6 rounded-lg bg-[#00BFA5]/20 animate-pulse" />
                      <div className="h-10 sm:h-12 w-3/4 rounded-lg bg-[#091929]/10 animate-pulse" />
                    </div>
                    <div className="space-y-2.5 max-w-xl">
                      <div className="h-4 w-full rounded bg-[#091929]/8 animate-pulse" />
                      <div className="h-4 w-11/12 rounded bg-[#091929]/8 animate-pulse" />
                      <div className="h-4 w-2/3 rounded bg-[#091929]/8 animate-pulse" />
                    </div>
                    <div className="flex flex-wrap items-center gap-3.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onNavigate('portfolio')}
                        className="inline-flex items-center gap-2 px-6 py-3.5 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Explore Our Work
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('quote')}
                        className="inline-flex items-center gap-2 px-6 py-3.5 text-sm gd-btn-secondary whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Get a Quote
                      </button>
                    </div>
                    <p className="text-xs text-[#475569]">Nairobi, Kenya · Syncing latest published content…</p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex items-center gap-3">
                      <p className="gd-eyebrow">{businessName}</p>
                    </div>
                    <h1
                      className="font-display text-[#091929] font-bold tracking-[-0.032em] leading-[1.04]"
                      style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
                    >
                      {catalogError
                        ? 'Live content is temporarily unavailable'
                        : 'Published content is not ready yet'}
                    </h1>
                    <p className="text-base text-[#334155] leading-relaxed max-w-xl">
                      {catalogError
                        ? 'We could not reach the live database right now. Your connection may be slow or interrupted—please retry to load the latest published content.'
                        : 'Published homepage settings have not been saved yet. Publish your website settings in the Admin Portal to display them here.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-3.5 pt-1">
                      {onRetry && (
                        <button
                          type="button"
                          disabled={retrying}
                          onClick={onRetry}
                          className="inline-flex items-center gap-2 px-6 py-3.5 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                        >
                          {retrying ? 'Retrying…' : 'Retry'}
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('contact')}
                        className="inline-flex items-center gap-2 px-6 py-3.5 text-sm gd-btn-secondary whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Contact Us
                      </button>
                    </div>
                    {showHeroUnavailable && (
                      <p className="text-xs text-[#475569]">
                        <a
                          href={buildRoutePath('admin-login')}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              onNavigate('admin-login');
                            }
                          }}
                          className="underline underline-offset-4 hover:text-[#008975] cursor-pointer"
                        >
                          Admin Login
                        </a>
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 flex items-center justify-center relative z-10">
                <figure className="w-full overflow-hidden rounded-2xl border border-[#091929]/10 bg-[#091929] shadow-[0_24px_56px_-22px_rgba(9,25,41,0.28)] ring-1 ring-[#091929]/5 aspect-[1672/941]">
                  <CmsImage
                    src={HERO_STUDIO_IMAGE}
                    alt="Genius Digital — digital solutions, software development and creative design showcase"
                    priority
                    className="w-full h-full object-cover object-center select-none block"
                  />
                </figure>
              </div>
            </div>

            <div className="mt-10 lg:mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 relative z-20">
              {getOrderedServiceCategories([], serviceCategories, { includeEmptyDefaults: true }).map((cat, idx) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onOpenServicesCategory(cat)}
                  className="group gd-dark-surface text-left gd-glass-card gd-card-hover p-5 sm:p-6 flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00BFA5]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-medium tracking-[0.14em] text-[#00F6C5] tabular-nums">
                      0{idx + 1}
                    </span>
                    <ArrowUpRight
                      className="w-4 h-4 text-[#00F6C5]/75 group-hover:text-[#00F6C5] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <p className="font-display text-[15px] font-semibold text-white group-hover:text-[#00F6C5] transition-colors truncate">
                      {SHORT_CATEGORY_TITLES[cat] || cat}
                    </p>
                    <p className="text-xs text-[#AABBC7] leading-relaxed line-clamp-2">
                      {CATEGORY_DESCRIPTIONS[cat] || ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {showHeroSkeleton && (
          <section className="bg-[#F4F7FA]/75 py-20 border-y border-[#DCE5EE]" aria-label="Loading services">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="max-w-2xl mb-12 space-y-3">
                <div className="h-4 w-32 rounded bg-[#00BFA5]/20 animate-pulse" />
                <div className="h-9 w-80 max-w-full rounded-lg bg-[#091929]/10 animate-pulse" />
                <div className="h-4 w-full max-w-lg rounded bg-[#091929]/8 animate-pulse" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="gd-dark-surface gd-glass-card rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-[#0F2532]/70 animate-pulse border-b border-white/12" />
                    <div className="p-6 space-y-3">
                      <div className="h-3 w-28 rounded bg-[#00F6C5]/20 animate-pulse" />
                      <div className="h-6 w-3/4 rounded bg-white/15 animate-pulse" />
                      <div className="h-4 w-full rounded bg-white/10 animate-pulse" />
                      <div className="h-4 w-5/6 rounded bg-white/10 animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>
    );
  }

  const config = homepageConfig || buildHomepageConfigFromSettings(settings!);

  // Strictly enforce published-only visibility on the live public website.
  const orderedSections: HomepageSectionConfig[] = [...config.sections]
    .sort((a, b) => a.order - b.order)
    .filter((sec) => {
      if (!sec.enabled) return false;
      if (isDraftPreview) return sec.status !== 'archived';
      return sec.status === 'published';
    });

  // Published source collections only (zero drafts / archived / fake entries)
  const publishedServices = services.filter((s) => s.active && !s.archived);
  const publishedPortfolio = portfolio.filter((p) => isPortfolioPubliclyVisible(p));
  const publishedBlogs = blogPosts.filter((b) => b.published);

  // Ordered canonical service categories (respects existing Services CMS sortOrder)
  const orderedHomeCategories = getOrderedServiceCategories(publishedServices, serviceCategories, {
    includeEmptyDefaults: true,
  });

  // Hero division cards: respect explicit 4 pinned hero services if configured by admin,
  // otherwise display the 5 ordered service divisions (Online, Cyber & Government Services first).
  const heroExplicitServices = config.hero.featuredHeroServiceIds
    .map((id) => publishedServices.find((s) => s.id === id))
    .filter((s): s is ServiceItem => Boolean(s));

  const floatingCards =
    heroExplicitServices.length === 4
      ? [...heroExplicitServices]
          .sort(
            (a, b) =>
              getServiceCategoryRank(a.category, orderedHomeCategories) -
              getServiceCategoryRank(b.category, orderedHomeCategories),
          )
          .map((svc) => {
            const canonical = resolveCanonicalServiceCategory(svc);
            return {
              key: svc.id,
              title: SHORT_CATEGORY_TITLES[canonical] || getShortServiceCategoryLabel(canonical),
              subtitle: svc.title,
              description: svc.shortSummary,
              category: canonical,
            };
          })
      : orderedHomeCategories.map((cat) => ({
          key: cat,
          title: SHORT_CATEGORY_TITLES[cat] || getShortServiceCategoryLabel(cat),
          subtitle: cat,
          description: CATEGORY_DESCRIPTIONS[cat] || '',
          category: cat,
        }));

  // Ordered featured services preview (follows orderedHomeCategories order)
  const homeFeaturedServices = (() => {
    const maxCount = Math.max(3, Math.min(12, config.servicesPreview.maxCount || 6));
    const picked: ServiceItem[] = [];
    const usedIds = new Set<string>();

    for (const id of config.servicesPreview.featuredServiceIds || []) {
      if (picked.length >= maxCount) break;
      const match = publishedServices.find((s) => s.id === id);
      if (match && !usedIds.has(match.id)) {
        picked.push(match);
        usedIds.add(match.id);
      }
    }

    if (picked.length < maxCount) {
      for (const cat of orderedHomeCategories) {
        if (picked.length >= maxCount) break;
        const match =
          publishedServices.find(
            (s) =>
              resolveCanonicalServiceCategory(s) === cat &&
              s.featuredOnHome &&
              !usedIds.has(s.id),
          ) ||
          publishedServices.find(
            (s) => resolveCanonicalServiceCategory(s) === cat && !usedIds.has(s.id),
          );
        if (match) {
          picked.push(match);
          usedIds.add(match.id);
        }
      }
    }

    if (picked.length < maxCount) {
      const remaining = [...publishedServices]
        .filter((s) => !usedIds.has(s.id))
        .sort(
          (a, b) =>
            getServiceCategoryRank(resolveCanonicalServiceCategory(a), orderedHomeCategories) -
              getServiceCategoryRank(resolveCanonicalServiceCategory(b), orderedHomeCategories) ||
            (a.sortOrder || 0) - (b.sortOrder || 0),
        );
      for (const s of remaining) {
        if (picked.length >= maxCount) break;
        picked.push(s);
        usedIds.add(s.id);
      }
    }
    return picked;
  })();

  // Ordered featured portfolio preview (Homepage CMS pins → featured projects by featuredOrder → remaining published)
  const featuredPortfolio = (() => {
    const maxCount = Math.max(2, Math.min(8, config.portfolioPreview.maxCount || 4));
    const picked: PortfolioItem[] = [];
    const usedIds = new Set<string>();
    for (const id of config.portfolioPreview.featuredPortfolioIds || []) {
      if (picked.length >= maxCount) break;
      const match = publishedPortfolio.find((p) => p.id === id);
      if (match && !usedIds.has(match.id)) {
        picked.push(match);
        usedIds.add(match.id);
      }
    }
    const flaggedFeatured = [...publishedPortfolio]
      .filter((p) => p.featured && !usedIds.has(p.id))
      .sort((a, b) => (a.featuredOrder ?? 999) - (b.featuredOrder ?? 999) || a.sortOrder - b.sortOrder);
    for (const p of flaggedFeatured) {
      if (picked.length >= maxCount) break;
      picked.push(p);
      usedIds.add(p.id);
    }
    for (const p of publishedPortfolio) {
      if (picked.length >= maxCount) break;
      if (!usedIds.has(p.id)) {
        picked.push(p);
        usedIds.add(p.id);
      }
    }
    return picked;
  })();

  // Ordered featured blog preview (published articles only)
  const featuredBlogs = (() => {
    const maxCount = Math.max(2, Math.min(6, config.blogPreview.maxCount || 3));
    const picked: BlogPostRecord[] = [];
    const usedIds = new Set<string>();
    for (const id of config.blogPreview.featuredBlogIds || []) {
      if (picked.length >= maxCount) break;
      const match = publishedBlogs.find((b) => b.id === id);
      if (match && !usedIds.has(match.id)) {
        picked.push(match);
        usedIds.add(match.id);
      }
    }
    for (const b of publishedBlogs) {
      if (picked.length >= maxCount) break;
      if (!usedIds.has(b.id)) {
        picked.push(b);
        usedIds.add(b.id);
      }
    }
    return picked;
  })();

  const verifiedStats = (config.statistics.items || [])
    .filter((st) => st.verifiedByAdmin && st.value.trim() && st.label.trim())
    .sort((a, b) => a.order - b.order);

  const approvedTestimonials = (config.testimonials.items || [])
    .filter((t) => t.permissionVerified && t.published && t.quote.trim() && t.clientName.trim())
    .sort((a, b) => a.order - b.order);

  const whyItems = [...(config.whyChooseUs.items || [])]
    .filter((item) => item.title.trim() && item.description.trim())
    .sort((a, b) => a.order - b.order);

  const processSteps = [...(config.process.steps || [])]
    .filter((step) => step.title.trim() && step.description.trim())
    .sort((a, b) => a.order - b.order);

  const hero = config.hero;
  const heroAnim = hero.animation;
  const bgOpacity = Math.max(0, Math.min(0.9, heroAnim.bgOverlayOpacity ?? 0.2));

  const renderSection = (sec: HomepageSectionConfig) => {
    switch (sec.type) {
      case 'promo_banner': {
        if (!config.promoBanner.text.trim()) return null;
        return (
          <div
            key={sec.id}
            className="gd-dark-surface bg-[#091929] border-b border-[#16404A] px-5 py-2.5 text-center text-xs sm:text-sm text-white"
          >
            <span>{config.promoBanner.text}</span>
            {config.promoBanner.ctaLabel.trim() && (() => {
              const promoRoute = safeRoute(config.promoBanner.ctaRoute, 'quote');
              return (
                <a
                  href={buildRoutePath(promoRoute)}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onNavigate(promoRoute);
                    }
                  }}
                  className="ml-2.5 font-semibold text-[#00F6C5] underline underline-offset-4 hover:text-[#00BFA5] cursor-pointer"
                >
                  {config.promoBanner.ctaLabel}
                </a>
              );
            })()}
          </div>
        );
      }

      case 'hero': {
        return (
          <section
            key={sec.id}
            className="relative overflow-hidden gd-ambient-hero border-b border-[#DCE5EE]"
          >
            <div className="gd-liquid-sheen-layer" aria-hidden="true" />
            {hero.bgImageUrl && isValidSafeUrl(hero.bgImageUrl) && (
              <div
                className={`pointer-events-none absolute inset-0 ${hero.mobileBgImageUrl ? 'hidden md:block' : ''}`}
                style={{ opacity: Math.min(0.1, bgOpacity) }}
                aria-hidden="true"
              >
                <CmsImage src={hero.bgImageUrl} alt="" priority className="w-full h-full object-cover" />
              </div>
            )}
            {hero.mobileBgImageUrl && isValidSafeUrl(hero.mobileBgImageUrl) && (
              <div
                className="pointer-events-none absolute inset-0 md:hidden"
                style={{ opacity: Math.min(0.1, bgOpacity) }}
                aria-hidden="true"
              >
                <CmsImage src={hero.mobileBgImageUrl} alt="" priority className="w-full h-full object-cover" />
              </div>
            )}

            <NetworkBackground
              variant="hero"
              opacity={Math.max(0.75, Math.min(1, heroAnim.networkOpacity ?? 0.95))}
            />

            <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-12 lg:pt-16 lg:pb-14">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                {/* Left Copy Column */}
                <div className="lg:col-span-5 flex flex-col justify-center relative z-20 space-y-6 gd-hero-fade">
                  {hero.eyebrow && (
                    <p className="gd-eyebrow">{hero.eyebrow}</p>
                  )}

                  <h1
                    className="font-display text-[#091929] font-bold tracking-[-0.032em] leading-[1.06]"
                    style={{ fontSize: 'clamp(2.05rem, 3.6vw, 3.2rem)' }}
                  >
                    Genius Digital –{' '}
                    <span className="gd-mint-text-glow">Digital Solutions</span>, Software
                    Development, IT Support &amp; Creative Design
                  </h1>

                  <p className="text-base sm:text-[17.5px] text-[#334155] font-normal leading-[1.68] max-w-[34rem]">
                    {hero.description &&
                    !hero.description.includes('online business services that help individuals')
                      ? hero.description
                      : OFFICIAL_BUSINESS_DESCRIPTION}
                  </p>

                  <div className="flex flex-wrap items-center gap-3.5 pt-2">
                    {hero.primaryCtaText && (() => {
                      const primaryRoute = safeRoute(hero.primaryCtaRoute, 'portfolio');
                      return (
                        <a
                          href={buildRoutePath(primaryRoute)}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              onNavigate(primaryRoute);
                            }
                          }}
                          className="group inline-flex items-center gap-2 px-7 py-3.5 text-[15px] gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {hero.primaryCtaText}
                          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                        </a>
                      );
                    })()}
                    {hero.secondaryCtaText && (() => {
                      const secondaryRoute = safeRoute(hero.secondaryCtaRoute, 'quote');
                      return (
                        <a
                          href={buildRoutePath(secondaryRoute)}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              onNavigate(secondaryRoute);
                            }
                          }}
                          className="inline-flex items-center gap-2 px-7 py-3.5 text-[15px] gd-btn-secondary whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {hero.secondaryCtaText}
                        </a>
                      );
                    })()}
                  </div>

                  {hero.locationNote && (
                    <p className="text-[13px] text-[#475569] tracking-[-0.005em]">{hero.locationNote}</p>
                  )}
                </div>

                {/* Right Published Hero Visual (Single source of truth: Admin Portal) */}
                <div className="lg:col-span-7 flex items-center justify-center relative z-10 gd-hero-fade">
                  {(() => {
                    const desktopHeroImg =
                      (hero.laptopImageUrl && isValidSafeUrl(hero.laptopImageUrl) ? hero.laptopImageUrl : '') ||
                      (hero.bgImageUrl && isValidSafeUrl(hero.bgImageUrl) ? hero.bgImageUrl : '') ||
                      (hero.phoneImageUrl && isValidSafeUrl(hero.phoneImageUrl) ? hero.phoneImageUrl : '') ||
                      HERO_STUDIO_IMAGE;
                    const mobileHeroImg =
                      (hero.mobileBgImageUrl && isValidSafeUrl(hero.mobileBgImageUrl) ? hero.mobileBgImageUrl : '') ||
                      desktopHeroImg;
                    const hasHeroVisual = Boolean(desktopHeroImg || mobileHeroImg);
                    return (
                      <figure className="w-full overflow-hidden rounded-2xl border border-[#091929]/10 bg-[#091929] shadow-[0_24px_56px_-22px_rgba(9,25,41,0.28)] ring-1 ring-[#091929]/5 aspect-[1672/941]">
                        {hasHeroVisual ? (
                          <>
                            {desktopHeroImg && (
                              <CmsImage
                                src={desktopHeroImg}
                                alt="Genius Digital — digital solutions, software development and creative design showcase"
                                priority
                                className={`w-full h-full object-cover object-center select-none ${
                                  mobileHeroImg && mobileHeroImg !== desktopHeroImg ? 'hidden md:block' : 'block'
                                }`}
                              />
                            )}
                            {mobileHeroImg && mobileHeroImg !== desktopHeroImg && (
                              <CmsImage
                                src={mobileHeroImg}
                                alt="Genius Digital — digital solutions, software development and creative design showcase"
                                priority
                                className="w-full h-full object-cover object-center select-none md:hidden"
                              />
                            )}
                          </>
                        ) : (
                          <div
                            className="w-full h-full flex flex-col items-center justify-center gap-3 p-8 text-center bg-[#0F2532]"
                            role="img"
                            aria-label={`${businessName} visual placeholder`}
                          >
                            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#00F6C5]">
                              {businessName}
                            </span>
                            <p className="text-sm text-[#AABBC7] max-w-sm">
                              {settings?.tagline || 'Configure the hero visual in the Admin Portal to display it here.'}
                            </p>
                          </div>
                        )}
                      </figure>
                    );
                  })()}
                </div>
              </div>

              {/* Service Division Cards Near Bottom of Hero (ordered via Services CMS / official 5-category order) */}
              {hero.showHeroCards && (
                <div
                  className={`mt-10 lg:mt-10 grid grid-cols-1 sm:grid-cols-2 ${
                    floatingCards.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
                  } gap-4 relative z-20`}
                >
                  {floatingCards.map((card, idx) => (
                    <a
                      key={card.key}
                      href={buildRoutePath('services')}
                      onClick={(e) => {
                        if (isPlainLeftClick(e)) {
                          e.preventDefault();
                          onOpenServicesCategory(card.category);
                        }
                      }}
                      className="group gd-dark-surface text-left gd-glass-card gd-card-hover p-5 sm:p-6 flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00BFA5]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium tracking-[0.14em] text-[#00F6C5] tabular-nums">
                          0{idx + 1}
                        </span>
                        <ArrowUpRight
                          className="w-4 h-4 text-[#00F6C5]/75 group-hover:text-[#00F6C5] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <h3 className="font-display text-[15px] font-semibold text-white group-hover:text-[#00F6C5] transition-colors truncate">
                          {card.title}
                        </h3>
                        <p className="text-xs text-[#AABBC7] leading-relaxed line-clamp-2">
                          {card.description}
                        </p>
                      </div>
                    </a>
                  ))}
                </div>
              )}

              {/* Subtle Animated Scroll Indicator */}
              <div className="mt-10 flex items-center justify-center gap-4 text-xs font-medium tracking-wide text-[#475569]">
                <span className="h-px w-16 sm:w-28 bg-[#091929]/10" aria-hidden="true" />
                <div className="inline-flex items-center gap-2.5 whitespace-nowrap">
                  <span className="w-5 h-8 rounded-full border border-[#091929]/22 flex items-start justify-center pt-1.5 bg-white/85 backdrop-blur-sm shadow-sm">
                    <span className="w-1 h-1.5 rounded-full bg-[#00BFA5] gd-scroll-cue-dot" />
                  </span>
                  <span>Scroll to explore</span>
                </div>
                <span className="h-px w-16 sm:w-28 bg-[#091929]/10" aria-hidden="true" />
              </div>
            </div>
          </section>
        );
      }

      case 'about': {
        return (
          <section key={sec.id} className="py-16 sm:py-20">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center gd-glass-card rounded-2xl p-7 sm:p-10">
                <div className={config.about.imageUrl ? 'lg:col-span-7 space-y-4' : 'lg:col-span-12 space-y-4 max-w-3xl'}>
                  {config.about.eyebrow && (
                    <p className="gd-eyebrow">{config.about.eyebrow}</p>
                  )}
                  <h2 className="font-display text-3xl sm:text-[2.5rem] font-bold tracking-[-0.028em] leading-[1.1] text-white">
                    {config.about.heading}
                  </h2>
                  <p className="text-sm sm:text-base text-[#CBD5E1] leading-relaxed whitespace-pre-line">
                    {(() => {
                      const rawDesc =
                        config.about.description ||
                        (websiteInfo?.status === 'published' ? websiteInfo.companyProfile.shortIntro?.trim() : '') ||
                        (!homepageConfig ? settings?.aboutOverview : '') ||
                        '';
                      return rawDesc && !rawDesc.includes('creative and digital solutions studio')
                        ? rawDesc
                        : OFFICIAL_BUSINESS_DESCRIPTION;
                    })()}
                  </p>
                  {(config.about.supportingContent ||
                    (websiteInfo?.status === 'published' && websiteInfo.companyProfile.mission?.trim())) && (
                    <p className="text-sm text-[#AABBC7] leading-relaxed pl-4 border-l border-[#00F6C5]/40">
                      {config.about.supportingContent ||
                        (websiteInfo?.status === 'published' ? websiteInfo.companyProfile.mission : '')}
                    </p>
                  )}
                  {config.about.ctaText && (() => {
                    const aboutRoute = safeRoute(config.about.ctaRoute, 'about');
                    return (
                      <div className="pt-2">
                        <a
                          href={buildRoutePath(aboutRoute)}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              onNavigate(aboutRoute);
                            }
                          }}
                          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm gd-btn-secondary cursor-pointer"
                        >
                          {config.about.ctaText}
                          <ArrowRight className="w-4 h-4" />
                        </a>
                      </div>
                    );
                  })()}
                </div>
                {config.about.imageUrl && isValidSafeUrl(config.about.imageUrl) && (
                  <div className="lg:col-span-5">
                    <div className="rounded-xl overflow-hidden border border-[#00F6C5]/20 bg-[#091929]/60 aspect-[4/3] shadow-lg shadow-[#020810]/50">
                      <CmsImage
                        src={config.about.imageUrl}
                        alt={config.about.heading}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      }

      case 'services': {
        if (homeFeaturedServices.length === 0) {
          if (!servicesLoading) return null;
          return (
            <section key={sec.id} className="bg-[#F4F7FA]/75 py-20 border-y border-[#DCE5EE]" aria-label="Loading services">
              <div className="max-w-7xl mx-auto px-5 sm:px-8">
                <div className="max-w-2xl mb-12 space-y-3">
                  <p className="text-sm font-semibold text-[#008975]">
                    {config.servicesPreview.eyebrow || 'Service Divisions'}
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#091929]">
                    {config.servicesPreview.heading || 'Five core divisions built for real progress'}
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="gd-dark-surface gd-glass-card rounded-2xl overflow-hidden flex flex-col"
                    >
                      <div className="aspect-[4/3] bg-[#0F2532]/70 animate-pulse border-b border-white/12" />
                      <div className="p-6 space-y-3">
                        <div className="h-3 w-28 rounded bg-[#00F6C5]/20 animate-pulse" />
                        <div className="h-6 w-3/4 rounded bg-white/15 animate-pulse" />
                        <div className="h-4 w-full rounded bg-white/10 animate-pulse" />
                        <div className="h-4 w-5/6 rounded bg-white/10 animate-pulse" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          );
        }
        return (
          <section key={sec.id} className="bg-[#F4F7FA]/75 py-20 border-y border-[#DCE5EE]">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
                <div className="max-w-2xl">
                  <p className="gd-eyebrow mb-2.5">
                    {config.servicesPreview.eyebrow || 'Service Divisions'}
                  </p>
                  <h2 className="font-display text-3xl sm:text-[2.5rem] font-bold tracking-[-0.028em] leading-[1.1] text-[#091929]">
                    {config.servicesPreview.heading || 'Five core divisions built for real progress'}
                  </h2>
                  <p className="text-[15px] text-[#475569] mt-3 leading-relaxed">
                    {config.servicesPreview.description &&
                    !config.servicesPreview.description.includes('Four focused divisions')
                      ? config.servicesPreview.description
                      : `Explore ${publishedServices.length} structured services across online and government assistance, software engineering, creative design, digital marketing, IT support, and data analysis.`}
                  </p>
                </div>
                <a
                  href={buildRoutePath('services')}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onNavigate('services');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#008975] hover:text-[#091929] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
                >
                  View all {publishedServices.length} services
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {homeFeaturedServices.map((service, idx) => {
                  const serviceSlug = service.slug || service.id;
                  const serviceHref = buildRoutePath('services', { serviceSlug });
                  const openShare = (e: React.MouseEvent) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setShareService({
                      id: service.id,
                      slug: serviceSlug,
                      title: service.title,
                      category: service.category,
                      shortSummary: service.shortSummary,
                      description: service.description,
                      imageUrl: service.imageUrl,
                      ogImageUrl: service.ogImageUrl,
                      seoTitle: service.seoTitle,
                      metaDescription: service.metaDescription,
                      kind: 'service',
                    });
                  };
                  return (
                    <article
                      key={service.id}
                      onClick={() => {
                        if (onOpenServiceDetail) onOpenServiceDetail(serviceSlug);
                        else onStartQuoteWithService(service.id);
                      }}
                      className="group gd-dark-surface gd-glass-card rounded-2xl overflow-hidden flex flex-col h-full gd-card-hover cursor-pointer"
                    >
                      <BrandedMedia
                        key={getServiceImage(service)}
                        src={getServiceImage(service)}
                        alt={`${service.title} — Genius Digital service preview`}
                        fallbackLabel={service.title}
                        className="aspect-[4/3] border-b border-white/12"
                      />

                      <div className="p-6 flex flex-col flex-1 justify-between gap-6">
                        <div>
                          <p className="text-xs font-mono tabular-nums text-[#00F6C5] mb-2">
                            {String(idx + 1).padStart(2, '0')} · {SHORT_CATEGORY_TITLES[service.category] || service.category}
                          </p>
                          <h3 className="text-xl font-semibold text-white group-hover:text-[#00F6C5] transition-colors mb-2.5">
                            <a
                              href={serviceHref}
                              onClick={(e) => {
                                if (onOpenServiceDetail && isPlainLeftClick(e)) {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onOpenServiceDetail(serviceSlug);
                                }
                              }}
                            >
                              {service.title}
                            </a>
                          </h3>
                          <p className="text-sm text-[#AABBC7] leading-relaxed">
                            {service.shortSummary}
                          </p>
                        </div>

                        <div className="pt-4 border-t border-white/12 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={openShare}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#AABBC7] hover:text-[#00F6C5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Share
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onStartQuoteWithService(service.id);
                            }}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-[#00F6C5] group-hover:text-[#00BFA5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>Request a Quote</span>
                            <ArrowRight
                              className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              <ServiceShareModal service={shareService} onClose={() => setShareService(null)} />
            </div>
          </section>
        );
      }

      case 'portfolio': {
        if (featuredPortfolio.length === 0) {
          if (!portfolioLoading) return null;
          return (
            <section key={sec.id} className="py-20" aria-label="Loading portfolio">
              <div className="max-w-7xl mx-auto px-5 sm:px-8">
                <div className="max-w-2xl mb-12 space-y-3">
                  <p className="text-sm font-semibold text-[#008975]">
                    {config.portfolioPreview.eyebrow || 'Portfolio Showcase'}
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#091929]">
                    {config.portfolioPreview.heading || 'Selected design direction and system previews'}
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {[0, 1].map((i) => (
                    <div
                      key={i}
                      className="gd-dark-surface gd-glass-card rounded-2xl overflow-hidden"
                    >
                      <div className="aspect-[4/3] bg-[#0F2532]/70 animate-pulse border-b border-white/12" />
                      <div className="p-6 space-y-2.5">
                        <div className="h-3 w-24 rounded bg-[#00F6C5]/20 animate-pulse" />
                        <div className="h-6 w-2/3 rounded bg-white/15 animate-pulse" />
                        <div className="h-4 w-full rounded bg-white/10 animate-pulse" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          );
        }
        return (
          <section key={sec.id} className="py-20">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
                <div className="max-w-2xl">
                  <p className="gd-eyebrow mb-2.5">
                    {config.portfolioPreview.eyebrow || 'Portfolio Showcase'}
                  </p>
                  <h2 className="font-display text-3xl sm:text-[2.5rem] font-bold tracking-[-0.028em] leading-[1.1] text-[#091929]">
                    {config.portfolioPreview.heading || 'Selected design direction and system previews'}
                  </h2>
                  <p className="text-[15px] text-[#475569] mt-3 leading-relaxed">
                    {config.portfolioPreview.description ||
                      'Concept showcases preview layout direction, design craft, and real deliverables across web, brand, and digital systems.'}
                  </p>
                </div>
                <a
                  href={buildRoutePath('portfolio')}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onNavigate('portfolio');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#008975] hover:text-[#091929] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
                >
                  Browse portfolio
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {featuredPortfolio.map((item) => (
                  <article key={item.id} className="group">
                    <button
                      type="button"
                      onClick={() => onOpenProject(item)}
                      className="gd-dark-surface gd-glass-card block w-full text-left cursor-pointer rounded-2xl overflow-hidden gd-card-hover focus-visible:outline-2 focus-visible:outline-[#00F6C5]"
                    >
                      <BrandedMedia
                        src={getProjectDisplayImage(item)}
                        alt={item.title}
                        fallbackLabel={item.title}
                        className="aspect-[4/3] border-b border-white/12"
                      />
                      <div className="p-6">
                        <p className="text-xs text-[#AABBC7] mb-1.5">
                          <span className="text-[#00F6C5]">{item.category}</span>
                          {item.isSample && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>Sample showcase</span>
                            </>
                          )}
                        </p>
                        <h3 className="text-xl font-semibold text-white group-hover:text-[#00F6C5] transition-colors mb-1.5 flex items-center justify-between gap-2">
                          <span>{item.title}</span>
                          <ArrowUpRight
                            className="w-4 h-4 shrink-0 text-[#00F6C5] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                            aria-hidden="true"
                          />
                        </h3>
                        <p className="text-sm text-[#AABBC7] leading-relaxed">{item.summary}</p>
                      </div>
                    </button>
                  </article>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'why_choose_us': {
        if (whyItems.length === 0) return null;
        return (
          <section key={sec.id} className="bg-[#F4F7FA]/75 border-t border-[#DCE5EE] py-20">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="max-w-2xl mb-12">
                <p className="gd-eyebrow mb-2.5">
                  {config.whyChooseUs.eyebrow || 'Why Work With Us'}
                </p>
                <h2 className="font-display text-3xl sm:text-[2.5rem] font-bold tracking-[-0.028em] leading-[1.1] text-[#091929]">
                  {config.whyChooseUs.heading}
                </h2>
                {config.whyChooseUs.description && (
                  <p className="text-[15px] text-[#475569] mt-3 leading-relaxed">
                    {config.whyChooseUs.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {whyItems.map((item) => (
                  <div
                    key={item.id}
                    className="gd-dark-surface gd-glass-card rounded-2xl overflow-hidden flex flex-col gd-card-hover"
                  >
                    {item.imageUrl && isValidSafeUrl(item.imageUrl) && (
                      <div className="aspect-[16/9] border-b border-white/12 bg-[#0F2532]/50">
                        <CmsImage src={item.imageUrl} alt={item.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="p-6 space-y-2">
                      <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                      <p className="text-sm text-[#AABBC7] leading-relaxed">{item.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'process': {
        if (processSteps.length === 0) return null;
        return (
          <section key={sec.id} className="border-t border-[#DCE5EE] py-20">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="max-w-2xl mb-12">
                <p className="gd-eyebrow mb-2.5">
                  {config.process.eyebrow || 'How We Work'}
                </p>
                <h2 className="font-display text-3xl sm:text-[2.5rem] font-bold tracking-[-0.028em] leading-[1.1] text-[#091929]">
                  {config.process.heading || 'From brief to handover without guesswork'}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {processSteps.map((step, idx) => (
                  <div
                    key={step.id}
                    className="gd-dark-surface gd-glass-card rounded-2xl overflow-hidden flex flex-col gd-card-hover"
                  >
                    {step.imageUrl && isValidSafeUrl(step.imageUrl) && (
                      <div className="aspect-[16/9] border-b border-white/12 bg-[#0F2532]/50">
                        <CmsImage src={step.imageUrl} alt={step.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="p-6 space-y-2.5">
                      <p className="text-sm font-mono tabular-nums text-[#00F6C5]">
                        {step.numberLabel || `${String(idx + 1).padStart(2, '0')}.`}
                      </p>
                      <h3 className="text-lg font-semibold text-white">{step.title}</h3>
                      <p className="text-sm text-[#AABBC7] leading-relaxed">{step.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'statistics': {
        // Strictly hide if no administrator-verified statistics exist
        if (verifiedStats.length === 0) return null;
        return (
          <section key={sec.id} className="bg-[#F4F7FA]/75 border-t border-[#DCE5EE] py-20">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="max-w-2xl mb-10">
                <p className="gd-eyebrow mb-2">
                  {config.statistics.eyebrow || 'Verified Highlights'}
                </p>
                <h2 className="font-display text-3xl sm:text-[2.25rem] font-bold tracking-[-0.025em] leading-[1.12] text-[#091929]">
                  {config.statistics.heading}
                </h2>
                {config.statistics.description && (
                  <p className="text-[15px] text-[#475569] mt-2.5">{config.statistics.description}</p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {verifiedStats.map((st) => (
                  <div
                    key={st.id}
                    className="gd-dark-surface gd-glass-card rounded-2xl p-6 space-y-1.5 gd-card-hover"
                  >
                    <p className="font-display text-4xl font-bold tracking-tight text-[#00F6C5] tabular-nums">{st.value}</p>
                    <p className="text-sm font-semibold text-white">{st.label}</p>
                    {st.note && <p className="text-xs text-[#AABBC7] leading-relaxed">{st.note}</p>}
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'testimonials': {
        return (
          <TestimonialsCarouselSection
            key={sec.id}
            config={config.testimonials}
            testimonials={approvedTestimonials}
            publishedPortfolio={publishedPortfolio}
            onOpenProject={onOpenProject}
            onNavigate={onNavigate}
          />
        );
      }

      case 'blog': {
        if (featuredBlogs.length === 0) return null;
        return (
          <section key={sec.id} className="bg-[#F4F7FA]/75 border-t border-[#DCE5EE] py-20">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
                <div className="max-w-2xl">
                  <p className="gd-eyebrow mb-2.5">
                    {config.blogPreview.eyebrow || 'Insights & Guides'}
                  </p>
                  <h2 className="font-display text-3xl sm:text-[2.5rem] font-bold tracking-[-0.028em] leading-[1.1] text-[#091929]">
                    {config.blogPreview.heading}
                  </h2>
                  {config.blogPreview.description && (
                    <p className="text-[15px] text-[#475569] mt-2.5 leading-relaxed">
                      {config.blogPreview.description}
                    </p>
                  )}
                </div>
                <a
                  href={buildRoutePath('blog')}
                  onClick={(e) => {
                    if (isPlainLeftClick(e)) {
                      e.preventDefault();
                      onNavigate('blog');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#008975] hover:text-[#091929] cursor-pointer underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors"
                >
                  Read all articles
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {featuredBlogs.map((post) => {
                  const postHref = buildRoutePath('blog', { blogSlug: post.slug || post.id });
                  return (
                  <article
                    key={post.id}
                    onClick={() => onNavigate('blog')}
                    className="group gd-dark-surface gd-glass-card rounded-2xl overflow-hidden flex flex-col gd-card-hover cursor-pointer"
                  >
                    {post.featuredImageUrl && isValidSafeUrl(post.featuredImageUrl) && (
                      <div className="aspect-[16/9] border-b border-white/12 bg-[#0F2532]/50">
                        <CmsImage src={post.featuredImageUrl} alt={post.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="p-6 flex flex-col flex-1 justify-between gap-4">
                      <div className="space-y-2">
                        <p className="text-xs text-[#00F6C5]">{post.category}</p>
                        <h3 className="text-lg font-semibold text-white group-hover:text-[#00F6C5] transition-colors">
                          <a href={postHref}>{post.title}</a>
                        </h3>
                        <p className="text-sm text-[#AABBC7] leading-relaxed line-clamp-3">
                          {post.excerpt}
                        </p>
                      </div>
                      <p className="text-xs text-[#AABBC7] pt-3 border-t border-white/12">
                        {post.authorName} {post.publishedAt ? `· ${post.publishedAt}` : ''}
                      </p>
                    </div>
                  </article>
                  );
                })}
              </div>
            </div>
          </section>
        );
      }

      case 'cta': {
        return (
          <section key={sec.id} className="py-20">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="gd-dark-surface relative overflow-hidden gd-ambient-cta rounded-2xl px-7 py-12 sm:px-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                {config.cta.bgImageUrl && isValidSafeUrl(config.cta.bgImageUrl) && (
                  <div className="pointer-events-none absolute inset-0 opacity-20" aria-hidden="true">
                    <CmsImage src={config.cta.bgImageUrl} alt="" className="w-full h-full object-cover" />
                  </div>
                )}
                <div className="relative z-10 lg:col-span-7 space-y-4">
                  <h2 className="font-display text-3xl sm:text-[2.65rem] font-bold tracking-[-0.028em] leading-[1.08] text-white">
                    {config.cta.heading}
                  </h2>
                  <p className="text-[15px] sm:text-base text-[#CBD5E1] leading-relaxed max-w-2xl">
                    {config.cta.description}
                  </p>
                </div>
                <div className="relative z-10 lg:col-span-5 flex flex-wrap lg:justify-end gap-3">
                  {config.cta.primaryButtonText && (() => {
                    const ctaRoute = safeRoute(config.cta.primaryButtonRoute, 'quote');
                    return (
                      <a
                        href={buildRoutePath(ctaRoute)}
                        onClick={(e) => {
                          if (isPlainLeftClick(e)) {
                            e.preventDefault();
                            onNavigate(ctaRoute);
                          }
                        }}
                        className="px-6 py-3 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {config.cta.primaryButtonText}
                      </a>
                    );
                  })()}
                  {config.cta.showWhatsAppButton && settings?.whatsappDigits && (
                    <a
                      href={buildWhatsAppUrl(
                        settings.whatsappDigits,
                        'Hello Genius Digital, I would like to ask about your services.',
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-6 py-3 text-sm gd-btn-secondary-dark whitespace-nowrap shrink-0"
                    >
                      {config.cta.whatsAppLabel || `WhatsApp ${settings.whatsappDisplay}`}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </section>
        );
      }

      default:
        return null;
    }
  };

  const hasRenderedTestimonials = orderedSections.some((sec) => sec.type === 'testimonials');
  const rawTestimonialsSec = config.sections.find((sec) => sec.type === 'testimonials');
  // Respect explicit admin 'unpublished' or 'archived' overrides (and draft preview toggles)
  const shouldInjectDefaultCarousel =
    !isDraftPreview &&
    !hasRenderedTestimonials &&
    (!rawTestimonialsSec || (rawTestimonialsSec.status === 'draft' && !rawTestimonialsSec.enabled));

  const { primary: primaryEmail, additional: additionalEmail } = resolvePublicContactEmails(
    settings?.email,
  );

  const capabilitiesSection = (
    <section
      key="gd-core-capabilities"
      aria-labelledby="gd-capabilities-heading"
      className="py-16 sm:py-20 bg-white border-b border-[#DCE5EE]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="max-w-3xl space-y-3">
          <p className="gd-eyebrow">What Genius Digital Does</p>
          <h2
            id="gd-capabilities-heading"
            className="font-display text-3xl sm:text-[2.35rem] font-bold tracking-[-0.028em] leading-[1.1] text-[#091929]"
          >
            Digital Solutions, Software Development, IT Support &amp; Creative Design
          </h2>
          <p className="text-[15.5px] text-[#334155] leading-relaxed">
            {OFFICIAL_BUSINESS_DESCRIPTION}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <div className="gd-dark-surface gd-glass-card gd-card-hover p-6 space-y-2.5 flex flex-col">
            <h3 className="font-display text-lg font-semibold text-white">
              Website Design &amp; Development
            </h3>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              Website Design and Development, Front-end Development, Back-end Development, and
              Website Maintenance and Support for businesses, startups, churches, and organizations.
            </p>
          </div>
          <div className="gd-dark-surface gd-glass-card gd-card-hover p-6 space-y-2.5 flex flex-col">
            <h3 className="font-display text-lg font-semibold text-white">
              Software &amp; Business Systems
            </h3>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              Full-stack Software Development, Business Systems and Digital Solutions, API
              Integration, and Database Design built for reliable everyday operations.
            </p>
          </div>
          <div className="gd-dark-surface gd-glass-card gd-card-hover p-6 space-y-2.5 flex flex-col">
            <h3 className="font-display text-lg font-semibold text-white">
              IT Support &amp; Cybersecurity Services
            </h3>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              IT Support and Technical Assistance, Website Maintenance and Support, and
              Cybersecurity Services to help safeguard websites, accounts, and digital operations.
            </p>
          </div>
          <div className="gd-dark-surface gd-glass-card gd-card-hover p-6 space-y-2.5 flex flex-col">
            <h3 className="font-display text-lg font-semibold text-white">
              UI/UX, Graphic Design &amp; Branding
            </h3>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              UI/UX Design, Graphic Design, and Logo Design and Brand Identity systems that present
              your organization clearly across web, mobile, and print.
            </p>
          </div>
          <div className="gd-dark-surface gd-glass-card gd-card-hover p-6 space-y-2.5 flex flex-col">
            <h3 className="font-display text-lg font-semibold text-white">
              Digital Marketing &amp; Data Analysis
            </h3>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              Digital Marketing and Data Analysis services including reporting dashboards,
              performance insights, and workflow digitization to support informed decisions.
            </p>
          </div>
          <div className="gd-dark-surface gd-glass-card gd-card-hover p-6 space-y-2.5 flex flex-col">
            <h3 className="font-display text-lg font-semibold text-white">
              Online Assistance &amp; Direct Contact
            </h3>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              Independent assistance with online government applications and administrative
              processes (not a government agency and no guaranteed approvals).{' '}
              <a
                href={buildRoutePath('cyber-services')}
                onClick={(e) => {
                  if (isPlainLeftClick(e)) {
                    e.preventDefault();
                    onNavigate('cyber-services');
                  }
                }}
                className="font-semibold text-[#00F6C5] underline underline-offset-4 hover:text-white transition-colors"
              >
                Explore cyber services
              </a>
              .
            </p>
            <p className="text-xs text-[#AABBC7] leading-relaxed pt-1 mt-auto">
              Email:{' '}
              <a
                href={buildMailtoUrl(primaryEmail, 'Enquiry — Genius Digital', '')}
                className="font-semibold text-white underline underline-offset-2 hover:text-[#00F6C5] transition-colors break-all"
              >
                {primaryEmail}
              </a>
              {additionalEmail && additionalEmail.toLowerCase() !== primaryEmail.toLowerCase() && (
                <>
                  {' '}
                  ·{' '}
                  <a
                    href={buildMailtoUrl(additionalEmail, 'Business Enquiry — Genius Digital', '')}
                    className="text-[#AABBC7] underline underline-offset-2 hover:text-[#00F6C5] transition-colors break-all"
                  >
                    {additionalEmail}
                  </a>
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    </section>
  );

  const rendered: React.ReactNode[] = [];
  let injected = false;
  let injectedCapabilities = false;
  for (const sec of orderedSections) {
    if (shouldInjectDefaultCarousel && !injected && sec.type === 'cta') {
      rendered.push(
        <TestimonialsCarouselSection
          key="testimonials-carousel-default"
          config={config.testimonials}
          testimonials={approvedTestimonials}
          publishedPortfolio={publishedPortfolio}
          onOpenProject={onOpenProject}
          onNavigate={onNavigate}
        />,
      );
      injected = true;
    }
    rendered.push(renderSection(sec));
    if (!injectedCapabilities && sec.type === 'hero') {
      rendered.push(capabilitiesSection);
      injectedCapabilities = true;
    }
  }
  if (!injectedCapabilities) {
    rendered.unshift(capabilitiesSection);
  }
  if (shouldInjectDefaultCarousel && !injected) {
    rendered.push(
      <TestimonialsCarouselSection
        key="testimonials-carousel-default"
        config={config.testimonials}
        testimonials={approvedTestimonials}
        publishedPortfolio={publishedPortfolio}
        onOpenProject={onOpenProject}
        onNavigate={onNavigate}
      />,
    );
  }

  return <div className="pb-10">{rendered}</div>;
}
