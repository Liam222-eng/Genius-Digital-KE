import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Film,
  FolderOpen,
  FolderPlus,
  Grid3X3,
  Image as ImageIcon,
  Link2,
  List,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  MEDIA_FOLDERS,
  SUGGESTED_MEDIA_FOLDERS,
  type BlogPostRecord,
  type MediaAssetRecord,
  type MediaAssetStatus,
  type MediaFileCategory,
  type MediaFolderRecord,
  type MediaVisibility,
  type PortfolioItem,
  type ServiceItem,
  type SiteSettings,
} from '../../types/models';
import { formatDate, slugifyId } from '../../lib/format';
import { MAX_MEDIA_URL_LEN } from '../../lib/cmsRepository';
import {
  classifyMediaKind,
  createMediaFolder,
  deleteEmptyMediaFolder,
  deleteMediaAssetSafely,
  fetchMediaBlobUrlForPreview,
  fetchMediaFolders,
  findMediaAssetReferences,
  formatFileSize,
  initializeSuggestedFolders,
  renameMediaFolder,
  saveExternalMediaRecord,
  updateMediaAssetDetails,
  UPLOAD_ACCEPT_ATTR,
  uploadMediaAssetFile,
  type MediaReferenceHit,
} from '../../lib/mediaRepository';
import { CmsImage } from '../CmsImage';

interface AdminMediaLibraryModuleProps {
  assets: MediaAssetRecord[];
  mediaBlobConfigured: boolean;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  blogPosts: BlogPostRecord[];
  settings: SiteSettings | null;
  onReload: () => Promise<void>;
  onNotify?: (msg: string) => void;
}

type ViewMode = 'grid' | 'list';
type TypeFilter = 'all' | MediaFileCategory;
type StatusFilter = 'active' | 'archived' | 'all';
type SortKey = 'newest' | 'oldest' | 'nameAsc' | 'sizeDesc';

interface UploadQueueItem {
  id: string;
  fileName: string;
  progress: number;
  stage: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
}

function fileExtLabel(fileName?: string, mimeType?: string): string {
  const ext = (fileName || '').split('.').pop();
  if (ext && ext.length <= 5 && ext !== fileName) return ext.toUpperCase();
  if (mimeType?.includes('pdf')) return 'PDF';
  if (mimeType?.includes('svg')) return 'SVG';
  if (mimeType?.includes('video')) return 'VIDEO';
  return 'FILE';
}

function renderFilePreviewIcon(asset: MediaAssetRecord, large = false) {
  const kind = asset.mediaKind || classifyMediaKind(asset.mimeType, asset.fileName, asset.url);
  const iconCls = large ? 'w-12 h-12' : 'w-8 h-8';
  const ext = fileExtLabel(asset.fileName, asset.mimeType);
  if (kind === 'video') {
    return (
      <div className="flex flex-col items-center gap-1.5 text-[#008975] dark:text-[#00F6C5]">
        <Film className={iconCls} />
        <span className="text-[10px] font-semibold tracking-wider text-[#475569] dark:text-[#AABBC7]">{ext}</span>
      </div>
    );
  }
  if (asset.mimeType.includes('spreadsheet') || asset.mimeType.includes('excel') || ext === 'CSV' || ext === 'XLS' || ext === 'XLSX') {
    return (
      <div className="flex flex-col items-center gap-1.5 text-[#008975] dark:text-[#00BFA5]">
        <FileSpreadsheet className={iconCls} />
        <span className="text-[10px] font-semibold tracking-wider text-[#475569] dark:text-[#AABBC7]">{ext}</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1.5 text-[#008975] dark:text-[#00BFA5]">
      <FileText className={iconCls} />
      <span className="text-[10px] font-semibold tracking-wider text-[#475569] dark:text-[#AABBC7]">{ext}</span>
    </div>
  );
}

export function AdminMediaLibraryModule({
  assets,
  mediaBlobConfigured,
  services,
  portfolio,
  blogPosts,
  settings,
  onReload,
  onNotify,
}: AdminMediaLibraryModuleProps) {
  // Real folders from Firestore
  const [folders, setFolders] = useState<MediaFolderRecord[]>([]);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [folderError, setFolderError] = useState('');
  const [initFoldersBusy, setInitFoldersBusy] = useState(false);

  // Create / rename / delete folder modals
  const [folderModal, setFolderModal] = useState<{
    mode: 'create' | 'rename';
    target?: MediaFolderRecord;
    name: string;
    description: string;
  } | null>(null);
  const [folderModalBusy, setFolderModalBusy] = useState(false);
  const [folderModalErr, setFolderModalErr] = useState('');
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<MediaFolderRecord | null>(null);
  const [deletingFolder, setDeletingFolder] = useState(false);

  // Gallery filters & pagination
  const [selectedFolder, setSelectedFolder] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [pageSize, setPageSize] = useState(12);
  const [page, setPage] = useState(1);

  // Feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState('');
  const [bannerErr, setBannerErr] = useState('');

  // Upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTab, setUploadTab] = useState<'files' | 'link'>('files');
  const [uploadFolder, setUploadFolder] = useState('General Media');
  const [uploadVisibility, setUploadVisibility] = useState<MediaVisibility>('public');
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [extUrl, setExtUrl] = useState('');
  const [extTitle, setExtTitle] = useState('');
  const [extKind, setExtKind] = useState<MediaFileCategory>('image');
  const [extTags, setExtTags] = useState('');
  const [extBusy, setExtBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Details & editing drawer/modal
  const [detailAsset, setDetailAsset] = useState<MediaAssetRecord | null>(null);
  const [detailDraft, setDetailDraft] = useState<{
    title: string;
    folder: string;
    altText: string;
    caption: string;
    description: string;
    tagsText: string;
    visibility: MediaVisibility;
    status: MediaAssetStatus;
  } | null>(null);
  const [detailSaving, setDetailSaving] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailPreviewBlobUrl, setDetailPreviewBlobUrl] = useState<string | null>(null);
  const [detailPreviewLoading, setDetailPreviewLoading] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  // Safe delete reference check modal
  const [deleteTarget, setDeleteTarget] = useState<MediaAssetRecord | null>(null);
  const [refScanning, setRefScanning] = useState(false);
  const [refHits, setRefHits] = useState<MediaReferenceHit[]>([]);
  const [deletingAsset, setDeletingAsset] = useState(false);

  const loadFolders = useCallback(async () => {
    setFoldersLoading(true);
    setFolderError('');
    try {
      const list = await fetchMediaFolders();
      setFolders(list);
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : 'Could not load folders.');
    } finally {
      setFoldersLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders]);

  const notify = useCallback(
    (msg: string, isError = false) => {
      if (isError) {
        setBannerErr(msg);
        setBannerMsg('');
      } else {
        setBannerMsg(msg);
        setBannerErr('');
      }
      onNotify?.(msg);
    },
    [onNotify],
  );

  // Folder names list for dropdowns (real folders + any legacy folder labels currently on assets)
  const folderOptions = useMemo(() => {
    const names = new Set<string>();
    if (folders.length > 0) {
      for (const f of folders) names.add(f.name);
    } else {
      for (const n of SUGGESTED_MEDIA_FOLDERS) names.add(n);
    }
    for (const a of assets) {
      if (a.folder) names.add(String(a.folder));
    }
    for (const n of MEDIA_FOLDERS) {
      if (assets.some((a) => a.folder === n)) names.add(n);
    }
    return Array.from(names);
  }, [folders, assets]);

  const missingSuggestedCount = useMemo(() => {
    const slugs = new Set(folders.map((f) => f.slug.toLowerCase()));
    const names = new Set(folders.map((f) => f.name.trim().toLowerCase()));
    return SUGGESTED_MEDIA_FOLDERS.filter(
      (n) => !slugs.has(slugifyId(n).toLowerCase()) && !names.has(n.toLowerCase()),
    ).length;
  }, [folders]);

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assets) {
      const key = String(a.folder || 'General Media');
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [assets]);

  // Real summary KPIs computed strictly from stored assets
  const summary = useMemo(() => {
    let images = 0;
    let videos = 0;
    let documents = 0;
    let totalBytes = 0;
    let externalCount = 0;
    let archivedCount = 0;
    for (const a of assets) {
      if (a.status === 'archived') archivedCount += 1;
      const kind = a.mediaKind || classifyMediaKind(a.mimeType, a.fileName, a.url);
      if (kind === 'image') images += 1;
      else if (kind === 'video') videos += 1;
      else documents += 1;
      if (a.storageType === 'inline') totalBytes += Number(a.sizeBytes) || 0;
      else externalCount += 1;
    }
    return {
      total: assets.length,
      images,
      videos,
      documents,
      totalBytes,
      externalCount,
      archivedCount,
    };
  }, [assets]);

  // Filter + Sort + Paginate
  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = assets.filter((a) => {
      const st = a.status || 'active';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      const kind = a.mediaKind || classifyMediaKind(a.mimeType, a.fileName, a.url);
      if (typeFilter !== 'all' && kind !== typeFilter) return false;
      if (selectedFolder !== 'All' && String(a.folder) !== selectedFolder) return false;
      if (!q) return true;
      const hay = `${a.title} ${a.fileName} ${a.originalFileName || ''} ${a.altText || ''} ${a.caption || ''} ${a.description || ''} ${(a.tags || []).join(' ')} ${a.folder}`.toLowerCase();
      return hay.includes(q);
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortKey) {
        case 'oldest':
          return (a.createdAt || a.updatedAt || '').localeCompare(b.createdAt || b.updatedAt || '');
        case 'nameAsc':
          return a.title.localeCompare(b.title);
        case 'sizeDesc':
          return (b.sizeBytes || 0) - (a.sizeBytes || 0);
        default:
          return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
      }
    });
    return sorted;
  }, [assets, search, typeFilter, statusFilter, selectedFolder, sortKey]);

  const totalPages = Math.max(1, Math.ceil(filteredAssets.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedAssets = useMemo(
    () => filteredAssets.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredAssets, safePage, pageSize],
  );

  // Open detail drawer & prepare safe blob preview for PDF/documents
  const openDetail = (asset: MediaAssetRecord) => {
    setDetailAsset(asset);
    setDetailDraft({
      title: asset.title,
      folder: String(asset.folder || 'General Media'),
      altText: asset.altText || '',
      caption: asset.caption || '',
      description: asset.description || '',
      tagsText: (asset.tags || []).join(', '),
      visibility: asset.visibility || 'public',
      status: asset.status || 'active',
    });
    setDetailError('');
    setDetailPreviewBlobUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return null;
    });

    const kind = asset.mediaKind || classifyMediaKind(asset.mimeType, asset.fileName, asset.url);
    if (kind === 'document' || kind === 'video') {
      setDetailPreviewLoading(true);
      void fetchMediaBlobUrlForPreview(asset)
        .then((u) => setDetailPreviewBlobUrl(u))
        .catch(() => setDetailPreviewBlobUrl(null))
        .finally(() => setDetailPreviewLoading(false));
    }
  };

  useEffect(() => {
    return () => {
      if (detailPreviewBlobUrl && detailPreviewBlobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(detailPreviewBlobUrl);
      }
    };
  }, [detailPreviewBlobUrl]);

  const closeDetail = () => {
    if (detailPreviewBlobUrl && detailPreviewBlobUrl.startsWith('blob:')) {
      URL.revokeObjectURL(detailPreviewBlobUrl);
    }
    setDetailPreviewBlobUrl(null);
    setDetailAsset(null);
    setDetailDraft(null);
    setDetailError('');
  };

  // Multi-file upload processor
  const processFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return;
    const initialQueue: UploadQueueItem[] = fileList.map((f, idx) => ({
      id: `${Date.now()}-${idx}-${f.name}`,
      fileName: f.name,
      progress: 0,
      stage: 'Queued',
      status: 'pending',
    }));
    setQueue(initialQueue);
    setUploadingFiles(true);

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < fileList.length; i += 1) {
      const file = fileList[i];
      const qId = initialQueue[i].id;
      setQueue((prev) =>
        prev.map((item) => (item.id === qId ? { ...item, status: 'uploading', progress: 10, stage: 'Starting...' } : item)),
      );
      try {
        await uploadMediaAssetFile({
          file,
          title: file.name.replace(/\.[^.]+$/, ''),
          folder: uploadFolder,
          visibility: uploadVisibility,
          onProgress: (pct, stage) => {
            setQueue((prev) =>
              prev.map((item) => (item.id === qId ? { ...item, progress: pct, stage } : item)),
            );
          },
        });
        succeeded += 1;
        setQueue((prev) =>
          prev.map((item) => (item.id === qId ? { ...item, status: 'done', progress: 100, stage: 'Uploaded' } : item)),
        );
      } catch (err) {
        failed += 1;
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        setQueue((prev) =>
          prev.map((item) => (item.id === qId ? { ...item, status: 'error', stage: 'Failed', error: msg } : item)),
        );
      }
    }

    setUploadingFiles(false);
    await onReload();
    if (succeeded > 0 && failed === 0) {
      notify(`Uploaded ${succeeded} file${succeeded === 1 ? '' : 's'} to "${uploadFolder}".`);
    } else if (succeeded > 0 && failed > 0) {
      notify(`Uploaded ${succeeded} file(s); ${failed} file(s) failed validation or upload.`, true);
    } else {
      notify(`All ${failed} file(s) failed. Check the error messages in the upload panel.`, true);
    }
  };

  const handleSaveExternalLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setExtBusy(true);
    setBannerErr('');
    try {
      const created = await saveExternalMediaRecord({
        title: extTitle.trim() || `Linked ${extKind}`,
        folder: uploadFolder,
        externalUrl: extUrl.trim(),
        mediaKind: extKind,
        visibility: uploadVisibility,
        tags: extTags.split(',').map((t) => t.trim()).filter(Boolean),
      });
      setExtUrl('');
      setExtTitle('');
      setExtTags('');
      await onReload();
      setUploadOpen(false);
      notify(`Saved external ${extKind} "${created.title}" to "${uploadFolder}".`);
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Could not save media URL.');
    } finally {
      setExtBusy(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailAsset || !detailDraft) return;
    setDetailSaving(true);
    setDetailError('');
    try {
      await updateMediaAssetDetails(detailAsset, {
        title: detailDraft.title,
        folder: detailDraft.folder,
        altText: detailDraft.altText,
        caption: detailDraft.caption,
        description: detailDraft.description,
        tags: detailDraft.tagsText.split(',').map((t) => t.trim()).filter(Boolean),
        visibility: detailDraft.visibility,
        status: detailDraft.status,
      });
      await onReload();
      const updatedTitle = detailDraft.title.trim();
      setDetailAsset((prev) =>
        prev
          ? {
              ...prev,
              title: updatedTitle,
              folder: detailDraft.folder,
              altText: detailDraft.altText.trim(),
              caption: detailDraft.caption.trim(),
              description: detailDraft.description.trim(),
              tags: detailDraft.tagsText.split(',').map((t) => t.trim()).filter(Boolean),
              visibility: detailDraft.visibility,
              status: detailDraft.status,
            }
          : prev,
      );
      notify(`Saved details for "${updatedTitle}".`);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Could not save media details.');
    } finally {
      setDetailSaving(false);
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !detailAsset) return;
    setReplacing(true);
    setDetailError('');
    try {
      const updated = await uploadMediaAssetFile({
        file,
        title: detailDraft?.title || detailAsset.title,
        folder: detailDraft?.folder || String(detailAsset.folder),
        visibility: detailDraft?.visibility || detailAsset.visibility || 'public',
        altText: detailDraft?.altText,
        caption: detailDraft?.caption,
        description: detailDraft?.description,
        tags: detailDraft?.tagsText.split(',').map((t) => t.trim()).filter(Boolean),
        existingId: detailAsset.id,
      });
      await onReload();
      setDetailAsset(updated);
      notify(`Replaced file for "${updated.title}" while preserving its existing ID & URL references.`);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'File replacement failed.');
    } finally {
      setReplacing(false);
    }
  };

  const openSafeDelete = async (asset: MediaAssetRecord) => {
    setDeleteTarget(asset);
    setRefHits([]);
    setRefScanning(true);
    try {
      const hits = await findMediaAssetReferences({
        asset,
        services,
        portfolio,
        blogPosts,
        settings,
      });
      setRefHits(hits);
    } catch {
      setRefHits([]);
    } finally {
      setRefScanning(false);
    }
  };

  const handleArchiveInstead = async () => {
    if (!deleteTarget) return;
    setDeletingAsset(true);
    try {
      await updateMediaAssetDetails(deleteTarget, {
        title: deleteTarget.title,
        folder: String(deleteTarget.folder),
        altText: deleteTarget.altText || '',
        caption: deleteTarget.caption || '',
        description: deleteTarget.description || '',
        tags: deleteTarget.tags || [],
        visibility: deleteTarget.visibility || 'public',
        status: 'archived',
      });
      const title = deleteTarget.title;
      setDeleteTarget(null);
      if (detailAsset?.id === deleteTarget.id) closeDetail();
      await onReload();
      notify(`Archived "${title}" safely. Existing references are preserved.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not archive file.', true);
    } finally {
      setDeletingAsset(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingAsset(true);
    try {
      await deleteMediaAssetSafely(deleteTarget, refHits);
      const title = deleteTarget.title;
      setDeleteTarget(null);
      if (detailAsset?.id === deleteTarget.id) closeDetail();
      await onReload();
      notify(`Safely deleted unused file "${title}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete file.', true);
    } finally {
      setDeletingAsset(false);
    }
  };

  // Folder handlers
  const handleInitFolders = async () => {
    setInitFoldersBusy(true);
    try {
      const added = await initializeSuggestedFolders(folders);
      await loadFolders();
      notify(
        added > 0 ? `Initialized ${added} suggested folders.` : 'All 8 suggested folders already exist.',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to initialize folders.', true);
    } finally {
      setInitFoldersBusy(false);
    }
  };

  const handleSaveFolderModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderModal) return;
    setFolderModalBusy(true);
    setFolderModalErr('');
    try {
      if (folderModal.mode === 'create') {
        const created = await createMediaFolder(folderModal.name, folderModal.description, folders);
        await loadFolders();
        setFolderModal(null);
        notify(`Created folder "${created.name}".`);
      } else if (folderModal.target) {
        const assetsInside = assets.filter((a) => String(a.folder) === folderModal.target?.name);
        await renameMediaFolder(
          folderModal.target,
          folderModal.name,
          folderModal.description,
          folders,
          assetsInside,
        );
        if (selectedFolder === folderModal.target.name) {
          setSelectedFolder(folderModal.name.trim());
        }
        await Promise.all([loadFolders(), onReload()]);
        setFolderModal(null);
        notify(`Renamed folder to "${folderModal.name.trim()}" (${assetsInside.length} file(s) moved safely).`);
      }
    } catch (err) {
      setFolderModalErr(err instanceof Error ? err.message : 'Could not save folder.');
    } finally {
      setFolderModalBusy(false);
    }
  };

  const handleConfirmDeleteFolder = async () => {
    if (!deleteFolderTarget) return;
    setDeletingFolder(true);
    try {
      const count = folderCounts.get(deleteFolderTarget.name) || 0;
      await deleteEmptyMediaFolder(deleteFolderTarget, count);
      if (selectedFolder === deleteFolderTarget.name) setSelectedFolder('All');
      const name = deleteFolderTarget.name;
      setDeleteFolderTarget(null);
      await loadFolders();
      notify(`Deleted empty folder "${name}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete folder.', true);
    } finally {
      setDeletingFolder(false);
    }
  };

  const handleCopyUrl = (asset: MediaAssetRecord) => {
    navigator.clipboard?.writeText(asset.url).catch(() => undefined);
    setCopiedId(asset.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleDownloadAsset = async (asset: MediaAssetRecord) => {
    const url = await fetchMediaBlobUrlForPreview(asset);
    if (!url) {
      notify('Could not prepare file for download.', true);
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = asset.originalFileName || asset.fileName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (url.startsWith('blob:')) {
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#008975] dark:text-[#00F6C5]">
            Module 05 · Media Library
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-[#091929] dark:text-[#F4F7FA]">
            Media &amp; Document Library
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#AABBC7] max-w-2xl">
            Upload, organize, preview, edit, replace, and safely manage reusable website images, sanitized SVGs, documents, and external video links across Genius Digital.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => {
              setFolderModalErr('');
              setFolderModal({ mode: 'create', name: '', description: '' });
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
            New Folder
          </button>
          <button
            type="button"
            onClick={() => {
              setUploadFolder(selectedFolder !== 'All' ? selectedFolder : folderOptions[0] || 'General Media');
              setUploadVisibility(selectedFolder.toLowerCase() === 'client documents' ? 'private' : 'public');
              setQueue([]);
              setUploadOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload Media
          </button>
        </div>
      </div>

      {/* Honest Storage Configuration Banner */}
      <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#475569] dark:text-[#AABBC7]">
        <div>
          <span className="font-semibold text-[#008975] dark:text-[#00F6C5]">Active Storage:</span>{' '}
          Persistent Firestore inline storage (images auto-compressed up to 15 MB, sanitized SVGs &amp; documents up to 500 KB; private files restricted to admins).
        </div>
        <span className="shrink-0 font-medium text-[#091929] dark:text-[#F4F7FA]">
          {mediaBlobConfigured
            ? 'External Blob Storage Configured'
            : 'Large Videos/Docs (>500 KB): HTTPS Link Mode (BLOB_READ_WRITE_TOKEN unset)'}
        </span>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Media Files', value: String(summary.total), sub: summary.archivedCount > 0 ? `${summary.archivedCount} archived` : 'Stored records', accent: 'text-[#091929] dark:text-[#F4F7FA]', filter: 'all' as TypeFilter },
          { label: 'Total Images', value: String(summary.images), sub: 'PNG, JPG, WEBP, GIF, SVG', accent: 'text-[#008975] dark:text-[#00F6C5]', filter: 'image' as TypeFilter },
          { label: 'Total Videos', value: String(summary.videos), sub: 'HTTPS video assets', accent: 'text-[#008975] dark:text-[#00BFA5]', filter: 'video' as TypeFilter },
          { label: 'Total Documents', value: String(summary.documents), sub: 'PDF, DOC, XLS, PPT, TXT', accent: 'text-[#091929] dark:text-[#F4F7FA]', filter: 'document' as TypeFilter },
          { label: 'Storage Used', value: formatFileSize(summary.totalBytes), sub: `${summary.externalCount} external link${summary.externalCount === 1 ? '' : 's'}`, accent: 'text-[#008975] dark:text-[#00F6C5]', filter: null },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => {
              if (card.filter) {
                setTypeFilter(card.filter);
                setPage(1);
              }
            }}
            className="text-left rounded-xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 p-3.5 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7]">{card.label}</p>
            <p className={`text-2xl font-bold tabular-nums mt-1 ${card.accent}`}>{card.value}</p>
            <p className="text-[10px] text-[#475569] dark:text-[#AABBC7]/80 mt-0.5 truncate">{card.sub}</p>
          </button>
        ))}
      </div>

      {/* Feedback Banner */}
      {bannerMsg && (
        <div className="rounded-xl border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-white dark:bg-[#0F2532] px-4 py-2.5 text-xs text-[#008975] dark:text-[#00F6C5] flex items-center justify-between gap-2">
          <span>{bannerMsg}</span>
          <button type="button" onClick={() => setBannerMsg('')} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {bannerErr && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-2">
          <span>{bannerErr}</span>
          <button type="button" onClick={() => setBannerErr('')} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Main Split Layout: Folders Sidebar + Gallery */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Folders Sidebar */}
        <aside className="lg:col-span-3 rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">Folders</h3>
            {missingSuggestedCount > 0 && (
              <button
                type="button"
                disabled={initFoldersBusy}
                onClick={() => void handleInitFolders()}
                className="text-[11px] font-medium text-[#008975] dark:text-[#00F6C5] hover:underline disabled:opacity-50 cursor-pointer"
              >
                {initFoldersBusy ? 'Adding...' : `Init 8 defaults`}
              </button>
            )}
          </div>

          {folderError && <p className="text-[11px] text-red-700 dark:text-red-300">{folderError}</p>}

          <nav className="space-y-1 max-h-[420px] overflow-y-auto pr-0.5">
            <button
              type="button"
              onClick={() => {
                setSelectedFolder('All');
                setPage(1);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                selectedFolder === 'All'
                  ? 'bg-[#00F6C5] text-[#091929]'
                  : 'text-[#091929] dark:text-[#F4F7FA] hover:bg-[#EEF3F7] dark:hover:bg-[#091929]'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                All Media
              </span>
              <span className="font-mono text-[11px] tabular-nums">{assets.length}</span>
            </button>

            {foldersLoading && folders.length === 0 ? (
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] px-3 py-2">Loading folders...</p>
            ) : folders.length > 0 ? (
              folders.map((folder) => {
                const count = folderCounts.get(folder.name) || 0;
                const active = selectedFolder === folder.name;
                return (
                  <div
                    key={folder.id}
                    className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                      active ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 border border-[#008975]/40 dark:border-[#00F6C5]/40' : 'hover:bg-[#EEF3F7] dark:hover:bg-[#091929] border border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFolder(folder.name);
                        setPage(1);
                      }}
                      className="flex-1 flex items-center justify-between gap-2 text-left text-xs text-[#091929] dark:text-[#F4F7FA] min-w-0 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        {folder.name.toLowerCase() === 'client documents' ? (
                          <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
                        ) : (
                          <FolderOpen className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5] shrink-0" />
                        )}
                        <span className="truncate">{folder.name}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#475569] dark:text-[#AABBC7] tabular-nums shrink-0">{count}</span>
                    </button>
                    <button
                      type="button"
                      title="Rename folder"
                      onClick={() => {
                        setFolderModalErr('');
                        setFolderModal({
                          mode: 'rename',
                          target: folder,
                          name: folder.name,
                          description: folder.description || '',
                        });
                      }}
                      className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title={count > 0 ? 'Move files before deleting' : 'Delete empty folder'}
                      onClick={() => setDeleteFolderTarget(folder)}
                      className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-red-300 opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            ) : (
              folderOptions.map((name) => {
                const count = folderCounts.get(name) || 0;
                const active = selectedFolder === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setSelectedFolder(name);
                      setPage(1);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs cursor-pointer ${
                      active ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5]' : 'text-[#475569] dark:text-[#AABBC7] hover:bg-[#EEF3F7] dark:hover:bg-[#091929] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
                    }`}
                  >
                    <span className="truncate">{name}</span>
                    <span className="font-mono text-[11px] tabular-nums">{count}</span>
                  </button>
                );
              })
            )}

            {/* Legacy asset folder names not in mediaFolders */}
            {folders.length > 0 &&
              Array.from(folderCounts.keys())
                .filter((name) => !folders.some((f) => f.name === name))
                .map((legacyName) => (
                  <button
                    key={legacyName}
                    type="button"
                    onClick={() => {
                      setSelectedFolder(legacyName);
                      setPage(1);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs cursor-pointer ${
                      selectedFolder === legacyName
                        ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5]'
                        : 'text-[#475569] dark:text-[#AABBC7] hover:bg-[#EEF3F7] dark:hover:bg-[#091929]'
                    }`}
                  >
                    <span className="truncate">{legacyName}</span>
                    <span className="font-mono text-[11px] tabular-nums">{folderCounts.get(legacyName) || 0}</span>
                  </button>
                ))}
          </nav>
        </aside>

        {/* Gallery Area */}
        <div className="lg:col-span-9 space-y-4 min-w-0">
          {/* Toolbar */}
          <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search across library by name, filename, alt text, caption, or tag..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] placeholder:text-[#AABBC7]/60 focus:outline-none focus:border-[#00F6C5]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by file type"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value as TypeFilter);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              >
                <option value="all">All Types</option>
                <option value="image">Images</option>
                <option value="video">Videos</option>
                <option value="document">Documents</option>
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as StatusFilter);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              >
                <option value="active">Active</option>
                <option value="archived">Archived</option>
                <option value="all">All Statuses</option>
              </select>

              <select
                aria-label="Sort media"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as SortKey)}
                className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="nameAsc">Name A–Z</option>
                <option value="sizeDesc">Largest Size</option>
              </select>

              <div className="inline-flex rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-0.5">
                <button
                  type="button"
                  aria-label="Grid view"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    viewMode === 'grid' ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
                  }`}
                >
                  <Grid3X3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-md cursor-pointer ${
                    viewMode === 'list' ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Empty State */}
          {paginatedAssets.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-12 text-center space-y-3">
              <FolderOpen className="w-10 h-10 text-[#008975] dark:text-[#00F6C5] mx-auto opacity-80" />
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                {assets.length === 0 ? 'Your Media Library is empty' : 'No matching media files'}
              </p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] max-w-md mx-auto">
                {assets.length === 0
                  ? 'Upload images, sanitized SVGs, or documents from your desktop or mobile device, or register HTTPS links for videos and large files.'
                  : 'Try clearing your search query or switching folder, type, or status filters.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQueue([]);
                  setUploadOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Media
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {paginatedAssets.map((asset) => {
                const kind = asset.mediaKind || classifyMediaKind(asset.mimeType, asset.fileName, asset.url);
                const ext = fileExtLabel(asset.fileName, asset.mimeType);
                return (
                  <div
                    key={asset.id}
                    className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden flex flex-col hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => openDetail(asset)}
                      className="aspect-[16/10] bg-[#F4F7FA] dark:bg-[#091929] flex items-center justify-center overflow-hidden relative cursor-pointer group"
                    >
                      {kind === 'image' ? (
                        <CmsImage
                          src={asset.url}
                          alt={asset.altText || asset.title}
                          className="w-full h-full object-cover"
                          fallback={<ImageIcon className="w-8 h-8 text-[#475569] dark:text-[#AABBC7]/40" />}
                        />
                      ) : (
                        renderFilePreviewIcon(asset)
                      )}

                      <div className="absolute top-2 left-2 flex items-center gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-mono text-[#091929] dark:text-[#F4F7FA]">
                          {ext}
                        </span>
                        {asset.visibility === 'private' && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] text-amber-800 dark:text-amber-200">
                            <Lock className="w-2.5 h-2.5" /> Private
                          </span>
                        )}
                        {asset.status === 'archived' && (
                          <span className="px-1.5 py-0.5 rounded bg-red-500/20 border border-red-400/40 text-[10px] text-red-800 dark:text-red-200">
                            Archived
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{asset.title}</p>
                        <div className="text-[11px] text-[#475569] dark:text-[#AABBC7] flex items-center justify-between gap-2 mt-0.5">
                          <span className="truncate">{asset.folder}</span>
                          <span className="shrink-0 tabular-nums">{formatFileSize(asset.sizeBytes)}</span>
                        </div>
                        <p className="text-[10px] text-[#475569] dark:text-[#AABBC7]/75 mt-0.5">{formatDate(asset.updatedAt || asset.createdAt)}</p>
                      </div>

                      <div className="flex items-center gap-1.5 pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
                        <button
                          type="button"
                          onClick={() => openDetail(asset)}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Details
                        </button>
                        <button
                          type="button"
                          title="Copy URL"
                          onClick={() => handleCopyUrl(asset)}
                          className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                        >
                          {copiedId === asset.id ? <Check className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          title="Delete safely"
                          onClick={() => void openSafeDelete(asset)}
                          className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[740px]">
                  <thead>
                    <tr className="border-b border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 text-[11px] uppercase tracking-wider text-[#475569] dark:text-[#AABBC7]">
                      <th className="py-3 px-4">File</th>
                      <th className="py-3 px-3">Type</th>
                      <th className="py-3 px-3">Size</th>
                      <th className="py-3 px-3">Folder</th>
                      <th className="py-3 px-3">Access</th>
                      <th className="py-3 px-3">Updated</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5EE]/70 dark:divide-[#16404A]/70 text-xs">
                    {paginatedAssets.map((asset) => {
                      const kind = asset.mediaKind || classifyMediaKind(asset.mimeType, asset.fileName, asset.url);
                      return (
                        <tr key={asset.id} className="hover:bg-[#EEF3F7]/40 dark:hover:bg-[#091929]/40">
                          <td className="py-2.5 px-4">
                            <button
                              type="button"
                              onClick={() => openDetail(asset)}
                              className="flex items-center gap-3 text-left cursor-pointer"
                            >
                              <div className="w-11 h-8 rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden flex items-center justify-center shrink-0">
                                {kind === 'image' ? (
                                  <CmsImage
                                    src={asset.url}
                                    alt={asset.altText || asset.title}
                                    className="w-full h-full object-cover"
                                    fallback={<ImageIcon className="w-3.5 h-3.5 text-[#475569] dark:text-[#AABBC7]/40" />}
                                  />
                                ) : kind === 'video' ? (
                                  <Film className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
                                ) : (
                                  <FileText className="w-4 h-4 text-[#008975] dark:text-[#00BFA5]" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] truncate max-w-[220px]">{asset.title}</p>
                                <p className="text-[11px] font-mono text-[#475569] dark:text-[#AABBC7] truncate max-w-[220px]">{asset.fileName}</p>
                              </div>
                            </button>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-[#475569] dark:text-[#AABBC7] uppercase font-mono text-[11px]">
                            {fileExtLabel(asset.fileName, asset.mimeType)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-[#091929] dark:text-[#F4F7FA]">
                            {formatFileSize(asset.sizeBytes)}
                          </td>
                          <td className="py-2.5 px-3 text-[#475569] dark:text-[#AABBC7] truncate max-w-[150px]">{asset.folder}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {asset.visibility === 'private' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 dark:text-amber-200">
                                <Lock className="w-3 h-3" /> Private
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#008975] dark:text-[#00BFA5]">Public</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-[#475569] dark:text-[#AABBC7] tabular-nums">
                            {formatDate(asset.updatedAt || asset.createdAt)}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDetail(asset)}
                                className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                                title="Edit details"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyUrl(asset)}
                                className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                                title="Copy URL"
                              >
                                {copiedId === asset.id ? <Check className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => void openSafeDelete(asset)}
                                className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                                title="Delete safely"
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

          {/* Pagination Footer */}
          {filteredAssets.length > 0 && (
            <div className="rounded-xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#475569] dark:text-[#AABBC7]">
              <div className="flex items-center gap-3">
                <span className="tabular-nums">
                  Showing <strong className="text-[#091929] dark:text-[#F4F7FA]">{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredAssets.length)}</strong> of{' '}
                  <strong className="text-[#091929] dark:text-[#F4F7FA]">{filteredAssets.length}</strong>
                </span>
                <select
                  aria-label="Items per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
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
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <span className="tabular-nums">
                  Page <strong className="text-[#091929] dark:text-[#F4F7FA]">{safePage}</strong> / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-40 cursor-pointer"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* === UPLOAD MODAL (Multi-file Drag & Drop + External HTTPS Link) === */}
      {uploadOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden shadow-2xl shadow-black/60 my-auto">
            <div className="px-6 py-4 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">Upload Media Files</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Desktop &amp; mobile friendly • Server-side validation &amp; SVG sanitization</p>
              </div>
              <button
                type="button"
                disabled={uploadingFiles}
                onClick={() => setUploadOpen(false)}
                className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/40 dark:bg-[#091929]/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setUploadTab('files')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    uploadTab === 'files' ? 'bg-[#00F6C5] text-[#091929]' : 'bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" /> Upload Files
                </button>
                <button
                  type="button"
                  onClick={() => setUploadTab('link')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    uploadTab === 'link' ? 'bg-[#00F6C5] text-[#091929]' : 'bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" /> Register HTTPS Link
                </button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Target folder"
                  value={uploadFolder}
                  onChange={(e) => {
                    const nextFolder = e.target.value;
                    setUploadFolder(nextFolder);
                    if (nextFolder.toLowerCase() === 'client documents') setUploadVisibility('private');
                  }}
                  className="px-2.5 py-1.5 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  {folderOptions.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
                <select
                  aria-label="File visibility"
                  value={uploadVisibility}
                  onChange={(e) => setUploadVisibility(e.target.value as MediaVisibility)}
                  className="px-2.5 py-1.5 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                >
                  <option value="public">Public Asset</option>
                  <option value="private">Private (Admin Only)</option>
                </select>
              </div>
            </div>

            <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
              {uploadTab === 'files' ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={UPLOAD_ACCEPT_ATTR}
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      e.target.value = '';
                      void processFiles(files);
                    }}
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      const files = Array.from(e.dataTransfer.files || []);
                      void processFiles(files);
                    }}
                    className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
                      dragging ? 'border-[#008975] dark:border-[#00F6C5] bg-[#008975]/10 dark:bg-[#00F6C5]/10' : 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60'
                    }`}
                  >
                    <Upload className="w-8 h-8 text-[#008975] dark:text-[#00F6C5] mx-auto mb-2" />
                    <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                      Drop one or multiple files here
                    </p>
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-1 max-w-md mx-auto">
                      Images (PNG, JPG, WEBP auto-compressed up to 15 MB), GIF &amp; sanitized SVG (≤ 500 KB), and PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, CSV (≤ 500 KB inline).
                    </p>
                    <button
                      type="button"
                      disabled={uploadingFiles}
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-4 px-5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-50 cursor-pointer"
                    >
                      {uploadingFiles ? 'Uploading...' : 'Select Files from Device'}
                    </button>
                  </div>

                  {queue.length > 0 && (
                    <div className="space-y-2">
                      {queue.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-3 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#091929] dark:text-[#F4F7FA] truncate">{item.fileName}</span>
                            <span
                              className={`shrink-0 font-semibold ${
                                item.status === 'done'
                                  ? 'text-[#008975] dark:text-[#00F6C5]'
                                  : item.status === 'error'
                                    ? 'text-red-700 dark:text-red-300'
                                    : 'text-[#475569] dark:text-[#AABBC7]'
                              }`}
                            >
                              {item.status === 'uploading' ? `${item.progress}%` : item.stage}
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-white dark:bg-[#0F2532] overflow-hidden">
                            <div
                              className={`h-full transition-all ${item.status === 'error' ? 'bg-red-400' : 'bg-[#00F6C5]'}`}
                              style={{ width: `${item.status === 'error' ? 100 : item.progress}%` }}
                            />
                          </div>
                          {item.error && <p className="text-[11px] text-red-700 dark:text-red-300">{item.error}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <form onSubmit={handleSaveExternalLink} className="space-y-3.5">
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                    Use HTTPS links for hosted videos (MP4/WEBM/MOV), large PDFs or office documents (&gt;500 KB), and CDN images.
                  </p>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">HTTPS URL *</span>
                    <input
                      type="url"
                      required
                      maxLength={MAX_MEDIA_URL_LEN}
                      value={extUrl}
                      onChange={(e) => setExtUrl(e.target.value)}
                      placeholder="https://cdn.example.com/company-profile.pdf"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Display Name *</span>
                      <input
                        type="text"
                        required
                        maxLength={140}
                        value={extTitle}
                        onChange={(e) => setExtTitle(e.target.value)}
                        placeholder="e.g. Product Demo Video"
                        className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Media Type</span>
                      <select
                        value={extKind}
                        onChange={(e) => setExtKind(e.target.value as MediaFileCategory)}
                        className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                      >
                        <option value="image">Image</option>
                        <option value="video">Video</option>
                        <option value="document">Document</option>
                      </select>
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Tags (comma-separated)</span>
                    <input
                      type="text"
                      value={extTags}
                      onChange={(e) => setExtTags(e.target.value)}
                      placeholder="hero, promo, 2026"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setUploadOpen(false)}
                      className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={extBusy}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {extBusy ? 'Saving...' : 'Save External Link'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === DETAILS & EDITING PANEL === */}
      {detailAsset && detailDraft && (
        <div
          className="fixed inset-0 z-50 bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] overflow-hidden shadow-2xl shadow-black/60 my-4">
            <div className="px-6 py-4 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#008975] dark:text-[#00F6C5]">Media Details &amp; Edit</p>
                <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA] truncate">{detailAsset.title}</h3>
              </div>
              <button type="button" onClick={closeDetail} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 max-h-[78vh] overflow-y-auto">
              {/* Preview Pane */}
              <div className="lg:col-span-6 p-5 bg-[#F4F7FA] dark:bg-[#091929] border-b lg:border-b-0 lg:border-r border-[#DCE5EE] dark:border-[#16404A] space-y-4">
                <div className="aspect-[16/11] rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] flex items-center justify-center overflow-hidden">
                  {(() => {
                    const kind = detailAsset.mediaKind || classifyMediaKind(detailAsset.mimeType, detailAsset.fileName, detailAsset.url);
                    if (kind === 'image') {
                      return (
                        <CmsImage
                          src={detailAsset.url}
                          alt={detailDraft.altText || detailAsset.title}
                          className="w-full h-full object-contain"
                          fallback={<ImageIcon className="w-10 h-10 text-[#475569] dark:text-[#AABBC7]/40" />}
                        />
                      );
                    }
                    if (kind === 'video') {
                      if (detailPreviewLoading) return <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Loading video preview...</p>;
                      if (detailPreviewBlobUrl) {
                        return (
                          <video src={detailPreviewBlobUrl} controls className="w-full h-full object-contain bg-black">
                            Your browser does not support inline video playback.
                          </video>
                        );
                      }
                      return renderFilePreviewIcon(detailAsset, true);
                    }
                    if (detailAsset.mimeType === 'application/pdf') {
                      if (detailPreviewLoading) return <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Loading PDF preview...</p>;
                      if (detailPreviewBlobUrl) {
                        return (
                          <iframe
                            src={detailPreviewBlobUrl}
                            title={detailAsset.title}
                            className="w-full h-full bg-white"
                          />
                        );
                      }
                    }
                    return (
                      <div className="text-center p-6 space-y-2">
                        {renderFilePreviewIcon(detailAsset, true)}
                        <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                          Inline preview is not available for this format. Use Download / Open below.
                        </p>
                      </div>
                    );
                  })()}
                </div>

                {/* Read-only file metadata */}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3 bg-white/60 dark:bg-[#0F2532]/60">
                  <div>
                    <dt className="text-[#475569] dark:text-[#AABBC7]">Original Filename</dt>
                    <dd className="text-[#091929] dark:text-[#F4F7FA] font-mono truncate">{detailAsset.originalFileName || detailAsset.fileName}</dd>
                  </div>
                  <div>
                    <dt className="text-[#475569] dark:text-[#AABBC7]">File Type</dt>
                    <dd className="text-[#091929] dark:text-[#F4F7FA] font-mono truncate">{detailAsset.mimeType}</dd>
                  </div>
                  <div>
                    <dt className="text-[#475569] dark:text-[#AABBC7]">File Size</dt>
                    <dd className="text-[#091929] dark:text-[#F4F7FA] tabular-nums">{formatFileSize(detailAsset.sizeBytes)}</dd>
                  </div>
                  <div>
                    <dt className="text-[#475569] dark:text-[#AABBC7]">Storage</dt>
                    <dd className="text-[#091929] dark:text-[#F4F7FA] capitalize">{detailAsset.storageType}</dd>
                  </div>
                  <div>
                    <dt className="text-[#475569] dark:text-[#AABBC7]">Uploaded</dt>
                    <dd className="text-[#091929] dark:text-[#F4F7FA]">{formatDate(detailAsset.createdAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-[#475569] dark:text-[#AABBC7]">Uploaded By</dt>
                    <dd className="text-[#091929] dark:text-[#F4F7FA] truncate">{detailAsset.uploadedBy || 'Admin'}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[#475569] dark:text-[#AABBC7]">Reference Key / URL</dt>
                    <dd className="text-[#008975] dark:text-[#00F6C5] font-mono break-all">{detailAsset.url}</dd>
                  </div>
                </dl>

                {/* File Actions */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(detailAsset)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                  >
                    {copiedId === detailAsset.id ? <Check className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === detailAsset.id ? 'Copied' : 'Copy URL'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadAsset(detailAsset)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                  {detailAsset.storageType === 'external' && (
                    <a
                      href={detailAsset.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open Link
                    </a>
                  )}
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept={UPLOAD_ACCEPT_ATTR}
                    className="hidden"
                    onChange={(e) => void handleReplaceFile(e)}
                  />
                  <button
                    type="button"
                    disabled={replacing}
                    onClick={() => replaceInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${replacing ? 'animate-spin' : ''}`} />
                    {replacing ? 'Replacing...' : 'Replace File'}
                  </button>
                </div>
              </div>

              {/* Metadata Edit Form */}
              <form onSubmit={handleSaveDetails} className="lg:col-span-6 p-6 space-y-3.5">
                {detailError && (
                  <div className="rounded-lg border border-red-400/50 bg-red-500/10 p-2.5 text-xs text-red-800 dark:text-red-200">
                    {detailError}
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Display Name *</span>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={detailDraft.title}
                    onChange={(e) => setDetailDraft({ ...detailDraft, title: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Alternative Text (Alt Text)</span>
                  <input
                    type="text"
                    maxLength={240}
                    value={detailDraft.altText}
                    onChange={(e) => setDetailDraft({ ...detailDraft, altText: e.target.value })}
                    placeholder="Concise description for accessibility and SEO"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Caption</span>
                  <input
                    type="text"
                    maxLength={320}
                    value={detailDraft.caption}
                    onChange={(e) => setDetailDraft({ ...detailDraft, caption: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Description</span>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={detailDraft.description}
                    onChange={(e) => setDetailDraft({ ...detailDraft, description: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Folder</span>
                    <select
                      value={detailDraft.folder}
                      onChange={(e) => setDetailDraft({ ...detailDraft, folder: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      {folderOptions.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Visibility</span>
                    <select
                      value={detailDraft.visibility}
                      onChange={(e) => setDetailDraft({ ...detailDraft, visibility: e.target.value as MediaVisibility })}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      <option value="public">Public Website Asset</option>
                      <option value="private">Private (Admin Only)</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Tags (comma-separated)</span>
                    <input
                      type="text"
                      value={detailDraft.tagsText}
                      onChange={(e) => setDetailDraft({ ...detailDraft, tagsText: e.target.value })}
                      placeholder="brand, logo, banner"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Status</span>
                    <select
                      value={detailDraft.status}
                      onChange={(e) => setDetailDraft({ ...detailDraft, status: e.target.value as MediaAssetStatus })}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      <option value="active">Active</option>
                      <option value="archived">Archived</option>
                    </select>
                  </label>
                </div>

                <div className="pt-3 border-t border-[#DCE5EE] dark:border-[#16404A] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void openSafeDelete(detailAsset)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-red-400/35 bg-red-500/10 text-red-800 dark:text-red-200 hover:bg-red-500/20 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={closeDetail}
                      className="px-3.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={detailSaving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {detailSaving ? 'Saving...' : 'Save Details'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* === SAFE DELETE REFERENCE CHECK MODAL === */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${refHits.length > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-red-700 dark:text-red-300'}`} />
              <div className="space-y-1.5 min-w-0">
                <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
                  {refScanning
                    ? 'Checking References...'
                    : refHits.length > 0
                      ? 'Media File Is Currently In Use'
                      : `Delete "${deleteTarget.title}"?`}
                </h3>
                {refScanning ? (
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                    Scanning Homepage CMS, Services, Portfolio, Blog, and Website Info for active references...
                  </p>
                ) : refHits.length > 0 ? (
                  <div className="text-xs text-[#475569] dark:text-[#AABBC7] space-y-2">
                    <p>
                      Permanent deletion is blocked because this file is referenced in{' '}
                      <strong className="text-[#091929] dark:text-[#F4F7FA]">{refHits.length} place(s)</strong>:
                    </p>
                    <ul className="max-h-36 overflow-y-auto space-y-1 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg p-2.5">
                      {refHits.map((hit, idx) => (
                        <li key={`${hit.module}-${hit.label}-${idx}`} className="text-[11px]">
                          <strong className="text-[#008975] dark:text-[#00F6C5]">{hit.module}:</strong>{' '}
                          <span className="text-[#091929] dark:text-[#F4F7FA]">{hit.label}</span> ({hit.field})
                        </li>
                      ))}
                    </ul>
                    <p>Archive this file instead, or replace/unlink those references first.</p>
                  </div>
                ) : (
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                    No active references found across Homepage CMS, Services, Portfolio, Blog, or Website Info. You can safely delete it permanently or archive it.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingAsset}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              {!refScanning && (
                <>
                  <button
                    type="button"
                    disabled={deletingAsset}
                    onClick={() => void handleArchiveInstead()}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold rounded-lg border border-amber-400/40 bg-amber-500/15 text-amber-800 dark:text-amber-200 cursor-pointer"
                  >
                    {deleteTarget.status === 'archived' ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                    Archive Safely
                  </button>
                  {refHits.length === 0 && (
                    <button
                      type="button"
                      disabled={deletingAsset}
                      onClick={() => void handleConfirmDelete()}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-500 text-white hover:bg-red-600 disabled:opacity-60 cursor-pointer"
                    >
                      {deletingAsset ? 'Deleting...' : 'Delete Permanently'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === CREATE / RENAME FOLDER MODAL === */}
      {folderModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveFolderModal}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
              {folderModal.mode === 'create' ? 'Create Media Folder' : `Rename "${folderModal.target?.name}"`}
            </h3>
            {folderModalErr && (
              <div className="rounded-lg border border-red-400/40 bg-red-500/10 p-2.5 text-xs text-red-800 dark:text-red-200">
                {folderModalErr}
              </div>
            )}
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Folder Name *</span>
              <input
                type="text"
                required
                maxLength={60}
                value={folderModal.name}
                onChange={(e) => setFolderModal({ ...folderModal, name: e.target.value })}
                placeholder="e.g. Brand Assets"
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Description (optional)</span>
              <textarea
                rows={2}
                maxLength={240}
                value={folderModal.description}
                onChange={(e) => setFolderModal({ ...folderModal, description: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFolderModal(null)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={folderModalBusy}
                className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
              >
                {folderModalBusy ? 'Saving...' : folderModal.mode === 'create' ? 'Create Folder' : 'Save Rename'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* === DELETE EMPTY FOLDER MODAL === */}
      {deleteFolderTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] p-6 space-y-4">
            <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
              {(folderCounts.get(deleteFolderTarget.name) || 0) > 0
                ? `Cannot Delete "${deleteFolderTarget.name}"`
                : `Delete Empty Folder "${deleteFolderTarget.name}"?`}
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              {(folderCounts.get(deleteFolderTarget.name) || 0) > 0
                ? `This folder contains ${folderCounts.get(deleteFolderTarget.name)} file(s). Move those files into another folder first so nothing is lost.`
                : 'This folder is empty and can be safely removed.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteFolderTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Close
              </button>
              {(folderCounts.get(deleteFolderTarget.name) || 0) === 0 && (
                <button
                  type="button"
                  disabled={deletingFolder}
                  onClick={() => void handleConfirmDeleteFolder()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-500 text-white hover:bg-red-600 cursor-pointer"
                >
                  {deletingFolder ? 'Deleting...' : 'Delete Folder'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
