import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  Columns2,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
  AlertTriangle,
  Globe,
  FileText,
} from 'lucide-react';
import {
  PRICING_CURRENCIES,
  PRICING_PACKAGE_STATUSES,
  PRICING_PACKAGE_TYPES,
  SERVICE_CATEGORIES,
  type CrossProjectInvoiceItem,
  type MediaAssetRecord,
  type PricingCurrency,
  type PricingFeatureItem,
  type PricingPackageRecord,
  type PricingPackageStatus,
  type PricingPackageType,
  type QuoteRecord,
  type ServiceItem,
  type SiteSettings,
} from '../../types/models';
import { formatDate } from '../../lib/format';
import {
  MAX_FEATURED_PACKAGES,
  MAX_PACKAGE_FEATURES,
  buildDuplicatePackageDraft,
  deletePricingPackageSafely,
  findPackageReferencesInQuotes,
  formatCurrencyAmount,
  formatPackageBillingInterval,
  formatPackagePriceDisplay,
  generatePricingPackageId,
  getEffectiveCurrency,
  getEffectivePricingStatus,
  getEffectivePricingType,
  getPackageFeatureItems,
  groupPackagesForComparison,
  makeUniquePackageSlug,
  sanitizePackageSlug,
  savePricingPackageRecord,
  setPricingPackageStatus,
  togglePricingPackageFeatured,
  togglePricingPackagePopular,
} from '../../lib/pricingRepository';
import { MediaPickerModal } from './AdminCmsPanels';

interface AdminPricingPackagesModuleProps {
  settings: SiteSettings;
  packages: PricingPackageRecord[];
  services: ServiceItem[];
  mediaAssets: MediaAssetRecord[];
  quotes: QuoteRecord[];
  invoices: CrossProjectInvoiceItem[];
  actorEmail?: string;
  onReload: () => Promise<void>;
  onAssetsChanged: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type SortOption =
  | 'order'
  | 'newest'
  | 'oldest'
  | 'name'
  | 'price_asc'
  | 'price_desc';

const STATUS_BADGE_MAP: Record<PricingPackageStatus, { label: string; className: string }> = {
  published: {
    label: 'Published',
    className: 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border-[#008975]/40 dark:border-[#00F6C5]/40',
  },
  draft: {
    label: 'Draft',
    className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
  },
  unpublished: {
    label: 'Unpublished',
    className: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
  },
  archived: {
    label: 'Archived',
    className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40',
  },
};

function createEmptyPackageDraft(existingCount: number): PricingPackageRecord {
  return {
    id: generatePricingPackageId('package'),
    name: '',
    slug: '',
    category: SERVICE_CATEGORIES[0],
    serviceId: '',
    serviceTitle: '',
    shortDescription: '',
    description: '',
    imageUrl: '',
    mediaId: '',
    pricingType: 'Custom Quote',
    currency: 'KES',
    priceKes: 0,
    originalPrice: undefined,
    billingInterval: '',
    pricingNotes: '',
    taxNote: '',
    quoteOnly: true,
    billingLabel: 'Custom quote',
    features: [],
    featureItems: [],
    featured: false,
    popular: false,
    customLabel: '',
    publicationStatus: 'draft',
    active: false,
    sortOrder: existingCount + 1,
  };
}

export function AdminPricingPackagesModule({
  settings,
  packages,
  services,
  mediaAssets,
  quotes,
  invoices,
  actorEmail,
  onReload,
  onAssetsChanged,
  onNotify,
}: AdminPricingPackagesModuleProps) {
  const [subView, setSubView] = useState<'list' | 'comparison'>('list');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [featuredFilter, setFeaturedFilter] = useState<'all' | 'featured' | 'popular'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('order');
  const [pageSize, setPageSize] = useState(12);
  const [page, setPage] = useState(1);

  const [editing, setEditing] = useState<{ pkg: PricingPackageRecord; isNew: boolean } | null>(null);
  const [previewPkg, setPreviewPkg] = useState<PricingPackageRecord | null>(null);
  const [confirmDeletePkg, setConfirmDeletePkg] = useState<PricingPackageRecord | null>(null);
  const [confirmArchivePkg, setConfirmArchivePkg] = useState<PricingPackageRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState('');

  // --- Live KPIs from actual Firestore records ---
  const stats = useMemo(() => {
    let published = 0;
    let draft = 0;
    let unpublished = 0;
    let archived = 0;
    let featured = 0;
    for (const p of packages) {
      const st = getEffectivePricingStatus(p);
      if (st === 'published') published += 1;
      else if (st === 'draft') draft += 1;
      else if (st === 'unpublished') unpublished += 1;
      else if (st === 'archived') archived += 1;
      if (p.featured && st !== 'archived') featured += 1;
    }
    return { total: packages.length, published, draft, unpublished, archived, featured };
  }, [packages]);

  // --- Filter options ---
  const categoryAndServiceOptions = useMemo(() => {
    const categories = new Set<string>();
    const svcOptions = new Map<string, string>();
    for (const p of packages) {
      if (p.category) categories.add(p.category);
      if (p.serviceId) svcOptions.set(p.serviceId, p.serviceTitle || p.serviceId);
    }
    for (const s of services) {
      if (!s.archived) {
        categories.add(s.category);
        svcOptions.set(s.id, s.title);
      }
    }
    return {
      categories: Array.from(categories).sort(),
      services: Array.from(svcOptions.entries()).map(([id, title]) => ({ id, title })),
    };
  }, [packages, services]);

  const filteredPackages = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = packages.filter((p) => {
      const status = getEffectivePricingStatus(p);
      const type = getEffectivePricingType(p);
      if (statusFilter !== 'All' && status !== statusFilter) return false;
      if (typeFilter !== 'All' && type !== typeFilter) return false;
      if (featuredFilter === 'featured' && !p.featured) return false;
      if (featuredFilter === 'popular' && !p.popular) return false;
      if (serviceFilter !== 'All') {
        if (serviceFilter.startsWith('svc:')) {
          const targetId = serviceFilter.slice(4);
          if (p.serviceId !== targetId) return false;
        } else if (serviceFilter.startsWith('cat:')) {
          const targetCat = serviceFilter.slice(4);
          if (p.category !== targetCat) return false;
        }
      }
      if (!q) return true;
      return `${p.name} ${p.slug || ''} ${p.category} ${p.serviceTitle || ''} ${p.shortDescription || ''} ${p.description} ${p.customLabel || ''}`
        .toLowerCase()
        .includes(q);
    });

    return list.sort((a, b) => {
      switch (sortBy) {
        case 'newest':
          return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
        case 'oldest':
          return (a.createdAt || a.updatedAt || '').localeCompare(b.createdAt || b.updatedAt || '');
        case 'name':
          return a.name.localeCompare(b.name);
        case 'price_asc':
          return (a.priceKes || 0) - (b.priceKes || 0);
        case 'price_desc':
          return (b.priceKes || 0) - (a.priceKes || 0);
        case 'order':
        default:
          return (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name);
      }
    });
  }, [packages, search, statusFilter, typeFilter, featuredFilter, serviceFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredPackages.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedPackages = filteredPackages.slice((safePage - 1) * pageSize, safePage * pageSize);

  const comparisonGroups = useMemo(
    () => groupPackagesForComparison(packages.filter((p) => getEffectivePricingStatus(p) !== 'archived')),
    [packages],
  );

  const deleteRefCheck = useMemo(
    () => (confirmDeletePkg ? findPackageReferencesInQuotes(confirmDeletePkg, quotes, invoices) : null),
    [confirmDeletePkg, quotes, invoices],
  );

  // --- Actions ---
  const handleDuplicate = async (pkg: PricingPackageRecord) => {
    setErrorBanner('');
    setBusyId(pkg.id);
    try {
      const draft = buildDuplicatePackageDraft(pkg, packages);
      await savePricingPackageRecord(draft, {
        isNew: true,
        existingPackages: packages,
        actorEmail,
      });
      await onReload();
      onNotify(`Duplicated "${pkg.name}" as draft "${draft.name}".`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not duplicate package.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (pkg: PricingPackageRecord, nextStatus: PricingPackageStatus) => {
    setErrorBanner('');
    setBusyId(pkg.id);
    try {
      await setPricingPackageStatus(pkg, nextStatus);
      await onReload();
      onNotify(`Updated "${pkg.name}" to ${STATUS_BADGE_MAP[nextStatus].label}.`);
      setConfirmArchivePkg(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not change package status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFeatured = async (pkg: PricingPackageRecord) => {
    setErrorBanner('');
    setBusyId(pkg.id);
    try {
      await togglePricingPackageFeatured(pkg, !pkg.featured, packages);
      await onReload();
      onNotify(!pkg.featured ? `Featured "${pkg.name}".` : `Unfeatured "${pkg.name}".`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not update featured status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePopular = async (pkg: PricingPackageRecord) => {
    setErrorBanner('');
    setBusyId(pkg.id);
    try {
      await togglePricingPackagePopular(pkg, !pkg.popular);
      await onReload();
      onNotify(!pkg.popular ? `Marked "${pkg.name}" as popular.` : `Removed popular label from "${pkg.name}".`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not update popular label.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeletePkg) return;
    setErrorBanner('');
    setBusyId(confirmDeletePkg.id);
    try {
      await deletePricingPackageSafely(confirmDeletePkg, quotes, invoices);
      await onReload();
      onNotify(`Deleted unused package "${confirmDeletePkg.name}".`);
      setConfirmDeletePkg(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not delete package.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
            Module 07 — Pricing Packages
          </p>
          <h2 className="text-2xl font-bold text-[#091929] dark:text-[#F4F7FA] mt-1">Pricing Packages</h2>
          <p className="text-sm text-[#475569] dark:text-[#AABBC7] mt-1 max-w-2xl">
            Manage structured packages, multi-currency pricing, included and excluded deliverables, service comparisons, and safe quotation snapshots.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-1">
            <button
              type="button"
              onClick={() => setSubView('list')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                subView === 'list' ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              Packages ({packages.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('comparison')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                subView === 'comparison' ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Comparisons ({comparisonGroups.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() =>
              setEditing({
                pkg: createEmptyPackageDraft(packages.length),
                isNew: true,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Package
          </button>
        </div>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
        >
          <span className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{errorBanner}</span>
          </span>
          <button type="button" onClick={() => setErrorBanner('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiCard label="Total Packages" value={stats.total} accent="text-[#091929] dark:text-[#F4F7FA]" />
        <KpiCard label="Published" value={stats.published} accent="text-[#008975] dark:text-[#00F6C5]" />
        <KpiCard label="Drafts" value={stats.draft} accent="text-amber-700 dark:text-amber-300" />
        <KpiCard
          label="Featured"
          value={stats.featured}
          hint={`of ${MAX_FEATURED_PACKAGES} max`}
          accent="text-[#008975] dark:text-[#00BFA5]"
        />
        <KpiCard label="Archived" value={stats.archived} accent="text-rose-700 dark:text-rose-300" />
      </div>

      {subView === 'comparison' ? (
        <ComparisonPreviewSection groups={comparisonGroups} showPrices={settings.showPricingPublic !== false} />
      ) : (
        <>
          {/* Filter & Toolbar */}
          <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search packages by name, slug, service, or label..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg focus:border-[#00F6C5] focus:outline-none"
                />
              </div>

              <select
                value={serviceFilter}
                onChange={(e) => {
                  setServiceFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by service or category"
                className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="All">All Services &amp; Categories</option>
                <optgroup label="Categories">
                  {categoryAndServiceOptions.categories.map((cat) => (
                    <option key={`cat:${cat}`} value={`cat:${cat}`}>
                      Category: {cat}
                    </option>
                  ))}
                </optgroup>
                {categoryAndServiceOptions.services.length > 0 && (
                  <optgroup label="Linked Services">
                    {categoryAndServiceOptions.services.map((svc) => (
                      <option key={`svc:${svc.id}`} value={`svc:${svc.id}`}>
                        Service: {svc.title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by pricing type"
                className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="All">All Pricing Types</option>
                {PRICING_PACKAGE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by publication status"
                className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="All">All Statuses</option>
                {PRICING_PACKAGE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_BADGE_MAP[st].label}
                  </option>
                ))}
              </select>

              <select
                value={featuredFilter}
                onChange={(e) => {
                  setFeaturedFilter(e.target.value as 'all' | 'featured' | 'popular');
                  setPage(1);
                }}
                aria-label="Filter by featured or popular"
                className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="all">All Highlights</option>
                <option value="featured">Featured Only</option>
                <option value="popular">Popular Only</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort packages"
                className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="order">Sort: Display Order</option>
                <option value="newest">Sort: Recently Updated</option>
                <option value="oldest">Sort: Oldest First</option>
                <option value="name">Sort: Name (A–Z)</option>
                <option value="price_asc">Sort: Price Low → High</option>
                <option value="price_desc">Sort: Price High → Low</option>
              </select>

              <div className="inline-flex rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-0.5 ml-auto">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="Table view"
                  className={`p-1.5 rounded cursor-pointer ${
                    viewMode === 'table' ? 'bg-[#E2EDF2] dark:bg-[#16404A] text-[#008975] dark:text-[#00F6C5]' : 'text-[#475569] dark:text-[#AABBC7]'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  title="Card view"
                  className={`p-1.5 rounded cursor-pointer ${
                    viewMode === 'cards' ? 'bg-[#E2EDF2] dark:bg-[#16404A] text-[#008975] dark:text-[#00F6C5]' : 'text-[#475569] dark:text-[#AABBC7]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!settings.showPricingPublic && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                Note: Public pricing display is currently set to Quote-Only in Site Settings. Visitors will see &ldquo;Request Quote&rdquo; until enabled.
              </div>
            )}
          </div>

          {/* Empty State */}
          {filteredPackages.length === 0 ? (
            <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-12 text-center space-y-3">
              <FileText className="w-8 h-8 text-[#475569] dark:text-[#AABBC7] mx-auto opacity-70" />
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                {packages.length === 0 ? 'No pricing packages created yet' : 'No packages match your filters'}
              </p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] max-w-md mx-auto">
                {packages.length === 0
                  ? 'Create a draft package or load configurable templates from Module 02 — Starter Content.'
                  : 'Try clearing your search or status filter.'}
              </p>
              {packages.length === 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setEditing({ pkg: createEmptyPackageDraft(0), isNew: true })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#00F6C5] text-[#091929] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Create First Package
                </button>
              )}
            </div>
          ) : viewMode === 'table' ? (
            <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F4F7FA]/80 dark:bg-[#091929]/80 border-b border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5] font-semibold">
                      <th className="py-3.5 px-4">Package</th>
                      <th className="py-3.5 px-4">Service / Category</th>
                      <th className="py-3.5 px-4">Price</th>
                      <th className="py-3.5 px-4">Billing Type</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-center">Featured</th>
                      <th className="py-3.5 px-4">Updated</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                    {paginatedPackages.map((pkg) => {
                      const status = getEffectivePricingStatus(pkg);
                      const type = getEffectivePricingType(pkg);
                      const badge = STATUS_BADGE_MAP[status];
                      const busy = busyId === pkg.id;
                      const refCount = findPackageReferencesInQuotes(pkg, quotes, invoices).totalCount;
                      return (
                        <tr key={pkg.id} className="hover:bg-[#E7F1F3]/40 dark:hover:bg-[#16404A]/40 transition-colors">
                          <td className="py-3.5 px-4 align-top">
                            <div className="flex items-start gap-3">
                              {pkg.imageUrl ? (
                                <img
                                  src={pkg.imageUrl}
                                  alt={pkg.name}
                                  className="w-10 h-10 rounded-lg object-cover border border-[#DCE5EE] dark:border-[#16404A] shrink-0 bg-[#F4F7FA] dark:bg-[#091929]"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-4 h-4 text-[#475569] dark:text-[#AABBC7]/50" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] truncate max-w-[220px]">{pkg.name}</p>
                                <p className="text-[11px] font-mono text-[#475569] dark:text-[#AABBC7]/75 truncate max-w-[220px]">
                                  /{pkg.slug || sanitizePackageSlug(pkg.name)}
                                </p>
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {pkg.popular && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border border-[#008975]/30 dark:border-[#00F6C5]/30">
                                      <Sparkles className="w-2.5 h-2.5" />
                                      Popular
                                    </span>
                                  )}
                                  {pkg.customLabel && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#E2EDF2] dark:bg-[#16404A] text-[#091929] dark:text-[#F4F7FA]">
                                      {pkg.customLabel}
                                    </span>
                                  )}
                                  {refCount > 0 && (
                                    <span
                                      title={`Referenced in ${refCount} historical quote/invoice record(s)`}
                                      className="px-1.5 py-0.5 rounded text-[10px] bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30"
                                    >
                                      {refCount} quote ref
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <p className="text-[#091929] dark:text-[#F4F7FA] font-medium">{pkg.serviceTitle || '—'}</p>
                            <p className="text-[11px] text-[#008975] dark:text-[#00BFA5]">{pkg.category}</p>
                          </td>
                          <td className="py-3.5 px-4 align-top whitespace-nowrap">
                            <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                              {formatPackagePriceDisplay(pkg, true)}
                            </p>
                            {pkg.originalPrice && pkg.originalPrice > 0 && type !== 'Custom Quote' && type !== 'Free' && (
                              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] line-through tabular-nums">
                                {formatCurrencyAmount(pkg.originalPrice, getEffectiveCurrency(pkg))}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <p className="text-[#091929] dark:text-[#F4F7FA]">{type}</p>
                            <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{formatPackageBillingInterval(pkg)}</p>
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badge.className}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 align-top text-center">
                            <button
                              type="button"
                              disabled={busy || status === 'archived'}
                              onClick={() => void handleToggleFeatured(pkg)}
                              title={pkg.featured ? 'Remove from featured' : 'Mark as featured'}
                              className="p-1.5 rounded-lg hover:bg-[#E7F1F3] dark:hover:bg-[#16404A] disabled:opacity-35 cursor-pointer"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  pkg.featured ? 'text-[#008975] dark:text-[#00F6C5] fill-[#00F6C5]' : 'text-[#475569] dark:text-[#AABBC7]/60'
                                }`}
                              />
                            </button>
                          </td>
                          <td className="py-3.5 px-4 align-top text-[#475569] dark:text-[#AABBC7] whitespace-nowrap">
                            {formatDate(pkg.updatedAt || pkg.createdAt)}
                          </td>
                          <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <IconBtn title="Preview package" onClick={() => setPreviewPkg(pkg)}>
                                <Eye className="w-3.5 h-3.5" />
                              </IconBtn>
                              <IconBtn
                                title="Edit package"
                                onClick={() => setEditing({ pkg: { ...pkg }, isNew: false })}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </IconBtn>
                              <IconBtn
                                title="Duplicate as draft"
                                disabled={busy}
                                onClick={() => void handleDuplicate(pkg)}
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </IconBtn>
                              {status === 'published' ? (
                                <IconBtn
                                  title="Unpublish"
                                  disabled={busy}
                                  onClick={() => void handleStatusChange(pkg, 'unpublished')}
                                >
                                  <EyeOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                                </IconBtn>
                              ) : status === 'archived' ? (
                                <IconBtn
                                  title="Restore to Draft"
                                  disabled={busy}
                                  onClick={() => void handleStatusChange(pkg, 'draft')}
                                >
                                  <RotateCcw className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
                                </IconBtn>
                              ) : (
                                <IconBtn
                                  title="Publish live"
                                  disabled={busy}
                                  onClick={() => void handleStatusChange(pkg, 'published')}
                                >
                                  <Globe className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
                                </IconBtn>
                              )}
                              {status !== 'archived' && (
                                <IconBtn
                                  title="Archive"
                                  disabled={busy}
                                  onClick={() => setConfirmArchivePkg(pkg)}
                                >
                                  <Archive className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                                </IconBtn>
                              )}
                              <IconBtn
                                title="Delete package"
                                disabled={busy}
                                onClick={() => setConfirmDeletePkg(pkg)}
                              >
                                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                              </IconBtn>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {paginatedPackages.map((pkg) => {
                const status = getEffectivePricingStatus(pkg);
                const badge = STATUS_BADGE_MAP[status];
                const items = getPackageFeatureItems(pkg);
                const busy = busyId === pkg.id;
                return (
                  <div
                    key={pkg.id}
                    className={`rounded-2xl border bg-white dark:bg-[#0F2532] p-5 flex flex-col justify-between gap-4 ${
                      pkg.featured ? 'border-[#008975]/70 dark:border-[#00F6C5]/70' : 'border-[#DCE5EE] dark:border-[#16404A]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badge.className}`}>
                          {badge.label}
                        </span>
                        <div className="flex items-center gap-1">
                          {pkg.popular && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5]">
                              Popular
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={busy || status === 'archived'}
                            onClick={() => void handleToggleFeatured(pkg)}
                            className="p-1 cursor-pointer"
                            title="Toggle featured"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                pkg.featured ? 'text-[#008975] dark:text-[#00F6C5] fill-[#00F6C5]' : 'text-[#475569] dark:text-[#AABBC7]/60'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                      {pkg.imageUrl && (
                        <img
                          src={pkg.imageUrl}
                          alt={pkg.name}
                          className="w-full h-32 rounded-xl object-cover border border-[#DCE5EE] dark:border-[#16404A]"
                        />
                      )}
                      <div>
                        <p className="text-[11px] text-[#008975] dark:text-[#00BFA5] font-medium">
                          {pkg.serviceTitle ? `${pkg.serviceTitle} · ` : ''}
                          {pkg.category}
                        </p>
                        <h3 className="text-lg font-bold text-[#091929] dark:text-[#F4F7FA] mt-0.5">{pkg.name}</h3>
                      </div>
                      <div>
                        <p className="text-2xl font-extrabold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                          {formatPackagePriceDisplay(pkg, true)}
                        </p>
                        <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                          {getEffectivePricingType(pkg)} · {formatPackageBillingInterval(pkg)}
                        </p>
                      </div>
                      <p className="text-xs text-[#475569] dark:text-[#AABBC7] line-clamp-2">
                        {pkg.shortDescription || pkg.description}
                      </p>
                      {items.length > 0 && (
                        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                          {items.filter((i) => i.included).length} included ·{' '}
                          {items.filter((i) => !i.included).length} excluded
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
                      <button
                        type="button"
                        onClick={() => setPreviewPkg(pkg)}
                        className="px-2.5 py-1.5 text-[11px] rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing({ pkg: { ...pkg }, isNew: false })}
                        className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/25 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDuplicate(pkg)}
                        className="px-2.5 py-1.5 text-[11px] rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleTogglePopular(pkg)}
                        className="px-2.5 py-1.5 text-[11px] rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer ml-auto"
                      >
                        {pkg.popular ? 'Unmark Popular' : 'Mark Popular'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {filteredPackages.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#475569] dark:text-[#AABBC7]">
              <p>
                Showing {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredPackages.length)} of {filteredPackages.length}
              </p>
              <div className="flex items-center gap-2">
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  aria-label="Items per page"
                  className="px-2 py-1 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded"
                >
                  {[12, 24, 48].map((n) => (
                    <option key={n} value={n}>
                      {n} / page
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <span className="tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Package Editor Modal */}
      {editing && (
        <PricingPackageEditorModal
          initialPkg={editing.pkg}
          isNew={editing.isNew}
          settings={settings}
          existingPackages={packages}
          services={services}
          mediaAssets={mediaAssets}
          actorEmail={actorEmail}
          onAssetsChanged={onAssetsChanged}
          onClose={() => setEditing(null)}
          onSaved={async (savedName) => {
            setEditing(null);
            await onReload();
            onNotify(`${editing.isNew ? 'Created' : 'Saved'} pricing package "${savedName}".`);
          }}
        />
      )}

      {/* Preview Modal */}
      {previewPkg && (
        <PricingPreviewModal
          pkg={previewPkg}
          showPrices={settings.showPricingPublic !== false}
          onClose={() => setPreviewPkg(null)}
        />
      )}

      {/* Archive Confirmation Modal */}
      {confirmArchivePkg && (
        <ConfirmModal
          title="Archive Pricing Package?"
          description={`Archiving "${confirmArchivePkg.name}" will immediately hide it from the public Pricing page and clear featured/popular highlights while preserving all historical quotations. You can restore it to Draft at any time.`}
          confirmLabel="Archive Package"
          busy={busyId === confirmArchivePkg.id}
          onCancel={() => setConfirmArchivePkg(null)}
          onConfirm={() => void handleStatusChange(confirmArchivePkg, 'archived')}
        />
      )}

      {/* Safe Delete Modal */}
      {confirmDeletePkg && deleteRefCheck && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  deleteRefCheck.totalCount > 0 ? 'text-amber-400' : 'text-rose-400'
                }`}
              />
              <div className="space-y-2">
                <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
                  {deleteRefCheck.totalCount > 0
                    ? 'Cannot Delete — Referenced in Financial Records'
                    : 'Permanently Delete Package?'}
                </h3>
                {deleteRefCheck.totalCount > 0 ? (
                  <div className="text-xs text-[#475569] dark:text-[#AABBC7] space-y-2 leading-relaxed">
                    <p>
                      <strong className="text-[#091929] dark:text-[#F4F7FA]">&ldquo;{confirmDeletePkg.name}&rdquo;</strong> is referenced by{' '}
                      <strong className="text-amber-700 dark:text-amber-300">{deleteRefCheck.totalCount}</strong> historical record(s):
                    </p>
                    {deleteRefCheck.quoteRefs.length > 0 && (
                      <p>
                        Quotations: <span className="font-mono text-[#091929] dark:text-[#F4F7FA]">{deleteRefCheck.quoteRefs.slice(0, 5).join(', ')}</span>
                      </p>
                    )}
                    {deleteRefCheck.invoiceRefs.length > 0 && (
                      <p>
                        Invoices: <span className="font-mono text-[#091929] dark:text-[#F4F7FA]">{deleteRefCheck.invoiceRefs.slice(0, 5).join(', ')}</span>
                      </p>
                    )}
                    <p>Archive this package instead to remove it from the public website safely.</p>
                  </div>
                ) : (
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">
                    No quotations or invoices reference <strong className="text-[#091929] dark:text-[#F4F7FA]">&ldquo;{confirmDeletePkg.name}&rdquo;</strong>. Deleting it removes the record permanently.
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePkg(null)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                Cancel
              </button>
              {deleteRefCheck.totalCount > 0 ? (
                <button
                  type="button"
                  disabled={busyId === confirmDeletePkg.id}
                  onClick={() => {
                    const target = confirmDeletePkg;
                    setConfirmDeletePkg(null);
                    void handleStatusChange(target, 'archived');
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-400 text-[#091929] hover:bg-amber-300 cursor-pointer"
                >
                  Archive Instead
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyId === confirmDeletePkg.id}
                  onClick={() => void handleConfirmDelete()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-400 cursor-pointer disabled:opacity-50"
                >
                  {busyId === confirmDeletePkg.id ? 'Deleting...' : 'Delete Permanently'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Subcomponents ---

function KpiCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: number;
  hint?: string;
  accent: string;
}) {
  return (
    <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-4">
      <p className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">{label}</p>
      <div className="flex items-baseline gap-2 mt-1">
        <span className={`text-2xl font-bold tabular-nums ${accent}`}>{value}</span>
        {hint && <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{hint}</span>}
      </div>
    </div>
  );
}

function IconBtn({
  title,
  disabled,
  onClick,
  children,
}: {
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className="p-1.5 rounded-lg border border-transparent hover:border-[#16404A] hover:bg-[#EEF3F7] dark:hover:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] disabled:opacity-35 cursor-pointer"
    >
      {children}
    </button>
  );
}

function ConfirmModal({
  title,
  description,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4 shadow-2xl">
        <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">{title}</h3>
        <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">{description}</p>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function ComparisonPreviewSection({
  groups,
  showPrices,
}: {
  groups: ReturnType<typeof groupPackagesForComparison>;
  showPrices: boolean;
}) {
  if (groups.length === 0) {
    return (
      <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-10 text-center space-y-2">
        <Columns2 className="w-8 h-8 text-[#475569] dark:text-[#AABBC7] mx-auto opacity-70" />
        <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">No comparison groups ready yet</p>
        <p className="text-xs text-[#475569] dark:text-[#AABBC7] max-w-md mx-auto">
          Comparison tables automatically appear only when 2 or more non-archived packages belong to the same service or category. Unrelated services are never compared together.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <div key={group.key} className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
              {group.groupType === 'service' ? 'Service Comparison' : 'Category Comparison'}
            </p>
            <h3 className="text-lg font-bold text-[#091929] dark:text-[#F4F7FA] mt-0.5">{group.title}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/40 dark:bg-[#091929]/40">
                  <th className="py-3 px-4 text-[#475569] dark:text-[#AABBC7] min-w-[200px]">Feature / Deliverable</th>
                  {group.packages.map((pkg) => (
                    <th key={pkg.id} className="py-3 px-4 min-w-[170px] align-top">
                      <p className="text-sm font-bold text-[#091929] dark:text-[#F4F7FA]">{pkg.name}</p>
                      <p className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums mt-0.5">
                        {formatPackagePriceDisplay(pkg, showPrices)}
                      </p>
                      <p className="text-[11px] font-normal text-[#475569] dark:text-[#AABBC7]">
                        {STATUS_BADGE_MAP[getEffectivePricingStatus(pkg)].label}
                      </p>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                {group.featureLabels.map((label) => (
                  <tr key={label}>
                    <td className="py-2.5 px-4 text-[#091929] dark:text-[#F4F7FA]">{label}</td>
                    {group.packages.map((pkg) => {
                      const match = getPackageFeatureItems(pkg).find(
                        (f) => f.text.trim().toLowerCase() === label.toLowerCase(),
                      );
                      return (
                        <td key={`${pkg.id}-${label}`} className="py-2.5 px-4">
                          {match ? (
                            match.included ? (
                              <div className="flex items-start gap-1.5 text-[#008975] dark:text-[#00F6C5]">
                                <Check className="w-4 h-4 shrink-0 mt-0.5" />
                                <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{match.note || 'Included'}</span>
                              </div>
                            ) : (
                              <div className="flex items-start gap-1.5 text-[#475569] dark:text-[#AABBC7]/60">
                                <Minus className="w-4 h-4 shrink-0 mt-0.5" />
                                <span className="text-[11px]">{match.note || 'Not included'}</span>
                              </div>
                            )
                          ) : (
                            <span className="text-[#475569] dark:text-[#AABBC7]/40">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function PricingPreviewModal({
  pkg,
  showPrices,
  onClose,
}: {
  pkg: PricingPackageRecord;
  showPrices: boolean;
  onClose: () => void;
}) {
  const status = getEffectivePricingStatus(pkg);
  const type = getEffectivePricingType(pkg);
  const items = getPackageFeatureItems(pkg);
  const currency = getEffectiveCurrency(pkg);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#008975]/50 dark:border-[#00F6C5]/50 bg-white dark:bg-[#0F2532] p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#DCE5EE] dark:border-[#16404A] pb-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">Live Card Preview</span>
            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${STATUS_BADGE_MAP[status].className}`}>
              {STATUS_BADGE_MAP[status].label}
            </span>
          </div>
          <button type="button" onClick={onClose} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {pkg.imageUrl && (
          <img
            src={pkg.imageUrl}
            alt={pkg.name}
            className="w-full h-44 object-cover rounded-xl border border-[#DCE5EE] dark:border-[#16404A]"
          />
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#008975] dark:text-[#00BFA5]">
              {pkg.serviceTitle || pkg.category}
            </span>
            {pkg.popular && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#00F6C5] text-[#091929]">
                Popular
              </span>
            )}
            {pkg.customLabel && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[#008975]/50 dark:border-[#00F6C5]/50 text-[#008975] dark:text-[#00F6C5]">
                {pkg.customLabel}
              </span>
            )}
          </div>
          <h3 className="text-2xl font-bold text-[#091929] dark:text-[#F4F7FA]">{pkg.name}</h3>
          <div className="pt-1">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <p className="text-3xl font-extrabold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                {formatPackagePriceDisplay(pkg, showPrices)}
              </p>
              {showPrices && pkg.originalPrice && pkg.originalPrice > 0 && type !== 'Custom Quote' && type !== 'Free' && (
                <span className="text-sm text-[#475569] dark:text-[#AABBC7] line-through tabular-nums">
                  {formatCurrencyAmount(pkg.originalPrice, currency)}
                </span>
              )}
            </div>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">{formatPackageBillingInterval(pkg)}</p>
            {pkg.pricingNotes && <p className="text-xs text-[#475569] dark:text-[#AABBC7]/85 mt-1">{pkg.pricingNotes}</p>}
            {pkg.taxNote && <p className="text-[11px] text-[#008975] dark:text-[#00BFA5] mt-1">{pkg.taxNote}</p>}
          </div>
        </div>

        {(pkg.shortDescription || pkg.description) && (
          <div className="space-y-2 text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">
            {pkg.shortDescription && <p className="font-medium text-[#091929] dark:text-[#F4F7FA]/90">{pkg.shortDescription}</p>}
            {pkg.description && <p className="whitespace-pre-line">{pkg.description}</p>}
          </div>
        )}

        {items.length > 0 && (
          <ul className="space-y-2 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A] text-sm">
            {items.map((item, idx) => (
              <li
                key={`${item.text}-${idx}`}
                className={`flex items-start gap-2 ${item.included ? 'text-[#091929] dark:text-[#F4F7FA]' : 'text-[#475569] dark:text-[#AABBC7]/60'}`}
              >
                {item.included ? (
                  <Check className="w-4 h-4 text-[#008975] dark:text-[#00F6C5] shrink-0 mt-0.5" />
                ) : (
                  <Minus className="w-4 h-4 text-[#475569] dark:text-[#AABBC7]/50 shrink-0 mt-0.5" />
                )}
                <span>
                  <span className={item.included ? '' : 'line-through'}>{item.text}</span>
                  {item.note && (
                    <span className="block text-[11px] text-[#475569] dark:text-[#AABBC7] no-underline mt-0.5">{item.note}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 text-sm font-semibold rounded-xl bg-[#00F6C5] text-[#091929] cursor-pointer"
        >
          {type === 'Custom Quote' || pkg.quoteOnly ? 'Request a Quote (Preview CTA)' : 'Request This Package (Preview CTA)'}
        </button>
      </div>
    </div>
  );
}

function PricingPackageEditorModal({
  initialPkg,
  isNew,
  settings,
  existingPackages,
  services,
  mediaAssets,
  actorEmail,
  onAssetsChanged,
  onClose,
  onSaved,
}: {
  initialPkg: PricingPackageRecord;
  isNew: boolean;
  settings: SiteSettings;
  existingPackages: PricingPackageRecord[];
  services: ServiceItem[];
  mediaAssets: MediaAssetRecord[];
  actorEmail?: string;
  onAssetsChanged: () => Promise<void>;
  onClose: () => void;
  onSaved: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialPkg.name);
  const [slug, setSlug] = useState(initialPkg.slug || '');
  const [slugTouched, setSlugTouched] = useState(!isNew && Boolean(initialPkg.slug));
  const [serviceId, setServiceId] = useState(initialPkg.serviceId || '');
  const [category, setCategory] = useState(initialPkg.category || SERVICE_CATEGORIES[0]);
  const [shortDescription, setShortDescription] = useState(initialPkg.shortDescription || '');
  const [description, setDescription] = useState(initialPkg.description || '');
  const [imageUrl, setImageUrl] = useState(initialPkg.imageUrl || '');
  const [mediaId, setMediaId] = useState(initialPkg.mediaId || '');
  const [sortOrder, setSortOrder] = useState(initialPkg.sortOrder || 1);

  const [pricingType, setPricingType] = useState<PricingPackageType>(getEffectivePricingType(initialPkg));
  const [currency, setCurrency] = useState<PricingCurrency>(getEffectiveCurrency(initialPkg));
  const [priceKes, setPriceKes] = useState<string>(
    initialPkg.priceKes > 0 ? String(initialPkg.priceKes) : '0',
  );
  const [originalPrice, setOriginalPrice] = useState<string>(
    initialPkg.originalPrice && initialPkg.originalPrice > 0 ? String(initialPkg.originalPrice) : '',
  );
  const [billingInterval, setBillingInterval] = useState(initialPkg.billingInterval || '');
  const [billingLabel, setBillingLabel] = useState(initialPkg.billingLabel || '');
  const [pricingNotes, setPricingNotes] = useState(initialPkg.pricingNotes || '');
  const [taxNote, setTaxNote] = useState(initialPkg.taxNote || '');

  const [featureItems, setFeatureItems] = useState<PricingFeatureItem[]>(() =>
    getPackageFeatureItems(initialPkg),
  );
  const [newFeatureText, setNewFeatureText] = useState('');
  const [newFeatureIncluded, setNewFeatureIncluded] = useState(true);
  const [newFeatureNote, setNewFeatureNote] = useState('');

  const [featured, setFeatured] = useState(Boolean(initialPkg.featured));
  const [popular, setPopular] = useState(Boolean(initialPkg.popular));
  const [customLabel, setCustomLabel] = useState(initialPkg.customLabel || '');
  const [publicationStatus, setPublicationStatus] = useState<PricingPackageStatus>(
    getEffectivePricingStatus(initialPkg),
  );

  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isPriceDisabled = pricingType === 'Custom Quote' || pricingType === 'Free';
  const featuredElsewhere = existingPackages.filter(
    (p) => p.id !== initialPkg.id && p.featured && getEffectivePricingStatus(p) !== 'archived',
  ).length;

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugTouched) {
      setSlug(sanitizePackageSlug(val));
    }
  };

  const handleServiceSelect = (nextSvcId: string) => {
    setServiceId(nextSvcId);
    const svc = services.find((s) => s.id === nextSvcId);
    if (svc && !category.trim()) {
      setCategory(svc.category);
    } else if (svc) {
      setCategory(svc.category);
    }
  };

  const addFeatureItem = () => {
    const clean = newFeatureText.trim();
    if (!clean || featureItems.length >= MAX_PACKAGE_FEATURES) return;
    setFeatureItems((prev) => [
      ...prev,
      {
        text: clean.slice(0, 160),
        included: newFeatureIncluded,
        ...(newFeatureNote.trim() ? { note: newFeatureNote.trim().slice(0, 160) } : {}),
      },
    ]);
    setNewFeatureText('');
    setNewFeatureNote('');
    setNewFeatureIncluded(true);
  };

  const moveFeature = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= featureItems.length) return;
    setFeatureItems((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleSave = async (overrideStatus?: PricingPackageStatus) => {
    setErrorMsg('');
    const finalStatus = overrideStatus || publicationStatus;
    const numericPrice = isPriceDisabled ? 0 : Number(priceKes);
    const numericOriginal = originalPrice.trim() ? Number(originalPrice) : undefined;

    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      setErrorMsg('Price must be zero or a positive number.');
      return;
    }
    if (numericOriginal !== undefined && (!Number.isFinite(numericOriginal) || numericOriginal < 0)) {
      setErrorMsg('Original/reference price must be zero or positive.');
      return;
    }
    if (featured && !initialPkg.featured && featuredElsewhere >= MAX_FEATURED_PACKAGES) {
      setErrorMsg(`Maximum of ${MAX_FEATURED_PACKAGES} featured packages reached. Unfeature another package first.`);
      return;
    }

    const linkedService = services.find((s) => s.id === serviceId);
    const uniqueSlug = makeUniquePackageSlug(
      slug.trim() || name,
      existingPackages,
      isNew ? undefined : initialPkg.id,
    );

    const record: PricingPackageRecord = {
      ...initialPkg,
      name: name.trim(),
      slug: uniqueSlug,
      serviceId: serviceId || undefined,
      serviceTitle: linkedService?.title || undefined,
      category: category.trim(),
      shortDescription: shortDescription.trim() || undefined,
      description: description.trim(),
      imageUrl: imageUrl.trim() || undefined,
      mediaId: mediaId || undefined,
      pricingType,
      currency,
      priceKes: numericPrice,
      originalPrice: numericOriginal && numericOriginal > 0 ? numericOriginal : undefined,
      billingInterval: billingInterval.trim() || undefined,
      billingLabel: billingLabel.trim() || billingInterval.trim() || pricingType,
      pricingNotes: pricingNotes.trim() || undefined,
      taxNote: taxNote.trim() || undefined,
      quoteOnly: pricingType === 'Custom Quote',
      featureItems,
      features: featureItems.filter((f) => f.included).map((f) => f.text),
      featured: finalStatus === 'archived' ? false : featured,
      popular: finalStatus === 'archived' ? false : popular,
      customLabel: customLabel.trim() || undefined,
      publicationStatus: finalStatus,
      active: finalStatus === 'published',
      sortOrder: Math.max(0, Math.round(Number(sortOrder) || 0)),
    };

    setSaving(true);
    try {
      await savePricingPackageRecord(record, {
        isNew,
        existingPackages,
        actorEmail,
      });
      await onSaved(record.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save pricing package.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#DCE5EE] dark:border-[#16404A] pb-4">
          <div>
            <p className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">
              {isNew ? 'New Pricing Package' : 'Edit Pricing Package'}
            </p>
            <h3 className="text-xl font-bold text-[#091929] dark:text-[#F4F7FA]">
              {name.trim() || 'Untitled Package'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs text-rose-800 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Section 1: Basic Info */}
        <section className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
            1. Basic Information
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Package Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                maxLength={120}
                placeholder="e.g., Business Website Growth Plan"
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Unique URL Slug</label>
              <input
                type="text"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'));
                }}
                maxLength={120}
                placeholder="auto-generated-from-name"
                className="w-full px-3 py-2 text-xs font-mono bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Associated Service (Recommended for Comparisons)</label>
              <select
                value={serviceId}
                onChange={(e) => handleServiceSelect(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="">No specific service (group by category)</option>
                {services
                  .filter((s) => !s.archived)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.category})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Category *</label>
              <input
                type="text"
                list="gd-pricing-categories"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                maxLength={80}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
              <datalist id="gd-pricing-categories">
                {SERVICE_CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Short Description (Cards)</label>
              <input
                type="text"
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                maxLength={300}
                placeholder="One-line summary shown on pricing cards"
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Full Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={2000}
                placeholder="Describe who this package is for and what is covered..."
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Display Order</label>
              <input
                type="number"
                min={0}
                max={1000}
                value={sortOrder}
                onChange={(e) => setSortOrder(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Optional Package Image (Media Library)</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMediaPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  {imageUrl ? 'Replace Image' : 'Select from Media'}
                </button>
                {imageUrl && (
                  <>
                    <img
                      src={imageUrl}
                      alt="Package preview"
                      className="w-9 h-9 rounded object-cover border border-[#DCE5EE] dark:border-[#16404A]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl('');
                        setMediaId('');
                      }}
                      className="text-xs text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Pricing Details */}
        <section className="space-y-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
            2. Pricing &amp; Billing Details
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Pricing Type</label>
              <select
                value={pricingType}
                onChange={(e) => setPricingType(e.target.value as PricingPackageType)}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                {PRICING_PACKAGE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as PricingCurrency)}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                {PRICING_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">
                Amount ({currency}) {isPriceDisabled ? '(Not charged)' : ''}
              </label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={isPriceDisabled}
                value={isPriceDisabled ? '0' : priceKes}
                onChange={(e) => setPriceKes(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Billing Interval</label>
              <input
                type="text"
                value={billingInterval}
                onChange={(e) => setBillingInterval(e.target.value)}
                maxLength={60}
                placeholder="e.g., One-time, Per month, Per project"
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Short Billing Label</label>
              <input
                type="text"
                value={billingLabel}
                onChange={(e) => setBillingLabel(e.target.value)}
                maxLength={60}
                placeholder="e.g., Starting estimate"
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Original / Reference Price (Optional)</label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={isPriceDisabled}
                value={originalPrice}
                onChange={(e) => setOriginalPrice(e.target.value)}
                placeholder="Leave blank if none"
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums disabled:opacity-50"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Pricing Notes (Optional)</label>
              <input
                type="text"
                value={pricingNotes}
                onChange={(e) => setPricingNotes(e.target.value)}
                maxLength={400}
                placeholder="e.g., Final scope confirmed before work begins"
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Tax Note (Optional)</label>
                {settings.taxRatePct > 0 && (
                  <button
                    type="button"
                    onClick={() => setTaxNote(`Exclusive of ${settings.taxRatePct}% applicable tax`)}
                    className="text-[10px] text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
                  >
                    Use {settings.taxRatePct}% setting
                  </button>
                )}
              </div>
              <input
                type="text"
                value={taxNote}
                onChange={(e) => setTaxNote(e.target.value)}
                maxLength={200}
                placeholder="Leave blank unless applicable"
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
          </div>
        </section>

        {/* Section 3: Dynamic Features */}
        <section className="space-y-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
              3. Package Features ({featureItems.length} / {MAX_PACKAGE_FEATURES})
            </h4>
            <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
              Included items sync automatically to comparison and summary lists
            </span>
          </div>

          <div className="space-y-2">
            {featureItems.map((item, idx) => (
              <div
                key={`feat-${idx}`}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-2.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    setFeatureItems((prev) =>
                      prev.map((f, i) => (i === idx ? { ...f, included: !f.included } : f)),
                    )
                  }
                  className={`md:col-span-2 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-semibold cursor-pointer ${
                    item.included
                      ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border border-[#008975]/30 dark:border-[#00F6C5]/30'
                      : 'bg-slate-700/40 text-slate-300 border border-slate-600/40'
                  }`}
                >
                  {item.included ? <Check className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                  {item.included ? 'Included' : 'Excluded'}
                </button>
                <input
                  type="text"
                  value={item.text}
                  maxLength={160}
                  onChange={(e) =>
                    setFeatureItems((prev) =>
                      prev.map((f, i) => (i === idx ? { ...f, text: e.target.value } : f)),
                    )
                  }
                  className="md:col-span-5 px-2.5 py-1.5 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded"
                  placeholder="Feature label"
                />
                <input
                  type="text"
                  value={item.note || ''}
                  maxLength={160}
                  onChange={(e) =>
                    setFeatureItems((prev) =>
                      prev.map((f, i) => (i === idx ? { ...f, note: e.target.value } : f)),
                    )
                  }
                  className="md:col-span-3 px-2.5 py-1.5 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] rounded"
                  placeholder="Optional note / limit"
                />
                <div className="md:col-span-2 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveFeature(idx, -1)}
                    className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] disabled:opacity-30 cursor-pointer"
                    title="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === featureItems.length - 1}
                    onClick={() => moveFeature(idx, 1)}
                    className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] disabled:opacity-30 cursor-pointer"
                    title="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeatureItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                    title="Remove feature"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {featureItems.length < MAX_PACKAGE_FEATURES && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-lg border border-dashed border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 p-2.5">
              <button
                type="button"
                onClick={() => setNewFeatureIncluded((v) => !v)}
                className={`md:col-span-2 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-semibold cursor-pointer ${
                  newFeatureIncluded
                    ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border border-[#008975]/30 dark:border-[#00F6C5]/30'
                    : 'bg-slate-700/40 text-slate-300 border border-slate-600/40'
                }`}
              >
                {newFeatureIncluded ? 'Included' : 'Excluded'}
              </button>
              <input
                type="text"
                value={newFeatureText}
                maxLength={160}
                onChange={(e) => setNewFeatureText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addFeatureItem();
                  }
                }}
                placeholder="Add deliverable or feature..."
                className="md:col-span-5 px-2.5 py-1.5 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded"
              />
              <input
                type="text"
                value={newFeatureNote}
                maxLength={160}
                onChange={(e) => setNewFeatureNote(e.target.value)}
                placeholder="Optional note (e.g., Up to 5 pages)"
                className="md:col-span-3 px-2.5 py-1.5 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] rounded"
              />
              <button
                type="button"
                onClick={addFeatureItem}
                disabled={!newFeatureText.trim()}
                className="md:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-[#00F6C5] text-[#091929] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          )}
        </section>

        {/* Section 4: Highlights & Publishing */}
        <section className="space-y-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
            4. Visibility, Labels &amp; Publishing
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <label className="flex items-center gap-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] px-3 py-2.5 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="accent-[#00F6C5]"
              />
              <span>Featured ({featuredElsewhere}/{MAX_FEATURED_PACKAGES} used)</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] px-3 py-2.5 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
              <input
                type="checkbox"
                checked={popular}
                onChange={(e) => setPopular(e.target.checked)}
                className="accent-[#00F6C5]"
              />
              <span>Mark as Popular</span>
            </label>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Custom Badge Label (Optional)</label>
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                maxLength={40}
                placeholder="e.g., Best Value"
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] dark:text-[#AABBC7] mb-1">Publication Status</label>
              <select
                value={publicationStatus}
                onChange={(e) => setPublicationStatus(e.target.value as PricingPackageStatus)}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                {PRICING_PACKAGE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_BADGE_MAP[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
          >
            Cancel
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('draft')}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('published')}
              className="px-5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Publishing...' : 'Publish Live'}
            </button>
          </div>
        </div>
      </div>

      <MediaPickerModal
        open={mediaPickerOpen}
        assets={mediaAssets}
        defaultFolder="General Media"
        acceptKinds={['image']}
        title="Select Package Image"
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(url, asset) => {
          setImageUrl(url);
          setMediaId(asset.id);
          setMediaPickerOpen(false);
        }}
        onAssetsChanged={onAssetsChanged}
      />
    </div>
  );
}
