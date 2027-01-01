import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ADMIN_DEFAULT_PERMISSIONS_BY_ROLE,
  ADMIN_PERMISSION_MODULES,
  ADMIN_ROLE_LABELS,
  ADMIN_ROLE_OPTIONS,
  ALL_ADMIN_MODULE_KEYS,
  getEffectiveMemberPermissions,
  HANDOFF_STATUSES,
  isSuperAdminRole,
  resolveMemberAccessSummary,
  PERMANENT_OWNER_ACCESS_LABEL,
  SERVICE_CATEGORIES,
  SERVICE_PRICING_TYPES,
  SUPER_ADMIN_ACCESS_LABEL,
  type AdminMemberRecord,
  type AdminRole,
  type AuditLogRecord,
  type ChatHandoffRecord,
  type FaqItem,
  type HandoffStatus,
  type MediaAssetRecord,
  type PortfolioItem,
  type ServiceItem,
  type ServicePricingType,
  type SiteSettings,
} from '../../types/models';
import { DEFAULT_FAQS, DEFAULT_PORTFOLIO, DEFAULT_SERVICES, PORTFOLIO_CATEGORIES } from '../../data/defaults';
import { formatFirestoreErrorMessage, isProtectedOwnerMember, OWNER_EMAILS } from '../../lib/firebase';
import {
  buildWhatsAppUrl,
  formatDateTime,
  formatKes,
  formatServicePriceLabel,
  isValidSafeUrl,
  MAX_SOCIAL_URL_LEN,
  normalizeSocialUrl,
  slugifyId,
} from '../../lib/format';
import { MAX_MEDIA_URL_LEN, uploadInlineMediaAsset } from '../../lib/cmsRepository';
import {
  addAdminMember,
  deleteFaqItem,
  deletePortfolioItem,
  deleteServiceItem,
  removeAdminMember,
  saveFaqItem,
  savePortfolioItem,
  saveServiceItem,
  saveSiteSettings,
  syncMissingFaqsToFirestore,
  syncMissingPortfolioToFirestore,
  syncMissingServicesToFirestore,
  updateAdminMember,
  updateHandoffStatus,
} from '../../lib/repository';
import { MediaPickerModal } from './AdminCmsPanels';
import { CmsImage } from '../CmsImage';
import { SocialIcon } from '../SocialLinksBar';

export function ServicesAdminPanel({
  services,
  mediaAssets = [],
  initialCategory = null,
  autoOpenNewTrigger = 0,
  onClearInitialCategory,
  onAssetsChanged,
  onReload,
  onNotify,
}: {
  services: ServiceItem[];
  mediaAssets?: MediaAssetRecord[];
  initialCategory?: string | null;
  autoOpenNewTrigger?: number;
  onClearInitialCategory?: () => void;
  onAssetsChanged?: () => Promise<void>;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(initialCategory || 'All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'live' | 'hidden' | 'archived'>('all');
  const [showUnsynced, setShowUnsynced] = useState(true);
  const [pickerTarget, setPickerTarget] = useState<null | 'primary' | 'gallery'>(null);
  const [confirmDelete, setConfirmDelete] = useState<ServiceItem | null>(null);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [deliverablesText, setDeliverablesText] = useState('');
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [primaryPreviewFailed, setPrimaryPreviewFailed] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState<'primary' | 'gallery' | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const primaryFileRef = useRef<HTMLInputElement | null>(null);
  const galleryFileRef = useRef<HTMLInputElement | null>(null);
  const lastTriggerRef = useRef(0);

  useEffect(() => {
    if (initialCategory) {
      setCategoryFilter(initialCategory);
      onClearInitialCategory?.();
    }
  }, [initialCategory, onClearInitialCategory]);

  const dbIds = useMemo(() => new Set(services.map((s) => s.id)), [services]);

  const missingDefaults = useMemo(
    () => DEFAULT_SERVICES.filter((d) => !dbIds.has(d.id)),
    [dbIds],
  );

  const combinedServices = useMemo(() => {
    const merged: Array<ServiceItem & { isUnsyncedDefault?: boolean }> = services.map((s) => ({
      ...s,
      isUnsyncedDefault: false,
    }));
    if (showUnsynced) {
      for (const d of missingDefaults) {
        merged.push({ ...d, isUnsyncedDefault: true });
      }
    }
    return merged.sort((a, b) => a.sortOrder - b.sortOrder);
  }, [services, missingDefaults, showUnsynced]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, { saved: number; unsynced: number }> = {};
    for (const cat of SERVICE_CATEGORIES) {
      counts[cat] = { saved: 0, unsynced: 0 };
    }
    for (const s of services) {
      if (!counts[s.category]) counts[s.category] = { saved: 0, unsynced: 0 };
      counts[s.category].saved += 1;
    }
    for (const d of missingDefaults) {
      if (!counts[d.category]) counts[d.category] = { saved: 0, unsynced: 0 };
      counts[d.category].unsynced += 1;
    }
    return counts;
  }, [services, missingDefaults]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combinedServices.filter((s) => {
      const okCat = categoryFilter === 'All' || s.category === categoryFilter;
      if (!okCat) return false;
      if (statusFilter === 'archived' && !s.archived) return false;
      if (statusFilter === 'live' && (!s.active || s.archived)) return false;
      if (statusFilter === 'hidden' && (s.active || s.archived)) return false;
      if (!q) return true;
      return `${s.title} ${s.category} ${s.shortSummary}`.toLowerCase().includes(q);
    });
  }, [combinedServices, categoryFilter, statusFilter, search]);

  const openEdit = (svc: ServiceItem & { isUnsyncedDefault?: boolean }) => {
    setIsNew(Boolean(svc.isUnsyncedDefault));
    const { isUnsyncedDefault: _omit, ...cleanSvc } = svc;
    void _omit;
    setEditing({
      ...cleanSvc,
      pricingType: cleanSvc.pricingType || (cleanSvc.quoteOnly ? 'Custom Quote' : 'Starting From'),
      galleryUrls: Array.isArray(cleanSvc.galleryUrls) ? [...cleanSvc.galleryUrls] : [],
      archived: Boolean(cleanSvc.archived),
    });
    setPrimaryPreviewFailed(false);
    setGalleryUrlInput('');
    setFormError('');
    setDeliverablesText((cleanSvc.deliverables || []).join('\n'));
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const openNew = () => {
    setIsNew(true);
    setFormError('');
    setPrimaryPreviewFailed(false);
    setGalleryUrlInput('');
    setEditing({
      id: `service-${Date.now()}`,
      title: '',
      slug: '',
      category: categoryFilter !== 'All' ? categoryFilter : SERVICE_CATEGORIES[0],
      shortSummary: '',
      description: '',
      deliverables: [],
      processNote: '',
      startingPriceKes: 0,
      unitLabel: 'Per project (estimate)',
      scopeNote: '',
      pricingType: 'Starting From',
      imageUrl: '',
      galleryUrls: [],
      featuredOnHome: false,
      archived: false,
      sortOrder: services.length + missingDefaults.length + 1,
      active: true,
    });
    setDeliverablesText('');
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  useEffect(() => {
    if (autoOpenNewTrigger > 0 && autoOpenNewTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = autoOpenNewTrigger;
      openNew();
    }
  });

  const handleDirectUpload = async (
    target: 'primary' | 'gallery',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setFormError('');
    setUploadingPhoto(target);
    try {
      const created = await uploadInlineMediaAsset({
        file,
        title: editing.title ? `${editing.title} - ${target === 'primary' ? 'Cover' : 'Gallery'}` : file.name.replace(/\.[^.]+$/, ''),
        folder: 'Services',
      });
      setPrimaryPreviewFailed(false);
      setEditing((prev) => {
        if (!prev) return null;
        if (target === 'primary') {
          return { ...prev, imageUrl: created.url };
        }
        const current = prev.galleryUrls || [];
        if (current.includes(created.url) || current.length >= 8) return prev;
        return { ...prev, galleryUrls: [...current, created.url] };
      });
      onNotify(`Uploaded "${created.title}" — click Save Service to publish it.`);
      if (onAssetsChanged) void onAssetsChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingPhoto(null);
      if (target === 'primary' && primaryFileRef.current) primaryFileRef.current.value = '';
      if (target === 'gallery' && galleryFileRef.current) galleryFileRef.current.value = '';
    }
  };

  const handleAddGalleryLink = () => {
    if (!editing) return;
    const url = galleryUrlInput.trim();
    if (!url) return;
    if (!isValidSafeUrl(url) || url.length > MAX_MEDIA_URL_LEN) {
      setFormError(`Gallery image link must start with https://, http://, or / (max ${MAX_MEDIA_URL_LEN} chars).`);
      return;
    }
    const current = editing.galleryUrls || [];
    if (current.length >= 8) {
      setFormError('Maximum 8 gallery images per service.');
      return;
    }
    if (current.includes(url)) {
      setGalleryUrlInput('');
      return;
    }
    setFormError('');
    setEditing({ ...editing, galleryUrls: [...current, url] });
    setGalleryUrlInput('');
  };

  const handleSyncMissing = async () => {
    setSyncing(true);
    try {
      const added = await syncMissingServicesToFirestore(dbIds);
      await onReload();
      if (added > 0) {
        onNotify(`Synced ${added} website service${added === 1 ? '' : 's'} into the database.`);
      } else {
        onNotify('All website services are already synced.');
      }
    } catch {
      onNotify('Could not sync missing website services. Please check permissions.');
    } finally {
      setSyncing(false);
    }
  };

  const handleQuickToggle = async (
    svc: ServiceItem & { isUnsyncedDefault?: boolean },
    field: 'active' | 'featuredOnHome' | 'archived',
  ) => {
    setBusyId(svc.id);
    try {
      const { isUnsyncedDefault, ...cleanSvc } = svc;
      const nextValue = !Boolean(cleanSvc[field]);
      if (services.length === 0 && isUnsyncedDefault) {
        await syncMissingServicesToFirestore(new Set([cleanSvc.id]));
      }
      const nextSvc: ServiceItem = {
        ...cleanSvc,
        [field]: nextValue,
      };
      if (field === 'archived' && nextValue) {
        nextSvc.active = false;
        nextSvc.featuredOnHome = false;
      }
      if (field === 'active' && nextValue) {
        nextSvc.archived = false;
      }
      await saveServiceItem(nextSvc, Boolean(isUnsyncedDefault));
      await onReload();
      onNotify(
        field === 'archived'
          ? `${nextValue ? 'Archived' : 'Restored'} "${cleanSvc.title}".`
          : field === 'active'
          ? `${nextValue ? 'Published' : 'Unpublished'} "${cleanSvc.title}".`
          : `${nextValue ? 'Featured' : 'Removed'} "${cleanSvc.title}" on homepage.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update service status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const cleanTitle = editing.title.trim();
    if (cleanTitle.length < 2) {
      setFormError('Service title must be at least 2 characters.');
      return;
    }
    const cleanPrimary = (editing.imageUrl || '').trim();
    if (cleanPrimary && (!isValidSafeUrl(cleanPrimary) || cleanPrimary.length > MAX_MEDIA_URL_LEN)) {
      setFormError(`Primary image URL must start with https://, http://, or / (max ${MAX_MEDIA_URL_LEN} chars).`);
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const rawSlug = editing.slug.trim() || slugifyId(cleanTitle);
      const slug = rawSlug.length >= 2 ? rawSlug : `${rawSlug}-svc`;
      const id = isNew && !dbIds.has(editing.id) && editing.id.startsWith('service-')
        ? slug
        : editing.id;
      if (services.length === 0 && isNew) {
        await syncMissingServicesToFirestore(new Set([id]));
      }
      const pricingType: ServicePricingType = editing.pricingType || (editing.quoteOnly ? 'Custom Quote' : 'Starting From');
      await saveServiceItem(
        {
          ...editing,
          title: cleanTitle,
          id,
          slug,
          pricingType,
          quoteOnly: pricingType === 'Custom Quote',
          imageUrl: cleanPrimary,
          deliverables: deliverablesText
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 10),
        },
        isNew,
      );
      setEditing(null);
      await onReload();
      onNotify(`Saved service "${cleanTitle}" — live on website.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save service. Please check your entries and admin permissions.';
      setFormError(msg);
      onNotify(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (svc: ServiceItem) => {
    try {
      await deleteServiceItem(svc.id, svc.title);
      await onReload();
      onNotify(`Deleted service "${svc.title}".`);
    } catch {
      onNotify('Could not delete service.');
    }
  };

  const shortCategoryName = (cat: string) => {
    if (cat === 'Online, Cyber & Government Services' || cat === 'Online Cyber and Government Services') return 'Cyber & Gov';
    if (cat === 'Software & Technology Services' || cat === 'Software Development and Technology') return 'Software & Tech';
    if (cat === 'Creative & Digital Design Services' || cat === 'Creative and Brand Design') return 'Creative & Design';
    if (cat === 'Digital Marketing & Business Growth Services') return 'Marketing & Growth';
    if (cat === 'IT Support & Data Services' || cat === 'Data and Digital Solutions') return 'IT & Data';
    return cat;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Services & Starting Prices</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            {services.length} saved in database
            {missingDefaults.length > 0 ? ` · ${missingDefaults.length} website defaults ready to sync` : ' · All website services synced'}. Changes reflect across Services, Pricing, Quote Builder, and Homepage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {missingDefaults.length > 0 && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncMissing()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#008975]/60 dark:border-[#00F6C5]/60 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing…' : `Sync Missing (${missingDefaults.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold gd-admin-btn-primary rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Service
          </button>
        </div>
      </div>

      {missingDefaults.length > 0 && (
        <div className="bg-white dark:bg-[#0F2532] border border-[#00BFA5]/50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#091929] dark:text-[#F4F7FA] leading-relaxed">
            Showing <strong className="text-[#008975] dark:text-[#00F6C5]">{missingDefaults.length}</strong> additional website services below so you can edit every service right away. Clicking <strong>Sync Missing</strong> saves all of them to your database without overwriting your existing edits.
          </p>
          <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#AABBC7] shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={showUnsynced}
              onChange={(e) => setShowUnsynced(e.target.checked)}
              className="accent-[#00F6C5] w-4 h-4"
            />
            Show unsynced defaults
          </label>
        </div>
      )}

      {/* Quick Category Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {SERVICE_CATEGORIES.map((cat) => {
          const stats = categoryCounts[cat] || { saved: 0, unsynced: 0 };
          const total = stats.saved + stats.unsynced;
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(active ? 'All' : cat)}
              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#F4F7FA] dark:bg-[#091929] border-[#008975] dark:border-[#00F6C5]'
                  : 'bg-white dark:bg-[#0F2532] border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975]/70 dark:hover:border-[#00BFA5]/70'
              }`}
            >
              <p className={`text-xs font-semibold ${active ? 'text-[#008975] dark:text-[#00F6C5]' : 'text-[#091929] dark:text-[#F4F7FA]'}`}>
                {shortCategoryName(cat)}
              </p>
              <p className="text-xl font-bold text-[#091929] dark:text-[#F4F7FA] mt-1 tabular-nums">{total}</p>
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] mt-0.5 tabular-nums">
                {stats.saved} saved{stats.unsynced > 0 ? ` · ${stats.unsynced} default` : ''}
              </p>
            </button>
          );
        })}
      </div>

      {editing && (
        <form
          ref={formRef}
          onSubmit={handleSave}
          className="bg-white dark:bg-[#0F2532] border border-[#00BFA5]/60 rounded-xl p-6 space-y-4 scroll-mt-20"
        >
          <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
            {isNew ? 'New Service' : `Edit: ${editing.title}`}
          </h3>
          {formError && (
            <div role="alert" className="bg-red-50 dark:bg-red-950/60 border border-red-500/40 text-red-800 dark:text-red-200 text-xs rounded-lg p-3">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Title *</span>
              <input
                type="text"
                required
                minLength={2}
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Category</span>
              <select
                required
                value={editing.category}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                {SERVICE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
                {!SERVICE_CATEGORIES.includes(editing.category as (typeof SERVICE_CATEGORIES)[number]) && (
                  <option value={editing.category}>{editing.category}</option>
                )}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Pricing Type</span>
              <select
                value={editing.pricingType || (editing.quoteOnly ? 'Custom Quote' : 'Starting From')}
                onChange={(e) => {
                  const pt = e.target.value as ServicePricingType;
                  setEditing({
                    ...editing,
                    pricingType: pt,
                    quoteOnly: pt === 'Custom Quote',
                  });
                }}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                {SERVICE_PRICING_TYPES.map((pt) => (
                  <option key={pt} value={pt}>{pt}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
                Price (KES){editing.pricingType === 'Custom Quote' ? ' (optional)' : ''}
              </span>
              <input
                type="number"
                min={0}
                step={100}
                disabled={editing.pricingType === 'Custom Quote'}
                value={editing.startingPriceKes}
                onChange={(e) =>
                  setEditing({ ...editing, startingPriceKes: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums disabled:opacity-50"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Unit Label</span>
              <input
                type="text"
                required
                value={editing.unitLabel}
                onChange={(e) => setEditing({ ...editing, unitLabel: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Display Order</span>
              <input
                type="number"
                min={0}
                value={editing.sortOrder}
                onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-6 py-2 px-3 rounded-xl bg-[#F4F7FA]/50 dark:bg-[#091929]/50 border border-[#DCE5EE] dark:border-[#16404A]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active && !editing.archived}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    active: e.target.checked,
                    archived: e.target.checked ? false : editing.archived,
                  })
                }
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Published on website</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editing.featuredOnHome) && !editing.archived}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    featuredOnHome: e.target.checked,
                    archived: e.target.checked ? false : editing.archived,
                  })
                }
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Feature on homepage</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editing.archived)}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    archived: e.target.checked,
                    active: e.target.checked ? false : editing.active,
                    featuredOnHome: e.target.checked ? false : editing.featuredOnHome,
                  })
                }
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Archived (hidden)</span>
            </label>
          </div>

          {/* Primary Image + Direct Upload + Link + Live Preview */}
          <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/50 dark:bg-[#091929]/50 p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-4">
                <div className="aspect-[16/10] rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden flex items-center justify-center">
                  {editing.imageUrl?.trim() ? (
                    primaryPreviewFailed ? (
                      <p className="text-[11px] text-red-700 dark:text-red-300 text-center px-3">
                        Image link could not be loaded. Check the URL or upload the photo directly.
                      </p>
                    ) : (
                      <CmsImage
                        src={editing.imageUrl.trim()}
                        alt={editing.title || 'Service preview'}
                        className="w-full h-full object-cover"
                        onError={() => setPrimaryPreviewFailed(true)}
                        fallback={<ImageIcon className="w-6 h-6 text-[#475569] dark:text-[#AABBC7]/40" />}
                      />
                    )
                  ) : (
                    <div className="text-center text-[#475569] dark:text-[#AABBC7] px-3">
                      <ImageIcon className="w-6 h-6 mx-auto mb-1 opacity-50" />
                      <p className="text-[11px]">No custom image set yet</p>
                    </div>
                  )}
                </div>
              </div>
              <div className="md:col-span-8 space-y-3">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] block">
                    Primary Service Image (Upload, Media Library, or Paste HTTPS Link)
                  </span>
                  <input
                    type="text"
                    maxLength={MAX_MEDIA_URL_LEN}
                    value={editing.imageUrl || ''}
                    onChange={(e) => {
                      setPrimaryPreviewFailed(false);
                      setEditing({ ...editing, imageUrl: e.target.value });
                    }}
                    placeholder="https://... or /media/..."
                    className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={primaryFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleDirectUpload('primary', e)}
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto !== null}
                    onClick={() => primaryFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingPhoto === 'primary' ? 'Optimizing & Uploading…' : 'Upload Photo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerTarget('primary')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> Media Library
                  </button>
                  {editing.imageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setPrimaryPreviewFailed(false);
                        setEditing({ ...editing, imageUrl: '' });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Clear
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                  Works directly from phone gallery or desktop. Large images are auto-compressed so uploads finish reliably.
                </p>
              </div>
            </div>

            {/* Multiple Service Images (Gallery) */}
            <div className="pt-3 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  Additional Gallery Images ({(editing.galleryUrls || []).length}/8)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={galleryFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleDirectUpload('gallery', e)}
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto !== null || (editing.galleryUrls || []).length >= 8}
                    onClick={() => galleryFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3 h-3 text-[#008975] dark:text-[#00F6C5]" />
                    {uploadingPhoto === 'gallery' ? 'Uploading…' : 'Upload to Gallery'}
                  </button>
                  <button
                    type="button"
                    disabled={(editing.galleryUrls || []).length >= 8}
                    onClick={() => setPickerTarget('gallery')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3 h-3" /> Add from Library
                  </button>
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="url"
                  maxLength={MAX_MEDIA_URL_LEN}
                  value={galleryUrlInput}
                  onChange={(e) => setGalleryUrlInput(e.target.value)}
                  placeholder="Paste https:// image link and click Add…"
                  className="flex-1 px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleAddGalleryLink}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                >
                  Add Link
                </button>
              </div>
              {(editing.galleryUrls || []).length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                  {(editing.galleryUrls || []).map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden flex flex-col"
                    >
                      <div className="aspect-video overflow-hidden bg-white dark:bg-[#0F2532] flex items-center justify-center">
                        <CmsImage
                          src={url}
                          alt={`Gallery ${idx + 1}`}
                          className="w-full h-full object-cover"
                          fallback={<ImageIcon className="w-4 h-4 text-[#475569] dark:text-[#AABBC7]/40" />}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-1 p-1.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() => {
                            setPrimaryPreviewFailed(false);
                            setEditing({ ...editing, imageUrl: url });
                          }}
                          className="text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer truncate"
                        >
                          Make Cover
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              galleryUrls: (editing.galleryUrls || []).filter((_, i) => i !== idx),
                            })
                          }
                          className="text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                          title="Remove from gallery"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Short summary</span>
            <input
              type="text"
              maxLength={320}
              value={editing.shortSummary}
              onChange={(e) => setEditing({ ...editing, shortSummary: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Full description</span>
            <textarea
              rows={3}
              maxLength={1600}
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
                Deliverables (one per line, max 10)
              </span>
              <textarea
                rows={4}
                value={deliverablesText}
                onChange={(e) => setDeliverablesText(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Scope note</span>
                <input
                  type="text"
                  maxLength={320}
                  value={editing.scopeNote}
                  onChange={(e) => setEditing({ ...editing, scopeNote: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Process note</span>
                <input
                  type="text"
                  maxLength={500}
                  value={editing.processNote}
                  onChange={(e) => setEditing({ ...editing, processNote: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Service'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-sm font-medium text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search services…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
        >
          <option value="All">All categories</option>
          {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'live' | 'hidden' | 'archived')}
          className="px-3 py-2 text-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
        >
          <option value="all">All statuses</option>
          <option value="live">Published</option>
          <option value="hidden">Unpublished</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Pricing</th>
                <th className="py-3 px-4">Status &amp; Home</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {filteredServices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-[#475569] dark:text-[#AABBC7]">
                    No matching services found.
                  </td>
                </tr>
              ) : (
                filteredServices.map((svc) => (
                  <tr key={svc.id} className={`hover:bg-[#E7F1F3]/60 dark:hover:bg-[#16404A]/60 ${svc.archived ? 'opacity-65' : ''}`}>
                    <td className="py-3 px-4 tabular-nums text-[#475569] dark:text-[#AABBC7]">{svc.sortOrder}</td>
                    <td className="py-3 px-4 font-medium text-[#091929] dark:text-[#F4F7FA]">
                      <div className="flex items-center gap-2.5">
                        <div className="w-11 h-7 rounded-md border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden shrink-0 flex items-center justify-center">
                          <CmsImage
                            src={svc.imageUrl}
                            alt={svc.title}
                            className="w-full h-full object-cover"
                            fallback={<ImageIcon className="w-3.5 h-3.5 text-[#475569] dark:text-[#AABBC7]/40" />}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{svc.title}</span>
                            {svc.isUnsyncedDefault && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                                Default
                              </span>
                            )}
                            {svc.galleryUrls && svc.galleryUrls.length > 0 && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5]">
                                +{svc.galleryUrls.length} img
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#475569] dark:text-[#AABBC7]">{shortCategoryName(svc.category)}</td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{formatServicePriceLabel(svc, true)}</p>
                      <p className="text-[10px] text-[#475569] dark:text-[#AABBC7]">{svc.pricingType || (svc.quoteOnly ? 'Custom Quote' : 'Starting From')}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === svc.id}
                          onClick={() => void handleQuickToggle(svc, 'active')}
                          title={svc.active ? 'Unpublish from website' : 'Publish on website'}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                            svc.active && !svc.archived
                              ? 'bg-[#F4F7FA] dark:bg-[#091929] border-[#00BFA5]/50 text-[#008975] dark:text-[#00F6C5]'
                              : 'bg-[#F4F7FA] dark:bg-[#091929] border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]'
                          }`}
                        >
                          {svc.active && !svc.archived ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                          {svc.archived ? 'Archived' : svc.active ? 'Live' : 'Hidden'}
                        </button>
                        {!svc.archived && (
                          <button
                            type="button"
                            disabled={busyId === svc.id}
                            onClick={() => void handleQuickToggle(svc, 'featuredOnHome')}
                            title={svc.featuredOnHome ? 'Remove from homepage' : 'Feature on homepage'}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                              svc.featuredOnHome
                                ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 border-[#008975]/60 dark:border-[#00F6C5]/60 text-[#008975] dark:text-[#00F6C5]'
                                : 'bg-[#F4F7FA] dark:bg-[#091929] border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
                            }`}
                          >
                            <Star className="w-3 h-3" />
                            Home
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === svc.id}
                          onClick={() => void handleQuickToggle(svc, 'archived')}
                          title={svc.archived ? 'Restore service' : 'Archive service'}
                          className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer disabled:opacity-50"
                        >
                          <Archive className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => openEdit(svc)}
                        className="text-xs font-medium text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      {!svc.isUnsyncedDefault && (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(svc)}
                          className="text-xs font-medium text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4">
            <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">Delete service?</h3>
            <p className="text-sm text-[#475569] dark:text-[#AABBC7]">Remove “{confirmDelete.title}” permanently from the public website and quote builder?</p>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setConfirmDelete(null)} className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  await handleDelete(target);
                }}
                className="px-4 py-2 rounded-lg text-sm font-semibold gd-admin-btn-primary cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={pickerTarget !== null}
        assets={mediaAssets}
        defaultFolder="Services"
        onClose={() => setPickerTarget(null)}
        onAssetsChanged={onAssetsChanged || (async () => {})}
        onSelect={(url) => {
          setPrimaryPreviewFailed(false);
          setEditing((prev) => {
            if (!prev) return null;
            if (pickerTarget === 'gallery') {
              const current = prev.galleryUrls || [];
              if (current.includes(url) || current.length >= 8) return prev;
              return { ...prev, galleryUrls: [...current, url] };
            }
            return { ...prev, imageUrl: url };
          });
        }}
      />
    </div>
  );
}

export function PortfolioAdminPanel({
  portfolio,
  mediaAssets = [],
  autoOpenNewTrigger = 0,
  onAssetsChanged,
  onReload,
  onNotify,
}: {
  portfolio: PortfolioItem[];
  mediaAssets?: MediaAssetRecord[];
  autoOpenNewTrigger?: number;
  onAssetsChanged?: () => Promise<void>;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [editing, setEditing] = useState<PortfolioItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [galleryText, setGalleryText] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<null | 'cover' | 'gallery'>(null);
  const [confirmDelete, setConfirmDelete] = useState<PortfolioItem | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const lastTriggerRef = useRef(0);

  const dbPortfolioIds = useMemo(() => new Set(portfolio.map((p) => p.id)), [portfolio]);
  const missingPortfolio = useMemo(
    () => DEFAULT_PORTFOLIO.filter((d) => !dbPortfolioIds.has(d.id)),
    [dbPortfolioIds],
  );
  const combinedPortfolio = useMemo(
    () =>
      [
        ...portfolio.map((p) => ({ ...p, isUnsyncedDefault: false })),
        ...missingPortfolio.map((p) => ({ ...p, isUnsyncedDefault: true })),
      ].sort((a, b) => a.sortOrder - b.sortOrder),
    [portfolio, missingPortfolio],
  );

  const openEdit = (item: PortfolioItem & { isUnsyncedDefault?: boolean }) => {
    setIsNew(Boolean(item.isUnsyncedDefault));
    setFormError('');
    const { isUnsyncedDefault: _omit, ...cleanItem } = item;
    void _omit;
    setEditing({ ...cleanItem });
    setGalleryText((cleanItem.galleryUrls || []).join('\n'));
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const openNew = () => {
    setIsNew(true);
    setFormError('');
    setEditing({
      id: `project-${Date.now()}`,
      title: '',
      category: 'Website Development',
      summary: '',
      description: '',
      coverImageUrl: '',
      galleryUrls: [],
      videoUrl: '',
      documentUrl: '',
      documentLabel: '',
      deliverablesLabel: '',
      isSample: false,
      sortOrder: combinedPortfolio.length + 1,
      active: true,
    });
    setGalleryText('');
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  useEffect(() => {
    if (autoOpenNewTrigger > 0 && autoOpenNewTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = autoOpenNewTrigger;
      openNew();
    }
  });

  const handleTogglePortfolioActive = async (item: PortfolioItem & { isUnsyncedDefault?: boolean }) => {
    setBusyId(item.id);
    try {
      const { isUnsyncedDefault, ...cleanItem } = item;
      const nextActive = !cleanItem.active;
      if (portfolio.length === 0 && isUnsyncedDefault) {
        await syncMissingPortfolioToFirestore(new Set([cleanItem.id]));
      }
      await savePortfolioItem({ ...cleanItem, active: nextActive }, Boolean(isUnsyncedDefault));
      await onReload();
      onNotify(`${nextActive ? 'Published' : 'Hidden'} "${cleanItem.title}".`);
    } catch {
      onNotify('Could not update portfolio visibility.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const cleanTitle = editing.title.trim();
    if (cleanTitle.length < 2) {
      setFormError('Project title must be at least 2 characters.');
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const rawId =
        isNew && !dbPortfolioIds.has(editing.id) && editing.id.startsWith('project-')
          ? slugifyId(cleanTitle)
          : editing.id;
      const id = rawId.length >= 2 ? rawId : `${rawId}-prj`;
      const galleryUrls = galleryText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8);
      if (galleryUrls.length === 0 && editing.coverImageUrl.trim()) {
        galleryUrls.push(editing.coverImageUrl.trim());
      }
      if (portfolio.length === 0 && isNew) {
        await syncMissingPortfolioToFirestore(new Set([id]));
      }
      await savePortfolioItem({ ...editing, title: cleanTitle, id, galleryUrls }, isNew);
      setEditing(null);
      await onReload();
      onNotify(`Saved portfolio entry "${cleanTitle}".`);
    } catch {
      setFormError('Could not save portfolio entry. Check fields and permissions.');
      onNotify('Could not save portfolio entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncPortfolio = async () => {
    setSyncing(true);
    try {
      const added = await syncMissingPortfolioToFirestore(dbPortfolioIds);
      await onReload();
      onNotify(
        added > 0
          ? `Synced ${added} starter portfolio preview${added === 1 ? '' : 's'}.`
          : 'All starter portfolio previews are already synced.',
      );
    } catch {
      onNotify('Could not sync starter portfolio previews.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Portfolio Projects</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            {portfolio.length} saved in database
            {missingPortfolio.length > 0 ? ` · ${missingPortfolio.length} starter previews ready to edit or sync` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {missingPortfolio.length > 0 && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncPortfolio()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#008975]/60 dark:border-[#00F6C5]/60 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing…' : `Sync Missing (${missingPortfolio.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Project
          </button>
        </div>
      </div>

      {editing && (
        <form
          ref={formRef}
          onSubmit={handleSave}
          className="bg-white dark:bg-[#0F2532] border border-[#00BFA5]/60 rounded-xl p-6 space-y-4 scroll-mt-20"
        >
          <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
            {isNew ? 'New Portfolio Entry' : `Edit: ${editing.title}`}
          </h3>
          {formError && (
            <div role="alert" className="bg-red-50 dark:bg-red-950/60 border border-red-500/40 text-red-800 dark:text-red-200 text-xs rounded-lg p-3">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Title *</span>
              <input
                type="text"
                required
                minLength={2}
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Category</span>
              <select
                value={editing.category}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                {PORTFOLIO_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Display Order</span>
              <input
                type="number"
                min={0}
                value={editing.sortOrder}
                onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Summary</span>
            <input
              type="text"
              maxLength={360}
              value={editing.summary}
              onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Description</span>
            <textarea
              rows={3}
              maxLength={2000}
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] block">Cover Image URL</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editing.coverImageUrl}
                  onChange={(e) => setEditing({ ...editing, coverImageUrl: e.target.value })}
                  placeholder="/media/... or https://..."
                  className="flex-1 px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
                {onAssetsChanged && (
                  <button
                    type="button"
                    onClick={() => setPickerTarget('cover')}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer shrink-0"
                  >
                    Library
                  </button>
                )}
              </div>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Deliverables Label</span>
              <input
                type="text"
                value={editing.deliverablesLabel || ''}
                onChange={(e) => setEditing({ ...editing, deliverablesLabel: e.target.value })}
                placeholder="Logo · Stationery · Guidelines"
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
                  Gallery URLs (one per line, max 8)
                </span>
                {onAssetsChanged && (
                  <button
                    type="button"
                    onClick={() => setPickerTarget('gallery')}
                    className="text-[11px] font-medium text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
                  >
                    + Add from Library
                  </button>
                )}
              </div>
              <textarea
                rows={3}
                value={galleryText}
                onChange={(e) => setGalleryText(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </div>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
                  Optional Document / PDF URL
                </span>
                <input
                  type="text"
                  value={editing.documentUrl || ''}
                  onChange={(e) => setEditing({ ...editing, documentUrl: e.target.value })}
                  placeholder="/assets/... or https://..."
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Document Button Label</span>
                <input
                  type="text"
                  value={editing.documentLabel || ''}
                  onChange={(e) => setEditing({ ...editing, documentLabel: e.target.value })}
                  placeholder="View Project Brief (PDF)"
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Optional Video URL (MP4 / HTTPS)</span>
                <input
                  type="text"
                  value={editing.videoUrl || ''}
                  onChange={(e) => setEditing({ ...editing, videoUrl: e.target.value })}
                  placeholder="https://...mp4"
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Visible on website</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.isSample}
                onChange={(e) => setEditing({ ...editing, isSample: e.target.checked })}
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Mark as sample showcase</span>
            </label>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Project'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-sm font-medium text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Visibility</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {combinedPortfolio.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-[#475569] dark:text-[#AABBC7]">
                    No portfolio items stored yet. Click Sync Missing or Add Project.
                  </td>
                </tr>
              ) : (
                combinedPortfolio.map((item) => (
                  <tr key={item.id} className="hover:bg-[#E7F1F3]/60 dark:hover:bg-[#16404A]/60">
                    <td className="py-3 px-4 tabular-nums text-[#475569] dark:text-[#AABBC7]">{item.sortOrder}</td>
                    <td className="py-3 px-4 font-medium text-[#091929] dark:text-[#F4F7FA]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{item.title}</span>
                        {item.isUnsyncedDefault && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                            Default
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#475569] dark:text-[#AABBC7]">{item.category}</td>
                    <td className="py-3 px-4 text-xs text-[#475569] dark:text-[#AABBC7]">
                      {item.isSample ? 'Sample' : 'Approved Client Work'}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleTogglePortfolioActive(item)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                          item.active
                            ? 'bg-[#F4F7FA] dark:bg-[#091929] border-[#00BFA5]/50 text-[#008975] dark:text-[#00F6C5]'
                            : 'bg-[#F4F7FA] dark:bg-[#091929] border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]'
                        }`}
                      >
                        {item.active ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        {item.active ? 'Published' : 'Hidden'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="text-xs font-medium text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      {!item.isUnsyncedDefault && (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(item)}
                          className="text-xs font-medium text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4">
            <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">Delete portfolio project?</h3>
            <p className="text-sm text-[#475569] dark:text-[#AABBC7]">Permanently remove “{confirmDelete.title}” from the portfolio showcase?</p>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setConfirmDelete(null)} className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  await deletePortfolioItem(target.id, target.title);
                  await onReload();
                  onNotify(`Deleted "${target.title}".`);
                }}
                className="px-4 py-2 rounded-lg text-sm font-semibold gd-admin-btn-primary cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {onAssetsChanged && (
        <MediaPickerModal
          open={Boolean(pickerTarget)}
          assets={mediaAssets}
          defaultFolder="Portfolio"
          onClose={() => setPickerTarget(null)}
          onAssetsChanged={onAssetsChanged}
          onSelect={(url) => {
            if (pickerTarget === 'cover') {
              setEditing((prev) => (prev ? { ...prev, coverImageUrl: url } : null));
            } else if (pickerTarget === 'gallery') {
              setGalleryText((prev) => (prev.trim() ? `${prev.trim()}\n${url}` : url));
            }
          }}
        />
      )}
    </div>
  );
}

export function ChatbotAdminPanel({
  faqs,
  handoffs,
  autoOpenNewTrigger = 0,
  onReload,
  onNotify,
}: {
  faqs: FaqItem[];
  handoffs: ChatHandoffRecord[];
  autoOpenNewTrigger?: number;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [editing, setEditing] = useState<FaqItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [keywordsText, setKeywordsText] = useState('');
  const [savingFaq, setSavingFaq] = useState(false);
  const [faqError, setFaqError] = useState('');
  const [syncingFaqs, setSyncingFaqs] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteFaq, setConfirmDeleteFaq] = useState<FaqItem | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const lastTriggerRef = useRef(0);

  const dbFaqIds = useMemo(() => new Set(faqs.map((f) => f.id)), [faqs]);
  const missingFaqs = useMemo(
    () => DEFAULT_FAQS.filter((d) => !dbFaqIds.has(d.id)),
    [dbFaqIds],
  );
  const combinedFaqs = useMemo(
    () =>
      [
        ...faqs.map((f) => ({ ...f, isUnsyncedDefault: false })),
        ...missingFaqs.map((f) => ({ ...f, isUnsyncedDefault: true })),
      ].sort((a, b) => a.sortOrder - b.sortOrder),
    [faqs, missingFaqs],
  );

  const openNewFaq = () => {
    setIsNew(true);
    setFaqError('');
    setEditing({
      id: `faq-${Date.now()}`,
      question: '',
      answer: '',
      category: 'General',
      keywords: [],
      sortOrder: combinedFaqs.length + 1,
      active: true,
    });
    setKeywordsText('');
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  useEffect(() => {
    if (autoOpenNewTrigger > 0 && autoOpenNewTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = autoOpenNewTrigger;
      openNewFaq();
    }
  });

  const handleToggleFaqActive = async (faq: FaqItem & { isUnsyncedDefault?: boolean }) => {
    setBusyId(faq.id);
    try {
      const { isUnsyncedDefault, ...cleanFaq } = faq;
      const nextActive = !cleanFaq.active;
      if (faqs.length === 0 && isUnsyncedDefault) {
        await syncMissingFaqsToFirestore(new Set([cleanFaq.id]));
      }
      await saveFaqItem({ ...cleanFaq, active: nextActive }, Boolean(isUnsyncedDefault));
      await onReload();
      onNotify(`${nextActive ? 'Activated' : 'Hidden'} FAQ entry.`);
    } catch {
      onNotify('Could not update FAQ visibility.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (editing.question.trim().length < 4 || editing.answer.trim().length < 4) {
      setFaqError('Enter a question and approved answer of at least 4 characters each.');
      return;
    }
    setFaqError('');
    setSavingFaq(true);
    try {
      const rawId =
        isNew && !dbFaqIds.has(editing.id) && editing.id.startsWith('faq-')
          ? slugifyId(editing.question.slice(0, 48))
          : editing.id;
      const id = rawId.length >= 2 ? rawId : `${rawId}-faq`;
      if (faqs.length === 0 && isNew) {
        await syncMissingFaqsToFirestore(new Set([id]));
      }
      await saveFaqItem(
        {
          ...editing,
          id,
          keywords: keywordsText
            .split(',')
            .map((k) => k.trim().toLowerCase())
            .filter(Boolean)
            .slice(0, 8),
        },
        isNew,
      );
      setEditing(null);
      await onReload();
      onNotify('Saved FAQ entry.');
    } catch {
      setFaqError('Could not save FAQ entry. Please check fields and permissions.');
      onNotify('Could not save FAQ entry.');
    } finally {
      setSavingFaq(false);
    }
  };

  const handleSyncFaqs = async () => {
    setSyncingFaqs(true);
    try {
      const added = await syncMissingFaqsToFirestore(dbFaqIds);
      await onReload();
      onNotify(
        added > 0
          ? `Synced ${added} starter FAQ${added === 1 ? '' : 's'} to Firestore.`
          : 'All starter FAQs are already synced.',
      );
    } catch {
      onNotify('Could not sync starter FAQs.');
    } finally {
      setSyncingFaqs(false);
    }
  };

  return (
    <div className="space-y-10">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Approved Chatbot FAQs</h2>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
              {faqs.length} saved in database
              {missingFaqs.length > 0 ? ` · ${missingFaqs.length} starter FAQs ready to edit or sync` : ''}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {missingFaqs.length > 0 && (
              <button
                type="button"
                disabled={syncingFaqs}
                onClick={() => void handleSyncFaqs()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#008975]/60 dark:border-[#00F6C5]/60 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingFaqs ? 'animate-spin' : ''}`} />
                {syncingFaqs ? 'Syncing…' : `Sync Missing (${missingFaqs.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={openNewFaq}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add FAQ
            </button>
          </div>
        </div>

        {editing && (
          <form
            ref={formRef}
            onSubmit={handleSaveFaq}
            className="bg-white dark:bg-[#0F2532] border border-[#00BFA5]/60 rounded-xl p-6 space-y-4 scroll-mt-20"
          >
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
              {isNew ? 'New FAQ Entry' : 'Edit FAQ Entry'}
            </h3>
            {faqError && (
              <div role="alert" className="bg-red-50 dark:bg-red-950/60 border border-red-500/40 text-red-800 dark:text-red-200 text-xs rounded-lg p-3">
                {faqError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Category</span>
                <input
                  type="text"
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Keywords (comma separated)</span>
                <input
                  type="text"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="quote, kes, whatsapp"
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Question *</span>
              <input
                type="text"
                required
                minLength={4}
                maxLength={240}
                value={editing.question}
                onChange={(e) => setEditing({ ...editing, question: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Approved Answer *</span>
              <textarea
                rows={3}
                required
                minLength={4}
                maxLength={1400}
                value={editing.answer}
                onChange={(e) => setEditing({ ...editing, answer: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Active in assistant knowledge base</span>
            </label>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={savingFaq}
                className="px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-60"
              >
                {savingFaq ? 'Saving...' : 'Save FAQ'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-sm text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
          {combinedFaqs.length === 0 ? (
            <p className="py-8 px-5 text-center text-sm text-[#475569] dark:text-[#AABBC7]">
              No FAQs stored yet. Click Sync Missing or Add FAQ.
            </p>
          ) : (
            combinedFaqs.map((faq) => (
              <div key={faq.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-[#008975] dark:text-[#00F6C5] flex flex-wrap items-center gap-2">
                    <span>{faq.category} · {faq.active ? 'Active' : 'Hidden'}</span>
                    {faq.isUnsyncedDefault && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                        Default
                      </span>
                    )}
                  </p>
                  <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">{faq.question}</p>
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed max-w-2xl">{faq.answer}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === faq.id}
                    onClick={() => void handleToggleFaqActive(faq)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                      faq.active
                        ? 'bg-[#F4F7FA] dark:bg-[#091929] border-[#00BFA5]/50 text-[#008975] dark:text-[#00F6C5]'
                        : 'bg-[#F4F7FA] dark:bg-[#091929] border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]'
                    }`}
                  >
                    {faq.active ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {faq.active ? 'Active' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNew(Boolean(faq.isUnsyncedDefault));
                      setFaqError('');
                      const { isUnsyncedDefault: _omit, ...cleanFaq } = faq;
                      void _omit;
                      setEditing({ ...cleanFaq });
                      setKeywordsText((cleanFaq.keywords || []).join(', '));
                      requestAnimationFrame(() => {
                        formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      });
                    }}
                    className="text-xs font-medium text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  {!faq.isUnsyncedDefault && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteFaq(faq)}
                      className="text-xs font-medium text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {confirmDeleteFaq && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4">
              <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">Delete FAQ?</h3>
              <p className="text-sm text-[#475569] dark:text-[#AABBC7]">Permanently remove “{confirmDeleteFaq.question}” from the assistant knowledge base?</p>
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setConfirmDeleteFaq(null)} className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer">Cancel</button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = confirmDeleteFaq;
                    setConfirmDeleteFaq(null);
                    try {
                      await deleteFaqItem(target.id, target.question);
                      await onReload();
                      onNotify('Deleted FAQ.');
                    } catch {
                      onNotify('Could not delete FAQ.');
                    }
                  }}
                  className="px-4 py-2 rounded-lg text-sm font-semibold gd-admin-btn-primary cursor-pointer"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Handoffs */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA]">
          Visitor Handoffs & Unresolved Questions
        </h3>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
          {handoffs.length === 0 ? (
            <p className="py-8 px-5 text-center text-sm text-[#475569] dark:text-[#AABBC7]">
              No voluntary chatbot follow-ups received yet.
            </p>
          ) : (
            handoffs.map((h) => (
              <div key={h.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                    <span>{h.kind === 'handoff' ? 'Follow-up request' : 'Unresolved question'}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{formatDateTime(h.createdAt)}</span>
                  </p>
                  <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA]">{h.question}</p>
                  {(h.visitorName || h.visitorContact) && (
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                      Visitor: {h.visitorName || 'Anonymous'} {h.visitorContact ? `· ${h.visitorContact}` : ''}
                    </p>
                  )}
                </div>
                <select
                  aria-label="Handoff status"
                  value={h.status}
                  onChange={async (e) => {
                    await updateHandoffStatus(h.id, e.target.value as HandoffStatus);
                    await onReload();
                    onNotify('Updated handoff status.');
                  }}
                  className="px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg shrink-0"
                >
                  {HANDOFF_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function SettingsAdminPanel({
  settings,
  onReload,
  onNotify,
}: {
  settings: SiteSettings;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [form, setForm] = useState<SiteSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [dirtyKeys, setDirtyKeys] = useState<Set<keyof SiteSettings>>(() => new Set());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!dirty) {
      setForm(settings);
      setDirtyKeys(new Set());
    }
  }, [settings, dirty]);

  const updateField = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => {
    setDirty(true);
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setSaveError('');
    setSavedAt(null);
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key as string];
      return next;
    });
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleCancel = () => {
    setForm(settings);
    setDirty(false);
    setDirtyKeys(new Set());
    setSaveError('');
    setFieldErrors({});
    setSavedAt(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    setSavedAt(null);

    const nextErrors: Record<string, string> = {};

    const validateSocial = (
      platform: 'tiktok' | 'facebook' | 'x' | 'linkedin' | 'instagram' | 'youtube',
      key: keyof SiteSettings,
      label: string,
      raw?: string,
    ): string => {
      const trimmed = (raw || '').trim();
      if (!trimmed) return '';
      const normalized = normalizeSocialUrl(platform, trimmed);
      if (!normalized) {
        nextErrors[key as string] = `Enter a valid ${label} URL (https://..., max ${MAX_SOCIAL_URL_LEN} chars) or @handle.`;
        return '';
      }
      return normalized;
    };

    const cleanBusinessName = (form.businessName || '').trim();
    if (cleanBusinessName.length < 2) {
      nextErrors.businessName = 'Business name must be at least 2 characters.';
    }
    const cleanLocation = (form.location || '').trim();
    if (cleanLocation.length < 2) {
      nextErrors.location = 'Location must be at least 2 characters.';
    }
    const cleanEmail = (form.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = 'Enter a valid official contact email address.';
    }
    const cleanWhatsappDisplay = (form.whatsappDisplay || '').trim();
    if (cleanWhatsappDisplay.length < 6) {
      nextErrors.whatsappDisplay = 'WhatsApp display number must be at least 6 characters.';
    }
    const cleanDigits = (form.whatsappDigits || '').replace(/[^0-9]/g, '');
    if (cleanDigits.length < 6) {
      nextErrors.whatsappDigits = 'Enter at least 6 digits for WhatsApp wa.me links.';
    }
    const cleanMapsRaw = (form.googleMapsUrl || '').trim();
    if (cleanMapsRaw && (!/^https?:\/\//i.test(cleanMapsRaw) || !isValidSafeUrl(cleanMapsRaw) || cleanMapsRaw.length > 500)) {
      nextErrors.googleMapsUrl = 'Google Maps URL must start with https:// or http:// (max 500 chars).';
    }
    const cleanLogoRaw = (form.logoUrl || '').trim();
    if (cleanLogoRaw && (!isValidSafeUrl(cleanLogoRaw) || cleanLogoRaw.length > 1000)) {
      nextErrors.logoUrl = 'Logo path must start with https://, http://, or / (max 1000 chars).';
    }
    const cleanFaviconRaw = (form.faviconUrl || '').trim();
    if (cleanFaviconRaw && (!isValidSafeUrl(cleanFaviconRaw) || cleanFaviconRaw.length > 1000)) {
      nextErrors.faviconUrl = 'Favicon path must start with https://, http://, or / (max 1000 chars).';
    }

    const tiktokUrl = validateSocial('tiktok', 'tiktokUrl', 'TikTok', form.tiktokUrl);
    const facebookUrl = validateSocial('facebook', 'facebookUrl', 'Facebook', form.facebookUrl);
    const xUrl = validateSocial('x', 'xUrl', 'X (Twitter)', form.xUrl);
    const linkedinUrl = validateSocial('linkedin', 'linkedinUrl', 'LinkedIn', form.linkedinUrl);
    const instagramUrl = validateSocial('instagram', 'instagramUrl', 'Instagram', form.instagramUrl);
    const youtubeUrl = validateSocial('youtube', 'youtubeUrl', 'YouTube', form.youtubeUrl);

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setSaveError(Object.values(nextErrors)[0]);
      return;
    }

    setSaving(true);
    try {
      const normalizedForm: SiteSettings = {
        ...form,
        businessName: cleanBusinessName,
        location: cleanLocation,
        email: cleanEmail,
        whatsappDisplay: cleanWhatsappDisplay,
        whatsappDigits: cleanDigits,
        googleMapsUrl: cleanMapsRaw || undefined,
        logoUrl: cleanLogoRaw || undefined,
        faviconUrl: cleanFaviconRaw || undefined,
        tiktokUrl,
        facebookUrl,
        xUrl,
        linkedinUrl,
        instagramUrl,
        youtubeUrl,
      };
      if (dirtyKeys.size === 0) {
        onNotify('No unsaved changes to save.');
        setSaving(false);
        return;
      }
      await saveSiteSettings(normalizedForm, 'General Settings', {
        changedKeys: Array.from(dirtyKeys),
      });
      setForm(normalizedForm);
      setDirty(false);
      setDirtyKeys(new Set());
      setFieldErrors({});
      await onReload();
      setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      onNotify('Saved and published settings, contact details, and social links.');
    } catch (err) {
      setSaveError(
        formatFirestoreErrorMessage(
          err,
          'Could not save settings. Your unsaved edits are preserved — please review and try again.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const socialFields: Array<{
    key: 'tiktokUrl' | 'facebookUrl' | 'xUrl' | 'linkedinUrl' | 'instagramUrl' | 'youtubeUrl';
    platform: 'tiktok' | 'facebook' | 'x' | 'linkedin' | 'instagram' | 'youtube';
    label: string;
    placeholder: string;
  }> = [
    { key: 'tiktokUrl', platform: 'tiktok', label: 'TikTok', placeholder: '@geniusdigital or https://tiktok.com/@...' },
    { key: 'facebookUrl', platform: 'facebook', label: 'Facebook', placeholder: 'geniusdigital or https://facebook.com/...' },
    { key: 'xUrl', platform: 'x', label: 'X (Twitter)', placeholder: '@geniusdigital or https://x.com/...' },
    { key: 'linkedinUrl', platform: 'linkedin', label: 'LinkedIn', placeholder: 'company/geniusdigital or https://linkedin.com/...' },
    { key: 'instagramUrl', platform: 'instagram', label: 'Instagram', placeholder: '@geniusdigital or https://instagram.com/...' },
    { key: 'youtubeUrl', platform: 'youtube', label: 'YouTube', placeholder: '@geniusdigital or https://youtube.com/@...' },
  ];

  const previewLogo = form.logoUrl?.trim() && isValidSafeUrl(form.logoUrl.trim())
    ? form.logoUrl.trim()
    : '/assets/aistudio/genius-logo-dark.png';
  const previewFavicon = form.faviconUrl?.trim() && isValidSafeUrl(form.faviconUrl.trim())
    ? form.faviconUrl.trim()
    : '/favicon.png';

  return (
    <form onSubmit={handleSave} noValidate className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-6 sm:p-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">General Website, Contact &amp; Social Settings</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-1">
            Single source of truth stored in <code className="text-[#008975] dark:text-[#00F6C5]">settings/site</code>. Saved changes sync live to the website header, footer, Contact page, quotations, and SEO metadata.
          </p>
        </div>
        {dirty && (
          <span className="inline-flex items-center self-start px-2.5 py-1 text-[11px] font-semibold rounded-md border border-amber-400/50 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 shrink-0">
            Unsaved changes
          </span>
        )}
      </div>

      {saveError && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/50 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm text-red-900 dark:text-red-100"
        >
          <p className="font-semibold">Settings could not be saved</p>
          <p className="text-xs text-red-800 dark:text-red-200 mt-0.5">{saveError}</p>
          <p className="text-[11px] text-red-700 dark:text-red-300/90 mt-1">Your unsaved edits are still in the form below.</p>
        </div>
      )}

      {savedAt && !saveError && (
        <div
          role="status"
          className="rounded-xl border border-[#00BFA5]/50 bg-[#F4F7FA]/70 dark:bg-[#091929]/70 px-4 py-3 text-xs text-[#008975] dark:text-[#00F6C5]"
        >
          Saved and published to Firestore at {savedAt}. Public pages now read these updated settings.
        </div>
      )}

      {/* Section 1: Business Identity & Brand Assets */}
      <div className="space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">1. Business Identity &amp; Brand Assets</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Business Name *</span>
            <input
              type="text"
              required
              maxLength={100}
              value={form.businessName}
              onChange={(e) => updateField('businessName', e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
            {fieldErrors.businessName && <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors.businessName}</span>}
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Tagline</span>
            <input
              type="text"
              maxLength={220}
              value={form.tagline}
              onChange={(e) => updateField('tagline', e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">About Overview</span>
            <textarea
              rows={3}
              maxLength={2000}
              value={form.aboutOverview}
              onChange={(e) => updateField('aboutOverview', e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Mission Statement</span>
            <textarea
              rows={2}
              maxLength={800}
              value={form.missionStatement}
              onChange={(e) => updateField('missionStatement', e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>

          <div className="space-y-2 bg-[#F4F7FA]/50 dark:bg-[#091929]/50 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Logo Reference URL (optional)</span>
              <img
                src={previewLogo}
                alt="Logo preview"
                className="h-7 w-auto max-w-[96px] object-contain rounded bg-white dark:bg-[#0F2532] px-1.5 py-0.5 border border-[#DCE5EE] dark:border-[#16404A]"
              />
            </div>
            <input
              type="text"
              maxLength={1000}
              value={form.logoUrl || ''}
              onChange={(e) => updateField('logoUrl', e.target.value)}
              placeholder="/assets/aistudio/genius-logo-dark.png or https://..."
              className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg font-mono"
            />
            {fieldErrors.logoUrl && <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors.logoUrl}</span>}
          </div>

          <div className="space-y-2 bg-[#F4F7FA]/50 dark:bg-[#091929]/50 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Favicon Reference URL (optional)</span>
              <img
                src={previewFavicon}
                alt="Favicon preview"
                className="h-7 w-7 object-contain rounded bg-white dark:bg-[#0F2532] p-0.5 border border-[#DCE5EE] dark:border-[#16404A]"
              />
            </div>
            <input
              type="text"
              maxLength={1000}
              value={form.faviconUrl || ''}
              onChange={(e) => updateField('faviconUrl', e.target.value)}
              placeholder="/favicon.png or https://..."
              className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg font-mono"
            />
            {fieldErrors.faviconUrl && <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors.faviconUrl}</span>}
          </div>
        </div>
      </div>

      {/* Section 2: Contact Information & Working Hours */}
      <div className="space-y-4 pt-6 border-t border-[#DCE5EE] dark:border-[#16404A]">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">2. Contact Information &amp; Location</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Contact Email *</span>
            <input
              type="email"
              required
              maxLength={160}
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
            {fieldErrors.email && <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors.email}</span>}
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Location *</span>
            <input
              type="text"
              required
              maxLength={140}
              value={form.location}
              onChange={(e) => updateField('location', e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
            {fieldErrors.location && <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors.location}</span>}
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">WhatsApp Display Number *</span>
            <input
              type="text"
              required
              maxLength={32}
              value={form.whatsappDisplay}
              onChange={(e) => updateField('whatsappDisplay', e.target.value)}
              placeholder="+254 790 774 787"
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
            {fieldErrors.whatsappDisplay && <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors.whatsappDisplay}</span>}
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">WhatsApp Digits Only (for wa.me) *</span>
            <input
              type="text"
              required
              maxLength={20}
              value={form.whatsappDigits}
              onChange={(e) => updateField('whatsappDigits', e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg font-mono"
            />
            {fieldErrors.whatsappDigits && <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors.whatsappDigits}</span>}
            {form.whatsappDigits && !fieldErrors.whatsappDigits && (
              <span className="block text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">
                {buildWhatsAppUrl(form.whatsappDigits, 'Hello Genius Digital')}
              </span>
            )}
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Primary Phone Number Display</span>
            <input
              type="text"
              maxLength={32}
              value={form.phoneDisplay || ''}
              onChange={(e) => updateField('phoneDisplay', e.target.value)}
              placeholder="+254790774787"
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Alternative Phone Number (optional)</span>
            <input
              type="text"
              maxLength={32}
              value={form.altPhoneDisplay || ''}
              onChange={(e) => updateField('altPhoneDisplay', e.target.value)}
              placeholder="Optional secondary line"
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Physical / Office Address (optional)</span>
            <input
              type="text"
              maxLength={240}
              value={form.physicalAddress || ''}
              onChange={(e) => updateField('physicalAddress', e.target.value)}
              placeholder="Building, street, or floor (leave blank if remote)"
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Working Hours (optional)</span>
            <input
              type="text"
              maxLength={200}
              value={form.workingHours || ''}
              onChange={(e) => updateField('workingHours', e.target.value)}
              placeholder="Mon–Sat, 8:00 AM – 6:00 PM EAT"
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Google Maps Link (optional)</span>
            <input
              type="url"
              maxLength={500}
              value={form.googleMapsUrl || ''}
              onChange={(e) => updateField('googleMapsUrl', e.target.value)}
              placeholder="https://maps.google.com/..."
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
            {fieldErrors.googleMapsUrl && <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors.googleMapsUrl}</span>}
          </label>
        </div>
      </div>

      {/* Section 3: Social Media Links */}
      <div className="space-y-4 pt-6 border-t border-[#DCE5EE] dark:border-[#16404A]">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
            3. Social Media Profile Links
          </h3>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            Enter a full profile URL (https://..., up to {MAX_SOCIAL_URL_LEN} characters) or an @handle. Saved links sync directly to the public website footer and Contact page.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {socialFields.map(({ key, platform, label, placeholder }) => {
            const rawVal = form[key] || '';
            const previewUrl = rawVal.trim() ? normalizeSocialUrl(platform, rawVal) : '';
            return (
              <label key={key} className="block space-y-1.5 bg-[#F4F7FA]/50 dark:bg-[#091929]/50 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3.5">
                <span className="flex items-center gap-2 text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5]">
                    <SocialIcon platform={platform} className="w-3.5 h-3.5" />
                  </span>
                  {label}
                </span>
                <input
                  type="text"
                  maxLength={MAX_SOCIAL_URL_LEN}
                  value={rawVal}
                  onChange={(e) => updateField(key, e.target.value)}
                  placeholder={placeholder}
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
                {fieldErrors[key] ? (
                  <span className="block text-[11px] text-red-700 dark:text-red-300">{fieldErrors[key]}</span>
                ) : previewUrl ? (
                  <span className="block text-[11px] text-[#008975] dark:text-[#00F6C5]/85 truncate" title={previewUrl}>
                    Resolves to: {previewUrl}
                  </span>
                ) : null}
              </label>
            );
          })}
        </div>
      </div>

      {/* Section 4: General, Quotation & Maintenance */}
      <div className="space-y-4 pt-6 border-t border-[#DCE5EE] dark:border-[#16404A]">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">4. General Configuration, Quotations &amp; Maintenance</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Tax Rate %</span>
            <input
              type="number"
              min={0}
              max={35}
              step={0.5}
              value={form.taxRatePct}
              onChange={(e) => updateField('taxRatePct', Number(e.target.value) || 0)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Quote Validity (days)</span>
            <input
              type="number"
              min={1}
              max={180}
              value={form.quoteValidityDays}
              onChange={(e) => updateField('quoteValidityDays', Number(e.target.value) || 30)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Data Retention (days)</span>
            <input
              type="number"
              min={7}
              max={3650}
              value={form.privacyRetentionDays}
              onChange={(e) => updateField('privacyRetentionDays', Number(e.target.value) || 365)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Document Prefix</span>
            <input
              type="text"
              maxLength={16}
              value={form.documentPrefix || ''}
              onChange={(e) => updateField('documentPrefix', e.target.value.toUpperCase())}
              placeholder="GD"
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg font-mono"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Footer Notice / Extra Information</span>
          <input
            type="text"
            maxLength={400}
            value={form.footerNote || ''}
            onChange={(e) => updateField('footerNote', e.target.value)}
            placeholder="Serving businesses and individuals across Nairobi and Kenya."
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Quotation PDF Terms &amp; Notes</span>
          <textarea
            rows={4}
            maxLength={2500}
            value={form.quoteTerms}
            onChange={(e) => updateField('quoteTerms', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F4F7FA]/50 dark:bg-[#091929]/50 border border-[#DCE5EE] dark:border-[#16404A] cursor-pointer">
            <input
              type="checkbox"
              checked={form.showPricingPublic !== false}
              onChange={(e) => updateField('showPricingPublic', e.target.checked)}
              className="mt-0.5 accent-[#00F6C5]"
            />
            <span className="space-y-0.5">
              <span className="block text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Show Public Pricing Packages</span>
              <span className="block text-[11px] text-[#475569] dark:text-[#AABBC7]">When off, the Pricing page operates in Quote-Only mode.</span>
            </span>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F4F7FA]/50 dark:bg-[#091929]/50 border border-[#DCE5EE] dark:border-[#16404A] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.maintenanceMode)}
              onChange={(e) => updateField('maintenanceMode', e.target.checked)}
              className="mt-0.5 accent-[#00F6C5]"
            />
            <span className="space-y-0.5">
              <span className="block text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Maintenance Notice Banner</span>
              <span className="block text-[11px] text-[#475569] dark:text-[#AABBC7]">Displays a maintenance notice on public pages without locking out /admin.</span>
            </span>
          </label>
        </div>

        {form.maintenanceMode && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Maintenance Notice Message</span>
            <input
              type="text"
              maxLength={400}
              value={form.maintenanceMessage || ''}
              onChange={(e) => updateField('maintenanceMessage', e.target.value)}
              placeholder="We are currently performing scheduled website updates. Enquiries remain open via WhatsApp and email."
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-amber-500/40 text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
        )}
      </div>

      {/* Section 5: SEO Defaults & Navigation Labels */}
      <div className="space-y-4 pt-6 border-t border-[#DCE5EE] dark:border-[#16404A]">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">5. SEO Defaults &amp; Navigation Labels</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">SEO Site Title</span>
            <input
              type="text"
              maxLength={120}
              value={form.metaTitle || ''}
              onChange={(e) => updateField('metaTitle', e.target.value)}
              placeholder="Genius Digital — Digital Solutions & Brand Design"
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">SEO Meta Description</span>
            <input
              type="text"
              maxLength={300}
              value={form.metaDescription || ''}
              onChange={(e) => updateField('metaDescription', e.target.value)}
              placeholder="Web development, brand design, data solutions and online cyber services in Kenya."
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          {([
            ['home', 'Home'],
            ['about', 'About'],
            ['services', 'Services'],
            ['portfolio', 'Portfolio'],
            ['pricing', 'Pricing'],
            ['blog', 'Blog'],
            ['contact', 'Contact'],
          ] as const).map(([key, fallback]) => (
            <label key={key} className="block space-y-1">
              <span className="text-[11px] text-[#475569] dark:text-[#AABBC7] capitalize">{fallback}</span>
              <input
                type="text"
                maxLength={32}
                value={form.navLabels?.[key] || ''}
                onChange={(e) =>
                  updateField('navLabels', { ...(form.navLabels || {}), [key]: e.target.value })
                }
                placeholder={fallback}
                className="w-full px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold gd-admin-btn-primary rounded-lg cursor-pointer disabled:opacity-60"
        >
          <Check className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={handleCancel}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium gd-btn-secondary rounded-lg cursor-pointer disabled:opacity-40"
        >
          Cancel / Revert
        </button>
      </div>
    </form>
  );
}

export function AuditAndAdminsPanel({
  auditLogs,
  admins,
  isOwner,
  currentUserUid,
  viewMode = 'all',
  onReload,
  onNotify,
}: {
  auditLogs: AuditLogRecord[];
  admins: AdminMemberRecord[];
  isOwner: boolean;
  currentUserUid?: string;
  viewMode?: 'all' | 'accounts' | 'audit';
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AdminRole>('editor');
  const [permissions, setPermissions] = useState<string[]>(ADMIN_DEFAULT_PERMISSIONS_BY_ROLE.editor);
  const [savingAdd, setSavingAdd] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [roleError, setRoleError] = useState('');
  const [editingMember, setEditingMember] = useState<AdminMemberRecord | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'delete'; member: AdminMemberRecord }
    | { kind: 'deactivate'; member: AdminMemberRecord }
    | null
  >(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Audit trail filter state
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActorFilter, setAuditActorFilter] = useState('all');
  const [auditActionFilter, setAuditActionFilter] = useState('all');
  const [auditModuleFilter, setAuditModuleFilter] = useState('all');
  const [auditDateFrom, setAuditDateFrom] = useState('');
  const [auditDateTo, setAuditDateTo] = useState('');

  const safeAdmins = useMemo(() => (Array.isArray(admins) ? admins : []), [admins]);
  const safeAuditLogs = useMemo(() => (Array.isArray(auditLogs) ? auditLogs : []), [auditLogs]);

  const safeText = (val: unknown, fallback = ''): string => {
    if (typeof val === 'string') return val;
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);
    return fallback;
  };
  const safeEmailLower = (val: unknown): string =>
    typeof val === 'string' ? val.trim().toLowerCase() : '';
  const safePermissions = (val: unknown): string[] =>
    Array.isArray(val) ? val.filter((item): item is string => typeof item === 'string') : [];
  const isSuperRole = isSuperAdminRole;
  const formatRoleLabel = (r: unknown): string => {
    if (typeof r !== 'string' || !r.trim()) return 'Staff';
    return ADMIN_ROLE_LABELS[r as AdminRole] || r.replace(/_/g, ' ');
  };

  const missingOwnerEmails = useMemo(
    () =>
      OWNER_EMAILS.filter(
        (oe) => !safeAdmins.some((m) => safeEmailLower(m?.email) === oe.toLowerCase()),
      ),
    [safeAdmins],
  );

  const activeSuperAdminCount = useMemo(() => {
    const missingOwners = OWNER_EMAILS.filter(
      (ownerEmail) =>
        !safeAdmins.some(
          (m) =>
            safeEmailLower(m?.email) === ownerEmail.toLowerCase() &&
            m?.active !== false &&
            isSuperRole(m?.role),
        ),
    ).length;
    const listSuperCount = safeAdmins.filter(
      (m) => m?.active !== false && isSuperRole(m?.role),
    ).length;
    return listSuperCount + missingOwners;
  }, [safeAdmins]);

  const togglePerm = (list: string[], key: string): string[] => {
    const normalized = safePermissions(list);
    return normalized.includes(key)
      ? normalized.filter((k) => k !== key)
      : [...normalized, key];
  };

  const handleRoleSelectChange = (nextRole: AdminRole) => {
    setRole(nextRole);
    setPermissions(ADMIN_DEFAULT_PERMISSIONS_BY_ROLE[nextRole] || []);
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoleError('');
    const cleanUid = uid.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanUid || !cleanEmail) {
      setRoleError('Firebase User UID and email address are required.');
      return;
    }
    if (safeAdmins.some((m) => m?.id === cleanUid || safeText(m?.uid) === cleanUid)) {
      setRoleError(`An administrator record with UID "${cleanUid}" already exists. Use Edit Access to update their role.`);
      return;
    }
    if (safeAdmins.some((m) => safeEmailLower(m?.email) === cleanEmail)) {
      setRoleError(`An administrator account for "${email.trim()}" already exists. Edit the existing record instead of creating a duplicate.`);
      return;
    }
    setSavingAdd(true);
    try {
      await addAdminMember({
        uid,
        email,
        displayName: displayName || email,
        role,
        active: true,
        permissions: isSuperRole(role) ? ALL_ADMIN_MODULE_KEYS : permissions,
      });
      setUid('');
      setEmail('');
      setDisplayName('');
      setRole('editor');
      setPermissions(ADMIN_DEFAULT_PERMISSIONS_BY_ROLE.editor);
      await onReload();
      onNotify(`Added ${ADMIN_ROLE_LABELS[role]} account for ${email.trim()}.`);
    } catch (err) {
      setRoleError(formatFirestoreErrorMessage(err, 'Could not add admin user.'));
    } finally {
      setSavingAdd(false);
    }
  };

  const handleSaveMemberPerms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setRoleError('');

    const original = safeAdmins.find((m) => m.id === editingMember.id);
    const isEditingProtectedOwner = isProtectedOwnerMember({
      id: editingMember.id,
      uid: editingMember.uid,
      email: original?.email || editingMember.email,
    });
    const wasActiveSuper = Boolean(original && original.active !== false && isSuperRole(original.role));
    const willBeActiveSuper = editingMember.active !== false && isSuperRole(editingMember.role);

    if (isEditingProtectedOwner && !isSuperRole(editingMember.role)) {
      setRoleError('Protected website owner accounts cannot be demoted below Owner / Super Administrator.');
      return;
    }
    if (isEditingProtectedOwner && editingMember.active === false) {
      setRoleError('Protected website owner accounts cannot be deactivated.');
      return;
    }
    if (wasActiveSuper && !willBeActiveSuper && activeSuperAdminCount <= 1) {
      setRoleError('Cannot demote or deactivate the last active Super Administrator.');
      return;
    }
    if (editingMember.id === currentUserUid && original && editingMember.role !== original.role) {
      setRoleError('You cannot change your own administrator role.');
      return;
    }
    if (editingMember.id === currentUserUid && !willBeActiveSuper) {
      setRoleError('You cannot deactivate or remove Super Administrator access from your own active account.');
      return;
    }

    setSavingEdit(true);
    try {
      await updateAdminMember({
        uid: editingMember.id,
        displayName: safeText(editingMember.displayName, safeText(editingMember.email, editingMember.id)),
        role: editingMember.role,
        active: editingMember.active !== false,
        permissions: getEffectiveMemberPermissions({
          role: editingMember.role,
          permissions: safePermissions(editingMember.permissions),
        }),
      });
      const updatedName = safeText(editingMember.displayName, safeText(editingMember.email, editingMember.id));
      setEditingMember(null);
      await onReload();
      onNotify(`Updated access for ${updatedName}.`);
    } catch (err) {
      setRoleError(formatFirestoreErrorMessage(err, 'Could not update member permissions.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setRoleError('');
    setActionBusy(true);
    try {
      const { member, kind } = confirmAction;
      if (kind === 'delete') {
        await removeAdminMember(member.id, member.email);
        onNotify(`Removed admin account ${member.email}.`);
      } else {
        await updateAdminMember({
          uid: member.id,
          displayName: safeText(member.displayName, safeText(member.email, member.id)),
          role: member.role,
          permissions: safePermissions(member.permissions),
          active: false,
        });
        onNotify(`Deactivated admin account ${safeText(member.email, member.id)}.`);
      }
      setConfirmAction(null);
      await onReload();
    } catch (err) {
      setRoleError(formatFirestoreErrorMessage(err, 'Could not complete the requested account action.'));
      setConfirmAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  const handleReactivate = async (member: AdminMemberRecord) => {
    setRoleError('');
    try {
      await updateAdminMember({
        uid: member.id,
        displayName: safeText(member.displayName, safeText(member.email, member.id)),
        role: member.role,
        permissions: safePermissions(member.permissions),
        active: true,
      });
      await onReload();
      onNotify(`Reactivated admin account ${safeText(member.email, member.id)}.`);
    } catch (err) {
      setRoleError(formatFirestoreErrorMessage(err, 'Could not reactivate admin account.'));
    }
  };

  const activeCount = safeAdmins.filter((m) => m?.active !== false).length;
  const inactiveCount = safeAdmins.length - activeCount;

  const auditActors = useMemo(() => {
    const set = new Set<string>();
    for (const log of safeAuditLogs) {
      const a = safeText(log?.actorEmail).trim();
      if (a) set.add(a);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [safeAuditLogs]);

  const auditActions = useMemo(() => {
    const set = new Set<string>();
    for (const log of safeAuditLogs) {
      const a = safeText(log?.action).trim();
      if (a) set.add(a);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [safeAuditLogs]);

  const auditModules = useMemo(() => {
    const set = new Set<string>();
    for (const log of safeAuditLogs) {
      const m = safeText(log?.entityType).trim();
      if (m) set.add(m);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [safeAuditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const fromTime = auditDateFrom ? new Date(`${auditDateFrom}T00:00:00`).getTime() : null;
    const toTime = auditDateTo ? new Date(`${auditDateTo}T23:59:59.999`).getTime() : null;

    return safeAuditLogs.filter((log) => {
      const actor = safeText(log?.actorEmail, 'Unknown user');
      const action = safeText(log?.action, 'action');
      const entityType = safeText(log?.entityType);
      const entityId = safeText(log?.entityId);
      const summary = safeText(log?.summary, 'Activity logged');

      if (auditActorFilter !== 'all' && actor !== auditActorFilter) return false;
      if (auditActionFilter !== 'all' && action !== auditActionFilter) return false;
      if (auditModuleFilter !== 'all' && entityType !== auditModuleFilter) return false;

      if (fromTime !== null || toTime !== null) {
        const rawDate = typeof log?.createdAt === 'string' ? log.createdAt : '';
        const logTime = rawDate ? new Date(rawDate).getTime() : NaN;
        if (Number.isNaN(logTime)) return false;
        if (fromTime !== null && logTime < fromTime) return false;
        if (toTime !== null && logTime > toTime) return false;
      }

      if (q) {
        const haystack = `${summary} ${actor} ${action} ${entityType} ${entityId}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [safeAuditLogs, auditSearch, auditActorFilter, auditActionFilter, auditModuleFilter, auditDateFrom, auditDateTo]);

  const hasAuditFilters = Boolean(
    auditSearch.trim() ||
      auditActorFilter !== 'all' ||
      auditActionFilter !== 'all' ||
      auditModuleFilter !== 'all' ||
      auditDateFrom ||
      auditDateTo,
  );

  const clearAuditFilters = () => {
    setAuditSearch('');
    setAuditActorFilter('all');
    setAuditActionFilter('all');
    setAuditModuleFilter('all');
    setAuditDateFrom('');
    setAuditDateTo('');
  };

  const showAccountsSection = viewMode === 'all' || viewMode === 'accounts';
  const showAuditSection = viewMode === 'all' || viewMode === 'audit';

  return (
    <div className="space-y-10">
      {showAccountsSection && (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Admin Users, Roles &amp; Permissions</h2>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
              Access rules are enforced server-side in Firestore Security Rules. Passwords, keys, and tokens are never stored or exposed here.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-md border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA]">
              Total: <strong className="tabular-nums">{safeAdmins.length + missingOwnerEmails.length}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md border border-[#00BFA5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5]">
              Active: <strong className="tabular-nums">{activeCount + missingOwnerEmails.length}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7]">
              Super Admins: <strong className="tabular-nums">{activeSuperAdminCount}</strong>
            </span>
            {inactiveCount > 0 && (
              <span className="px-2.5 py-1 rounded-md border border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200">
                Inactive: <strong className="tabular-nums">{inactiveCount}</strong>
              </span>
            )}
          </div>
        </div>

        {roleError && (
          <div role="alert" className="rounded-xl border border-red-500/50 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-xs text-red-900 dark:text-red-100">
            {roleError}
          </div>
        )}

        {!isOwner && (
          <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] px-4 py-3 text-xs text-[#475569] dark:text-[#AABBC7]">
            Read-only view: Only an active Super Administrator can create, modify, deactivate, or remove admin accounts and role assignments.
          </div>
        )}

        {isOwner && (
          <form
            onSubmit={handleAddAdmin}
            className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Firebase User UID *</span>
                <input
                  type="text"
                  required
                  value={uid}
                  onChange={(e) => setUid(e.target.value)}
                  placeholder="Exact UID from Firebase Auth"
                  className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Email *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@company.com"
                  className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Display Name</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Role</span>
                <select
                  value={role}
                  onChange={(e) => handleRoleSelectChange(e.target.value as AdminRole)}
                  className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                >
                  {ADMIN_ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                disabled={savingAdd}
                className="py-2 px-4 text-xs font-semibold gd-admin-btn-primary rounded-lg cursor-pointer disabled:opacity-60"
              >
                {savingAdd ? 'Adding...' : 'Add Admin User'}
              </button>
            </div>
            <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
              {ADMIN_ROLE_OPTIONS.find((opt) => opt.value === role)?.description}
            </p>
            <div className="pt-3 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-2.5">
              {isSuperRole(role) ? (
                <div className="rounded-lg bg-[#F4F7FA]/70 dark:bg-[#091929]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">{SUPER_ADMIN_ACCESS_LABEL}</span>
                  <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                    Automatic and read-only — all {ADMIN_PERMISSION_MODULES.length} modules are enabled.
                  </span>
                </div>
              ) : (
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">Assigned Module Permissions</p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
                {ADMIN_PERMISSION_MODULES.map((mod) => {
                  const isSuperSelection = isSuperRole(role);
                  const checked = getEffectiveMemberPermissions({ role, permissions }).includes(mod.key);
                  return (
                    <label
                      key={mod.key}
                      className={`flex items-center gap-1.5 text-xs ${
                        isSuperSelection ? 'text-[#091929] dark:text-[#F4F7FA]/85 cursor-not-allowed' : 'text-[#475569] dark:text-[#AABBC7] cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isSuperSelection}
                        readOnly={isSuperSelection}
                        onChange={() => {
                          if (isSuperSelection) return;
                          setPermissions((p) => togglePerm(p, mod.key));
                        }}
                        className="accent-[#00F6C5] disabled:opacity-90"
                      />
                      <span>{mod.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
          {missingOwnerEmails.map((ownerEmail) => (
            <div key={ownerEmail} className="p-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">Permanent Website Owner</p>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  {ownerEmail} · Owner · {PERMANENT_OWNER_ACCESS_LABEL}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 text-[11px] font-medium rounded border border-[#00BFA5]/50 text-[#008975] dark:text-[#00F6C5]">
                  Protected Owner
                </span>
                <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5]">
                  {PERMANENT_OWNER_ACCESS_LABEL}
                </span>
              </div>
            </div>
          ))}
          {safeAdmins.map((m, idx) => {
            const memberId = safeText(m?.id, `admin-${idx}`);
            const memberEmail = safeText(m?.email, memberId);
            const memberDisplayName = safeText(m?.displayName, memberEmail);
            const memberPermissions = safePermissions(m?.permissions);
            const isProtectedOwner = isProtectedOwnerMember({
              id: memberId,
              uid: safeText(m?.uid, memberId),
              email: memberEmail,
            });
            const isActive = isProtectedOwner ? true : m?.active !== false;
            const isSuper = isProtectedOwner || isSuperRole(m?.role);
            const isSelf = Boolean(currentUserUid && memberId === currentUserUid);
            const isLastActiveSuper = isActive && isSuper && activeSuperAdminCount <= 1;
            const accessSummary = resolveMemberAccessSummary(
              {
                role: m?.role,
                active: isActive,
                permissions: memberPermissions,
              },
              { isPermanentOwner: isProtectedOwner },
            );
            return (
              <div key={memberId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`font-medium ${isActive ? 'text-[#091929] dark:text-[#F4F7FA]' : 'text-[#475569] dark:text-[#AABBC7] line-through'}`}>
                      {memberDisplayName}
                    </p>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                        isActive
                          ? 'border-[#00BFA5]/50 text-[#008975] dark:text-[#00F6C5] bg-[#F4F7FA]/60 dark:bg-[#091929]/60'
                          : 'border-amber-500/40 text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40'
                      }`}
                    >
                      {isProtectedOwner ? 'Protected Owner' : isActive ? 'Active' : 'Inactive'}
                    </span>
                    {isSuper && isActive && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5]">
                        {isProtectedOwner ? PERMANENT_OWNER_ACCESS_LABEL : SUPER_ADMIN_ACCESS_LABEL}
                      </span>
                    )}
                    {isSelf && (
                      <span className="text-[10px] text-[#475569] dark:text-[#AABBC7]">(You)</span>
                    )}
                  </div>
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5 truncate">
                    {memberEmail} · {isProtectedOwner ? 'Owner (Permanent)' : formatRoleLabel(m?.role)} · {accessSummary}
                  </p>
                  <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]/75 mt-1 tabular-nums">
                    UID: <span className="font-mono">{memberId}</span>
                    {typeof m?.createdAt === 'string' && m.createdAt ? ` · Added: ${formatDateTime(m.createdAt)}` : ''}
                    {typeof m?.updatedAt === 'string' && m.updatedAt ? ` · Last record update: ${formatDateTime(m.updatedAt)}` : ''}
                  </p>
                </div>
                {isOwner && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRoleError('');
                        const resolvedRole = (
                          isProtectedOwner
                            ? 'owner'
                            : typeof m?.role === 'string' && m.role in ADMIN_ROLE_LABELS
                              ? m.role
                              : 'staff'
                        ) as AdminRole;
                        setEditingMember({
                          ...m,
                          id: memberId,
                          email: memberEmail,
                          displayName: memberDisplayName,
                          role: resolvedRole,
                          active: isActive,
                          permissions: getEffectiveMemberPermissions(
                            {
                              role: resolvedRole,
                              permissions: memberPermissions,
                            },
                            { isPermanentOwner: isProtectedOwner },
                          ),
                        });
                      }}
                      className="px-3 py-1 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                    >
                      Edit Access
                    </button>
                    {isActive ? (
                      <button
                        type="button"
                        disabled={isProtectedOwner || isSelf || isLastActiveSuper}
                        title={
                          isProtectedOwner
                            ? 'Permanent website owner accounts cannot be deactivated'
                            : isSelf
                              ? 'You cannot deactivate your own active account'
                              : isLastActiveSuper
                                ? 'Cannot deactivate the last active Super Administrator'
                                : `Deactivate ${memberEmail}`
                        }
                        onClick={() => setConfirmAction({ kind: 'deactivate', member: m })}
                        className="px-3 py-1 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-amber-800 dark:text-amber-200 hover:border-amber-400/60 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Deactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleReactivate(m)}
                        className="px-3 py-1 text-xs rounded-lg border border-[#00BFA5]/50 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/10 cursor-pointer"
                      >
                        Activate
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isProtectedOwner || isSelf || isLastActiveSuper}
                      title={
                        isProtectedOwner
                          ? 'Permanent website owner accounts cannot be removed'
                          : isSelf
                            ? 'You cannot remove your own active account'
                            : isLastActiveSuper
                              ? 'Cannot remove the last active Super Administrator'
                              : `Remove ${memberEmail}`
                      }
                      onClick={() => setConfirmAction({ kind: 'delete', member: m })}
                      className="text-[#475569] dark:text-[#AABBC7] hover:text-red-300 p-1.5 rounded-md cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      aria-label={`Remove ${memberEmail}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {editingMember && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
            <form onSubmit={handleSaveMemberPerms} className="w-full max-w-xl rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">Edit Access: {editingMember.displayName}</h3>
                <button type="button" onClick={() => setEditingMember(null)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Display Name</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editingMember.displayName}
                  onChange={(e) => setEditingMember({ ...editingMember, displayName: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              {(() => {
                const isEditingProtectedOwner = isProtectedOwnerMember({
                  id: editingMember.id,
                  uid: editingMember.uid,
                  email: editingMember.email,
                });
                const isEditingSuper = isEditingProtectedOwner || isSuperRole(editingMember.role);
                const lockIdentityControls =
                  isEditingProtectedOwner || Boolean(currentUserUid && editingMember.id === currentUserUid);
                const effectiveEditingPermissions = getEffectiveMemberPermissions(
                  {
                    role: editingMember.role,
                    permissions: safePermissions(editingMember.permissions),
                  },
                  { isPermanentOwner: isEditingProtectedOwner },
                );
                const checkedCount = ADMIN_PERMISSION_MODULES.filter((mod) =>
                  effectiveEditingPermissions.includes(mod.key),
                ).length;
                return (
                  <>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Assigned Role</span>
                      <select
                        value={isEditingProtectedOwner ? 'owner' : editingMember.role}
                        disabled={lockIdentityControls}
                        onChange={(e) => {
                          const nextRole = e.target.value as AdminRole;
                          setEditingMember({
                            ...editingMember,
                            role: nextRole,
                            permissions:
                              isSuperRole(nextRole)
                                ? ALL_ADMIN_MODULE_KEYS
                                : safePermissions(editingMember.permissions).length > 0
                                  ? safePermissions(editingMember.permissions)
                                  : ADMIN_DEFAULT_PERMISSIONS_BY_ROLE[nextRole] || [],
                          });
                        }}
                        className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {ADMIN_ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {isEditingProtectedOwner ? (
                        <p className="text-[11px] text-[#008975] dark:text-[#00F6C5]">
                          Permanent website owner role is protected in Firestore Security Rules and cannot be downgraded.
                        </p>
                      ) : currentUserUid && editingMember.id === currentUserUid ? (
                        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">You cannot change your own role.</p>
                      ) : null}
                    </label>
                    <label className="flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isEditingProtectedOwner ? true : editingMember.active !== false}
                        disabled={lockIdentityControls}
                        onChange={(e) => setEditingMember({ ...editingMember, active: e.target.checked })}
                        className="accent-[#00F6C5]"
                      />
                      <span>
                        {isEditingProtectedOwner
                          ? 'Protected owner account (permanently active)'
                          : 'Account active (unchecking revokes backend access immediately)'}
                      </span>
                    </label>
                    <div className="space-y-2.5 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
                      {isEditingSuper ? (
                        <div className="space-y-1 rounded-lg bg-[#F4F7FA]/70 dark:bg-[#091929]/70 px-3.5 py-2.5">
                          <p className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">
                            {isEditingProtectedOwner ? PERMANENT_OWNER_ACCESS_LABEL : SUPER_ADMIN_ACCESS_LABEL}
                          </p>
                          <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                            {isEditingProtectedOwner
                              ? `Permanent owner privileges are enforced independently of editable admin records across all ${ADMIN_PERMISSION_MODULES.length} modules. Controls are read-only.`
                              : `Super Administrators automatically receive access to all ${ADMIN_PERMISSION_MODULES.length} modules even if stored permissions are empty or incomplete. Controls are read-only.`}
                          </p>
                        </div>
                      ) : (
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
                          Module Permissions
                        </p>
                        <span className="text-[11px] text-[#475569] dark:text-[#AABBC7] tabular-nums">
                          {checkedCount} of {ADMIN_PERMISSION_MODULES.length} assigned
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {ADMIN_PERMISSION_MODULES.map((mod) => (
                        <label
                          key={mod.key}
                          className={`flex items-center gap-1.5 text-xs ${
                            isEditingSuper ? 'text-[#091929] dark:text-[#F4F7FA]/85 cursor-not-allowed' : 'text-[#475569] dark:text-[#AABBC7] cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={effectiveEditingPermissions.includes(mod.key)}
                            disabled={isEditingSuper}
                            readOnly={isEditingSuper}
                            onChange={() => {
                              if (isEditingSuper) return;
                              setEditingMember({
                                ...editingMember,
                                permissions: togglePerm(safePermissions(editingMember.permissions), mod.key),
                              });
                            }}
                            className="accent-[#00F6C5] disabled:opacity-90"
                          />
                          <span>{mod.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  </>
                );
              })()}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingMember(null)} className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={savingEdit} className="px-4 py-2 text-sm gd-btn-primary cursor-pointer disabled:opacity-60">
                  {savingEdit ? 'Saving...' : 'Save Access'}
                </button>
              </div>
            </form>
          </div>
        )}

        {confirmAction && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4">
              <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
                {confirmAction.kind === 'delete' ? 'Remove Admin Account?' : 'Deactivate Admin Account?'}
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">
                {confirmAction.kind === 'delete'
                  ? `Are you sure you want to permanently remove "${confirmAction.member.displayName}" (${confirmAction.member.email})? They will immediately lose all admin portal and Firestore write access.`
                  : `Deactivating "${confirmAction.member.displayName}" (${confirmAction.member.email}) immediately blocks their access without deleting their record. You can reactivate them later.`}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setConfirmAction(null)}
                  className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void executeConfirmedAction()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-500 text-white cursor-pointer disabled:opacity-60"
                >
                  {actionBusy
                    ? 'Processing...'
                    : confirmAction.kind === 'delete'
                      ? 'Confirm Remove'
                      : 'Confirm Deactivate'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {showAuditSection && (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA]">Audit Trail</h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              Immutable activity log recording settings, role, account, and content changes.
            </p>
          </div>
          <span className="text-xs text-[#475569] dark:text-[#AABBC7] tabular-nums">
            Showing <strong className="text-[#091929] dark:text-[#F4F7FA]">{filteredAuditLogs.length}</strong> of{' '}
            <strong className="text-[#091929] dark:text-[#F4F7FA]">{safeAuditLogs.length}</strong> events
          </span>
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label className="block space-y-1 lg:col-span-2">
              <span className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">Search Logs</span>
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Summary, email, action, or record ID..."
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg placeholder:text-[#AABBC7]/50"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">Administrator</span>
              <select
                value={auditActorFilter}
                onChange={(e) => setAuditActorFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="all">All Administrators</option>
                {auditActors.map((actor) => (
                  <option key={actor} value={actor}>
                    {actor}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">Action</span>
              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="all">All Actions</option>
                {auditActions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">Module / Record</span>
              <select
                value={auditModuleFilter}
                onChange={(e) => setAuditModuleFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              >
                <option value="all">All Modules</option>
                {auditModules.map((mod) => (
                  <option key={mod} value={mod}>
                    {mod}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-end gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">From Date</span>
                <input
                  type="date"
                  value={auditDateFrom}
                  onChange={(e) => setAuditDateFrom(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">To Date</span>
                <input
                  type="date"
                  value={auditDateTo}
                  onChange={(e) => setAuditDateTo(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
            </div>
            {hasAuditFilters && (
              <button
                type="button"
                onClick={clearAuditFilters}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
          {filteredAuditLogs.length === 0 ? (
            <p className="py-8 px-5 text-center text-sm text-[#475569] dark:text-[#AABBC7]">
              {safeAuditLogs.length === 0
                ? 'No admin activity logged yet.'
                : 'No audit log entries match the selected filters.'}
            </p>
          ) : (
            filteredAuditLogs.map((log, idx) => {
              const actorEmail = safeText(log?.actorEmail, 'Unknown user');
              const actorEmailLower = safeEmailLower(actorEmail);
              const actorMember =
                safeAdmins.find((m) => m?.id === log?.actorUid) ??
                safeAdmins.find((m) => safeEmailLower(m?.email) === actorEmailLower);
              const actorIsSuper =
                OWNER_EMAILS.some((oe) => oe.toLowerCase() === actorEmailLower) ||
                Boolean(actorMember && isSuperRole(actorMember?.role));
              const entityType = safeText(log?.entityType);
              const entityId = safeText(log?.entityId);
              return (
                <div key={safeText(log?.id, `audit-${idx}`)} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{safeText(log?.summary, 'Activity logged')}</p>
                      {actorIsSuper && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5]">
                          Super Administrator
                        </span>
                      )}
                    </div>
                    <p className="text-[#475569] dark:text-[#AABBC7] mt-0.5">
                      {actorEmail} · {safeText(log?.action, 'action')}
                      {entityType ? ` · ${entityType}${entityId ? `/${entityId}` : ''}` : ''}
                    </p>
                  </div>
                  <span className="text-[#475569] dark:text-[#AABBC7] tabular-nums shrink-0">
                    {formatDateTime(typeof log?.createdAt === 'string' ? log.createdAt : undefined)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
      )}
    </div>
  );
}
