import React, { useMemo, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { PageRoute, ServiceItem } from '../types/models';
import { formatKes } from '../lib/format';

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
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-12">
      <div className="max-w-3xl space-y-4">
        <p className="text-sm font-medium text-[#2FA084]">Services</p>
        <h1
          className="font-semibold tracking-tight leading-[1.1] text-[#1F6F5F]"
          style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3.2rem)' }}
        >
          Digital, design, and technology services tailored to your scope
        </h1>
        <p className="text-base text-[#475C57] leading-relaxed">
          Select one or more services below to build an itemised working estimate in Kenyan Shillings (KES). Displayed prices are starting guides pending confirmed scope.
        </p>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#EEEEEE] rounded-lg w-fit">
        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white text-[#1F6F5F] shadow-sm'
                  : 'text-[#475C57] hover:text-[#1F6F5F]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Service Cards */}
      <div className="space-y-5">
        {visible.map((service, idx) => (
          <section
            key={service.id}
            className="group bg-white border border-[#DADADA] rounded-xl p-7 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start gd-card-hover"
          >
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-mono tabular-nums text-[#2FA084]">
                {String(idx + 1).padStart(2, '0')}. {service.category}
              </p>
              <h2 className="text-2xl font-semibold text-[#1F6F5F]">{service.title}</h2>
              <p className="text-sm text-[#475C57] leading-relaxed">{service.description}</p>
              {service.processNote && (
                <p className="text-xs text-[#475C57] pt-1 leading-relaxed">
                  Process: {service.processNote}
                </p>
              )}
            </div>

            <div className="lg:col-span-4 space-y-3">
              <h3 className="text-xs font-semibold text-[#1F6F5F]">Typical deliverables</h3>
              <ul className="space-y-2">
                {service.deliverables.map((d) => (
                  <li key={d} className="flex items-start gap-2.5 text-sm text-[#475C57]">
                    <Check
                      className="w-4 h-4 text-[#2FA084] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-3 lg:text-right flex flex-col lg:items-end justify-between gap-4">
              <div>
                <p className="text-xs text-[#475C57]">Starting estimate</p>
                <p className="text-2xl font-semibold text-[#1F6F5F] tabular-nums mt-0.5">
                  {formatKes(service.startingPriceKes)}
                </p>
                <p className="text-xs text-[#475C57] mt-1">{service.unitLabel}</p>
                {service.scopeNote && (
                  <p className="text-xs text-[#475C57] mt-2 leading-relaxed lg:max-w-[230px]">
                    {service.scopeNote}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => onStartQuoteWithService(service.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1F6F5F] hover:bg-[#165548] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
              >
                Request This Service
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
        <p className="text-sm text-[#475C57]">
          Need a combination of services? Select multiple items together in one quotation request.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('pricing')}
          className="text-sm font-medium text-[#2FA084] hover:text-[#1F6F5F] underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
        >
          View full pricing guide
        </button>
      </div>
    </div>
  );
}
