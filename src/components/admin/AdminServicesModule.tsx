import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  SERVICE_CATEGORIES,
  SERVICE_PRICING_TYPES,
  SERVICE_PUBLICATION_STATUSES,
  type MediaAssetRecord,
  type PortalProjectRecord,
  type QuoteRecord,
  type ServiceCategoryRecord,
  type ServiceItem,
  type ServicePricingType,
  type ServicePublicationStatus,
} from '../../types/models';
import { DEFAULT_SERVICES, getServiceImage } from '../../data/defaults';
import { resolveCanonicalServiceCategory } from '../../lib/serviceCategoryOrder';
import {
  formatDate,
  formatServicePriceLabel,
  isValidSafeUrl,
  slugifyId,
} from '../../lib/format';
import { MAX_MEDIA_URL_LEN, uploadInlineMediaAsset } from '../../lib/cmsRepository';
import {
  deleteServiceItem,
  saveServiceItem,
  syncMissingServicesToFirestore,
} from '../../lib/repository';
import {
  bulkUpdateServices,
  deleteServiceCategory,
  fetchAdminServiceCategories,
  findServiceReferences,
  getEffectiveServiceStatus,
  initializeDefaultServiceCategories,
  reassignServicesCategory,
  saveServiceCategory,
} from '../../lib/servicesRepository';
import { MediaPickerModal } from './AdminCmsPanels';
import { CmsImage } from '../CmsImage';
import {
  buildAutoServiceSeoDefaults,
  generateAndUploadServiceOgImage,
  getFallbackOgPreviewUrl,
  shouldAutoGenerateOgPreview,
} from '../../lib/serviceOgGenerator';
import { getServiceOgImageUrl, hasStaticOgCard } from '../../lib/share';

interface AdminServicesModuleProps {
  services: ServiceItem[];
  mediaAssets?: MediaAssetRecord[];
  quotes?: QuoteRecord[];
  projects?: PortalProjectRecord[];
  initialCategory?: string | null;
  autoOpenNewTrigger?: number;
  onClearInitialCategory?: () => void;
  onAssetsChanged?: () => Promise<void>;
  onCategoriesUpdated?: () => Promise<void>;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type SortKey = 'sortOrder' | 'titleAsc' | 'priceAsc' | 'priceDesc' | 'updatedDesc';
type StatusFilter = 'all' | ServicePublicationStatus | 'featured';
type SubTab = 'services' | 'categories';

type BulkPendingAction =
  | { type: 'status'; status: ServicePublicationStatus; label: string }
  | { type: 'category'; category: string; label: string };

function emptyServiceDraft(defaultCategory: string, nextOrder: number): ServiceItem {
  return {
    id: '',
    title: '',
    slug: '',
    category: defaultCategory || SERVICE_CATEGORIES[0],
    shortSummary: '',
    description: '',
    deliverables: [],
    processNote: '',
    startingPriceKes: 0,
    unitLabel: '',
    scopeNote: '',
    pricingType: 'Starting From',
    quoteOnly: false,
    currency: 'KES',
    showPricePublic: true,
    pricingNotes: '',
    tags: [],
    publicationStatus: 'draft',
    seoTitle: '',
    metaDescription: '',
    ogImageUrl: '',
    imageUrl: '',
    galleryUrls: [],
    featuredOnHome: false,
    archived: false,
    sortOrder: nextOrder,
    active: false,
  };
}

function emptyCategoryDraft(nextOrder: number): ServiceCategoryRecord {
  return {
    id: '',
    name: '',
    slug: '',
    description: '',
    imageUrl: '',
    sortOrder: nextOrder,
    published: true,
    archived: false,
  };
}

function statusBadgeClasses(status: ServicePublicationStatus): string {
  switch (status) {
    case 'published':
      return 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border-[#008975]/40 dark:border-[#00F6C5]/40';
    case 'draft':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/40';
    case 'unpublished':
      return 'bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] border-[#DCE5EE] dark:border-[#16404A]';
    case 'archived':
      return 'bg-red-500/10 text-red-800 dark:text-red-200 border-red-400/35';
  }
}

function statusLabel(status: ServicePublicationStatus): string {
  switch (status) {
    case 'published':
      return 'Published';
    case 'draft':
      return 'Draft';
    case 'unpublished':
      return 'Unpublished';
    case 'archived':
      return 'Archived';
  }
}

export function AdminServicesModule({
  services,
  mediaAssets = [],
  quotes = [],
  projects = [],
  initialCategory = null,
  autoOpenNewTrigger = 0,
  onClearInitialCategory,
  onAssetsChanged,
  onCategoriesUpdated,
  onReload,
  onNotify,
}: AdminServicesModuleProps) {
  const [subTab, setSubTab] = useState<SubTab>('services');

  // Categories state
  const [categories, setCategories] = useState<ServiceCategoryRecord[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState('');
  const [initializingCats, setInitializingCats] = useState(false);
  const [editingCat, setEditingCat] = useState<ServiceCategoryRecord | null>(null);
  const [isNewCat, setIsNewCat] = useState(false);
  const [catSlugTouched, setCatSlugTouched] = useState(false);
  const [catSaving, setCatSaving] = useState(false);
  const [catFormError, setCatFormError] = useState('');
  const [catBusyId, setCatBusyId] = useState<string | null>(null);
  const [deleteCatTarget, setDeleteCatTarget] = useState<ServiceCategoryRecord | null>(null);
  const [reassignTargetName, setReassignTargetName] = useState('');
  const [reassigning, setReassigning] = useState(false);
  const [deletingCat, setDeletingCat] = useState(false);

  // Services table controls
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(initialCategory || 'All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('sortOrder');
  const [pageSize, setPageSize] = useState<number>(20);
  const [page, setPage] = useState(1);
  const [showUnsynced, setShowUnsynced] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Multi-select & bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCategory, setBulkCategory] = useState('');
  const [bulkPending, setBulkPending] = useState<BulkPendingAction | null>(null);
  const [bulkRunning, setBulkRunning] = useState(false);

  // Service create / edit modal
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [isNewService, setIsNewService] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [deliverablesText, setDeliverablesText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [primaryPreviewFailed, setPrimaryPreviewFailed] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState<'primary' | 'gallery' | 'og' | null>(null);
  const [savingService, setSavingService] = useState(false);
  const [formError, setFormError] = useState('');
  const [generatingOg, setGeneratingOg] = useState(false);
  const [ogStatusNote, setOgStatusNote] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [failedOgTarget, setFailedOgTarget] = useState<{
    service: ServiceItem;
    error: string;
    fallbackUrl: string;
  } | null>(null);
  const [retryingOg, setRetryingOg] = useState(false);

  // Shared media picker modal
  const [pickerTarget, setPickerTarget] = useState<null | 'primary' | 'gallery' | 'og' | 'category'>(null);

  // Safe delete modal
  const [deleteTarget, setDeleteTarget] = useState<ServiceItem | null>(null);
  const [deletingService, setDeletingService] = useState(false);

  const primaryFileRef = useRef<HTMLInputElement | null>(null);
  const galleryFileRef = useRef<HTMLInputElement | null>(null);
  const ogFileRef = useRef<HTMLInputElement | null>(null);
  const lastTriggerRef = useRef(0);

  const loadCategories = useCallback(async (silent = false) => {
    if (!silent) setCategoriesLoading(true);
    setCategoriesError('');
    try {
      const list = await fetchAdminServiceCategories();
      setCategories(list);
    } catch (err) {
      setCategoriesError(err instanceof Error ? err.message : 'Could not load service categories.');
    } finally {
      setCategoriesLoading(false);
      setCategoriesLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    if (initialCategory) {
      setCategoryFilter(initialCategory);
      setSubTab('services');
      setPage(1);
      onClearInitialCategory?.();
    }
  }, [initialCategory, onClearInitialCategory]);

  // Available category names for dropdowns (live DB categories + official defaults + any category currently on a service)
  const categoryOptions = useMemo(() => {
    const names = new Set<string>();
    const activeDb = categories.filter((c) => !c.archived).map((c) => c.name);
    if (activeDb.length > 0) {
      for (const n of activeDb) names.add(n);
    } else {
      for (const n of SERVICE_CATEGORIES) names.add(n);
    }
    for (const s of services) {
      if (s.category?.trim()) names.add(s.category.trim());
    }
    return Array.from(names);
  }, [categories, services]);

  useEffect(() => {
    if (!bulkCategory && categoryOptions.length > 0) {
      setBulkCategory(categoryOptions[0]);
    }
  }, [bulkCategory, categoryOptions]);

  const missingOfficialCategoryCount = useMemo(() => {
    const slugs = new Set(categories.map((c) => c.slug.toLowerCase()));
    const names = new Set(categories.map((c) => c.name.trim().toLowerCase()));
    return SERVICE_CATEGORIES.filter(
      (n) => !slugs.has(slugifyId(n).toLowerCase()) && !names.has(n.toLowerCase()),
    ).length;
  }, [categories]);

  const dbIds = useMemo(() => new Set(services.map((s) => s.id)), [services]);
  const missingDefaults = useMemo(
    () => DEFAULT_SERVICES.filter((d) => !dbIds.has(d.id)),
    [dbIds],
  );

  // Live KPI stats from actual DB records only
  const kpis = useMemo(() => {
    let published = 0;
    let draft = 0;
    let unpublished = 0;
    let archived = 0;
    let featured = 0;
    for (const svc of services) {
      const st = getEffectiveServiceStatus(svc);
      if (st === 'published') published += 1;
      else if (st === 'draft') draft += 1;
      else if (st === 'unpublished') unpublished += 1;
      else if (st === 'archived') archived += 1;
      if (st === 'published' && svc.featuredOnHome) featured += 1;
    }
    const activeCategoryCount =
      categories.length > 0
        ? categories.filter((c) => !c.archived).length
        : new Set(services.map((s) => s.category)).size;
    return {
      total: services.length,
      published,
      draft,
      unpublished,
      archived,
      featured,
      categories: activeCategoryCount,
    };
  }, [services, categories]);

  const serviceCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const svc of services) {
      const rawKey = svc.category.trim().toLowerCase();
      map.set(rawKey, (map.get(rawKey) || 0) + 1);
      const canonicalKey = resolveCanonicalServiceCategory(svc).trim().toLowerCase();
      if (canonicalKey !== rawKey) {
        map.set(canonicalKey, (map.get(canonicalKey) || 0) + 1);
      }
    }
    return map;
  }, [services]);

  const openNewService = useCallback(() => {
    const maxOrder = services.reduce((m, s) => Math.max(m, s.sortOrder || 0), 0);
    const defaultCat = categoryFilter !== 'All' ? categoryFilter : categoryOptions[0] || SERVICE_CATEGORIES[0];
    setEditing(emptyServiceDraft(defaultCat, maxOrder + 1));
    setIsNewService(true);
    setSlugTouched(false);
    setDeliverablesText('');
    setTagsText('');
    setPriceInput('');
    setGalleryUrlInput('');
    setPrimaryPreviewFailed(false);
    setFormError('');
    setOgStatusNote(null);
  }, [services, categoryFilter, categoryOptions]);

  useEffect(() => {
    if (autoOpenNewTrigger > 0 && autoOpenNewTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = autoOpenNewTrigger;
      setSubTab('services');
      openNewService();
    }
  }, [autoOpenNewTrigger, openNewService]);

  const openEditService = (svc: ServiceItem) => {
    const status = getEffectiveServiceStatus(svc);
    setEditing({
      ...svc,
      publicationStatus: status,
      currency: 'KES',
      showPricePublic: svc.showPricePublic !== false,
      pricingNotes: svc.pricingNotes || '',
      tags: svc.tags || [],
      seoTitle: svc.seoTitle || '',
      metaDescription: svc.metaDescription || '',
      ogImageUrl: svc.ogImageUrl || '',
      imageUrl: svc.imageUrl || '',
      galleryUrls: svc.galleryUrls || [],
    });
    setIsNewService(false);
    setSlugTouched(true);
    setDeliverablesText((svc.deliverables || []).join('\n'));
    setTagsText((svc.tags || []).join(', '));
    setPriceInput(svc.startingPriceKes && svc.startingPriceKes > 0 ? String(svc.startingPriceKes) : '');
    setGalleryUrlInput('');
    setPrimaryPreviewFailed(false);
    setFormError('');
    setOgStatusNote(null);
  };

  // Filtered + sorted services list
  const combinedRows = useMemo(() => {
    const rows: Array<ServiceItem & { isUnsyncedDefault?: boolean }> = services.map((s) => ({
      ...s,
      isUnsyncedDefault: false,
    }));
    if (showUnsynced) {
      for (const d of missingDefaults) {
        rows.push({
          ...d,
          publicationStatus: 'draft',
          active: false,
          archived: false,
          isUnsyncedDefault: true,
        });
      }
    }
    return rows;
  }, [services, missingDefaults, showUnsynced]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = combinedRows.filter((svc) => {
      if (categoryFilter !== 'All' && svc.category !== categoryFilter) return false;
      const effStatus = getEffectiveServiceStatus(svc);
      if (statusFilter === 'featured') {
        if (!(effStatus === 'published' && svc.featuredOnHome)) return false;
      } else if (statusFilter !== 'all' && effStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = `${svc.title} ${svc.slug} ${svc.category} ${svc.shortSummary} ${(svc.tags || []).join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortKey) {
        case 'titleAsc':
          return a.title.localeCompare(b.title);
        case 'priceAsc':
          return (a.startingPriceKes || 0) - (b.startingPriceKes || 0);
        case 'priceDesc':
          return (b.startingPriceKes || 0) - (a.startingPriceKes || 0);
        case 'updatedDesc': {
          const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
          const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
          return tb - ta;
        }
        default:
          return (a.sortOrder || 0) - (b.sortOrder || 0) || a.title.localeCompare(b.title);
      }
    });
    return sorted;
  }, [combinedRows, search, categoryFilter, statusFilter, sortKey]);

  const totalPages = Math.max(1, Math.ceil(filteredServices.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedServices = useMemo(
    () => filteredServices.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredServices, safePage, pageSize],
  );

  // Only real Firestore rows can be selected for bulk operations
  const selectablePageIds = useMemo(
    () => paginatedServices.filter((s) => !s.isUnsyncedDefault).map((s) => s.id),
    [paginatedServices],
  );
  const allPageSelected =
    selectablePageIds.length > 0 && selectablePageIds.every((id) => selectedIds.has(id));

  const toggleSelectAllPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        for (const id of selectablePageIds) next.delete(id);
      } else {
        for (const id of selectablePageIds) next.add(id);
      }
      return next;
    });
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedServices = useMemo(
    () => services.filter((s) => selectedIds.has(s.id)),
    [services, selectedIds],
  );

  // Handlers
  const handleSyncMissingDefaults = async () => {
    if (missingDefaults.length === 0) {
      onNotify('All official default services are already stored in the database.');
      return;
    }
    setSyncing(true);
    try {
      const added = await syncMissingServicesToFirestore(dbIds);
      await onReload();
      onNotify(`Synced ${added} missing default service(s) to the database.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to sync default services.');
    } finally {
      setSyncing(false);
    }
  };

  const runNonBlockingOgGeneration = async (
    targetService: ServiceItem,
    { notifyPrefix }: { notifyPrefix: string },
  ) => {
    const result = await generateAndUploadServiceOgImage(targetService);
    if (result.ok) {
      try {
        await saveServiceItem({ ...targetService, ogImageUrl: result.ogImageUrl }, false);
        await onAssetsChanged?.();
        await onReload();
        setFailedOgTarget((prev) => (prev?.service.id === targetService.id ? null : prev));
        onNotify(`${notifyPrefix} Dedicated 1200×630 social preview generated automatically.`);
      } catch (saveErr) {
        const msg =
          saveErr instanceof Error ? saveErr.message : 'Could not attach generated preview URL to service.';
        setFailedOgTarget({
          service: targetService,
          error: msg,
          fallbackUrl: getFallbackOgPreviewUrl(targetService),
        });
        onNotify(`${notifyPrefix} Preview fallback active — retry available above the table.`);
      }
    } else {
      setFailedOgTarget({
        service: targetService,
        error: result.error,
        fallbackUrl: result.fallbackUrl,
      });
      onNotify(`${notifyPrefix} Auto-preview could not be created; fallback image is active with Retry.`);
    }
  };

  const handleRetryFailedOg = async () => {
    if (!failedOgTarget || retryingOg) return;
    setRetryingOg(true);
    try {
      await runNonBlockingOgGeneration(failedOgTarget.service, {
        notifyPrefix: `"${failedOgTarget.service.title}" updated.`,
      });
    } finally {
      setRetryingOg(false);
    }
  };

  const handleGenerateEditorOg = async () => {
    if (!editing || generatingOg) return;
    const title = editing.title.trim();
    if (title.length < 2) {
      setOgStatusNote({
        kind: 'error',
        message: 'Enter a service name first before generating its 1200×630 preview card.',
      });
      return;
    }
    const slug = slugifyId(editing.slug.trim() || title).slice(0, 100);
    const seoDefaults = buildAutoServiceSeoDefaults({ ...editing, title });
    const draftForCard: ServiceItem = {
      ...editing,
      id: isNewService ? slug : editing.id,
      slug: slug || editing.slug || 'service',
      title,
      seoTitle: editing.seoTitle?.trim() || seoDefaults.seoTitle,
      metaDescription: editing.metaDescription?.trim() || seoDefaults.metaDescription,
    };
    setGeneratingOg(true);
    setOgStatusNote(null);
    try {
      const result = await generateAndUploadServiceOgImage(draftForCard);
      if (result.ok) {
        setEditing((prev) =>
          prev
            ? {
                ...prev,
                ogImageUrl: result.ogImageUrl,
                seoTitle: prev.seoTitle?.trim() || seoDefaults.seoTitle,
                metaDescription: prev.metaDescription?.trim() || seoDefaults.metaDescription,
              }
            : prev,
        );
        await onAssetsChanged?.();
        setOgStatusNote({
          kind: 'success',
          message: `Generated 1200×630 JPEG preview (${Math.max(1, Math.round(result.sizeBytes / 1024))} KB). Save to apply.`,
        });
      } else {
        setOgStatusNote({
          kind: 'error',
          message: `Generation failed (${result.error}). Fallback active: ${result.fallbackUrl}. You can retry or upload manually.`,
        });
      }
    } finally {
      setGeneratingOg(false);
    }
  };

  const handleQuickStatus = async (svc: ServiceItem, nextStatus: ServicePublicationStatus) => {
    setBusyId(svc.id);
    try {
      const seoDefaults =
        nextStatus === 'published' ? buildAutoServiceSeoDefaults(svc) : null;
      const updatedSvc: ServiceItem = {
        ...svc,
        publicationStatus: nextStatus,
        active: nextStatus === 'published',
        archived: nextStatus === 'archived',
        featuredOnHome: nextStatus === 'published' ? Boolean(svc.featuredOnHome) : false,
        seoTitle: seoDefaults ? svc.seoTitle?.trim() || seoDefaults.seoTitle : svc.seoTitle,
        metaDescription: seoDefaults
          ? svc.metaDescription?.trim() || seoDefaults.metaDescription
          : svc.metaDescription,
      };
      await saveServiceItem(updatedSvc, false);
      await onReload();
      if (nextStatus === 'published' && shouldAutoGenerateOgPreview(updatedSvc, false)) {
        onNotify(`"${svc.title}" published. Generating 1200×630 social preview...`);
        await runNonBlockingOgGeneration(updatedSvc, {
          notifyPrefix: `"${svc.title}" published.`,
        });
      } else {
        onNotify(`"${svc.title}" moved to ${statusLabel(nextStatus)}.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update service status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFeatured = async (svc: ServiceItem) => {
    const eff = getEffectiveServiceStatus(svc);
    if (eff !== 'published') {
      onNotify('Only published services can be featured on the homepage.');
      return;
    }
    setBusyId(svc.id);
    try {
      await saveServiceItem({ ...svc, featuredOnHome: !svc.featuredOnHome }, false);
      await onReload();
      onNotify(
        !svc.featuredOnHome
          ? `"${svc.title}" is now featured on the homepage.`
          : `"${svc.title}" removed from featured homepage services.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update featured status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmBulk = async () => {
    if (!bulkPending || selectedServices.length === 0) return;
    setBulkRunning(true);
    try {
      const count =
        bulkPending.type === 'status'
          ? await bulkUpdateServices(selectedServices, { type: 'status', status: bulkPending.status })
          : await bulkUpdateServices(selectedServices, { type: 'category', category: bulkPending.category });
      setSelectedIds(new Set());
      setBulkPending(null);
      await onReload();
      onNotify(`Updated ${count} selected service(s).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setBulkRunning(false);
    }
  };

  const handleDirectImageUpload = async (
    target: 'primary' | 'gallery' | 'og',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editing) return;
    setFormError('');
    setUploadingPhoto(target);
    try {
      const asset = await uploadInlineMediaAsset({
        file,
        title: `${editing.title.trim() || 'Service'} ${target === 'gallery' ? 'Gallery' : target === 'og' ? 'Social' : 'Cover'}`,
        folder: 'Services',
      });
      if (target === 'primary') {
        setEditing((prev) => (prev ? { ...prev, imageUrl: asset.url } : prev));
        setPrimaryPreviewFailed(false);
      } else if (target === 'og') {
        setEditing((prev) => (prev ? { ...prev, ogImageUrl: asset.url } : prev));
      } else {
        setEditing((prev) => {
          if (!prev) return prev;
          const next = Array.from(new Set([...(prev.galleryUrls || []), asset.url])).slice(0, 8);
          return { ...prev, galleryUrls: next };
        });
      }
      await onAssetsChanged?.();
      onNotify('Image uploaded to Media Library and attached to this service. Save to publish changes.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingPhoto(null);
    }
  };

  const handleAddGalleryUrl = () => {
    if (!editing) return;
    const raw = galleryUrlInput.trim();
    if (!raw) return;
    if (!isValidSafeUrl(raw) || raw.length > MAX_MEDIA_URL_LEN || raw.startsWith('data:')) {
      setFormError('Gallery image URL must be a valid https://, http://, or / path (max 1000 characters).');
      return;
    }
    const existing = editing.galleryUrls || [];
    if (existing.length >= 8) {
      setFormError('Maximum of 8 gallery images allowed per service.');
      return;
    }
    if (existing.includes(raw)) {
      setGalleryUrlInput('');
      return;
    }
    setFormError('');
    setEditing({ ...editing, galleryUrls: [...existing, raw] });
    setGalleryUrlInput('');
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFormError('');

    const title = editing.title.trim();
    if (title.length < 2) {
      setFormError('Service name must be at least 2 characters.');
      return;
    }

    const slug = slugifyId(editing.slug.trim() || title).slice(0, 100);
    if (slug.length < 2) {
      setFormError('Service slug must be at least 2 characters.');
      return;
    }

    const serviceId = isNewService ? slug : editing.id;
    const duplicateSlug = services.find(
      (s) => s.id !== serviceId && s.slug.trim().toLowerCase() === slug.toLowerCase(),
    );
    if (duplicateSlug) {
      setFormError(`Slug "${slug}" is already used by "${duplicateSlug.title}". Please choose a unique slug.`);
      return;
    }
    if (isNewService && services.some((s) => s.id === serviceId)) {
      setFormError(`A service with ID "${serviceId}" already exists. Change the slug to create a new service.`);
      return;
    }

    const shortSummary = editing.shortSummary.trim();
    if (shortSummary.length < 8) {
      setFormError('Short summary must be at least 8 characters.');
      return;
    }
    const description = editing.description.trim();
    if (description.length < 15) {
      setFormError('Full description must be at least 15 characters.');
      return;
    }

    const pricingType: ServicePricingType = editing.pricingType || 'Starting From';
    const rawPrice = priceInput.trim();
    const numericPrice = rawPrice === '' ? 0 : Math.round(Number(rawPrice));
    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      setFormError('Price must be blank (Price on Request) or a valid positive number.');
      return;
    }

    const deliverables = deliverablesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 10);
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    const status: ServicePublicationStatus = editing.publicationStatus || 'draft';
    const shouldPrepareSeo = isNewService || status === 'published';
    const seoDefaults = shouldPrepareSeo
      ? buildAutoServiceSeoDefaults({ ...editing, title, shortSummary, description })
      : null;

    const payload: ServiceItem = {
      ...editing,
      id: serviceId,
      title,
      slug,
      shortSummary,
      description,
      deliverables,
      tags,
      pricingType,
      startingPriceKes: pricingType === 'Custom Quote' ? 0 : numericPrice,
      quoteOnly: pricingType === 'Custom Quote',
      currency: 'KES',
      showPricePublic: editing.showPricePublic !== false,
      seoTitle: seoDefaults ? editing.seoTitle?.trim() || seoDefaults.seoTitle : editing.seoTitle,
      metaDescription: seoDefaults
        ? editing.metaDescription?.trim() || seoDefaults.metaDescription
        : editing.metaDescription,
      publicationStatus: status,
      active: status === 'published',
      archived: status === 'archived',
      featuredOnHome: status === 'published' ? Boolean(editing.featuredOnHome) : false,
    };

    setSavingService(true);
    try {
      // Save the service first so preview-image generation issues can never block creation/publishing
      await saveServiceItem(payload, isNewService);
      const needsAutoOg = shouldAutoGenerateOgPreview(payload, isNewService);
      setEditing(null);
      setOgStatusNote(null);
      await onReload();

      const baseMsg = isNewService
        ? `Created service "${title}" (${statusLabel(status)}).`
        : `Saved changes to "${title}" (${statusLabel(status)}).`;

      if (needsAutoOg) {
        onNotify(`${baseMsg} Generating 1200×630 social preview...`);
        await runNonBlockingOgGeneration(payload, { notifyPrefix: baseMsg });
      } else {
        onNotify(baseMsg);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save service.');
    } finally {
      setSavingService(false);
    }
  };

  const deleteReferences = useMemo(() => {
    if (!deleteTarget) return null;
    return findServiceReferences(deleteTarget, quotes, projects);
  }, [deleteTarget, quotes, projects]);

  const handleConfirmDeleteService = async () => {
    if (!deleteTarget) return;
    const refs = findServiceReferences(deleteTarget, quotes, projects);
    if (refs.quoteCount > 0 || refs.projectCount > 0) {
      onNotify('This service is referenced by historical quotes/projects and cannot be deleted. Archive it instead.');
      return;
    }
    setDeletingService(true);
    try {
      await deleteServiceItem(deleteTarget.id, deleteTarget.title);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      const deletedTitle = deleteTarget.title;
      setDeleteTarget(null);
      await onReload();
      onNotify(`Deleted service "${deletedTitle}". Shared Media Library files were kept intact.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete service.');
    } finally {
      setDeletingService(false);
    }
  };

  const handleArchiveFromDeleteModal = async () => {
    if (!deleteTarget) return;
    setDeletingService(true);
    try {
      await saveServiceItem(
        {
          ...deleteTarget,
          publicationStatus: 'archived',
          active: false,
          archived: true,
          featuredOnHome: false,
        },
        false,
      );
      const archivedTitle = deleteTarget.title;
      setDeleteTarget(null);
      await onReload();
      onNotify(`Archived "${archivedTitle}" safely. Historical quotes remain unchanged.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to archive service.');
    } finally {
      setDeletingService(false);
    }
  };

  // --- Categories handlers ---
  const handleInitOfficialCategories = async () => {
    setInitializingCats(true);
    try {
      const added = await initializeDefaultServiceCategories(categories);
      await loadCategories(true);
      await onCategoriesUpdated?.();
      onNotify(
        added > 0
          ? `Initialized ${added} official service categories.`
          : 'All 5 official service categories are already configured.',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to initialize categories.');
    } finally {
      setInitializingCats(false);
    }
  };

  const openNewCategory = () => {
    const maxOrder = categories.reduce((m, c) => Math.max(m, c.sortOrder || 0), 0);
    setEditingCat(emptyCategoryDraft(maxOrder + 1));
    setIsNewCat(true);
    setCatSlugTouched(false);
    setCatFormError('');
  };

  const openEditCategory = (cat: ServiceCategoryRecord) => {
    setEditingCat({ ...cat });
    setIsNewCat(false);
    setCatSlugTouched(true);
    setCatFormError('');
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat) return;
    setCatFormError('');
    setCatSaving(true);
    try {
      await saveServiceCategory(editingCat, isNewCat, categories);
      const savedName = editingCat.name.trim();
      setEditingCat(null);
      await loadCategories(true);
      await onCategoriesUpdated?.();
      onNotify(`${isNewCat ? 'Created' : 'Updated'} category "${savedName}".`);
    } catch (err) {
      setCatFormError(err instanceof Error ? err.message : 'Could not save category.');
    } finally {
      setCatSaving(false);
    }
  };

  const handleToggleCatPublished = async (cat: ServiceCategoryRecord) => {
    if (cat.archived) return;
    setCatBusyId(cat.id);
    try {
      await saveServiceCategory({ ...cat, published: !cat.published }, false, categories);
      await loadCategories(true);
      await onCategoriesUpdated?.();
      onNotify(`Category "${cat.name}" is now ${!cat.published ? 'Published' : 'Unpublished'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update category.');
    } finally {
      setCatBusyId(null);
    }
  };

  const handleToggleCatArchived = async (cat: ServiceCategoryRecord) => {
    setCatBusyId(cat.id);
    try {
      await saveServiceCategory(
        { ...cat, archived: !cat.archived, published: cat.archived ? true : false },
        false,
        categories,
      );
      await loadCategories(true);
      await onCategoriesUpdated?.();
      onNotify(`Category "${cat.name}" ${!cat.archived ? 'archived' : 'restored'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update category archive status.');
    } finally {
      setCatBusyId(null);
    }
  };

  const handleMoveCategory = async (idx: number, direction: -1 | 1) => {
    const swapIdx = idx + direction;
    if (swapIdx < 0 || swapIdx >= categories.length) return;
    const a = categories[idx];
    const b = categories[swapIdx];
    setCatBusyId(a.id);
    try {
      const orderA = a.sortOrder === b.sortOrder ? idx + 1 : a.sortOrder;
      const orderB = a.sortOrder === b.sortOrder ? swapIdx + 1 : b.sortOrder;
      await saveServiceCategory({ ...a, sortOrder: orderB }, false, categories);
      await saveServiceCategory({ ...b, sortOrder: orderA }, false, categories);
      await loadCategories(true);
      await onCategoriesUpdated?.();
      onNotify(`Reordered "${a.name}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reorder categories.');
    } finally {
      setCatBusyId(null);
    }
  };

  const deleteCatServiceList = useMemo(() => {
    if (!deleteCatTarget) return [];
    const targetLower = deleteCatTarget.name.trim().toLowerCase();
    return services.filter((s) => s.category.trim().toLowerCase() === targetLower);
  }, [deleteCatTarget, services]);

  const reassignOptions = useMemo(() => {
    if (!deleteCatTarget) return [];
    return categoryOptions.filter((n) => n.trim().toLowerCase() !== deleteCatTarget.name.trim().toLowerCase());
  }, [categoryOptions, deleteCatTarget]);

  const handleReassignBeforeDelete = async () => {
    if (!deleteCatTarget || !reassignTargetName) return;
    setReassigning(true);
    try {
      const moved = await reassignServicesCategory(deleteCatServiceList, reassignTargetName);
      await onReload();
      await loadCategories(true);
      onNotify(`Reassigned ${moved} service(s) to "${reassignTargetName}". You can now delete "${deleteCatTarget.name}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reassign services.');
    } finally {
      setReassigning(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deleteCatTarget) return;
    setDeletingCat(true);
    try {
      await deleteServiceCategory(deleteCatTarget, deleteCatServiceList.length);
      const name = deleteCatTarget.name;
      setDeleteCatTarget(null);
      await loadCategories(true);
      await onCategoriesUpdated?.();
      onNotify(`Deleted category "${name}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete category.');
    } finally {
      setDeletingCat(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#008975] dark:text-[#00F6C5]">
            Module 04 · Services Management
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-[#091929] dark:text-[#F4F7FA]">
            Services &amp; Categories
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#AABBC7] max-w-2xl">
            Manage live services, pricing types, multi-image galleries, SEO metadata, publication states, and official service categories. Published changes sync directly to the public website.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] self-start">
          <button
            type="button"
            onClick={() => setSubTab('services')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              subTab === 'services'
                ? 'bg-[#00F6C5] text-[#091929]'
                : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Services ({kpis.total})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('categories')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              subTab === 'categories'
                ? 'bg-[#00F6C5] text-[#091929]'
                : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Categories ({kpis.categories})
          </button>
        </div>
      </div>

      {/* Live Services KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total', value: kpis.total, filter: 'all' as StatusFilter, accent: 'text-[#091929] dark:text-[#F4F7FA]' },
          { label: 'Published', value: kpis.published, filter: 'published' as StatusFilter, accent: 'text-[#008975] dark:text-[#00F6C5]' },
          { label: 'Draft', value: kpis.draft, filter: 'draft' as StatusFilter, accent: 'text-amber-800 dark:text-amber-200' },
          { label: 'Unpublished', value: kpis.unpublished, filter: 'unpublished' as StatusFilter, accent: 'text-[#475569] dark:text-[#AABBC7]' },
          { label: 'Archived', value: kpis.archived, filter: 'archived' as StatusFilter, accent: 'text-red-800 dark:text-red-200' },
          { label: 'Featured', value: kpis.featured, filter: 'featured' as StatusFilter, accent: 'text-[#008975] dark:text-[#00BFA5]' },
          { label: 'Categories', value: kpis.categories, filter: null, accent: 'text-[#091929] dark:text-[#F4F7FA]' },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => {
              if (card.filter) {
                setSubTab('services');
                setStatusFilter(card.filter);
                setPage(1);
              } else {
                setSubTab('categories');
              }
            }}
            className="text-left rounded-xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 p-3.5 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">{card.label}</p>
            <p className={`text-2xl font-bold tabular-nums mt-1 ${card.accent}`}>{card.value}</p>
          </button>
        ))}
      </div>

      {/* === SERVICES TAB === */}
      {subTab === 'services' && (
        <div className="space-y-4">
          {/* Non-blocking Social Preview Fallback & Retry Banner */}
          {failedOgTarget && (
            <div
              role="status"
              className="rounded-xl bg-white dark:bg-[#0F2532] border border-amber-400/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Service saved — automatic 1200×630 preview failed for &ldquo;{failedOgTarget.service.title}&rdquo;
                  </span>
                </p>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7] break-words">
                  {failedOgTarget.error} Fallback image active:{' '}
                  <span className="font-mono text-[#008975] dark:text-[#00F6C5]">{failedOgTarget.fallbackUrl}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={retryingOg}
                  onClick={() => void handleRetryFailedOg()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${retryingOg ? 'animate-spin' : ''}`} />
                  {retryingOg ? 'Retrying...' : 'Retry Preview'}
                </button>
                <button
                  type="button"
                  onClick={() => setFailedOgTarget(null)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Missing Defaults Alert */}
          {missingDefaults.length > 0 && (
            <div className="rounded-xl bg-white dark:bg-[#0F2532] border border-[#00BFA5]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  {missingDefaults.length} official default service{missingDefaults.length === 1 ? '' : 's'} not yet in Firestore
                </p>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Sync missing defaults safely without overwriting any existing services you already edited.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowUnsynced((v) => !v)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                >
                  {showUnsynced ? 'Hide Unsynced' : 'Preview Unsynced'}
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncMissingDefaults()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing...' : `Sync ${missingDefaults.length} Missing`}
                </button>
              </div>
            </div>
          )}

          {/* Toolbar */}
          <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by service name, slug, category, summary, or tag..."
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] placeholder:text-[#AABBC7]/60 focus:outline-none focus:border-[#00F6C5]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                >
                  <option value="All">All Categories</option>
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as StatusFilter);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                >
                  <option value="all">All Statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="unpublished">Unpublished</option>
                  <option value="archived">Archived</option>
                  <option value="featured">Featured Only</option>
                </select>

                <select
                  aria-label="Sort services"
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as SortKey)}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                >
                  <option value="sortOrder">Sort: Display Order</option>
                  <option value="titleAsc">Sort: Name A–Z</option>
                  <option value="priceAsc">Sort: Price Low–High</option>
                  <option value="priceDesc">Sort: Price High–Low</option>
                  <option value="updatedDesc">Sort: Recently Updated</option>
                </select>

                <button
                  type="button"
                  onClick={openNewService}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add Service
                </button>
              </div>
            </div>

            {/* Bulk Actions Bar */}
            {selectedServices.length > 0 && (
              <div className="pt-3 border-t border-[#DCE5EE] dark:border-[#16404A] flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA]">
                  <span className="font-semibold text-[#008975] dark:text-[#00F6C5]">
                    {selectedServices.length} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setBulkPending({
                        type: 'status',
                        status: 'published',
                        label: `Publish ${selectedServices.length} selected service(s)`,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 cursor-pointer"
                  >
                    Publish
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBulkPending({
                        type: 'status',
                        status: 'unpublished',
                        label: `Unpublish ${selectedServices.length} selected service(s)`,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
                  >
                    Unpublish
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBulkPending({
                        type: 'status',
                        status: 'archived',
                        label: `Archive ${selectedServices.length} selected service(s)`,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-red-400/35 bg-red-500/10 text-red-800 dark:text-red-200 hover:bg-red-500/20 cursor-pointer"
                  >
                    Archive
                  </button>

                  <div className="flex items-center gap-1.5 pl-1 border-l border-[#DCE5EE] dark:border-[#16404A]">
                    <select
                      aria-label="Bulk target category"
                      value={bulkCategory}
                      onChange={(e) => setBulkCategory(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      {categoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!bulkCategory}
                      onClick={() =>
                        setBulkPending({
                          type: 'category',
                          category: bulkCategory,
                          label: `Move ${selectedServices.length} service(s) to "${bulkCategory}"`,
                        })
                      }
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Services Table */}
          <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="border-b border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 text-[11px] uppercase tracking-wider text-[#475569] dark:text-[#AABBC7]">
                    <th className="py-3 px-3 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible services"
                        checked={allPageSelected}
                        onChange={toggleSelectAllPage}
                        className="accent-[#00F6C5] cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-3">Service</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Pricing Type</th>
                    <th className="py-3 px-3">Price</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-center">Featured</th>
                    <th className="py-3 px-3">Updated</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5EE]/70 dark:divide-[#16404A]/70 text-xs">
                  {paginatedServices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 px-4 text-center text-[#475569] dark:text-[#AABBC7]">
                        No services match your current filters. Adjust your search or add a new service.
                      </td>
                    </tr>
                  ) : (
                    paginatedServices.map((svc) => {
                      const effStatus = getEffectiveServiceStatus(svc);
                      const isUnsynced = Boolean(svc.isUnsyncedDefault);
                      const isBusy = busyId === svc.id;
                      const checked = selectedIds.has(svc.id);
                      const thumbUrl = getServiceImage(svc);
                      const priceLabel = formatServicePriceLabel(svc, true);
                      return (
                        <tr
                          key={`${svc.id}-${isUnsynced ? 'u' : 'db'}`}
                          className={`hover:bg-[#EEF3F7]/40 dark:hover:bg-[#091929]/40 transition-colors ${isUnsynced ? 'opacity-75' : ''}`}
                        >
                          <td className="py-3 px-3">
                            {isUnsynced ? (
                              <span className="text-[10px] text-[#475569] dark:text-[#AABBC7]" title="Not yet in database">
                                —
                              </span>
                            ) : (
                              <input
                                type="checkbox"
                                aria-label={`Select ${svc.title}`}
                                checked={checked}
                                onChange={() => toggleSelectRow(svc.id)}
                                className="accent-[#00F6C5] cursor-pointer"
                              />
                            )}
                          </td>

                          <td className="py-3 px-3">
                            <div className="flex items-center gap-3">
                              <div className="w-12 h-9 rounded-lg overflow-hidden border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] shrink-0">
                                <CmsImage
                                  src={thumbUrl}
                                  alt={svc.title}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] truncate max-w-[230px]">
                                  {svc.title}
                                </p>
                                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] font-mono truncate max-w-[230px]">
                                  /{svc.slug}
                                  {isUnsynced && (
                                    <span className="ml-2 text-amber-700 dark:text-amber-300 font-sans">unsynced</span>
                                  )}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-[#475569] dark:text-[#AABBC7] max-w-[180px] truncate">
                            {svc.category}
                          </td>

                          <td className="py-3 px-3 text-[#091929] dark:text-[#F4F7FA] whitespace-nowrap">
                            {svc.pricingType || (svc.quoteOnly ? 'Custom Quote' : 'Starting From')}
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`font-semibold tabular-nums ${
                                priceLabel === 'Custom Quote' || priceLabel === 'Price on Request'
                                  ? 'text-[#008975] dark:text-[#00BFA5]'
                                  : 'text-[#091929] dark:text-[#F4F7FA]'
                              }`}
                            >
                              {priceLabel}
                            </span>
                            {svc.showPricePublic === false && (
                              <span className="block text-[10px] text-[#475569] dark:text-[#AABBC7]">Hidden publicly</span>
                            )}
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium ${statusBadgeClasses(effStatus)}`}
                            >
                              {statusLabel(effStatus)}
                            </span>
                          </td>

                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              disabled={isUnsynced || isBusy || effStatus !== 'published'}
                              onClick={() => void handleToggleFeatured(svc)}
                              title={
                                effStatus === 'published'
                                  ? svc.featuredOnHome
                                    ? 'Remove from homepage featured'
                                    : 'Feature on homepage'
                                  : 'Publish service to feature it'
                              }
                              className={`p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                                svc.featuredOnHome && effStatus === 'published'
                                  ? 'border-[#008975]/60 dark:border-[#00F6C5]/60 bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5]'
                                  : 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
                              }`}
                            >
                              <Star className="w-3.5 h-3.5" fill={svc.featuredOnHome && effStatus === 'published' ? 'currentColor' : 'none'} />
                            </button>
                          </td>

                          <td className="py-3 px-3 text-[#475569] dark:text-[#AABBC7] whitespace-nowrap tabular-nums">
                            {formatDate(svc.updatedAt)}
                          </td>

                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            {isUnsynced ? (
                              <button
                                type="button"
                                onClick={() => void handleSyncMissingDefaults()}
                                className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/10 cursor-pointer"
                              >
                                Sync first
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditService(svc)}
                                  title="Edit service"
                                  className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>

                                {effStatus !== 'archived' ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleQuickStatus(
                                        svc,
                                        effStatus === 'published' ? 'unpublished' : 'published',
                                      )
                                    }
                                    title={effStatus === 'published' ? 'Unpublish' : 'Publish'}
                                    className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:border-[#008975] dark:hover:border-[#00F6C5] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-50 cursor-pointer"
                                  >
                                    {effStatus === 'published' ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                ) : null}

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleQuickStatus(
                                      svc,
                                      effStatus === 'archived' ? 'unpublished' : 'archived',
                                    )
                                  }
                                  title={effStatus === 'archived' ? 'Restore from archive' : 'Archive service'}
                                  className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:border-amber-400/60 hover:text-amber-200 disabled:opacity-50 cursor-pointer"
                                >
                                  {effStatus === 'archived' ? (
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  ) : (
                                    <Archive className="w-3.5 h-3.5" />
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setDeleteTarget(svc)}
                                  title="Delete service"
                                  className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:border-red-400/60 hover:text-red-300 disabled:opacity-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-[#DCE5EE] dark:border-[#16404A] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#475569] dark:text-[#AABBC7]">
              <div className="flex items-center gap-3">
                <span className="tabular-nums">
                  Showing{' '}
                  <strong className="text-[#091929] dark:text-[#F4F7FA]">
                    {filteredServices.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
                    {Math.min(safePage * pageSize, filteredServices.length)}
                  </strong>{' '}
                  of <strong className="text-[#091929] dark:text-[#F4F7FA]">{filteredServices.length}</strong>
                </span>
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <span className="tabular-nums px-2">
                  Page <strong className="text-[#091929] dark:text-[#F4F7FA]">{safePage}</strong> of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-40 cursor-pointer"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === CATEGORIES TAB === */}
      {subTab === 'categories' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Service Categories</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Control display order, cover images, descriptions, and visibility of categories on the public Services page.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {missingOfficialCategoryCount > 0 && (
                <button
                  type="button"
                  disabled={initializingCats}
                  onClick={() => void handleInitOfficialCategories()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${initializingCats ? 'animate-spin' : ''}`} />
                  {initializingCats ? 'Initializing...' : 'Initialize Official 5 Categories'}
                </button>
              )}
              <button
                type="button"
                onClick={openNewCategory}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Category
              </button>
            </div>
          </div>

          {categoriesError && (
            <div className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-xs text-red-800 dark:text-red-200">
              {categoriesError}
            </div>
          )}

          {categoriesLoading && !categoriesLoaded ? (
            <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-8 text-center text-xs text-[#475569] dark:text-[#AABBC7]">
              Loading service categories...
            </div>
          ) : categories.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">No category records created yet</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] max-w-md mx-auto">
                The public Services page currently follows the 5 official ordered categories (starting with Online, Cyber &amp; Government Services). Initialize them now to manage descriptions, cover images, display order, and publication status.
              </p>
              <button
                type="button"
                disabled={initializingCats}
                onClick={() => void handleInitOfficialCategories()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${initializingCats ? 'animate-spin' : ''}`} />
                Initialize Official 5 Categories
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[760px]">
                  <thead>
                    <tr className="border-b border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 text-[11px] uppercase tracking-wider text-[#475569] dark:text-[#AABBC7]">
                      <th className="py-3 px-4">Order</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4 text-center">Services</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5EE]/70 dark:divide-[#16404A]/70 text-xs">
                    {categories.map((cat, idx) => {
                      const count = serviceCountByCategory.get(cat.name.trim().toLowerCase()) || 0;
                      const busy = catBusyId === cat.id;
                      return (
                        <tr key={cat.id} className="hover:bg-[#EEF3F7]/40 dark:hover:bg-[#091929]/40">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <span className="font-mono text-[#091929] dark:text-[#F4F7FA] w-5 text-center">{cat.sortOrder}</span>
                              <button
                                type="button"
                                disabled={idx === 0 || busy}
                                onClick={() => void handleMoveCategory(idx, -1)}
                                title="Move up"
                                className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === categories.length - 1 || busy}
                                onClick={() => void handleMoveCategory(idx, 1)}
                                title="Move down"
                                className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              {cat.imageUrl ? (
                                <div className="w-11 h-8 rounded border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden shrink-0 bg-[#F4F7FA] dark:bg-[#091929]">
                                  <CmsImage
                                    src={cat.imageUrl}
                                    alt={cat.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              ) : (
                                <div className="w-11 h-8 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] flex items-center justify-center shrink-0 text-[#475569] dark:text-[#AABBC7]/60">
                                  <ImageIcon className="w-3.5 h-3.5" />
                                </div>
                              )}
                              <div>
                                <p className="font-semibold text-[#091929] dark:text-[#F4F7FA]">{cat.name}</p>
                                <p className="text-[11px] font-mono text-[#475569] dark:text-[#AABBC7]">/{cat.slug}</p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-[#475569] dark:text-[#AABBC7] max-w-[260px]">
                            <p className="line-clamp-2">{cat.description || '—'}</p>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setCategoryFilter(cat.name);
                                setSubTab('services');
                                setPage(1);
                              }}
                              className="px-2.5 py-0.5 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] font-mono tabular-nums cursor-pointer"
                            >
                              {count}
                            </button>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium ${
                                cat.archived
                                  ? 'bg-red-500/10 text-red-800 dark:text-red-200 border-red-400/35'
                                  : cat.published
                                    ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border-[#008975]/40 dark:border-[#00F6C5]/40'
                                    : 'bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] border-[#DCE5EE] dark:border-[#16404A]'
                              }`}
                            >
                              {cat.archived ? 'Archived' : cat.published ? 'Published' : 'Unpublished'}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditCategory(cat)}
                                title="Edit category"
                                className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {!cat.archived && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleCatPublished(cat)}
                                  title={cat.published ? 'Unpublish' : 'Publish'}
                                  className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:border-[#008975] dark:hover:border-[#00F6C5] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                                >
                                  {cat.published ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleCatArchived(cat)}
                                title={cat.archived ? 'Restore' : 'Archive'}
                                className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:border-amber-400/60 hover:text-amber-200 cursor-pointer"
                              >
                                {cat.archived ? (
                                  <RotateCcw className="w-3.5 h-3.5" />
                                ) : (
                                  <Archive className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setDeleteCatTarget(cat);
                                  const firstAlt = categoryOptions.find(
                                    (n) => n.trim().toLowerCase() !== cat.name.trim().toLowerCase(),
                                  );
                                  setReassignTargetName(firstAlt || '');
                                }}
                                title="Delete category"
                                className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:border-red-400/60 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* === CREATE / EDIT SERVICE MODAL === */}
      {editing && (
        <div
          className="fixed inset-0 z-50 bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={() => !savingService && setEditing(null)}
        >
          <form
            onSubmit={handleSaveService}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden shadow-2xl shadow-black/60 my-4"
          >
            <div className="px-6 py-4 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#008975] dark:text-[#00F6C5]">
                  {isNewService ? 'Create Service' : 'Edit Service'}
                </p>
                <h3 className="text-lg font-bold text-[#091929] dark:text-[#F4F7FA]">
                  {editing.title.trim() || (isNewService ? 'New Service Record' : editing.id)}
                </h3>
              </div>
              <button
                type="button"
                disabled={savingService}
                onClick={() => setEditing(null)}
                className="w-8 h-8 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] flex items-center justify-center text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                aria-label="Close service editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
              {formError && (
                <div className="rounded-xl border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Section 1: Basic Info */}
              <div className="space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5] border-b border-[#DCE5EE] dark:border-[#16404A] pb-1.5">
                  1. Basic Information
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Service Name *</span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={editing.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditing((prev) =>
                          prev
                            ? {
                                ...prev,
                                title: val,
                                slug: !slugTouched && isNewService ? slugifyId(val) : prev.slug,
                              }
                            : prev,
                        );
                      }}
                      placeholder="e.g., Business Website Development"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Unique Slug *</span>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={editing.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setEditing({ ...editing, slug: slugifyId(e.target.value) });
                      }}
                      placeholder="business-website-development"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Category *</span>
                    <select
                      value={editing.category}
                      onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    >
                      {categoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Tags (comma-separated, max 10)</span>
                    <input
                      type="text"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="responsive, ecommerce, seo"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Short Summary * (shown on cards)</span>
                  <textarea
                    required
                    rows={2}
                    maxLength={320}
                    value={editing.shortSummary}
                    onChange={(e) => setEditing({ ...editing, shortSummary: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Full Description * (shown in details view)</span>
                  <textarea
                    required
                    rows={4}
                    maxLength={1600}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                  />
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Deliverables (one per line, max 10)</span>
                    <textarea
                      rows={4}
                      value={deliverablesText}
                      onChange={(e) => setDeliverablesText(e.target.value)}
                      placeholder={'Responsive UI design\nMobile optimization\nLaunch handover'}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Process Note</span>
                    <textarea
                      rows={4}
                      maxLength={500}
                      value={editing.processNote}
                      onChange={(e) => setEditing({ ...editing, processNote: e.target.value })}
                      placeholder="Brief delivery process, turnaround, or collaboration steps."
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>
                </div>
              </div>

              {/* Section 2: Pricing */}
              <div className="space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5] border-b border-[#DCE5EE] dark:border-[#16404A] pb-1.5">
                  2. Pricing &amp; Visibility (KES)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Pricing Type</span>
                    <select
                      value={editing.pricingType || 'Starting From'}
                      onChange={(e) => {
                        const pt = e.target.value as ServicePricingType;
                        setEditing({
                          ...editing,
                          pricingType: pt,
                          quoteOnly: pt === 'Custom Quote',
                        });
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    >
                      {SERVICE_PRICING_TYPES.map((pt) => (
                        <option key={pt} value={pt}>
                          {pt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
                      Amount (KES){' '}
                      <span className="text-[#475569] dark:text-[#AABBC7] font-normal">leave blank for unset</span>
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      disabled={editing.pricingType === 'Custom Quote'}
                      value={editing.pricingType === 'Custom Quote' ? '' : priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      placeholder="Price on Request"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-50 focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Unit Label</span>
                    <input
                      type="text"
                      maxLength={60}
                      value={editing.unitLabel}
                      onChange={(e) => setEditing({ ...editing, unitLabel: e.target.value })}
                      placeholder="per project / per month / per page"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Scope Note</span>
                    <input
                      type="text"
                      maxLength={320}
                      value={editing.scopeNote}
                      onChange={(e) => setEditing({ ...editing, scopeNote: e.target.value })}
                      placeholder="What affects the final quotation."
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Pricing Notes</span>
                    <input
                      type="text"
                      maxLength={400}
                      value={editing.pricingNotes || ''}
                      onChange={(e) => setEditing({ ...editing, pricingNotes: e.target.value })}
                      placeholder="e.g., Hosting & domain billed separately."
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                    />
                  </label>
                </div>

                <label className="inline-flex items-center gap-2.5 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.showPricePublic !== false}
                    onChange={(e) => setEditing({ ...editing, showPricePublic: e.target.checked })}
                    className="accent-[#00F6C5]"
                  />
                  Show price publicly on the Services page (when unchecked, displays &ldquo;Custom Quote&rdquo;)
                </label>
              </div>

              {/* Section 3: Images */}
              <div className="space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5] border-b border-[#DCE5EE] dark:border-[#16404A] pb-1.5">
                  3. Images &amp; Gallery (up to 8 gallery images)
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-4">
                    <div className="aspect-[16/10] rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden flex items-center justify-center">
                      {editing.imageUrl && !primaryPreviewFailed ? (
                        <CmsImage
                          src={editing.imageUrl}
                          alt="Primary service preview"
                          onError={() => setPrimaryPreviewFailed(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <CmsImage
                          src={getServiceImage(editing)}
                          alt={editing.title || 'Service'}
                          className="w-full h-full object-cover opacity-80"
                        />
                      )}
                    </div>
                    {primaryPreviewFailed && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                        External preview failed to load — verify the URL is public and HTTPS.
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-8 space-y-2.5">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Primary Image URL (HTTPS or Media Library)</span>
                      <input
                        type="text"
                        maxLength={MAX_MEDIA_URL_LEN}
                        value={editing.imageUrl || ''}
                        onChange={(e) => {
                          setPrimaryPreviewFailed(false);
                          setEditing({ ...editing, imageUrl: e.target.value });
                        }}
                        placeholder="https://... or select from Media Library"
                        className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={primaryFileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleDirectImageUpload('primary', e)}
                      />
                      <button
                        type="button"
                        disabled={uploadingPhoto !== null}
                        onClick={() => primaryFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingPhoto === 'primary' ? 'Uploading...' : 'Upload Photo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPickerTarget('primary')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Media Library
                      </button>
                      {editing.imageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setPrimaryPreviewFailed(false);
                            setEditing({ ...editing, imageUrl: '' });
                          }}
                          className="px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Gallery Images */}
                <div className="space-y-2.5 pt-2 border-t border-[#DCE5EE]/60 dark:border-[#16404A]/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
                      Gallery Images ({(editing.galleryUrls || []).length}/8)
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={galleryFileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleDirectImageUpload('gallery', e)}
                      />
                      <button
                        type="button"
                        disabled={uploadingPhoto !== null || (editing.galleryUrls || []).length >= 8}
                        onClick={() => galleryFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] disabled:opacity-40 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        {uploadingPhoto === 'gallery' ? 'Uploading...' : 'Upload'}
                      </button>
                      <button
                        type="button"
                        disabled={(editing.galleryUrls || []).length >= 8}
                        onClick={() => setPickerTarget('gallery')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-40 cursor-pointer"
                      >
                        <ImageIcon className="w-3 h-3" /> Pick from Library
                      </button>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={galleryUrlInput}
                      onChange={(e) => setGalleryUrlInput(e.target.value)}
                      placeholder="Paste HTTPS gallery image URL..."
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                    <button
                      type="button"
                      onClick={handleAddGalleryUrl}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                    >
                      Add Link
                    </button>
                  </div>

                  {(editing.galleryUrls || []).length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(editing.galleryUrls || []).map((url, idx) => (
                        <div
                          key={`${url}-${idx}`}
                          className="relative group rounded-lg overflow-hidden border border-[#DCE5EE] dark:border-[#16404A] aspect-[16/10] bg-[#F4F7FA] dark:bg-[#091929]"
                        >
                          <CmsImage src={url} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                galleryUrls: (editing.galleryUrls || []).filter((_, i) => i !== idx),
                              })
                            }
                            aria-label="Remove gallery image"
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-red-500 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                    Removing an image here only unlinks it from this service. Shared Media Library files are never deleted automatically.
                  </p>
                </div>
              </div>

              {/* Section 4: Publication & Ordering */}
              <div className="space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5] border-b border-[#DCE5EE] dark:border-[#16404A] pb-1.5">
                  4. Publication &amp; Ordering
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Publication Status</span>
                    <select
                      value={editing.publicationStatus || 'draft'}
                      onChange={(e) => {
                        const st = e.target.value as ServicePublicationStatus;
                        setEditing({
                          ...editing,
                          publicationStatus: st,
                          active: st === 'published',
                          archived: st === 'archived',
                          featuredOnHome: st === 'published' ? editing.featuredOnHome : false,
                        });
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      {SERVICE_PUBLICATION_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {statusLabel(st)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Display Order</span>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={editing.sortOrder}
                      onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) || 0 })}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>

                  <label className="inline-flex items-center gap-2.5 text-xs text-[#091929] dark:text-[#F4F7FA] mt-5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={editing.publicationStatus !== 'published'}
                      checked={editing.publicationStatus === 'published' && Boolean(editing.featuredOnHome)}
                      onChange={(e) => setEditing({ ...editing, featuredOnHome: e.target.checked })}
                      className="accent-[#00F6C5]"
                    />
                    Featured on Homepage (published only)
                  </label>
                </div>
              </div>

              {/* Section 5: SEO */}
              <div className="space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5] border-b border-[#DCE5EE] dark:border-[#16404A] pb-1.5">
                  5. SEO Metadata
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">SEO Title (max 120 chars)</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={editing.seoTitle || ''}
                      onChange={(e) => setEditing({ ...editing, seoTitle: e.target.value })}
                      placeholder={editing.title || 'Service title — Genius Digital'}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>

                  <div className="space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] block">Social Sharing Image (OG Image)</span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={MAX_MEDIA_URL_LEN}
                        value={editing.ogImageUrl || ''}
                        onChange={(e) => setEditing({ ...editing, ogImageUrl: e.target.value })}
                        placeholder="https://... (optional)"
                        className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                      />
                      <input
                        ref={ogFileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleDirectImageUpload('og', e)}
                      />
                      <button
                        type="button"
                        onClick={() => ogFileRef.current?.click()}
                        title="Upload OG image"
                        className="px-2.5 py-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPickerTarget('og')}
                        title="Pick from Media Library"
                        className="px-2.5 py-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Meta Description (max 300 chars)</span>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={editing.metaDescription || ''}
                    onChange={(e) => setEditing({ ...editing, metaDescription: e.target.value })}
                    placeholder="Concise search snippet summarizing this service."
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>

                <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/70 dark:bg-[#091929]/70 p-3.5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                        Automatic 1200×630 Social Preview Card
                      </p>
                      <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] break-all">
                        {editing.ogImageUrl?.trim()
                          ? `Custom / generated image active: ${getServiceOgImageUrl({
                              id: editing.id,
                              slug: editing.slug || editing.id,
                              title: editing.title,
                              shortSummary: editing.shortSummary,
                              ogImageUrl: editing.ogImageUrl,
                              imageUrl: editing.imageUrl,
                              kind: 'service',
                            })}`
                          : hasStaticOgCard(editing.slug || editing.id)
                            ? `Built-in 1200×630 preview card active: /og-services/${editing.slug || editing.id}.jpg`
                            : 'No custom OG image yet — a branded 1200×630 JPEG and default SEO tags will be prepared automatically when you create or publish.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={generatingOg || uploadingPhoto !== null}
                      onClick={() => void handleGenerateEditorOg()}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#008975]/50 dark:border-[#00F6C5]/50 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${generatingOg ? 'animate-spin' : ''}`} />
                      {generatingOg
                        ? 'Generating...'
                        : ogStatusNote?.kind === 'error'
                          ? 'Retry Preview'
                          : editing.ogImageUrl?.trim()
                            ? 'Regenerate 1200×630'
                            : 'Generate 1200×630'}
                    </button>
                  </div>
                  {ogStatusNote && (
                    <p
                      className={`text-[11px] ${
                        ogStatusNote.kind === 'error' ? 'text-amber-700 dark:text-amber-300' : 'text-[#008975] dark:text-[#00F6C5]'
                      }`}
                    >
                      {ogStatusNote.message}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-end gap-3 bg-[#F4F7FA]/50 dark:bg-[#091929]/50">
              <button
                type="button"
                disabled={savingService}
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingService}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {savingService ? 'Saving...' : isNewService ? 'Create Service' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* === BULK CONFIRMATION MODAL === */}
      {bulkPending && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-6 space-y-4">
            <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">Confirm Bulk Action</h3>
            <p className="text-xs sm:text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">
              Are you sure you want to <strong className="text-[#091929] dark:text-[#F4F7FA]">{bulkPending.label}</strong>? All changes will be persisted and recorded in the audit log.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={bulkRunning}
                onClick={() => setBulkPending(null)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkRunning}
                onClick={() => void handleConfirmBulk()}
                className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
              >
                {bulkRunning ? 'Applying...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === SAFE DELETE / ARCHIVE SERVICE MODAL === */}
      {deleteTarget && deleteReferences && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  deleteReferences.quoteCount > 0 || deleteReferences.projectCount > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-red-700 dark:text-red-300'
                }`}
              />
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
                  {deleteReferences.quoteCount > 0 || deleteReferences.projectCount > 0
                    ? 'Service Is Referenced — Archive Recommended'
                    : `Delete "${deleteTarget.title}"?`}
                </h3>
                {deleteReferences.quoteCount > 0 || deleteReferences.projectCount > 0 ? (
                  <div className="text-xs text-[#475569] dark:text-[#AABBC7] space-y-2 leading-relaxed">
                    <p>
                      This service appears in{' '}
                      <strong className="text-[#091929] dark:text-[#F4F7FA]">{deleteReferences.quoteCount} quotation(s)</strong>{' '}
                      and{' '}
                      <strong className="text-[#091929] dark:text-[#F4F7FA]">{deleteReferences.projectCount} project(s)</strong>.
                      Permanent deletion is blocked to preserve historical records.
                    </p>
                    {deleteReferences.sampleRefs.length > 0 && (
                      <p className="font-mono text-[11px] text-[#008975] dark:text-[#00F6C5]">
                        Refs: {deleteReferences.sampleRefs.join(', ')}
                      </p>
                    )}
                    <p>Archive this service instead to hide it from the public website safely.</p>
                  </div>
                ) : (
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">
                    No quotations or projects reference this service. Permanent deletion cannot be undone. Any shared Media Library images will remain safe in the Media Library.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingService}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingService}
                onClick={() => void handleArchiveFromDeleteModal()}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-amber-400/40 bg-amber-500/15 text-amber-800 dark:text-amber-200 hover:bg-amber-500/25 cursor-pointer"
              >
                {deletingService ? 'Working...' : 'Archive Safely'}
              </button>
              {deleteReferences.quoteCount === 0 && deleteReferences.projectCount === 0 && (
                <button
                  type="button"
                  disabled={deletingService}
                  onClick={() => void handleConfirmDeleteService()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-500 text-white hover:bg-red-600 disabled:opacity-60 cursor-pointer"
                >
                  {deletingService ? 'Deleting...' : 'Delete Permanently'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === CREATE / EDIT CATEGORY MODAL === */}
      {editingCat && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveCategory}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
                {isNewCat ? 'Create Service Category' : `Edit "${editingCat.name}"`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {catFormError && (
                <div className="rounded-lg border border-red-400/50 bg-red-500/10 p-3 text-xs text-red-800 dark:text-red-200">
                  {catFormError}
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Category Name *</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editingCat.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditingCat((prev) =>
                      prev
                        ? {
                            ...prev,
                            name: val,
                            slug: !catSlugTouched && isNewCat ? slugifyId(val) : prev.slug,
                          }
                        : prev,
                    );
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Slug *</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editingCat.slug}
                  onChange={(e) => {
                    setCatSlugTouched(true);
                    setEditingCat({ ...editingCat, slug: slugifyId(e.target.value) });
                  }}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Description</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={editingCat.description}
                  onChange={(e) => setEditingCat({ ...editingCat, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] block">Cover Image (optional)</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={MAX_MEDIA_URL_LEN}
                    value={editingCat.imageUrl || ''}
                    onChange={(e) => setEditingCat({ ...editingCat, imageUrl: e.target.value })}
                    placeholder="https://... or pick from Media Library"
                    className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                  <button
                    type="button"
                    onClick={() => setPickerTarget('category')}
                    className="px-3 py-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>
                </div>
                {editingCat.imageUrl && (
                  <div className="w-full h-28 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden bg-[#F4F7FA] dark:bg-[#091929] mt-2">
                    <CmsImage src={editingCat.imageUrl} alt={editingCat.name} className="w-full h-full object-cover" />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Sort Order</span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={editingCat.sortOrder}
                    onChange={(e) => setEditingCat({ ...editingCat, sortOrder: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] mt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={editingCat.archived}
                    checked={!editingCat.archived && editingCat.published}
                    onChange={(e) => setEditingCat({ ...editingCat, published: e.target.checked })}
                    className="accent-[#00F6C5]"
                  />
                  Published publicly
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#DCE5EE] dark:border-[#16404A] flex justify-end gap-2.5 bg-[#F4F7FA]/50 dark:bg-[#091929]/50">
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={catSaving}
                className="px-5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
              >
                {catSaving ? 'Saving...' : isNewCat ? 'Create Category' : 'Save Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* === SAFE DELETE CATEGORY MODAL === */}
      {deleteCatTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-6 space-y-4">
            <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
              {deleteCatServiceList.length > 0
                ? `Cannot Delete "${deleteCatTarget.name}" Yet`
                : `Delete Category "${deleteCatTarget.name}"?`}
            </h3>

            {deleteCatServiceList.length > 0 ? (
              <div className="space-y-3 text-xs text-[#475569] dark:text-[#AABBC7]">
                <p>
                  <strong className="text-[#091929] dark:text-[#F4F7FA]">{deleteCatServiceList.length} service(s)</strong>{' '}
                  currently belong to this category. Reassign them to another category first before deleting.
                </p>
                {reassignOptions.length > 0 ? (
                  <div className="flex gap-2">
                    <select
                      aria-label="Reassign services to category"
                      value={reassignTargetName}
                      onChange={(e) => setReassignTargetName(e.target.value)}
                      className="flex-1 px-2.5 py-2 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      {reassignOptions.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={reassigning || !reassignTargetName}
                      onClick={() => void handleReassignBeforeDelete()}
                      className="px-3 py-2 font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-60 cursor-pointer"
                    >
                      {reassigning ? 'Moving...' : 'Move All'}
                    </button>
                  </div>
                ) : (
                  <p className="text-amber-700 dark:text-amber-300">Create another category first so these services can be reassigned.</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                This category has no assigned services and can be safely removed.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteCatTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Close
              </button>
              {deleteCatServiceList.length === 0 && (
                <button
                  type="button"
                  disabled={deletingCat}
                  onClick={() => void handleConfirmDeleteCategory()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-500 text-white hover:bg-red-600 cursor-pointer"
                >
                  {deletingCat ? 'Deleting...' : 'Delete Category'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === SHARED MEDIA LIBRARY PICKER === */}
      <MediaPickerModal
        open={pickerTarget !== null}
        assets={mediaAssets}
        defaultFolder="Services"
        onClose={() => setPickerTarget(null)}
        onAssetsChanged={onAssetsChanged || (async () => {})}
        onSelect={(url) => {
          if (pickerTarget === 'primary') {
            setPrimaryPreviewFailed(false);
            setEditing((prev) => (prev ? { ...prev, imageUrl: url } : prev));
          } else if (pickerTarget === 'gallery') {
            setEditing((prev) => {
              if (!prev) return prev;
              const next = Array.from(new Set([...(prev.galleryUrls || []), url])).slice(0, 8);
              return { ...prev, galleryUrls: next };
            });
          } else if (pickerTarget === 'og') {
            setEditing((prev) => (prev ? { ...prev, ogImageUrl: url } : prev));
          } else if (pickerTarget === 'category') {
            setEditingCat((prev) => (prev ? { ...prev, imageUrl: url } : prev));
          }
          setPickerTarget(null);
        }}
      />
    </div>
  );
}
