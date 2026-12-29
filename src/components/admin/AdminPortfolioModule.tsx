import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderPlus,
  Grid,
  Image as ImageIcon,
  Layers,
  List,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  PORTFOLIO_PUBLICATION_STATUSES,
  SUGGESTED_PORTFOLIO_CATEGORIES,
  type MediaAssetRecord,
  type PageRoute,
  type PortfolioCategoryRecord,
  type PortfolioGalleryItem,
  type PortfolioItem,
  type PortfolioPublicationStatus,
  type ServiceItem,
} from '../../types/models';
import {
  buildDuplicatePortfolioDraft,
  deletePortfolioCategorySafely,
  deletePortfolioProject,
  fetchAdminPortfolioCategories,
  getEffectivePortfolioStatus,
  getProjectDisplayImage,
  getProjectGallery,
  initializeSuggestedPortfolioCategories,
  reorderFeaturedPortfolioProjects,
  sanitizeSlug,
  savePortfolioCategory,
  savePortfolioProject,
  setPortfolioProjectStatus,
  syncFeaturedProjectsToHomepageDraft,
  togglePortfolioFeatured,
} from '../../lib/portfolioRepository';
import { formatDate, isValidSafeUrl } from '../../lib/format';
import { BrandedMedia } from '../BrandedMedia';
import { CmsImage } from '../CmsImage';
import { ProjectDetailModal } from '../ProjectDetailModal';
import { MediaPickerModal } from './AdminCmsPanels';

type ModuleTab = 'projects' | 'featured' | 'categories';
type SortMode = 'newest' | 'oldest' | 'alpha' | 'order';
type ViewMode = 'grid' | 'table';

const STATUS_BADGES: Record<PortfolioPublicationStatus, { label: string; cls: string }> = {
  published: {
    label: 'Published',
    cls: 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border-[#008975]/35 dark:border-[#00F6C5]/35',
  },
  draft: {
    label: 'Draft',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  },
  unpublished: {
    label: 'Unpublished',
    cls: 'bg-slate-500/20 text-[#475569] dark:text-[#AABBC7] border-[#DCE5EE] dark:border-[#16404A]',
  },
  archived: {
    label: 'Archived',
    cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
  },
};

function ConfirmModal({
  title,
  message,
  confirmLabel,
  danger = true,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
            aria-label="Close confirmation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">{message}</p>
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-60 ${
              danger
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'gd-admin-btn-primary'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface AdminPortfolioModuleProps {
  portfolio: PortfolioItem[];
  services: ServiceItem[];
  mediaAssets: MediaAssetRecord[];
  actorEmail?: string;
  onAssetsChanged: () => Promise<void>;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type PickerTarget =
  | null
  | { kind: 'cover' }
  | { kind: 'thumbnail' }
  | { kind: 'gallery' }
  | { kind: 'gallery-replace'; index: number }
  | { kind: 'video' }
  | { kind: 'document' };

function emptyProject(defaultCategory: string, defaultCategoryId: string | undefined, sortOrder: number, actorEmail?: string): PortfolioItem {
  return {
    id: `project-${Date.now()}`,
    title: '',
    slug: '',
    category: defaultCategory,
    categoryId: defaultCategoryId,
    projectType: '',
    clientName: '',
    completionDate: '',
    summary: '',
    description: '',
    coverImageUrl: '',
    mainMediaId: '',
    thumbnailUrl: '',
    thumbnailMediaId: '',
    galleryUrls: [],
    galleryItems: [],
    videoUrl: '',
    documentUrl: '',
    documentLabel: '',
    deliverablesLabel: '',
    servicesProvided: [],
    technologiesUsed: [],
    objectives: '',
    challenges: '',
    solution: '',
    results: '',
    liveUrl: '',
    externalUrl: '',
    caseStudyUrl: '',
    featured: false,
    featuredOrder: undefined,
    publicationStatus: 'draft',
    createdBy: actorEmail || '',
    isSample: false,
    sortOrder,
    active: false,
  };
}

export function AdminPortfolioModule({
  portfolio,
  services,
  mediaAssets,
  actorEmail,
  onAssetsChanged,
  onReload,
  onNotify,
}: AdminPortfolioModuleProps) {
  const [subTab, setSubTab] = useState<ModuleTab>('projects');
  const [categories, setCategories] = useState<PortfolioCategoryRecord[]>([]);
  const [catLoading, setCatLoading] = useState(false);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | PortfolioPublicationStatus>('all');
  const [featuredFilter, setFeaturedFilter] = useState<'all' | 'featured' | 'regular'>('all');
  const [sortMode, setSortMode] = useState<SortMode>('order');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  // Project Editor
  const [editing, setEditing] = useState<PortfolioItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [serviceInput, setServiceInput] = useState('');
  const [techInput, setTechInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  // Busy & Confirmation state
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | null
    | { kind: 'archive'; item: PortfolioItem }
    | { kind: 'delete'; item: PortfolioItem }
    | { kind: 'delete-category'; cat: PortfolioCategoryRecord }
  >(null);

  // Secure Live Preview modal
  const [previewProject, setPreviewProject] = useState<PortfolioItem | null>(null);
  const [previewMode, setPreviewMode] = useState<'detail' | 'card' | 'featured'>('detail');

  // Featured Order tab
  const [maxFeaturedHomepage, setMaxFeaturedHomepage] = useState(4);
  const [syncingHomepage, setSyncingHomepage] = useState(false);
  const [reorderingFeatured, setReorderingFeatured] = useState(false);

  // Categories tab
  const [catEditing, setCatEditing] = useState<PortfolioCategoryRecord | null>(null);
  const [catIsNew, setCatIsNew] = useState(false);
  const [catPrevName, setCatPrevName] = useState('');
  const [catSaving, setCatSaving] = useState(false);
  const [catError, setCatError] = useState('');
  const [initCatsBusy, setInitCatsBusy] = useState(false);

  const loadCategories = useCallback(async () => {
    setCatLoading(true);
    try {
      const list = await fetchAdminPortfolioCategories();
      setCategories(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load portfolio categories.');
    } finally {
      setCatLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  // Real KPI summary metrics from Firestore records only
  const kpis = useMemo(() => {
    let published = 0;
    let draft = 0;
    let unpublished = 0;
    let archived = 0;
    let featured = 0;
    for (const p of portfolio) {
      const st = getEffectivePortfolioStatus(p);
      if (st === 'published') published += 1;
      else if (st === 'draft') draft += 1;
      else if (st === 'unpublished') unpublished += 1;
      else if (st === 'archived') archived += 1;
      if (p.featured && st !== 'archived') featured += 1;
    }
    return {
      total: portfolio.length,
      published,
      draft,
      unpublished,
      archived,
      featured,
    };
  }, [portfolio]);

  const availableCategoryNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of categories) {
      if (!c.archived && c.name.trim() && !seen.has(c.name.trim().toLowerCase())) {
        seen.add(c.name.trim().toLowerCase());
        list.push(c.name.trim());
      }
    }
    for (const p of portfolio) {
      if (p.category.trim() && !seen.has(p.category.trim().toLowerCase())) {
        seen.add(p.category.trim().toLowerCase());
        list.push(p.category.trim());
      }
    }
    for (const s of SUGGESTED_PORTFOLIO_CATEGORIES) {
      if (!seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        list.push(s);
      }
    }
    return list;
  }, [categories, portfolio]);

  const categoryUsageCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of categories) {
      const count = portfolio.filter(
        (p) =>
          p.categoryId === c.id ||
          p.category.trim().toLowerCase() === c.name.trim().toLowerCase(),
      ).length;
      map.set(c.id, count);
    }
    return map;
  }, [categories, portfolio]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = portfolio.filter((p) => {
      const st = getEffectivePortfolioStatus(p);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (categoryFilter !== 'All' && p.category.trim().toLowerCase() !== categoryFilter.trim().toLowerCase()) {
        return false;
      }
      if (featuredFilter === 'featured' && !p.featured) return false;
      if (featuredFilter === 'regular' && p.featured) return false;
      if (q) {
        const hay = `${p.title} ${p.summary} ${p.description} ${p.category} ${p.clientName || ''} ${(p.technologiesUsed || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortMode === 'alpha') return a.title.localeCompare(b.title);
      if (sortMode === 'newest') {
        const ta = Date.parse(a.createdAt || a.updatedAt || '') || 0;
        const tb = Date.parse(b.createdAt || b.updatedAt || '') || 0;
        return tb - ta || a.sortOrder - b.sortOrder;
      }
      if (sortMode === 'oldest') {
        const ta = Date.parse(a.createdAt || a.updatedAt || '') || 0;
        const tb = Date.parse(b.createdAt || b.updatedAt || '') || 0;
        return ta - tb || a.sortOrder - b.sortOrder;
      }
      return a.sortOrder - b.sortOrder || a.title.localeCompare(b.title);
    });
    return list;
  }, [portfolio, search, categoryFilter, statusFilter, featuredFilter, sortMode]);

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, statusFilter, featuredFilter, sortMode, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedProjects = useMemo(
    () => filteredProjects.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredProjects, safePage, pageSize],
  );

  const featuredProjects = useMemo(
    () =>
      portfolio
        .filter((p) => p.featured && getEffectivePortfolioStatus(p) !== 'archived')
        .sort((a, b) => (a.featuredOrder ?? 999) - (b.featuredOrder ?? 999) || a.sortOrder - b.sortOrder),
    [portfolio],
  );

  const openNewProject = () => {
    const firstCat = categories.find((c) => !c.archived && c.active);
    const defaultName = firstCat?.name || 'Web Development';
    setIsNew(true);
    setSlugTouched(false);
    setFormError('');
    setServiceInput('');
    setTechInput('');
    setEditing(emptyProject(defaultName, firstCat?.id, portfolio.length + 1, actorEmail));
    setSubTab('projects');
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const openEditProject = (item: PortfolioItem) => {
    const status = getEffectivePortfolioStatus(item);
    const galleryItems = getProjectGallery(item);
    setIsNew(false);
    setSlugTouched(Boolean(item.slug));
    setFormError('');
    setServiceInput('');
    setTechInput('');
    setEditing({
      ...item,
      slug: item.slug || sanitizeSlug(item.title),
      publicationStatus: status,
      galleryItems,
      galleryUrls: galleryItems.map((g) => g.url),
      servicesProvided: [...(item.servicesProvided || [])],
      technologiesUsed: [...(item.technologiesUsed || [])],
    });
    setSubTab('projects');
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const handleDuplicate = async (item: PortfolioItem) => {
    setBusyId(item.id);
    try {
      const dup = buildDuplicatePortfolioDraft(item, portfolio, actorEmail);
      await savePortfolioProject(dup, true, { existingItems: portfolio, actorEmail });
      await onReload();
      onNotify(`Duplicated "${item.title}" as draft "${dup.title}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to duplicate project.');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickStatus = async (item: PortfolioItem, status: PortfolioPublicationStatus) => {
    setBusyId(item.id);
    try {
      await setPortfolioProjectStatus(item, status);
      await onReload();
      onNotify(`"${item.title}" marked as ${STATUS_BADGES[status].label}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update project status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFeatured = async (item: PortfolioItem) => {
    if (getEffectivePortfolioStatus(item) === 'archived') {
      onNotify('Restore an archived project before featuring it.');
      return;
    }
    setBusyId(item.id);
    try {
      const next = !item.featured;
      await togglePortfolioFeatured(item, next, next ? featuredProjects.length + 1 : undefined);
      await onReload();
      onNotify(next ? `"${item.title}" added to Featured Projects.` : `"${item.title}" removed from Featured Projects.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update featured flag.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveProject = async (e: React.FormEvent, forcedStatus?: PortfolioPublicationStatus) => {
    e.preventDefault();
    if (!editing) return;
    setFormError('');

    const status = forcedStatus || getEffectivePortfolioStatus(editing);
    if (editing.title.trim().length < 2) {
      setFormError('Project title must be at least 2 characters.');
      return;
    }
    if (!editing.category.trim()) {
      setFormError('Please select a project category.');
      return;
    }
    if (!editing.summary.trim()) {
      setFormError('Please enter a short description.');
      return;
    }
    if (status === 'published' && !editing.coverImageUrl.trim()) {
      setFormError('Add a main featured image from the Media Library before publishing.');
      return;
    }

    setSaving(true);
    try {
      const matchedCat = categories.find(
        (c) => c.name.trim().toLowerCase() === editing.category.trim().toLowerCase(),
      );
      await savePortfolioProject(
        {
          ...editing,
          categoryId: matchedCat?.id || editing.categoryId,
          publicationStatus: status,
          active: status === 'published',
        },
        isNew,
        { existingItems: portfolio, actorEmail },
      );
      setEditing(null);
      await onReload();
      onNotify(
        isNew
          ? `Project "${editing.title.trim()}" created as ${STATUS_BADGES[status].label}.`
          : `Project "${editing.title.trim()}" saved (${STATUS_BADGES[status].label}).`,
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save portfolio project.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    setBusyId(
      confirmAction.kind === 'delete-category' ? confirmAction.cat.id : confirmAction.item.id,
    );
    try {
      if (confirmAction.kind === 'archive') {
        await setPortfolioProjectStatus(confirmAction.item, 'archived');
        await onReload();
        onNotify(`Archived "${confirmAction.item.title}". History preserved.`);
      } else if (confirmAction.kind === 'delete') {
        await deletePortfolioProject(confirmAction.item);
        await onReload();
        onNotify(`Deleted "${confirmAction.item.title}".`);
      } else if (confirmAction.kind === 'delete-category') {
        await deletePortfolioCategorySafely(confirmAction.cat, portfolio);
        await loadCategories();
        await onReload();
        onNotify(`Deleted unused category "${confirmAction.cat.name}".`);
      }
      setConfirmAction(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  // Gallery helper handlers
  const moveGalleryItem = (from: number, to: number) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const list = [...(prev.galleryItems || [])];
      if (to < 0 || to >= list.length) return prev;
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      return { ...prev, galleryItems: list, galleryUrls: list.map((g) => g.url) };
    });
  };

  const removeGalleryItem = (idx: number) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const list = (prev.galleryItems || []).filter((_, i) => i !== idx);
      return { ...prev, galleryItems: list, galleryUrls: list.map((g) => g.url) };
    });
  };

  const updateGalleryAlt = (idx: number, altText: string) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const list = (prev.galleryItems || []).map((g, i) => (i === idx ? { ...g, altText } : g));
      return { ...prev, galleryItems: list };
    });
  };

  const setGalleryAsMain = (g: PortfolioGalleryItem) => {
    setEditing((prev) =>
      prev ? { ...prev, coverImageUrl: g.url, mainMediaId: g.mediaId || '' } : prev,
    );
    onNotify('Updated main featured image from gallery.');
  };

  const handleMediaPicked = (url: string, asset: MediaAssetRecord) => {
    if (!editing || !pickerTarget) return;
    if (pickerTarget.kind === 'cover') {
      setEditing({ ...editing, coverImageUrl: url, mainMediaId: asset.id });
    } else if (pickerTarget.kind === 'thumbnail') {
      setEditing({ ...editing, thumbnailUrl: url, thumbnailMediaId: asset.id });
    } else if (pickerTarget.kind === 'gallery') {
      const existing = editing.galleryItems || [];
      if (existing.length >= 12) {
        onNotify('Maximum of 12 gallery images per project reached.');
      } else {
        const next: PortfolioGalleryItem[] = [
          ...existing,
          { url, mediaId: asset.id, altText: asset.altText || asset.title || '' },
        ];
        setEditing({ ...editing, galleryItems: next, galleryUrls: next.map((g) => g.url) });
      }
    } else if (pickerTarget.kind === 'gallery-replace') {
      const next = (editing.galleryItems || []).map((g, i) =>
        i === pickerTarget.index
          ? { url, mediaId: asset.id, altText: g.altText || asset.altText || asset.title || '' }
          : g,
      );
      setEditing({ ...editing, galleryItems: next, galleryUrls: next.map((g) => g.url) });
    } else if (pickerTarget.kind === 'video') {
      setEditing({ ...editing, videoUrl: url });
    } else if (pickerTarget.kind === 'document') {
      setEditing({
        ...editing,
        documentUrl: url,
        documentLabel: editing.documentLabel || asset.title || 'Project Document',
      });
    }
    setPickerTarget(null);
  };

  // Featured reordering
  const handleMoveFeatured = async (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= featuredProjects.length) return;
    const ids = featuredProjects.map((p) => p.id);
    const [moved] = ids.splice(idx, 1);
    ids.splice(target, 0, moved);
    setReorderingFeatured(true);
    try {
      await reorderFeaturedPortfolioProjects(ids);
      await onReload();
      onNotify('Updated featured project display order.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reorder featured projects.');
    } finally {
      setReorderingFeatured(false);
    }
  };

  const handleSyncToHomepage = async () => {
    setSyncingHomepage(true);
    try {
      const ids = featuredProjects.map((p) => p.id).slice(0, maxFeaturedHomepage);
      const ok = await syncFeaturedProjectsToHomepageDraft(ids, maxFeaturedHomepage);
      if (ok) {
        onNotify(`Synced ${ids.length} featured project(s) to Homepage CMS draft.`);
      } else {
        onNotify('Initialize Homepage CMS first before syncing featured projects.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to sync featured projects.');
    } finally {
      setSyncingHomepage(false);
    }
  };

  // Category CRUD
  const handleInitCategories = async () => {
    setInitCatsBusy(true);
    try {
      const added = await initializeSuggestedPortfolioCategories(categories);
      await loadCategories();
      onNotify(
        added > 0
          ? `Added ${added} suggested portfolio categor${added === 1 ? 'y' : 'ies'}.`
          : 'All suggested portfolio categories already exist.',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not initialize categories.');
    } finally {
      setInitCatsBusy(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catEditing) return;
    setCatError('');
    setCatSaving(true);
    try {
      const renamedCount = await savePortfolioCategory(catEditing, catIsNew, {
        previousName: catPrevName,
        allProjects: portfolio,
        existingCategories: categories,
      });
      setCatEditing(null);
      await loadCategories();
      if (renamedCount > 0) await onReload();
      onNotify(
        catIsNew
          ? `Created category "${catEditing.name.trim()}".`
          : `Saved category "${catEditing.name.trim()}"${renamedCount > 0 ? ` and updated ${renamedCount} project(s)` : ''}.`,
      );
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Could not save category.');
    } finally {
      setCatSaving(false);
    }
  };

  const addChip = (
    raw: string,
    field: 'servicesProvided' | 'technologiesUsed',
    maxItems: number,
    clearFn: (v: string) => void,
  ) => {
    const clean = raw.trim();
    if (!clean || !editing) return;
    const current = editing[field] || [];
    if (current.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      clearFn('');
      return;
    }
    if (current.length >= maxItems) {
      onNotify(`Up to ${maxItems} items allowed here.`);
      return;
    }
    setEditing({ ...editing, [field]: [...current, clean] });
    clearFn('');
  };

  const previewBadgeLabel = previewProject
    ? getEffectivePortfolioStatus(previewProject) !== 'published'
      ? `${STATUS_BADGES[getEffectivePortfolioStatus(previewProject)].label.toUpperCase()} PREVIEW — NOT PUBLIC`
      : 'LIVE PREVIEW'
    : undefined;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#008975] dark:text-[#00F6C5]">Module 06 · Portfolio Management</p>
          <h2 className="text-2xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Our Work &amp; Case Studies</h2>
          <p className="text-sm text-[#475569] dark:text-[#AABBC7] mt-1">
            Create, categorize, preview, feature, and publish real portfolio projects connected directly to the public website, Homepage CMS, and Module 05 Media Library.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              void loadCategories();
              void onReload();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold gd-btn-secondary cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={openNewProject}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold gd-btn-primary cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Project
          </button>
        </div>
      </div>

      {/* Real Database KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Projects', value: kpis.total, accent: 'text-[#091929] dark:text-[#F4F7FA]' },
          { label: 'Published', value: kpis.published, accent: 'text-[#008975] dark:text-[#00F6C5]' },
          { label: 'Drafts', value: kpis.draft, accent: 'text-amber-700 dark:text-amber-300' },
          { label: 'Featured', value: kpis.featured, accent: 'text-[#008975] dark:text-[#00BFA5]' },
          { label: 'Archived', value: kpis.archived, accent: 'text-rose-700 dark:text-rose-300' },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] px-4 py-3.5"
          >
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">{card.label}</p>
            <p className={`text-2xl font-semibold tabular-nums mt-1 ${card.accent}`}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg w-fit">
        {(
          [
            { id: 'projects', label: `Projects (${portfolio.length})`, icon: Layers },
            { id: 'featured', label: `Featured Order (${featuredProjects.length})`, icon: Star },
            { id: 'categories', label: `Categories (${categories.length})`, icon: FolderPlus },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                active
                  ? 'bg-[#00F6C5] text-[#091929]'
                  : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ================= TAB: PROJECTS ================= */}
      {subTab === 'projects' && (
        <div className="space-y-6">
          {/* Add / Edit Form */}
          {editing && (
            <form
              ref={formRef}
              onSubmit={(e) => void handleSaveProject(e)}
              className="rounded-2xl border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-white dark:bg-[#0F2532] p-5 sm:p-6 space-y-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE5EE] dark:border-[#16404A] pb-4">
                <div>
                  <h3 className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA]">
                    {isNew ? 'Add New Portfolio Project' : `Edit Project: ${editing.title || 'Untitled'}`}
                  </h3>
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
                    Leave optional fields empty if not applicable. Only published projects appear on the public website.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewProject(editing);
                      setPreviewMode('card');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold gd-btn-secondary cursor-pointer"
                  >
                    <Grid className="w-3.5 h-3.5" />
                    Preview Card
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewProject(editing);
                      setPreviewMode('detail');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold gd-btn-secondary cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview Detail
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] p-1 cursor-pointer"
                    aria-label="Close project editor"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {formError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-800 dark:text-rose-200">
                  {formError}
                </div>
              )}

              {/* Section A: Basic Information */}
              <div className="space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
                  Basic Information
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Title *</span>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={editing.title}
                      onChange={(e) => {
                        const title = e.target.value;
                        setEditing((prev) =>
                          prev
                            ? {
                                ...prev,
                                title,
                                slug: slugTouched ? prev.slug : sanitizeSlug(title),
                              }
                            : prev,
                        );
                      }}
                      placeholder="e.g. Corporate Website & Booking Portal"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Slug</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={editing.slug || ''}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setEditing({ ...editing, slug: sanitizeSlug(e.target.value) });
                      }}
                      placeholder="auto-generated-from-title"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Category *</span>
                    <select
                      value={editing.category}
                      onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    >
                      {availableCategoryNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Type (optional)</span>
                    <input
                      type="text"
                      maxLength={80}
                      value={editing.projectType || ''}
                      onChange={(e) => setEditing({ ...editing, projectType: e.target.value })}
                      placeholder="e.g. Client Project, Concept Study, Internal Tool"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Client Name (optional)</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={editing.clientName || ''}
                      onChange={(e) => setEditing({ ...editing, clientName: e.target.value })}
                      placeholder="Only enter an approved real client name"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Completion Date (optional)</span>
                    <input
                      type="date"
                      value={editing.completionDate || ''}
                      onChange={(e) => setEditing({ ...editing, completionDate: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Short Description *</span>
                  <textarea
                    required
                    rows={2}
                    maxLength={360}
                    value={editing.summary}
                    onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
                    placeholder="Concise summary shown on portfolio cards and homepage showcase."
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Full Project Description</span>
                  <textarea
                    rows={4}
                    maxLength={4000}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    placeholder="Detailed project overview displayed inside the project details modal."
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                  />
                </label>
              </div>

              {/* Section B: Project Visuals (via Module 05 Media Library) */}
              <div className="space-y-4 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
                    Project Visuals &amp; Media Library
                  </h4>
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
                    Select existing files or upload new assets using the shared Module 05 Media Picker. Referenced files are protected from accidental deletion.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Main Featured Image */}
                  <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Main Featured Image *</span>
                      {editing.coverImageUrl && (
                        <button
                          type="button"
                          onClick={() => setEditing({ ...editing, coverImageUrl: '', mainMediaId: '' })}
                          className="text-[11px] text-rose-700 dark:text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="aspect-[16/10] rounded-lg overflow-hidden border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] flex items-center justify-center">
                      {editing.coverImageUrl ? (
                        <CmsImage
                          src={editing.coverImageUrl}
                          alt={editing.title || 'Main featured image'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-8 h-8 text-[#475569] dark:text-[#AABBC7]/40" />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerTarget({ kind: 'cover' })}
                      className="w-full px-3 py-2 text-xs font-semibold gd-btn-secondary cursor-pointer"
                    >
                      {editing.coverImageUrl ? 'Replace Main Image' : 'Select / Upload Main Image'}
                    </button>
                  </div>

                  {/* Optional Thumbnail */}
                  <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                        Card Thumbnail <span className="text-[#475569] dark:text-[#AABBC7] font-normal">(optional)</span>
                      </span>
                      {editing.thumbnailUrl && (
                        <button
                          type="button"
                          onClick={() => setEditing({ ...editing, thumbnailUrl: '', thumbnailMediaId: '' })}
                          className="text-[11px] text-rose-700 dark:text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Use Main Image
                        </button>
                      )}
                    </div>
                    <div className="aspect-[16/10] rounded-lg overflow-hidden border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] flex items-center justify-center">
                      {editing.thumbnailUrl || editing.coverImageUrl ? (
                        <CmsImage
                          src={editing.thumbnailUrl || editing.coverImageUrl}
                          alt="Thumbnail preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-8 h-8 text-[#475569] dark:text-[#AABBC7]/40" />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerTarget({ kind: 'thumbnail' })}
                      className="w-full px-3 py-2 text-xs font-semibold gd-btn-secondary cursor-pointer"
                    >
                      {editing.thumbnailUrl ? 'Replace Thumbnail' : 'Choose Separate Thumbnail'}
                    </button>
                  </div>
                </div>

                {/* Gallery Images (reorder, alt text, promote to main, remove) */}
                <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                        Additional Gallery Images ({(editing.galleryItems || []).length}/12)
                      </p>
                      <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                        Reorder images, edit alt text, replace, or promote any gallery image to the main featured image.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={(editing.galleryItems || []).length >= 12}
                      onClick={() => setPickerTarget({ kind: 'gallery' })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold gd-btn-secondary cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Gallery Image
                    </button>
                  </div>

                  {(editing.galleryItems || []).length === 0 ? (
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7]/75 py-3 text-center border border-dashed border-[#DCE5EE] dark:border-[#16404A] rounded-lg">
                      No extra gallery images attached yet. The main featured image will be shown alone.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {(editing.galleryItems || []).map((g, idx) => {
                        const isMain = g.url === editing.coverImageUrl;
                        return (
                          <div
                            key={`${g.url}-${idx}`}
                            className="flex gap-3 p-2.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532]"
                          >
                            <div className="w-20 h-16 rounded overflow-hidden bg-[#F4F7FA] dark:bg-[#091929] shrink-0">
                              <CmsImage src={g.url} alt={g.altText || `Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                            </div>
                            <div className="flex-1 min-w-0 space-y-1.5">
                              <input
                                type="text"
                                maxLength={200}
                                value={g.altText || ''}
                                onChange={(e) => updateGalleryAlt(idx, e.target.value)}
                                placeholder="Image alt text (optional)"
                                className="w-full px-2 py-1 text-[11px] rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                              />
                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveGalleryItem(idx, idx - 1)}
                                  className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                                  aria-label="Move gallery image up"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === (editing.galleryItems || []).length - 1}
                                  onClick={() => moveGalleryItem(idx, idx + 1)}
                                  className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                                  aria-label="Move gallery image down"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPickerTarget({ kind: 'gallery-replace', index: idx })}
                                  className="px-2 py-0.5 text-[10px] rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                                >
                                  Replace
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setGalleryAsMain(g)}
                                  className={`px-2 py-0.5 text-[10px] rounded border cursor-pointer ${
                                    isMain
                                      ? 'border-[#008975]/50 dark:border-[#00F6C5]/50 text-[#008975] dark:text-[#00F6C5] bg-[#008975]/10 dark:bg-[#00F6C5]/10'
                                      : 'border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5]'
                                  }`}
                                >
                                  {isMain ? 'Main' : 'Set Main'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeGalleryItem(idx)}
                                  className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                                  aria-label="Remove gallery image"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Optional Video & Document */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Optional Video URL</span>
                      <button
                        type="button"
                        onClick={() => setPickerTarget({ kind: 'video' })}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008975] dark:text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
                      >
                        <Video className="w-3 h-3" />
                        Pick from Library
                      </button>
                    </div>
                    <input
                      type="url"
                      maxLength={500}
                      value={editing.videoUrl || ''}
                      onChange={(e) => setEditing({ ...editing, videoUrl: e.target.value })}
                      placeholder="https://cdn.example.com/project-demo.mp4"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Optional Document / Brief</span>
                      <button
                        type="button"
                        onClick={() => setPickerTarget({ kind: 'document' })}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008975] dark:text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Pick PDF / Doc
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={1000}
                        value={editing.documentUrl || ''}
                        onChange={(e) => setEditing({ ...editing, documentUrl: e.target.value })}
                        placeholder="URL or /media/..."
                        className="px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                      />
                      <input
                        type="text"
                        maxLength={120}
                        value={editing.documentLabel || ''}
                        onChange={(e) => setEditing({ ...editing, documentLabel: e.target.value })}
                        placeholder="Button label"
                        className="px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section C: Project Details */}
              <div className="space-y-4 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
                  Project Details (Optional Sections Hidden When Blank)
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Services Provided */}
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] block">
                      Services Provided ({(editing.servicesProvided || []).length}/12)
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={serviceInput}
                        onChange={(e) => setServiceInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addChip(serviceInput, 'servicesProvided', 12, setServiceInput);
                          }
                        }}
                        placeholder="Add service & press Enter"
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => addChip(serviceInput, 'servicesProvided', 12, setServiceInput)}
                        className="px-3 py-1.5 text-xs gd-btn-secondary cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    {services.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {services.slice(0, 6).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => addChip(s.title, 'servicesProvided', 12, () => {})}
                            className="px-2 py-0.5 text-[10px] rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] hover:border-[#008975]/40 dark:hover:border-[#00F6C5]/40 cursor-pointer"
                          >
                            + {s.title}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {(editing.servicesProvided || []).map((val) => (
                        <span
                          key={val}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border border-[#008975]/30 dark:border-[#00F6C5]/30"
                        >
                          {val}
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                servicesProvided: (editing.servicesProvided || []).filter((x) => x !== val),
                              })
                            }
                            className="cursor-pointer hover:text-white"
                            aria-label={`Remove ${val}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Technologies Used */}
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] block">
                      Technologies Used ({(editing.technologiesUsed || []).length}/16)
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={techInput}
                        onChange={(e) => setTechInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addChip(techInput, 'technologiesUsed', 16, setTechInput);
                          }
                        }}
                        placeholder="e.g. React, TypeScript, Tailwind"
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => addChip(techInput, 'technologiesUsed', 16, setTechInput)}
                        className="px-3 py-1.5 text-xs gd-btn-secondary cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(editing.technologiesUsed || []).map((val) => (
                        <span
                          key={val}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] border border-[#DCE5EE] dark:border-[#16404A]"
                        >
                          {val}
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                technologiesUsed: (editing.technologiesUsed || []).filter((x) => x !== val),
                              })
                            }
                            className="cursor-pointer text-[#475569] dark:text-[#AABBC7] hover:text-white"
                            aria-label={`Remove ${val}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">
                    Short Deliverables Line (shown on cards)
                  </span>
                  <input
                    type="text"
                    maxLength={200}
                    value={editing.deliverablesLabel || ''}
                    onChange={(e) => setEditing({ ...editing, deliverablesLabel: e.target.value })}
                    placeholder="e.g. Web Architecture · Brand Guidelines · Responsive UI"
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Objectives</span>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={editing.objectives || ''}
                      onChange={(e) => setEditing({ ...editing, objectives: e.target.value })}
                      placeholder="What the project set out to achieve."
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Challenges (optional)</span>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={editing.challenges || ''}
                      onChange={(e) => setEditing({ ...editing, challenges: e.target.value })}
                      placeholder="Constraints or problems solved during execution."
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Solution (optional)</span>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={editing.solution || ''}
                      onChange={(e) => setEditing({ ...editing, solution: e.target.value })}
                      placeholder="Design, architecture, or delivery approach applied."
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Results (optional)</span>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={editing.results || ''}
                      onChange={(e) => setEditing({ ...editing, results: e.target.value })}
                      placeholder="Only include verified outcomes; leave blank if none."
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* Section D: External Links */}
              <div className="space-y-4 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
                  External Links (Validated HTTPS/HTTP Only)
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Live Website URL</span>
                    <input
                      type="url"
                      maxLength={500}
                      value={editing.liveUrl || ''}
                      onChange={(e) => setEditing({ ...editing, liveUrl: e.target.value })}
                      placeholder="https://example.com"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">External Project URL</span>
                    <input
                      type="url"
                      maxLength={500}
                      value={editing.externalUrl || ''}
                      onChange={(e) => setEditing({ ...editing, externalUrl: e.target.value })}
                      placeholder="https://github.com/..."
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Case Study URL</span>
                    <input
                      type="url"
                      maxLength={500}
                      value={editing.caseStudyUrl || ''}
                      onChange={(e) => setEditing({ ...editing, caseStudyUrl: e.target.value })}
                      placeholder="https://..."
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* Section E: Status & Ordering */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A] items-end">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Publication Status</span>
                  <select
                    value={getEffectivePortfolioStatus(editing)}
                    onChange={(e) => {
                      const next = e.target.value as PortfolioPublicationStatus;
                      setEditing({
                        ...editing,
                        publicationStatus: next,
                        active: next === 'published',
                        ...(next === 'archived' ? { featured: false } : {}),
                      });
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                  >
                    {PORTFOLIO_PUBLICATION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {STATUS_BADGES[st].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Manual Display Order</span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={editing.sortOrder}
                    onChange={(e) =>
                      setEditing({ ...editing, sortOrder: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                  />
                </label>

                <label className="flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.featured)}
                    disabled={getEffectivePortfolioStatus(editing) === 'archived'}
                    onChange={(e) => setEditing({ ...editing, featured: e.target.checked })}
                    className="accent-[#00F6C5] w-4 h-4"
                  />
                  Mark as Featured Project
                </label>

                <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#AABBC7] py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.isSample)}
                    onChange={(e) => setEditing({ ...editing, isSample: e.target.checked })}
                    className="accent-[#00F6C5] w-4 h-4"
                  />
                  Label as Sample Showcase
                </label>
              </div>

              {/* Form Footer Actions */}
              <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={(e) => void handleSaveProject(e, 'draft')}
                  className="px-4 py-2 text-sm font-semibold rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 cursor-pointer disabled:opacity-60"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={(e) => void handleSaveProject(e, 'published')}
                  className="px-4 py-2 text-sm gd-btn-primary cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save & Publish'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer disabled:opacity-60"
                >
                  Save Changes
                </button>
              </div>
            </form>
          )}

          {/* Filter & Control Toolbar */}
          <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-4 relative">
                <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title, description, client, tech..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="md:col-span-2 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
              >
                <option value="All">All Categories</option>
                {availableCategoryNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | PortfolioPublicationStatus)}
                aria-label="Filter by status"
                className="md:col-span-2 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
              >
                <option value="all">All Statuses</option>
                {PORTFOLIO_PUBLICATION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_BADGES[st].label}
                  </option>
                ))}
              </select>

              <select
                value={featuredFilter}
                onChange={(e) => setFeaturedFilter(e.target.value as 'all' | 'featured' | 'regular')}
                aria-label="Filter by featured status"
                className="md:col-span-2 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
              >
                <option value="all">All Visibility</option>
                <option value="featured">Featured Only</option>
                <option value="regular">Non-Featured</option>
              </select>

              <div className="md:col-span-2 flex items-center gap-2 justify-end">
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="Sort projects"
                  className="flex-1 min-w-0 px-2 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] focus:border-[#00F6C5] focus:outline-none"
                >
                  <option value="order">Manual Order</option>
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="alpha">A–Z</option>
                </select>
                <div className="inline-flex rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`p-1.5 rounded cursor-pointer ${
                      viewMode === 'grid' ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#475569] dark:text-[#AABBC7]'
                    }`}
                    aria-label="Grid view"
                  >
                    <Grid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`p-1.5 rounded cursor-pointer ${
                      viewMode === 'table' ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#475569] dark:text-[#AABBC7]'
                    }`}
                    aria-label="Table view"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Empty State */}
          {filteredProjects.length === 0 ? (
            <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-12 text-center space-y-3">
              <ImageIcon className="w-10 h-10 text-[#475569] dark:text-[#AABBC7]/40 mx-auto" />
              <p className="text-base font-medium text-[#091929] dark:text-[#F4F7FA]">
                {portfolio.length === 0
                  ? 'No portfolio projects saved in the database yet.'
                  : 'No projects match the current filters.'}
              </p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] max-w-md mx-auto">
                {portfolio.length === 0
                  ? 'Click Add Project to create your first real portfolio item using the Module 05 Media Library.'
                  : 'Adjust search, category, status, or featured filters to see other projects.'}
              </p>
              {portfolio.length === 0 && (
                <button
                  type="button"
                  onClick={openNewProject}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold gd-btn-primary cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add First Project
                </button>
              )}
            </div>
          ) : viewMode === 'grid' ? (
            /* GRID VIEW */
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {paginatedProjects.map((item) => {
                const st = getEffectivePortfolioStatus(item);
                const badge = STATUS_BADGES[st];
                const isBusy = busyId === item.id;
                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[16/10] bg-[#F4F7FA] dark:bg-[#091929] border-b border-[#DCE5EE] dark:border-[#16404A]">
                      {getProjectDisplayImage(item) ? (
                        <CmsImage
                          src={getProjectDisplayImage(item)}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#475569] dark:text-[#AABBC7]/40">
                          <ImageIcon className="w-8 h-8" />
                        </div>
                      )}
                      <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                        <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {item.featured && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA]/85 dark:bg-[#091929]/85 text-[#008975] dark:text-[#00F6C5]">
                            <Star className="w-2.5 h-2.5 fill-current" />
                            Featured
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-4 flex flex-col flex-1 gap-3">
                      <div className="space-y-1 flex-1">
                        <p className="text-[11px] text-[#008975] dark:text-[#00BFA5] font-medium">{item.category}</p>
                        <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] line-clamp-2">
                          {item.title}
                        </h3>
                        <p className="text-xs text-[#475569] dark:text-[#AABBC7] line-clamp-2">{item.summary}</p>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-[#475569] dark:text-[#AABBC7] pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
                        <span>Created: {formatDate(item.createdAt)}</span>
                        <span>Updated: {formatDate(item.updatedAt)}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditProject(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewProject(item);
                            setPreviewMode('detail');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Preview
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleFeatured(item)}
                          title={item.featured ? 'Remove from featured' : 'Mark as featured'}
                          className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-40 ${
                            item.featured
                              ? 'border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5]'
                              : 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5]'
                          }`}
                          aria-label={item.featured ? 'Unfeature project' : 'Feature project'}
                        >
                          <Star className={`w-3.5 h-3.5 ${item.featured ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDuplicate(item)}
                          title="Duplicate as draft"
                          className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer disabled:opacity-40"
                          aria-label="Duplicate project"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        {st !== 'published' && st !== 'archived' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickStatus(item, 'published')}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 cursor-pointer disabled:opacity-40"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Publish
                          </button>
                        )}
                        {st === 'published' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickStatus(item, 'unpublished')}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer disabled:opacity-40"
                          >
                            <EyeOff className="w-3 h-3" />
                            Unpublish
                          </button>
                        )}
                        {st === 'archived' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickStatus(item, 'draft')}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] cursor-pointer disabled:opacity-40"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmAction({ kind: 'archive', item })}
                            className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer disabled:opacity-40"
                            aria-label="Archive project"
                            title="Archive project"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmAction({ kind: 'delete', item })}
                          className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40"
                          aria-label="Delete project"
                          title="Delete project"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* TABLE VIEW */
            <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/70 dark:bg-[#091929]/70 text-[#475569] dark:text-[#AABBC7]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Project</th>
                    <th className="px-3 py-3 font-semibold">Category</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Featured</th>
                    <th className="px-3 py-3 font-semibold">Created</th>
                    <th className="px-3 py-3 font-semibold">Updated</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                  {paginatedProjects.map((item) => {
                    const st = getEffectivePortfolioStatus(item);
                    const badge = STATUS_BADGES[st];
                    const isBusy = busyId === item.id;
                    return (
                      <tr key={item.id} className="hover:bg-[#EEF3F7]/40 dark:hover:bg-[#091929]/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3 min-w-[200px]">
                            <div className="w-12 h-9 rounded overflow-hidden border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] shrink-0">
                              {getProjectDisplayImage(item) ? (
                                <CmsImage
                                  src={getProjectDisplayImage(item)}
                                  alt={item.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[#475569] dark:text-[#AABBC7]/40">
                                  <ImageIcon className="w-4 h-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] truncate max-w-[220px]">
                                {item.title}
                              </p>
                              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] font-mono truncate max-w-[220px]">
                                /{item.slug || sanitizeSlug(item.title)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[#475569] dark:text-[#AABBC7] whitespace-nowrap">{item.category}</td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isBusy || st === 'archived'}
                            onClick={() => void handleToggleFeatured(item)}
                            className={`inline-flex items-center gap-1 text-[11px] cursor-pointer disabled:opacity-40 ${
                              item.featured ? 'text-[#008975] dark:text-[#00F6C5]' : 'text-[#475569] dark:text-[#AABBC7]'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${item.featured ? 'fill-current' : ''}`} />
                            {item.featured ? 'Yes' : 'No'}
                          </button>
                        </td>
                        <td className="px-3 py-3 text-[#475569] dark:text-[#AABBC7] whitespace-nowrap">
                          {formatDate(item.createdAt)}
                        </td>
                        <td className="px-3 py-3 text-[#475569] dark:text-[#AABBC7] whitespace-nowrap">
                          {formatDate(item.updatedAt)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewProject(item);
                                setPreviewMode('detail');
                              }}
                              className="p-1.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                              aria-label="Preview project"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditProject(item)}
                              className="p-1.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                              aria-label="Edit project"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDuplicate(item)}
                              className="p-1.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                              aria-label="Duplicate project"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {st === 'archived' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleQuickStatus(item, 'draft')}
                                className="p-1.5 rounded border border-[#008975]/40 dark:border-[#00F6C5]/40 text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                                aria-label="Restore project"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmAction({ kind: 'archive', item })}
                                className="p-1.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-amber-700 dark:text-amber-300 cursor-pointer"
                                aria-label="Archive project"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmAction({ kind: 'delete', item })}
                              className="p-1.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-rose-700 dark:text-rose-300 cursor-pointer"
                              aria-label="Delete project"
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
          )}

          {/* Pagination */}
          {filteredProjects.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#475569] dark:text-[#AABBC7]">
              <div className="flex items-center gap-2">
                <span>
                  Showing {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredProjects.length)} of {filteredProjects.length}
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  aria-label="Items per page"
                  className="px-2 py-1 rounded bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  <option value={12}>12 / page</option>
                  <option value={24}>24 / page</option>
                  <option value={48}>48 / page</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span>
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB: FEATURED ORDER ================= */}
      {subTab === 'featured' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Featured Projects &amp; Homepage Sync
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Order featured projects below and sync them directly to the Homepage CMS draft without creating duplicate records.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#AABBC7]">
                <span>Max on homepage</span>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={maxFeaturedHomepage}
                  onChange={(e) =>
                    setMaxFeaturedHomepage(Math.max(2, Math.min(8, Number(e.target.value) || 4)))
                  }
                  className="w-16 px-2 py-1.5 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] text-center"
                />
              </label>
              <button
                type="button"
                disabled={syncingHomepage || featuredProjects.length === 0}
                onClick={() => void handleSyncToHomepage()}
                className="px-4 py-2 text-xs font-semibold gd-btn-primary cursor-pointer disabled:opacity-50"
              >
                {syncingHomepage ? 'Syncing...' : 'Sync to Homepage Draft'}
              </button>
            </div>
          </div>

          {featuredProjects.length === 0 ? (
            <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-10 text-center space-y-2">
              <Star className="w-8 h-8 text-[#475569] dark:text-[#AABBC7]/40 mx-auto" />
              <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA]">No projects marked as featured yet.</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Use the star button on any project in the Projects tab to feature it here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Reorder list */}
              <div className="lg:col-span-5 space-y-2.5">
                {featuredProjects.map((item, idx) => {
                  const st = getEffectivePortfolioStatus(item);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-3"
                    >
                      <span className="w-6 h-6 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[11px] font-mono text-[#008975] dark:text-[#00F6C5] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="w-12 h-9 rounded overflow-hidden bg-[#F4F7FA] dark:bg-[#091929] shrink-0">
                        <CmsImage
                          src={getProjectDisplayImage(item)}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{item.title}</p>
                        <p className="text-[10px] text-[#475569] dark:text-[#AABBC7]">
                          {item.category} ·{' '}
                          <span className={st === 'published' ? 'text-[#008975] dark:text-[#00F6C5]' : 'text-amber-700 dark:text-amber-300'}>
                            {STATUS_BADGES[st].label}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={reorderingFeatured || idx === 0}
                          onClick={() => void handleMoveFeatured(idx, -1)}
                          className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                          aria-label="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={reorderingFeatured || idx === featuredProjects.length - 1}
                          onClick={() => void handleMoveFeatured(idx, 1)}
                          className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                          aria-label="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleFeatured(item)}
                          className="p-1 rounded border border-[#DCE5EE] dark:border-[#16404A] text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                          aria-label="Remove from featured"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Featured Homepage Presentation Preview */}
              <div className="lg:col-span-7 space-y-3">
                <p className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">
                  Featured Presentation Preview (first {maxFeaturedHomepage} published items appear on Homepage)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {featuredProjects.slice(0, maxFeaturedHomepage).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPreviewProject(item);
                        setPreviewMode('detail');
                      }}
                      className="text-left rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden cursor-pointer hover:border-[#008975]/60 dark:hover:border-[#00F6C5]/60 transition-colors"
                    >
                      <BrandedMedia
                        src={getProjectDisplayImage(item)}
                        alt={item.title}
                        className="aspect-[4/3] border-b border-[#DCE5EE] dark:border-[#16404A]"
                      />
                      <div className="p-4">
                        <p className="text-[11px] text-[#008975] dark:text-[#00BFA5]">{item.category}</p>
                        <h4 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] mt-0.5 flex items-center justify-between gap-2">
                          <span className="truncate">{item.title}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5] shrink-0" />
                        </h4>
                        <p className="text-xs text-[#475569] dark:text-[#AABBC7] line-clamp-2 mt-1">{item.summary}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB: CATEGORIES ================= */}
      {subTab === 'categories' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Project Categories</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Renaming a category automatically updates assigned projects. Categories referenced by projects cannot be deleted.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={initCatsBusy}
                onClick={() => void handleInitCategories()}
                className="px-3 py-2 text-xs font-semibold gd-btn-secondary cursor-pointer disabled:opacity-60"
              >
                {initCatsBusy ? 'Initializing...' : 'Init 9 Suggested Categories'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCatIsNew(true);
                  setCatPrevName('');
                  setCatError('');
                  setCatEditing({
                    id: '',
                    name: '',
                    slug: '',
                    description: '',
                    sortOrder: categories.length + 1,
                    active: true,
                    archived: false,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold gd-btn-primary cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Category
              </button>
            </div>
          </div>

          {catEditing && (
            <form
              onSubmit={(e) => void handleSaveCategory(e)}
              className="rounded-2xl border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-white dark:bg-[#0F2532] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  {catIsNew ? 'Create Portfolio Category' : `Edit Category: ${catPrevName}`}
                </h4>
                <button
                  type="button"
                  onClick={() => setCatEditing(null)}
                  className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {catError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                  {catError}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#091929] dark:text-[#F4F7FA]">Name *</span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={catEditing.name}
                    onChange={(e) =>
                      setCatEditing({
                        ...catEditing,
                        name: e.target.value,
                        slug: catIsNew ? sanitizeSlug(e.target.value) : catEditing.slug,
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#091929] dark:text-[#F4F7FA]">Slug</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={catEditing.slug}
                    onChange={(e) => setCatEditing({ ...catEditing, slug: sanitizeSlug(e.target.value) })}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#091929] dark:text-[#F4F7FA]">Order</span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={catEditing.sortOrder}
                    onChange={(e) => setCatEditing({ ...catEditing, sortOrder: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-[#091929] dark:text-[#F4F7FA]">Description</span>
                <input
                  type="text"
                  maxLength={400}
                  value={catEditing.description}
                  onChange={(e) => setCatEditing({ ...catEditing, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <div className="flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={catEditing.active}
                    onChange={(e) => setCatEditing({ ...catEditing, active: e.target.checked })}
                    className="accent-[#00F6C5]"
                  />
                  Visible on public portfolio filter
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCatEditing(null)}
                    className="px-3 py-1.5 text-xs gd-btn-secondary cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={catSaving}
                    className="px-4 py-1.5 text-xs gd-btn-primary cursor-pointer disabled:opacity-60"
                  >
                    {catSaving ? 'Saving...' : 'Save Category'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {catLoading ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Loading categories...</p>
          ) : categories.length === 0 ? (
            <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-10 text-center space-y-2">
              <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA]">No persistent categories created yet.</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Click &ldquo;Init 9 Suggested Categories&rdquo; above or create your own category.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {categories.map((cat) => {
                const count = categoryUsageCounts.get(cat.id) || 0;
                return (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">{cat.name}</h4>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5] shrink-0">
                          {count} project{count === 1 ? '' : 's'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-[#475569] dark:text-[#AABBC7]/75">/{cat.slug}</p>
                      {cat.description && (
                        <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">{cat.description}</p>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
                      <span className={`text-[10px] ${cat.active ? 'text-[#008975] dark:text-[#00F6C5]' : 'text-[#475569] dark:text-[#AABBC7]'}`}>
                        {cat.active ? 'Public filter active' : 'Hidden'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCatIsNew(false);
                            setCatPrevName(cat.name);
                            setCatError('');
                            setCatEditing({ ...cat });
                          }}
                          className="px-2.5 py-1 text-[11px] rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={count > 0}
                          title={
                            count > 0
                              ? `Cannot delete: ${count} project(s) use this category`
                              : 'Delete unused category'
                          }
                          onClick={() => setConfirmAction({ kind: 'delete-category', cat })}
                          className="p-1.5 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                          aria-label={`Delete ${cat.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Shared Module 05 Media Picker */}
      <MediaPickerModal
        open={Boolean(pickerTarget)}
        assets={mediaAssets}
        defaultFolder={
          pickerTarget?.kind === 'document' ? 'Client Documents' : 'Portfolio Images'
        }
        acceptKinds={
          pickerTarget?.kind === 'video'
            ? ['video']
            : pickerTarget?.kind === 'document'
              ? ['document']
              : ['image']
        }
        title={
          pickerTarget?.kind === 'video'
            ? 'Select Video Link from Media Library'
            : pickerTarget?.kind === 'document'
              ? 'Select Document from Media Library'
              : 'Select or Upload Project Image'
        }
        onClose={() => setPickerTarget(null)}
        onSelect={handleMediaPicked}
        onAssetsChanged={onAssetsChanged}
      />

      {/* Secure Live Preview Switcher (uses real public ProjectDetailModal!) */}
      {previewProject && previewMode === 'detail' && (
        <ProjectDetailModal
          project={previewProject}
          previewBadge={previewBadgeLabel}
          onClose={() => setPreviewProject(null)}
          onNavigate={(_route: PageRoute) => {
            onNotify('Preview mode: public navigation disabled.');
          }}
        />
      )}
      {previewProject && previewMode !== 'detail' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewProject(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">{previewBadgeLabel}</span>
              <button
                type="button"
                onClick={() => setPreviewProject(null)}
                className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden">
              <BrandedMedia
                src={getProjectDisplayImage(previewProject)}
                alt={previewProject.title}
                className="aspect-[4/3] border-b border-[#DCE5EE] dark:border-[#16404A]"
              />
              <div className="p-5 space-y-2">
                <p className="text-xs text-[#008975] dark:text-[#00BFA5]">{previewProject.category}</p>
                <h4 className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA]">{previewProject.title}</h4>
                <p className="text-sm text-[#475569] dark:text-[#AABBC7]">{previewProject.summary}</p>
                {previewProject.liveUrl && isValidSafeUrl(previewProject.liveUrl) && (
                  <a
                    href={previewProject.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#008975] dark:text-[#00F6C5] underline underline-offset-2"
                  >
                    Live Website <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <ConfirmModal
          title={
            confirmAction.kind === 'archive'
              ? 'Archive Project?'
              : confirmAction.kind === 'delete'
                ? 'Permanently Delete Project?'
                : 'Delete Unused Category?'
          }
          message={
            confirmAction.kind === 'archive'
              ? `Archive "${confirmAction.item.title}"? It will be hidden from the public website and homepage while keeping all details intact so you can restore it later.`
              : confirmAction.kind === 'delete'
                ? `Permanently delete "${confirmAction.item.title}"? This removes the record from Firestore. Media Library files remain safely stored.`
                : `Delete unused category "${confirmAction.cat.name}"?`
          }
          confirmLabel={
            confirmAction.kind === 'archive'
              ? 'Archive Project'
              : confirmAction.kind === 'delete'
                ? 'Delete Permanently'
                : 'Delete Category'
          }
          danger={confirmAction.kind !== 'archive'}
          busy={Boolean(busyId)}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => void handleConfirmAction()}
        />
      )}
    </div>
  );
}
