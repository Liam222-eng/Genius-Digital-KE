/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_FAQS,
  DEFAULT_PORTFOLIO,
  DEFAULT_SERVICES,
  DEFAULT_SITE_SETTINGS,
} from './data/defaults';
import { fetchPublicCatalog } from './lib/repository';
import { fetchPublicCmsData } from './lib/cmsRepository';
import { fetchPublishedHomepageConfig } from './lib/homepageRepository';
import { fetchPublicServiceCategories } from './lib/servicesRepository';
import { fetchPublicPortfolioCategories } from './lib/portfolioRepository';
import { fetchPublishedTeamMembers, fetchPublishedWebsiteInfo } from './lib/websiteInfoRepository';
import { trackPageView } from './lib/analytics';
import { buildCanonicalUrl, buildRoutePath, resolveLocation } from './lib/routing';
import { buildServiceSocialMetadata } from './lib/share';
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

export default function App() {
  const [initialState] = useState(() => readCurrentLocation());
  const [route, setRoute] = useState<PageRoute>(initialState.route);
  const [portalToken, setPortalToken] = useState<string>(initialState.portalToken);
  const [serviceSlug, setServiceSlug] = useState<string>(initialState.serviceSlug);
  const [blogSlug, setBlogSlug] = useState<string>(initialState.blogSlug);
  const [cyberSlug, setCyberSlug] = useState<string>(initialState.cyberSlug);
  const [missingPath, setMissingPath] = useState<string>(initialState.pathname);
  const [catalogLoaded, setCatalogLoaded] = useState<boolean>(false);
  const [catalogError, setCatalogError] = useState<boolean>(false);
  const [retryingCatalog, setRetryingCatalog] = useState<boolean>(false);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [services, setServices] = useState<ServiceItem[]>(DEFAULT_SERVICES);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>(DEFAULT_PORTFOLIO);
  const [faqs, setFaqs] = useState<FaqItem[]>(DEFAULT_FAQS);
  const [pricingPackages, setPricingPackages] = useState<PricingPackageRecord[]>([]);
  const [blogPosts, setBlogPosts] = useState<BlogPostRecord[]>([]);
  const [homepageConfig, setHomepageConfig] = useState<HomepageConfigRecord | null>(null);
  const [serviceCategories, setServiceCategories] = useState<ServiceCategoryRecord[]>([]);
  const [portfolioCategories, setPortfolioCategories] = useState<PortfolioCategoryRecord[]>([]);
  const [websiteInfo, setWebsiteInfo] = useState<WebsiteInfoContentRecord | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMemberRecord[]>([]);

  const [preselectedServiceId, setPreselectedServiceId] = useState<string | null>(null);
  const [preselectedPackage, setPreselectedPackage] = useState<PricingPackageRecord | null>(null);
  const [initialServiceCategory, setInitialServiceCategory] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<PortfolioItem | null>(null);

  const loadCatalog = useCallback(async () => {
    setRetryingCatalog(true);
    try {
      const [
        data,
        cms,
        publishedHome,
        publicCategories,
        publicPortfolioCategories,
        publishedInfo,
        publishedTeam,
      ] = await Promise.all([
        fetchPublicCatalog(),
        fetchPublicCmsData(),
        fetchPublishedHomepageConfig(),
        fetchPublicServiceCategories(),
        fetchPublicPortfolioCategories(),
        fetchPublishedWebsiteInfo(),
        fetchPublishedTeamMembers(),
      ]);
      setSettings(data.settings);
      setServices(data.services);
      setPortfolio(data.portfolio);
      setFaqs(data.faqs);
      setPricingPackages(cms.pricingPackages);
      setBlogPosts(cms.blogPosts);
      setHomepageConfig(publishedHome);
      setServiceCategories(publicCategories);
      setPortfolioCategories(publicPortfolioCategories);
      setWebsiteInfo(publishedInfo);
      setTeamMembers(publishedTeam);
      setCatalogError(Boolean(data.hadError));
      setCatalogLoaded(true);
    } catch {
      setCatalogError(true);
      setCatalogLoaded(true);
    } finally {
      setRetryingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // Keep existing document title, canonical, meta, OG, and Twitter tags synced without duplicating nodes
  useEffect(() => {
    if (route === 'admin' || route === 'admin-login') {
      document.title = 'Admin Portal — Genius Digital';
      return;
    }
    if (route === 'not-found') {
      document.title = `Page Not Found — ${settings.businessName}`;
      return;
    }
    const seo = route === 'home' ? homepageConfig?.seo : undefined;
    const pageInfoSeo =
      websiteInfo?.status === 'published'
        ? route === 'about'
          ? websiteInfo.seo.about
          : route === 'contact'
            ? websiteInfo.seo.contact
            : undefined
        : undefined;
    const title = pageInfoSeo?.seoTitle?.trim() || seo?.seoTitle || settings.metaTitle;
    const description =
      pageInfoSeo?.metaDescription?.trim() || seo?.metaDescription || settings.metaDescription;
    if (title) document.title = title;

    const setMeta = (selector: string, content: string | undefined) => {
      if (!content) return;
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };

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

    const activeService =
      route === 'services' && serviceSlug
        ? services.find(
            (s) => (s.slug || s.id).toLowerCase() === serviceSlug.trim().toLowerCase(),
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

    setMeta('meta[name="description"]', serviceSocial?.description || description);
    upsertMeta('name', 'keywords', settings.metaKeywords?.trim() || undefined);
    upsertMeta('name', 'robots', pageInfoSeo?.robotsIndexing || settings.robotsIndexing || undefined);
    upsertMeta('name', 'google-site-verification', settings.googleSiteVerification?.trim() || undefined);
    setMeta('meta[property="og:title"]', serviceSocial?.title || seo?.ogTitle || title);
    setMeta('meta[property="og:description"]', serviceSocial?.description || seo?.ogDescription || description);
    setMeta('meta[name="twitter:title"]', serviceSocial?.title || seo?.ogTitle || title);
    setMeta('meta[name="twitter:description"]', serviceSocial?.description || seo?.ogDescription || description);
    if (serviceSocial?.title) document.title = serviceSocial.title;

    const routeCanonical = buildCanonicalUrl(route, {
      serviceSlug: route === 'services' ? serviceSlug : '',
      blogSlug: route === 'blog' ? blogSlug : '',
      cyberSlug: route === 'cyber-services' ? cyberSlug : '',
    });
    const finalCanonical =
      serviceSocial?.canonicalUrl ||
      (pageInfoSeo?.canonicalUrl && /^https:\/\//i.test(pageInfoSeo.canonicalUrl)
        ? pageInfoSeo.canonicalUrl
        : route === 'home' && seo?.canonicalUrl && /^https:\/\//i.test(seo.canonicalUrl)
          ? seo.canonicalUrl
          : routeCanonical);
    if (finalCanonical) {
      let canonical = document.querySelector('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.setAttribute('rel', 'canonical');
        document.head.appendChild(canonical);
      }
      canonical.setAttribute('href', finalCanonical);
      setMeta('meta[property="og:url"]', finalCanonical);
    }

    const effectiveOgImage =
      serviceSocial?.ogImageUrl ||
      (pageInfoSeo?.ogImageUrl && /^https?:\/\//i.test(pageInfoSeo.ogImageUrl) ? pageInfoSeo.ogImageUrl : undefined) ||
      (seo?.ogImageUrl && /^https:\/\//i.test(seo.ogImageUrl) ? seo.ogImageUrl : undefined) ||
      (settings.ogImageUrl && /^https?:\/\//i.test(settings.ogImageUrl) ? settings.ogImageUrl : undefined);
    if (effectiveOgImage) {
      setMeta('meta[property="og:image"]', effectiveOgImage);
    }
    const effectiveTwitterImage =
      serviceSocial?.ogImageUrl ||
      (seo?.twitterImageUrl && /^https:\/\//i.test(seo.twitterImageUrl) ? seo.twitterImageUrl : undefined) ||
      effectiveOgImage;
    if (effectiveTwitterImage) {
      setMeta('meta[name="twitter:image"]', effectiveTwitterImage);
    }
    if (settings.faviconUrl && (/^https?:\/\//i.test(settings.faviconUrl) || settings.faviconUrl.startsWith('/'))) {
      const iconEl = document.querySelector('link[rel="icon"]');
      if (iconEl) iconEl.setAttribute('href', settings.faviconUrl);
      const appleIconEl = document.querySelector('link[rel="apple-touch-icon"]');
      if (appleIconEl) appleIconEl.setAttribute('href', settings.faviconUrl);
    }

    const gaId = settings.googleAnalyticsId?.trim().toUpperCase() || '';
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
    settings.businessName,
    settings.metaTitle,
    settings.metaDescription,
    settings.metaKeywords,
    settings.robotsIndexing,
    settings.googleSiteVerification,
    settings.googleAnalyticsId,
    settings.ogImageUrl,
    settings.faviconUrl,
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
            navLabels={settings.navLabels}
            logoUrl={settings.logoUrl}
            businessName={settings.businessName}
          />

          {(settings.maintenanceMode || settings.siteVisibility === 'maintenance') && (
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

          {settings.promoBannerActive &&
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

          {catalogError && (
            <div
              role="status"
              className="bg-[#F4F7FA] border-b border-amber-300 px-5 py-2.5 text-xs text-[#091929]"
            >
              <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
                <span className="text-[#334155]">
                  Connection appears slow or interrupted. Showing cached content until live data reconnects.
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={retryingCatalog}
                    onClick={() => void loadCatalog()}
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
                  portfolio={portfolio}
                  blogPosts={blogPosts}
                  homepageConfig={homepageConfig}
                  websiteInfo={websiteInfo}
                  onNavigate={navigate}
                  onStartQuoteWithService={handleStartQuoteWithService}
                  onOpenProject={setActiveProject}
                  onOpenServicesCategory={handleOpenServicesCategory}
                  onOpenServiceDetail={(slug) => handleServiceSlugChange(slug)}
                />
              )}

              {route === 'about' && (
                <AboutPage
                  settings={settings}
                  websiteInfo={websiteInfo}
                  teamMembers={teamMembers}
                  onNavigate={navigate}
                />
              )}

              {route === 'services' && (
                <ServicesPage
                  settings={settings}
                  services={services}
                  serviceCategories={serviceCategories}
                  faqs={faqs}
                  activeSlug={serviceSlug}
                  servicesLoaded={catalogLoaded}
                  onSlugChange={handleServiceSlugChange}
                  initialCategory={initialServiceCategory}
                  onClearInitialCategory={clearInitialServiceCategory}
                  onStartQuoteWithService={handleStartQuoteWithService}
                  onNavigate={navigate}
                />
              )}

              {route === 'portfolio' && (
                <PortfolioPage
                  portfolio={portfolio}
                  portfolioCategories={portfolioCategories}
                  onOpenProject={setActiveProject}
                />
              )}

              {route === 'pricing' && (
                <PricingPage
                  settings={settings}
                  services={services}
                  pricingPackages={pricingPackages}
                  onStartQuoteWithService={handleStartQuoteWithService}
                  onStartQuoteWithPackage={handleStartQuoteWithPackage}
                  onNavigate={navigate}
                />
              )}

              {route === 'blog' && (
                <BlogPage
                  posts={blogPosts}
                  settings={settings}
                  activeSlug={blogSlug}
                  postsLoaded={catalogLoaded}
                  onSlugChange={handleBlogSlugChange}
                  onNavigate={navigate}
                />
              )}

              {route === 'cyber-services' && (
                <CyberServicesPage
                  settings={settings}
                  activeSlug={cyberSlug}
                  onSlugChange={handleCyberSlugChange}
                  onNavigate={navigate}
                />
              )}

              {route === 'quote' && (
                <QuotePage
                  settings={settings}
                  services={services}
                  preselectedServiceId={preselectedServiceId}
                  preselectedPackage={preselectedPackage}
                  onClearPreselect={clearPreselect}
                  onNavigate={navigate}
                />
              )}

              {route === 'contact' && (
                <ContactPage settings={settings} websiteInfo={websiteInfo} onNavigate={navigate} />
              )}

              {route === 'privacy' && <PrivacyPage settings={settings} />}

              {route === 'portal' && (
                <ClientPortalPage rawToken={portalToken} settings={settings} />
              )}

              {route === 'not-found' && (
                <NotFoundPage missingPath={missingPath} onNavigate={navigate} />
              )}
            </Suspense>
          </main>

          <Footer settings={settings} websiteInfo={websiteInfo} onNavigate={navigate} />

          {activeProject && (
            <Suspense fallback={null}>
              <ProjectDetailModal
                project={activeProject}
                onClose={() => setActiveProject(null)}
                onNavigate={navigate}
              />
            </Suspense>
          )}

          {route !== 'portal' && (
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
