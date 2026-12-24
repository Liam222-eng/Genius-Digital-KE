import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Minus, Plus, Printer, Trash2 } from 'lucide-react';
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
  formatDate,
  formatKes,
  isValidSafeUrl,
  makeReferenceId,
} from '../lib/format';
import { downloadQuotationPdf } from '../lib/pdf';
import { submitQuoteRequest } from '../lib/repository';
import { DocumentLetterhead } from '../components/DocumentLetterhead';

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
    const issuedIso = confirmedQuote.createdAt || new Date().toISOString();
    const validUntilIso = new Date(
      new Date(issuedIso).getTime() + (confirmedQuote.validityDays || 30) * 86_400_000,
    ).toISOString();

    return (
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-12 space-y-6">
        <div className="bg-[#102C38] border border-[#1B3B49] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 no-print">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#00F6D5] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-[#F5FAFC]">Quotation request saved</p>
              <p className="text-xs text-[#A8BBC5] mt-0.5">
                Reference <span className="font-mono text-[#00F6D5]">{confirmedQuote.referenceId}</span> · Preview below matches your printable A4 PDF.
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
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs gd-btn-secondary cursor-pointer"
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
                    <tr className="bg-[#091929] text-[#F5FAFC] text-xs border-b-2 border-[#00F6D5]">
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
                <div className="flex justify-between items-center px-3 py-2 rounded-lg bg-[#091929] text-[#F5FAFC] font-bold">
                  <span>Estimated Total</span>
                  <span className="text-[#00F6D5]">{formatKes(confirmedQuote.totalKes)}</span>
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
              setConfirmedQuote(null);
              setSelectedQuantities({});
              setProjectTitle('');
              setDescription('');
              setAdditionalNotes('');
            }}
            className="text-xs font-semibold text-[#00F6D5] hover:text-[#22FBE0] underline underline-offset-2 cursor-pointer"
          >
            Start another quote
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-6">
      <section className="gd-ambient-hero border-b border-[#1B3B49]/60">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-3">
          <p className="text-sm font-medium text-[#00F6D5]">Request a Quote</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#F5FAFC] max-w-3xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Build an itemised <span className="gd-mint-text-glow">KES estimate</span>
          </h1>
          <p className="text-base text-[#A8BBC5] leading-relaxed max-w-3xl">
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
                className="bg-red-950/60 border border-red-500/40 text-red-200 text-sm rounded-xl px-4 py-3"
              >
                {errorMsg}
              </div>
            )}

            {/* Step 1: Services */}
            <section className="bg-[#102C38] border border-[#1B3B49] rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-lg font-semibold text-[#F5FAFC]">1. Select services *</h2>
                <span className="text-xs text-[#00F6D5] font-medium tabular-nums">
                  {selectedLines.length} selected
                </span>
              </div>

              <div className="divide-y divide-[#1B3B49] border-t border-b border-[#1B3B49]">
                {services.map((service) => {
                  const qty = selectedQuantities[service.id] || 0;
                  const isSelected = qty > 0;
                  return (
                    <div
                      key={service.id}
                      className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        isSelected ? 'bg-[#00F6D5]/8 -mx-3 px-3 rounded-lg' : ''
                      }`}
                    >
                      <label className="flex items-start gap-3 cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleService(service.id)}
                          className="mt-1 accent-[#00F6D5] w-4 h-4 rounded shrink-0"
                        />
                        <div>
                          <p className="text-sm font-medium text-[#F5FAFC]">{service.title}</p>
                          <p className="text-xs text-[#A8BBC5]">
                            {formatKes(service.startingPriceKes)} · {service.unitLabel}
                          </p>
                        </div>
                      </label>

                      {isSelected && (
                        <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                          <button
                            type="button"
                            onClick={() => adjustQty(service.id, -1)}
                            className="w-8 h-8 rounded-md border border-[#1B3B49] bg-[#091929] flex items-center justify-center text-[#F5FAFC] hover:border-[#00F6D5]/60 hover:text-[#00F6D5] transition-colors cursor-pointer"
                            aria-label={`Decrease quantity for ${service.title}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-7 text-center text-sm font-semibold text-[#F5FAFC] tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustQty(service.id, 1)}
                            className="w-8 h-8 rounded-md border border-[#1B3B49] bg-[#091929] flex items-center justify-center text-[#F5FAFC] hover:border-[#00F6D5]/60 hover:text-[#00F6D5] transition-colors cursor-pointer"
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
            <section className="bg-[#102C38] border border-[#1B3B49] rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-semibold text-[#F5FAFC]">2. Your details</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#A8BBC5]">Full name *</span>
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
                  <span className="text-xs font-medium text-[#A8BBC5]">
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
                  <span className="text-xs font-medium text-[#A8BBC5]">Email address *</span>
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
                  <span className="text-xs font-medium text-[#A8BBC5]">Phone / WhatsApp *</span>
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
            <section className="bg-[#102C38] border border-[#1B3B49] rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-semibold text-[#F5FAFC]">3. Project brief</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#A8BBC5]">Project title (optional)</span>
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
                  <span className="text-xs font-medium text-[#A8BBC5]">Project type</span>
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
                <span className="text-xs font-medium text-[#A8BBC5]">Project description *</span>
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
                  <span className="text-xs font-medium text-[#A8BBC5]">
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
                  <span className="text-xs font-medium text-[#A8BBC5]">Preferred contact method</span>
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
                <span className="text-xs font-medium text-[#A8BBC5]">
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
                <span className="text-xs font-medium text-[#A8BBC5]">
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
                  className="mt-1 accent-[#00F6D5] w-4 h-4 rounded shrink-0"
                />
                <span className="text-xs text-[#A8BBC5] leading-relaxed">
                  I understand that submitted prices are working estimates pending scope confirmation, and I consent to storing these details to prepare my quotation per the{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate('privacy')}
                    className="text-[#00F6D5] underline underline-offset-2 cursor-pointer"
                  >
                    Privacy & Data Notice
                  </button>
                  .
                </span>
              </label>
            </section>
          </div>

          {/* Right: Live Estimate Summary */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 gd-ambient-cta border border-[#1B3B49] text-[#F5FAFC] rounded-2xl p-6 sm:p-7 space-y-6">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-[#F5FAFC]">Working Estimate Summary</h2>
              <p className="text-xs text-[#00F6D5]">
                Currency: {settings.currency} · Valid {settings.quoteValidityDays} days on issue
              </p>
            </div>

            {selectedLines.length === 0 ? (
              <div className="py-8 border-y border-[#1B3B49] text-sm text-[#A8BBC5]">
                Select at least one service on the left to calculate an itemised KES estimate.
              </div>
            ) : (
              <ul className="divide-y divide-[#1B3B49] border-y border-[#1B3B49] text-sm">
                {selectedLines.map((line) => (
                  <li key={line.serviceId} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-[#F5FAFC]">{line.title}</p>
                      <p className="text-xs text-[#00BFA5] tabular-nums">
                        {line.quantity} × {formatKes(line.unitPriceKes)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-[#F5FAFC] tabular-nums">
                        {formatKes(line.lineAmountKes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleService(line.serviceId)}
                        className="text-[#A8BBC5] hover:text-[#00F6D5] p-1 cursor-pointer transition-colors"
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
              <div className="flex items-center justify-between text-[#A8BBC5]">
                <dt>Subtotal</dt>
                <dd className="tabular-nums text-[#F5FAFC]">{formatKes(totals.subtotalKes)}</dd>
              </div>
              <div className="flex items-center justify-between text-[#A8BBC5]">
                <dt>Tax ({totals.taxRatePct}% working estimate)</dt>
                <dd className="tabular-nums text-[#F5FAFC]">{formatKes(totals.taxAmountKes)}</dd>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#1B3B49] text-base font-semibold text-[#F5FAFC]">
                <dt>Estimated Total</dt>
                <dd className="tabular-nums text-[#00F6D5]">{formatKes(totals.totalKes)}</dd>
              </div>
            </dl>

            <p className="text-xs text-[#A8BBC5] leading-relaxed">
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
