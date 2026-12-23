import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Minus, Plus, Trash2 } from 'lucide-react';
import type {
  PageRoute,
  QuoteRecord,
  SelectedServiceLine,
  ServiceItem,
  SiteSettings,
} from '../types/models';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  computeQuoteTotals,
  formatKes,
  isValidSafeUrl,
  makeReferenceId,
} from '../lib/format';
import { downloadQuotationPdf } from '../lib/pdf';
import { submitQuoteRequest } from '../lib/repository';

interface QuotePageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  preselectedServiceId: string | null;
  onClearPreselect: () => void;
  onNavigate: (route: PageRoute) => void;
}

export function QuotePage({
  settings,
  services,
  preselectedServiceId,
  onClearPreselect,
  onNavigate,
}: QuotePageProps) {
  const [selectedQuantities, setSelectedQuantities] = useState<Record<string, number>>({});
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

  useEffect(() => {
    if (preselectedServiceId) {
      setSelectedQuantities((prev) => ({
        ...prev,
        [preselectedServiceId]: prev[preselectedServiceId] || 1,
      }));
      onClearPreselect();
    }
  }, [preselectedServiceId, onClearPreselect]);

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
      setConfirmedQuote(record);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrorMsg(
        `Unable to submit your quotation request right now. Please try again or reach us at ${settings.email} or WhatsApp ${settings.whatsappDisplay}.`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedQuote) {
    const shareText = `Hello Genius Digital, I just submitted quotation request ${confirmedQuote.referenceId} (${confirmedQuote.projectTitle || 'New Project'}) with working estimate ${formatKes(confirmedQuote.totalKes)}.`;
    return (
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-16 space-y-8">
        <div className="bg-white border border-[#DADADA] rounded-2xl p-7 sm:p-10 space-y-6">
          <div className="flex items-start gap-4">
            <CheckCircle2 className="w-8 h-8 text-[#2FA084] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-[#2FA084]">Quotation Request Stored</p>
              <h1 className="text-2xl sm:text-3xl font-semibold text-[#1F6F5F] mt-1">
                Reference {confirmedQuote.referenceId}
              </h1>
              <p className="text-sm text-[#475C57] mt-2 leading-relaxed">
                Thank you, {confirmedQuote.fullName}. Your request has been saved with status <strong className="text-[#1F6F5F]">New</strong>. You can download your formatted A4 working estimate PDF below. Please note that this estimate is not an accepted order or invoice until confirmed in writing by {settings.businessName}.
              </p>
            </div>
          </div>

          <div className="bg-[#EEEEEE]/70 border border-[#DADADA] rounded-xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-xs text-[#475C57]">Reference ID</p>
              <p className="font-mono font-medium text-[#1F6F5F] mt-0.5">{confirmedQuote.referenceId}</p>
            </div>
            <div>
              <p className="text-xs text-[#475C57]">Services</p>
              <p className="font-semibold text-[#1F6F5F] tabular-nums mt-0.5">
                {confirmedQuote.selectedServices.length} selected
              </p>
            </div>
            <div>
              <p className="text-xs text-[#475C57]">Tax Rate</p>
              <p className="font-semibold text-[#1F6F5F] tabular-nums mt-0.5">
                {confirmedQuote.taxRatePct}%
              </p>
            </div>
            <div>
              <p className="text-xs text-[#475C57]">Working Estimate</p>
              <p className="font-semibold text-[#1F6F5F] tabular-nums mt-0.5">
                {formatKes(confirmedQuote.totalKes)}
              </p>
            </div>
          </div>

          <div className="border border-[#DADADA] rounded-xl overflow-hidden">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#F5F5F5] border-b border-[#DADADA] text-xs font-semibold text-[#1F6F5F]">
                  <th className="py-3 px-4">Service</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Unit (KES)</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEEEEE]">
                {confirmedQuote.selectedServices.map((line) => (
                  <tr key={line.serviceId}>
                    <td className="py-3 px-4 font-medium text-[#1F6F5F]">{line.title}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#475C57]">{line.quantity}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#475C57]">
                      {Math.round(line.unitPriceKes).toLocaleString('en-KE')}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium text-[#1F6F5F]">
                      {formatKes(line.lineAmountKes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => downloadQuotationPdf(confirmedQuote, settings)}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1F6F5F] hover:bg-[#165548] rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Download Quotation PDF (A4)
            </button>
            <a
              href={buildWhatsAppUrl(settings.whatsappDigits, shareText)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-3 text-sm font-medium text-[#1F6F5F] bg-[#EEEEEE] hover:bg-[#6FCF97]/60 rounded-lg transition-colors"
            >
              Share Ref on WhatsApp
            </a>
            <a
              href={buildMailtoUrl(settings.email, `Quotation Request ${confirmedQuote.referenceId}`, shareText)}
              className="px-5 py-3 text-sm font-medium text-[#1F6F5F] border border-[#DADADA] hover:bg-[#F5F5F5] rounded-lg transition-colors"
            >
              Email Follow-Up
            </a>
          </div>

          <div className="pt-4 border-t border-[#EEEEEE] flex flex-wrap items-center justify-between gap-4 text-xs text-[#475C57]">
            <span>Next step: Our team reviews your scope and sends a confirmed quotation via {confirmedQuote.preferredContact}.</span>
            <button
              type="button"
              onClick={() => {
                setConfirmedQuote(null);
                setSelectedQuantities({});
                setProjectTitle('');
                setDescription('');
                setAdditionalNotes('');
              }}
              className="font-medium text-[#2FA084] hover:text-[#1F6F5F] underline underline-offset-2 cursor-pointer"
            >
              Start another quote
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-10">
      <div className="max-w-3xl space-y-3">
        <p className="text-sm font-medium text-[#2FA084]">Request a Quote</p>
        <h1
          className="font-semibold tracking-tight leading-[1.1] text-[#1F6F5F]"
          style={{ fontSize: 'clamp(2.1rem, 3.8vw, 3.2rem)' }}
        >
          Build an itemised KES estimate
        </h1>
        <p className="text-base text-[#475C57] leading-relaxed">
          Select one or more services and share your project brief. Upon submission, you receive a unique reference ID and can download a formatted A4 PDF working estimate immediately.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start" noValidate>
        {/* Left: Service Picker + Details Form */}
        <div className="lg:col-span-7 space-y-8">
          {errorMsg && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3"
            >
              {errorMsg}
            </div>
          )}

          {/* Step 1: Services */}
          <section className="bg-white border border-[#DADADA] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-[#1F6F5F]">1. Select services *</h2>
              <span className="text-xs text-[#475C57] tabular-nums">
                {selectedLines.length} selected
              </span>
            </div>

            <div className="divide-y divide-[#EEEEEE] border-t border-b border-[#EEEEEE]">
              {services.map((service) => {
                const qty = selectedQuantities[service.id] || 0;
                const isSelected = qty > 0;
                return (
                  <div
                    key={service.id}
                    className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isSelected ? 'bg-[#EEEEEE]/35 -mx-3 px-3 rounded-lg' : ''
                    }`}
                  >
                    <label className="flex items-start gap-3 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleService(service.id)}
                        className="mt-1 accent-[#1F6F5F] w-4 h-4 rounded shrink-0"
                      />
                      <div>
                        <p className="text-sm font-medium text-[#1F6F5F]">{service.title}</p>
                        <p className="text-xs text-[#475C57]">
                          {formatKes(service.startingPriceKes)} · {service.unitLabel}
                        </p>
                      </div>
                    </label>

                    {isSelected && (
                      <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                        <button
                          type="button"
                          onClick={() => adjustQty(service.id, -1)}
                          className="w-8 h-8 rounded-md border border-[#DADADA] bg-white flex items-center justify-center text-[#1F6F5F] hover:bg-[#EEEEEE] cursor-pointer"
                          aria-label={`Decrease quantity for ${service.title}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-sm font-medium tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustQty(service.id, 1)}
                          className="w-8 h-8 rounded-md border border-[#DADADA] bg-white flex items-center justify-center text-[#1F6F5F] hover:bg-[#EEEEEE] cursor-pointer"
                          aria-label={`Increase quantity for ${service.title}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Step 2: Customer Details */}
          <section className="bg-white border border-[#DADADA] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#1F6F5F]">2. Your details</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#1F6F5F]">Full name *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#1F6F5F]">
                  Business / organisation (optional)
                </span>
                <input
                  type="text"
                  maxLength={140}
                  value={organisation}
                  onChange={(e) => setOrganisation(e.target.value)}
                  placeholder="Company, church, or group"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#1F6F5F]">Email address *</span>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#1F6F5F]">Phone / WhatsApp *</span>
                <input
                  type="tel"
                  required
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+254 7XX XXX XXX"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
                />
              </label>
            </div>
          </section>

          {/* Step 3: Project Brief */}
          <section className="bg-white border border-[#DADADA] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#1F6F5F]">3. Project brief</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#1F6F5F]">Project title (optional)</span>
                <input
                  type="text"
                  maxLength={160}
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="e.g., Company Website & Logo Kit"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#1F6F5F]">Project type</span>
                <select
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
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
              <span className="text-xs font-medium text-[#1F6F5F]">Project description *</span>
              <textarea
                rows={4}
                required
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Outline your goals, deliverables needed, expected pages/items, and target timing..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white resize-y"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#1F6F5F]">
                  Estimated budget (optional)
                </span>
                <input
                  type="text"
                  maxLength={80}
                  value={estimatedBudget}
                  onChange={(e) => setEstimatedBudget(e.target.value)}
                  placeholder="e.g., KES 60,000 – 90,000"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#1F6F5F]">Preferred contact method</span>
                <select
                  value={preferredContact}
                  onChange={(e) =>
                    setPreferredContact(e.target.value as 'WhatsApp' | 'Email' | 'Phone')
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
                >
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Email">Email</option>
                  <option value="Phone">Phone</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#1F6F5F]">
                Reference link / inspiration (optional)
              </span>
              <input
                type="url"
                maxLength={400}
                value={referenceLink}
                onChange={(e) => setReferenceLink(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#1F6F5F]">
                Additional requirements (optional)
              </span>
              <textarea
                rows={2}
                maxLength={1200}
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder="Any specific print specs, hosting preferences, or content deadlines..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F5] border border-[#DADADA] rounded-lg focus:bg-white resize-y"
              />
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(e) => setPrivacyAccepted(e.target.checked)}
                className="mt-1 accent-[#1F6F5F] w-4 h-4 rounded shrink-0"
              />
              <span className="text-xs text-[#475C57] leading-relaxed">
                I understand that submitted prices are working estimates pending scope confirmation, and I consent to storing these details to prepare my quotation per the{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('privacy')}
                  className="text-[#1F6F5F] underline underline-offset-2 cursor-pointer"
                >
                  Privacy & Data Notice
                </button>
                .
              </span>
            </label>
          </section>
        </div>

        {/* Right: Live Estimate Summary */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 bg-[#1F6F5F] text-white rounded-2xl p-6 sm:p-7 space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-white">Working Estimate Summary</h2>
            <p className="text-xs text-[#6FCF97]">
              Currency: {settings.currency} · Valid {settings.quoteValidityDays} days on issue
            </p>
          </div>

          {selectedLines.length === 0 ? (
            <div className="py-8 border-y border-white/15 text-sm text-[#DADADA]">
              Select at least one service on the left to calculate an itemised KES estimate.
            </div>
          ) : (
            <ul className="divide-y divide-white/15 border-y border-white/15 text-sm">
              {selectedLines.map((line) => (
                <li key={line.serviceId} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-white">{line.title}</p>
                    <p className="text-xs text-[#6FCF97] tabular-nums">
                      {line.quantity} × {formatKes(line.unitPriceKes)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold text-white tabular-nums">
                      {formatKes(line.lineAmountKes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleService(line.serviceId)}
                      className="text-[#6FCF97] hover:text-white p-1 cursor-pointer"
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
            <div className="flex items-center justify-between text-[#DADADA]">
              <dt>Subtotal</dt>
              <dd className="tabular-nums">{formatKes(totals.subtotalKes)}</dd>
            </div>
            <div className="flex items-center justify-between text-[#DADADA]">
              <dt>Tax ({totals.taxRatePct}% working estimate)</dt>
              <dd className="tabular-nums">{formatKes(totals.taxAmountKes)}</dd>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-white/20 text-base font-semibold text-white">
              <dt>Estimated Total</dt>
              <dd className="tabular-nums">{formatKes(totals.totalKes)}</dd>
            </div>
          </dl>

          <p className="text-xs text-[#6FCF97] leading-relaxed">
            Displayed figures are estimates only and final pricing depends on confirmed scope and owner approval. Current working estimate applies {settings.taxRatePct}% tax until applicable tax treatment is confirmed.
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-5 text-sm font-medium bg-[#2FA084] hover:bg-[#24826B] disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer"
          >
            {submitting ? 'Submitting Quote Request...' : 'Submit Quotation Request'}
          </button>
        </aside>
      </form>
    </div>
  );
}
