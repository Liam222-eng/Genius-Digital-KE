import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalBehavior } from '../lib/useModalBehavior';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  MessageCircle,
  Search,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  CYBER_SERVICE_CATEGORIES,
  type CyberServiceCatalogItem,
  type CyberServiceCategory,
  type CyberServicePricingVisibility,
  type CyberServicePublicationStatus,
  type PageRoute,
  type SiteSettings,
} from '../types/models';
import { db } from '../lib/firebase';
import { submitCyberEngagementRequest } from '../lib/cyberServicesRepository';
import { formatCyberPricingLabel } from '../lib/cyberServicesUtils';
import { buildMailtoUrl, buildWhatsAppUrl } from '../lib/format';
import { buildRoutePath, isPlainLeftClick } from '../lib/routing';
import { buildServiceSocialMetadata, type ShareableService } from '../lib/share';
import { ServiceShareModal } from '../components/ServiceShareModal';

interface CyberServicesPageProps {
  settings: SiteSettings;
  activeSlug: string;
  onSlugChange: (slug: string, replace?: boolean) => void;
  onNavigate: (route: PageRoute) => void;
}

interface ConsultationTarget {
  serviceId?: string;
  serviceTitle: string;
  serviceCategory?: string;
  requiresAuthorization: boolean;
}

export function CyberServicesPage({
  settings,
  activeSlug,
  onSlugChange,
  onNavigate,
}: CyberServicesPageProps) {
  const [services, setServices] = useState<CyberServiceCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [shareTarget, setShareTarget] = useState<ShareableService | null>(null);

  const toShareable = (svc: CyberServiceCatalogItem): ShareableService => ({
    id: svc.id,
    slug: svc.slug,
    title: svc.title,
    category: svc.category,
    shortSummary: svc.shortDescription,
    description: svc.fullDescription,
    imageUrl: svc.imageUrl,
    kind: 'cyber',
    seoTitle: svc.seoTitle,
    seoDescription: svc.seoDescription,
  });

  // Consultation Modal state
  const [consultationTarget, setConsultationTarget] = useState<ConsultationTarget | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [needsDescription, setNeedsDescription] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [preferredTimeframe, setPreferredTimeframe] = useState('');
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false);
  const [authorizedEntity, setAuthorizedEntity] = useState('');
  const [approvedDomainOrSystem, setApprovedDomainOrSystem] = useState('');
  const [assessmentScope, setAssessmentScope] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{ referenceId: string; enquiryRef: string } | null>(null);

  const [syncKey, setSyncKey] = useState(0);

  const loadServices = useCallback(() => {
    setLoading(true);
    setError(null);
    setSyncKey((k) => k + 1);
  }, []);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const q = query(
      collection(db, 'cyberServiceCatalog'),
      where('publicationStatus', '==', 'published'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CyberServiceCatalogItem[] = snap.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const ts = (v: unknown) =>
              v instanceof Timestamp ? v.toDate().toISOString() : typeof v === 'string' ? v : undefined;
            return {
              id: d.id,
              title: typeof raw.title === 'string' ? raw.title : '',
              slug: typeof raw.slug === 'string' ? raw.slug : d.id,
              category: (CYBER_SERVICE_CATEGORIES.includes(raw.category as CyberServiceCategory)
                ? raw.category
                : 'Cybersecurity Consultation') as CyberServiceCategory,
              shortDescription: typeof raw.shortDescription === 'string' ? raw.shortDescription : '',
              fullDescription: typeof raw.fullDescription === 'string' ? raw.fullDescription : '',
              imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
              features: Array.isArray(raw.features)
                ? raw.features.filter((x): x is string => typeof x === 'string')
                : [],
              clientRequirements: Array.isArray(raw.clientRequirements)
                ? raw.clientRequirements.filter((x): x is string => typeof x === 'string')
                : [],
              estimatedDelivery: typeof raw.estimatedDelivery === 'string' ? raw.estimatedDelivery : undefined,
              pricingVisibility: (['hidden', 'starting', 'fixed', 'quote'].includes(
                raw.pricingVisibility as string,
              )
                ? raw.pricingVisibility
                : 'quote') as CyberServicePricingVisibility,
              priceKes: typeof raw.priceKes === 'number' ? raw.priceKes : undefined,
              requiresAuthorization: raw.requiresAuthorization === true,
              featured: raw.featured === true,
              publicationStatus: 'published' as CyberServicePublicationStatus,
              seoTitle: typeof raw.seoTitle === 'string' ? raw.seoTitle : undefined,
              seoDescription: typeof raw.seoDescription === 'string' ? raw.seoDescription : undefined,
              createdAt: ts(raw.createdAt),
              updatedAt: ts(raw.updatedAt),
            };
          })
          .sort((a, b) => Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title));
        setServices(list);
        setLoading(false);
      },
      () => {
        setError('Could not load cybersecurity services right now. Please try again shortly.');
        setLoading(false);
      },
    );
    return () => unsub();
  }, [syncKey]);

  const consultationScrollRef = useRef<HTMLDivElement | null>(null);

  const activeService = useMemo(() => {
    if (!activeSlug) return null;
    const clean = activeSlug.trim().toLowerCase();
    return services.find((s) => s.slug.toLowerCase() === clean) || null;
  }, [services, activeSlug]);

  useEffect(() => {
    if (activeSlug) {
      window.scrollTo(0, 0);
    }
  }, [activeSlug]);

  // Sync page title, canonical, OG, Twitter, and meta description for SEO on /cyber-services and /cyber-services/:slug
  useEffect(() => {
    const title = activeService
      ? activeService.seoTitle || `${activeService.title} | ${settings.businessName}`
      : `Cyber Services — ${settings.businessName}`;
    document.title = title;
    const desc = activeService
      ? activeService.seoDescription || activeService.shortDescription
      : 'Authorized defensive cybersecurity assessments, website hardening, security configuration reviews, and consultation services by Genius Digital.';
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el && content) el.setAttribute('content', content);
    };
    setMeta('meta[name="description"]', desc);
    if (activeService) {
      const social = buildServiceSocialMetadata({
        id: activeService.id,
        slug: activeService.slug,
        title: activeService.title,
        category: activeService.category,
        shortSummary: activeService.shortDescription,
        description: activeService.fullDescription,
        imageUrl: activeService.imageUrl,
        kind: 'cyber',
        seoTitle: activeService.seoTitle,
        seoDescription: activeService.seoDescription,
      });
      document.title = social.title;
      setMeta('meta[name="description"]', social.description);
      setMeta('meta[property="og:title"]', social.title);
      setMeta('meta[property="og:description"]', social.description);
      setMeta('meta[property="og:image"]', social.ogImageUrl);
      setMeta('meta[property="og:url"]', social.canonicalUrl);
      setMeta('meta[name="twitter:title"]', social.title);
      setMeta('meta[name="twitter:description"]', social.description);
      setMeta('meta[name="twitter:image"]', social.ogImageUrl);
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) canonical.setAttribute('href', social.canonicalUrl);
    }
  }, [activeService, settings.businessName]);

  const availableCategories = useMemo(() => {
    const present = new Set(services.map((s) => s.category));
    return CYBER_SERVICE_CATEGORIES.filter((c) => present.has(c));
  }, [services]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.shortDescription.toLowerCase().includes(q)
      );
    });
  }, [services, search, categoryFilter]);

  const openConsultation = (target: ConsultationTarget) => {
    setConsultationTarget(target);
    setSubmitError(null);
    setSubmitSuccess(null);
    setAuthorizationConfirmed(false);
  };

  const closeConsultation = useCallback(() => {
    setConsultationTarget(null);
    setSubmitError(null);
    if (submitSuccess) {
      setClientName('');
      setClientEmail('');
      setClientPhone('');
      setOrganisation('');
      setNeedsDescription('');
      setTargetUrl('');
      setPreferredTimeframe('');
      setAuthorizedEntity('');
      setApprovedDomainOrSystem('');
      setAssessmentScope('');
      setAuthorizationConfirmed(false);
      setPrivacyAccepted(false);
      setSubmitSuccess(null);
    }
  }, [submitSuccess]);

  useModalBehavior({
    isOpen: Boolean(consultationTarget),
    onClose: closeConsultation,
    scrollContainerRef: consultationScrollRef,
    resetKey: consultationTarget?.serviceId || consultationTarget?.serviceTitle || null,
  });

  const handleSubmitConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consultationTarget) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await submitCyberEngagementRequest({
        serviceId: consultationTarget.serviceId,
        serviceTitle: consultationTarget.serviceTitle,
        serviceCategory: consultationTarget.serviceCategory,
        requiresAuthorization: consultationTarget.requiresAuthorization,
        clientName,
        clientEmail,
        clientPhone,
        organisation: organisation || undefined,
        needsDescription,
        targetUrl: targetUrl || undefined,
        preferredTimeframe: preferredTimeframe || undefined,
        authorizationConfirmed,
        authorizedEntity: authorizedEntity || undefined,
        approvedDomainOrSystem: approvedDomainOrSystem || undefined,
        assessmentScope: assessmentScope || undefined,
        privacyAccepted,
      });
      setSubmitSuccess(res);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit your consultation request. Please check your entries.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  // ==================== DETAIL VIEW (/cyber-services/:slug) ====================
  if (activeSlug) {
    if (loading) {
      return (
        <div className="max-w-5xl mx-auto px-5 py-20 text-center text-sm text-[#475569]">
          Loading cybersecurity service details…
        </div>
      );
    }

    if (!activeService) {
      return (
        <div className="max-w-3xl mx-auto px-5 py-20 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl gd-glass-soft flex items-center justify-center mx-auto text-[#00F6C5]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-semibold text-[#091929]">Cyber Service Not Found</h1>
          <p className="text-sm text-[#475569]">
            This cybersecurity service is unavailable or has not been published yet.
          </p>
          <button
            type="button"
            onClick={() => onSlugChange('')}
            className="inline-flex items-center gap-2 px-5 py-2.5 gd-btn-primary text-sm cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Cyber Services
          </button>
        </div>
      );
    }

    const priceLabel = formatCyberPricingLabel(activeService);

    return (
      <div className="pb-6">
        <section className="gd-ambient-hero relative overflow-hidden border-b border-[#DCE5EE]">
          <div className="gd-liquid-sheen-layer" aria-hidden="true" />
          <div className="relative max-w-6xl mx-auto px-5 py-12 md:py-16 space-y-6">
            <button
              type="button"
              onClick={() => onSlugChange('')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#008975] hover:text-[#091929] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All Cyber Services
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <p className="text-xs font-semibold text-[#008975] tracking-wide uppercase">
                  {activeService.category}
                </p>
                <h1 className="text-3xl md:text-4xl font-semibold tracking-tight text-[#091929]">
                  {activeService.title}
                </h1>
                <p className="text-sm md:text-base text-[#334155] leading-relaxed">
                  {activeService.shortDescription}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[#091929]">
                  {priceLabel && (
                    <span className="px-3 py-1.5 rounded-lg gd-glass-soft font-semibold text-[#00F6C5]">
                      {priceLabel}
                    </span>
                  )}
                  {activeService.estimatedDelivery && (
                    <span className="inline-flex items-center gap-1.5 text-[#475569]">
                      <Clock className="w-3.5 h-3.5 text-[#008975]" />
                      Estimated delivery: {activeService.estimatedDelivery}
                    </span>
                  )}
                </div>
                <div className="pt-3 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      openConsultation({
                        serviceId: activeService.id,
                        serviceTitle: activeService.title,
                        serviceCategory: activeService.category,
                        requiresAuthorization: activeService.requiresAuthorization,
                      })
                    }
                    className="inline-flex items-center gap-2 px-5 py-3 gd-btn-primary text-sm cursor-pointer"
                  >
                    Request a Consultation
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareTarget(toShareable(activeService))}
                    className="inline-flex items-center gap-2 px-5 py-3 gd-btn-glass text-sm cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    Share Service
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('contact')}
                    className="inline-flex items-center gap-2 px-5 py-3 gd-btn-secondary text-sm cursor-pointer"
                  >
                    Contact Us
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5">
                {activeService.imageUrl ? (
                  <img
                    src={activeService.imageUrl}
                    alt={activeService.title}
                    className="w-full h-64 md:h-72 object-cover rounded-2xl border border-[#091929]/10 shadow-xl shadow-[#091929]/15"
                  />
                ) : (
                  <div className="w-full h-56 gd-glass-card flex flex-col items-start justify-end gap-2 text-left p-7">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#00F6C5]">
                      {activeService.category}
                    </p>
                    <p className="font-display text-2xl font-bold text-white leading-tight">
                      {settings.businessName}
                    </p>
                    <p className="text-xs text-[#AABBC7] leading-relaxed">
                      Defensive, permission-first cybersecurity service.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-5 py-14 space-y-12">
          {activeService.requiresAuthorization && (
            <div className="rounded-2xl gd-glass-soft border border-[#00F6C5]/30 p-5 flex items-start gap-3.5">
              <Lock className="w-5 h-5 text-[#00F6C5] shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm text-white">
                <p className="font-semibold">Written Authorization &amp; Agreed Scope Required</p>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  All technical reviews are conducted strictly on websites or systems you own or have explicit written authorization to assess, within a documented scope and validity window.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-7 space-y-4">
              <h2 className="text-xl font-semibold text-[#091929]">Service Overview</h2>
              <p className="text-sm text-[#334155] whitespace-pre-wrap leading-relaxed">
                {activeService.fullDescription}
              </p>
            </div>

            <div className="lg:col-span-5 space-y-6">
              {activeService.features.length > 0 && (
                <div className="gd-glass-card p-6 space-y-3">
                  <h3 className="text-sm font-semibold text-white">Features &amp; Deliverables</h3>
                  <ul className="space-y-2.5 text-xs text-[#CBD5E1]">
                    {activeService.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#00F6C5] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeService.clientRequirements.length > 0 && (
                <div className="gd-glass-card p-6 space-y-3">
                  <h3 className="text-sm font-semibold text-white">Client Requirements</h3>
                  <ul className="space-y-2 text-xs text-[#CBD5E1] list-disc pl-4">
                    {activeService.clientRequirements.map((req, idx) => (
                      <li key={idx}>{req}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="gd-ambient-cta gd-glass-card text-white p-8 flex flex-wrap items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="text-xl font-semibold text-white">Ready to discuss scope and requirements?</h2>
              <p className="text-xs text-[#CBD5E1]">
                Submit a consultation request and our team will confirm authorization requirements, timeline, and a formal quotation where applicable.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                openConsultation({
                  serviceId: activeService.id,
                  serviceTitle: activeService.title,
                  serviceCategory: activeService.category,
                  requiresAuthorization: activeService.requiresAuthorization,
                })
              }
              className="px-5 py-3 gd-btn-primary text-sm cursor-pointer"
            >
              Request a Consultation
            </button>
          </div>
        </section>

        {renderConsultationModal()}
        <ServiceShareModal service={shareTarget} onClose={() => setShareTarget(null)} />
      </div>
    );
  }

  // ==================== LISTING VIEW (/cyber-services) ====================
  function renderConsultationModal() {
    if (!consultationTarget) return null;
    return createPortal(
      <div
        className="fixed inset-0 z-[60] bg-[#091929]/55 gd-modal-backdrop flex items-center justify-center p-3 sm:p-6 overflow-hidden"
        role="dialog"
        aria-modal="true"
        onClick={closeConsultation}
      >
        <div
          className="gd-modal-panel gd-glass-panel w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col text-white overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-6 py-4 border-b border-white/12 flex items-start justify-between gap-3 shrink-0 bg-[#091929]/55">
            <div>
              <p className="text-xs font-semibold text-[#00F6C5]">Cybersecurity Consultation Request</p>
              <h2 className="text-lg font-semibold text-white mt-0.5">{consultationTarget.serviceTitle}</h2>
            </div>
            <button
              type="button"
              onClick={closeConsultation}
              className="w-9 h-9 rounded-lg gd-btn-secondary flex items-center justify-center cursor-pointer shrink-0 !p-0"
              aria-label="Close consultation modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div
            ref={consultationScrollRef}
            className="p-6 md:p-7 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-5"
          >

          {submitSuccess ? (
            <div className="space-y-4 py-4">
              <div className="rounded-xl border border-[#00F6C5]/40 gd-glass-soft p-5 space-y-2">
                <div className="flex items-center gap-2 text-[#00F6C5] font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  Consultation Request Received
                </div>
                <p className="text-xs text-[#CBD5E1]">
                  Your request has been logged securely and linked to our enquiries desk.
                </p>
                <div className="text-xs text-white space-y-1 pt-1">
                  <p>
                    Cyber Request Reference: <span className="font-mono font-semibold text-[#00F6C5]">{submitSuccess.referenceId}</span>
                  </p>
                  <p>
                    Enquiry Reference: <span className="font-mono">{submitSuccess.enquiryRef}</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3">
                <a
                  href={buildWhatsAppUrl(
                    settings.whatsappDigits,
                    `Hello ${settings.businessName}, I submitted a Cyber Services consultation request (${submitSuccess.referenceId}) for ${consultationTarget.serviceTitle}.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 gd-btn-glass text-xs"
                >
                  <MessageCircle className="w-4 h-4" />
                  Follow Up on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={closeConsultation}
                  className="px-4 py-2.5 gd-btn-primary text-xs cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitConsultation} className="space-y-4">
              {submitError && (
                <div role="alert" className="rounded-lg border border-rose-400/45 bg-rose-950/55 p-3 text-xs text-rose-200">
                  {submitError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#CBD5E1]">Full Name *</span>
                  <input
                    type="text"
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full px-3 py-2 text-xs gd-input"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#CBD5E1]">Email Address *</span>
                  <input
                    type="email"
                    required
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs gd-input"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#CBD5E1]">Phone / WhatsApp *</span>
                  <input
                    type="tel"
                    required
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs gd-input"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#CBD5E1]">Organisation (optional)</span>
                  <input
                    type="text"
                    value={organisation}
                    onChange={(e) => setOrganisation(e.target.value)}
                    className="w-full px-3 py-2 text-xs gd-input"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#CBD5E1]">Website / System URL (optional)</span>
                  <input
                    type="url"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    placeholder="https://example.co.ke"
                    className="w-full px-3 py-2 text-xs gd-input"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#CBD5E1]">Preferred Timeframe (optional)</span>
                  <input
                    type="text"
                    value={preferredTimeframe}
                    onChange={(e) => setPreferredTimeframe(e.target.value)}
                    placeholder="e.g. Within 2 weeks"
                    className="w-full px-3 py-2 text-xs gd-input"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#CBD5E1]">Describe Your Security Needs *</span>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={needsDescription}
                  onChange={(e) => setNeedsDescription(e.target.value)}
                  placeholder="Share the defensive goals, current platform, and any specific concerns."
                  className="w-full px-3 py-2 text-xs gd-input"
                />
              </label>

              {consultationTarget.requiresAuthorization && (
                <div className="rounded-xl border border-[#00F6C5]/30 gd-glass-soft p-4 space-y-3">
                  <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#00F6C5]" />
                    Ownership &amp; Authorization Confirmation
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={authorizedEntity}
                      onChange={(e) => setAuthorizedEntity(e.target.value)}
                      placeholder="Authorized owner / organisation"
                      className="px-3 py-2 text-xs gd-input"
                    />
                    <input
                      type="text"
                      value={approvedDomainOrSystem}
                      onChange={(e) => setApprovedDomainOrSystem(e.target.value)}
                      placeholder="Approved domain(s) / system"
                      className="px-3 py-2 text-xs gd-input"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={assessmentScope}
                    onChange={(e) => setAssessmentScope(e.target.value)}
                    placeholder="Initial proposed scope or exclusions (formal written approval will follow before work starts)"
                    className="w-full px-3 py-2 text-xs gd-input"
                  />
                  <label className="flex items-start gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={authorizationConfirmed}
                      onChange={(e) => setAuthorizationConfirmed(e.target.checked)}
                      className="mt-0.5 accent-[#00F6C5]"
                    />
                    <span>
                      I confirm that I own the website/system described above or hold explicit written authorization from the owner to request a defensive security review.
                    </span>
                  </label>
                </div>
              )}

              <label className="flex items-start gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={privacyAccepted}
                  onChange={(e) => setPrivacyAccepted(e.target.checked)}
                  className="mt-0.5 accent-[#00F6C5]"
                />
                <span>
                  I accept that {settings.businessName} will process this consultation enquiry strictly to respond to my request in accordance with the Privacy Notice.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={closeConsultation}
                  className="px-4 py-2.5 text-xs gd-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 text-xs gd-btn-primary disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Submitting…' : 'Submit Consultation Request'}
                </button>
              </div>
            </form>
          )}
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div className="pb-6">
      {/* Hero */}
      <section className="gd-ambient-hero relative overflow-hidden border-b border-[#DCE5EE]">
        <div className="gd-liquid-sheen-layer" aria-hidden="true" />
        <div className="relative max-w-7xl mx-auto px-5 py-16 md:py-20 space-y-6">
          <div className="max-w-3xl space-y-4">
            <div className="gd-eyebrow">
              <span>Authorized Defensive Cybersecurity Services</span>
            </div>
            <h1
              className="font-display font-bold tracking-[-0.032em] leading-[1.05] text-[#091929]"
              style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
            >
              Practical security reviews and hardening for websites and growing organisations.
            </h1>
            <p className="text-[16px] text-[#334155] leading-[1.68]">
              Every engagement follows a clear, permission-first process with written client authorization and agreed scope before any technical assessment begins.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  openConsultation({
                    serviceTitle: 'General Cybersecurity Consultation',
                    serviceCategory: 'Cybersecurity Consultation',
                    requiresAuthorization: false,
                  })
                }
                className="inline-flex items-center gap-2 px-5 py-3 gd-btn-primary text-sm cursor-pointer"
              >
                Request a Consultation
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="inline-flex items-center gap-2 px-5 py-3 gd-btn-secondary text-sm cursor-pointer"
              >
                Speak With Our Team
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Catalogue */}
      <section className="max-w-7xl mx-auto px-5 py-14 space-y-8">
        {services.length > 0 && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-1.5 p-1.5 gd-glass-tabs">
              <button
                type="button"
                onClick={() => setCategoryFilter('All')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  categoryFilter === 'All'
                    ? 'gd-btn-primary !shadow-none'
                    : 'text-[#334155] hover:text-[#091929] hover:bg-[#091929]/5'
                }`}
              >
                All Services
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    categoryFilter === cat
                      ? 'gd-btn-primary !shadow-none'
                      : 'text-[#334155] hover:text-[#091929] hover:bg-[#091929]/5'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-64 shrink-0">
              <Search className="w-4 h-4 text-[#008975] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search cyber services…"
                className="w-full pl-9 pr-3 py-2 text-xs gd-input"
              />
            </div>
          </div>
        )}

        {loading && (
          <div className="py-16 text-center text-sm text-[#475569]">Loading published cybersecurity services…</div>
        )}

        {error && !loading && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-5 text-center space-y-2">
            <p className="text-sm text-rose-800">{error}</p>
            <button
              type="button"
              onClick={() => void loadServices()}
              className="text-xs font-semibold text-[#008975] hover:text-[#091929] underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && services.length === 0 && (
          <div className="gd-glass-card p-10 text-center space-y-4 max-w-2xl mx-auto">
            <h2 className="font-display text-xl font-semibold text-white">Cybersecurity service listings are being finalized</h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              No public cybersecurity packages are published yet. You can still reach our team directly for an authorized website security consultation or hardening enquiry.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  openConsultation({
                    serviceTitle: 'General Cybersecurity Consultation',
                    serviceCategory: 'Cybersecurity Consultation',
                    requiresAuthorization: false,
                  })
                }
                className="px-5 py-2.5 gd-btn-primary text-xs cursor-pointer"
              >
                Request a Consultation
              </button>
              <a
                href={buildMailtoUrl(settings.email, 'Cybersecurity Consultation Enquiry', '')}
                className="px-5 py-2.5 gd-btn-secondary text-xs"
              >
                Email Us
              </a>
            </div>
          </div>
        )}

        {!loading && !error && services.length > 0 && filteredServices.length === 0 && (
          <div className="py-12 text-center text-sm text-[#475569]">
            No published cyber services match your current filter.
          </div>
        )}

        {!loading && !error && filteredServices.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredServices.map((svc) => {
              const priceLabel = formatCyberPricingLabel(svc);
              return (
                <article
                  key={svc.id}
                  className="gd-glass-card gd-card-hover overflow-hidden flex flex-col"
                >
                  {svc.imageUrl ? (
                    <div className="h-44 bg-[#091929] overflow-hidden border-b border-white/10">
                      <img src={svc.imageUrl} alt={svc.title} className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <div className="h-32 gd-glass-media-fallback border-b border-white/10 px-6 flex items-end pb-4">
                      <span className="relative z-10 font-display text-sm font-semibold tracking-wide text-white/85">
                        {svc.category}
                      </span>
                    </div>
                  )}
                  <div className="p-6 flex-1 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#00F6C5]">{svc.category}</span>
                      {svc.featured && (
                        <span className="text-[11px] font-semibold text-[#00F6C5]">
                          · Featured
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-semibold text-white leading-snug">{svc.title}</h2>
                    <p className="text-xs text-[#CBD5E1] leading-relaxed line-clamp-3">{svc.shortDescription}</p>

                    <div className="pt-2 space-y-1.5 text-[11px] text-[#CBD5E1]">
                      {priceLabel && <p className="font-semibold text-white">{priceLabel}</p>}
                      {svc.estimatedDelivery && (
                        <p className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
                          <Clock className="w-3.5 h-3.5 text-[#00F6C5]" />
                          {svc.estimatedDelivery}
                        </p>
                      )}
                    </div>

                    <div className="mt-auto pt-4 border-t border-white/12 flex flex-wrap gap-2">
                      <a
                        href={buildRoutePath('cyber-services', { cyberSlug: svc.slug })}
                        onClick={(e) => {
                          if (isPlainLeftClick(e)) {
                            e.preventDefault();
                            onSlugChange(svc.slug);
                          }
                        }}
                        className="flex-1 text-center px-3.5 py-2 text-xs gd-btn-secondary"
                      >
                        View Details
                      </a>
                      <button
                        type="button"
                        onClick={() => setShareTarget(toShareable(svc))}
                        aria-label={`Share ${svc.title}`}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs gd-btn-glass cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Share
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openConsultation({
                            serviceId: svc.id,
                            serviceTitle: svc.title,
                            serviceCategory: svc.category,
                            requiresAuthorization: svc.requiresAuthorization,
                          })
                        }
                        className="flex-1 px-3.5 py-2 text-xs gd-btn-primary cursor-pointer whitespace-nowrap"
                      >
                        Request a Consultation
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {renderConsultationModal()}
      <ServiceShareModal service={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
