import React, { useMemo } from 'react';
import { ArrowRight, Check, Columns2, Minus, Sparkles, Star } from 'lucide-react';
import type { PageRoute, PricingPackageRecord, ServiceItem, SiteSettings } from '../types/models';
import { formatKes } from '../lib/format';
import {
  formatCurrencyAmount,
  formatPackageBillingInterval,
  formatPackagePriceDisplay,
  getEffectiveCurrency,
  getEffectivePricingType,
  getPackageFeatureItems,
  groupPackagesForComparison,
  isPricingPubliclyVisible,
} from '../lib/pricingRepository';

interface PricingPageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  pricingPackages?: PricingPackageRecord[];
  onStartQuoteWithService: (serviceId: string) => void;
  onStartQuoteWithPackage?: (pkg: PricingPackageRecord) => void;
  onNavigate: (route: PageRoute) => void;
}

export function PricingPage({
  settings,
  services,
  pricingPackages = [],
  onStartQuoteWithService,
  onStartQuoteWithPackage,
  onNavigate,
}: PricingPageProps) {
  const showPrices = settings.showPricingPublic !== false;
  const visiblePackages = useMemo(
    () =>
      pricingPackages
        .filter(isPricingPubliclyVisible)
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [pricingPackages],
  );

  // Only show comparison tables when >= 2 published packages share the same service or category
  const comparisonGroups = useMemo(
    () => groupPackagesForComparison(visiblePackages),
    [visiblePackages],
  );

  const handleRequestPackage = (pkg: PricingPackageRecord) => {
    if (onStartQuoteWithPackage) {
      onStartQuoteWithPackage(pkg);
      return;
    }
    if (pkg.serviceId) {
      onStartQuoteWithService(pkg.serviceId);
      return;
    }
    onNavigate('quote');
  };

  return (
    <div className="bg-white pb-16">
      <section className="gd-ambient-hero border-b border-[#DCE5EE]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-4">
          <p className="text-sm font-semibold text-[#008975]">Pricing &amp; Estimate Guide</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#091929] max-w-3xl"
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
          <p className="text-base text-[#475569] leading-relaxed max-w-3xl">
            {showPrices ? (
              <>
                All figures below are dynamic working estimates managed directly by Genius Digital. Current estimate uses{' '}
                <strong className="font-semibold text-[#091929] tabular-nums">{settings.taxRatePct}% tax</strong> until applicable tax treatment is confirmed. Final pricing depends on confirmed project scope.
              </>
            ) : (
              'Every project is quoted based on confirmed requirements, deliverables, and timeline. Request a free itemised quotation online.'
            )}
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 space-y-14">
        {/* Live Published Pricing Packages */}
        {visiblePackages.length > 0 && (
          <section className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-[#091929]">Packages</h2>
              <p className="text-sm text-[#475569] mt-1">
                Structured bundles managed directly from our catalog.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {visiblePackages.map((pkg) => {
                const type = getEffectivePricingType(pkg);
                const currency = getEffectiveCurrency(pkg);
                const featureItems = getPackageFeatureItems(pkg);
                const isQuoteOnly = !showPrices || type === 'Custom Quote' || pkg.quoteOnly;
                const hasRefPrice =
                  showPrices &&
                  !isQuoteOnly &&
                  type !== 'Free' &&
                  typeof pkg.originalPrice === 'number' &&
                  pkg.originalPrice > 0;

                return (
                  <div
                    key={pkg.id}
                    className={`gd-dark-surface rounded-2xl border bg-[#091929] p-6 flex flex-col justify-between gap-6 shadow-xl shadow-[#091929]/12 ${
                      pkg.featured || pkg.popular
                        ? 'border-[#00F6C5] ring-1 ring-[#00F6C5]/40'
                        : 'border-[#16404A]'
                    }`}
                  >
                    <div className="space-y-4">
                      {pkg.imageUrl && (
                        <img
                          src={pkg.imageUrl}
                          alt={pkg.name}
                          className="w-full h-40 object-cover rounded-xl border border-[#16404A] bg-[#0F2532]"
                        />
                      )}

                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-[#00F6C5]">
                              {pkg.serviceTitle || pkg.category}
                            </p>
                            {pkg.popular && (
                              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#00F6C5] text-[#091929]">
                                <Sparkles className="w-2.5 h-2.5" />
                                Popular
                              </span>
                            )}
                            {pkg.customLabel && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[#00F6C5]/40 text-[#00F6C5]">
                                {pkg.customLabel}
                              </span>
                            )}
                          </div>
                          <h3 className="text-xl font-bold text-white">{pkg.name}</h3>
                        </div>
                        {pkg.featured && (
                          <Star className="w-5 h-5 text-[#00F6C5] shrink-0 fill-[#00F6C5]" />
                        )}
                      </div>

                      <div>
                        <div className="flex items-baseline gap-2.5 flex-wrap">
                          <p className="text-3xl font-extrabold text-white tabular-nums">
                            {formatPackagePriceDisplay(pkg, showPrices)}
                          </p>
                          {hasRefPrice && (
                            <span className="text-sm text-[#AABBC7] line-through tabular-nums">
                              {formatCurrencyAmount(pkg.originalPrice!, currency)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#AABBC7] mt-1">
                          {formatPackageBillingInterval(pkg)}
                        </p>
                        {pkg.pricingNotes && (
                          <p className="text-[11px] text-[#AABBC7]/85 mt-1">{pkg.pricingNotes}</p>
                        )}
                        {pkg.taxNote && (
                          <p className="text-[11px] text-[#00F6C5] mt-1">{pkg.taxNote}</p>
                        )}
                      </div>

                      <p className="text-sm text-[#AABBC7] leading-relaxed">
                        {pkg.shortDescription || pkg.description}
                      </p>

                      {featureItems.length > 0 && (
                        <ul className="space-y-2 pt-3 border-t border-[#16404A] text-sm">
                          {featureItems.map((feat, idx) => (
                            <li
                              key={`${feat.text}-${idx}`}
                              className={`flex items-start gap-2 ${
                                feat.included ? 'text-[#AABBC7]' : 'text-[#AABBC7]/50'
                              }`}
                            >
                              {feat.included ? (
                                <Check className="w-4 h-4 text-[#00F6C5] shrink-0 mt-0.5" />
                              ) : (
                                <Minus className="w-4 h-4 text-[#AABBC7]/45 shrink-0 mt-0.5" />
                              )}
                              <span>
                                <span className={feat.included ? '' : 'line-through'}>
                                  {feat.text}
                                </span>
                                {feat.note && (
                                  <span className="block text-[11px] text-[#AABBC7]/75 no-underline mt-0.5">
                                    {feat.note}
                                  </span>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRequestPackage(pkg)}
                      className={`w-full py-2.5 text-sm cursor-pointer ${
                        pkg.featured || pkg.popular ? 'gd-btn-primary' : 'gd-btn-secondary-dark'
                      }`}
                    >
                      {isQuoteOnly ? 'Request a Quote' : 'Request This Package'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Per-Service / Per-Category Package Comparisons (ONLY when >= 2 packages share a group) */}
        {comparisonGroups.length > 0 && (
          <section className="space-y-6">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#008975]">
                <Columns2 className="w-3.5 h-3.5" />
                Compare Plans
              </p>
              <h2 className="text-2xl font-bold text-[#091929] mt-1">Side-by-Side Comparison</h2>
              <p className="text-sm text-[#475569] mt-1">
                Compare deliverables across packages within the same service or category.
              </p>
            </div>

            {comparisonGroups.map((group) => (
              <div
                key={group.key}
                className="gd-dark-surface bg-[#091929] border border-[#16404A] rounded-2xl overflow-hidden shadow-lg shadow-[#091929]/10"
              >
                <div className="px-5 py-4 border-b border-[#16404A] bg-[#0F2532]">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#00F6C5]">
                    {group.groupType === 'service' ? 'Service' : 'Category'}
                  </p>
                  <h3 className="text-lg font-bold text-white mt-0.5">{group.title}</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#16404A] bg-[#0F2532]/70">
                        <th className="py-3.5 px-5 text-xs font-semibold text-[#AABBC7] min-w-[210px]">
                          Deliverable
                        </th>
                        {group.packages.map((pkg) => (
                          <th key={pkg.id} className="py-3.5 px-5 min-w-[175px] align-top">
                            <p className="font-bold text-white">{pkg.name}</p>
                            <p className="text-xs font-semibold text-[#00F6C5] tabular-nums mt-0.5">
                              {formatPackagePriceDisplay(pkg, showPrices)}
                            </p>
                            <p className="text-[11px] font-normal text-[#AABBC7]">
                              {formatPackageBillingInterval(pkg)}
                            </p>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#16404A]">
                      {group.featureLabels.map((label) => (
                        <tr key={label} className="hover:bg-[#0F2532]/60 transition-colors">
                          <td className="py-3 px-5 text-xs text-white">{label}</td>
                          {group.packages.map((pkg) => {
                            const match = getPackageFeatureItems(pkg).find(
                              (f) => f.text.trim().toLowerCase() === label.toLowerCase(),
                            );
                            return (
                              <td key={`${pkg.id}-${label}`} className="py-3 px-5 text-xs">
                                {match ? (
                                  match.included ? (
                                    <span className="inline-flex items-start gap-1.5 text-[#00F6C5]">
                                      <Check className="w-4 h-4 shrink-0 mt-0.5" />
                                      <span className="text-[#AABBC7]">
                                        {match.note || 'Included'}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-start gap-1.5 text-[#AABBC7]/55">
                                      <Minus className="w-4 h-4 shrink-0 mt-0.5" />
                                      <span>{match.note || 'Not included'}</span>
                                    </span>
                                  )
                                ) : (
                                  <span className="text-[#AABBC7]/35">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      <tr>
                        <td className="py-3 px-5" />
                        {group.packages.map((pkg) => (
                          <td key={`${pkg.id}-cta`} className="py-3 px-5">
                            <button
                              type="button"
                              onClick={() => handleRequestPackage(pkg)}
                              className="text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
                            >
                              {!showPrices || pkg.quoteOnly ? 'Request Quote' : 'Select Package'} →
                            </button>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Dynamic Service Estimate Table */}
        <div className="gd-dark-surface bg-[#091929] border border-[#16404A] rounded-2xl overflow-hidden shadow-lg shadow-[#091929]/10">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0F2532] border-b border-[#16404A] text-xs font-semibold text-[#00F6C5]">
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
                  <tr key={service.id} className="hover:bg-[#0F2532]/70 transition-colors">
                    <td className="py-4 px-5 align-top">
                      <p className="font-semibold text-white">{service.title}</p>
                      <p className="text-xs text-[#AABBC7] mt-0.5">{service.unitLabel}</p>
                    </td>
                    <td className="py-4 px-5 align-top text-[#00F6C5] whitespace-nowrap">
                      {service.category}
                    </td>
                    <td className="py-4 px-5 align-top text-xs text-[#AABBC7] max-w-sm leading-relaxed">
                      {service.scopeNote || service.shortSummary}
                    </td>
                    <td className="py-4 px-5 align-top text-right font-semibold tabular-nums whitespace-nowrap">
                      {!showPrices || service.quoteOnly ? (
                        <span className="text-[#00F6C5] text-xs">Quote Only</span>
                      ) : (
                        <span className="text-white">{formatKes(service.startingPriceKes)}</span>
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
        <div className="gd-dark-surface gd-ambient-cta border border-[#16404A] rounded-2xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center shadow-xl shadow-[#091929]/12">
          <div className="md:col-span-8 space-y-2">
            <h2 className="text-lg font-semibold text-white">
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
