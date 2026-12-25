import React, { useMemo, useState } from 'react';
import { CheckCircle2, FolderOpen, Layers, MessageSquare, RefreshCw, Settings } from 'lucide-react';
import {
  DEFAULT_FAQS,
  DEFAULT_PORTFOLIO,
  DEFAULT_SERVICES,
} from '../../data/defaults';
import type {
  ChatHandoffRecord,
  FaqItem,
  MediaAssetRecord,
  PortfolioItem,
  ServiceItem,
  SiteSettings,
} from '../../types/models';
import { publishSelectedStarterContent } from '../../lib/repository';
import {
  ChatbotAdminPanel,
  PortfolioAdminPanel,
  ServicesAdminPanel,
  SettingsAdminPanel,
} from './AdminCatalogPanels';

type StarterSection = 'settings' | 'services' | 'portfolio' | 'faqs';

interface AdminStarterContentPanelProps {
  settings: SiteSettings;
  settingsExists: boolean;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  faqs: FaqItem[];
  handoffs: ChatHandoffRecord[];
  mediaAssets: MediaAssetRecord[];
  onAssetsChanged: () => Promise<void>;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function AdminStarterContentPanel({
  settings,
  settingsExists,
  services,
  portfolio,
  faqs,
  handoffs,
  mediaAssets,
  onAssetsChanged,
  onReload,
  onNotify,
}: AdminStarterContentPanelProps) {
  const [activeSection, setActiveSection] = useState<StarterSection>('settings');
  const [includeSettings, setIncludeSettings] = useState(true);
  const [includeServices, setIncludeServices] = useState(true);
  const [includePortfolio, setIncludePortfolio] = useState(true);
  const [includeFaqs, setIncludeFaqs] = useState(true);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [addTriggers, setAddTriggers] = useState<{ services: number; portfolio: number; faqs: number }>({
    services: 0,
    portfolio: 0,
    faqs: 0,
  });

  const existingServiceIds = useMemo(() => new Set(services.map((s) => s.id)), [services]);
  const existingPortfolioIds = useMemo(() => new Set(portfolio.map((p) => p.id)), [portfolio]);
  const existingFaqIds = useMemo(() => new Set(faqs.map((f) => f.id)), [faqs]);

  const missingServicesCount = useMemo(
    () => DEFAULT_SERVICES.filter((s) => !existingServiceIds.has(s.id)).length,
    [existingServiceIds],
  );
  const missingPortfolioCount = useMemo(
    () => DEFAULT_PORTFOLIO.filter((p) => !existingPortfolioIds.has(p.id)).length,
    [existingPortfolioIds],
  );
  const missingFaqsCount = useMemo(
    () => DEFAULT_FAQS.filter((f) => !existingFaqIds.has(f.id)).length,
    [existingFaqIds],
  );

  const totalPendingWrites = useMemo(() => {
    let count = 0;
    if (includeSettings && (overwriteExisting || !settingsExists)) count += 1;
    if (includeServices) count += overwriteExisting ? DEFAULT_SERVICES.length : missingServicesCount;
    if (includePortfolio) count += overwriteExisting ? DEFAULT_PORTFOLIO.length : missingPortfolioCount;
    if (includeFaqs) count += overwriteExisting ? DEFAULT_FAQS.length : missingFaqsCount;
    return count;
  }, [
    includeSettings,
    includeServices,
    includePortfolio,
    includeFaqs,
    overwriteExisting,
    settingsExists,
    missingServicesCount,
    missingPortfolioCount,
    missingFaqsCount,
  ]);

  const triggerAddInSection = (section: 'services' | 'portfolio' | 'faqs') => {
    setActiveSection(section);
    setAddTriggers((prev) => ({ ...prev, [section]: prev[section] + 1 }));
  };

  const handleSelectMissingOnly = () => {
    setOverwriteExisting(false);
    setIncludeSettings(!settingsExists);
    setIncludeServices(missingServicesCount > 0);
    setIncludePortfolio(missingPortfolioCount > 0);
    setIncludeFaqs(missingFaqsCount > 0);
  };

  const handleSelectAll = () => {
    setIncludeSettings(true);
    setIncludeServices(true);
    setIncludePortfolio(true);
    setIncludeFaqs(true);
  };

  const handlePublishSelected = async () => {
    setPublishing(true);
    try {
      const result = await publishSelectedStarterContent({
        includeSettings,
        includeServices,
        includePortfolio,
        includeFaqs,
        overwriteExisting,
        settingsDraft: settings,
        settingsExists,
        existingServiceIds,
        existingPortfolioIds,
        existingFaqIds,
      });
      await onReload();
      const parts: string[] = [];
      if (result.settingsSaved) parts.push('settings');
      if (result.servicesWritten > 0) parts.push(`${result.servicesWritten} services`);
      if (result.portfolioWritten > 0) parts.push(`${result.portfolioWritten} portfolio previews`);
      if (result.faqsWritten > 0) parts.push(`${result.faqsWritten} FAQs`);
      if (parts.length === 0) {
        onNotify('Selected starter content is already published in your database.');
      } else {
        onNotify(`Published ${parts.join(', ')} live to Firestore.`);
      }
    } catch {
      onNotify('Could not publish starter content. Please verify permissions.');
    } finally {
      setPublishing(false);
    }
  };

  const sectionCards: Array<{
    id: StarterSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    stat: string;
    detail: string;
    checked: boolean;
    onToggle: (v: boolean) => void;
    ready: boolean;
    addLabel?: string;
    onAdd?: () => void;
  }> = [
    {
      id: 'settings',
      label: 'Starter Settings',
      icon: Settings,
      stat: settingsExists ? 'Published' : 'Draft',
      detail: settingsExists ? 'Live in Firestore' : 'Ready to edit & publish',
      checked: includeSettings,
      onToggle: setIncludeSettings,
      ready: settingsExists,
    },
    {
      id: 'services',
      label: 'Services',
      icon: Layers,
      stat: `${services.length}/${DEFAULT_SERVICES.length}`,
      detail: missingServicesCount > 0 ? `${missingServicesCount} missing defaults` : 'All defaults synced',
      checked: includeServices,
      onToggle: setIncludeServices,
      ready: missingServicesCount === 0,
      addLabel: '+ Add',
      onAdd: () => triggerAddInSection('services'),
    },
    {
      id: 'portfolio',
      label: 'Portfolio Previews',
      icon: FolderOpen,
      stat: `${portfolio.length}/${DEFAULT_PORTFOLIO.length}`,
      detail: missingPortfolioCount > 0 ? `${missingPortfolioCount} missing previews` : 'All previews synced',
      checked: includePortfolio,
      onToggle: setIncludePortfolio,
      ready: missingPortfolioCount === 0,
      addLabel: '+ Add',
      onAdd: () => triggerAddInSection('portfolio'),
    },
    {
      id: 'faqs',
      label: 'FAQs',
      icon: MessageSquare,
      stat: `${faqs.length}/${DEFAULT_FAQS.length}`,
      detail: missingFaqsCount > 0 ? `${missingFaqsCount} missing FAQs` : 'All FAQs synced',
      checked: includeFaqs,
      onToggle: setIncludeFaqs,
      ready: missingFaqsCount === 0,
      addLabel: '+ Add',
      onAdd: () => triggerAddInSection('faqs'),
    },
  ];

  const anySelected = includeSettings || includeServices || includePortfolio || includeFaqs;

  return (
    <div className="space-y-6">
      <div className="bg-[#0F2532] border border-[#00BFA5]/50 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-[#F4F7FA]">Database Starter Content Manager</h2>
            <p className="text-xs text-[#AABBC7] leading-relaxed max-w-2xl">
              Add new items, manage visibility, edit existing records, and selectively publish your approved starter settings, services, portfolio previews, and FAQs. By default, publishing only adds missing items so your custom edits are never overwritten.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleSelectMissingOnly}
              className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#16404A] bg-[#091929] text-[#AABBC7] hover:text-[#00F6C5] hover:border-[#00F6C5]/50 cursor-pointer"
            >
              Missing Only
            </button>
            <button
              type="button"
              onClick={handleSelectAll}
              className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#16404A] bg-[#091929] text-[#AABBC7] hover:text-[#00F6C5] hover:border-[#00F6C5]/50 cursor-pointer"
            >
              Select All
            </button>
            <label className="flex items-center gap-2 text-xs text-[#AABBC7] cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteExisting}
                onChange={(e) => setOverwriteExisting(e.target.checked)}
                className="accent-[#00F6C5] w-4 h-4"
              />
              Overwrite existing defaults
            </label>
            <button
              type="button"
              disabled={publishing || !anySelected || totalPendingWrites === 0}
              onClick={() => void handlePublishSelected()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#091929] bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${publishing ? 'animate-spin' : ''}`} />
              {publishing
                ? 'Publishing…'
                : overwriteExisting
                  ? `Republish Selected (${totalPendingWrites})`
                  : totalPendingWrites > 0
                    ? `Publish Selected Missing (${totalPendingWrites})`
                    : 'All Selected Published'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {sectionCards.map((card) => {
            const Icon = card.icon;
            const selected = activeSection === card.id;
            return (
              <div
                key={card.id}
                className={`rounded-xl border p-4 transition-colors flex flex-col justify-between gap-3 ${
                  selected
                    ? 'bg-[#091929] border-[#00F6C5]'
                    : 'bg-[#091929]/55 border-[#16404A] hover:border-[#00BFA5]/60'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveSection(card.id)}
                      className="flex items-center gap-2 text-left cursor-pointer"
                    >
                      <Icon className="w-4 h-4 text-[#00F6C5]" />
                      <span className="text-xs font-semibold text-[#F4F7FA]">{card.label}</span>
                    </button>
                    <input
                      type="checkbox"
                      aria-label={`Include ${card.label} when publishing`}
                      checked={card.checked}
                      onChange={(e) => card.onToggle(e.target.checked)}
                      className="accent-[#00F6C5] w-4 h-4 cursor-pointer"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection(card.id)}
                    className="w-full text-left mt-3 cursor-pointer"
                  >
                    <p className="text-lg font-bold text-[#F4F7FA] tabular-nums flex items-center gap-1.5">
                      {card.stat}
                      {card.ready && <CheckCircle2 className="w-4 h-4 text-[#00F6C5]" aria-hidden="true" />}
                    </p>
                    <p className="text-[11px] text-[#AABBC7] mt-0.5">{card.detail}</p>
                  </button>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-[#16404A]/80">
                  <button
                    type="button"
                    onClick={() => setActiveSection(card.id)}
                    className={`flex-1 py-1.5 px-2.5 text-[11px] font-semibold rounded-lg border cursor-pointer transition-colors ${
                      selected
                        ? 'border-[#00F6C5]/50 bg-[#00F6C5]/15 text-[#00F6C5]'
                        : 'border-[#16404A] bg-[#0F2532] text-[#F4F7FA] hover:border-[#00F6C5]/50 hover:text-[#00F6C5]'
                    }`}
                  >
                    {card.id === 'settings' ? 'Edit Settings' : 'Manage & Edit'}
                  </button>
                  {card.onAdd && card.addLabel && (
                    <button
                      type="button"
                      onClick={card.onAdd}
                      className="py-1.5 px-2.5 text-[11px] font-semibold rounded-lg bg-[#00F6C5] text-[#091929] hover:bg-[#00BFA5] cursor-pointer whitespace-nowrap"
                    >
                      {card.addLabel}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section Editor Sub-tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0F2532] border border-[#16404A] rounded-xl w-fit">
        {[
          { id: 'settings' as StarterSection, label: 'Starter Settings' },
          { id: 'services' as StarterSection, label: `Services (${services.length}/${DEFAULT_SERVICES.length})` },
          { id: 'portfolio' as StarterSection, label: `Portfolio Previews (${portfolio.length}/${DEFAULT_PORTFOLIO.length})` },
          { id: 'faqs' as StarterSection, label: `FAQs (${faqs.length}/${DEFAULT_FAQS.length})` },
        ].map((sub) => (
          <button
            key={sub.id}
            type="button"
            onClick={() => setActiveSection(sub.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              activeSection === sub.id
                ? 'bg-[#00F6C5] text-[#091929]'
                : 'text-[#AABBC7] hover:text-[#F4F7FA]'
            }`}
          >
            {sub.label}
          </button>
        ))}
      </div>

      {activeSection === 'settings' && (
        <div className="space-y-4">
          {!settingsExists && (
            <div className="bg-[#0F2532] border border-[#00F6C5]/40 rounded-xl p-4 text-xs text-[#AABBC7]">
              These starter settings are currently in <strong className="text-[#00F6C5]">draft</strong> mode. Review or edit your business info and social media handles below, then click <strong className="text-[#F4F7FA]">Save Settings</strong> to publish them live immediately.
            </div>
          )}
          <SettingsAdminPanel settings={settings} onReload={onReload} onNotify={onNotify} />
        </div>
      )}

      {activeSection === 'services' && (
        <ServicesAdminPanel
          services={services}
          mediaAssets={mediaAssets}
          autoOpenNewTrigger={addTriggers.services}
          onAssetsChanged={onAssetsChanged}
          onReload={onReload}
          onNotify={onNotify}
        />
      )}

      {activeSection === 'portfolio' && (
        <PortfolioAdminPanel
          portfolio={portfolio}
          mediaAssets={mediaAssets}
          autoOpenNewTrigger={addTriggers.portfolio}
          onAssetsChanged={onAssetsChanged}
          onReload={onReload}
          onNotify={onNotify}
        />
      )}

      {activeSection === 'faqs' && (
        <ChatbotAdminPanel
          faqs={faqs}
          handoffs={handoffs}
          autoOpenNewTrigger={addTriggers.faqs}
          onReload={onReload}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
