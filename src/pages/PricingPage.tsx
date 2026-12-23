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
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-12">
      <div className="max-w-3xl space-y-4">
        <p className="text-sm font-medium text-[#2FA084]">Pricing & Estimate Guide</p>
        <h1
          className="font-semibold tracking-tight leading-[1.1] text-[#1F6F5F]"
          style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3.2rem)' }}
        >
          Transparent starting guides in {settings.currency}
        </h1>
        <p className="text-base text-[#475C57] leading-relaxed">
          All figures below are starting working estimates editable by the site administrator. Current working estimate uses <strong className="font-semibold text-[#1F6F5F] tabular-nums">{settings.taxRatePct}% tax</strong> until applicable tax treatment is confirmed by the owner. Final pricing depends on confirmed project scope.
        </p>
      </div>

      {/* Pricing Table */}
      <div className="bg-white border border-[#DADADA] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#EEEEEE]/70 border-b border-[#DADADA] text-xs font-semibold text-[#1F6F5F]">
                <th className="py-3.5 px-5">Service</th>
                <th className="py-3.5 px-5">Category</th>
                <th className="py-3.5 px-5">Scope Note</th>
                <th className="py-3.5 px-5 text-right whitespace-nowrap">Guide From (KES)</th>
                <th className="py-3.5 px-5 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEEEE] text-sm">
              {services.map((service) => (
                <tr key={service.id} className="hover:bg-[#F5F5F5] transition-colors">
                  <td className="py-4 px-5 align-top">
                    <p className="font-semibold text-[#1F6F5F]">{service.title}</p>
                    <p className="text-xs text-[#475C57] mt-0.5">{service.unitLabel}</p>
                  </td>
                  <td className="py-4 px-5 align-top text-[#475C57] whitespace-nowrap">
                    {service.category}
                  </td>
                  <td className="py-4 px-5 align-top text-xs text-[#475C57] max-w-sm leading-relaxed">
                    {service.scopeNote || service.shortSummary}
                  </td>
                  <td className="py-4 px-5 align-top text-right font-semibold text-[#1F6F5F] tabular-nums whitespace-nowrap">
                    {formatKes(service.startingPriceKes)}
                  </td>
                  <td className="py-4 px-5 align-top text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onStartQuoteWithService(service.id)}
                      className="text-sm font-medium text-[#2FA084] hover:text-[#1F6F5F] transition-colors cursor-pointer"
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
      <div className="bg-[#EEEEEE]/70 border border-[#DADADA] rounded-xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-8 space-y-2">
          <h2 className="text-lg font-semibold text-[#1F6F5F]">
            Need a combined quotation or custom scope?
          </h2>
          <p className="text-sm text-[#475C57] leading-relaxed">
            Use our Request a Quote page to combine multiple services, enter quantities, see an instant working estimate, and export an A4 PDF with a unique reference number. Online payments are not active on this site—final terms are confirmed directly with the owner.
          </p>
        </div>
        <div className="md:col-span-4 md:text-right">
          <button
            type="button"
            onClick={() => onNavigate('quote')}
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1F6F5F] hover:bg-[#165548] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Build a Quote
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
