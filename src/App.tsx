/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from './lib/firebase';
import { fetchPublicCatalog } from './lib/repository';
import { fetchPublicCmsData } from './lib/cmsRepository';
import { fetchPublishedHomepageConfig, normalizeHomepageConfig } from './lib/homepageRepository';
import { fetchPublicServiceCategories } from './lib/servicesRepository';
import { fetchPublicPortfolioCategories } from './lib/portfolioRepository';
import {
  fetchPublishedTeamMembers,
  fetchPublishedWebsiteInfo,
  normalizeWebsiteInfoDoc,
} from './lib/websiteInfoRepository';
import { readPublicCache, writePublicCache } from './lib/publicCache';
import { trackPageView } from './lib/analytics';
import { buildRoutePath, resolveLocation } from './lib/routing';
import { resolveOfficialPublicEmail } from './lib/format';
import { buildServiceSocialMetadata } from './lib/share';
import {
  BLOG_HERO_OG_IMAGE_URL,
  buildRouteJsonLd,
  buildSiteJsonLd,
  DEFAULT_OG_IMAGE_URL,
  resolveBlogOgImageUrl,
  resolveRouteSeoMeta,
} from './lib/seo';
import type {
  BlogPostRecord,
  FaqItem,
  HomepageConfigRecord,
  PageRoute,
  PortfolioCategoryRecord,
  PortfolioItem,
  PricingPackageRecord,
  ServiceCategoryRecord,
  ServiceItem,
  SiteSettings,
  TeamMemberRecord,
  WebsiteInfoContentRecord,
} from './types/models';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ChatbotWidget } from './components/ChatbotWidget';
import { NetworkBackground } from './components/NetworkBackground';
import { HomePage } from './pages/HomePage';

function isDynamicImportError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return (
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /Loading chunk .* failed/i.test(message)
  );
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  moduleKey: string,
) {
  return lazy(async () => {
    const storageKey = `gd-lazy-reload:${moduleKey}`;
    try {
      const mod = await importer();
      try {
        window.sessionStorage.removeItem(storageKey);
      } catch {
        // ignore storage errors
      }
      return mod;
    } catch (firstError) {
      if (!isDynamicImportError(firstError)) throw firstError;

      // Retry once after a brief delay for transient dev-server or network blips
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      try {
        const mod = await importer();
        try {
          window.sessionStorage.removeItem(storageKey);
        } catch {
          // ignore storage errors
        }
        return mod;
      } catch (retryError) {
        if (isDynamicImportError(retryError)) {
          try {
            if (!window.sessionStorage.getItem(storageKey)) {
              window.sessionStorage.setItem(storageKey, '1');
              window.location.reload();
              return new Promise<{ default: T }>(() => {});
            }
            window.sessionStorage.removeItem(storageKey);
          } catch {
            // ignore storage errors and fall through to ErrorBoundary
          }
        }
        throw retryError;
      }
    }
  });
}

const AboutPage = lazyWithRetry(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })), 'AboutPage');
const ServicesPage = lazyWithRetry(() => import('./pages/ServicesPage').then((m) => ({ default: m.ServicesPage })), 'ServicesPage');
const PortfolioPage = lazyWithRetry(() => import('./pages/PortfolioPage').then((m) => ({ default: m.PortfolioPage })), 'PortfolioPage');
const PricingPage = lazyWithRetry(() => import('./pages/PricingPage').then((m) => ({ default: m.PricingPage })), 'PricingPage');
const BlogPage = lazyWithRetry(() => import('./pages/BlogPage').then((m) => ({ default: m.BlogPage })), 'BlogPage');
const CyberServicesPage = lazyWithRetry(
  () => import('./pages/CyberServicesPage').then((m) => ({ default: m.CyberServicesPage })),
  'CyberServicesPage',
);
const QuotePage = lazyWithRetry(() => import('./pages/QuotePage').then((m) => ({ default: m.QuotePage })), 'QuotePage');
const ContactPage = lazyWithRetry(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })), 'ContactPage');
const PrivacyPage = lazyWithRetry(() => import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })), 'PrivacyPage');
const AdminPage = lazyWithRetry(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })), 'AdminPage');
const ClientPortalPage = lazyWithRetry(
  () => import('./pages/ClientPortalPage').then((m) => ({ default: m.ClientPortalPage })),
  'ClientPortalPage',
);
const NotFoundPage = lazyWithRetry(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })), 'NotFoundPage');
const ProjectDetailModal = lazyWithRetry(
  () => import('./components/ProjectDetailModal').then((m) => ({ default: m.ProjectDetailModal })),
  'ProjectDetailModal',
);

function PageLoadingFallback({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 px-6 ${
        fullScreen ? 'min-h-screen bg-[#091929] text-[#F4F7FA]' : 'min-h-[45vh] bg-white text-[#091929]'
      }`}
      role="status"
      aria-live="polite"
    >
      <div
        className={`w-7 h-7 rounded-full border-2 animate-spin ${
          fullScreen ? 'border-[#16404A] border-t-[#00F6C5]' : 'border-[#DCE5EE] border-t-[#00BFA5]'
        }`}
      />
      <span className={`text-xs font-medium ${fullScreen ? 'text-[#AABBC7]' : 'text-[#475569]'}`}>
        Loading page…
      </span>
    </div>
  );
}

function readCurrentLocation() {
  const resolved = resolveLocation(
    window.location.pathname,
    window.location.search,
    window.location.hash,
  );
  if (resolved.legacyRedirectUrl) {
    const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (currentFull !== resolved.legacyRedirectUrl) {
      window.history.replaceState({}, '', resolved.legacyRedirectUrl);
    }
  }
  return {
    route: resolved.route,
    portalToken: resolved.portalToken,
    serviceSlug: resolved.serviceSlug,
    blogSlug: resolved.blogSlug,
    cyberSlug: resolved.cyberSlug,
    pathname: resolved.legacyRedirectUrl
      ? resolved.legacyRedirectUrl.split('?')[0]
      : window.location.pathname,
  };
}

function snapTsToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && 'toDate' in (val as Record<string, unknown>)) {
    const fn = (val as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      try {
        return fn().toISOString();
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export default function App() {
  const [initialState] = useState(() => readCurrentLocation());
  const [route, setRoute] = useState<PageRoute>(initialState.route);
  const [portalToken, setPortalToken] = useState<string>(initialState.portalToken);
  const [serviceSlug, setServiceSlug] = useState<string>(initialState.serviceSlug);
  const [blogSlug, setBlogSlug] = useState<string>(initialState.blogSlug);
  const [cyberSlug, setCyberSlug] = useState<string>(initialState.cyberSlug);
  const [missingPath, setMissingPath] = useState<string>(initialState.pathname);
  const [initialCache] = useState(() => readPublicCache());
  const [settingsLoaded, setSettingsLoaded] = useState<boolean>(Boolean(initialCache?.settings));
  const [servicesLoaded, setServicesLoaded] = useState<boolean>(Boolean(initialCache?.services));
  const [portfolioLoaded, setPortfolioLoaded] = useState<boolean>(Boolean(initialCache?.portfolio));
  const [faqsLoaded, setFaqsLoaded] = useState<boolean>(Boolean(initialCache?.faqs));
  const [catalogLoaded, setCatalogLoaded] = useState<boolean>(
    Boolean(
      initialCache?.settings &&
        initialCache?.services &&
        initialCache?.portfolio &&
        initialCache?.faqs,
    ),
  );
  const [catalogError, setCatalogError] = useState<boolean>(false);
  const [retryingCatalog, setRetryingCatalog] = useState<boolean>(false);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [settings, setSettings] = useState<SiteSettings | null>(initialCache?.settings ?? null);
  const [services, setServices] = useState<ServiceItem[]>(initialCache?.services ?? []);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>(initialCache?.portfolio ?? []);
  const [faqs, setFaqs] = useState<FaqItem[]>(initialCache?.faqs ?? []);
  const [pricingPackages, setPricingPackages] = useState<PricingPackageRecord[]>(
    initialCache?.pricingPackages ?? [],
  );
  const [blogPosts, setBlogPosts] = useState<BlogPostRecord[]>(initialCache?.blogPosts ?? []);
  const [homepageConfig, setHomepageConfig] = useState<HomepageConfigRecord | null>(
    initialCache?.homepageConfig ?? null,
  );
  const [serviceCategories, setServiceCategories] = useState<ServiceCategoryRecord[]>(
    initialCache?.serviceCategories ?? [],
  );
  const [portfolioCategories, setPortfolioCategories] = useState<PortfolioCategoryRecord[]>(
    initialCache?.portfolioCategories ?? [],
  );
  const [websiteInfo, setWebsiteInfo] = useState<WebsiteInfoContentRecord | null>(
    initialCache?.websiteInfo ?? null,
  );
  const [teamMembers, setTeamMembers] = useState<TeamMemberRecord[]>(
    initialCache?.teamMembers ?? [],
  );

  const [preselectedServiceId, setPreselectedServiceId] = useState<string | null>(null);
  const [preselectedPackage, setPreselectedPackage] = useState<PricingPackageRecord | null>(null);
  const [initialServiceCategory, setInitialServiceCategory] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<PortfolioItem | null>(null);

  const loadCatalog = useCallback(async (resubscribe = false) => {
    setRetryingCatalog(true);
    try {
      const [
        catalogRes,
        cmsRes,
        homeRes,
        serviceCatRes,
        portfolioCatRes,
        infoRes,
        teamRes,
      ] = await Promise.allSettled([
        fetchPublicCatalog(),
        fetchPublicCmsData(),
        fetchPublishedHomepageConfig(),
        fetchPublicServiceCategories(),
        fetchPublicPortfolioCategories(),
        fetchPublishedWebsiteInfo(),
        fetchPublishedTeamMembers(),
      ]);

      let hadFailure = false;
      if (catalogRes.status === 'fulfilled') {
        const data = catalogRes.value;
        if (data.settings) {
          setSettings(data.settings);
          writePublicCache({ settings: data.settings });
        }
        setSettingsLoaded(true);
        if (!data.hadError) {
          setServices(data.services);
          setPortfolio(data.portfolio);
          setFaqs(data.faqs);
          setServicesLoaded(true);
          setPortfolioLoaded(true);
          setFaqsLoaded(true);
          writePublicCache({
            services: data.services,
            portfolio: data.portfolio,
            faqs: data.faqs,
          });
        } else {
          hadFailure = true;
        }
      } else {
        hadFailure = true;
        setSettingsLoaded(true);
      }

      if (cmsRes.status === 'fulfilled') {
        setPricingPackages(cmsRes.value.pricingPackages);
        setBlogPosts(cmsRes.value.blogPosts);
        writePublicCache({
          pricingPackages: cmsRes.value.pricingPackages,
          blogPosts: cmsRes.value.blogPosts,
        });
      }
      if (homeRes.status === 'fulfilled' && homeRes.value) {
        setHomepageConfig(homeRes.value);
        writePublicCache({ homepageConfig: homeRes.value });
      }
      if (serviceCatRes.status === 'fulfilled') {
        setServiceCategories(serviceCatRes.value);
        writePublicCache({ serviceCategories: serviceCatRes.value });
      }
      if (portfolioCatRes.status === 'fulfilled') {
        setPortfolioCategories(portfolioCatRes.value);
        writePublicCache({ portfolioCategories: portfolioCatRes.value });
      }
      if (infoRes.status === 'fulfilled' && infoRes.value) {
        setWebsiteInfo(infoRes.value);
        writePublicCache({ websiteInfo: infoRes.value });
      }
      if (teamRes.status === 'fulfilled') {
        setTeamMembers(teamRes.value);
        writePublicCache({ teamMembers: teamRes.value });
      }

      setCatalogError(hadFailure);
      setServicesLoaded(true);
      setPortfolioLoaded(true);
      setFaqsLoaded(true);
      setCatalogLoaded(true);
      if (resubscribe && !hadFailure) {
        setSyncVersion((v) => v + 1);
      }
    } catch {
      setCatalogError(true);
      setSettingsLoaded(true);
      setServicesLoaded(true);
      setPortfolioLoaded(true);
      setFaqsLoaded(true);
      setCatalogLoaded(true);
    } finally {
      setRetryingCatalog(false);
    }
  }, []);

  // Non-blocking two-tier real-time Firestore sync with timeout watchdog
  useEffect(() => {
    let active = true;
    const unsubscribers: Array<() => void> = [];
    const loadedFlags = {
      settings: false,
      services: false,
      portfolio: false,
      faqs: false,
    };
    const markIfReady = () => {
      if (loadedFlags.settings && loadedFlags.services && loadedFlags.portfolio && loadedFlags.faqs) {
        setCatalogLoaded(true);
      }
    };

    // Timeout watchdog: ensure a stalled or blocked connection never leaves placeholders hanging forever
    const watchdogTimer = window.setTimeout(() => {
      if (!active) return;
      if (!loadedFlags.settings || !loadedFlags.services || !loadedFlags.portfolio) {
        setSettingsLoaded(true);
        setServicesLoaded(true);
        setPortfolioLoaded(true);
        setFaqsLoaded(true);
        setCatalogLoaded(true);
        setCatalogError((prev) => prev || !loadedFlags.settings);
      }
    }, 7000);

    // Tier 1: Critical above-the-fold public documents (attached immediately)
    unsubscribers.push(
      onSnapshot(
        doc(db, 'settings', 'site'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data() as SiteSettings;
            const nextSettings: SiteSettings = {
              ...d,
              email: resolveOfficialPublicEmail(d.email),
              updatedAt: snapTsToIso(d.updatedAt),
            };
            setSettings(nextSettings);
            writePublicCache({ settings: nextSettings });
            setCatalogError(false);
            loadedFlags.settings = true;
            setSettingsLoaded(true);
            markIfReady();
          } else if (!snap.metadata.fromCache) {
            setSettings(null);
            loadedFlags.settings = true;
            setSettingsLoaded(true);
            markIfReady();
          }
        },
        (err) => {
          console.error('Live settings sync error:', err);
          setCatalogError(true);
          loadedFlags.settings = true;
          setSettingsLoaded(true);
          markIfReady();
        },
      ),
    );

    unsubscribers.push(
      onSnapshot(
        doc(db, 'homepageConfigs', 'published'),
        (snap) => {
          if (snap.exists()) {
            const raw = snap.data() as Partial<HomepageConfigRecord>;
            if (raw.status === 'published') {
              const nextHome = normalizeHomepageConfig(raw);
              setHomepageConfig(nextHome);
              writePublicCache({ homepageConfig: nextHome });
            } else if (!snap.metadata.fromCache) {
              setHomepageConfig(null);
              writePublicCache({ homepageConfig: null });
            }
          } else if (!snap.metadata.fromCache) {
            setHomepageConfig(null);
            writePublicCache({ homepageConfig: null });
          }
        },
        () => {
          // Keep cached homepageConfig if available; never blank out on transient error
        },
      ),
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'services'), where('active', '==', true), limit(200)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as ServiceItem), id: d.id, updatedAt: snapTsToIso(d.data().updatedAt) }))
            .filter((svc) => !svc.archived && (!svc.publicationStatus || svc.publicationStatus === 'published'))
            .sort((a, b) => a.sortOrder - b.sortOrder);
          if (list.length > 0 || !snap.metadata.fromCache) {
            setServices(list);
            writePublicCache({ services: list });
          }
          loadedFlags.services = true;
          setServicesLoaded(true);
          markIfReady();
        },
        (err) => {
          console.error('Live services sync error:', err);
          setCatalogError(true);
          loadedFlags.services = true;
          setServicesLoaded(true);
          markIfReady();
        },
      ),
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'portfolio'), where('active', '==', true), limit(80)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({
              ...(d.data() as PortfolioItem),
              id: d.id,
              createdAt: snapTsToIso(d.data().createdAt),
              updatedAt: snapTsToIso(d.data().updatedAt),
            }))
            .filter((p) => p.active && (!p.publicationStatus || p.publicationStatus === 'published'))
            .sort((a, b) => a.sortOrder - b.sortOrder);
          if (list.length > 0 || !snap.metadata.fromCache) {
            setPortfolio(list);
            writePublicCache({ portfolio: list });
          }
          loadedFlags.portfolio = true;
          setPortfolioLoaded(true);
          markIfReady();
        },
        (err) => {
          console.error('Live portfolio sync error:', err);
          setCatalogError(true);
          loadedFlags.portfolio = true;
          setPortfolioLoaded(true);
          markIfReady();
        },
      ),
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'faqs'), where('active', '==', true), limit(80)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as FaqItem), id: d.id, updatedAt: snapTsToIso(d.data().updatedAt) }))
            .sort((a, b) => a.sortOrder - b.sortOrder);
          if (list.length > 0 || !snap.metadata.fromCache) {
            setFaqs(list);
            writePublicCache({ faqs: list });
          }
          loadedFlags.faqs = true;
          setFaqsLoaded(true);
          markIfReady();
        },
        (err) => {
          console.error('Live FAQs sync error:', err);
          loadedFlags.faqs = true;
          setFaqsLoaded(true);
          markIfReady();
        },
      ),
    );

    // Tier 2: Secondary collections deferred briefly on home so they don't compete with Hero LCP on slow networks
    const startSecondarySubscriptions = () => {
      if (!active) return;

      unsubscribers.push(
        onSnapshot(
          doc(db, 'websiteInfo', 'published'),
          (snap) => {
            if (!snap.exists()) {
              if (!snap.metadata.fromCache) setWebsiteInfo(null);
              return;
            }
            const raw = snap.data() as Record<string, unknown>;
            if (raw.status !== 'published') {
              setWebsiteInfo(null);
              return;
            }
            const mapped = normalizeWebsiteInfoDoc('published', raw);
            setWebsiteInfo(mapped);
            writePublicCache({ websiteInfo: mapped });
          },
          () => {
            // Preserve any cached published websiteInfo on transient error
          },
        ),
      );

      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'serviceCategories'),
            where('published', '==', true),
            where('archived', '==', false),
            limit(60),
          ),
          (snap) => {
            const list = snap.docs
              .map((d) => ({
                ...(d.data() as ServiceCategoryRecord),
                id: d.id,
                updatedAt: snapTsToIso(d.data().updatedAt),
              }))
              .sort((a, b) => a.sortOrder - b.sortOrder);
            if (list.length > 0 || !snap.metadata.fromCache) {
              setServiceCategories(list);
              writePublicCache({ serviceCategories: list });
            }
          },
          () => {},
        ),
      );

      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'portfolioCategories'),
            where('active', '==', true),
            where('archived', '==', false),
            limit(80),
          ),
          (snap) => {
            const list = snap.docs
              .map((d) => ({
                ...(d.data() as PortfolioCategoryRecord),
                id: d.id,
                createdAt: snapTsToIso(d.data().createdAt),
                updatedAt: snapTsToIso(d.data().updatedAt),
              }))
              .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
            if (list.length > 0 || !snap.metadata.fromCache) {
              setPortfolioCategories(list);
              writePublicCache({ portfolioCategories: list });
            }
          },
          () => {},
        ),
      );

      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'pricingPackages'), where('active', '==', true), limit(50)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({
                ...(d.data() as PricingPackageRecord),
                id: d.id,
                createdAt: snapTsToIso(d.data().createdAt),
                updatedAt: snapTsToIso(d.data().updatedAt),
              }))
              .filter((p) => p.active && (!p.publicationStatus || p.publicationStatus === 'published'))
              .sort((a, b) => a.sortOrder - b.sortOrder);
            if (list.length > 0 || !snap.metadata.fromCache) {
              setPricingPackages(list);
              writePublicCache({ pricingPackages: list });
            }
          },
          () => {},
        ),
      );

      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'blogPosts'), where('published', '==', true), limit(60)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ ...(d.data() as BlogPostRecord), id: d.id, updatedAt: snapTsToIso(d.data().updatedAt) }))
              .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
            if (list.length > 0 || !snap.metadata.fromCache) {
              setBlogPosts(list);
              writePublicCache({ blogPosts: list });
            }
          },
          () => {},
        ),
      );

      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'teamMembers'),
            where('published', '==', true),
            where('archived', '==', false),
            limit(50),
          ),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ ...(d.data() as TeamMemberRecord), id: d.id }))
              .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
            if (list.length > 0 || !snap.metadata.fromCache) {
              setTeamMembers(list);
              writePublicCache({ teamMembers: list });
            }
          },
          () => {},
        ),
      );
    };

    let secondaryTimer: number | null = null;
    if (initialState.route === 'home') {
      secondaryTimer = window.setTimeout(startSecondarySubscriptions, 150);
    } else {
      startSecondarySubscriptions();
    }

    return () => {
      active = false;
      window.clearTimeout(watchdogTimer);
      if (secondaryTimer !== null) window.clearTimeout(secondaryTimer);
      for (const unsub of unsubscribers) {
        unsub();
      }
    };
  }, [syncVersion, initialState.route]);

  // Keep document title, canonical, robots, meta, OG, Twitter, and JSON-LD synced per route without duplicating nodes
  useEffect(() => {
    const upsertMeta = (attr: 'name' | 'property', key: string, content: string | undefined) => {
      if (!content) return;
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const setCanonical = (href: string | null) => {
      const existing = document.querySelector('link[rel="canonical"]');
      if (!href) {
        if (existing) existing.remove();
        return;
      }
      if (existing) {
        existing.setAttribute('href', href);
      } else {
        const canonical = document.createElement('link');
        canonical.setAttribute('rel', 'canonical');
        canonical.setAttribute('href', href);
        document.head.appendChild(canonical);
      }
    };

    const setJsonLd = (id: string, payload: Record<string, unknown> | null) => {
      const existing = document.getElementById(id);
      if (!payload) {
        if (existing) existing.remove();
        return;
      }
      const script = existing || document.createElement('script');
      script.id = id;
      script.setAttribute('type', 'application/ld+json');
      script.textContent = JSON.stringify(payload).replace(/</g, '\\u003c');
      if (!existing) document.head.appendChild(script);
    };

    const activeService =
      route === 'services' && serviceSlug
        ? services.find(
            (s) => (s.slug || s.id).toLowerCase() === serviceSlug.trim().toLowerCase(),
          ) || null
        : null;
    const activePost =
      route === 'blog' && blogSlug
        ? blogPosts.find(
            (p) => (p.slug || p.id).toLowerCase() === blogSlug.trim().toLowerCase(),
          ) || null
        : null;

    const serviceSocial = activeService
      ? buildServiceSocialMetadata({
          id: activeService.id,
          slug: activeService.slug || activeService.id,
          title: activeService.title,
          category: activeService.category,
          shortSummary: activeService.shortSummary,
          description: activeService.description,
          imageUrl: activeService.imageUrl,
          ogImageUrl: activeService.ogImageUrl,
          seoTitle: activeService.seoTitle,
          metaDescription: activeService.metaDescription,
          kind: 'service',
        })
      : null;

    const pageInfoSeo =
      websiteInfo?.status === 'published'
        ? route === 'about'
          ? websiteInfo.seo.about
          : route === 'contact'
            ? websiteInfo.seo.contact
            : undefined
        : undefined;
    const homeSeo = route === 'home' ? homepageConfig?.seo : undefined;
    const rawHomeTitle = (homeSeo?.seoTitle || settings?.metaTitle || '').trim();
    const rawHomeDesc = (homeSeo?.metaDescription || settings?.metaDescription || '').trim();
    const rawHomeOgTitle = (homeSeo?.ogTitle || '').trim();
    const rawHomeOgDesc = (homeSeo?.ogDescription || '').trim();

    const LEGACY_HOME_TITLE =
      'Genius Digital | Digital Solutions, Software Development & Creative Design';
    const LEGACY_HOME_DESCS = new Set([
      'Digital Solutions, Software Development, Creative Design, Data Solutions, and independent Online Cyber & Government application assistance in Nairobi, Kenya.',
      'Genius Digital delivers powerful digital solutions, innovative software development, professional creative design, branding and reliable online business services.',
    ]);

    const effectiveHomeTitle =
      rawHomeTitle && rawHomeTitle !== LEGACY_HOME_TITLE ? rawHomeTitle : undefined;
    const effectiveHomeDesc =
      rawHomeDesc && !LEGACY_HOME_DESCS.has(rawHomeDesc) ? rawHomeDesc : undefined;
    const effectiveHomeOgTitle =
      rawHomeOgTitle && rawHomeOgTitle !== LEGACY_HOME_TITLE ? rawHomeOgTitle : undefined;
    const effectiveHomeOgDesc =
      rawHomeOgDesc && !LEGACY_HOME_DESCS.has(rawHomeOgDesc) ? rawHomeOgDesc : undefined;

    const routeSeo = resolveRouteSeoMeta({
      route,
      serviceSlug,
      blogSlug,
      cyberSlug,
      activePost,
      pageOverride:
        route === 'home'
          ? {
              seoTitle: effectiveHomeTitle,
              metaDescription: effectiveHomeDesc,
              canonicalUrl: homeSeo?.canonicalUrl,
            }
          : pageInfoSeo
            ? {
                seoTitle: pageInfoSeo.seoTitle,
                metaDescription: pageInfoSeo.metaDescription,
                robotsIndexing: pageInfoSeo.robotsIndexing,
                canonicalUrl: pageInfoSeo.canonicalUrl,
              }
            : undefined,
      robotsDefault: settings?.robotsIndexing || 'index, follow',
    });

    const finalTitle = serviceSocial?.title || routeSeo.title;
    const finalDescription = serviceSocial?.description || routeSeo.description;
    const finalOgTitle =
      serviceSocial?.title || (route === 'home' ? effectiveHomeOgTitle : undefined) || routeSeo.ogTitle;
    const finalOgDescription =
      serviceSocial?.description ||
      (route === 'home' ? effectiveHomeOgDesc : undefined) ||
      routeSeo.ogDescription;
    const finalCanonical = serviceSocial?.canonicalUrl || routeSeo.canonicalUrl;
    const finalAlt = serviceSocial
      ? `${activeService!.title} — Genius Digital service preview`
      : routeSeo.imageAlt;

    document.title = finalTitle;
    upsertMeta('name', 'description', finalDescription);
    upsertMeta('name', 'robots', routeSeo.robots);
    if (settings?.metaKeywords?.trim()) {
      upsertMeta('name', 'keywords', settings.metaKeywords.trim());
    }
    if (settings?.googleSiteVerification?.trim()) {
      upsertMeta('name', 'google-site-verification', settings.googleSiteVerification.trim());
    }

    setCanonical(finalCanonical);

    upsertMeta('property', 'og:type', routeSeo.ogType);
    upsertMeta('property', 'og:title', finalOgTitle);
    upsertMeta('property', 'og:description', finalOgDescription);
    upsertMeta('property', 'og:site_name', 'Genius Digital');
    upsertMeta('property', 'og:locale', 'en_KE');
    if (finalCanonical) upsertMeta('property', 'og:url', finalCanonical);
    upsertMeta('property', 'og:image:alt', finalAlt);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', finalOgTitle);
    upsertMeta('name', 'twitter:description', finalOgDescription);
    upsertMeta('name', 'twitter:image:alt', finalAlt);

    const postImage =
      route === 'blog' && activePost
        ? resolveBlogOgImageUrl(activePost.category, activePost.featuredImageUrl)
        : route === 'blog'
          ? BLOG_HERO_OG_IMAGE_URL
          : undefined;
    const effectiveOgImage =
      serviceSocial?.ogImageUrl ||
      postImage ||
      (pageInfoSeo?.ogImageUrl && /^https?:\/\//i.test(pageInfoSeo.ogImageUrl) ? pageInfoSeo.ogImageUrl : undefined) ||
      (homeSeo?.ogImageUrl && /^https:\/\//i.test(homeSeo.ogImageUrl) ? homeSeo.ogImageUrl : undefined) ||
      (settings?.ogImageUrl && /^https?:\/\//i.test(settings.ogImageUrl) ? settings.ogImageUrl : undefined) ||
      DEFAULT_OG_IMAGE_URL;
    upsertMeta('property', 'og:image', effectiveOgImage);

    const effectiveTwitterImage =
      serviceSocial?.ogImageUrl ||
      postImage ||
      (homeSeo?.twitterImageUrl && /^https:\/\//i.test(homeSeo.twitterImageUrl) ? homeSeo.twitterImageUrl : undefined) ||
      effectiveOgImage;
    upsertMeta('name', 'twitter:image', effectiveTwitterImage);

    // Only override static multi-size favicons if admin explicitly configured a distinct custom favicon URL
    const customFavicon = settings?.faviconUrl?.trim() || '';
    const isDefaultFavicon =
      !customFavicon ||
      customFavicon === '/favicon.png' ||
      customFavicon === '/favicon.ico' ||
      customFavicon === '/favicon-48x48.png' ||
      customFavicon === '/favicon-96x96.png' ||
      customFavicon === '/favicon-192x192.png' ||
      customFavicon.includes('GENIUS_FAVICON_c3a108c1.png');
    const existingOverride = document.getElementById('gd-custom-favicon') as HTMLLinkElement | null;
    if (!isDefaultFavicon && (/^https:\/\//i.test(customFavicon) || customFavicon.startsWith('/'))) {
      let overrideLink = existingOverride;
      if (!overrideLink) {
        overrideLink = document.createElement('link');
        overrideLink.id = 'gd-custom-favicon';
        overrideLink.rel = 'icon';
        document.head.appendChild(overrideLink);
      }
      overrideLink.href = customFavicon;
    } else if (existingOverride) {
      existingOverride.remove();
    }

    // Keep global Organization + WebSite JSON-LD synced with verified live settings
    setJsonLd('gd-site-jsonld', buildSiteJsonLd(settings));

    // Sync route-level BreadcrumbList / BlogPosting JSON-LD (server injects Service JSON-LD on /services/:slug)
    const routeJsonLd = buildRouteJsonLd({
      route,
      canonicalUrl: finalCanonical,
      breadcrumbName: activeService ? undefined : routeSeo.breadcrumbName,
      activePost,
    });
    setJsonLd('gd-route-jsonld', routeJsonLd);

    const gaId = settings?.googleAnalyticsId?.trim().toUpperCase() || '';
    if (/^G-[A-Z0-9]{6,15}$/.test(gaId) && !document.getElementById('gd-ga4-script')) {
      const script = document.createElement('script');
      script.id = 'gd-ga4-script';
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
      document.head.appendChild(script);
      const inline = document.createElement('script');
      inline.id = 'gd-ga4-init';
      inline.text = `window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${gaId}');`;
      document.head.appendChild(inline);
    }
  }, [
    route,
    serviceSlug,
    blogSlug,
    cyberSlug,
    services,
    blogPosts,
    settings,
    homepageConfig,
    websiteInfo,
  ]);

  useEffect(() => {
    const viewKey =
      route === 'services' && serviceSlug
        ? `services/${serviceSlug}`
        : route === 'blog' && blogSlug
          ? `blog/${blogSlug}`
          : route === 'cyber-services' && cyberSlug
            ? `cyber-services/${cyberSlug}`
            : route;
    trackPageView(viewKey);
  }, [route, serviceSlug, blogSlug, cyberSlug]);

  useEffect(() => {
    const sync = () => {
      const next = readCurrentLocation();
      setRoute(next.route);
      setPortalToken(next.portalToken);
      setServiceSlug(next.serviceSlug);
      setBlogSlug(next.blogSlug);
      setCyberSlug(next.cyberSlug);
      setMissingPath(next.pathname);
      if (next.serviceSlug || next.cyberSlug) {
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  const navigatePath = useCallback((path: string, replace = false) => {
    if (replace) {
      window.history.replaceState({}, '', path);
    } else {
      window.history.pushState({}, '', path);
    }
    const next = readCurrentLocation();
    setRoute(next.route);
    setPortalToken(next.portalToken);
    setServiceSlug(next.serviceSlug);
    setBlogSlug(next.blogSlug);
    setCyberSlug(next.cyberSlug);
    setMissingPath(next.pathname);
    window.scrollTo(0, 0);
  }, []);

  const navigate = useCallback((next: PageRoute) => {
    const targetPath = buildRoutePath(next);
    if (window.location.pathname !== targetPath || window.location.hash || window.location.search) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(next);
    setPortalToken('');
    setServiceSlug('');
    setBlogSlug('');
    setCyberSlug('');
    setMissingPath(targetPath);
    window.scrollTo(0, 0);
  }, []);

  const handleServiceSlugChange = useCallback((nextSlug: string, replace = false) => {
    const targetPath = buildRoutePath('services', { serviceSlug: nextSlug });
    if (window.location.pathname !== targetPath) {
      if (replace) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
    }
    setRoute('services');
    setServiceSlug(nextSlug);
    setMissingPath(targetPath);
    window.scrollTo(0, 0);
  }, []);

  const handleBlogSlugChange = useCallback((nextSlug: string, replace = false) => {
    const targetPath = buildRoutePath('blog', { blogSlug: nextSlug });
    if (window.location.pathname !== targetPath) {
      if (replace) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
    }
    setRoute('blog');
    setBlogSlug(nextSlug);
    setMissingPath(targetPath);
    window.scrollTo(0, 0);
  }, []);

  const handleCyberSlugChange = useCallback((nextSlug: string, replace = false) => {
    const targetPath = buildRoutePath('cyber-services', { cyberSlug: nextSlug });
    if (window.location.pathname !== targetPath) {
      if (replace) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
    }
    setRoute('cyber-services');
    setCyberSlug(nextSlug);
    setMissingPath(targetPath);
    window.scrollTo(0, 0);
  }, []);

  const handleStartQuoteWithService = useCallback(
    (serviceId: string) => {
      setPreselectedServiceId(serviceId);
      navigate('quote');
    },
    [navigate],
  );

  const handleStartQuoteWithPackage = useCallback(
    (pkg: PricingPackageRecord) => {
      setPreselectedPackage(pkg);
      if (pkg.serviceId) {
        setPreselectedServiceId(pkg.serviceId);
      }
      navigate('quote');
    },
    [navigate],
  );

  const clearPreselect = useCallback(() => {
    setPreselectedServiceId(null);
    setPreselectedPackage(null);
  }, []);

  const handleOpenServicesCategory = useCallback(
    (category: string) => {
      setInitialServiceCategory(category);
      navigate('services');
    },
    [navigate],
  );

  const clearInitialServiceCategory = useCallback(() => {
    setInitialServiceCategory(null);
  }, []);

  // Completely independent Admin Portal & Login shell (no public Navbar, Footer, or Chatbot)
  if (route === 'admin' || route === 'admin-login') {
    return (
      <ErrorBoundary>
        <div className="gd-dark-surface min-h-screen bg-[#091929] text-[#F4F7FA]">
          <Suspense fallback={<PageLoadingFallback fullScreen />}>
            <AdminPage
              routeMode={route === 'admin-login' ? 'login' : 'dashboard'}
              onNavigatePath={navigatePath}
              onNavigatePublic={navigate}
              onCatalogUpdated={loadCatalog}
            />
          </Suspense>
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="gd-ocean-canvas relative min-h-screen flex flex-col text-[#091929]">
        {/* Global subtle Midnight Ocean network mesh behind all pages */}
        <NetworkBackground variant="global" />

        <div className="relative z-10 min-h-screen flex flex-col">
          <Navbar
            activeRoute={route}
            onNavigate={navigate}
            navLabels={settings?.navLabels}
            logoUrl={settings?.logoUrl}
            businessName={settings?.businessName}
          />

          {settings && (settings.maintenanceMode || settings.siteVisibility === 'maintenance') && (
            <div
              role="status"
              className="bg-amber-50 border-b border-amber-200 px-5 py-2.5 text-xs text-amber-950"
            >
              <div className="max-w-7xl mx-auto text-center font-medium">
                {settings.maintenanceMessage?.trim() ||
                  'Scheduled website maintenance is underway. Enquiries remain open via WhatsApp and email.'}
              </div>
            </div>
          )}

          {settings?.promoBannerActive &&
            settings.promoBannerText?.trim() &&
            route !== 'home' &&
            route !== 'portal' && (
              <div className="gd-dark-surface bg-[#091929] border-b border-[#00F6C5]/20 px-5 py-2 text-xs text-[#F4F7FA]">
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-3 text-center">
                  <span>{settings.promoBannerText.trim()}</span>
                  {settings.promoBannerCtaLabel?.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          (['home', 'about', 'services', 'cyber-services', 'portfolio', 'pricing', 'blog', 'quote', 'contact'] as const).includes(
                            settings.promoBannerCtaRoute as PageRoute as never,
                          )
                            ? (settings.promoBannerCtaRoute as PageRoute)
                            : 'quote',
                        )
                      }
                      className="text-[#00F6C5] font-semibold underline underline-offset-2 hover:text-white cursor-pointer"
                    >
                      {settings.promoBannerCtaLabel.trim()}
                    </button>
                  )}
                </div>
              </div>
            )}

          {catalogError && (settings || route !== 'home') && (
            <div
              role="status"
              className="bg-[#F4F7FA] border-b border-amber-300 px-5 py-2.5 text-xs text-[#091929]"
            >
              <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
                <span className="text-[#334155]">
                  Live sync was interrupted. Check your connection and retry to confirm the latest published content.
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={retryingCatalog}
                    onClick={() => void loadCatalog(true)}
                    className="font-semibold text-[#008975] hover:text-[#091929] cursor-pointer disabled:opacity-60"
                  >
                    {retryingCatalog ? 'Retrying…' : 'Retry'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogError(false)}
                    className="text-[#475569] hover:text-[#091929] cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          )}

          <main key={route} className="flex-1 gd-page-enter">
            <Suspense fallback={<PageLoadingFallback />}>
              {route === 'home' && (
                <HomePage
                  settings={settings}
                  services={services}
                  serviceCategories={serviceCategories}
                  portfolio={portfolio}
                  blogPosts={blogPosts}
                  homepageConfig={homepageConfig}
                  websiteInfo={websiteInfo}
                  isInitialLoading={!settingsLoaded && !homepageConfig}
                  servicesLoading={!servicesLoaded}
                  portfolioLoading={!portfolioLoaded}
                  catalogError={catalogError}
                  retrying={retryingCatalog}
                  onRetry={() => void loadCatalog(true)}
                  onNavigate={navigate}
                  onStartQuoteWithService={handleStartQuoteWithService}
                  onOpenProject={setActiveProject}
                  onOpenServicesCategory={handleOpenServicesCategory}
                  onOpenServiceDetail={(slug) => handleServiceSlugChange(slug)}
                />
              )}

              {route === 'not-found' && (
                <NotFoundPage missingPath={missingPath} onNavigate={navigate} />
              )}

              {route !== 'home' && route !== 'not-found' && !settings && (
                !settingsLoaded ? (
                  <section className="max-w-7xl mx-auto px-5 sm:px-8 py-16 space-y-6" role="status" aria-live="polite">
                    <div className="h-4 w-32 rounded bg-[#00BFA5]/20 animate-pulse" />
                    <div className="h-10 w-96 max-w-full rounded-lg bg-[#091929]/10 animate-pulse" />
                    <div className="h-4 w-full max-w-2xl rounded bg-[#091929]/8 animate-pulse" />
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="h-48 rounded-2xl bg-[#091929]/6 border border-[#DCE5EE] animate-pulse" />
                      ))}
                    </div>
                  </section>
                ) : (
                  <section className="max-w-3xl mx-auto px-5 sm:px-8 py-20 text-center space-y-4">
                    <h1 className="text-2xl font-semibold text-[#091929]">
                      {catalogError ? 'Unable to load live website content' : 'Website content not published yet'}
                    </h1>
                    <p className="text-sm text-[#475569]">
                      {catalogError
                        ? 'We could not reach the live database right now. Please check your connection and try again.'
                        : 'Published site settings are not available yet. Publish your website settings in the Admin Portal.'}
                    </p>
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        disabled={retryingCatalog}
                        onClick={() => void loadCatalog(true)}
                        className="px-5 py-2.5 text-sm gd-btn-primary cursor-pointer disabled:opacity-60"
                      >
                        {retryingCatalog ? 'Retrying…' : 'Retry'}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('home')}
                        className="px-5 py-2.5 text-sm gd-btn-secondary cursor-pointer"
                      >
                        Back to Home
                      </button>
                      <a
                        href={buildRoutePath('admin-login')}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate('admin-login');
                        }}
                        className="px-5 py-2.5 text-sm gd-btn-secondary cursor-pointer"
                      >
                        Admin Login
                      </a>
                    </div>
                  </section>
                )
              )}

              {route === 'about' && settings && (
                <AboutPage
                  settings={settings}
                  websiteInfo={websiteInfo}
                  teamMembers={teamMembers}
                  onNavigate={navigate}
                />
              )}

              {route === 'services' && settings && (
                <ServicesPage
                  settings={settings}
                  services={services}
                  serviceCategories={serviceCategories}
                  faqs={faqs}
                  activeSlug={serviceSlug}
                  servicesLoaded={servicesLoaded || catalogLoaded}
                  onSlugChange={handleServiceSlugChange}
                  initialCategory={initialServiceCategory}
                  onClearInitialCategory={clearInitialServiceCategory}
                  onStartQuoteWithService={handleStartQuoteWithService}
                  onNavigate={navigate}
                />
              )}

              {route === 'portfolio' && settings && (
                <PortfolioPage
                  portfolio={portfolio}
                  portfolioCategories={portfolioCategories}
                  onOpenProject={setActiveProject}
                />
              )}

              {route === 'pricing' && settings && (
                <PricingPage
                  settings={settings}
                  services={services}
                  pricingPackages={pricingPackages}
                  onStartQuoteWithService={handleStartQuoteWithService}
                  onStartQuoteWithPackage={handleStartQuoteWithPackage}
                  onNavigate={navigate}
                />
              )}

              {route === 'blog' && settings && (
                <BlogPage
                  posts={blogPosts}
                  settings={settings}
                  activeSlug={blogSlug}
                  postsLoaded={catalogLoaded}
                  onSlugChange={handleBlogSlugChange}
                  onNavigate={navigate}
                />
              )}

              {route === 'cyber-services' && settings && (
                <CyberServicesPage
                  settings={settings}
                  activeSlug={cyberSlug}
                  onSlugChange={handleCyberSlugChange}
                  onNavigate={navigate}
                />
              )}

              {route === 'quote' && settings && (
                <QuotePage
                  settings={settings}
                  services={services}
                  serviceCategories={serviceCategories}
                  preselectedServiceId={preselectedServiceId}
                  preselectedPackage={preselectedPackage}
                  onClearPreselect={clearPreselect}
                  onNavigate={navigate}
                />
              )}

              {route === 'contact' && settings && (
                <ContactPage settings={settings} websiteInfo={websiteInfo} onNavigate={navigate} />
              )}

              {route === 'privacy' && settings && <PrivacyPage settings={settings} />}

              {route === 'portal' && settings && (
                <ClientPortalPage rawToken={portalToken} settings={settings} />
              )}
            </Suspense>
          </main>

          <Footer
            settings={settings}
            websiteInfo={websiteInfo}
            isInitialLoading={!settingsLoaded && !settings}
            catalogError={catalogError}
            onNavigate={navigate}
          />

          {activeProject && (
            <Suspense fallback={null}>
              <ProjectDetailModal
                project={activeProject}
                onClose={() => setActiveProject(null)}
                onNavigate={navigate}
              />
            </Suspense>
          )}

          {route !== 'portal' && settings && (
            <ChatbotWidget
              settings={settings}
              services={services}
              faqs={faqs}
              onNavigate={navigate}
            />
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}
