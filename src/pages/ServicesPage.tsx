import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalBehavior } from '../lib/useModalBehavior';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  FileCheck2,
  Search,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  FaqItem,
  PageRoute,
  ServiceCategoryRecord,
  ServiceItem,
  SiteSettings,
} from '../types/models';
import { SERVICE_CATEGORIES } from '../types/models';
import { CATEGORY_DESCRIPTIONS, CYBER_SERVICES_DISCLAIMER, getServiceImage } from '../data/defaults';
import { buildWhatsAppUrl, makeReferenceId } from '../lib/format';
import { buildRoutePath, isPlainLeftClick } from '../lib/routing';
import type { ShareableService } from '../lib/share';
import { BrandedMedia } from '../components/BrandedMedia';
import { CmsImage } from '../components/CmsImage';
import { ServiceShareModal } from '../components/ServiceShareModal';
import { submitCyberRequest } from '../lib/repository';
import { trackServiceView } from '../lib/analytics';

const CYBER_CATEGORY = 'Online Cyber and Government Services';

interface ServicesPageProps {
  settings: SiteSettings;
  services: ServiceItem[];
  serviceCategories?: ServiceCategoryRecord[];
  faqs: FaqItem[];
  activeSlug?: string;
  servicesLoaded?: boolean;
  onSlugChange?: (slug: string, replace?: boolean) => void;
  initialCategory?: string | null;
  onClearInitialCategory?: () => void;
  onStartQuoteWithService: (serviceId: string) => void;
  onNavigate: (route: PageRoute) => void;
}

export function ServicesPage({
  settings,
  services,
  serviceCategories = [],
  faqs,
  activeSlug = '',
  servicesLoaded = true,
  onSlugChange,
  initialCategory,
  onClearInitialCategory,
  onStartQuoteWithService,
  onNavigate,
}: ServicesPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory || 'All');
  const [searchQuery, setSearchQuery] = useState('');
  const [localDetailService, setLocalDetailService] = useState<ServiceItem | null>(null);
  const [activeDetailImage, setActiveDetailImage] = useState<string>('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareableService | null>(null);
  const detailScrollRef = useRef<HTMLDivElement | null>(null);
  const cyberScrollRef = useRef<HTMLDivElement | null>(null);

  const toShareable = (svc: ServiceItem): ShareableService => ({
    id: svc.id,
    slug: svc.slug || svc.id,
    title: svc.title,
    category: svc.category,
    shortSummary: svc.shortSummary,
    description: svc.description,
    imageUrl: svc.imageUrl,
    ogImageUrl: svc.ogImageUrl,
    seoTitle: svc.seoTitle,
    metaDescription: svc.metaDescription,
    kind: 'service',
  });

  const openShareModal = (svc: ServiceItem, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setShareTarget(toShareable(svc));
  };

  const openServiceDetails = (svc: ServiceItem) => {
    const slug = svc.slug || svc.id;
    setActiveDetailImage(getServiceImage(svc));
    trackServiceView(svc.id, svc.title);
    if (onSlugChange) {
      onSlugChange(slug);
    } else {
      setLocalDetailService(svc);
    }
  };

  const closeServiceDetails = () => {
    if (onSlugChange) {
      onSlugChange('');
    } else {
      setLocalDetailService(null);
    }
  };

  // Cyber Service Request modal state
  const [cyberTarget, setCyberTarget] = useState<ServiceItem | null>(null);
  const [cyberName, setCyberName] = useState('');
  const [cyberEmail, setCyberEmail] = useState('');
  const [cyberPhone, setCyberPhone] = useState('');
  const [cyberPreferred, setCyberPreferred] = useState<'WhatsApp' | 'Email' | 'Phone'>('WhatsApp');
  const [cyberDetails, setCyberDetails] = useState('');
  const [cyberDocsNote, setCyberDocsNote] = useState('');
  const [cyberConsent, setCyberConsent] = useState(false);
  const [cyberSubmitting, setCyberSubmitting] = useState(false);
  const [cyberError, setCyberError] = useState('');
  const [cyberSubmittedRef, setCyberSubmittedRef] = useState('');

  useEffect(() => {
    if (initialCategory) {
      setSelectedCategory(initialCategory);
      onClearInitialCategory?.();
    }
  }, [initialCategory, onClearInitialCategory]);

  const publishedServices = useMemo(
    () =>
      services.filter(
        (svc) =>
          svc.active &&
          !svc.archived &&
          (!svc.publicationStatus || svc.publicationStatus === 'published'),
      ),
    [services],
  );

  const categoryMetaMap = useMemo(() => {
    const map = new Map<string, ServiceCategoryRecord>();
    for (const c of serviceCategories) {
      if (c.published && !c.archived) {
        map.set(c.name.trim().toLowerCase(), c);
      }
    }
    return map;
  }, [serviceCategories]);

  const orderedCategories = useMemo(() => {
    const activeServiceCats = new Set(publishedServices.map((s) => s.category));
    const managedPublished = serviceCategories
      .filter((c) => c.published && !c.archived && activeServiceCats.has(c.name))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => c.name);
    if (managedPublished.length > 0) {
      const covered = new Set(managedPublished);
      const hiddenManaged = new Set(
        serviceCategories.filter((c) => !c.published || c.archived).map((c) => c.name),
      );
      const extra = Array.from(activeServiceCats).filter(
        (c) => !covered.has(c) && !hiddenManaged.has(c),
      );
      return [...managedPublished, ...extra];
    }
    const known = new Set<string>(SERVICE_CATEGORIES);
    const extra = Array.from(activeServiceCats).filter((c) => !known.has(c));
    return [...SERVICE_CATEGORIES.filter((c) => activeServiceCats.has(c)), ...extra];
  }, [publishedServices, serviceCategories]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publishedServices.filter((svc) => {
      if (selectedCategory !== 'All' && svc.category !== selectedCategory) return false;
      if (!q) return true;
      return `${svc.title} ${svc.category} ${svc.shortSummary} ${svc.description} ${svc.deliverables.join(' ')} ${(svc.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [publishedServices, selectedCategory, searchQuery]);

  const grouped = useMemo(() => {
    const map = new Map<string, ServiceItem[]>();
    for (const svc of filtered) {
      const list = map.get(svc.category) || [];
      list.push(svc);
      map.set(svc.category, list);
    }
    return orderedCategories
      .filter((c) => map.has(c))
      .map((category) => ({
        category,
        items: map.get(category) || [],
      }));
  }, [filtered, orderedCategories]);

  const routeService = useMemo(() => {
    if (!activeSlug) return null;
    const norm = activeSlug.trim().toLowerCase();
    return (
      publishedServices.find((s) => (s.slug || s.id).toLowerCase() === norm) ||
      services.find((s) => (s.slug || s.id).toLowerCase() === norm && s.active && !s.archived) ||
      null
    );
  }, [activeSlug, publishedServices, services]);

  const missingSlug = Boolean(activeSlug && servicesLoaded && !routeService);
  const detailService = onSlugChange ? null : localDetailService;

  const closeDetailModal = useCallback(() => setLocalDetailService(null), []);
  const closeCyberModal = useCallback(() => setCyberTarget(null), []);

  useModalBehavior({
    isOpen: Boolean(detailService),
    onClose: closeDetailModal,
    scrollContainerRef: detailScrollRef,
    resetKey: detailService?.id || null,
  });

  useModalBehavior({
    isOpen: Boolean(cyberTarget),
    onClose: closeCyberModal,
    scrollContainerRef: cyberScrollRef,
    resetKey: cyberTarget?.id || null,
  });

  useEffect(() => {
    if (activeSlug) {
      window.scrollTo(0, 0);
    }
  }, [activeSlug]);

  useEffect(() => {
    if (routeService) {
      setActiveDetailImage(getServiceImage(routeService));
      trackServiceView(routeService.id, routeService.title);
    }
  }, [routeService]);

  useEffect(() => {
    if (!missingSlug) return undefined;
    document.title = `Service Not Found — ${settings.businessName}`;
    const canonical = document.querySelector('link[rel="canonical"]');
    const prevCanonicalHref = canonical?.getAttribute('href') || '';
    if (canonical) canonical.remove();
    let robots = document.querySelector('meta[name="robots"]');
    const createdRobots = !robots;
    const prevRobots = robots?.getAttribute('content') || '';
    if (!robots) {
      robots = document.createElement('meta');
      robots.setAttribute('name', 'robots');
      document.head.appendChild(robots);
    }
    robots.setAttribute('content', 'noindex, nofollow');
    return () => {
      if (createdRobots && robots?.parentNode) {
        robots.parentNode.removeChild(robots);
      } else if (robots && prevRobots) {
        robots.setAttribute('content', prevRobots);
      }
      if (prevCanonicalHref && !document.querySelector('link[rel="canonical"]')) {
        const restored = document.createElement('link');
        restored.setAttribute('rel', 'canonical');
        restored.setAttribute('href', prevCanonicalHref);
        document.head.appendChild(restored);
      }
    };
  }, [missingSlug, settings.businessName]);

  const relatedServices = useMemo(() => {
    const active = routeService || detailService;
    if (!active) return [];
    return publishedServices
      .filter((s) => s.category === active.category && s.id !== active.id)
      .slice(0, 3);
  }, [routeService, detailService, publishedServices]);

  const openCyberModal = (svc: ServiceItem) => {
    setCyberTarget(svc);
    setCyberSubmittedRef('');
    setCyberError('');
    setCyberDetails('');
    setCyberDocsNote('');
    setCyberConsent(false);
  };

  const handleCyberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cyberTarget) return;
    setCyberError('');
    if (cyberName.trim().length < 2) {
      setCyberError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!cyberEmail.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cyberEmail.trim())) {
      setCyberError('Please enter a valid email address.');
      return;
    }
    if (cyberPhone.trim().length < 6) {
      setCyberError('Please enter a valid phone or WhatsApp number (at least 6 characters).');
      return;
    }
    if (cyberDetails.trim().length < 5) {
      setCyberError('Please provide brief request details (at least 5 characters).');
      return;
    }
    if (!cyberConsent) {
      setCyberError('Please confirm the assistance disclaimer and privacy acknowledgement to submit.');
      return;
    }
    setCyberSubmitting(true);
    try {
      const refId = makeReferenceId('CYB');
      await submitCyberRequest({
        referenceId: refId,
        serviceId: cyberTarget.id,
        serviceTitle: cyberTarget.title,
        customerName: cyberName,
        email: cyberEmail,
        phone: cyberPhone,
        preferredContact: cyberPreferred,
        requestDetails: cyberDetails,
        documentsNote: cyberDocsNote,
        serviceFeeKes: cyberTarget.startingPriceKes,
        privacyAccepted: true,
      });
      setCyberSubmittedRef(refId);
    } catch {
      setCyberError('Unable to submit your request right now. Please check your details and try again.');
    } finally {
      setCyberSubmitting(false);
    }
  };

  // Dedicated Service Detail Page (/services/:slug)
  if (activeSlug) {
    if (!servicesLoaded && !routeService) {
      return (
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-24 text-center text-sm text-[#475569]">
          Loading service details…
        </div>
      );
    }

    if (missingSlug || !routeService) {
      return (
        <div className="max-w-3xl mx-auto px-5 sm:px-8 py-20 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#F4F7FA] border border-[#DCE5EE] flex items-center justify-center mx-auto text-[#091929]">
            <Search className="w-6 h-6 text-[#008975]" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#091929]">Service Not Found</h1>
          <p className="text-sm text-[#475569] leading-relaxed">
            No published service matches <code className="font-mono text-[#091929]">/services/{activeSlug}</code>.
          </p>
          <a
            href={buildRoutePath('services')}
            onClick={(e) => {
              if (isPlainLeftClick(e)) {
                e.preventDefault();
                closeServiceDetails();
              }
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm gd-btn-primary"
          >
            <ArrowLeft className="w-4 h-4" />
            View All Services
          </a>
        </div>
      );
    }

    const primary = getServiceImage(routeService);
    const images = [primary, ...(routeService.galleryUrls || [])].filter(
      (u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx,
    );
    const currentImg = activeDetailImage && images.includes(activeDetailImage) ? activeDetailImage : primary;
    const isCyberSvc = routeService.category === CYBER_CATEGORY;

    return (
      <div className="bg-white pb-16">
        <section className="gd-dark-surface bg-[#091929] text-white border-b border-[#16404A]">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-12 md:py-16 space-y-6">
            <a
              href={buildRoutePath('services')}
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  closeServiceDetails();
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F6C5] hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              All Services
            </a>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-5">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#00F6C5]">
                  {routeService.category}
                </p>
                <h1
                  className="font-semibold tracking-tight leading-[1.08] text-white"
                  style={{ fontSize: 'clamp(2rem, 3.6vw, 3.1rem)' }}
                >
                  {routeService.title}
                </h1>
                <p className="text-sm sm:text-base text-[#AABBC7] leading-relaxed">
                  {routeService.shortSummary}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {isCyberSvc ? (
                    <button
                      type="button"
                      onClick={() => openCyberModal(routeService)}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm gd-btn-primary cursor-pointer"
                    >
                      Request Assistance
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartQuoteWithService(routeService.id)}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm gd-btn-primary cursor-pointer"
                    >
                      Request a Quote
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openShareModal(routeService)}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm rounded-xl border border-[#00F6C5]/55 bg-[#0F2532] text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] font-semibold transition-colors cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" aria-hidden="true" />
                    Share Service
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 space-y-3">
                <BrandedMedia
                  key={currentImg}
                  src={currentImg}
                  alt={`${routeService.title} — Genius Digital`}
                  fallbackLabel={routeService.title}
                  priority
                  brandSize="md"
                  className="aspect-[16/10] rounded-2xl overflow-hidden border border-[#16404A] shadow-2xl shadow-[#091929]/45"
                />
                {images.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {images.map((imgUrl, idx) => (
                      <button
                        key={`${imgUrl}-${idx}`}
                        type="button"
                        onClick={() => setActiveDetailImage(imgUrl)}
                        className={`w-20 h-12 rounded-lg overflow-hidden border shrink-0 cursor-pointer transition-colors ${
                          currentImg === imgUrl
                            ? 'border-[#00F6C5]'
                            : 'border-[#16404A] opacity-75 hover:opacity-100'
                        }`}
                      >
                        <BrandedMedia
                          src={imgUrl}
                          alt={`${routeService.title} view ${idx + 1}`}
                          fallbackLabel={`${idx + 1}`}
                          className="w-full h-full"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 space-y-12">
          {isCyberSvc && (
            <div className="bg-[#F4F7FA] border border-[#00BFA5]/55 rounded-2xl p-5 flex items-start gap-3.5">
              <ShieldAlert className="w-5 h-5 text-[#008975] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#091929]">Important Assistance Notice</p>
                <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{CYBER_SERVICES_DISCLAIMER}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-7 space-y-8">
              <div className="space-y-3">
                <h2 className="text-xl sm:text-2xl font-semibold text-[#091929]">Service Overview</h2>
                <p className="text-sm sm:text-base text-[#334155] leading-relaxed">
                  {routeService.description}
                </p>
              </div>

              <div className="space-y-4">
                <h3 className="text-xs font-semibold text-[#008975] uppercase tracking-[0.16em]">
                  Typical Deliverables
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {routeService.deliverables.map((d) => (
                    <li
                      key={d}
                      className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F4F7FA] border border-[#DCE5EE] text-sm text-[#091929]"
                    >
                      <Check className="w-4 h-4 text-[#00BFA5] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {routeService.processNote && (
                <div className="rounded-2xl border border-[#DCE5EE] bg-white p-5 space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#008975]">Process</p>
                  <p className="text-sm text-[#334155] leading-relaxed">{routeService.processNote}</p>
                </div>
              )}

              {routeService.tags && routeService.tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {routeService.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-3 py-1 rounded-lg bg-[#F4F7FA] border border-[#DCE5EE] text-xs font-medium text-[#334155]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-5">
              <div className="gd-dark-surface rounded-2xl bg-[#091929] border border-[#16404A] p-6 space-y-5 text-white shadow-xl shadow-[#091929]/15">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#00F6C5] uppercase tracking-wider">
                    Tailored Quotation
                  </p>
                  <h3 className="text-xl font-semibold text-white">Discuss Your Project</h3>
                  <p className="text-xs sm:text-sm text-[#AABBC7] leading-relaxed">
                    Every engagement is scoped individually. Share your goals and requirements to receive a personalised quotation from {settings.businessName}.
                  </p>
                  {routeService.scopeNote && (
                    <p className="text-xs text-[#AABBC7] pt-3 border-t border-[#16404A] leading-relaxed">
                      {routeService.scopeNote}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5">
                  {isCyberSvc ? (
                    <button
                      type="button"
                      onClick={() => openCyberModal(routeService)}
                      className="w-full px-4 py-3 text-sm gd-btn-primary cursor-pointer"
                    >
                      Request Assistance
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartQuoteWithService(routeService.id)}
                      className="w-full px-4 py-3 text-sm gd-btn-primary cursor-pointer"
                    >
                      Request a Quote
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('contact')}
                    className="w-full px-4 py-3 text-sm gd-btn-secondary-dark cursor-pointer"
                  >
                    Contact Our Team
                  </button>
                  <button
                    type="button"
                    onClick={() => openShareModal(routeService)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#00F6C5]/45 bg-[#0F2532] text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Share this service
                  </button>
                </div>
              </div>
            </div>
          </div>

          {relatedServices.length > 0 && (
            <section className="pt-10 border-t border-[#DCE5EE] space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#008975]">
                  Related Services
                </p>
                <h2 className="text-2xl font-semibold text-[#091929]">Explore more in {routeService.category}</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {relatedServices.map((rel) => {
                  const relHref = buildRoutePath('services', { serviceSlug: rel.slug || rel.id });
                  return (
                    <article
                      key={rel.id}
                      className="group gd-dark-surface rounded-2xl bg-[#091929] border border-[#16404A] p-5 flex flex-col justify-between gap-4 hover:border-[#00F6C5]/70 transition-colors"
                    >
                      <div className="space-y-2">
                        <h3 className="text-base font-semibold text-white group-hover:text-[#00F6C5] transition-colors">
                          <a
                            href={relHref}
                            onClick={(e) => {
                              if (isPlainLeftClick(e)) {
                                e.preventDefault();
                                openServiceDetails(rel);
                              }
                            }}
                          >
                            {rel.title}
                          </a>
                        </h3>
                        <p className="text-xs text-[#AABBC7] line-clamp-2 leading-relaxed">{rel.shortSummary}</p>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#16404A]">
                        <a
                          href={relHref}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              openServiceDetails(rel);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#00F6C5]"
                        >
                          View details <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          onClick={(e) => openShareModal(rel, e)}
                          aria-label={`Share ${rel.title}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Share
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        <ServiceShareModal service={shareTarget} onClose={() => setShareTarget(null)} />
        {cyberTarget && createPortal(
          <div
            className="fixed inset-0 z-[60] bg-[#091929]/55 gd-modal-backdrop flex items-center justify-center p-3 sm:p-6 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cyber-modal-title"
            onClick={closeCyberModal}
          >
            <div
              className="gd-dark-surface gd-modal-panel bg-[#0F2532] text-white border border-[#16404A] rounded-2xl w-full max-w-xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden shadow-2xl shadow-[#091929]/45"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 sm:px-6 py-4 border-b border-[#16404A] flex items-start justify-between gap-4 shrink-0 bg-[#091929]">
                <div>
                  <p className="text-xs text-[#00F6C5]">Online Cyber Assistance Request</p>
                  <h2 id="cyber-modal-title" className="text-lg font-semibold text-[#F4F7FA] mt-0.5">
                    {cyberTarget.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeCyberModal}
                  className="w-9 h-9 rounded-lg border border-[#16404A] bg-[#0F2532] flex items-center justify-center text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer shrink-0"
                  aria-label="Close cyber request form"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div ref={cyberScrollRef} className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto overscroll-contain">
                {cyberSubmittedRef ? (
                  <div className="space-y-5 text-center py-4">
                    <div className="w-12 h-12 rounded-2xl bg-[#00F6C5]/15 border border-[#00F6C5]/40 flex items-center justify-center mx-auto">
                      <FileCheck2 className="w-6 h-6 text-[#00F6C5]" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-xl font-semibold text-[#F4F7FA]">Request Received</h3>
                      <p className="text-xs text-[#AABBC7]">Reference Number</p>
                      <p className="text-lg font-mono font-semibold text-[#00F6C5] tabular-nums">
                        {cyberSubmittedRef}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                      <a
                        href={buildWhatsAppUrl(
                          settings.whatsappDigits,
                          `Hello Genius Digital, my cyber assistance request reference is ${cyberSubmittedRef} for ${cyberTarget.title}.`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-5 py-2.5 text-sm gd-btn-primary"
                      >
                        Follow up on WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => setCyberTarget(null)}
                        className="px-5 py-2.5 text-sm gd-btn-secondary-dark cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleCyberSubmit} className="space-y-4">
                    <div className="bg-[#091929]/70 border border-[#00BFA5]/40 rounded-xl p-3.5 text-xs text-[#AABBC7] leading-relaxed">
                      We will confirm scope and requirements with you before starting (excludes any statutory portal fees). Do not paste passwords, eCitizen/iTax PINs, or ID scans here.
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <label className="block space-y-1">
                        <span className="text-xs text-[#AABBC7]">Full Name *</span>
                        <input type="text" required value={cyberName} onChange={(e) => setCyberName(e.target.value)} className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]" />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs text-[#AABBC7]">Phone / WhatsApp *</span>
                        <input type="tel" required value={cyberPhone} onChange={(e) => setCyberPhone(e.target.value)} placeholder="+254 7..." className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]" />
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <label className="block space-y-1">
                        <span className="text-xs text-[#AABBC7]">Email Address *</span>
                        <input type="email" required value={cyberEmail} onChange={(e) => setCyberEmail(e.target.value)} className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]" />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs text-[#AABBC7]">Preferred Contact</span>
                        <select value={cyberPreferred} onChange={(e) => setCyberPreferred(e.target.value as 'WhatsApp' | 'Email' | 'Phone')} className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]">
                          <option value="WhatsApp">WhatsApp</option>
                          <option value="Email">Email</option>
                          <option value="Phone">Phone</option>
                        </select>
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-xs text-[#AABBC7]">What assistance do you need? *</span>
                      <textarea required rows={3} value={cyberDetails} onChange={(e) => setCyberDetails(e.target.value)} placeholder="Briefly describe the online application or document task (no passwords or sensitive PINs)." className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]" />
                    </label>
                    <label className="flex items-start gap-2.5 text-xs text-[#AABBC7] leading-relaxed cursor-pointer">
                      <input type="checkbox" checked={cyberConsent} onChange={(e) => setCyberConsent(e.target.checked)} className="mt-0.5 accent-[#00F6C5]" />
                      <span>
                        I understand Genius Digital provides administrative assistance only (not a government agency, no guaranteed approvals) and I consent to minimal contact info being stored to respond to this request.
                      </span>
                    </label>
                    {cyberError && (
                      <p className="text-xs text-[#F4F7FA] bg-[#091929] border border-red-400/50 rounded-lg px-3 py-2">{cyberError}</p>
                    )}
                    <div className="flex items-center justify-end gap-3 pt-2">
                      <button type="button" onClick={() => setCyberTarget(null)} className="px-4 py-2 text-xs gd-btn-secondary-dark cursor-pointer">Cancel</button>
                      <button type="submit" disabled={cyberSubmitting} className="px-5 py-2.5 text-xs gd-btn-primary disabled:opacity-50 cursor-pointer">
                        {cyberSubmitting ? 'Submitting...' : 'Submit Assistance Request'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
      </div>
    );
  }

  return (
    <div className="bg-white pb-16">
      {/* Header */}
      <section className="gd-ambient-hero border-b border-[#DCE5EE]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-5">
          <p className="text-sm font-semibold text-[#008975]">Services Directory</p>
          <h1
            className="font-semibold tracking-tight leading-[1.08] text-[#091929] max-w-4xl"
            style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.35rem)' }}
          >
            Four service divisions for <span className="gd-mint-text-glow">digital growth</span> and everyday online tasks
          </h1>
          <p className="text-base text-[#475569] leading-relaxed max-w-3xl">
            Browse all {publishedServices.length} services by category or search directly below. View full deliverables, discuss your project requirements, request a tailored quotation, or submit an online cyber assistance request.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 space-y-12">
        {/* Search + Category Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative w-full lg:max-w-md">
            <Search
              className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search websites, logos, dashboards, KRA, CV..."
              aria-label="Search services"
              className="w-full pl-10 pr-4 py-2.5 text-sm gd-input"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F4F7FA] border border-[#DCE5EE] rounded-xl">
            {['All', ...orderedCategories].map((cat) => {
              const active = selectedCategory === cat;
              const shortLabel =
                cat === 'Software Development and Technology'
                  ? 'Software & Tech'
                  : cat === 'Creative and Brand Design'
                    ? 'Creative & Brand'
                    : cat === 'Data and Digital Solutions'
                      ? 'Data & Digital'
                      : cat === 'Online Cyber and Government Services'
                        ? 'Cyber & Gov Assistance'
                        : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#091929] text-white'
                      : 'text-[#475569] hover:text-[#091929]'
                  }`}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Grouped Service Categories */}
        {grouped.length === 0 ? (
          <div className="bg-[#F4F7FA] border border-[#DCE5EE] rounded-2xl p-10 text-center space-y-3">
            <p className="text-base font-semibold text-[#091929]">No matching services found</p>
            <p className="text-sm text-[#475569]">Try clearing your search or selecting All categories.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
              }}
              className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="space-y-16">
            {grouped.map((group) => {
              const isCyber = group.category === CYBER_CATEGORY;
              const catMeta = categoryMetaMap.get(group.category.trim().toLowerCase());
              const catDescription = catMeta?.description || CATEGORY_DESCRIPTIONS[group.category];
              return (
                <section key={group.category} className="space-y-6">
                  <div className="border-b border-[#DCE5EE] pb-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className="space-y-1.5 max-w-3xl">
                      <p className="text-xs font-mono font-semibold tabular-nums text-[#008975]">
                        {group.items.length} service{group.items.length === 1 ? '' : 's'}
                      </p>
                      <h2 className="text-2xl sm:text-3xl font-semibold text-[#091929]">
                        {group.category}
                      </h2>
                      {catDescription && (
                        <p className="text-sm text-[#475569] leading-relaxed">
                          {catDescription}
                        </p>
                      )}
                    </div>
                    {catMeta?.imageUrl && (
                      <div className="w-full md:w-40 h-20 rounded-xl overflow-hidden border border-[#DCE5EE] bg-[#091929] shrink-0">
                        <CmsImage
                          src={catMeta.imageUrl}
                          alt={group.category}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                  </div>

                  {/* Required independent-assistance compliance notice for Cyber & Government Services */}
                  {isCyber && (
                    <div className="bg-[#F4F7FA] border border-[#00BFA5]/55 rounded-2xl p-5 flex items-start gap-3.5">
                      <ShieldAlert className="w-5 h-5 text-[#008975] shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-[#091929]">
                          Important Assistance Notice
                        </p>
                        <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">
                          {CYBER_SERVICES_DISCLAIMER}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {group.items.map((service) => {
                      const detailHref = buildRoutePath('services', { serviceSlug: service.slug || service.id });
                      return (
                        <article
                          key={service.id}
                          className="group gd-dark-surface bg-[#091929] border border-[#16404A] rounded-2xl overflow-hidden flex flex-col h-full gd-card-hover shadow-lg shadow-[#091929]/10"
                        >
                          <div className="relative">
                            <a
                              href={detailHref}
                              onClick={(e) => {
                                if (isPlainLeftClick(e)) {
                                  e.preventDefault();
                                  openServiceDetails(service);
                                }
                              }}
                              className="block"
                            >
                              <BrandedMedia
                                key={getServiceImage(service)}
                                src={getServiceImage(service)}
                                alt={`${service.title} — Genius Digital`}
                                fallbackLabel={service.title}
                                className="aspect-[16/10] border-b border-[#16404A]"
                              />
                            </a>
                            <button
                              type="button"
                              onClick={(e) => openShareModal(service, e)}
                              aria-label={`Share ${service.title}`}
                              title={`Share ${service.title}`}
                              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#091929]/85 backdrop-blur-sm border border-[#00F6C5]/45 text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] text-[11px] font-semibold transition-colors cursor-pointer shadow-md"
                            >
                              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Share</span>
                            </button>
                          </div>

                          <div className="p-6 flex flex-col flex-1 justify-between gap-5">
                            <div className="space-y-2.5">
                              <h3 className="text-lg font-semibold text-white group-hover:text-[#00F6C5] transition-colors">
                                <a
                                  href={detailHref}
                                  onClick={(e) => {
                                    if (isPlainLeftClick(e)) {
                                      e.preventDefault();
                                      openServiceDetails(service);
                                    }
                                  }}
                                >
                                  {service.title}
                                </a>
                              </h3>
                              <p className="text-sm text-[#AABBC7] leading-relaxed">
                                {service.shortSummary}
                              </p>
                            </div>

                            <div className="pt-4 border-t border-[#16404A] flex flex-wrap items-center gap-2">
                              <a
                                href={detailHref}
                                onClick={(e) => {
                                  if (isPlainLeftClick(e)) {
                                    e.preventDefault();
                                    openServiceDetails(service);
                                  }
                                }}
                                className="px-3.5 py-2 text-xs gd-btn-secondary-dark whitespace-nowrap shrink-0"
                              >
                                View Details
                              </a>
                              <button
                                type="button"
                                onClick={(e) => openShareModal(service, e)}
                                aria-label={`Share ${service.title}`}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#00F6C5]/40 bg-[#0F2532] text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Share
                              </button>
                              {isCyber ? (
                                <button
                                  type="button"
                                  onClick={() => openCyberModal(service)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Request Assistance
                                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onStartQuoteWithService(service.id)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Request a Quote
                                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {/* Services FAQs */}
        {faqs.length > 0 && (
          <section className="pt-10 border-t border-[#DCE5EE] space-y-6">
            <div className="max-w-2xl space-y-2">
              <p className="text-sm font-semibold text-[#008975]">Frequently Asked Questions</p>
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#091929]">
                Common questions about our services and process
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {faqs.map((faq) => {
                const open = openFaqId === faq.id;
                return (
                  <div
                    key={faq.id}
                    className="bg-[#F4F7FA] border border-[#DCE5EE] rounded-2xl overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(open ? null : faq.id)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                      aria-expanded={open}
                    >
                      <span className="text-sm font-semibold text-[#091929]">{faq.question}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#008975] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {open && (
                      <div className="px-5 pb-4 text-xs sm:text-sm text-[#334155] leading-relaxed border-t border-[#DCE5EE] pt-3">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-6 border-t border-[#DCE5EE]">
          <p className="text-sm text-[#475569]">
            Need multiple services in one proposal? Combine them inside a single quotation request.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('pricing')}
            className="text-sm font-semibold text-[#008975] hover:text-[#091929] underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            View full pricing guide
          </button>
        </div>
      </div>

      {/* Service Details Modal (legacy fallback when rendered without URL routing) */}
      {detailService && createPortal(
        <div
          className="fixed inset-0 z-[60] bg-[#091929]/55 gd-modal-backdrop flex items-center justify-center p-3 sm:p-6 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-detail-title"
          onClick={closeDetailModal}
        >
          <div
            className="gd-dark-surface gd-modal-panel bg-[#0F2532] text-white border border-[#16404A] rounded-2xl w-full max-w-3xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden shadow-2xl shadow-[#091929]/45"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 sm:px-6 py-4 border-b border-[#16404A] flex items-start justify-between gap-4 shrink-0 bg-[#091929]">
              <div className="min-w-0">
                <p className="text-xs text-[#00F6C5]">{detailService.category}</p>
                <h2 id="service-detail-title" className="text-xl sm:text-2xl font-semibold text-[#F4F7FA] mt-0.5 truncate">
                  {detailService.title}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openShareModal(detailService)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#00F6C5]/50 bg-[#0F2532] text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Share
                </button>
                <button
                  type="button"
                  onClick={closeDetailModal}
                  className="w-9 h-9 rounded-lg border border-[#16404A] bg-[#0F2532] flex items-center justify-center text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer shrink-0"
                  aria-label="Close service details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              ref={detailScrollRef}
              className="p-5 sm:p-6 space-y-6 flex-1 min-h-0 overflow-y-auto overscroll-contain"
            >
              {(() => {
                const primary = getServiceImage(detailService);
                const images = [primary, ...(detailService.galleryUrls || [])].filter(
                  (u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx,
                );
                const currentImg = activeDetailImage && images.includes(activeDetailImage) ? activeDetailImage : primary;
                return (
                  <div className="space-y-2.5">
                    <BrandedMedia
                      key={currentImg}
                      src={currentImg}
                      alt={`${detailService.title} — Genius Digital`}
                      fallbackLabel={detailService.title}
                      className="aspect-[16/9] rounded-xl overflow-hidden border border-[#16404A]"
                    />
                    {images.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {images.map((imgUrl, idx) => (
                          <button
                            key={`${imgUrl}-${idx}`}
                            type="button"
                            onClick={() => setActiveDetailImage(imgUrl)}
                            className={`w-20 h-12 rounded-lg overflow-hidden border shrink-0 cursor-pointer transition-colors ${
                              currentImg === imgUrl
                                ? 'border-[#00F6C5]'
                                : 'border-[#16404A] opacity-75 hover:opacity-100'
                            }`}
                          >
                            <BrandedMedia
                              src={imgUrl}
                              alt={`${detailService.title} view ${idx + 1}`}
                              fallbackLabel={`${idx + 1}`}
                              className="w-full h-full"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <p className="text-sm text-[#AABBC7] leading-relaxed">{detailService.description}</p>

              {detailService.category === CYBER_CATEGORY && (
                <div className="bg-[#091929]/70 border border-[#00BFA5]/40 rounded-xl p-4 text-xs text-[#AABBC7] leading-relaxed">
                  {CYBER_SERVICES_DISCLAIMER}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                <div className="md:col-span-7 space-y-3">
                  <h3 className="text-xs font-semibold text-[#00F6C5] uppercase tracking-wider">
                    Typical Deliverables
                  </h3>
                  <ul className="space-y-2">
                    {detailService.deliverables.map((d) => (
                      <li key={d} className="flex items-start gap-2 text-sm text-[#F4F7FA]/90">
                        <Check className="w-4 h-4 text-[#00F6C5] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{d}</span>
                      </li>
                    ))}
                  </ul>
                  {detailService.processNote && (
                    <p className="text-xs text-[#AABBC7] pt-2 leading-relaxed">
                      <span className="text-[#F4F7FA] font-medium">Process: </span>
                      {detailService.processNote}
                    </p>
                  )}
                  {detailService.tags && detailService.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {detailService.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded bg-[#091929] border border-[#16404A] text-[11px] text-[#AABBC7]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="md:col-span-5 bg-[#091929]/60 border border-[#16404A] rounded-xl p-5 space-y-4 h-fit">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#00F6C5] uppercase tracking-wider">
                      Tailored Quotation
                    </p>
                    <p className="text-base font-semibold text-white leading-snug">
                      Discuss Your Project
                    </p>
                    <p className="text-xs text-[#AABBC7] leading-relaxed">
                      Every project is scoped individually. Share your goals and requirements to receive a personalised quotation.
                    </p>
                    {detailService.scopeNote && (
                      <p className="text-xs text-[#AABBC7] pt-2 border-t border-[#16404A]/70 leading-relaxed">
                        {detailService.scopeNote}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {detailService.category === CYBER_CATEGORY ? (
                      <button
                        type="button"
                        onClick={() => {
                          const target = detailService;
                          setLocalDetailService(null);
                          openCyberModal(target);
                        }}
                        className="w-full px-4 py-2.5 text-sm gd-btn-primary cursor-pointer"
                      >
                        Request Assistance
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const id = detailService.id;
                          setLocalDetailService(null);
                          onStartQuoteWithService(id);
                        }}
                        className="w-full px-4 py-2.5 text-sm gd-btn-primary cursor-pointer"
                      >
                        Request a Quote
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setLocalDetailService(null);
                        onNavigate('contact');
                      }}
                      className="w-full px-4 py-2.5 text-sm gd-btn-secondary-dark cursor-pointer"
                    >
                      Discuss Your Project
                    </button>
                  </div>
                </div>
              </div>

              {relatedServices.length > 0 && (
                <div className="pt-5 border-t border-[#16404A] space-y-3">
                  <h3 className="text-xs font-semibold text-[#00F6C5] uppercase tracking-wider">
                    Related Services
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {relatedServices.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => openServiceDetails(rel)}
                        className="text-left p-3.5 rounded-xl bg-[#091929]/70 border border-[#16404A] hover:border-[#00F6C5]/60 transition-colors cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-[#F4F7FA]">{rel.title}</p>
                        <p className="text-xs text-[#00F6C5] mt-1 inline-flex items-center gap-1">
                          View details <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Dedicated Online Cyber Service Request Modal */}
      {cyberTarget && createPortal(
        <div
          className="fixed inset-0 z-[60] bg-[#091929]/55 gd-modal-backdrop flex items-center justify-center p-3 sm:p-6 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cyber-modal-title"
          onClick={closeCyberModal}
        >
          <div
            className="gd-dark-surface gd-modal-panel bg-[#0F2532] text-white border border-[#16404A] rounded-2xl w-full max-w-xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden shadow-2xl shadow-[#091929]/45"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 sm:px-6 py-4 border-b border-[#16404A] flex items-start justify-between gap-4 shrink-0 bg-[#091929]">
              <div>
                <p className="text-xs text-[#00F6C5]">Online Cyber Assistance Request</p>
                <h2 id="cyber-modal-title" className="text-lg font-semibold text-[#F4F7FA] mt-0.5">
                  {cyberTarget.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeCyberModal}
                className="w-9 h-9 rounded-lg border border-[#16404A] bg-[#0F2532] flex items-center justify-center text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer shrink-0"
                aria-label="Close cyber request form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div ref={cyberScrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">

            <div className="p-6">
              {cyberSubmittedRef ? (
                <div className="space-y-5 text-center py-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#00F6C5]/15 border border-[#00F6C5]/40 flex items-center justify-center mx-auto">
                    <FileCheck2 className="w-6 h-6 text-[#00F6C5]" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-xl font-semibold text-[#F4F7FA]">Request Received</h3>
                    <p className="text-xs text-[#AABBC7]">Reference Number</p>
                    <p className="text-lg font-mono font-semibold text-[#00F6C5] tabular-nums">
                      {cyberSubmittedRef}
                    </p>
                  </div>
                  <p className="text-xs sm:text-sm text-[#AABBC7] leading-relaxed">
                    Thank you, {cyberName}. We will contact you via {cyberPreferred} to confirm the steps needed for {cyberTarget.title}. Please do not share passwords in public messages.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <a
                      href={buildWhatsAppUrl(
                        settings.whatsappDigits,
                        `Hello Genius Digital, my cyber assistance request reference is ${cyberSubmittedRef} for ${cyberTarget.title}.`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-2.5 text-sm gd-btn-primary"
                    >
                      Follow up on WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => setCyberTarget(null)}
                      className="px-5 py-2.5 text-sm gd-btn-secondary-dark cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCyberSubmit} className="space-y-4">
                  <div className="bg-[#091929]/70 border border-[#00BFA5]/40 rounded-xl p-3.5 text-xs text-[#AABBC7] leading-relaxed">
                    We will confirm scope and requirements with you before starting (excludes any statutory portal fees). Do not paste passwords, eCitizen/iTax PINs, or ID scans here.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block space-y-1">
                      <span className="text-xs text-[#AABBC7]">Full Name *</span>
                      <input
                        type="text"
                        required
                        value={cyberName}
                        onChange={(e) => setCyberName(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs text-[#AABBC7]">Phone / WhatsApp *</span>
                      <input
                        type="tel"
                        required
                        value={cyberPhone}
                        onChange={(e) => setCyberPhone(e.target.value)}
                        placeholder="+254 7..."
                        className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block space-y-1">
                      <span className="text-xs text-[#AABBC7]">Email Address *</span>
                      <input
                        type="email"
                        required
                        value={cyberEmail}
                        onChange={(e) => setCyberEmail(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs text-[#AABBC7]">Preferred Contact</span>
                      <select
                        value={cyberPreferred}
                        onChange={(e) => setCyberPreferred(e.target.value as 'WhatsApp' | 'Email' | 'Phone')}
                        className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                      >
                        <option value="WhatsApp">WhatsApp</option>
                        <option value="Email">Email</option>
                        <option value="Phone">Phone</option>
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs text-[#AABBC7]">What assistance do you need? *</span>
                    <textarea
                      required
                      rows={3}
                      value={cyberDetails}
                      onChange={(e) => setCyberDetails(e.target.value)}
                      placeholder="Briefly describe the online application or document task (no passwords or sensitive PINs)."
                      className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs text-[#AABBC7]">Documents already available (optional note)</span>
                    <input
                      type="text"
                      value={cyberDocsNote}
                      onChange={(e) => setCyberDocsNote(e.target.value)}
                      placeholder="e.g., Current CV in Word format, school details ready"
                      className="w-full px-3.5 py-2 rounded-lg bg-[#091929] border border-[#16404A] text-sm text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-[#AABBC7] leading-relaxed cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cyberConsent}
                      onChange={(e) => setCyberConsent(e.target.checked)}
                      className="mt-0.5 accent-[#00F6C5]"
                    />
                    <span>
                      I understand Genius Digital provides administrative assistance only (not a government agency, no guaranteed approvals) and I consent to minimal contact info being stored to respond to this request.
                    </span>
                  </label>

                  {cyberError && (
                    <p className="text-xs text-[#F4F7FA] bg-[#091929] border border-red-400/50 rounded-lg px-3 py-2">
                      {cyberError}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setCyberTarget(null)}
                      className="px-4 py-2 text-xs gd-btn-secondary-dark cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={cyberSubmitting}
                      className="px-5 py-2.5 text-xs gd-btn-primary disabled:opacity-50 cursor-pointer"
                    >
                      {cyberSubmitting ? 'Submitting...' : 'Submit Assistance Request'}
                    </button>
                  </div>
                </form>
              )}
            </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
      <ServiceShareModal service={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
