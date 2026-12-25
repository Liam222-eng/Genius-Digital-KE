import React from 'react';
import { ArrowRight, Check, Star } from 'lucide-react';
import type { PageRoute, PricingPackageRecord, ServiceItem, SiteSettings } from '../types/models';
import { formatKes } from '../lib/format';

interface PricingPageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  pricingPackages?: PricingPackageRecord[];
  onStartQuoteWithService: (serviceId: string) => void;
  onNavigate: (route: PageRoute) => void;
}

export function PricingPage({
  settings,
  services,
  pricingPackages = [],
  onStartQuoteWithService,
  onNavigate,
}: PricingPageProps) {
  const showPrices = settings.showPricingPublic !== false;
  const activePackages = pricingPackages.filter((p) => p.active);

  return (
    <div className="space-y-12 pb-6">
      <section className="gd-ambient-hero border-b border-[#16404A]/60">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-sm font-medium text-[#00F6C5]">Pricing &amp; Estimate Guide</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#F4F7FA] max-w-3xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            {showPrices ? (
              <>
                Transparent starting guides in <span className="gd-mint-text-glow">{settings.currency}</span>
              </>
            ) : (
              <>
                Tailored quotations built around <span className="gd-mint-text-glow">your scope</span>
              </>
            )}
          </h1>
          <p className="text-base text-[#AABBC7] leading-relaxed max-w-3xl">
            {showPrices ? (
              <>
                All figures below are dynamic working estimates managed directly by Genius Digital. Current estimate uses{' '}
                <strong className="font-semibold text-[#F4F7FA] tabular-nums">{settings.taxRatePct}% tax</strong> until applicable tax treatment is confirmed. Final pricing depends on confirmed project scope.
              </>
            ) : (
              'Every project is quoted based on confirmed requirements, deliverables, and timeline. Request a free itemised quotation online.'
            )}
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-12">
        {/* CMS-Managed Featured Pricing Packages */}
        {activePackages.length > 0 && (
          <section className="space-y-5">
            <div>
              <h2 className="text-2xl font-bold text-[#F4F7FA]">Packages</h2>
              <p className="text-sm text-[#AABBC7] mt-1">Structured bundles managed from our catalog.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {activePackages.map((pkg) => (
                <div
                  key={pkg.id}
                  className={`rounded-2xl border bg-[#0F2532] p-6 flex flex-col justify-between gap-6 ${
                    pkg.featured ? 'border-[#00F6C5] shadow-[0_0_32px_-14px_rgba(0,246,197,0.35)]' : 'border-[#16404A]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#00F6C5]">{pkg.category}</p>
                        <h3 className="text-xl font-bold text-[#F4F7FA] mt-1">{pkg.name}</h3>
                      </div>
                      {pkg.featured && <Star className="w-5 h-5 text-[#00F6C5] shrink-0 fill-[#00F6C5]" />}
                    </div>
                    <div>
                      <p className="text-3xl font-extrabold text-[#F4F7FA] tabular-nums">
                        {!showPrices || pkg.quoteOnly ? 'Request Quote' : formatKes(pkg.priceKes)}
                      </p>
                      <p className="text-xs text-[#AABBC7] mt-1">{pkg.billingLabel}</p>
                    </div>
                    <p className="text-sm text-[#AABBC7] leading-relaxed">{pkg.description}</p>
                    {pkg.features.length > 0 && (
                      <ul className="space-y-2 pt-3 border-t border-[#16404A] text-sm text-[#AABBC7]">
                        {pkg.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check className="w-4 h-4 text-[#00F6C5] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('quote')}
                    className={`w-full py-2.5 text-sm cursor-pointer ${
                      pkg.featured ? 'gd-btn-primary' : 'gd-btn-secondary'
                    }`}
                  >
                    Request This Package
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Dynamic Service Estimate Table */}
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#091929]/70 border-b border-[#16404A] text-xs font-semibold text-[#00F6C5]">
                  <th className="py-3.5 px-5">Service</th>
                  <th className="py-3.5 px-5">Category</th>
                  <th className="py-3.5 px-5">Scope Note</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">
                    {showPrices ? `Guide From (${settings.currency})` : 'Pricing'}
                  </th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#16404A] text-sm">
                {services.map((service) => (
                  <tr key={service.id} className="hover:bg-[#16404A]/60 transition-colors">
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
                    <td className="py-4 px-5 align-top text-right font-semibold tabular-nums whitespace-nowrap">
                      {!showPrices || service.quoteOnly ? (
                        <span className="text-[#00F6C5] text-xs">Quote Only</span>
                      ) : (
                        <span className="text-[#F4F7FA]">{formatKes(service.startingPriceKes)}</span>
                      )}
                    </td>
                    <td className="py-4 px-5 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onStartQuoteWithService(service.id)}
                        className="text-sm font-semibold text-[#00F6C5] hover:text-[#00BFA5] transition-colors cursor-pointer"
                      >
                        {!showPrices || service.quoteOnly ? 'Request Quote' : 'Select'}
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
