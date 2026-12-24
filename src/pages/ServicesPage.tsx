import React, { useMemo, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { PageRoute, ServiceItem } from '../types/models';
import { getServiceImage } from '../data/defaults';
import { formatKes } from '../lib/format';
import { BrandedMedia } from '../components/BrandedMedia';

interface ServicesPageProps {
  services: ServiceItem[];
  onStartQuoteWithService: (serviceId: string) => void;
  onNavigate: (route: PageRoute) => void;
}

export function ServicesPage({
  services,
  onStartQuoteWithService,
  onNavigate,
}: ServicesPageProps) {
  const categories = useMemo(() => {
    const uniq = Array.from(new Set(services.map((s) => s.category)));
    return ['All', ...uniq];
  }, [services]);

  const [selectedCategory, setSelectedCategory] = useState('All');

  const visible = useMemo(() => {
    if (selectedCategory === 'All') return services;
    return services.filter((s) => s.category === selectedCategory);
  }, [services, selectedCategory]);

  return (
    <div className="space-y-12 pb-6">
      <section className="gd-ambient-hero border-b border-[#16404A]/60">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-sm font-medium text-[#00F6C5]">Services</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#F4F7FA] max-w-3xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Digital, design, and <span className="gd-mint-text-glow">technology services</span> tailored to your scope
          </h1>
          <p className="text-base text-[#AABBC7] leading-relaxed max-w-3xl">
            Select one or more services below to build an itemised working estimate in Kenyan Shillings (KES). Displayed prices are starting guides pending confirmed scope.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
        {/* Category Filter */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0F2532] border border-[#16404A] rounded-lg w-fit">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#00F6C5] text-[#091929]'
                    : 'text-[#AABBC7] hover:text-[#F4F7FA]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Service Cards */}
        <div className="space-y-6">
          {visible.map((service, idx) => (
            <section
              key={service.id}
              className="group bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 gd-card-hover"
            >
              <div className="lg:col-span-4">
                <BrandedMedia
                  src={getServiceImage(service)}
                  alt={`${service.title} — Genius Digital service preview`}
                  fallbackLabel={service.title}
                  className="aspect-[4/3] lg:h-full lg:aspect-auto min-h-[230px] border-b lg:border-b-0 lg:border-r border-[#16404A]"
                />
              </div>

              <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-5">
                <div className="space-y-2.5">
                  <p className="text-xs font-mono tabular-nums text-[#00BFA5]">
                    {String(idx + 1).padStart(2, '0')} · {service.category}
                  </p>
                  <h2 className="text-2xl font-semibold text-[#F4F7FA] group-hover:text-[#00F6C5] transition-colors">
                    {service.title}
                  </h2>
                  <p className="text-sm text-[#AABBC7] leading-relaxed">{service.description}</p>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-[#16404A]">
                  <h3 className="text-xs font-semibold text-[#00F6C5]">Typical deliverables</h3>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                    {service.deliverables.map((d) => (
                      <li key={d} className="flex items-start gap-2 text-xs text-[#AABBC7] leading-relaxed">
                        <Check
                          className="w-3.5 h-3.5 text-[#00F6C5] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{d}</span>
                      </li>
                    ))}
                  </ul>
                  {service.processNote && (
                    <p className="text-xs text-[#AABBC7]/80 pt-1 leading-relaxed">
                      Process: {service.processNote}
                    </p>
                  )}
                </div>
              </div>

              <div className="lg:col-span-3 p-6 sm:p-8 lg:border-l border-t lg:border-t-0 border-[#16404A] bg-[#091929]/35 flex flex-col lg:items-end lg:text-right justify-between gap-5">
                <div>
                  <p className="text-xs text-[#AABBC7]">Starting estimate</p>
                  <p className="text-2xl font-semibold text-[#F4F7FA] tabular-nums mt-0.5">
                    {formatKes(service.startingPriceKes)}
                  </p>
                  <p className="text-xs text-[#00BFA5] mt-1">{service.unitLabel}</p>
                  {service.scopeNote && (
                    <p className="text-xs text-[#AABBC7]/85 mt-3 leading-relaxed lg:max-w-[230px]">
                      {service.scopeNote}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onStartQuoteWithService(service.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer w-fit"
                >
                  Request This Service
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </section>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-[#16404A]">
          <p className="text-sm text-[#AABBC7]">
            Need a combination of services? Select multiple items together in one quotation request.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('pricing')}
            className="text-sm font-semibold text-[#00F6C5] hover:text-[#1FFAD0] underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
          >
            View full pricing guide
          </button>
        </div>
      </div>
    </div>
  );
}
