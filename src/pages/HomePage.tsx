import React from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { PageRoute, PortfolioItem, ServiceItem, SiteSettings } from '../types/models';
import { getServiceImage, HERO_STUDIO_IMAGE } from '../data/defaults';
import { buildWhatsAppUrl, formatKes } from '../lib/format';
import { BrandedMedia } from '../components/BrandedMedia';

interface HomePageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  onNavigate: (route: PageRoute) => void;
  onStartQuoteWithService: (serviceId: string) => void;
  onOpenProject: (item: PortfolioItem) => void;
}

const PROCESS_STEPS = [
  {
    num: '01.',
    title: 'Share Your Brief',
    detail: 'Tell us what you need via the quote form, email, or WhatsApp so we can review scope and goals.',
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
    title: 'Test & Handover',
    detail: 'We verify desktop and mobile usability, share documentation, and transfer agreed project files.',
  },
];

export function HomePage({
  settings,
  services,
  portfolio,
  onNavigate,
  onStartQuoteWithService,
  onOpenProject,
}: HomePageProps) {
  const featuredServices = services.slice(0, 6);
  const featuredPortfolio = portfolio.slice(0, 4);

  return (
    <div className="space-y-24 pb-8">
      {/* Split Hero with subtle ambient glow */}
      <section className="relative overflow-hidden gd-ambient-hero">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 pb-10 lg:pt-16 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-sm font-medium text-[#00F6C5] mb-4">
                  {settings.location} · Creative Technology Agency
                </p>
                <h1
                  className="text-[#F4F7FA] font-semibold tracking-tight leading-[1.06] mb-6"
                  style={{ fontSize: 'clamp(2.35rem, 4.4vw, 3.85rem)' }}
                >
                  Thoughtful design and{' '}
                  <span className="gd-mint-text-glow">dependable digital</span> systems
                </h1>
                <p className="text-base sm:text-lg text-[#AABBC7] leading-relaxed max-w-xl mb-8">
                  {settings.aboutOverview}
                </p>
              </div>

              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigate('quote')}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Request a Quote
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('contact')}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm gd-btn-secondary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Contact Our Team
                  </button>
                </div>
                <p className="text-xs text-[#AABBC7]">
                  Serving individuals, startups, SMEs, churches, and organisations across Kenya.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <BrandedMedia
                src={HERO_STUDIO_IMAGE}
                alt="Genius Digital design and development studio workspace in Nairobi"
                fallbackLabel="Genius Digital Studio — Nairobi"
                brandSize="md"
                zoomOnHover={false}
                className="h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl border border-[#16404A]"
              />
            </div>
          </div>

          {/* Full-width quiet capability strip below split */}
          <div className="mt-12 pt-8 border-t border-[#16404A] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            {[
              {
                title: 'Web & Product',
                detail: 'Websites, portals, and UI/UX systems built for clarity.',
              },
              {
                title: 'Brand & Print',
                detail: 'Logos, identity guides, and coordinated print graphics.',
              },
              {
                title: 'Growth & Data',
                detail: 'Digital campaigns, search readiness, and clear reporting.',
              },
              {
                title: 'Structured Quoting',
                detail: 'Itemised KES estimates with downloadable A4 PDF export.',
              },
            ].map((cap) => (
              <div
                key={cap.title}
                className="p-5 rounded-xl bg-[#0F2532]/70 border border-[#16404A] gd-card-hover"
              >
                <p className="font-semibold text-[#F4F7FA]">{cap.title}</p>
                <p className="text-[#AABBC7] mt-1.5 leading-relaxed">{cap.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Services Section */}
      <section className="bg-[#0F2532]/45 py-20 border-y border-[#16404A]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#00F6C5] mb-2">Services</p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F7FA]">
                Practical digital and <span className="text-[#00F6C5]">creative support</span> under one roof
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#00F6C5] hover:text-[#1FFAD0] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
            >
              View all {services.length} services
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredServices.map((service, idx) => (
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
                      {String(idx + 1).padStart(2, '0')} · {service.category}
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
                      <span className="block">Guide from</span>
                      <span className="text-sm font-semibold text-[#F4F7FA] tabular-nums">
                        {formatKes(service.startingPriceKes)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartQuoteWithService(service.id);
                      }}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-[#00F6C5] group-hover:text-[#1FFAD0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Add to Quote</span>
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

      {/* Selected Work / Showcase */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#00F6C5] mb-2">Portfolio Showcase</p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F7FA]">
              Selected design direction and <span className="text-[#00F6C5]">system previews</span>
            </h2>
            <p className="text-sm text-[#AABBC7] mt-3 leading-relaxed">
              Concept showcases preview layout direction and deliverables. Owner-approved client projects are managed directly through the Admin Dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('portfolio')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#00F6C5] hover:text-[#1FFAD0] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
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

      {/* Process */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="border-t border-[#16404A] pt-16">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-medium text-[#00F6C5] mb-2">How We Work</p>
            <h2 className="text-3xl font-semibold tracking-tight text-[#F4F7FA]">
              From brief to handover without guesswork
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

      {/* Closing Call to Action */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="gd-ambient-cta border border-[#16404A] rounded-2xl px-7 py-12 sm:px-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-[#F4F7FA]">
              Ready to plan your next{' '}
              <span className="gd-mint-text-glow">website, brand identity,</span> or digital system?
            </h2>
            <p className="text-sm sm:text-base text-[#AABBC7] leading-relaxed max-w-2xl">
              Build an itemised KES estimate online and receive a unique reference ID with an instant downloadable A4 PDF, or message us directly on WhatsApp.
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-3">
            <button
              type="button"
              onClick={() => onNavigate('quote')}
              className="px-6 py-3 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              Request a Quote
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
    </div>
  );
}
