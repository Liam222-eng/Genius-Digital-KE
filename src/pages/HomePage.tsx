import React from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Code2,
  LineChart,
  Palette,
  Quote,
  ShieldCheck,
} from 'lucide-react';
import type {
  BlogPostRecord,
  HomepageConfigRecord,
  HomepageSectionConfig,
  PageRoute,
  PortfolioItem,
  ServiceItem,
  SiteSettings,
} from '../types/models';
import { SERVICE_CATEGORIES } from '../types/models';
import {
  buildHomepageConfigFromSettings,
  CATEGORY_DESCRIPTIONS,
  getServiceImage,
} from '../data/defaults';
import { buildWhatsAppUrl, formatKes, isValidSafeUrl } from '../lib/format';
import { BrandedMedia } from '../components/BrandedMedia';
import { CmsImage } from '../components/CmsImage';
import { NetworkBackground } from '../components/NetworkBackground';
import { HeroDeviceStage } from '../components/HeroDeviceStage';

interface HomePageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  blogPosts?: BlogPostRecord[];
  homepageConfig?: HomepageConfigRecord | null;
  isDraftPreview?: boolean;
  onNavigate: (route: PageRoute) => void;
  onStartQuoteWithService: (serviceId: string) => void;
  onOpenProject: (item: PortfolioItem) => void;
  onOpenServicesCategory: (category: string) => void;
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

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'Software Development and Technology': Code2,
  'Creative and Brand Design': Palette,
  'Data and Digital Solutions': LineChart,
  'Online Cyber and Government Services': ShieldCheck,
};

const SHORT_CATEGORY_TITLES: Record<string, string> = {
  'Software Development and Technology': 'Software & Tech',
  'Creative and Brand Design': 'Creative & Brand',
  'Data and Digital Solutions': 'Data & Digital',
  'Online Cyber and Government Services': 'Cyber Services',
};

export function HomePage({
  settings,
  services,
  portfolio,
  blogPosts = [],
  homepageConfig,
  isDraftPreview = false,
  onNavigate,
  onStartQuoteWithService,
  onOpenProject,
  onOpenServicesCategory,
}: HomePageProps) {
  const config = homepageConfig || buildHomepageConfigFromSettings(settings);
  const showPricingPublic = settings.showPricingPublic !== false;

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
  const publishedPortfolio = portfolio.filter((p) => p.active);
  const publishedBlogs = blogPosts.filter((b) => b.published);

  // Hero floating cards
  const heroExplicitServices = config.hero.featuredHeroServiceIds
    .map((id) => publishedServices.find((s) => s.id === id))
    .filter((s): s is ServiceItem => Boolean(s));
  const featuredFromAdmin =
    heroExplicitServices.length === 4
      ? heroExplicitServices
      : publishedServices.filter((s) => s.featuredOnHome).slice(0, 4);

  const floatingCards =
    featuredFromAdmin.length === 4
      ? featuredFromAdmin.map((svc) => ({
          key: svc.id,
          title: SHORT_CATEGORY_TITLES[svc.category] || svc.title,
          subtitle: svc.title,
          description: svc.shortSummary,
          category: svc.category,
          icon: CATEGORY_ICONS[svc.category] || Code2,
        }))
      : SERVICE_CATEGORIES.map((cat) => ({
          key: cat,
          title: SHORT_CATEGORY_TITLES[cat] || cat,
          subtitle: cat,
          description: CATEGORY_DESCRIPTIONS[cat] || '',
          category: cat,
          icon: CATEGORY_ICONS[cat] || Code2,
        }));

  // Ordered featured services preview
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
      for (const cat of SERVICE_CATEGORIES) {
        if (picked.length >= maxCount) break;
        const match =
          publishedServices.find((s) => s.category === cat && s.featuredOnHome && !usedIds.has(s.id)) ||
          publishedServices.find((s) => s.category === cat && !usedIds.has(s.id));
        if (match) {
          picked.push(match);
          usedIds.add(match.id);
        }
      }
    }

    for (const s of publishedServices) {
      if (picked.length >= maxCount) break;
      if (!usedIds.has(s.id)) {
        picked.push(s);
        usedIds.add(s.id);
      }
    }
    return picked;
  })();

  // Ordered featured portfolio preview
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
  const headlineParts = (hero.headline || '').split('.').map((p) => p.trim()).filter(Boolean);
  const bgOpacity = Math.max(0, Math.min(0.9, heroAnim.bgOverlayOpacity ?? 0.2));

  const renderSection = (sec: HomepageSectionConfig) => {
    switch (sec.type) {
      case 'promo_banner': {
        if (!config.promoBanner.text.trim()) return null;
        return (
          <div
            key={sec.id}
            className="bg-[#0F2532] border-b border-[#16404A] px-5 py-2.5 text-center text-xs sm:text-sm text-[#F4F7FA]"
          >
            <span>{config.promoBanner.text}</span>
            {config.promoBanner.ctaLabel.trim() && (
              <button
                type="button"
                onClick={() => onNavigate(safeRoute(config.promoBanner.ctaRoute, 'quote'))}
                className="ml-2.5 font-semibold text-[#00F6C5] underline underline-offset-4 hover:text-[#00BFA5] cursor-pointer"
              >
                {config.promoBanner.ctaLabel}
              </button>
            )}
          </div>
        );
      }

      case 'hero': {
        return (
          <section
            key={sec.id}
            className="relative overflow-hidden gd-ambient-hero border-b border-[#16404A]/70"
          >
            {hero.bgImageUrl && isValidSafeUrl(hero.bgImageUrl) && (
              <div
                className={`pointer-events-none absolute inset-0 ${hero.mobileBgImageUrl ? 'hidden md:block' : ''}`}
                style={{ opacity: bgOpacity }}
                aria-hidden="true"
              >
                <CmsImage src={hero.bgImageUrl} alt="" className="w-full h-full object-cover" />
              </div>
            )}
            {hero.mobileBgImageUrl && isValidSafeUrl(hero.mobileBgImageUrl) && (
              <div
                className="pointer-events-none absolute inset-0 md:hidden"
                style={{ opacity: bgOpacity }}
                aria-hidden="true"
              >
                <CmsImage src={hero.mobileBgImageUrl} alt="" className="w-full h-full object-cover" />
              </div>
            )}

            <NetworkBackground
              variant="hero"
              opacity={heroAnim.networkOpacity}
              enableMovement={heroAnim.enableMovement}
              animationSpeed={heroAnim.speed}
            />

            {/* Decorative blurred depth layers strictly in brand palette */}
            {heroAnim.enableGlows && (
              <>
                <div
                  className="pointer-events-none absolute -top-24 -right-24 w-[480px] h-[480px] rounded-full blur-3xl opacity-35"
                  style={{ background: 'radial-gradient(circle, #00F6C5 0%, #00BFA5 35%, transparent 70%)' }}
                  aria-hidden="true"
                />
                <div
                  className="pointer-events-none absolute bottom-12 -left-24 w-[380px] h-[380px] rounded-full blur-3xl opacity-25"
                  style={{ background: 'radial-gradient(circle, #00BFA5 0%, #0F2532 50%, transparent 75%)' }}
                  aria-hidden="true"
                />
              </>
            )}

            <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-10 lg:pt-14 lg:pb-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
                {/* Left Copy Column */}
                <div className="lg:col-span-5 flex flex-col justify-center relative z-20 space-y-6">
                  {hero.eyebrow && (
                    <div className="flex items-center gap-3">
                      <span className="h-px w-8 bg-[#00F6C5]/75 shrink-0" aria-hidden="true" />
                      <p className="text-[11px] sm:text-xs font-semibold tracking-[0.2em] text-[#00F6C5] uppercase">
                        {hero.eyebrow}
                      </p>
                    </div>
                  )}

                  <h1
                    className="text-[#F4F7FA] font-bold tracking-tight leading-[1.06]"
                    style={{ fontSize: 'clamp(2.35rem, 4.1vw, 3.65rem)' }}
                  >
                    {headlineParts.length >= 3 ? (
                      <>
                        {headlineParts[0]}.{' '}
                        <span className="gd-mint-text-glow">{headlineParts[1]}.</span>{' '}
                        {headlineParts.slice(2).join('. ')}.
                      </>
                    ) : (
                      hero.headline
                    )}
                  </h1>

                  <p className="text-base sm:text-[17px] text-[#AABBC7] font-normal leading-relaxed max-w-xl">
                    {hero.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-3.5 pt-1">
                    {hero.primaryCtaText && (
                      <button
                        type="button"
                        onClick={() => onNavigate(safeRoute(hero.primaryCtaRoute, 'portfolio'))}
                        className="inline-flex items-center gap-2 px-6 py-3.5 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {hero.primaryCtaText}
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                    {hero.secondaryCtaText && (
                      <button
                        type="button"
                        onClick={() => onNavigate(safeRoute(hero.secondaryCtaRoute, 'quote'))}
                        className="inline-flex items-center gap-2 px-6 py-3.5 text-sm gd-btn-secondary whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {hero.secondaryCtaText}
                      </button>
                    )}
                  </div>

                  {hero.locationNote && (
                    <p className="text-xs text-[#AABBC7]/85">{hero.locationNote}</p>
                  )}
                </div>

                {/* Right Dual 3D Frosted Glass Gadget Showcase */}
                <div className="lg:col-span-7 flex items-center justify-center relative z-10">
                  <HeroDeviceStage
                    laptopImageUrl={hero.laptopImageUrl || undefined}
                    phoneImageUrl={hero.phoneImageUrl || undefined}
                    businessName={settings.businessName}
                    email={settings.email}
                    whatsappDisplay={settings.whatsappDisplay}
                    location={settings.location}
                    enableFloating={heroAnim.enableFloating}
                    animationSpeed={heroAnim.speed}
                    enableMovement={heroAnim.enableMovement}
                    enableGlows={heroAnim.enableGlows}
                  />
                </div>
              </div>

              {/* Four Floating Glass Service Cards Near Bottom of Hero */}
              {hero.showHeroCards && (
                <div className="mt-8 lg:mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 relative z-20">
                  {floatingCards.map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.key}
                        type="button"
                        onClick={() => onOpenServicesCategory(card.category)}
                        className="group text-left gd-glass-card rounded-2xl p-5 flex items-start gap-4 cursor-pointer gd-card-hover focus-visible:outline-2 focus-visible:outline-[#00F6C5]"
                      >
                        <div className="w-11 h-11 rounded-xl bg-[#00F6C5]/14 border border-[#00F6C5]/30 flex items-center justify-center shrink-0 group-hover:bg-[#00F6C5]/22 transition-colors">
                          <Icon className="w-5 h-5 text-[#00F6C5]" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm font-semibold text-[#F4F7FA] group-hover:text-[#00F6C5] transition-colors flex items-center gap-1">
                            <span className="truncate">{card.title}</span>
                            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 text-[#00F6C5] transition-opacity shrink-0" />
                          </p>
                          <p className="text-xs text-[#AABBC7] leading-relaxed line-clamp-2">
                            {card.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Subtle Scroll Indicator */}
              <div className="mt-9 flex items-center justify-center gap-4 text-xs text-[#AABBC7]/80">
                <span className="h-px w-16 sm:w-28 bg-[#16404A]" aria-hidden="true" />
                <div className="inline-flex items-center gap-2.5 whitespace-nowrap">
                  <span className="w-5 h-8 rounded-full border border-[#16404A] flex items-start justify-center pt-1.5 bg-[#0F2532]/60">
                    <span className="w-1 h-1.5 rounded-full bg-[#00F6C5] gd-scroll-wheel" />
                  </span>
                  <span>Scroll to explore</span>
                </div>
                <span className="h-px w-16 sm:w-28 bg-[#16404A]" aria-hidden="true" />
              </div>
            </div>
          </section>
        );
      }

      case 'about': {
        return (
          <section key={sec.id} className="max-w-7xl mx-auto px-5 sm:px-8 pt-16 sm:pt-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center bg-[#0F2532]/70 border border-[#16404A] rounded-2xl p-7 sm:p-10">
              <div className={config.about.imageUrl ? 'lg:col-span-7 space-y-4' : 'lg:col-span-12 space-y-4 max-w-3xl'}>
                {config.about.eyebrow && (
                  <p className="text-sm font-medium text-[#00F6C5]">{config.about.eyebrow}</p>
                )}
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F7FA]">
                  {config.about.heading}
                </h2>
                <p className="text-sm sm:text-base text-[#AABBC7] leading-relaxed whitespace-pre-line">
                  {config.about.description}
                </p>
                {config.about.supportingContent && (
                  <p className="text-sm text-[#AABBC7]/90 leading-relaxed border-l-2 border-[#00F6C5]/60 pl-4">
                    {config.about.supportingContent}
                  </p>
                )}
                {config.about.ctaText && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => onNavigate(safeRoute(config.about.ctaRoute, 'about'))}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm gd-btn-secondary cursor-pointer"
                    >
                      {config.about.ctaText}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
              {config.about.imageUrl && isValidSafeUrl(config.about.imageUrl) && (
                <div className="lg:col-span-5">
                  <div className="rounded-xl overflow-hidden border border-[#16404A] bg-[#091929] aspect-[4/3]">
                    <CmsImage
                      src={config.about.imageUrl}
                      alt={config.about.heading}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        );
      }

      case 'services': {
        if (homeFeaturedServices.length === 0) return null;
        return (
          <section key={sec.id} className="bg-[#0F2532]/45 py-20 mt-16 border-y border-[#16404A]">
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
                <div className="max-w-2xl">
                  <p className="text-sm font-medium text-[#00F6C5] mb-2">
                    {config.servicesPreview.eyebrow || 'Service Divisions'}
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F7FA]">
                    {config.servicesPreview.heading || 'Four core divisions built for real progress'}
                  </h2>
                  <p className="text-sm text-[#AABBC7] mt-3 leading-relaxed">
                    {config.servicesPreview.description ||
                      `Explore ${publishedServices.length} structured services across software engineering, brand design, data & digital growth, and online cyber assistance.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('services')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
                >
                  View all {publishedServices.length} services
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {homeFeaturedServices.map((service, idx) => (
                  <article
                    key={service.id}
                    onClick={() => onStartQuoteWithService(service.id)}
                    className="group bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden flex flex-col h-full gd-card-hover cursor-pointer"
                  >
                    <BrandedMedia
                      src={getServiceImage(service)}
                      alt={`${service.title} — Genius Digital service preview`}
                      fallbackLabel={service.title}
                      className="aspect-[4/3] border-b border-[#16404A]"
                    />

                    <div className="p-6 flex flex-col flex-1 justify-between gap-6">
                      <div>
                        <p className="text-xs font-mono tabular-nums text-[#00BFA5] mb-2">
                          {String(idx + 1).padStart(2, '0')} · {SHORT_CATEGORY_TITLES[service.category] || service.category}
                        </p>
                        <h3 className="text-xl font-semibold text-[#F4F7FA] group-hover:text-[#00F6C5] transition-colors mb-2.5">
                          {service.title}
                        </h3>
                        <p className="text-sm text-[#AABBC7] leading-relaxed">
                          {service.shortSummary}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-[#16404A] flex items-center justify-between gap-4">
                        <div className="text-xs text-[#AABBC7]">
                          {service.quoteOnly || !showPricingPublic ? (
                            <span className="text-sm font-semibold text-[#00F6C5]">Quote Only</span>
                          ) : (
                            <>
                              <span className="block">Guide from</span>
                              <span className="text-sm font-semibold text-[#F4F7FA] tabular-nums">
                                {formatKes(service.startingPriceKes)}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartQuoteWithService(service.id);
                          }}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-[#00F6C5] group-hover:text-[#00BFA5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Get a Quote</span>
                          <ArrowRight
                            className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'portfolio': {
        if (featuredPortfolio.length === 0) return null;
        return (
          <section key={sec.id} className="max-w-7xl mx-auto px-5 sm:px-8 pt-20">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div className="max-w-2xl">
                <p className="text-sm font-medium text-[#00F6C5] mb-2">
                  {config.portfolioPreview.eyebrow || 'Portfolio Showcase'}
                </p>
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F7FA]">
                  {config.portfolioPreview.heading || 'Selected design direction and system previews'}
                </h2>
                <p className="text-sm text-[#AABBC7] mt-3 leading-relaxed">
                  {config.portfolioPreview.description ||
                    'Concept showcases preview layout direction, design craft, and real deliverables across web, brand, and digital systems.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('portfolio')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
              >
                Browse portfolio
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {featuredPortfolio.map((item) => (
                <article key={item.id} className="group">
                  <button
                    type="button"
                    onClick={() => onOpenProject(item)}
                    className="block w-full text-left cursor-pointer bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden gd-card-hover focus-visible:outline-2 focus-visible:outline-[#00F6C5]"
                  >
                    <BrandedMedia
                      src={item.coverImageUrl}
                      alt={item.title}
                      fallbackLabel={item.title}
                      className="aspect-[4/3] border-b border-[#16404A]"
                    />
                    <div className="p-6">
                      <p className="text-xs text-[#AABBC7] mb-1.5">
                        <span className="text-[#00BFA5]">{item.category}</span>
                        {item.isSample && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Sample showcase</span>
                          </>
                        )}
                      </p>
                      <h3 className="text-xl font-semibold text-[#F4F7FA] group-hover:text-[#00F6C5] transition-colors mb-1.5 flex items-center justify-between gap-2">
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
          </section>
        );
      }

      case 'why_choose_us': {
        if (whyItems.length === 0) return null;
        return (
          <section key={sec.id} className="max-w-7xl mx-auto px-5 sm:px-8 pt-20">
            <div className="border-t border-[#16404A] pt-16">
              <div className="max-w-2xl mb-12">
                <p className="text-sm font-medium text-[#00F6C5] mb-2">
                  {config.whyChooseUs.eyebrow || 'Why Work With Us'}
                </p>
                <h2 className="text-3xl font-semibold tracking-tight text-[#F4F7FA]">
                  {config.whyChooseUs.heading}
                </h2>
                {config.whyChooseUs.description && (
                  <p className="text-sm text-[#AABBC7] mt-3 leading-relaxed">
                    {config.whyChooseUs.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {whyItems.map((item) => (
                  <div
                    key={item.id}
                    className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden flex flex-col gd-card-hover"
                  >
                    {item.imageUrl && isValidSafeUrl(item.imageUrl) && (
                      <div className="aspect-[16/9] border-b border-[#16404A] bg-[#091929]">
                        <CmsImage src={item.imageUrl} alt={item.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="p-6 space-y-2">
                      <h3 className="text-lg font-semibold text-[#F4F7FA]">{item.title}</h3>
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
          <section key={sec.id} className="max-w-7xl mx-auto px-5 sm:px-8 pt-20">
            <div className="border-t border-[#16404A] pt-16">
              <div className="max-w-2xl mb-12">
                <p className="text-sm font-medium text-[#00F6C5] mb-2">
                  {config.process.eyebrow || 'How We Work'}
                </p>
                <h2 className="text-3xl font-semibold tracking-tight text-[#F4F7FA]">
                  {config.process.heading || 'From brief to handover without guesswork'}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {processSteps.map((step, idx) => (
                  <div
                    key={step.id}
                    className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden flex flex-col gd-card-hover"
                  >
                    {step.imageUrl && isValidSafeUrl(step.imageUrl) && (
                      <div className="aspect-[16/9] border-b border-[#16404A] bg-[#091929]">
                        <CmsImage src={step.imageUrl} alt={step.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="p-6 space-y-2.5">
                      <p className="text-sm font-mono tabular-nums text-[#00F6C5]">
                        {step.numberLabel || `${String(idx + 1).padStart(2, '0')}.`}
                      </p>
                      <h3 className="text-lg font-semibold text-[#F4F7FA]">{step.title}</h3>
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
          <section key={sec.id} className="max-w-7xl mx-auto px-5 sm:px-8 pt-20">
            <div className="bg-[#0F2532]/80 border border-[#16404A] rounded-2xl p-8 sm:p-10">
              <div className="max-w-2xl mb-8">
                <p className="text-sm font-medium text-[#00F6C5] mb-1.5">
                  {config.statistics.eyebrow || 'Verified Highlights'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F7FA]">
                  {config.statistics.heading}
                </h2>
                {config.statistics.description && (
                  <p className="text-sm text-[#AABBC7] mt-2">{config.statistics.description}</p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {verifiedStats.map((st) => (
                  <div key={st.id} className="rounded-xl bg-[#091929] border border-[#16404A] p-5 space-y-1">
                    <p className="text-3xl font-bold text-[#00F6C5] tabular-nums">{st.value}</p>
                    <p className="text-sm font-semibold text-[#F4F7FA]">{st.label}</p>
                    {st.note && <p className="text-xs text-[#AABBC7]">{st.note}</p>}
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'testimonials': {
        // Strictly hide if zero approved & published testimonials exist
        if (approvedTestimonials.length === 0) return null;
        return (
          <section key={sec.id} className="max-w-7xl mx-auto px-5 sm:px-8 pt-20">
            <div className="max-w-2xl mb-10">
              <p className="text-sm font-medium text-[#00F6C5] mb-2">
                {config.testimonials.eyebrow || 'Client Testimonials'}
              </p>
              <h2 className="text-3xl font-semibold tracking-tight text-[#F4F7FA]">
                {config.testimonials.heading}
              </h2>
              {config.testimonials.description && (
                <p className="text-sm text-[#AABBC7] mt-2">{config.testimonials.description}</p>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {approvedTestimonials.map((item) => (
                <article
                  key={item.id}
                  className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <Quote className="w-5 h-5 text-[#00F6C5]" aria-hidden="true" />
                    <p className="text-sm text-[#F4F7FA] leading-relaxed">“{item.quote}”</p>
                  </div>
                  <div className="flex items-center gap-3 pt-4 border-t border-[#16404A]">
                    {item.imageUrl && isValidSafeUrl(item.imageUrl) && (
                      <CmsImage
                        src={item.imageUrl}
                        alt={item.clientName}
                        className="w-10 h-10 rounded-full object-cover border border-[#16404A] shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F4F7FA] truncate">{item.clientName}</p>
                      {(item.clientRole || item.company) && (
                        <p className="text-xs text-[#AABBC7] truncate">
                          {[item.clientRole, item.company].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      }

      case 'blog': {
        if (featuredBlogs.length === 0) return null;
        return (
          <section key={sec.id} className="max-w-7xl mx-auto px-5 sm:px-8 pt-20">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl">
                <p className="text-sm font-medium text-[#00F6C5] mb-2">
                  {config.blogPreview.eyebrow || 'Insights & Guides'}
                </p>
                <h2 className="text-3xl font-semibold tracking-tight text-[#F4F7FA]">
                  {config.blogPreview.heading}
                </h2>
                {config.blogPreview.description && (
                  <p className="text-sm text-[#AABBC7] mt-2 leading-relaxed">
                    {config.blogPreview.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('blog')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Read all articles
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featuredBlogs.map((post) => (
                <article
                  key={post.id}
                  onClick={() => onNavigate('blog')}
                  className="group bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden flex flex-col gd-card-hover cursor-pointer"
                >
                  {post.featuredImageUrl && isValidSafeUrl(post.featuredImageUrl) && (
                    <div className="aspect-[16/9] border-b border-[#16404A] bg-[#091929]">
                      <CmsImage src={post.featuredImageUrl} alt={post.title} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="p-6 flex flex-col flex-1 justify-between gap-4">
                    <div className="space-y-2">
                      <p className="text-xs text-[#00BFA5]">{post.category}</p>
                      <h3 className="text-lg font-semibold text-[#F4F7FA] group-hover:text-[#00F6C5] transition-colors">
                        {post.title}
                      </h3>
                      <p className="text-sm text-[#AABBC7] leading-relaxed line-clamp-3">
                        {post.excerpt}
                      </p>
                    </div>
                    <p className="text-xs text-[#AABBC7] pt-3 border-t border-[#16404A]">
                      {post.authorName} {post.publishedAt ? `· ${post.publishedAt}` : ''}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      }

      case 'cta': {
        return (
          <section key={sec.id} className="max-w-7xl mx-auto px-5 sm:px-8 pt-20 pb-8">
            <div className="relative overflow-hidden gd-ambient-cta border border-[#16404A] rounded-2xl px-7 py-12 sm:px-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              {config.cta.bgImageUrl && isValidSafeUrl(config.cta.bgImageUrl) && (
                <div className="pointer-events-none absolute inset-0 opacity-20" aria-hidden="true">
                  <CmsImage src={config.cta.bgImageUrl} alt="" className="w-full h-full object-cover" />
                </div>
              )}
              <div className="relative z-10 lg:col-span-7 space-y-4">
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-[#F4F7FA]">
                  {config.cta.heading}
                </h2>
                <p className="text-sm sm:text-base text-[#AABBC7] leading-relaxed max-w-2xl">
                  {config.cta.description}
                </p>
              </div>
              <div className="relative z-10 lg:col-span-5 flex flex-wrap lg:justify-end gap-3">
                {config.cta.primaryButtonText && (
                  <button
                    type="button"
                    onClick={() => onNavigate(safeRoute(config.cta.primaryButtonRoute, 'quote'))}
                    className="px-6 py-3 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {config.cta.primaryButtonText}
                  </button>
                )}
                {config.cta.showWhatsAppButton && (
                  <a
                    href={buildWhatsAppUrl(
                      settings.whatsappDigits,
                      'Hello Genius Digital, I would like to ask about your services.',
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-6 py-3 text-sm gd-btn-secondary whitespace-nowrap shrink-0"
                  >
                    {config.cta.whatsAppLabel || `WhatsApp ${settings.whatsappDisplay}`}
                  </a>
                )}
              </div>
            </div>
          </section>
        );
      }

      default:
        return null;
    }
  };

  return <div className="pb-10">{orderedSections.map((sec) => renderSection(sec))}</div>;
}
