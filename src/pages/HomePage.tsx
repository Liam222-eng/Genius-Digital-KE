import React from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { PageRoute, PortfolioItem, ServiceItem, SiteSettings } from '../types/models';
import { HERO_STUDIO_IMAGE } from '../data/defaults';
import { buildWhatsAppUrl, formatKes } from '../lib/format';
import { SafeImage } from '../components/SafeImage';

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
    <div className="space-y-24 pb-6">
      {/* Split Hero */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 lg:pt-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="text-sm font-medium text-[#2FA084] mb-4">
                {settings.location} · Creative & Digital Studio
              </p>
              <h1
                className="text-[#1F6F5F] font-semibold tracking-tight leading-[1.08] mb-6"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.65rem)' }}
              >
                Thoughtful design and dependable digital systems
              </h1>
              <p className="text-base sm:text-lg text-[#475C57] leading-relaxed max-w-xl mb-8">
                {settings.aboutOverview}
              </p>
            </div>

            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('quote')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#1F6F5F] hover:bg-[#165548] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Request a Quote
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-[#1F6F5F] bg-[#EEEEEE] hover:bg-[#6FCF97]/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Contact Our Team
                </button>
              </div>
              <p className="text-xs text-[#475C57]">
                Serving individuals, startups, SMEs, churches, and organisations across Kenya.
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-xl overflow-hidden bg-[#EEEEEE]">
              <SafeImage
                src={HERO_STUDIO_IMAGE}
                alt="Genius Digital design and development studio workspace in Nairobi"
                className="w-full h-full object-cover"
                fallbackLabel="Genius Digital Studio — Nairobi"
              />
            </div>
          </div>
        </div>

        {/* Full-width quiet capability strip below split */}
        <div className="mt-10 pt-6 border-t border-[#DADADA] grid grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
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
              className="p-4 rounded-xl border border-transparent hover:bg-white gd-card-hover"
            >
              <p className="font-semibold text-[#1F6F5F]">{cap.title}</p>
              <p className="text-[#475C57] mt-1">{cap.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Services Section */}
      <section className="bg-[#EEEEEE]/60 py-20 border-y border-[#DADADA]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#2FA084] mb-2">Services</p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1F6F5F]">
                Practical digital and creative support under one roof
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F6F5F] hover:text-[#2FA084] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
            >
              View all {services.length} services
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredServices.map((service, idx) => (
              <div
                key={service.id}
                onClick={() => onStartQuoteWithService(service.id)}
                className="group bg-white border border-[#DADADA] rounded-xl p-7 flex flex-col justify-between gd-card-hover cursor-pointer"
              >
                <div>
                  <p className="text-xs font-mono tabular-nums text-[#2FA084] mb-3">
                    {String(idx + 1).padStart(2, '0')}. {service.category}
                  </p>
                  <h3 className="text-xl font-semibold text-[#1F6F5F] mb-3">
                    {service.title}
                  </h3>
                  <p className="text-sm text-[#475C57] leading-relaxed mb-6">
                    {service.shortSummary}
                  </p>
                </div>

                <div className="pt-5 border-t border-[#EEEEEE] flex items-center justify-between gap-4">
                  <div className="text-xs text-[#475C57]">
                    <span className="block">Guide from</span>
                    <span className="text-sm font-semibold text-[#1F6F5F] tabular-nums">
                      {formatKes(service.startingPriceKes)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStartQuoteWithService(service.id);
                    }}
                    className="inline-flex items-center gap-1 text-sm font-medium text-[#2FA084] group-hover:text-[#1F6F5F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Add to Quote</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Selected Work / Showcase */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#2FA084] mb-2">Portfolio Showcase</p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1F6F5F]">
              Selected design direction and system previews
            </h2>
            <p className="text-sm text-[#475C57] mt-3 leading-relaxed">
              Concept showcases preview layout direction and deliverables. Owner-approved client projects are managed directly through the Admin Dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('portfolio')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F6F5F] hover:text-[#2FA084] transition-colors whitespace-nowrap shrink-0 cursor-pointer underline underline-offset-4"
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
                className="block w-full text-left cursor-pointer bg-white border border-[#DADADA] rounded-xl overflow-hidden gd-card-hover focus-visible:outline-2 focus-visible:outline-[#2FA084]"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#EEEEEE] border-b border-[#EEEEEE]">
                  <SafeImage
                    src={item.coverImageUrl}
                    alt={item.title}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    fallbackLabel={item.title}
                  />
                </div>
                <div className="p-6">
                  <p className="text-xs text-[#475C57] mb-1.5">
                    <span>{item.category}</span>
                    {item.isSample && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>Sample showcase</span>
                      </>
                    )}
                  </p>
                  <h3 className="text-xl font-semibold text-[#1F6F5F] group-hover:text-[#2FA084] transition-colors mb-1.5 flex items-center justify-between gap-2">
                    <span>{item.title}</span>
                    <ArrowUpRight
                      className="w-4 h-4 shrink-0 text-[#2FA084] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      aria-hidden="true"
                    />
                  </h3>
                  <p className="text-sm text-[#475C57] leading-relaxed">{item.summary}</p>
                </div>
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* Process */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="border-t border-[#DADADA] pt-16">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-medium text-[#2FA084] mb-2">How We Work</p>
            <h2 className="text-3xl font-semibold tracking-tight text-[#1F6F5F]">
              From brief to handover without guesswork
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PROCESS_STEPS.map((step) => (
              <div
                key={step.num}
                className="bg-white border border-[#DADADA] rounded-xl p-6 space-y-2.5 gd-card-hover"
              >
                <p className="text-sm font-mono tabular-nums text-[#2FA084]">{step.num}</p>
                <h3 className="text-lg font-semibold text-[#1F6F5F]">{step.title}</h3>
                <p className="text-sm text-[#475C57] leading-relaxed">{step.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Deep Green Closing Call to Action */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="bg-[#1F6F5F] text-white rounded-2xl px-7 py-12 sm:px-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-white">
              Ready to plan your next website, brand identity, or digital system?
            </h2>
            <p className="text-sm sm:text-base text-[#DADADA] leading-relaxed max-w-2xl">
              Build an itemised KES estimate online and receive a unique reference ID with an instant downloadable A4 PDF, or message us directly on WhatsApp.
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-3">
            <button
              type="button"
              onClick={() => onNavigate('quote')}
              className="px-6 py-3 text-sm font-medium bg-[#2FA084] hover:bg-[#24826B] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="px-6 py-3 text-sm font-medium bg-white/10 hover:bg-white/20 text-white border border-white/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              WhatsApp {settings.whatsappDisplay}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
