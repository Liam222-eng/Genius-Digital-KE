import React from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Code2,
  LineChart,
  Palette,
  ShieldCheck,
} from 'lucide-react';
import type { PageRoute, PortfolioItem, ServiceItem, SiteSettings } from '../types/models';
import { DEFAULT_HOME_SECTIONS, SERVICE_CATEGORIES } from '../types/models';
import { CATEGORY_DESCRIPTIONS, DEFAULT_SITE_SETTINGS, getServiceImage } from '../data/defaults';
import { buildWhatsAppUrl, formatKes } from '../lib/format';
import { BrandedMedia } from '../components/BrandedMedia';
import { CmsImage } from '../components/CmsImage';
import { NetworkBackground } from '../components/NetworkBackground';
import { HeroDeviceStage } from '../components/HeroDeviceStage';

interface HomePageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  onNavigate: (route: PageRoute) => void;
  onStartQuoteWithService: (serviceId: string) => void;
  onOpenProject: (item: PortfolioItem) => void;
  onOpenServicesCategory: (category: string) => void;
}

const PROCESS_STEPS = [
  {
    num: '01.',
    title: 'Share Your Brief',
    detail: 'Tell us what you need via the quote form, cyber request form, email, or WhatsApp so we can review scope.',
  },
  {
    num: '02.',
    title: 'Receive a Clear Estimate',
    detail: 'We prepare an itemised KES quotation with deliverables, working terms, and validity period.',
  },
  {
    num: '03.',
    title: 'Design & Build',
    detail: 'Once agreed in writing, we move through structured layout reviews and implementation milestones.',
  },
  {
    num: '04.',
    title: 'Track & Handover',
    detail: 'Follow live progress through your private client access link—no account or password required.',
  },
];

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
  onNavigate,
  onStartQuoteWithService,
  onOpenProject,
  onOpenServicesCategory,
}: HomePageProps) {
  const heroEyebrow = settings.heroEyebrow || DEFAULT_SITE_SETTINGS.heroEyebrow || 'CREATIVE · STRATEGIC · IMPACTFUL';
  const heroHeadline =
    settings.heroHeadline ||
    DEFAULT_SITE_SETTINGS.heroHeadline ||
    'Digital Solutions. Creative Thinking. Business Growth.';
  const heroDescription =
    settings.heroDescription ||
    DEFAULT_SITE_SETTINGS.heroDescription ||
    'We build powerful digital experiences, develop innovative software, create compelling visual identities and provide reliable online business services that help individuals and organisations move forward.';
  const heroPrimaryCta = settings.heroPrimaryCta || 'Explore Our Work';
  const heroPrimaryRoute = (settings.heroPrimaryCtaRoute || 'portfolio') as PageRoute;
  const heroSecondaryCta = settings.heroSecondaryCta || 'Get a Quote';
  const heroSecondaryRoute = (settings.heroSecondaryCtaRoute || 'quote') as PageRoute;
  const sections = { ...DEFAULT_HOME_SECTIONS, ...(settings.homeSections || {}) };
  const showPricingPublic = settings.showPricingPublic !== false;

  // Split hero headline so the middle phrase receives Electric Mint accent styling
  const headlineParts = heroHeadline.split('.').map((p) => p.trim()).filter(Boolean);

  // Pick 4 floating hero cards driven by featured services or the 4 official categories
  const featuredFromAdmin = services.filter((s) => s.featuredOnHome).slice(0, 4);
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

  // Show one standout service from each category + next top active services
  const homeFeaturedServices = (() => {
    const picked: ServiceItem[] = [];
    const usedIds = new Set<string>();
    for (const cat of SERVICE_CATEGORIES) {
      const match = services.find((s) => s.category === cat && s.featuredOnHome) || services.find((s) => s.category === cat);
      if (match && !usedIds.has(match.id)) {
        picked.push(match);
        usedIds.add(match.id);
      }
    }
    for (const s of services) {
      if (picked.length >= 6) break;
      if (!usedIds.has(s.id)) {
        picked.push(s);
        usedIds.add(s.id);
      }
    }
    return picked;
  })();

  const featuredPortfolio = portfolio.slice(0, 4);

  return (
    <div className="space-y-24 pb-8">
      {/* Optional CMS Promotional Announcement Banner */}
      {sections.showPromoBanner && settings.promoBannerActive && settings.promoBannerText && (
        <div className="bg-[#0F2532] border-b border-[#16404A] px-5 py-2.5 text-center text-xs sm:text-sm text-[#F4F7FA]">
          <span>{settings.promoBannerText}</span>
          {settings.promoBannerCtaLabel && (
            <button
              type="button"
              onClick={() => onNavigate((settings.promoBannerCtaRoute || 'quote') as PageRoute)}
              className="ml-2.5 font-semibold text-[#00F6C5] underline underline-offset-4 hover:text-[#00BFA5] cursor-pointer"
            >
              {settings.promoBannerCtaLabel}
            </button>
          )}
        </div>
      )}

      {/* Redesigned Premium Hero with Dual 3D Devices, Glass Shapes & 4 Floating Service Cards */}
      <section className="relative overflow-hidden gd-ambient-hero border-b border-[#16404A]/70">
        {settings.heroBgImageUrl && (
          <div className="pointer-events-none absolute inset-0 opacity-20" aria-hidden="true">
            <CmsImage src={settings.heroBgImageUrl} alt="" className="w-full h-full object-cover" />
          </div>
        )}
        <NetworkBackground variant="hero" />

        {/* Decorative blurred depth layers strictly in Midnight Ocean / Deep Teal / Electric Mint */}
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

        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-10 lg:pt-14 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
            {/* Left Copy Column */}
            <div className="lg:col-span-5 flex flex-col justify-center relative z-20 space-y-6">
              <div className="flex items-center gap-3">
                <span className="h-px w-8 bg-[#00F6C5]/75 shrink-0" aria-hidden="true" />
                <p className="text-[11px] sm:text-xs font-semibold tracking-[0.2em] text-[#00F6C5] uppercase">
                  {heroEyebrow}
                </p>
              </div>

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
                  heroHeadline
                )}
              </h1>

              <p className="text-base sm:text-[17px] text-[#AABBC7] font-normal leading-relaxed max-w-xl">
                {heroDescription}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate(heroPrimaryRoute)}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {heroPrimaryCta}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(heroSecondaryRoute)}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm gd-btn-secondary whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {heroSecondaryCta}
                </button>
              </div>

              <p className="text-xs text-[#AABBC7]/85">
                {settings.location} · Serving individuals, startups, SMEs, churches, and organisations.
              </p>
            </div>

            {/* Right Dual 3D Frosted Glass Gadget Showcase */}
            <div className="lg:col-span-7 flex items-center justify-center relative z-10">
              <HeroDeviceStage
                laptopImageUrl={settings.heroLaptopImageUrl}
                phoneImageUrl={settings.heroPhoneImageUrl}
                businessName={settings.businessName}
                email={settings.email}
                whatsappDisplay={settings.whatsappDisplay}
                location={settings.location}
              />
            </div>
          </div>

          {/* Four Floating Glass Service Cards Near Bottom of Hero */}
          {sections.showHeroCards && (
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

      {/* Four Official Service Divisions + Featured Cards */}
      {sections.showServices && (
      <section className="bg-[#0F2532]/45 py-20 border-y border-[#16404A]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#00F6C5] mb-2">Service Divisions</p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F7FA]">
                {settings.servicesSectionHeading || (
                  <>
                    Four core divisions built for <span className="text-[#00F6C5]">real progress</span>
                  </>
                )}
              </h2>
              <p className="text-sm text-[#AABBC7] mt-3 leading-relaxed">
                {settings.servicesSectionDesc ||
                  `Explore ${services.length} structured services across software engineering, brand design, data & digital growth, and online cyber assistance.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
            >
              View all {services.length} services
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
      )}

      {/* Selected Work / Showcase */}
      {sections.showPortfolio && (
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#00F6C5] mb-2">Portfolio Showcase</p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F7FA]">
              {settings.portfolioSectionHeading || (
                <>
                  Selected design direction and <span className="text-[#00F6C5]">system previews</span>
                </>
              )}
            </h2>
            <p className="text-sm text-[#AABBC7] mt-3 leading-relaxed">
              {settings.portfolioSectionDesc ||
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
      )}

      {/* Process */}
      {sections.showProcess && (
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="border-t border-[#16404A] pt-16">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-medium text-[#00F6C5] mb-2">How We Work</p>
            <h2 className="text-3xl font-semibold tracking-tight text-[#F4F7FA]">
              {settings.processSectionHeading || 'From brief to handover without guesswork'}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PROCESS_STEPS.map((step) => (
              <div
                key={step.num}
                className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-2.5 gd-card-hover"
              >
                <p className="text-sm font-mono tabular-nums text-[#00F6C5]">{step.num}</p>
                <h3 className="text-lg font-semibold text-[#F4F7FA]">{step.title}</h3>
                <p className="text-sm text-[#AABBC7] leading-relaxed">{step.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* Closing Call to Action */}
      {sections.showCta && (
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="gd-ambient-cta border border-[#16404A] rounded-2xl px-7 py-12 sm:px-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-[#F4F7FA]">
              {settings.ctaHeading || (
                <>
                  Ready to build your next{' '}
                  <span className="gd-mint-text-glow">website, brand identity,</span> or business system?
                </>
              )}
            </h2>
            <p className="text-sm sm:text-base text-[#AABBC7] leading-relaxed max-w-2xl">
              {settings.ctaDescription ||
                'Build an itemised KES estimate online and receive a unique reference ID with an instant downloadable A4 PDF, or message us directly on WhatsApp.'}
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-3">
            <button
              type="button"
              onClick={() => onNavigate('quote')}
              className="px-6 py-3 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get a Quote
            </button>
            <a
              href={buildWhatsAppUrl(
                settings.whatsappDigits,
                'Hello Genius Digital, I would like to ask about your services.',
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-3 text-sm gd-btn-secondary whitespace-nowrap shrink-0"
            >
              WhatsApp {settings.whatsappDisplay}
            </a>
          </div>
        </div>
      </section>
      )}
    </div>
  );
}
