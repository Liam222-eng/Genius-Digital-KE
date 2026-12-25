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
import type {
  FaqItem,
  PageRoute,
  PortfolioItem,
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
import { QuotePage } from './pages/QuotePage';
import { ContactPage } from './pages/ContactPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { AdminPage } from './pages/AdminPage';
import { ClientPortalPage } from './pages/ClientPortalPage';

const VALID_ROUTES: PageRoute[] = [
  'home',
  'about',
  'services',
  'portfolio',
  'pricing',
  'quote',
  'contact',
  'privacy',
  'admin',
  'portal',
];

function parseHashState(): { route: PageRoute; portalToken: string } {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  const portalMatch = raw.match(/^portal\/([^/?#]+)/i);
  if (portalMatch) {
    return { route: 'portal', portalToken: portalMatch[1] };
  }
  const lower = raw.toLowerCase();
  if (VALID_ROUTES.includes(lower as PageRoute) && lower !== 'portal') {
    return { route: lower as PageRoute, portalToken: '' };
  }
  return { route: 'home', portalToken: '' };
}

export default function App() {
  const initialHash = parseHashState();
  const [route, setRoute] = useState<PageRoute>(initialHash.route);
  const [portalToken, setPortalToken] = useState<string>(initialHash.portalToken);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [services, setServices] = useState<ServiceItem[]>(DEFAULT_SERVICES);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>(DEFAULT_PORTFOLIO);
  const [faqs, setFaqs] = useState<FaqItem[]>(DEFAULT_FAQS);

  const [preselectedServiceId, setPreselectedServiceId] = useState<string | null>(null);
  const [initialServiceCategory, setInitialServiceCategory] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<PortfolioItem | null>(null);

  const loadCatalog = useCallback(async () => {
    const data = await fetchPublicCatalog();
    setSettings(data.settings);
    setServices(data.services);
    setPortfolio(data.portfolio);
    setFaqs(data.faqs);
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    const onHash = () => {
      const next = parseHashState();
      setRoute(next.route);
      setPortalToken(next.portalToken);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((next: PageRoute) => {
    setRoute(next);
    if (next !== 'portal') {
      setPortalToken('');
      window.location.hash = next === 'home' ? '#/' : `#/${next}`;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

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

  return (
    <ErrorBoundary>
      <div className="relative min-h-screen flex flex-col bg-[#091929] text-[#F4F7FA]">
        {/* Global subtle animated Electric Cyan network mesh behind all pages */}
        <NetworkBackground variant="global" />

        <div className="relative z-10 min-h-screen flex flex-col">
          <Navbar activeRoute={route} onNavigate={navigate} />

          <main key={route} className="flex-1 gd-page-enter">
          {route === 'home' && (
            <HomePage
              settings={settings}
              services={services}
              portfolio={portfolio}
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
              onStartQuoteWithService={handleStartQuoteWithService}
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

          {route === 'admin' && <AdminPage onCatalogUpdated={loadCatalog} />}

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

          {route !== 'admin' && route !== 'portal' && (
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
