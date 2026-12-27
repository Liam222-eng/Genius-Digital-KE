import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, Download, Minus, Plus, Printer, Search, Trash2 } from 'lucide-react';
import {
  SERVICE_CATEGORIES,
  type PageRoute,
  type PricingPackageRecord,
  type QuoteRecord,
  type SelectedServiceLine,
  type ServiceItem,
  type SiteSettings,
} from '../types/models';
import { formatPackageBillingInterval, formatPackagePriceDisplay } from '../lib/pricingRepository';
import { getServiceImage } from '../data/defaults';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  computeQuoteTotals,
  formatDate,
  formatKes,
  formatServicePriceLabel,
  isValidSafeUrl,
  makeReferenceId,
} from '../lib/format';
import { downloadQuotationPdf } from '../lib/pdf';
import { submitQuoteRequest } from '../lib/repository';
import { BrandedMedia } from '../components/BrandedMedia';
import { DocumentLetterhead } from '../components/DocumentLetterhead';

interface QuotePageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  preselectedServiceId: string | null;
  preselectedPackage?: PricingPackageRecord | null;
  onClearPreselect: () => void;
  onNavigate: (route: PageRoute) => void;
}

export function QuotePage({
  settings,
  services,
  preselectedServiceId,
  preselectedPackage,
  onClearPreselect,
  onNavigate,
}: QuotePageProps) {
  const [selectedQuantities, setSelectedQuantities] = useState<Record<string, number>>({});
  const [serviceSearch, setServiceSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [fullName, setFullName] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [projectType, setProjectType] = useState('Business / SME');
  const [description, setDescription] = useState('');
  const [estimatedBudget, setEstimatedBudget] = useState('');
  const [referenceLink, setReferenceLink] = useState('');
  const [preferredContact, setPreferredContact] = useState<'WhatsApp' | 'Email' | 'Phone'>('WhatsApp');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedQuote, setConfirmedQuote] = useState<QuoteRecord | null>(null);
  const submittingRef = useRef(false);
  const lastSubmittedHashRef = useRef<string | null>(null);

  const categories = useMemo(() => {
    const present = new Set(services.map((s) => s.category));
    const ordered = SERVICE_CATEGORIES.filter((c) => present.has(c));
    const extra = Array.from(present).filter(
      (c) => !SERVICE_CATEGORIES.includes(c as (typeof SERVICE_CATEGORIES)[number]),
    );
    return ['All', ...ordered, ...extra];
  }, [services]);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return services.filter((s) => {
      if (s.archived) return false;
      const okCat = activeCategory === 'All' || s.category === activeCategory;
      if (!okCat) return false;
      if (!q) return true;
      return `${s.title} ${s.category} ${s.shortSummary}`.toLowerCase().includes(q);
    });
  }, [services, activeCategory, serviceSearch]);

  useEffect(() => {
    if (preselectedServiceId || preselectedPackage) {
      if (preselectedServiceId) {
        setSelectedQuantities((prev) => ({
          ...prev,
          [preselectedServiceId]: prev[preselectedServiceId] || 1,
        }));
      }
      if (preselectedPackage) {
        const showPrices = settings.showPricingPublic !== false;
        const priceLabel = formatPackagePriceDisplay(preselectedPackage, showPrices);
        const interval = formatPackageBillingInterval(preselectedPackage);
        setProjectTitle((prev) => prev || `Package Enquiry: ${preselectedPackage.name}`);
        setAdditionalNotes((prev) => {
          const line = `Selected Pricing Package: ${preselectedPackage.name} (${priceLabel} · ${interval})`;
          return prev.includes(preselectedPackage.name) ? prev : prev ? `${prev}\n${line}` : line;
        });
      }
      onClearPreselect();
    }
  }, [preselectedServiceId, preselectedPackage, settings.showPricingPublic, onClearPreselect]);

  const selectedLines: SelectedServiceLine[] = useMemo(() => {
    return services
      .filter((s) => (selectedQuantities[s.id] || 0) > 0)
      .map((s) => {
        const qty = Math.min(50, Math.max(1, selectedQuantities[s.id] || 1));
        const unit = Math.round(s.startingPriceKes);
        return {
          serviceId: s.id,
          title: s.title,
          unitLabel: s.unitLabel,
          unitPriceKes: unit,
          quantity: qty,
          lineAmountKes: unit * qty,
        };
      });
  }, [services, selectedQuantities]);

  const totals = useMemo(
    () => computeQuoteTotals(selectedLines, settings.taxRatePct),
    [selectedLines, settings.taxRatePct],
  );

  const toggleService = (id: string) => {
    setSelectedQuantities((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = 1;
      return next;
    });
  };

  const adjustQty = (id: string, delta: number) => {
    setSelectedQuantities((prev) => {
      const current = prev[id] || 1;
      const updated = current + delta;
      const next = { ...prev };
      if (updated <= 0) delete next[id];
      else next[id] = Math.min(50, updated);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setErrorMsg('');

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (phone.trim().length < 6) {
      setErrorMsg('Please enter a valid phone or WhatsApp number.');
      return;
    }
    if (selectedLines.length === 0) {
      setErrorMsg('Please select at least one service to include in your quotation estimate.');
      return;
    }
    if (description.trim().length < 10) {
      setErrorMsg('Please describe your project (at least 10 characters).');
      return;
    }
    if (referenceLink.trim() && !isValidSafeUrl(referenceLink.trim())) {
      setErrorMsg('Please provide a valid http:// or https:// reference link.');
      return;
    }
    if (!privacyAccepted) {
      setErrorMsg('Please agree to the privacy notice before submitting your request.');
      return;
    }

    const submissionFingerprint = JSON.stringify({
      email: email.trim().toLowerCase(),
      items: selectedLines.map((l) => `${l.serviceId}:${l.quantity}`),
      description: description.trim(),
    });
    if (lastSubmittedHashRef.current === submissionFingerprint) {
      setErrorMsg('This quotation request was already submitted. Edit your selection or start a new quote.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      // Confirm calculation against Express server endpoint
      let serverLines = selectedLines;
      let serverTotals = totals;
      try {
        const calcRes = await fetch('/api/quotes/calculate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: selectedLines.map((l) => ({
              serviceId: l.serviceId,
              title: l.title,
              unitLabel: l.unitLabel,
              unitPriceKes: l.unitPriceKes,
              quantity: l.quantity,
            })),
            taxRatePct: settings.taxRatePct,
          }),
        });
        if (calcRes.ok) {
          const data = await calcRes.json();
          serverLines = data.lines;
          serverTotals = {
            subtotalKes: data.subtotalKes,
            discountKes: 0,
            taxRatePct: data.taxRatePct,
            taxAmountKes: data.taxAmountKes,
            totalKes: data.totalKes,
          };
        }
      } catch {
        // Fallback to identical client-side integer calculation if API unreachable
      }

      const referenceId = makeReferenceId('GD');
      await submitQuoteRequest({
        referenceId,
        fullName,
        organisation,
        email,
        phone,
        projectTitle,
        projectType,
        description,
        estimatedBudget,
        referenceLink,
        preferredContact,
        additionalNotes,
        selectedServices: serverLines,
        subtotalKes: serverTotals.subtotalKes,
        taxRatePct: serverTotals.taxRatePct,
        taxAmountKes: serverTotals.taxAmountKes,
        totalKes: serverTotals.totalKes,
        validityDays: settings.quoteValidityDays,
        privacyAccepted: true,
      });

      const nowIso = new Date().toISOString();
      const record: QuoteRecord = {
        id: referenceId,
        referenceId,
        fullName: fullName.trim(),
        organisation: organisation.trim() || undefined,
        email: email.trim(),
        phone: phone.trim(),
        projectTitle: projectTitle.trim() || undefined,
        projectType,
        description: description.trim(),
        estimatedBudget: estimatedBudget.trim() || undefined,
        referenceLink: referenceLink.trim() || undefined,
        preferredContact,
        additionalNotes: additionalNotes.trim() || undefined,
        selectedServices: serverLines,
        currency: 'KES',
        subtotalKes: serverTotals.subtotalKes,
        taxRatePct: serverTotals.taxRatePct,
        taxAmountKes: serverTotals.taxAmountKes,
        totalKes: serverTotals.totalKes,
        validityDays: settings.quoteValidityDays,
        status: 'New',
        privacyAccepted: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      lastSubmittedHashRef.current = submissionFingerprint;
      setConfirmedQuote(record);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrorMsg(
        `Unable to submit your quotation request right now. Please try again or reach us at ${settings.email} or WhatsApp ${settings.whatsappDisplay}.`,
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (confirmedQuote) {
    const shareText = `Hello Genius Digital, I just submitted quotation request ${confirmedQuote.referenceId} (${confirmedQuote.projectTitle || 'New Project'}) with working estimate ${formatKes(confirmedQuote.totalKes)}.`;
    const issuedIso = confirmedQuote.createdAt || new Date().toISOString();
    const validUntilIso = new Date(
      new Date(issuedIso).getTime() + (confirmedQuote.validityDays || 30) * 86_400_000,
    ).toISOString();

    return (
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-12 space-y-6">
        <div className="gd-dark-surface bg-[#091929] border border-[#16404A] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 no-print">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#00F6C5] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-white">Quotation request saved</p>
              <p className="text-xs text-[#AABBC7] mt-0.5">
                Reference <span className="font-mono text-[#00F6C5]">{confirmedQuote.referenceId}</span> · Preview below matches your printable A4 PDF.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => downloadQuotationPdf(confirmedQuote, settings)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs gd-btn-primary cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Download A4 PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs gd-btn-secondary-dark cursor-pointer"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              Print
            </button>
          </div>
        </div>

        <DocumentLetterhead
          title="QUOTATION"
          reference={confirmedQuote.referenceId}
          statusLabel={confirmedQuote.status}
          settings={settings}
        >
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-[#EEF6F8] border border-[#CADBE2] rounded-xl p-4">
              <div>
                <p className="text-[10px] font-medium text-[#4E6472] uppercase">Issue Date</p>
                <p className="font-semibold text-[#091929] mt-0.5">{formatDate(issuedIso)}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-[#4E6472] uppercase">Valid Until</p>
                <p className="font-semibold text-[#091929] mt-0.5">{formatDate(validUntilIso)}</p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-[#4E6472] uppercase">Currency</p>
                <p className="font-semibold text-[#091929] mt-0.5">KES (Estimate)</p>
              </div>
              <div className="sm:text-right">
                <p className="text-[10px] font-medium text-[#4E6472] uppercase">Estimated Total</p>
                <p className="font-bold text-[#091929] tabular-nums mt-0.5">
                  {formatKes(confirmedQuote.totalKes)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <p className="text-[10px] font-bold text-[#00A68F] uppercase mb-1">Prepared For</p>
                <p className="font-semibold text-[#091929]">{confirmedQuote.fullName}</p>
                {confirmedQuote.organisation && (
                  <p className="text-xs text-[#4E6472]">{confirmedQuote.organisation}</p>
                )}
                <p className="text-xs text-[#4E6472]">{confirmedQuote.email}</p>
                <p className="text-xs text-[#4E6472]">{confirmedQuote.phone}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-[#00A68F] uppercase mb-1">Project</p>
                <p className="font-semibold text-[#091929]">
                  {confirmedQuote.projectTitle || confirmedQuote.projectType || 'Project Estimate'}
                </p>
                <p className="text-xs text-[#4E6472] mt-1 leading-relaxed">
                  {confirmedQuote.description}
                </p>
              </div>
            </div>

            <div className="border border-[#CADBE2] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="bg-[#091929] text-[#F4F7FA] text-xs border-b-2 border-[#00F6C5]">
                      <th className="py-2.5 px-4 font-semibold">Service / Description</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Qty</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Unit (KES)</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CADBE2] bg-white">
                    {confirmedQuote.selectedServices.map((line) => (
                      <tr key={line.serviceId}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#091929]">{line.title}</p>
                          <p className="text-[11px] text-[#4E6472]">{line.unitLabel}</p>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-[#091929]">{line.quantity}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-[#4E6472]">
                          {Math.round(line.unitPriceKes).toLocaleString('en-KE')}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#091929]">
                          {formatKes(line.lineAmountKes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end">
              <div className="w-full sm:w-72 space-y-1.5 text-sm tabular-nums">
                <div className="flex justify-between text-[#4E6472]">
                  <span>Subtotal</span>
                  <span className="text-[#091929]">{formatKes(confirmedQuote.subtotalKes)}</span>
                </div>
                <div className="flex justify-between text-[#4E6472]">
                  <span>Tax ({confirmedQuote.taxRatePct}%)</span>
                  <span className="text-[#091929]">{formatKes(confirmedQuote.taxAmountKes)}</span>
                </div>
                <div className="flex justify-between items-center px-3 py-2 rounded-lg bg-[#091929] text-[#F4F7FA] font-bold">
                  <span>Estimated Total</span>
                  <span className="text-[#00F6C5]">{formatKes(confirmedQuote.totalKes)}</span>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-[#4E6472] leading-relaxed border-t border-[#CADBE2] pt-4">
              Working estimate only — not an accepted order or invoice until confirmed in writing by {settings.businessName}. Payment instructions are issued upon agreement.
            </p>
          </div>
        </DocumentLetterhead>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 no-print">
          <div className="flex flex-wrap gap-3">
            <a
              href={buildWhatsAppUrl(settings.whatsappDigits, shareText)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 text-xs gd-btn-secondary"
            >
              Share Ref on WhatsApp
            </a>
            <a
              href={buildMailtoUrl(settings.email, `Quotation Request ${confirmedQuote.referenceId}`, shareText)}
              className="px-4 py-2.5 text-xs gd-btn-secondary"
            >
              Email Follow-Up
            </a>
          </div>
          <button
            type="button"
            onClick={() => {
              lastSubmittedHashRef.current = null;
              setConfirmedQuote(null);
              setSelectedQuantities({});
              setProjectTitle('');
              setDescription('');
              setAdditionalNotes('');
            }}
            className="text-xs font-semibold text-[#008975] hover:text-[#091929] underline underline-offset-2 cursor-pointer"
          >
            Start another quote
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-6">
      <section className="gd-ambient-hero border-b border-[#DCE5EE]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-3">
          <p className="text-sm font-semibold text-[#008975]">Request a Quote</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#091929] max-w-3xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Build an itemised <span className="gd-mint-text-glow">KES estimate</span>
          </h1>
          <p className="text-base text-[#475569] leading-relaxed max-w-3xl">
            Select one or more services and share your project brief. Upon submission, you receive a unique reference ID and can download a formatted A4 PDF working estimate immediately.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start" noValidate>
          {/* Left: Service Picker + Details Form */}
          <div className="lg:col-span-7 space-y-8">
            {errorMsg && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-xl px-4 py-3"
              >
                {errorMsg}
              </div>
            )}

            {/* Step 1: Searchable Categorized Service Cards */}
            <section className="bg-[#F4F7FA] border border-[#DCE5EE] rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#091929]">1. Select services *</h2>
                  <p className="text-xs text-[#475569] mt-0.5">
                    Search or filter by category, then add the services you need to your estimate.
                  </p>
                </div>
                <span className="text-xs text-[#00F6C5] font-semibold tabular-nums px-2.5 py-1 rounded-lg bg-[#091929] border border-[#16404A]">
                  {selectedLines.length} selected
                </span>
              </div>

              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Search services (e.g., Website, Logo, SEO, eCitizen, Dashboard)…"
                    className="w-full pl-10 pr-4 py-2.5 text-sm gd-input"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {categories.map((cat) => {
                    const label =
                      cat === 'Software Development and Technology'
                        ? 'Software & Tech'
                        : cat === 'Creative and Brand Design'
                        ? 'Creative & Brand'
                        : cat === 'Data and Digital Solutions'
                        ? 'Data & Digital'
                        : cat === 'Online Cyber and Government Services'
                        ? 'Cyber & Gov'
                        : cat;
                    const active = activeCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveCategory(cat)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#091929] text-white'
                            : 'bg-white border border-[#DCE5EE] text-[#334155] hover:border-[#091929] hover:text-[#091929]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredServices.length === 0 ? (
                <div className="py-10 text-center rounded-xl border border-[#DCE5EE] bg-white text-sm text-[#475569]">
                  No services match your search. Try clearing the search or choosing “All”.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[540px] overflow-y-auto pr-1">
                  {filteredServices.map((service) => {
                    const qty = selectedQuantities[service.id] || 0;
                    const isSelected = qty > 0;
                    return (
                      <div
                        key={service.id}
                        className={`gd-dark-surface rounded-xl border overflow-hidden flex flex-col justify-between transition-colors ${
                          isSelected
                            ? 'border-[#00F6C5] bg-[#091929] ring-1 ring-[#00F6C5]/40'
                            : 'border-[#16404A] bg-[#091929] hover:border-[#00BFA5]'
                        }`}
                      >
                        <div>
                          <BrandedMedia
                            src={getServiceImage(service)}
                            alt={service.title}
                            fallbackLabel={service.title}
                            className="aspect-[16/9] border-b border-[#16404A]"
                          />
                          <div className="p-3.5 space-y-1.5">
                            <p className="text-[11px] text-[#00F6C5] truncate">
                              {service.pricingType || (service.quoteOnly ? 'Custom Quote' : 'Starting From')}
                            </p>
                            <h3 className="text-sm font-semibold text-white leading-snug">
                              {service.title}
                            </h3>
                            <p className="text-xs text-[#AABBC7] line-clamp-2 leading-relaxed">
                              {service.shortSummary}
                            </p>
                          </div>
                        </div>

                        <div className="px-3.5 pb-3.5 pt-2 flex items-center justify-between gap-2 border-t border-[#16404A]/70">
                          <span className="text-xs font-semibold text-white tabular-nums">
                            {formatServicePriceLabel(service, settings.showPricingPublic !== false)}
                          </span>
                          {isSelected ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => adjustQty(service.id, -1)}
                                className="w-7 h-7 rounded-md border border-[#16404A] bg-[#0F2532] flex items-center justify-center text-white hover:border-[#00F6C5] cursor-pointer"
                                aria-label={`Decrease quantity for ${service.title}`}
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-6 text-center text-xs font-semibold text-[#00F6C5] tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => adjustQty(service.id, 1)}
                                className="w-7 h-7 rounded-md border border-[#16404A] bg-[#0F2532] flex items-center justify-center text-white hover:border-[#00F6C5] cursor-pointer"
                                aria-label={`Increase quantity for ${service.title}`}
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleService(service.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#00BFA5] text-[#091929] hover:bg-[#00F6C5] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedLines.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DCE5EE] text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#008975] font-semibold">
                    <Check className="w-3.5 h-3.5" />
                    {selectedLines.length} service{selectedLines.length === 1 ? '' : 's'} in your quote summary
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedQuantities({})}
                    className="text-[#475569] hover:text-[#091929] underline underline-offset-2 cursor-pointer"
                  >
                    Clear selection
                  </button>
                </div>
              )}
            </section>

            {/* Step 2: Customer Details */}
            <section className="bg-[#F4F7FA] border border-[#DCE5EE] rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-semibold text-[#091929]">2. Your details</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155]">Full name *</span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full name"
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155]">
                    Business / organisation (optional)
                  </span>
                  <input
                    type="text"
                    maxLength={140}
                    value={organisation}
                    onChange={(e) => setOrganisation(e.target.value)}
                    placeholder="Company, church, or group"
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155]">Email address *</span>
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155]">Phone / WhatsApp *</span>
                  <input
                    type="tel"
                    required
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+254 7XX XXX XXX"
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  />
                </label>
              </div>
            </section>

            {/* Step 3: Project Brief */}
            <section className="bg-[#F4F7FA] border border-[#DCE5EE] rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-semibold text-[#091929]">3. Project brief</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155]">Project title (optional)</span>
                  <input
                    type="text"
                    maxLength={160}
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                    placeholder="e.g., Company Website & Logo Kit"
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155]">Project type</span>
                  <select
                    value={projectType}
                    onChange={(e) => setProjectType(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  >
                    <option value="Individual">Individual</option>
                    <option value="Startup">Startup</option>
                    <option value="Business / SME">Business / SME</option>
                    <option value="Church / Ministry">Church / Ministry</option>
                    <option value="Non-Profit / Organisation">Non-Profit / Organisation</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#334155]">Project description *</span>
                <textarea
                  rows={4}
                  required
                  maxLength={3000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Outline your goals, deliverables needed, expected pages/items, and target timing..."
                  className="w-full px-3.5 py-2.5 text-sm gd-input resize-y"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155]">
                    Estimated budget (optional)
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    value={estimatedBudget}
                    onChange={(e) => setEstimatedBudget(e.target.value)}
                    placeholder="e.g., KES 60,000 – 90,000"
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155]">Preferred contact method</span>
                  <select
                    value={preferredContact}
                    onChange={(e) =>
                      setPreferredContact(e.target.value as 'WhatsApp' | 'Email' | 'Phone')
                    }
                    className="w-full px-3.5 py-2.5 text-sm gd-input"
                  >
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Email">Email</option>
                    <option value="Phone">Phone</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#334155]">
                  Reference link / inspiration (optional)
                </span>
                <input
                  type="url"
                  maxLength={400}
                  value={referenceLink}
                  onChange={(e) => setReferenceLink(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2.5 text-sm gd-input"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#334155]">
                  Additional requirements (optional)
                </span>
                <textarea
                  rows={2}
                  maxLength={1200}
                  value={additionalNotes}
                  onChange={(e) => setAdditionalNotes(e.target.value)}
                  placeholder="Any specific print specs, hosting preferences, or content deadlines..."
                  className="w-full px-3.5 py-2.5 text-sm gd-input resize-y"
                />
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer pt-2">
                <input
                  type="checkbox"
                  checked={privacyAccepted}
                  onChange={(e) => setPrivacyAccepted(e.target.checked)}
                  className="mt-1 accent-[#00BFA5] w-4 h-4 rounded shrink-0"
                />
                <span className="text-xs text-[#475569] leading-relaxed">
                  I understand that submitted prices are working estimates pending scope confirmation, and I consent to storing these details to prepare my quotation per the{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate('privacy')}
                    className="text-[#008975] font-medium hover:text-[#091929] underline underline-offset-2 cursor-pointer"
                  >
                    Privacy & Data Notice
                  </button>
                  .
                </span>
              </label>
            </section>
          </div>

          {/* Right: Live Estimate Summary */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 gd-ambient-cta gd-dark-surface border border-[#16404A] text-white rounded-2xl p-6 sm:p-7 space-y-6">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-white">Working Estimate Summary</h2>
              <p className="text-xs text-[#00F6C5]">
                Currency: {settings.currency} · Valid {settings.quoteValidityDays} days on issue
              </p>
            </div>

            {selectedLines.length === 0 ? (
              <div className="py-8 border-y border-[#16404A] text-sm text-[#AABBC7]">
                Select at least one service on the left to calculate an itemised KES estimate.
              </div>
            ) : (
              <ul className="divide-y divide-[#16404A] border-y border-[#16404A] text-sm">
                {selectedLines.map((line) => (
                  <li key={line.serviceId} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-white">{line.title}</p>
                      <p className="text-xs text-[#00F6C5]/90 tabular-nums">
                        {line.quantity} × {formatKes(line.unitPriceKes)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-[#F4F7FA] tabular-nums">
                        {formatKes(line.lineAmountKes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleService(line.serviceId)}
                        className="text-[#AABBC7] hover:text-[#00F6C5] p-1 cursor-pointer transition-colors"
                        aria-label={`Remove ${line.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between text-[#AABBC7]">
                <dt>Subtotal</dt>
                <dd className="tabular-nums text-[#F4F7FA]">{formatKes(totals.subtotalKes)}</dd>
              </div>
              <div className="flex items-center justify-between text-[#AABBC7]">
                <dt>Tax ({totals.taxRatePct}% working estimate)</dt>
                <dd className="tabular-nums text-[#F4F7FA]">{formatKes(totals.taxAmountKes)}</dd>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#16404A] text-base font-semibold text-[#F4F7FA]">
                <dt>Estimated Total</dt>
                <dd className="tabular-nums text-[#00F6C5]">{formatKes(totals.totalKes)}</dd>
              </div>
            </dl>

            <p className="text-xs text-[#AABBC7] leading-relaxed">
              Displayed figures are estimates only and final pricing depends on confirmed scope and owner approval. Current working estimate applies {settings.taxRatePct}% tax until applicable tax treatment is confirmed.
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-5 text-sm gd-btn-primary disabled:opacity-55 cursor-pointer"
            >
              {submitting ? 'Submitting Quote Request...' : 'Submit Quotation Request'}
            </button>
          </aside>
        </form>
      </div>
    </div>
  );
}
