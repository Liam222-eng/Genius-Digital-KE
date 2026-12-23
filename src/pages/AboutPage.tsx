import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { PageRoute, SiteSettings } from '../types/models';
import { HERO_STUDIO_IMAGE } from '../data/defaults';
import { SafeImage } from '../components/SafeImage';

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
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-20">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        <div className="lg:col-span-6 space-y-6">
          <p className="text-sm font-medium text-[#2FA084]">About {settings.businessName}</p>
          <h1
            className="font-semibold tracking-tight leading-[1.1] text-[#1F6F5F]"
            style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3.2rem)' }}
          >
            Design and digital execution built for clarity
          </h1>
          <p className="text-base text-[#475C57] leading-relaxed">{settings.aboutOverview}</p>
          <p className="text-base text-[#475C57] leading-relaxed">
            Based in {settings.location}, we work with individuals, startups, small and medium-sized businesses, churches, and community organisations that need dependable creative direction and practical web systems without unnecessary complexity.
          </p>
        </div>

        <div className="lg:col-span-6">
          <div className="aspect-[16/10] rounded-xl overflow-hidden bg-[#EEEEEE] border border-[#DADADA]">
            <SafeImage
              src={HERO_STUDIO_IMAGE}
              alt="Genius Digital collaborative workspace in Nairobi"
              className="w-full h-full object-cover"
              fallbackLabel="Genius Digital Studio"
            />
          </div>
        </div>
      </section>

      <section className="bg-[#1F6F5F] text-white rounded-2xl p-8 sm:p-12">
        <p className="text-sm font-medium text-[#6FCF97] mb-3">Our Mission</p>
        <p className="text-xl sm:text-2xl font-medium leading-relaxed max-w-3xl text-white">
          {settings.missionStatement}
        </p>
      </section>

      <section className="space-y-10">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-[#2FA084] mb-2">Working Principles</p>
          <h2 className="text-3xl font-semibold tracking-tight text-[#1F6F5F]">
            What guides every project
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {VALUES.map((v, i) => (
            <div
              key={v.title}
              className="bg-white border border-[#DADADA] rounded-xl p-7 space-y-2 gd-card-hover"
            >
              <p className="text-xs font-mono tabular-nums text-[#2FA084]">
                {String(i + 1).padStart(2, '0')}.
              </p>
              <h3 className="text-xl font-semibold text-[#1F6F5F]">{v.title}</h3>
              <p className="text-sm text-[#475C57] leading-relaxed">{v.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#EEEEEE] rounded-2xl p-8 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border border-[#DADADA]">
        <div>
          <h2 className="text-2xl font-semibold text-[#1F6F5F] mb-1">
            Have a project or question in mind?
          </h2>
          <p className="text-sm text-[#475C57]">
            Explore our services or submit a quotation request for a tailored KES estimate.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('services')}
            className="px-5 py-2.5 text-sm font-medium text-[#1F6F5F] bg-white border border-[#DADADA] rounded-lg hover:bg-[#F5F5F5] transition-colors cursor-pointer"
          >
            View Services
          </button>
          <button
            type="button"
            onClick={() => onNavigate('quote')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1F6F5F] rounded-lg hover:bg-[#165548] transition-colors cursor-pointer"
          >
            Request a Quote
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
