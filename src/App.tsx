/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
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
import { trackPageView } from './lib/analytics';
import type {
  BlogPostRecord,
  FaqItem,
  HomepageConfigRecord,
  PageRoute,
  PortfolioItem,
  PricingPackageRecord,
  ServiceCategoryRecord,
  ServiceItem,
  SiteSettings,
} from './types/models';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ProjectDetailModal } from './components/ProjectDetailModal';
import { ChatbotWidget } from './components/ChatbotWidget';
import { NetworkBackground } from './components/NetworkBackground';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { ServicesPage } from './pages/ServicesPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { PricingPage } from './pages/PricingPage';
import { BlogPage } from './pages/BlogPage';
import { QuotePage } from './pages/QuotePage';
import { ContactPage } from './pages/ContactPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { AdminPage } from './pages/AdminPage';
import { ClientPortalPage } from './pages/ClientPortalPage';

const VALID_PUBLIC_ROUTES: PageRoute[] = [
  'home',
  'about',
  'services',
  'portfolio',
  'pricing',
  'blog',
  'quote',
  'contact',
  'privacy',
  'portal',
];

function parseLocationState(): { route: PageRoute; portalToken: string } {
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/admin/login') {
    return { route: 'admin-login', portalToken: '' };
  }
  if (path === '/admin' || path.startsWith('/admin/')) {
    return { route: 'admin', portalToken: '' };
  }

  const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
  const portalMatch = rawHash.match(/^portal\/([^/?#]+)/i);
  if (portalMatch) {
    return { route: 'portal', portalToken: portalMatch[1] };
  }

  const lowerHash = rawHash.toLowerCase();
  if (lowerHash === 'admin/login') {
    return { route: 'admin-login', portalToken: '' };
  }
  if (lowerHash === 'admin') {
    return { route: 'admin', portalToken: '' };
  }
  if (VALID_PUBLIC_ROUTES.includes(lowerHash as PageRoute) && lowerHash !== 'portal') {
    return { route: lowerHash as PageRoute, portalToken: '' };
  }

  // Allow direct pathname access for /blog as well
  const cleanPath = path.replace(/^\/+/, '');
  if (VALID_PUBLIC_ROUTES.includes(cleanPath as PageRoute) && cleanPath !== 'portal') {
    return { route: cleanPath as PageRoute, portalToken: '' };
  }

  return { route: 'home', portalToken: '' };
}

export default function App() {
  const initialState = parseLocationState();
  const [route, setRoute] = useState<PageRoute>(initialState.route);
  const [portalToken, setPortalToken] = useState<string>(initialState.portalToken);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [services, setServices] = useState<ServiceItem[]>(DEFAULT_SERVICES);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>(DEFAULT_PORTFOLIO);
  const [faqs, setFaqs] = useState<FaqItem[]>(DEFAULT_FAQS);
  const [pricingPackages, setPricingPackages] = useState<PricingPackageRecord[]>([]);
  const [blogPosts, setBlogPosts] = useState<BlogPostRecord[]>([]);
  const [homepageConfig, setHomepageConfig] = useState<HomepageConfigRecord | null>(null);
  const [serviceCategories, setServiceCategories] = useState<ServiceCategoryRecord[]>([]);

  const [preselectedServiceId, setPreselectedServiceId] = useState<string | null>(null);
  const [initialServiceCategory, setInitialServiceCategory] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<PortfolioItem | null>(null);

  const loadCatalog = useCallback(async () => {
    const [data, cms, publishedHome, publicCategories] = await Promise.all([
      fetchPublicCatalog(),
      fetchPublicCmsData(),
      fetchPublishedHomepageConfig(),
      fetchPublicServiceCategories(),
    ]);
    setSettings(data.settings);
    setServices(data.services);
    setPortfolio(data.portfolio);
    setFaqs(data.faqs);
    setPricingPackages(cms.pricingPackages);
    setBlogPosts(cms.blogPosts);
    setHomepageConfig(publishedHome);
    setServiceCategories(publicCategories);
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
    const seo = route === 'home' ? homepageConfig?.seo : undefined;
    const title = seo?.seoTitle || settings.metaTitle;
    const description = seo?.metaDescription || settings.metaDescription;
    if (title) document.title = title;

    const setMeta = (selector: string, content: string | undefined) => {
      if (!content) return;
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };

    setMeta('meta[name="description"]', description);
    setMeta('meta[property="og:title"]', seo?.ogTitle || title);
    setMeta('meta[property="og:description"]', seo?.ogDescription || description);
    setMeta('meta[name="twitter:title"]', seo?.ogTitle || title);
    setMeta('meta[name="twitter:description"]', seo?.ogDescription || description);

    if (seo?.canonicalUrl && /^https:\/\//i.test(seo.canonicalUrl)) {
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) canonical.setAttribute('href', seo.canonicalUrl);
      setMeta('meta[property="og:url"]', seo.canonicalUrl);
    }
    if (seo?.ogImageUrl && /^https:\/\//i.test(seo.ogImageUrl)) {
      setMeta('meta[property="og:image"]', seo.ogImageUrl);
    }
    if (seo?.twitterImageUrl && /^https:\/\//i.test(seo.twitterImageUrl)) {
      setMeta('meta[name="twitter:image"]', seo.twitterImageUrl);
    }
  }, [route, settings.metaTitle, settings.metaDescription, homepageConfig]);

  useEffect(() => {
    trackPageView(route);
  }, [route]);

  useEffect(() => {
    const sync = () => {
      const next = parseLocationState();
      setRoute(next.route);
      setPortalToken(next.portalToken);
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  const navigatePath = useCallback((path: string, replace = false) => {
    if (replace) {
      window.history.replaceState({}, '', path);
    } else {
      window.history.pushState({}, '', path);
    }
    const next = parseLocationState();
    setRoute(next.route);
    setPortalToken(next.portalToken);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigate = useCallback((next: PageRoute) => {
    if (next === 'admin') {
      navigatePath('/admin');
      return;
    }
    if (next === 'admin-login') {
      navigatePath('/admin/login');
      return;
    }
    // Reset pathname to '/' when returning to public hash routes from /admin
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setRoute(next);
    if (next !== 'portal') {
      setPortalToken('');
      window.location.hash = next === 'home' ? '#/' : `#/${next}`;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [navigatePath]);

  const handleStartQuoteWithService = useCallback(
    (serviceId: string) => {
      setPreselectedServiceId(serviceId);
      navigate('quote');
    },
    [navigate],
  );

  const clearPreselect = useCallback(() => {
    setPreselectedServiceId(null);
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
        <div className="min-h-screen bg-[#091929] text-[#F4F7FA]">
          <AdminPage
            routeMode={route === 'admin-login' ? 'login' : 'dashboard'}
            onNavigatePath={navigatePath}
            onNavigatePublic={navigate}
            onCatalogUpdated={loadCatalog}
          />
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="relative min-h-screen flex flex-col bg-[#091929] text-[#F4F7FA]">
        {/* Global subtle animated Electric Cyan network mesh behind all pages */}
        <NetworkBackground variant="global" />

        <div className="relative z-10 min-h-screen flex flex-col">
          <Navbar
            activeRoute={route}
            onNavigate={navigate}
            navLabels={settings.navLabels}
          />

          <main key={route} className="flex-1 gd-page-enter">
            {route === 'home' && (
              <HomePage
                settings={settings}
                services={services}
                portfolio={portfolio}
                blogPosts={blogPosts}
                homepageConfig={homepageConfig}
                onNavigate={navigate}
                onStartQuoteWithService={handleStartQuoteWithService}
                onOpenProject={setActiveProject}
                onOpenServicesCategory={handleOpenServicesCategory}
              />
            )}

            {route === 'about' && (
              <AboutPage settings={settings} onNavigate={navigate} />
            )}

            {route === 'services' && (
              <ServicesPage
                settings={settings}
                services={services}
                serviceCategories={serviceCategories}
                faqs={faqs}
                initialCategory={initialServiceCategory}
                onClearInitialCategory={clearInitialServiceCategory}
                onStartQuoteWithService={handleStartQuoteWithService}
                onNavigate={navigate}
              />
            )}

            {route === 'portfolio' && (
              <PortfolioPage
                portfolio={portfolio}
                onOpenProject={setActiveProject}
              />
            )}

            {route === 'pricing' && (
              <PricingPage
                settings={settings}
                services={services}
                pricingPackages={pricingPackages}
                onStartQuoteWithService={handleStartQuoteWithService}
                onNavigate={navigate}
              />
            )}

            {route === 'blog' && (
              <BlogPage
                posts={blogPosts}
                settings={settings}
                onNavigate={navigate}
              />
            )}

            {route === 'quote' && (
              <QuotePage
                settings={settings}
                services={services}
                preselectedServiceId={preselectedServiceId}
                onClearPreselect={clearPreselect}
                onNavigate={navigate}
              />
            )}

            {route === 'contact' && (
              <ContactPage settings={settings} onNavigate={navigate} />
            )}

            {route === 'privacy' && <PrivacyPage settings={settings} />}

            {route === 'portal' && (
              <ClientPortalPage rawToken={portalToken} settings={settings} />
            )}
          </main>

          <Footer settings={settings} onNavigate={navigate} />

          <ProjectDetailModal
            project={activeProject}
            onClose={() => setActiveProject(null)}
            onNavigate={navigate}
          />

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
