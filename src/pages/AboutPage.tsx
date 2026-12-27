import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { PageRoute, SiteSettings } from '../types/models';
import { HERO_STUDIO_IMAGE } from '../data/defaults';
import { BrandedMedia } from '../components/BrandedMedia';

interface AboutPageProps {
  settings: SiteSettings;
  onNavigate: (route: PageRoute) => void;
}

const VALUES = [
  {
    title: 'Clarity before decoration',
    body: 'Every layout, sentence, and workflow should help visitors understand what you offer and how to reach you.',
  },
  {
    title: 'Honest scope and estimates',
    body: 'We distinguish working estimates from confirmed agreements, avoid hidden fees, and document deliverables upfront.',
  },
  {
    title: 'Owner-controlled assets',
    body: 'Domains, hosting accounts, source files, and business records belong under your organisation’s control.',
  },
  {
    title: 'Responsive and maintainable',
    body: 'Websites and visual assets are designed to work smoothly across phones, tablets, and desktops—and stay easy to update.',
  },
];

export function AboutPage({ settings, onNavigate }: AboutPageProps) {
  return (
    <div className="bg-white pb-16">
      <section className="gd-ambient-hero border-b border-[#DCE5EE]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm font-semibold text-[#008975]">About {settings.businessName}</p>
            <h1
              className="font-semibold tracking-tight leading-[1.08] text-[#091929]"
              style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
            >
              Design and <span className="gd-mint-text-glow">digital execution</span> built for clarity
            </h1>
            <p className="text-base text-[#334155] leading-relaxed">{settings.aboutOverview}</p>
            <p className="text-base text-[#475569] leading-relaxed">
              Based in {settings.location}, we work with individuals, startups, small and medium-sized businesses, churches, and community organisations that need dependable creative direction and practical web systems without unnecessary complexity.
            </p>
          </div>

          <div className="lg:col-span-6">
            <BrandedMedia
              src={HERO_STUDIO_IMAGE}
              alt="Genius Digital collaborative workspace in Nairobi"
              fallbackLabel="Genius Digital Studio"
              brandSize="md"
              zoomOnHover={false}
              className="aspect-[16/10] rounded-2xl border border-[#DCE5EE] shadow-xl shadow-[#091929]/12"
            />
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-16 space-y-20">
        <section className="gd-dark-surface gd-ambient-cta border border-[#16404A] rounded-2xl p-8 sm:p-12 shadow-xl shadow-[#091929]/12">
          <p className="text-sm font-semibold text-[#00F6C5] mb-3">Our Mission</p>
          <p className="text-xl sm:text-2xl font-medium leading-relaxed max-w-3xl text-white">
            {settings.missionStatement}
          </p>
        </section>

        <section className="space-y-10">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-[#008975] mb-2">Working Principles</p>
            <h2 className="text-3xl font-semibold tracking-tight text-[#091929]">
              What guides every project
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {VALUES.map((v, i) => (
              <div
                key={v.title}
                className="gd-dark-surface bg-[#091929] border border-[#16404A] rounded-2xl p-7 space-y-2.5 gd-card-hover shadow-lg shadow-[#091929]/10"
              >
                <p className="text-xs font-mono tabular-nums text-[#00F6C5]">
                  {String(i + 1).padStart(2, '0')}.
                </p>
                <h3 className="text-xl font-semibold text-white">{v.title}</h3>
                <p className="text-sm text-[#AABBC7] leading-relaxed">{v.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="gd-dark-surface bg-[#091929] rounded-2xl p-8 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border border-[#16404A] shadow-xl shadow-[#091929]/12">
          <div>
            <h2 className="text-2xl font-semibold text-white mb-1">
              Have a project or question in mind?
            </h2>
            <p className="text-sm text-[#AABBC7]">
              Explore our services or submit a quotation request for a tailored KES estimate.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="px-5 py-2.5 text-sm gd-btn-secondary-dark cursor-pointer"
            >
              View Services
            </button>
            <button
              type="button"
              onClick={() => onNavigate('quote')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm gd-btn-primary cursor-pointer"
            >
              Request a Quote
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
