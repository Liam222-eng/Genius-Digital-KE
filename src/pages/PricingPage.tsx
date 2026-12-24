import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { PageRoute, ServiceItem, SiteSettings } from '../types/models';
import { formatKes } from '../lib/format';

interface PricingPageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  onStartQuoteWithService: (serviceId: string) => void;
  onNavigate: (route: PageRoute) => void;
}

export function PricingPage({
  settings,
  services,
  onStartQuoteWithService,
  onNavigate,
}: PricingPageProps) {
  return (
    <div className="space-y-12 pb-6">
      <section className="gd-ambient-hero border-b border-[#16404A]/60">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-sm font-medium text-[#00F6C5]">Pricing & Estimate Guide</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#F4F7FA] max-w-3xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Transparent starting guides in <span className="gd-mint-text-glow">{settings.currency}</span>
          </h1>
          <p className="text-base text-[#AABBC7] leading-relaxed max-w-3xl">
            All figures below are starting working estimates editable by the site administrator. Current working estimate uses <strong className="font-semibold text-[#F4F7FA] tabular-nums">{settings.taxRatePct}% tax</strong> until applicable tax treatment is confirmed by the owner. Final pricing depends on confirmed project scope.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
        {/* Pricing Table */}
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#091929]/70 border-b border-[#16404A] text-xs font-semibold text-[#00F6C5]">
                  <th className="py-3.5 px-5">Service</th>
                  <th className="py-3.5 px-5">Category</th>
                  <th className="py-3.5 px-5">Scope Note</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Guide From (KES)</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#16404A] text-sm">
                {services.map((service) => (
                  <tr key={service.id} className="hover:bg-[#122D3D]/60 transition-colors">
                    <td className="py-4 px-5 align-top">
                      <p className="font-semibold text-[#F4F7FA]">{service.title}</p>
                      <p className="text-xs text-[#AABBC7] mt-0.5">{service.unitLabel}</p>
                    </td>
                    <td className="py-4 px-5 align-top text-[#00BFA5] whitespace-nowrap">
                      {service.category}
                    </td>
                    <td className="py-4 px-5 align-top text-xs text-[#AABBC7] max-w-sm leading-relaxed">
                      {service.scopeNote || service.shortSummary}
                    </td>
                    <td className="py-4 px-5 align-top text-right font-semibold text-[#F4F7FA] tabular-nums whitespace-nowrap">
                      {formatKes(service.startingPriceKes)}
                    </td>
                    <td className="py-4 px-5 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onStartQuoteWithService(service.id)}
                        className="text-sm font-semibold text-[#00F6C5] hover:text-[#1FFAD0] transition-colors cursor-pointer"
                      >
                        Select
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Estimate Clarification */}
        <div className="gd-ambient-cta border border-[#16404A] rounded-2xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-8 space-y-2">
            <h2 className="text-lg font-semibold text-[#F4F7FA]">
              Need a combined quotation or custom scope?
            </h2>
            <p className="text-sm text-[#AABBC7] leading-relaxed">
              Use our Request a Quote page to combine multiple services, enter quantities, see an instant working estimate, and export an A4 PDF with a unique reference number. Online payments are not active on this site—final terms are confirmed directly with the owner.
            </p>
          </div>
          <div className="md:col-span-4 md:text-right">
            <button
              type="button"
              onClick={() => onNavigate('quote')}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              Build a Quote
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
