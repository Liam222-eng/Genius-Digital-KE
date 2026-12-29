import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Globe,
  History,
  Home,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CYBER_SERVICES_DISCLAIMER,
  DEFAULT_BLOG_POSTS,
  DEFAULT_FAQS,
  DEFAULT_PORTFOLIO,
  DEFAULT_PRICING_PACKAGES,
  DEFAULT_SERVICES,
  DEFAULT_SITE_SETTINGS,
  getServiceImage,
  STARTER_BRAND_ASSETS,
  STARTER_BRAND_COLORS,
} from '../../data/defaults';
import type {
  AuditLogRecord,
  BlogPostRecord,
  ChatHandoffRecord,
  FaqItem,
  MediaAssetRecord,
  PortfolioItem,
  PricingPackageRecord,
  ServiceItem,
  SiteSettings,
} from '../../types/models';
import {
  archiveStarterService,
  deleteStarterBackup,
  deleteStarterRecord,
  FOOTER_SETTING_KEYS,
  getBlogDiffState,
  getFaqDiffState,
  getPortfolioDiffState,
  getPricingDiffState,
  getServiceDiffState,
  getSettingsGroupState,
  HOMEPAGE_SETTING_KEYS,
  IDENTITY_SETTING_KEYS,
  initializeStarterCategories,
  loadStarterBackups,
  restoreFromBackupSnapshot,
  restoreStarterRecords,
  toggleStarterRecordPublished,
  type StarterBackupSnapshot,
  type StarterCategoryId,
  type StarterInitReport,
  type StarterRecordState,
  type StarterRestoreTarget,
} from '../../lib/starterRepository';
import { formatDate, formatDateTime, formatKes } from '../../lib/format';
import {
  ChatbotAdminPanel,
  PortfolioAdminPanel,
  ServicesAdminPanel,
  SettingsAdminPanel,
} from './AdminCatalogPanels';
import {
  AdminBlogPanel,
  AdminPricingPanel,
} from './AdminCmsPanels';
import { AdminHomepageCmsModule } from './AdminHomepageCmsModule';

interface AdminStarterContentPanelProps {
  settings: SiteSettings;
  settingsExists: boolean;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  pricingPackages: PricingPackageRecord[];
  blogPosts: BlogPostRecord[];
  faqs: FaqItem[];
  handoffs: ChatHandoffRecord[];
  mediaAssets: MediaAssetRecord[];
  auditLogs: AuditLogRecord[];
  adminUid?: string;
  onAssetsChanged: () => Promise<void>;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onOpenMediaLibrary?: () => void;
}

type RecordFilter = 'all' | 'missing' | 'published' | 'draft' | 'archived' | 'customized' | 'default';

interface UnifiedStarterRow {
  category: 'services' | 'portfolio' | 'pricing' | 'blog' | 'faqs';
  id: string;
  title: string;
  subCategory: string;
  summary: string;
  description: string;
  imageUrl?: string;
  priceNote?: string;
  exists: boolean;
  published: boolean;
  archived: boolean;
  diffState: StarterRecordState;
  isCyber?: boolean;
  isSample?: boolean;
  rawDefault: unknown;
}

const ALL_CATEGORIES: StarterCategoryId[] = [
  'identity',
  'homepage',
  'services',
  'portfolio',
  'pricing',
  'blog',
  'footer',
  'faqs',
];

const CATEGORY_META: Array<{
  id: StarterCategoryId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'identity', label: 'Website Identity', shortLabel: 'Identity', icon: Globe },
  { id: 'homepage', label: 'Homepage Content', shortLabel: 'Homepage', icon: Home },
  { id: 'services', label: 'Services Content', shortLabel: 'Services', icon: Layers },
  { id: 'portfolio', label: 'Portfolio Previews', shortLabel: 'Portfolio', icon: FolderOpen },
  { id: 'pricing', label: 'Pricing Packages', shortLabel: 'Pricing', icon: Tag },
  { id: 'blog', label: 'Blog Drafts', shortLabel: 'Blog', icon: FileText },
  { id: 'footer', label: 'Footer & Contact', shortLabel: 'Footer', icon: Settings },
  { id: 'faqs', label: 'Chatbot FAQs', shortLabel: 'FAQs', icon: MessageSquare },
];

function diffBadgeClass(state: StarterRecordState): string {
  if (state === 'missing') return 'border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200';
  if (state === 'customized') return 'border-[#00BFA5]/50 bg-[#008975]/15 dark:bg-[#00BFA5]/15 text-[#008975] dark:text-[#00F6C5]';
  return 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7]';
}

function downloadBackupJson(snapshot: StarterBackupSnapshot) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `genius-digital-starter-backup-${snapshot.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function AdminStarterContentPanel({
  settings,
  settingsExists,
  services,
  portfolio,
  pricingPackages,
  blogPosts,
  faqs,
  handoffs,
  mediaAssets,
  auditLogs,
  adminUid,
  onAssetsChanged,
  onReload,
  onNotify,
  onOpenMediaLibrary,
}: AdminStarterContentPanelProps) {
  const [activeCategory, setActiveCategory] = useState<StarterCategoryId>('services');
  const [viewMode, setViewMode] = useState<'manager' | 'editor'>('manager');
  const [selectedCats, setSelectedCats] = useState<Record<StarterCategoryId, boolean>>({
    identity: true,
    homepage: true,
    services: true,
    portfolio: true,
    pricing: true,
    blog: true,
    footer: true,
    faqs: true,
  });
  const [leavePricesConfigurable, setLeavePricesConfigurable] = useState(true);
  const [preserveMediaOnRestore, setPreserveMediaOnRestore] = useState(true);

  const [search, setSearch] = useState('');
  const [recordFilter, setRecordFilter] = useState<RecordFilter>('all');

  const [runningInit, setRunningInit] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [report, setReport] = useState<StarterInitReport | null>(null);
  const [showInitPreview, setShowInitPreview] = useState(false);

  const [previewRow, setPreviewRow] = useState<UnifiedStarterRow | null>(null);
  const [deleteConfirmKey, setDeleteConfirmKey] = useState<string | null>(null);
  const [busyRowKey, setBusyRowKey] = useState<string | null>(null);

  const [restoreSelection, setRestoreSelection] = useState<StarterRestoreTarget[]>([]);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const [showBackups, setShowBackups] = useState(false);
  const [backups, setBackups] = useState<StarterBackupSnapshot[]>(() => loadStarterBackups(adminUid));

  const [addTriggers, setAddTriggers] = useState<{ services: number; portfolio: number; faqs: number }>({
    services: 0,
    portfolio: 0,
    faqs: 0,
  });

  // Lookup maps
  const serviceMap = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
  const portfolioMap = useMemo(() => new Map(portfolio.map((p) => [p.id, p])), [portfolio]);
  const pricingMap = useMemo(() => new Map(pricingPackages.map((p) => [p.id, p])), [pricingPackages]);
  const blogMap = useMemo(() => new Map(blogPosts.map((b) => [b.id, b])), [blogPosts]);
  const faqMap = useMemo(() => new Map(faqs.map((f) => [f.id, f])), [faqs]);

  // Settings group states
  const identityState = useMemo(
    () => getSettingsGroupState(settings, settingsExists, IDENTITY_SETTING_KEYS),
    [settings, settingsExists],
  );
  const homepageState = useMemo(
    () => getSettingsGroupState(settings, settingsExists, HOMEPAGE_SETTING_KEYS),
    [settings, settingsExists],
  );
  const footerState = useMemo(
    () => getSettingsGroupState(settings, settingsExists, FOOTER_SETTING_KEYS),
    [settings, settingsExists],
  );

  // Unified row builders for all 5 collection-backed categories
  const rowsByCategory = useMemo(() => {
    const svcRows: UnifiedStarterRow[] = DEFAULT_SERVICES.map((def) => {
      const live = serviceMap.get(def.id);
      const cur = live || def;
      return {
        category: 'services',
        id: def.id,
        title: cur.title,
        subCategory: cur.category,
        summary: cur.shortSummary,
        description: cur.description,
        imageUrl: getServiceImage(cur),
        priceNote: live
          ? live.quoteOnly || live.pricingType === 'Custom Quote' || live.startingPriceKes === 0
            ? 'Custom Quote (configurable)'
            : formatKes(live.startingPriceKes)
          : leavePricesConfigurable
          ? 'Configurable (KES 0 on init)'
          : formatKes(def.startingPriceKes),
        exists: Boolean(live),
        published: Boolean(live?.active && !live?.archived),
        archived: Boolean(live?.archived),
        diffState: getServiceDiffState(live, def),
        isCyber: def.category === 'Online Cyber and Government Services',
        rawDefault: def,
      };
    });

    const portRows: UnifiedStarterRow[] = DEFAULT_PORTFOLIO.map((def) => {
      const live = portfolioMap.get(def.id);
      const cur = live || def;
      return {
        category: 'portfolio',
        id: def.id,
        title: cur.title,
        subCategory: cur.category,
        summary: cur.summary,
        description: cur.description,
        imageUrl: cur.coverImageUrl,
        exists: Boolean(live),
        published: Boolean(live?.active),
        archived: false,
        diffState: getPortfolioDiffState(live, def),
        isSample: cur.isSample,
        rawDefault: def,
      };
    });

    const priceRows: UnifiedStarterRow[] = DEFAULT_PRICING_PACKAGES.map((def) => {
      const live = pricingMap.get(def.id);
      const cur = live || def;
      return {
        category: 'pricing',
        id: def.id,
        title: cur.name,
        subCategory: cur.category,
        summary: cur.description,
        description: cur.features.join('\n'),
        priceNote: cur.quoteOnly || cur.priceKes === 0 ? 'Custom Quote (unpriced template)' : formatKes(cur.priceKes),
        exists: Boolean(live),
        published: Boolean(live?.active),
        archived: false,
        diffState: getPricingDiffState(live, def),
        rawDefault: def,
      };
    });

    const blogRows: UnifiedStarterRow[] = DEFAULT_BLOG_POSTS.map((def) => {
      const live = blogMap.get(def.id);
      const cur = live || def;
      return {
        category: 'blog',
        id: def.id,
        title: cur.title,
        subCategory: cur.category,
        summary: cur.excerpt,
        description: cur.content,
        imageUrl: cur.featuredImageUrl,
        exists: Boolean(live),
        published: Boolean(live?.published),
        archived: false,
        diffState: getBlogDiffState(live, def),
        rawDefault: def,
      };
    });

    const faqRows: UnifiedStarterRow[] = DEFAULT_FAQS.map((def) => {
      const live = faqMap.get(def.id);
      const cur = live || def;
      return {
        category: 'faqs',
        id: def.id,
        title: cur.question,
        subCategory: cur.category,
        summary: cur.answer,
        description: cur.answer,
        exists: Boolean(live),
        published: Boolean(live?.active),
        archived: false,
        diffState: getFaqDiffState(live, def),
        rawDefault: def,
      };
    });

    return { services: svcRows, portfolio: portRows, pricing: priceRows, blog: blogRows, faqs: faqRows };
  }, [serviceMap, portfolioMap, pricingMap, blogMap, faqMap, leavePricesConfigurable]);

  // Real DB Setup Metrics
  const stats = useMemo(() => {
    const svcExisting = rowsByCategory.services.filter((r) => r.exists).length;
    const portExisting = rowsByCategory.portfolio.filter((r) => r.exists).length;
    const priceExisting = rowsByCategory.pricing.filter((r) => r.exists).length;
    const blogExisting = rowsByCategory.blog.filter((r) => r.exists).length;
    const faqExisting = rowsByCategory.faqs.filter((r) => r.exists).length;

    const totalDefaults =
      3 + // identity, homepage, footer settings groups
      DEFAULT_SERVICES.length +
      DEFAULT_PORTFOLIO.length +
      DEFAULT_PRICING_PACKAGES.length +
      DEFAULT_BLOG_POSTS.length +
      DEFAULT_FAQS.length;

    const totalSynced =
      (identityState.state !== 'missing' ? 1 : 0) +
      (homepageState.state !== 'missing' ? 1 : 0) +
      (footerState.state !== 'missing' ? 1 : 0) +
      svcExisting +
      portExisting +
      priceExisting +
      blogExisting +
      faqExisting;

    const missingRequired: string[] = [];
    if (!settingsExists) missingRequired.push('Website settings document (settings/site) not initialized');
    if (identityState.missingKeys.length > 0) missingRequired.push(`Identity missing fields: ${identityState.missingKeys.join(', ')}`);
    if (homepageState.missingKeys.length > 0) missingRequired.push(`Homepage missing fields: ${homepageState.missingKeys.join(', ')}`);
    if (footerState.missingKeys.length > 0) missingRequired.push(`Footer/Contact missing fields: ${footerState.missingKeys.join(', ')}`);
    if (svcExisting < DEFAULT_SERVICES.length) missingRequired.push(`${DEFAULT_SERVICES.length - svcExisting} starter services missing`);
    if (portExisting < DEFAULT_PORTFOLIO.length) missingRequired.push(`${DEFAULT_PORTFOLIO.length - portExisting} concept portfolio previews missing`);
    if (priceExisting < DEFAULT_PRICING_PACKAGES.length) missingRequired.push(`${DEFAULT_PRICING_PACKAGES.length - priceExisting} pricing package templates missing`);
    if (blogExisting < DEFAULT_BLOG_POSTS.length) missingRequired.push(`${DEFAULT_BLOG_POSTS.length - blogExisting} educational blog drafts missing`);
    if (faqExisting < DEFAULT_FAQS.length) missingRequired.push(`${DEFAULT_FAQS.length - faqExisting} chatbot FAQs missing`);

    const initActions = new Set(['init_starter_content', 'seed_starter_content', 'publish_starter_selected']);
    const lastInitLog = auditLogs.find((l) => initActions.has(l.action));

    const updatedDates: string[] = [];
    if (settings.updatedAt) updatedDates.push(settings.updatedAt);
    services.forEach((s) => s.updatedAt && updatedDates.push(s.updatedAt));
    portfolio.forEach((p) => p.updatedAt && updatedDates.push(p.updatedAt));
    pricingPackages.forEach((p) => p.updatedAt && updatedDates.push(p.updatedAt));
    blogPosts.forEach((b) => b.updatedAt && updatedDates.push(b.updatedAt));
    faqs.forEach((f) => f.updatedAt && updatedDates.push(f.updatedAt));
    updatedDates.sort((a, b) => b.localeCompare(a));

    return {
      totalDefaults,
      totalSynced,
      svcExisting,
      portExisting,
      priceExisting,
      blogExisting,
      faqExisting,
      missingRequired,
      lastInitializedAt: lastInitLog?.createdAt,
      lastUpdatedAt: updatedDates[0],
    };
  }, [
    rowsByCategory,
    identityState,
    homepageState,
    footerState,
    settingsExists,
    auditLogs,
    settings.updatedAt,
    services,
    portfolio,
    pricingPackages,
    blogPosts,
    faqs,
  ]);

  const cardStatusMap: Record<StarterCategoryId, { stat: string; detail: string; status: 'complete' | 'partial' | 'missing' }> = {
    identity: {
      stat: identityState.state === 'missing' ? 'Not set' : identityState.state === 'customized' ? 'Customized' : 'Default',
      detail: identityState.missingKeys.length > 0 ? `${identityState.missingKeys.length} missing field(s)` : `${identityState.filledCount}/${IDENTITY_SETTING_KEYS.length} fields set`,
      status: identityState.state === 'missing' ? 'missing' : identityState.missingKeys.length > 0 ? 'partial' : 'complete',
    },
    homepage: {
      stat: homepageState.state === 'missing' ? 'Not set' : homepageState.state === 'customized' ? 'Customized' : 'Default',
      detail: homepageState.missingKeys.length > 0 ? `${homepageState.missingKeys.length} missing field(s)` : `${homepageState.filledCount}/${HOMEPAGE_SETTING_KEYS.length} fields set`,
      status: homepageState.state === 'missing' ? 'missing' : homepageState.missingKeys.length > 0 ? 'partial' : 'complete',
    },
    services: {
      stat: `${stats.svcExisting}/${DEFAULT_SERVICES.length}`,
      detail: stats.svcExisting === DEFAULT_SERVICES.length ? `${services.filter((s) => s.active && !s.archived).length} published live` : `${DEFAULT_SERVICES.length - stats.svcExisting} missing`,
      status: stats.svcExisting === 0 ? 'missing' : stats.svcExisting < DEFAULT_SERVICES.length ? 'partial' : 'complete',
    },
    portfolio: {
      stat: `${stats.portExisting}/${DEFAULT_PORTFOLIO.length}`,
      detail: stats.portExisting === DEFAULT_PORTFOLIO.length ? 'Concept previews ready' : `${DEFAULT_PORTFOLIO.length - stats.portExisting} missing`,
      status: stats.portExisting === 0 ? 'missing' : stats.portExisting < DEFAULT_PORTFOLIO.length ? 'partial' : 'complete',
    },
    pricing: {
      stat: `${stats.priceExisting}/${DEFAULT_PRICING_PACKAGES.length}`,
      detail: `${pricingPackages.filter((p) => p.active).length} published · quote-only templates`,
      status: stats.priceExisting === 0 ? 'missing' : stats.priceExisting < DEFAULT_PRICING_PACKAGES.length ? 'partial' : 'complete',
    },
    blog: {
      stat: `${stats.blogExisting}/${DEFAULT_BLOG_POSTS.length}`,
      detail: `${blogPosts.filter((b) => b.published).length} published · draft guides`,
      status: stats.blogExisting === 0 ? 'missing' : stats.blogExisting < DEFAULT_BLOG_POSTS.length ? 'partial' : 'complete',
    },
    footer: {
      stat: footerState.state === 'missing' ? 'Not set' : footerState.state === 'customized' ? 'Customized' : 'Default',
      detail: footerState.missingKeys.length > 0 ? `${footerState.missingKeys.length} optional/empty` : 'Contact verified & preserved',
      status: footerState.state === 'missing' ? 'missing' : footerState.missingKeys.length > 0 ? 'partial' : 'complete',
    },
    faqs: {
      stat: `${stats.faqExisting}/${DEFAULT_FAQS.length}`,
      detail: `${faqs.filter((f) => f.active).length} active in assistant`,
      status: stats.faqExisting === 0 ? 'missing' : stats.faqExisting < DEFAULT_FAQS.length ? 'partial' : 'complete',
    },
  };

  const chosenCategories = ALL_CATEGORIES.filter((c) => selectedCats[c]);

  const initPreviewPlan = useMemo(() => {
    const toCreate: Array<{ category: string; label: string }> = [];
    const toSkip: Array<{ category: string; label: string }> = [];

    const checkGroup = (id: StarterCategoryId, label: string, missingCount: number, isMissingDoc: boolean) => {
      if (!selectedCats[id]) return;
      if (isMissingDoc || missingCount > 0) toCreate.push({ category: label, label: isMissingDoc ? 'Initialize default fields' : `Fill ${missingCount} empty field(s)` });
      else toSkip.push({ category: label, label: 'Existing customized values preserved' });
    };

    checkGroup('identity', 'Website Identity', identityState.missingKeys.length, identityState.state === 'missing');
    checkGroup('homepage', 'Homepage Content', homepageState.missingKeys.length, homepageState.state === 'missing');
    checkGroup('footer', 'Footer & Contact', footerState.missingKeys.length, footerState.state === 'missing');

    const checkRows = (cat: 'services' | 'portfolio' | 'pricing' | 'blog' | 'faqs', label: string) => {
      if (!selectedCats[cat]) return;
      for (const row of rowsByCategory[cat]) {
        if (!row.exists) toCreate.push({ category: label, label: row.title });
        else toSkip.push({ category: label, label: row.title });
      }
    };

    checkRows('services', 'Services');
    checkRows('portfolio', 'Portfolio');
    checkRows('pricing', 'Pricing');
    checkRows('blog', 'Blog');
    checkRows('faqs', 'FAQs');

    return { toCreate, toSkip };
  }, [selectedCats, identityState, homepageState, footerState, rowsByCategory]);

  const handleSelectMissingOnly = () => {
    setSelectedCats({
      identity: cardStatusMap.identity.status !== 'complete',
      homepage: cardStatusMap.homepage.status !== 'complete',
      services: cardStatusMap.services.status !== 'complete',
      portfolio: cardStatusMap.portfolio.status !== 'complete',
      pricing: cardStatusMap.pricing.status !== 'complete',
      blog: cardStatusMap.blog.status !== 'complete',
      footer: cardStatusMap.footer.status !== 'complete',
      faqs: cardStatusMap.faqs.status !== 'complete',
    });
  };

  const handleSelectAll = () => {
    setSelectedCats({
      identity: true,
      homepage: true,
      services: true,
      portfolio: true,
      pricing: true,
      blog: true,
      footer: true,
      faqs: true,
    });
  };

  const handleClearSelection = () => {
    setSelectedCats({
      identity: false,
      homepage: false,
      services: false,
      portfolio: false,
      pricing: false,
      blog: false,
      footer: false,
      faqs: false,
    });
  };

  const handleRunInitialize = async () => {
    if (chosenCategories.length === 0) return;
    setShowInitPreview(false);
    setRunningInit(true);
    setReport(null);
    try {
      const res = await initializeStarterCategories({
        categories: chosenCategories,
        leaveServicePricesConfigurable: leavePricesConfigurable,
        existingServices: services,
        existingPortfolio: portfolio,
        existingPricing: pricingPackages,
        existingBlogs: blogPosts,
        existingFaqs: faqs,
        settingsExists,
        onProgress: (done, total, label) => setProgress({ done, total, label }),
      });
      setReport(res);
      await onReload();
      if (res.failed.length > 0) {
        onNotify(`Initialized with ${res.failed.length} failed record(s). Check completion report.`);
      } else if (res.created === 0 && res.updated === 0) {
        onNotify('All selected starter records already exist — customized content was preserved.');
      } else {
        onNotify(`Initialized ${res.created} created, ${res.updated} updated, ${res.skipped} preserved.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Starter initialization failed.');
    } finally {
      setRunningInit(false);
      setProgress(null);
    }
  };

  // Record filtering for manager table
  const isCollectionCategory = ['services', 'portfolio', 'pricing', 'blog', 'faqs'].includes(activeCategory);
  const currentRows = useMemo(() => {
    if (!isCollectionCategory) return [];
    const list = rowsByCategory[activeCategory as 'services' | 'portfolio' | 'pricing' | 'blog' | 'faqs'];
    const q = search.trim().toLowerCase();
    return list.filter((row) => {
      if (q && !`${row.title} ${row.subCategory} ${row.summary}`.toLowerCase().includes(q)) return false;
      if (recordFilter === 'missing') return !row.exists;
      if (recordFilter === 'published') return row.exists && row.published && !row.archived;
      if (recordFilter === 'draft') return row.exists && !row.published && !row.archived;
      if (recordFilter === 'archived') return row.archived;
      if (recordFilter === 'customized') return row.diffState === 'customized';
      if (recordFilter === 'default') return row.diffState === 'default';
      return true;
    });
  }, [activeCategory, isCollectionCategory, rowsByCategory, search, recordFilter]);

  const toggleRestoreTarget = (target: StarterRestoreTarget) => {
    setRestoreSelection((prev) => {
      const key = `${target.category}:${target.id}`;
      const exists = prev.some((x) => `${x.category}:${x.id}` === key);
      if (exists) return prev.filter((x) => `${x.category}:${x.id}` !== key);
      return [...prev, target];
    });
  };

  const openSingleRestore = (target: StarterRestoreTarget) => {
    setRestoreSelection([target]);
    setShowRestoreModal(true);
  };

  const handleConfirmRestore = async () => {
    if (restoreSelection.length === 0) return;
    setRestoring(true);
    try {
      const res = await restoreStarterRecords({
        targets: restoreSelection,
        preserveMedia: preserveMediaOnRestore,
        leaveServicePricesConfigurable: leavePricesConfigurable,
        liveSettings: settings,
        settingsExists,
        liveServices: services,
        livePortfolio: portfolio,
        livePricing: pricingPackages,
        liveBlogs: blogPosts,
        liveFaqs: faqs,
        adminUid,
      });
      setBackups(loadStarterBackups(adminUid));
      setReport(res);
      setShowRestoreModal(false);
      setRestoreSelection([]);
      await onReload();
      if (res.failed.length > 0) {
        onNotify(`Restore finished with ${res.failed.length} error(s). Backup saved.`);
      } else {
        onNotify(`Restored ${res.updated + res.created} record(s). Backup snapshot created.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoring(false);
    }
  };

  const handleRollbackBackup = async (snapshot: StarterBackupSnapshot) => {
    setRestoring(true);
    try {
      const res = await restoreFromBackupSnapshot(snapshot);
      setReport(res);
      setShowBackups(false);
      await onReload();
      onNotify(`Rolled back snapshot ${snapshot.id} (${res.updated} record(s)).`);
    } catch {
      onNotify('Could not restore backup snapshot.');
    } finally {
      setRestoring(false);
    }
  };

  const handleTogglePublished = async (row: UnifiedStarterRow) => {
    const key = `${row.category}:${row.id}`;
    setBusyRowKey(key);
    try {
      await toggleStarterRecordPublished({
        category: row.category,
        id: row.id,
        title: row.title,
        nextPublished: !row.published,
      });
      await onReload();
      onNotify(`${!row.published ? 'Published' : 'Unpublished'} "${row.title}".`);
    } catch {
      onNotify(`Could not update publication status for "${row.title}".`);
    } finally {
      setBusyRowKey(null);
    }
  };

  const handleArchiveService = async (row: UnifiedStarterRow) => {
    const key = `${row.category}:${row.id}`;
    setBusyRowKey(key);
    try {
      await archiveStarterService(row.id, row.title);
      await onReload();
      onNotify(`Archived "${row.title}".`);
    } catch {
      onNotify(`Could not archive "${row.title}".`);
    } finally {
      setBusyRowKey(null);
    }
  };

  const handleDeleteRow = async (row: UnifiedStarterRow) => {
    const key = `${row.category}:${row.id}`;
    setBusyRowKey(key);
    try {
      await deleteStarterRecord({ category: row.category, id: row.id, title: row.title });
      setDeleteConfirmKey(null);
      await onReload();
      onNotify(`Deleted starter record "${row.title}".`);
    } catch {
      onNotify(`Could not delete "${row.title}".`);
    } finally {
      setBusyRowKey(null);
    }
  };

  const getDiffLabelForTarget = (target: StarterRestoreTarget): StarterRecordState => {
    if (target.category === 'identity') return identityState.state;
    if (target.category === 'homepage') return homepageState.state;
    if (target.category === 'footer') return footerState.state;
    const match = rowsByCategory[target.category].find((r) => r.id === target.id);
    return match?.diffState || 'missing';
  };

  return (
    <div className="space-y-6">
      {/* Dashboard Header & Initialization Controls */}
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Starter Content Manager</h2>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed max-w-2xl">
              Review, initialize, edit, and safely restore default Genius Digital website records without overwriting customized content or inventing prices.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSelectMissingOnly}
              className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
            >
              Missing Only
            </button>
            <button
              type="button"
              onClick={handleSelectAll}
              className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={handleClearSelection}
              className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => {
                setBackups(loadStarterBackups(adminUid));
                setShowBackups(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
              Backups ({backups.length})
            </button>
            {onOpenMediaLibrary && (
              <button
                type="button"
                onClick={onOpenMediaLibrary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
                Media Library
              </button>
            )}
          </div>
        </div>

        {/* Real DB Setup Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 space-y-1">
            <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Starter Records Synced</p>
            <p className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
              {stats.totalSynced} <span className="text-xs font-normal text-[#475569] dark:text-[#AABBC7]">/ {stats.totalDefaults}</span>
            </p>
          </div>
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 space-y-1">
            <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Missing Required Items</p>
            <p className={`text-xl font-semibold tabular-nums ${stats.missingRequired.length > 0 ? 'text-amber-800 dark:text-amber-200' : 'text-[#008975] dark:text-[#00F6C5]'}`}>
              {stats.missingRequired.length === 0 ? 'Complete' : stats.missingRequired.length}
            </p>
          </div>
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 space-y-1">
            <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#008975] dark:text-[#00BFA5]" />
              Last Initialization
            </p>
            <p className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
              {stats.lastInitializedAt ? formatDateTime(stats.lastInitializedAt) : 'Not recorded yet'}
            </p>
          </div>
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 space-y-1">
            <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Last Content Update</p>
            <p className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
              {stats.lastUpdatedAt ? formatDateTime(stats.lastUpdatedAt) : '—'}
            </p>
          </div>
        </div>

        {/* Missing Required Content Banner */}
        {stats.missingRequired.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-200 inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Missing Starter Content Detected
              </p>
              <p className="text-[11px] text-amber-900 dark:text-amber-100/80">
                {stats.missingRequired.join(' · ')}
              </p>
            </div>
          </div>
        )}

        {/* Action Row */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1 border-t border-[#DCE5EE] dark:border-[#16404A]">
          <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#AABBC7] cursor-pointer">
            <input
              type="checkbox"
              checked={leavePricesConfigurable}
              onChange={(e) => setLeavePricesConfigurable(e.target.checked)}
              className="accent-[#00F6C5] w-4 h-4"
            />
            Leave new service prices configurable (KES 0 / Custom Quote — never invent prices)
          </label>
          <div className="flex flex-wrap items-center gap-2.5">
            {restoreSelection.length > 0 && (
              <button
                type="button"
                onClick={() => setShowRestoreModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 hover:border-amber-400 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore Selected ({restoreSelection.length})
              </button>
            )}
            <button
              type="button"
              disabled={runningInit || chosenCategories.length === 0}
              onClick={() => setShowInitPreview(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/60 dark:hover:border-[#00F6C5]/60 cursor-pointer disabled:opacity-50"
            >
              <Eye className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
              Preview ({initPreviewPlan.toCreate.length} new)
            </button>
            <button
              type="button"
              disabled={runningInit || chosenCategories.length === 0}
              onClick={() => void handleRunInitialize()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold gd-admin-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${runningInit ? 'animate-spin' : ''}`} />
              {runningInit ? 'Initializing...' : `Initialize Selected Missing (${initPreviewPlan.toCreate.length})`}
            </button>
          </div>
        </div>

        {/* Live Initialization Progress */}
        {progress && (
          <div className="rounded-xl border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#091929] dark:text-[#F4F7FA] truncate">{progress.label}</span>
              <span className="text-[#008975] dark:text-[#00F6C5] font-semibold tabular-nums shrink-0">
                {progress.done}/{progress.total}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white dark:bg-[#0F2532] overflow-hidden">
              <div
                className="h-full bg-[#00F6C5] transition-all duration-200"
                style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Completion / Failure Report */}
        {report && (
          <div
            className={`rounded-xl border p-4 space-y-2 ${
              report.failed.length > 0
                ? 'border-rose-500/40 bg-rose-50 dark:bg-rose-950/25'
                : 'border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className={`text-xs font-semibold ${report.failed.length > 0 ? 'text-rose-800 dark:text-rose-200' : 'text-[#008975] dark:text-[#00F6C5]'}`}>
                  Operation Report — {formatDateTime(report.finishedAt)}
                </p>
                <p className="text-xs text-[#091929] dark:text-[#F4F7FA]">{report.summary}</p>
              </div>
              <button
                type="button"
                aria-label="Dismiss report"
                onClick={() => setReport(null)}
                className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {report.failed.length > 0 && (
              <ul className="text-[11px] text-rose-800 dark:text-rose-200/90 space-y-1 pt-1 border-t border-rose-500/30">
                {report.failed.map((f) => (
                  <li key={`${f.category}:${f.id}`}>
                    <strong>{f.category}</strong> · {f.title}: {f.error}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* 8 Category Status Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {CATEGORY_META.map((cat) => {
            const Icon = cat.icon;
            const info = cardStatusMap[cat.id];
            const isActive = activeCategory === cat.id;
            return (
              <div
                key={cat.id}
                className={`rounded-xl border p-3.5 transition-colors space-y-2.5 ${
                  isActive
                    ? 'bg-[#F4F7FA] dark:bg-[#091929] border-[#008975] dark:border-[#00F6C5]'
                    : 'bg-[#F4F7FA]/60 dark:bg-[#091929]/60 border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975]/60 dark:hover:border-[#00BFA5]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                  >
                    <Icon className="w-4 h-4 text-[#008975] dark:text-[#00F6C5] shrink-0" />
                    <span className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{cat.label}</span>
                  </button>
                  <input
                    type="checkbox"
                    aria-label={`Include ${cat.label} in initialization`}
                    checked={selectedCats[cat.id]}
                    onChange={(e) => setSelectedCats((prev) => ({ ...prev, [cat.id]: e.target.checked }))}
                    className="accent-[#00F6C5] w-4 h-4 cursor-pointer shrink-0"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className="w-full text-left cursor-pointer space-y-0.5"
                >
                  <p className="text-base font-bold text-[#091929] dark:text-[#F4F7FA] tabular-nums flex items-center gap-1.5">
                    {info.stat}
                    {info.status === 'complete' && <CheckCircle2 className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />}
                  </p>
                  <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">{info.detail}</p>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Category View Switcher (for collection categories) */}
      {isCollectionCategory && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('manager')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                viewMode === 'manager' ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              Audit &amp; Starter Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('editor')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                viewMode === 'editor' ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              Full Live Editor (Media Library)
            </button>
          </div>
          {(activeCategory === 'services' || activeCategory === 'portfolio' || activeCategory === 'faqs') && (
            <button
              type="button"
              onClick={() => {
                setViewMode('editor');
                setAddTriggers((prev) => ({
                  ...prev,
                  [activeCategory]: prev[activeCategory as 'services' | 'portfolio' | 'faqs'] + 1,
                }));
              }}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
            >
              + Add New {CATEGORY_META.find((c) => c.id === activeCategory)?.shortLabel}
            </button>
          )}
        </div>
      )}

      {/* --- CATEGORY CONTENT --- */}

      {/* A. Website Identity */}
      {activeCategory === 'identity' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Brand Colours &amp; Asset References</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Official visual tokens and public logo/sharing assets configured for Genius Digital.</p>
              </div>
              <button
                type="button"
                onClick={() => openSingleRestore({ category: 'identity', id: 'settings/site', title: 'Website Identity fields' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-amber-200 hover:border-amber-500/50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore Identity Defaults
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 flex items-center gap-3">
                <img src={STARTER_BRAND_ASSETS.logoPath} alt="Genius Digital logo" className="w-12 h-12 object-contain rounded bg-white dark:bg-[#0F2532] p-1" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Official Logo</p>
                  <p className="text-[11px] font-mono text-[#475569] dark:text-[#AABBC7] truncate">{STARTER_BRAND_ASSETS.logoPath}</p>
                </div>
              </div>
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 flex items-center gap-3">
                <img src={STARTER_BRAND_ASSETS.ogImagePath} alt="Social sharing preview" className="w-12 h-12 object-cover rounded bg-white dark:bg-[#0F2532]" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">OG Preview Image</p>
                  <p className="text-[11px] font-mono text-[#475569] dark:text-[#AABBC7] truncate">{STARTER_BRAND_ASSETS.ogImagePath}</p>
                </div>
              </div>
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 flex items-center gap-3">
                <img src={STARTER_BRAND_ASSETS.faviconPath} alt="Favicon" className="w-10 h-10 object-contain rounded bg-white dark:bg-[#0F2532] p-1" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Website URL / Favicon</p>
                  <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">{STARTER_BRAND_ASSETS.websiteUrl}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {STARTER_BRAND_COLORS.map((col) => (
                <div key={col.hex} className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-2.5 space-y-1.5">
                  <div className="h-7 rounded-md border border-white/10" style={{ backgroundColor: col.hex }} />
                  <p className="text-[11px] font-semibold text-[#091929] dark:text-[#F4F7FA] leading-tight">{col.name}</p>
                  <p className="text-[10px] font-mono text-[#008975] dark:text-[#00F6C5]">{col.hex}</p>
                </div>
              ))}
            </div>
          </div>

          <SettingsAdminPanel settings={settings} onReload={onReload} onNotify={onNotify} />
        </div>
      )}

      {/* B. Homepage Content */}
      {activeCategory === 'homepage' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#475569] dark:text-[#AABBC7]">
              Homepage edits save directly to <code className="text-[#008975] dark:text-[#00F6C5]">settings/site</code> (single source of truth shared with Homepage CMS).
              {' '}Featured services live: <strong className="text-[#091929] dark:text-[#F4F7FA]">{services.filter((s) => s.featuredOnHome && s.active && !s.archived).length}</strong>.
            </div>
            <button
              type="button"
              onClick={() => openSingleRestore({ category: 'homepage', id: 'settings/site', title: 'Homepage Content copy' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-amber-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Homepage Copy
            </button>
          </div>
          <AdminHomepageCmsModule
            settings={settings}
            mediaAssets={mediaAssets}
            services={services}
            portfolio={portfolio}
            blogPosts={blogPosts}
            onReload={onReload}
            onAssetsChanged={onAssetsChanged}
          />
        </div>
      )}

      {/* G. Footer & Contact */}
      {activeCategory === 'footer' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Footer &amp; Contact Summary</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Existing verified contact details are preserved during initialization and restore.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openSingleRestore({ category: 'footer', id: 'settings/site', title: 'Footer & Contact defaults (empty fields only)' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-amber-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore Footer Note
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 space-y-1">
                <p className="text-[#475569] dark:text-[#AABBC7]">Business Email</p>
                <p className="text-[#091929] dark:text-[#F4F7FA] font-medium">{settings.email || DEFAULT_SITE_SETTINGS.email}</p>
              </div>
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 space-y-1">
                <p className="text-[#475569] dark:text-[#AABBC7]">WhatsApp</p>
                <p className="text-[#091929] dark:text-[#F4F7FA] font-medium">{settings.whatsappDisplay || DEFAULT_SITE_SETTINGS.whatsappDisplay}</p>
              </div>
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 space-y-1">
                <p className="text-[#475569] dark:text-[#AABBC7]">Copyright Notice</p>
                <p className="text-[#091929] dark:text-[#F4F7FA] font-medium">
                  © {new Date().getFullYear()} {settings.businessName || 'Genius Digital'}. All rights reserved.
                </p>
              </div>
            </div>
            {settings.footerNote && (
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] border-t border-[#DCE5EE] dark:border-[#16404A] pt-3">
                <strong className="text-[#091929] dark:text-[#F4F7FA]">Footer note:</strong> {settings.footerNote}
              </p>
            )}
          </div>
          <SettingsAdminPanel settings={settings} onReload={onReload} onNotify={onNotify} />
        </div>
      )}

      {/* Collection Categories: Audit & Starter Table */}
      {isCollectionCategory && viewMode === 'manager' && (
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-4">
          {activeCategory === 'services' && (
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] px-3.5 py-2.5 text-[11px] text-[#475569] dark:text-[#AABBC7] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#008975] dark:text-[#00F6C5] shrink-0 mt-0.5" />
              <span>
                Government-related services are framed strictly as independent application and administrative assistance. Leave service prices configurable (KES 0 / Custom Quote) until approved.
              </span>
            </div>
          )}
          {activeCategory === 'pricing' && (
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] px-3.5 py-2.5 text-[11px] text-[#475569] dark:text-[#AABBC7]">
              Pricing starter templates are created as <strong className="text-[#091929] dark:text-[#F4F7FA]">draft quote-only packages</strong> with no fabricated prices or discounts.
            </div>
          )}
          {activeCategory === 'blog' && (
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] px-3.5 py-2.5 text-[11px] text-[#475569] dark:text-[#AABBC7]">
              Blog starter records are educational guide <strong className="text-[#091929] dark:text-[#F4F7FA]">drafts</strong> (unpublished) — no fabricated company news, achievements, or testimonials.
            </div>
          )}
          {activeCategory === 'portfolio' && (
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] px-3.5 py-2.5 text-[11px] text-[#475569] dark:text-[#AABBC7]">
              Portfolio starter records are clearly labelled <strong className="text-[#091929] dark:text-[#F4F7FA]">Concept / Sample</strong> previews until replaced with approved client work.
            </div>
          )}

          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search starter records..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <select
              aria-label="Filter starter records"
              value={recordFilter}
              onChange={(e) => setRecordFilter(e.target.value as RecordFilter)}
              className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            >
              <option value="all">All records</option>
              <option value="missing">Not initialized (Missing)</option>
              <option value="published">Published live</option>
              <option value="draft">Draft / Unpublished</option>
              {activeCategory === 'services' && <option value="archived">Archived</option>}
              <option value="customized">Customized by admin</option>
              <option value="default">Matches default</option>
            </select>
          </div>

          <div className="overflow-x-auto border border-[#DCE5EE] dark:border-[#16404A] rounded-xl">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[#F4F7FA] dark:bg-[#091929] border-b border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                  <th className="py-2.5 px-3 w-8">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="py-2.5 px-3">Title</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Live Status</th>
                  <th className="py-2.5 px-3">Diff</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                {currentRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#475569] dark:text-[#AABBC7]">
                      No starter records match your filter.
                    </td>
                  </tr>
                ) : (
                  currentRows.map((row) => {
                    const key = `${row.category}:${row.id}`;
                    const checked = restoreSelection.some((t) => `${t.category}:${t.id}` === key);
                    const busy = busyRowKey === key;
                    return (
                      <tr key={key} className="hover:bg-[#E7F1F3]/35 dark:hover:bg-[#16404A]/35">
                        <td className="py-2.5 px-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.title} for restore`}
                            checked={checked}
                            onChange={() =>
                              toggleRestoreTarget({ category: row.category, id: row.id, title: row.title })
                            }
                            className="accent-[#00F6C5] w-3.5 h-3.5 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{row.title}</p>
                          {row.priceNote && <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{row.priceNote}</p>}
                          {row.isSample && (
                            <span className="inline-block mt-0.5 text-[10px] px-1.5 py-0.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                              Concept / Sample
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#475569] dark:text-[#AABBC7] whitespace-nowrap">{row.subCategory}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {!row.exists ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">
                              Missing
                            </span>
                          ) : row.archived ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7]">
                              Archived
                            </span>
                          ) : row.published ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5]">
                              Published
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7]">
                              Draft
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${diffBadgeClass(row.diffState)}`}>
                            {row.diffState === 'missing' ? 'Missing' : row.diffState === 'customized' ? 'Customized' : 'Default'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewRow(row)}
                              className="px-2 py-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                            >
                              Preview
                            </button>
                            <button
                              type="button"
                              onClick={() => setViewMode('editor')}
                              className="px-2 py-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975]/60 dark:hover:border-[#00F6C5]/60 cursor-pointer"
                            >
                              Edit
                            </button>
                            {row.exists && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleTogglePublished(row)}
                                  className="px-2 py-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00BFA5] cursor-pointer disabled:opacity-50"
                                >
                                  {row.published ? 'Unpublish' : 'Publish'}
                                </button>
                                {row.category === 'services' && !row.archived && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    title="Archive service"
                                    onClick={() => void handleArchiveService(row)}
                                    className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-amber-200 cursor-pointer disabled:opacity-50"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Restore default"
                                  onClick={() => openSingleRestore({ category: row.category, id: row.id, title: row.title })}
                                  className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-amber-200 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                                {deleteConfirmKey === key ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleDeleteRow(row)}
                                      className="px-2 py-1 rounded bg-rose-500/20 border border-rose-500/50 text-rose-800 dark:text-rose-200 font-semibold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteConfirmKey(null)}
                                      className="px-1.5 py-1 text-[#475569] dark:text-[#AABBC7] cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    title="Delete unused starter record"
                                    onClick={() => setDeleteConfirmKey(key)}
                                    className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-rose-300 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Collection Categories: Full Live Editors (integrated with Media Library) */}
      {isCollectionCategory && viewMode === 'editor' && (
        <>
          {activeCategory === 'services' && (
            <ServicesAdminPanel
              services={services}
              mediaAssets={mediaAssets}
              autoOpenNewTrigger={addTriggers.services}
              onAssetsChanged={onAssetsChanged}
              onReload={onReload}
              onNotify={onNotify}
            />
          )}
          {activeCategory === 'portfolio' && (
            <PortfolioAdminPanel
              portfolio={portfolio}
              mediaAssets={mediaAssets}
              autoOpenNewTrigger={addTriggers.portfolio}
              onAssetsChanged={onAssetsChanged}
              onReload={onReload}
              onNotify={onNotify}
            />
          )}
          {activeCategory === 'pricing' && (
            <AdminPricingPanel
              settings={settings}
              services={services}
              packages={pricingPackages}
              onReload={onReload}
            />
          )}
          {activeCategory === 'blog' && (
            <AdminBlogPanel
              posts={blogPosts}
              mediaAssets={mediaAssets}
              onReload={onReload}
              onAssetsChanged={onAssetsChanged}
            />
          )}
          {activeCategory === 'faqs' && (
            <ChatbotAdminPanel
              faqs={faqs}
              handoffs={handoffs}
              autoOpenNewTrigger={addTriggers.faqs}
              onReload={onReload}
              onNotify={onNotify}
            />
          )}
        </>
      )}

      {/* --- MODALS --- */}

      {/* Initialization Preview Modal */}
      {showInitPreview && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col">
            <div className="p-5 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Preview Starter Initialization</h3>
              <button type="button" onClick={() => setShowInitPreview(false)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="space-y-1.5">
                <p className="font-semibold text-[#008975] dark:text-[#00F6C5]">Will Create / Fill Missing ({initPreviewPlan.toCreate.length})</p>
                {initPreviewPlan.toCreate.length === 0 ? (
                  <p className="text-[#475569] dark:text-[#AABBC7]">Nothing missing in selected categories — safe to skip.</p>
                ) : (
                  <ul className="space-y-1 max-h-48 overflow-y-auto pr-1">
                    {initPreviewPlan.toCreate.map((item, idx) => (
                      <li key={idx} className="rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] px-3 py-1.5 flex justify-between gap-2">
                        <span className="text-[#091929] dark:text-[#F4F7FA]">{item.label}</span>
                        <span className="text-[#475569] dark:text-[#AABBC7] shrink-0">{item.category}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="space-y-1.5">
                <p className="font-semibold text-[#475569] dark:text-[#AABBC7]">Will Skip &amp; Preserve ({initPreviewPlan.toSkip.length})</p>
                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                  Existing records and customized contact details are never overwritten during initialization.
                </p>
              </div>
            </div>
            <div className="p-4 border-t border-[#DCE5EE] dark:border-[#16404A] flex justify-end gap-2.5">
              <button type="button" onClick={() => setShowInitPreview(false)} className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={runningInit}
                onClick={() => void handleRunInitialize()}
                className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
              >
                Confirm &amp; Initialize
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Preview Modal */}
      {previewRow && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl max-w-xl w-full max-h-[85vh] overflow-y-auto">
            <div className="p-5 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-[#008975] dark:text-[#00F6C5] font-medium">{previewRow.subCategory}</p>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{previewRow.title}</h3>
              </div>
              <button type="button" onClick={() => setPreviewRow(null)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {previewRow.imageUrl && (
                <img src={previewRow.imageUrl} alt={previewRow.title} className="w-full h-44 object-cover rounded-xl border border-[#DCE5EE] dark:border-[#16404A]" />
              )}
              <div className="flex flex-wrap gap-2">
                {previewRow.priceNote && (
                  <span className="px-2.5 py-1 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]">
                    {previewRow.priceNote}
                  </span>
                )}
                <span className={`px-2.5 py-1 rounded-lg border ${diffBadgeClass(previewRow.diffState)}`}>
                  {previewRow.diffState}
                </span>
                {previewRow.isSample && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-500/40 text-amber-800 dark:text-amber-200">
                    Concept / Sample Preview
                  </span>
                )}
              </div>
              <p className="text-[#091929] dark:text-[#F4F7FA] leading-relaxed">{previewRow.summary}</p>
              <p className="text-[#475569] dark:text-[#AABBC7] whitespace-pre-line leading-relaxed">{previewRow.description}</p>
              {previewRow.isCyber && (
                <p className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 p-3 text-[11px] text-amber-800 dark:text-amber-200">
                  {CYBER_SERVICES_DISCLAIMER}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Safe Restore Confirmation Modal */}
      {showRestoreModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F2532] border border-amber-500/50 rounded-2xl max-w-xl w-full max-h-[85vh] flex flex-col">
            <div className="p-5 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Confirm Safe Restore</h3>
              <button type="button" onClick={() => setShowRestoreModal(false)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <p className="text-[#475569] dark:text-[#AABBC7]">
                A backup snapshot will be saved automatically before restoring the selected default record(s):
              </p>
              <ul className="space-y-1.5">
                {restoreSelection.map((t) => {
                  const state = getDiffLabelForTarget(t);
                  return (
                    <li
                      key={`${t.category}:${t.id}`}
                      className="rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#091929] dark:text-[#F4F7FA] truncate">
                        <strong className="text-[#475569] dark:text-[#AABBC7] mr-1.5">{t.category}:</strong>
                        {t.title}
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${diffBadgeClass(state)}`}>
                        {state === 'customized' ? 'Customized (will backup)' : state}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <label className="flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveMediaOnRestore}
                  onChange={(e) => setPreserveMediaOnRestore(e.target.checked)}
                  className="accent-[#00F6C5] w-4 h-4"
                />
                Preserve existing uploaded/linked media references
              </label>
            </div>
            <div className="p-4 border-t border-[#DCE5EE] dark:border-[#16404A] flex justify-end gap-2.5">
              <button type="button" onClick={() => setShowRestoreModal(false)} className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmRestore()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-400 text-[#091929] hover:bg-amber-300 cursor-pointer disabled:opacity-50"
              >
                {restoring ? 'Backing up & restoring...' : 'Backup & Restore Selected'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Backup Snapshots Modal */}
      {showBackups && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col">
            <div className="p-5 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Starter Content Backup Snapshots</h3>
                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Stored in this browser per admin UID. Download JSON to archive off-device.</p>
              </div>
              <button type="button" onClick={() => setShowBackups(false)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-2.5 text-xs">
              {backups.length === 0 ? (
                <p className="text-[#475569] dark:text-[#AABBC7] text-center py-8">No backup snapshots yet. Snapshots are created automatically before any restore operation.</p>
              ) : (
                backups.map((snap) => (
                  <div key={snap.id} className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#091929] dark:text-[#F4F7FA]">{snap.label}</p>
                      <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                        {formatDate(snap.createdAt)} · {formatDateTime(snap.createdAt)} · {snap.recordCount} record(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => downloadBackupJson(snap)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        JSON
                      </button>
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => void handleRollbackBackup(snap)}
                        className="px-2.5 py-1.5 rounded bg-[#00F6C5] text-[#091929] font-semibold hover:bg-[#00BFA5] cursor-pointer disabled:opacity-50"
                      >
                        Rollback
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete backup ${snap.id}`}
                        onClick={() => setBackups(deleteStarterBackup(snap.id, adminUid))}
                        className="p-1.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
