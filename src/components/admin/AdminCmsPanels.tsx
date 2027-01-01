import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_HOME_SECTIONS,
  MEDIA_FOLDERS,
  SERVICE_CATEGORIES,
  type BlogPostRecord,
  type BlogPostStatus,
  type MediaAssetRecord,
  type MediaFileCategory,
  type MediaFolder,
  type PricingPackageRecord,
  type ServiceItem,
  type SiteSettings,
} from '../../types/models';
import {
  estimateReadingTimeMinutes,
  formatBlogDate,
  INITIAL_BLOG_DRAFT_ARTICLES,
  OFFICIAL_BLOG_CATEGORY_NAMES,
  parseArticleBlocks,
  resolveBlogCategoryMeta,
} from '../../data/blogEditorial';
import {
  classifyMediaKind,
  formatFileSize,
  saveExternalMediaRecord,
  UPLOAD_ACCEPT_ATTR,
  uploadMediaAssetFile,
} from '../../lib/mediaRepository';
import {
  deleteBlogPost,
  deleteMediaAsset,
  deletePricingPackage,
  MAX_MEDIA_URL_LEN,
  saveBlogPost,
  saveExternalMediaAsset,
  savePricingPackage,
  updateMediaAssetMeta,
  uploadInlineMediaAsset,
} from '../../lib/cmsRepository';
import { saveServiceItem, saveSiteSettings } from '../../lib/repository';
import { formatKes } from '../../lib/format';
import { CmsImage } from '../CmsImage';

const PUBLIC_ROUTE_OPTIONS = [
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'quote', label: 'Request a Quote' },
  { value: 'services', label: 'Services' },
  { value: 'pricing', label: 'Pricing' },
  { value: 'blog', label: 'Blog' },
  { value: 'about', label: 'About' },
  { value: 'contact', label: 'Contact' },
];

const BLOG_CATEGORIES = [
  ...OFFICIAL_BLOG_CATEGORY_NAMES,
];

function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

// --- Confirm Delete Modal ---
function ConfirmDeleteModal({
  title,
  message,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">{title}</h3>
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
          <button type="button" onClick={onCancel} className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="px-4 py-2 rounded-lg text-sm font-semibold gd-admin-btn-primary disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Deleting…' : 'Confirm Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Reusable Media Picker Modal ---
export function MediaPickerModal({
  open,
  assets,
  defaultFolder = 'General Media',
  acceptKinds = ['image'],
  folders,
  title,
  onClose,
  onSelect,
  onAssetsChanged,
}: {
  open: boolean;
  assets: MediaAssetRecord[];
  defaultFolder?: MediaFolder | string;
  acceptKinds?: MediaFileCategory[];
  folders?: string[];
  title?: string;
  onClose: () => void;
  onSelect: (url: string, asset: MediaAssetRecord) => void;
  onAssetsChanged: () => Promise<void>;
}) {
  const [folder, setFolder] = useState<string>('All');
  const [kindFilter, setKindFilter] = useState<'all' | MediaFileCategory>('all');
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'library' | 'link'>('library');
  const [selectedAsset, setSelectedAsset] = useState<MediaAssetRecord | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkKind, setLinkKind] = useState<MediaFileCategory>(acceptKinds[0] || 'image');
  const [linkError, setLinkError] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ pct: number; stage: string } | null>(null);
  const [savingLink, setSavingLink] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const availableFolders = useMemo(() => {
    const set = new Set<string>(folders && folders.length > 0 ? folders : [...MEDIA_FOLDERS]);
    for (const a of assets) {
      if (a.folder) set.add(String(a.folder));
    }
    return Array.from(set);
  }, [folders, assets]);

  if (!open) return null;

  const allowedSet = new Set<MediaFileCategory>(acceptKinds);
  const visiblePool = assets.filter((a) => {
    if (a.status === 'archived') return false;
    const kind = a.mediaKind || classifyMediaKind(a.mimeType, a.fileName, a.url);
    return allowedSet.has(kind);
  });

  const filtered = visiblePool.filter((a) => {
    const kind = a.mediaKind || classifyMediaKind(a.mimeType, a.fileName, a.url);
    if (kindFilter !== 'all' && kind !== kindFilter) return false;
    const matchFolder = folder === 'All' || a.folder === folder;
    const q = search.trim().toLowerCase();
    const hay = `${a.title} ${a.fileName} ${a.altText || ''} ${(a.tags || []).join(' ')} ${a.folder}`.toLowerCase();
    const matchSearch = !q || hay.includes(q);
    return matchFolder && matchSearch;
  });

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    setUploadProgress({ pct: 10, stage: 'Preparing upload...' });
    try {
      const created = await uploadMediaAssetFile({
        file,
        title: file.name.replace(/\.[^.]+$/, ''),
        folder: folder !== 'All' ? folder : defaultFolder,
        onProgress: (pct, stage) => setUploadProgress({ pct, stage }),
      });
      await onAssetsChanged();
      setSelectedAsset(created);
      onSelect(created.url, created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleUseExternalLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrl.trim();
    if (!/^https:\/\/.+/i.test(trimmed)) {
      setError('Media link must start with https://');
      return;
    }
    setError('');
    setSavingLink(true);
    try {
      const saved = await saveExternalMediaRecord({
        title: linkTitle.trim() || `Linked ${linkKind}`,
        folder: folder !== 'All' ? folder : defaultFolder,
        externalUrl: trimmed,
        mediaKind: linkKind,
      });
      onSelect(saved.url, saved);
      setLinkUrl('');
      setLinkTitle('');
      setLinkError(false);
      setMode('library');
      onClose();
      void onAssetsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save media link.');
    } finally {
      setSavingLink(false);
    }
  };

  const acceptAttr = acceptKinds.includes('document') || acceptKinds.includes('video')
    ? UPLOAD_ACCEPT_ATTR
    : 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
              {title || (acceptKinds.includes('document') ? 'Select or Upload Media File' : 'Select, Upload, or Link Media')}
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              Reuse existing assets or upload new files (images auto-compressed, SVGs sanitized on server, inline limit 500 KB).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
            aria-label="Close media picker"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[#DCE5EE] dark:border-[#16404A] flex flex-wrap items-center justify-between gap-3 bg-[#F4F7FA]/50 dark:bg-[#091929]/50">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('library');
                setError('');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                mode === 'library'
                  ? 'bg-[#00F6C5] text-[#091929]'
                  : 'bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              Media Library ({visiblePool.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('link');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                mode === 'link'
                  ? 'bg-[#00F6C5] text-[#091929]'
                  : 'bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" /> Paste HTTPS Link
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept={acceptAttr}
              className="hidden"
              onChange={handleQuickUpload}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs gd-btn-primary cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? `${uploadProgress?.stage || 'Uploading...'} (${uploadProgress?.pct || 0}%)` : 'Upload from Device'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-lg border border-red-500/40 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        {mode === 'link' ? (
          <form onSubmit={handleUseExternalLink} className="p-5 space-y-4 overflow-y-auto flex-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">HTTPS Media URL *</span>
                  <input
                    type="url"
                    required
                    maxLength={MAX_MEDIA_URL_LEN}
                    value={linkUrl}
                    onChange={(e) => {
                      setLinkUrl(e.target.value);
                      setLinkError(false);
                    }}
                    placeholder="https://example.com/asset.webp"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Display Name</span>
                    <input
                      type="text"
                      maxLength={140}
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      placeholder="e.g. Hero Banner"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Type</span>
                    <select
                      value={linkKind}
                      onChange={(e) => setLinkKind(e.target.value as MediaFileCategory)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      {acceptKinds.map((k) => (
                        <option key={k} value={k}>
                          {k.charAt(0).toUpperCase() + k.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                  Saves to folder <strong className="text-[#091929] dark:text-[#F4F7FA]">{folder !== 'All' ? folder : defaultFolder}</strong> and selects immediately.
                </p>
                <button
                  type="submit"
                  disabled={savingLink || !linkUrl.trim()}
                  className="px-4 py-2 text-sm gd-btn-primary cursor-pointer disabled:opacity-50"
                >
                  {savingLink ? 'Saving Link...' : 'Save & Use Link'}
                </button>
              </div>
              <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] aspect-video flex items-center justify-center overflow-hidden p-2">
                {linkKind === 'image' && linkUrl.trim() && /^https:\/\/.+/i.test(linkUrl.trim()) ? (
                  linkError ? (
                    <p className="text-xs text-red-700 dark:text-red-300 text-center px-4">
                      Could not preview this URL. Ensure it points directly to a public image file.
                    </p>
                  ) : (
                    <img
                      src={linkUrl.trim()}
                      alt="Preview"
                      className="w-full h-full object-contain rounded-lg"
                      onError={() => setLinkError(true)}
                    />
                  )
                ) : (
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] text-center px-4">
                    {linkKind === 'image'
                      ? 'Paste an HTTPS image URL to preview it here.'
                      : 'Click “Save & Use Link” to register and select this external HTTPS file.'}
                  </p>
                )}
              </div>
            </div>
          </form>
        ) : (
          <>
            <div className="px-5 py-2.5 border-b border-[#DCE5EE] dark:border-[#16404A] flex flex-wrap items-center gap-2.5 bg-[#F4F7FA]/30 dark:bg-[#091929]/30">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, filename, alt text, or tag..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </div>
              {acceptKinds.length > 1 && (
                <select
                  aria-label="Filter file type"
                  value={kindFilter}
                  onChange={(e) => setKindFilter(e.target.value as 'all' | MediaFileCategory)}
                  className="px-3 py-1.5 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                >
                  <option value="all">All types</option>
                  {acceptKinds.map((k) => (
                    <option key={k} value={k}>
                      {k === 'image' ? 'Images' : k === 'video' ? 'Videos' : 'Documents'}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Filter folder"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                className="px-3 py-1.5 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
              >
                <option value="All">All folders</option>
                {availableFolders.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {filtered.length === 0 ? (
                <div className="text-center py-12 text-sm text-[#475569] dark:text-[#AABBC7]">
                  No matching files yet. Upload from your device or paste an HTTPS link.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                  {filtered.map((asset) => {
                    const kind = asset.mediaKind || classifyMediaKind(asset.mimeType, asset.fileName, asset.url);
                    const isPicked = selectedAsset?.id === asset.id;
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => setSelectedAsset(asset)}
                        onDoubleClick={() => {
                          onSelect(asset.url, asset);
                          onClose();
                        }}
                        className={`group text-left rounded-xl border overflow-hidden transition-colors cursor-pointer bg-[#F4F7FA] dark:bg-[#091929] ${
                          isPicked
                            ? 'border-[#008975] dark:border-[#00F6C5] ring-1 ring-[#00F6C5]'
                            : 'border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975]/70 dark:hover:border-[#00F6C5]/70'
                        }`}
                      >
                        <div className="aspect-video bg-white dark:bg-[#0F2532] flex items-center justify-center overflow-hidden relative">
                          {kind === 'image' ? (
                            <CmsImage
                              src={asset.url}
                              alt={asset.altText || asset.title}
                              className="w-full h-full object-cover"
                              fallback={<ImageIcon className="w-6 h-6 text-[#475569] dark:text-[#AABBC7]/40" />}
                            />
                          ) : kind === 'video' ? (
                            <div className="flex flex-col items-center gap-1 text-[#008975] dark:text-[#00F6C5]">
                              <Film className="w-7 h-7" />
                              <span className="text-[10px] uppercase tracking-wider text-[#475569] dark:text-[#AABBC7]">Video</span>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-1 text-[#008975] dark:text-[#00BFA5]">
                              <FileText className="w-7 h-7" />
                              <span className="text-[10px] uppercase tracking-wider text-[#475569] dark:text-[#AABBC7]">
                                {asset.fileName.split('.').pop()?.toUpperCase() || 'DOC'}
                              </span>
                            </div>
                          )}
                          {isPicked && (
                            <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#00F6C5] text-[#091929] flex items-center justify-center">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                        <div className="p-2.5">
                          <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{asset.title}</p>
                          <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] flex items-center justify-between gap-2">
                            <span className="truncate">{asset.folder}</span>
                            <span className="shrink-0">{formatFileSize(asset.sizeBytes)}</span>
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Confirmation Footer */}
            <div className="px-5 py-3 border-t border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/70 dark:bg-[#091929]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#475569] dark:text-[#AABBC7] min-w-0 truncate">
                {selectedAsset ? (
                  <>
                    Selected: <strong className="text-[#091929] dark:text-[#F4F7FA]">{selectedAsset.title}</strong>{' '}
                    <span className="font-mono text-[11px] text-[#008975] dark:text-[#00F6C5]">({selectedAsset.id})</span>
                  </>
                ) : (
                  'Click an item to preview and confirm, or double-click to select immediately.'
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedAsset}
                  onClick={() => {
                    if (!selectedAsset) return;
                    onSelect(selectedAsset.url, selectedAsset);
                    onClose();
                  }}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-40 cursor-pointer"
                >
                  Confirm Selection
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// --- Media Library Panel ---
export function AdminMediaLibraryPanel({
  assets,
  mediaBlobConfigured,
  onReload,
}: {
  assets: MediaAssetRecord[];
  mediaBlobConfigured: boolean;
  onReload: () => Promise<void>;
}) {
  const [folderFilter, setFolderFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFolder, setUploadFolder] = useState<MediaFolder>('General');
  const [externalUrl, setExternalUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<MediaAssetRecord | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<MediaAssetRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaAssetRecord | null>(null);
  const [editingMeta, setEditingMeta] = useState<{ id: string; title: string; folder: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const replaceFileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      const okFolder = folderFilter === 'All' || a.folder === folderFilter;
      const okSearch =
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.fileName.toLowerCase().includes(q) ||
        a.folder.toLowerCase().includes(q);
      return okFolder && okSearch;
    });
  }, [assets, folderFilter, search]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const created = await uploadInlineMediaAsset({
        file,
        title: uploadTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
        folder: uploadFolder,
      });
      setUploadTitle('');
      await onReload();
      setMessage(`Uploaded "${created.title}" to persistent storage.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replaceTarget) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await uploadInlineMediaAsset({
        file,
        title: replaceTarget.title,
        folder: replaceTarget.folder,
        existingId: replaceTarget.id,
      });
      await onReload();
      setMessage(`Replaced image for "${replaceTarget.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to replace image.');
    } finally {
      setBusy(false);
      setReplaceTarget(null);
      if (replaceFileRef.current) replaceFileRef.current.value = '';
    }
  };

  const handleAddExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const created = await saveExternalMediaAsset({
        title: uploadTitle.trim() || 'External Image',
        folder: uploadFolder,
        externalUrl,
      });
      setUploadTitle('');
      setExternalUrl('');
      await onReload();
      setMessage(`Added external image "${created.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save external image URL.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError('');
    try {
      await deleteMediaAsset(deleteTarget);
      await onReload();
      setMessage(`Deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete asset.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMeta) return;
    setBusy(true);
    setError('');
    try {
      await updateMediaAssetMeta(editingMeta.id, editingMeta.title, editingMeta.folder);
      setEditingMeta(null);
      await onReload();
      setMessage('Updated image title and folder.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update image details.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = (asset: MediaAssetRecord) => {
    navigator.clipboard?.writeText(asset.url).catch(() => undefined);
    setCopiedId(asset.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#091929] dark:text-[#F4F7FA]">Image &amp; Media Library</h2>
          <p className="text-sm text-[#475569] dark:text-[#AABBC7]">
            Upload persistent images (PNG, JPEG, WEBP, GIF up to 500 KB stored in Firestore) or register HTTPS media URLs.
          </p>
        </div>
        <span className="text-xs font-medium text-[#008975] dark:text-[#00F6C5] bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg px-3 py-1.5 shrink-0">
          {mediaBlobConfigured ? 'Persistent Cloud + Blob Ready' : 'Persistent Firestore Storage'}
        </span>
      </div>

      {/* Upload & External URL Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-5">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" /> Upload Image File
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="Image title (optional)"
              className="px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
            <select
              value={uploadFolder}
              onChange={(e) => setUploadFolder(e.target.value as MediaFolder)}
              className="px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            >
              {MEDIA_FOLDERS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileUpload}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="w-full py-2.5 text-sm gd-btn-primary inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            {busy ? 'Optimizing & Uploading…' : 'Choose Image & Upload'}
          </button>
          <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
            Works from phone gallery or desktop. Large photos are automatically compressed for persistent storage (SVG blocked).
          </p>
        </div>

        <form onSubmit={handleAddExternal} className="space-y-3 border-t lg:border-t-0 lg:border-l border-[#DCE5EE] dark:border-[#16404A] pt-4 lg:pt-0 lg:pl-5">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" /> Register External HTTPS Image
          </h3>
          <input
            type="url"
            required
            maxLength={MAX_MEDIA_URL_LEN}
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
            placeholder="https://cdn.example.com/banner.webp"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 text-sm gd-btn-secondary inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Save Image URL to “{uploadFolder}”
          </button>
        </form>
      </div>

      {message && (
        <div className="rounded-lg border border-[#00BFA5]/50 bg-white dark:bg-[#0F2532] px-4 py-2.5 text-sm text-[#008975] dark:text-[#00F6C5]">{message}</div>
      )}
      {error && (
        <div className="rounded-lg border border-[#008975]/60 dark:border-[#00F6C5]/60 bg-[#F4F7FA] dark:bg-[#091929] px-4 py-2.5 text-sm text-[#091929] dark:text-[#F4F7FA]">{error}</div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search media by title, filename, or folder…"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['All', ...MEDIA_FOLDERS].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFolderFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                folderFilter === f
                  ? 'bg-[#00F6C5] text-[#091929]'
                  : 'bg-white dark:bg-[#0F2532] text-[#475569] dark:text-[#AABBC7] border border-[#DCE5EE] dark:border-[#16404A] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <input
        ref={replaceFileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={handleReplaceFile}
      />

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-12 text-center space-y-2">
          <FolderOpen className="w-8 h-8 text-[#008975] dark:text-[#00F6C5] mx-auto" />
          <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">No images in this view yet</p>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Upload an image above to build your reusable media library.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((asset) => (
            <div
              key={asset.id}
              className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => setPreviewAsset(asset)}
                className="aspect-video bg-[#F4F7FA] dark:bg-[#091929] flex items-center justify-center overflow-hidden cursor-pointer relative group"
              >
                <CmsImage
                  src={asset.url}
                  alt={asset.title}
                  className="w-full h-full object-cover"
                  fallback={<ImageIcon className="w-7 h-7 text-[#475569] dark:text-[#AABBC7]/40" />}
                />
                <span className="absolute inset-0 bg-[#F4F7FA]/60 dark:bg-[#091929]/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">
                  <Eye className="w-4 h-4 mr-1" /> Preview
                </span>
              </button>
              <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                {editingMeta?.id === asset.id ? (
                  <form onSubmit={handleSaveMeta} className="space-y-2">
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={editingMeta.title}
                      onChange={(e) => setEditingMeta({ ...editingMeta, title: e.target.value })}
                      className="w-full px-2 py-1 text-xs rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                    />
                    <select
                      value={editingMeta.folder}
                      onChange={(e) => setEditingMeta({ ...editingMeta, folder: e.target.value })}
                      className="w-full px-2 py-1 text-xs rounded border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      {MEDIA_FOLDERS.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 px-2 py-1 rounded text-[11px] font-semibold bg-[#00F6C5] text-[#091929] cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingMeta(null)}
                        className="px-2 py-1 rounded text-[11px] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div>
                    <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{asset.title}</p>
                    <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] flex items-center justify-between gap-2 mt-0.5">
                      <span>{asset.folder}</span>
                      <span>
                        {asset.storageType === 'inline'
                          ? `${Math.max(1, Math.round(asset.sizeBytes / 1024))} KB`
                          : 'HTTPS'}
                      </span>
                    </p>
                  </div>
                )}
                <div className="flex items-center gap-1.5 pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
                  <button
                    type="button"
                    onClick={() => handleCopy(asset)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                  >
                    {copiedId === asset.id ? <Check className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === asset.id ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    title="Rename or move folder"
                    onClick={() => setEditingMeta({ id: asset.id, title: asset.title, folder: String(asset.folder) })}
                    className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Replace image"
                    onClick={() => {
                      setReplaceTarget(asset);
                      replaceFileRef.current?.click();
                    }}
                    className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete image"
                    onClick={() => setDeleteTarget(asset)}
                    className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#091929] dark:text-[#F4F7FA]">{previewAsset.title}</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">{previewAsset.folder} • {previewAsset.url}</p>
              </div>
              <button type="button" onClick={() => setPreviewAsset(null)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 bg-[#F4F7FA] dark:bg-[#091929] flex items-center justify-center max-h-[65vh] overflow-auto">
              <CmsImage
                src={previewAsset.url}
                alt={previewAsset.title}
                className="max-h-[58vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Delete media image?"
          message={`Are you sure you want to permanently remove "${deleteTarget.title}" from the Media Library? Any page still referencing ${deleteTarget.url} will fall back gracefully.`}
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}

// --- Homepage CMS Panel ---
export function AdminHomepagePanel({
  settings,
  mediaAssets,
  onReload,
  onAssetsChanged,
}: {
  settings: SiteSettings;
  mediaAssets: MediaAssetRecord[];
  onReload: () => Promise<void>;
  onAssetsChanged: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<SiteSettings>(() => ({
    ...settings,
    homeSections: { ...DEFAULT_HOME_SECTIONS, ...(settings.homeSections || {}) },
  }));
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pickerField, setPickerField] = useState<null | 'heroBgImageUrl' | 'heroLaptopImageUrl' | 'heroPhoneImageUrl'>(null);

  const sections = draft.homeSections || DEFAULT_HOME_SECTIONS;

  const setSection = (key: keyof typeof DEFAULT_HOME_SECTIONS, value: boolean) => {
    setDraft((prev) => ({
      ...prev,
      homeSections: {
        ...DEFAULT_HOME_SECTIONS,
        ...(prev.homeSections || {}),
        [key]: value,
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      await saveSiteSettings(draft);
      await onReload();
      setSavedMsg('Homepage content published live.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save homepage settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#091929] dark:text-[#F4F7FA]">Homepage Management</h2>
          <p className="text-sm text-[#475569] dark:text-[#AABBC7]">Edit hero copy, CTA buttons, device visuals, promotional banners, and homepage section visibility.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm gd-btn-secondary cursor-pointer"
          >
            <Eye className="w-4 h-4" /> Preview
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm gd-btn-primary cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Publishing…' : 'Publish Changes'}
          </button>
        </div>
      </div>

      {savedMsg && <div className="rounded-lg border border-[#00BFA5]/50 bg-white dark:bg-[#0F2532] px-4 py-2.5 text-sm text-[#008975] dark:text-[#00F6C5]">{savedMsg}</div>}
      {error && <div className="rounded-lg border border-[#008975]/60 dark:border-[#00F6C5]/60 bg-[#F4F7FA] dark:bg-[#091929] px-4 py-2.5 text-sm text-[#091929] dark:text-[#F4F7FA]">{error}</div>}

      {/* Hero Content */}
      <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-5 space-y-4">
        <h3 className="text-sm font-bold text-[#008975] dark:text-[#00F6C5] uppercase tracking-wider">Hero Section</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 block md:col-span-2">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Eyebrow Line</span>
            <input
              type="text"
              maxLength={120}
              value={draft.heroEyebrow || ''}
              onChange={(e) => setDraft({ ...draft, heroEyebrow: e.target.value })}
              placeholder="CREATIVE · STRATEGIC · IMPACTFUL"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="space-y-1.5 block md:col-span-2">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Main Headline</span>
            <input
              type="text"
              maxLength={180}
              value={draft.heroHeadline || ''}
              onChange={(e) => setDraft({ ...draft, heroHeadline: e.target.value })}
              placeholder="Digital Solutions. Creative Thinking. Business Growth."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="space-y-1.5 block md:col-span-2">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Hero Supporting Description</span>
            <textarea
              rows={3}
              maxLength={600}
              value={draft.heroDescription || ''}
              onChange={(e) => setDraft({ ...draft, heroDescription: e.target.value })}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Primary Button Text</span>
            <input
              type="text"
              maxLength={60}
              value={draft.heroPrimaryCta || ''}
              onChange={(e) => setDraft({ ...draft, heroPrimaryCta: e.target.value })}
              placeholder="Explore Our Work"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Primary Button Destination</span>
            <select
              value={draft.heroPrimaryCtaRoute || 'portfolio'}
              onChange={(e) => setDraft({ ...draft, heroPrimaryCtaRoute: e.target.value })}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            >
              {PUBLIC_ROUTE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Secondary Button Text</span>
            <input
              type="text"
              maxLength={60}
              value={draft.heroSecondaryCta || ''}
              onChange={(e) => setDraft({ ...draft, heroSecondaryCta: e.target.value })}
              placeholder="Get a Quote"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">Secondary Button Destination</span>
            <select
              value={draft.heroSecondaryCtaRoute || 'quote'}
              onChange={(e) => setDraft({ ...draft, heroSecondaryCtaRoute: e.target.value })}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            >
              {PUBLIC_ROUTE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>

        {/* Hero Visual Assets */}
        <div className="pt-3 border-t border-[#DCE5EE] dark:border-[#16404A] grid grid-cols-1 md:grid-cols-3 gap-4">
          {([
            { key: 'heroBgImageUrl', label: 'Background Overlay Image' },
            { key: 'heroLaptopImageUrl', label: '3D Laptop Screen Visual' },
            { key: 'heroPhoneImageUrl', label: 'Smartphone Screen Visual' },
          ] as const).map(({ key, label }) => (
            <div key={key} className="space-y-2 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-3">
              <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">{label}</p>
              <div className="aspect-video rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden flex items-center justify-center">
                {draft[key] ? (
                  <CmsImage
                    src={draft[key]}
                    alt={label}
                    className="w-full h-full object-cover"
                    fallback={<span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Default built-in visual</span>}
                  />
                ) : (
                  <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Default built-in visual</span>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPickerField(key)}
                  className="flex-1 px-2.5 py-1.5 text-xs gd-btn-secondary cursor-pointer"
                >
                  Choose Image
                </button>
                {draft[key] && (
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, [key]: '' })}
                    className="px-2.5 py-1.5 rounded-lg text-xs border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Promo Banner */}
      <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#008975] dark:text-[#00F6C5] uppercase tracking-wider">Promotional Banner</h3>
          <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(draft.promoBannerActive)}
              onChange={(e) => setDraft({ ...draft, promoBannerActive: e.target.checked })}
              className="accent-[#00F6C5]"
            />
            Banner Enabled
          </label>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            maxLength={240}
            value={draft.promoBannerText || ''}
            onChange={(e) => setDraft({ ...draft, promoBannerText: e.target.value })}
            placeholder="e.g. Booking new business website & brand identity projects this month."
            className="md:col-span-2 px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
          />
          <input
            type="text"
            maxLength={60}
            value={draft.promoBannerCtaLabel || ''}
            onChange={(e) => setDraft({ ...draft, promoBannerCtaLabel: e.target.value })}
            placeholder="CTA Label (e.g. Get a Quote)"
            className="px-3.5 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
          />
        </div>
        <div className="max-w-xs">
          <span className="text-xs font-medium text-[#475569] dark:text-[#AABBC7] block mb-1">Banner CTA Destination</span>
          <select
            value={draft.promoBannerCtaRoute || 'quote'}
            onChange={(e) => setDraft({ ...draft, promoBannerCtaRoute: e.target.value })}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
          >
            {PUBLIC_ROUTE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>

      {/* Section Headings & Visibility */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#008975] dark:text-[#00F6C5] uppercase tracking-wider">Section Headings &amp; Copy</h3>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Services Section Heading</span>
            <input
              type="text"
              value={draft.servicesSectionHeading || ''}
              onChange={(e) => setDraft({ ...draft, servicesSectionHeading: e.target.value })}
              placeholder="Services built to work together."
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Services Section Description</span>
            <input
              type="text"
              value={draft.servicesSectionDesc || ''}
              onChange={(e) => setDraft({ ...draft, servicesSectionDesc: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Portfolio Section Heading</span>
            <input
              type="text"
              value={draft.portfolioSectionHeading || ''}
              onChange={(e) => setDraft({ ...draft, portfolioSectionHeading: e.target.value })}
              placeholder="Selected concepts & capability showcase."
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Process Section Heading</span>
            <input
              type="text"
              value={draft.processSectionHeading || ''}
              onChange={(e) => setDraft({ ...draft, processSectionHeading: e.target.value })}
              placeholder="Simple, transparent delivery from brief to launch."
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Bottom CTA Heading</span>
            <input
              type="text"
              value={draft.ctaHeading || ''}
              onChange={(e) => setDraft({ ...draft, ctaHeading: e.target.value })}
              placeholder="Ready to build something clear, modern, and built to grow?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Bottom CTA Description</span>
            <input
              type="text"
              value={draft.ctaDescription || ''}
              onChange={(e) => setDraft({ ...draft, ctaDescription: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
        </div>

        <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#008975] dark:text-[#00F6C5] uppercase tracking-wider">Homepage Section Visibility</h3>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Toggle which sections appear on the live public homepage.</p>
          <div className="space-y-2.5 pt-1">
            {([
              ['showHeroCards', 'Floating 4 Service Highlights in Hero'],
              ['showPromoBanner', 'Promotional Announcement Banner'],
              ['showServices', 'Featured Services Section'],
              ['showPortfolio', 'Portfolio Showcase Section'],
              ['showProcess', 'How We Work Process Section'],
              ['showCta', 'Bottom Call-to-Action Section'],
            ] as const).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] px-4 py-3 cursor-pointer"
              >
                <span className="text-sm text-[#091929] dark:text-[#F4F7FA]">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(sections[key])}
                  onChange={(e) => setSection(key, e.target.checked)}
                  className="w-4 h-4 accent-[#00F6C5]"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929]">
            <div className="px-5 py-3.5 border-b border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] flex items-center justify-between">
              <span className="text-sm font-bold text-[#091929] dark:text-[#F4F7FA]">Homepage Hero Preview</span>
              <button type="button" onClick={() => setPreviewOpen(false)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-8 space-y-6">
              {draft.promoBannerActive && draft.promoBannerText && (
                <div className="rounded-xl border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-white dark:bg-[#0F2532] px-4 py-2.5 text-center text-xs text-[#091929] dark:text-[#F4F7FA]">
                  {draft.promoBannerText}{' '}
                  <span className="text-[#008975] dark:text-[#00F6C5] font-semibold underline">{draft.promoBannerCtaLabel || 'Learn more'}</span>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#008975] dark:text-[#00F6C5]">
                    {draft.heroEyebrow || 'CREATIVE · STRATEGIC · IMPACTFUL'}
                  </p>
                  <h4 className="text-3xl font-extrabold text-[#091929] dark:text-[#F4F7FA] leading-tight">
                    {draft.heroHeadline || 'Digital Solutions. Creative Thinking. Business Growth.'}
                  </h4>
                  <p className="text-sm text-[#475569] dark:text-[#AABBC7]">
                    {draft.heroDescription || 'Supporting description appears here.'}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <span className="px-4 py-2 rounded-lg text-xs font-bold bg-[#00F6C5] text-[#091929]">
                      {draft.heroPrimaryCta || 'Explore Our Work'}
                    </span>
                    <span className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]">
                      {draft.heroSecondaryCta || 'Get a Quote'}
                    </span>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="aspect-video rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden flex items-center justify-center">
                    {draft.heroLaptopImageUrl ? (
                      <CmsImage src={draft.heroLaptopImageUrl} alt="Laptop preview" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Built-in 3D Laptop UI</span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] text-center">
                    Active sections: {Object.entries(sections).filter(([, v]) => v).map(([k]) => k.replace(/^show/, '')).join(', ')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={Boolean(pickerField)}
        assets={mediaAssets}
        defaultFolder="Hero"
        onClose={() => setPickerField(null)}
        onAssetsChanged={onAssetsChanged}
        onSelect={(url) => {
          if (pickerField) setDraft((prev) => ({ ...prev, [pickerField]: url }));
        }}
      />
    </form>
  );
}

// --- Pricing Management Panel ---
export function AdminPricingPanel({
  settings,
  services,
  packages,
  onReload,
}: {
  settings: SiteSettings;
  services: ServiceItem[];
  packages: PricingPackageRecord[];
  onReload: () => Promise<void>;
}) {
  const [showPublic, setShowPublic] = useState(settings.showPricingPublic !== false);
  const [editing, setEditing] = useState<PricingPackageRecord | null>(null);
  const [featuresText, setFeaturesText] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PricingPackageRecord | null>(null);

  const openNew = () => {
    setIsNew(true);
    setFeaturesText('');
    setEditing({
      id: `pkg-${Date.now().toString(36)}`,
      name: '',
      category: SERVICE_CATEGORIES[0],
      description: '',
      priceKes: 0,
      quoteOnly: false,
      billingLabel: 'Per project',
      features: [],
      featured: false,
      active: true,
      sortOrder: packages.length + 1,
    });
  };

  const openEdit = (pkg: PricingPackageRecord) => {
    setIsNew(false);
    setFeaturesText(pkg.features.join('\n'));
    setEditing({ ...pkg });
  };

  const handleTogglePublic = async (checked: boolean) => {
    setShowPublic(checked);
    setErr('');
    try {
      await saveSiteSettings({ ...settings, showPricingPublic: checked });
      await onReload();
      setMsg(checked ? 'Public pricing figures are now visible.' : 'Public site now displays Quotation-Only mode.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update visibility.');
    }
  };

  const handleToggleServiceQuoteOnly = async (svc: ServiceItem) => {
    setErr('');
    try {
      await saveServiceItem({ ...svc, quoteOnly: !svc.quoteOnly }, false);
      await onReload();
      setMsg(`Updated "${svc.title}" to ${!svc.quoteOnly ? 'Quote Only' : 'priced'}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update service.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (editing.name.trim().length < 2) {
      setErr('Package name must be at least 2 characters.');
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const features = featuresText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 12);
      await savePricingPackage({ ...editing, features }, isNew);
      await onReload();
      setEditing(null);
      setMsg(isNew ? 'Created pricing package.' : 'Updated pricing package.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save package.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deletePricingPackage(deleteTarget.id, deleteTarget.name);
      await onReload();
      setDeleteTarget(null);
      setMsg(`Deleted "${deleteTarget.name}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete package.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#091929] dark:text-[#F4F7FA]">Pricing Management</h2>
          <p className="text-sm text-[#475569] dark:text-[#AABBC7]">Manage dynamic pricing packages, toggle public price visibility, and set services to quote-only.</p>
        </div>
        <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 px-4 py-2 text-sm gd-btn-primary cursor-pointer shrink-0">
          <Plus className="w-4 h-4" /> Add Package
        </button>
      </div>

      {/* Global Visibility Toggle */}
      <label className="flex items-center justify-between gap-4 rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-4 cursor-pointer">
        <div>
          <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Display Prices Publicly on Website</p>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">When disabled, the Pricing and Services pages show “Request a Quote” instead of KES amounts.</p>
        </div>
        <input
          type="checkbox"
          checked={showPublic}
          onChange={(e) => handleTogglePublic(e.target.checked)}
          className="w-5 h-5 accent-[#00F6C5]"
        />
      </label>

      {msg && <div className="rounded-lg border border-[#00BFA5]/50 bg-white dark:bg-[#0F2532] px-4 py-2.5 text-sm text-[#008975] dark:text-[#00F6C5]">{msg}</div>}
      {err && <div className="rounded-lg border border-[#008975]/60 dark:border-[#00F6C5]/60 bg-[#F4F7FA] dark:bg-[#091929] px-4 py-2.5 text-sm text-[#091929] dark:text-[#F4F7FA]">{err}</div>}

      {/* Package Cards */}
      {packages.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-10 text-center text-sm text-[#475569] dark:text-[#AABBC7]">
          No custom pricing packages added yet. Click “Add Package” to publish your first package card.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {packages.map((pkg) => (
            <div
              key={pkg.id}
              className={`rounded-2xl border bg-white dark:bg-[#0F2532] p-5 flex flex-col justify-between gap-4 ${
                pkg.featured ? 'border-[#008975] dark:border-[#00F6C5]' : 'border-[#DCE5EE] dark:border-[#16404A]'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-[#008975] dark:text-[#00F6C5] font-semibold uppercase tracking-wide">{pkg.category}</p>
                    <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">{pkg.name}</h3>
                  </div>
                  {pkg.featured && <Star className="w-4 h-4 text-[#008975] dark:text-[#00F6C5] shrink-0 fill-[#00F6C5]" />}
                </div>
                <p className="text-2xl font-extrabold text-[#091929] dark:text-[#F4F7FA]">
                  {pkg.quoteOnly ? 'Quote Only' : formatKes(pkg.priceKes)}
                </p>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">{pkg.billingLabel} • {pkg.active ? 'Visible' : 'Hidden'}</p>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">{pkg.description}</p>
                {pkg.features.length > 0 && (
                  <ul className="space-y-1 pt-2 border-t border-[#DCE5EE] dark:border-[#16404A] text-xs text-[#475569] dark:text-[#AABBC7]">
                    {pkg.features.slice(0, 5).map((f) => (
                      <li key={f} className="flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5] shrink-0" />
                        <span className="truncate">{f}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex gap-2 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
                <button type="button" onClick={() => openEdit(pkg)} className="flex-1 py-1.5 text-xs gd-btn-secondary inline-flex items-center justify-center gap-1 cursor-pointer">
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </button>
                <button type="button" onClick={() => setDeleteTarget(pkg)} className="px-3 py-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Service Quote-Only Quick Table */}
      <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE5EE] dark:border-[#16404A]">
          <h3 className="text-sm font-bold text-[#091929] dark:text-[#F4F7FA]">Service Price Mode (Quick Toggle)</h3>
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Service</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Guide Price</th>
                <th className="px-4 py-2.5 text-right">Quote Only</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {services.map((svc) => (
                <tr key={svc.id} className="hover:bg-[#EEF3F7]/50 dark:hover:bg-[#091929]/50">
                  <td className="px-4 py-2.5 font-medium text-[#091929] dark:text-[#F4F7FA]">{svc.title}</td>
                  <td className="px-4 py-2.5 text-[#475569] dark:text-[#AABBC7]">{svc.category}</td>
                  <td className="px-4 py-2.5 text-[#091929] dark:text-[#F4F7FA]">{svc.quoteOnly ? 'Quote Only' : formatKes(svc.startingPriceKes)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <input
                      type="checkbox"
                      checked={Boolean(svc.quoteOnly)}
                      onChange={() => handleToggleServiceQuoteOnly(svc)}
                      className="w-4 h-4 accent-[#00F6C5] cursor-pointer"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit/Create Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSave} className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">{isNew ? 'Add Pricing Package' : 'Edit Pricing Package'}</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Package Name</span>
                <input required type="text" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Category</span>
                <select value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]">
                  {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Billing Label</span>
                <input type="text" value={editing.billingLabel} onChange={(e) => setEditing({ ...editing, billingLabel: e.target.value })} placeholder="Per project / Monthly" className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Price (KES)</span>
                <input type="number" min={0} disabled={editing.quoteOnly} value={editing.priceKes} onChange={(e) => setEditing({ ...editing, priceKes: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-50" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Display Order</span>
                <input type="number" min={0} value={editing.sortOrder} onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]" />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Description</span>
                <textarea rows={2} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]" />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Included Features (one per line, max 12)</span>
                <textarea rows={4} value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]" />
              </label>
            </div>
            <div className="flex flex-wrap gap-5 text-xs text-[#091929] dark:text-[#F4F7FA]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editing.quoteOnly} onChange={(e) => setEditing({ ...editing, quoteOnly: e.target.checked })} className="accent-[#00F6C5]" /> Quote Only
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editing.featured} onChange={(e) => setEditing({ ...editing, featured: e.target.checked })} className="accent-[#00F6C5]" /> Featured
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} className="accent-[#00F6C5]" /> Active on Website
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-sm gd-btn-primary cursor-pointer disabled:opacity-50">
                {busy ? 'Saving…' : 'Save Package'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Delete pricing package?"
          message={`Remove "${deleteTarget.name}" permanently from the pricing page?`}
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}

// --- Blog Management Panel ---
function getEffectiveBlogStatus(post: BlogPostRecord): BlogPostStatus {
  if (post.status === 'draft' || post.status === 'published' || post.status === 'archived') {
    return post.status;
  }
  return post.published ? 'published' : 'draft';
}

export function AdminBlogPanel({
  posts,
  mediaAssets,
  onReload,
  onAssetsChanged,
}: {
  posts: BlogPostRecord[];
  mediaAssets: MediaAssetRecord[];
  onReload: () => Promise<void>;
  onAssetsChanged: () => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BlogPostStatus>('all');
  const [editing, setEditing] = useState<BlogPostRecord | null>(null);
  const [tagsDraft, setTagsDraft] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingDrafts, setLoadingDrafts] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewPost, setPreviewPost] = useState<BlogPostRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogPostRecord | null>(null);

  const missingDraftArticles = useMemo(() => {
    const existingSlugs = new Set(posts.map((p) => (p.slug || p.id).trim().toLowerCase()));
    return INITIAL_BLOG_DRAFT_ARTICLES.filter(
      (draft) => !existingSlugs.has(draft.slug.toLowerCase()),
    );
  }, [posts]);

  const counts = useMemo(() => {
    let draft = 0;
    let published = 0;
    let archived = 0;
    for (const p of posts) {
      const s = getEffectiveBlogStatus(p);
      if (s === 'published') published += 1;
      else if (s === 'archived') archived += 1;
      else draft += 1;
    }
    return { all: posts.length, draft, published, archived };
  }, [posts]);

  const filtered = posts.filter((p) => {
    const q = search.trim().toLowerCase();
    const s = getEffectiveBlogStatus(p);
    if (statusFilter !== 'all' && s !== statusFilter) return false;
    return (
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  });

  const openNew = () => {
    setIsNew(true);
    setErr('');
    setMsg('');
    setTagsDraft('');
    setEditing({
      id: `post-${Date.now().toString(36)}`,
      title: '',
      slug: '',
      category: BLOG_CATEGORIES[0],
      excerpt: '',
      content: '',
      featuredImageUrl: '',
      authorName: 'Genius Digital Team',
      publishedAt: new Date().toISOString().slice(0, 10),
      readingTimeMinutes: undefined,
      tags: [],
      featured: false,
      status: 'draft',
      seoTitle: '',
      seoDescription: '',
      published: false,
    });
  };

  const openEdit = (post: BlogPostRecord) => {
    const effectiveStatus = getEffectiveBlogStatus(post);
    setIsNew(false);
    setErr('');
    setMsg('');
    setTagsDraft((post.tags || []).join(', '));
    setEditing({
      ...post,
      status: effectiveStatus,
      published: effectiveStatus === 'published',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (editing.title.trim().length < 2) {
      setErr('Article title must be at least 2 characters.');
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const slug = slugify(editing.slug.trim() || editing.title);
      const duplicate = posts.find(
        (other) => other.slug.trim().toLowerCase() === slug && other.id !== editing.id,
      );
      if (duplicate) {
        setErr(`Slug "${slug}" is already used by "${duplicate.title}". Please choose a unique slug.`);
        setBusy(false);
        return;
      }
      const status = getEffectiveBlogStatus(editing);
      const parsedTags = tagsDraft
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 12);
      await saveBlogPost(
        {
          ...editing,
          slug,
          status,
          published: status === 'published',
          tags: parsedTags,
          readingTimeMinutes:
            editing.readingTimeMinutes || estimateReadingTimeMinutes(editing.content),
        },
        isNew,
      );
      await onReload();
      setEditing(null);
      setMsg(
        isNew
          ? `Blog article created as ${status}.`
          : `Blog article updated (${status}).`,
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save blog post.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStatus = async (post: BlogPostRecord, nextStatus: BlogPostStatus) => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await saveBlogPost(
        {
          ...post,
          status: nextStatus,
          published: nextStatus === 'published',
        },
        false,
      );
      await onReload();
      setMsg(`Updated "${post.title}" to ${nextStatus}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update article status.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadInitialDrafts = async () => {
    if (loadingDrafts || missingDraftArticles.length === 0) return;
    setLoadingDrafts(true);
    setErr('');
    setMsg('');
    let createdCount = 0;
    const failed: string[] = [];

    for (const draft of missingDraftArticles) {
      try {
        await saveBlogPost(
          {
            ...draft,
            status: 'draft',
            published: false,
          },
          true,
        );
        createdCount += 1;
      } catch (loadErr) {
        console.error(`Failed to create draft "${draft.title}":`, loadErr);
        failed.push(draft.title);
      }
    }

    await onReload();
    setLoadingDrafts(false);
    const skipped = INITIAL_BLOG_DRAFT_ARTICLES.length - missingDraftArticles.length;
    if (failed.length > 0) {
      setErr(
        `Created ${createdCount} draft article(s)${skipped > 0 ? ` (${skipped} already existed)` : ''}. Failed: ${failed.join(', ')}.`,
      );
      return;
    }
    setMsg(
      `Loaded ${createdCount} unpublished draft article(s)${skipped > 0 ? ` (${skipped} already existed)` : ''}. Review, attach images from Media Library, and publish each individually.`,
    );
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteBlogPost(deleteTarget.id, deleteTarget.title);
      await onReload();
      setDeleteTarget(null);
      setMsg(`Deleted "${deleteTarget.title}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete post.');
    } finally {
      setBusy(false);
    }
  };

  const previewBlocks = useMemo(
    () => (previewPost ? parseArticleBlocks(previewPost.content || previewPost.excerpt) : []),
    [previewPost],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#091929] dark:text-[#F4F7FA]">Blog Management</h2>
          <p className="text-sm text-[#475569] dark:text-[#AABBC7]">
            Create, edit, preview, publish, archive, and manage SEO metadata for Genius Digital articles.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {missingDraftArticles.length > 0 && (
            <button
              type="button"
              onClick={() => void handleLoadInitialDrafts()}
              disabled={loadingDrafts || busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#007564] dark:text-[#00F6C5] hover:bg-[#008975]/20 cursor-pointer disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              {loadingDrafts
                ? 'Loading Drafts…'
                : `Load ${missingDraftArticles.length} Draft Articles`}
            </button>
          )}
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm gd-btn-primary cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" /> New Article
          </button>
        </div>
      </div>

      {msg && (
        <div
          role="status"
          className="rounded-lg border border-[#00BFA5]/50 bg-white dark:bg-[#0F2532] px-4 py-2.5 text-sm text-[#008975] dark:text-[#00F6C5]"
        >
          {msg}
        </div>
      )}
      {err && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-sm text-rose-800 dark:text-rose-200"
        >
          {err}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929]">
          {(['all', 'draft', 'published', 'archived'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                statusFilter === tab
                  ? 'bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#00F6C5] shadow-sm'
                  : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              {tab} ({counts[tab]})
            </button>
          ))}
        </div>
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, category, or tag…"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-10 text-center space-y-3">
          <p className="text-sm text-[#475569] dark:text-[#AABBC7]">
            {posts.length === 0
              ? 'No articles yet. Create a new article or load the 15 prepared unpublished drafts.'
              : 'No articles match your current filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((post) => {
            const effectiveStatus = getEffectiveBlogStatus(post);
            const catMeta = resolveBlogCategoryMeta(post.category);
            const mins = estimateReadingTimeMinutes(post.content, post.readingTimeMinutes);
            return (
              <div
                key={post.id}
                className="rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] overflow-hidden flex flex-col"
              >
                <div className="aspect-[16/10] bg-[#F4F7FA] dark:bg-[#091929] flex items-center justify-center overflow-hidden">
                  <CmsImage
                    src={post.featuredImageUrl || catMeta.image}
                    alt={post.title}
                    className="w-full h-full object-cover"
                    fallback={<ImageIcon className="w-6 h-6 text-[#475569] dark:text-[#AABBC7]/40" />}
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#008975] dark:text-[#00F6C5] font-semibold truncate">
                        {post.category}
                      </span>
                      <span className="text-[#475569] dark:text-[#AABBC7] capitalize shrink-0">
                        {effectiveStatus}
                        {post.featured ? ' · Featured' : ''}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#091929] dark:text-[#F4F7FA] line-clamp-2">
                      {post.title}
                    </h3>
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7] line-clamp-2">
                      {post.excerpt}
                    </p>
                    <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] tabular-nums">
                      {formatBlogDate(post.publishedAt)} · {mins} min read · {post.authorName}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
                    <button
                      type="button"
                      onClick={() => setPreviewPost(post)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                      title="Preview"
                      aria-label={`Preview ${post.title}`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(post)}
                      className="flex-1 py-1.5 text-xs gd-btn-secondary inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    {effectiveStatus !== 'published' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(post, 'published')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[#008975]/40 text-[#007564] dark:text-[#00F6C5] hover:bg-[#008975]/10 cursor-pointer disabled:opacity-50"
                      >
                        Publish
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(post, 'draft')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer disabled:opacity-50"
                      >
                        Unpublish
                      </button>
                    )}
                    {effectiveStatus !== 'archived' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(post, 'archived')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer disabled:opacity-50"
                      >
                        Archive
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(post)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-rose-600 cursor-pointer"
                      title="Delete"
                      aria-label={`Delete ${post.title}`}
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

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">
                {isNew ? 'Create Blog Article' : 'Edit Blog Article'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                aria-label="Close editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Article Title</span>
                <input
                  required
                  type="text"
                  maxLength={180}
                  value={editing.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setEditing({ ...editing, title, slug: isNew ? slugify(title) : editing.slug });
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">SEO URL Slug</span>
                <input
                  type="text"
                  maxLength={120}
                  value={editing.slug}
                  onChange={(e) => setEditing({ ...editing, slug: slugify(e.target.value) })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Category</span>
                <select
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                >
                  {BLOG_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  {!BLOG_CATEGORIES.includes(editing.category) && editing.category && (
                    <option value={editing.category}>{editing.category}</option>
                  )}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Author</span>
                <input
                  type="text"
                  maxLength={100}
                  value={editing.authorName}
                  onChange={(e) => setEditing({ ...editing, authorName: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Publication Date</span>
                <input
                  type="date"
                  value={editing.publishedAt}
                  onChange={(e) => setEditing({ ...editing, publishedAt: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Estimated Reading Time (minutes)
                </span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={editing.readingTimeMinutes ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      readingTimeMinutes: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  placeholder={`Auto (${estimateReadingTimeMinutes(editing.content)} min)`}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Publication Status</span>
                <select
                  value={getEffectiveBlogStatus(editing)}
                  onChange={(e) => {
                    const nextStatus = e.target.value as BlogPostStatus;
                    setEditing({
                      ...editing,
                      status: nextStatus,
                      published: nextStatus === 'published',
                    });
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                >
                  <option value="draft">Draft (Private)</option>
                  <option value="published">Published (Public)</option>
                  <option value="archived">Archived (Hidden)</option>
                </select>
              </label>
              <div className="sm:col-span-2 space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7] block">
                  Featured Image (uses category photography automatically if left blank)
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editing.featuredImageUrl || ''}
                    onChange={(e) => setEditing({ ...editing, featuredImageUrl: e.target.value })}
                    placeholder="https://... or select from Media Library"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                  />
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="px-3 py-2 text-xs gd-btn-secondary cursor-pointer shrink-0"
                  >
                    Media Library
                  </button>
                </div>
              </div>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Short Excerpt</span>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={editing.excerpt}
                  onChange={(e) => setEditing({ ...editing, excerpt: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Full Article Content (use ## Heading, ### Subheading, - Bullet, 1. Numbered list)
                </span>
                <textarea
                  rows={10}
                  maxLength={12000}
                  value={editing.content}
                  onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] font-sans leading-relaxed"
                />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Tags (comma-separated, up to 12)
                </span>
                <input
                  type="text"
                  value={tagsDraft}
                  onChange={(e) => setTagsDraft(e.target.value)}
                  placeholder="Websites, SEO, Small Business, Kenya"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">SEO Title</span>
                <input
                  type="text"
                  maxLength={120}
                  value={editing.seoTitle || ''}
                  onChange={(e) => setEditing({ ...editing, seoTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">SEO Description</span>
                <input
                  type="text"
                  maxLength={300}
                  value={editing.seoDescription || ''}
                  onChange={(e) => setEditing({ ...editing, seoDescription: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editing.featured)}
                onChange={(e) => setEditing({ ...editing, featured: e.target.checked })}
                className="accent-[#00F6C5]"
              />
              Mark as Featured article (prioritized in Popular Posts when published)
            </label>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPreviewPost(editing)}
                className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer"
              >
                Preview
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-sm gd-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-sm gd-btn-primary cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Save Article'}
              </button>
            </div>
          </form>
        </div>
      )}

      {previewPost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#DCE5EE] bg-white">
            <div className="px-5 py-3.5 border-b border-[#DCE5EE] bg-[#F4F7FA] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#091929]">
                Article Preview · {getEffectiveBlogStatus(previewPost).toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setPreviewPost(null)}
                className="text-[#475569] hover:text-[#091929] cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <article className="p-6 sm:p-10 space-y-5 max-w-2xl mx-auto">
              <div className="aspect-[16/9] rounded-xl overflow-hidden border border-[#DCE5EE]">
                <CmsImage
                  src={previewPost.featuredImageUrl || resolveBlogCategoryMeta(previewPost.category).image}
                  alt={previewPost.title || 'Preview image'}
                  className="w-full h-full object-cover"
                />
              </div>
              <p className="text-xs font-semibold text-[#008975]">
                {previewPost.category} · {formatBlogDate(previewPost.publishedAt)} ·{' '}
                {estimateReadingTimeMinutes(previewPost.content, previewPost.readingTimeMinutes)} min read ·{' '}
                {previewPost.authorName}
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#091929] leading-tight">
                {previewPost.title || 'Untitled Article'}
              </h3>
              <div className="space-y-4 text-[15px] text-[#334155] leading-[1.75]">
                {previewBlocks.map((block, idx) => {
                  if (block.type === 'h2') {
                    return (
                      <h4 key={idx} className="font-display text-xl font-bold text-[#091929] pt-3">
                        {block.text}
                      </h4>
                    );
                  }
                  if (block.type === 'h3') {
                    return (
                      <h5 key={idx} className="font-display text-base font-semibold text-[#091929] pt-2">
                        {block.text}
                      </h5>
                    );
                  }
                  if (block.type === 'ul') {
                    return (
                      <ul key={idx} className="list-disc pl-5 space-y-1.5">
                        {block.items.map((item, j) => (
                          <li key={j}>{item}</li>
                        ))}
                      </ul>
                    );
                  }
                  if (block.type === 'ol') {
                    return (
                      <ol key={idx} className="list-decimal pl-5 space-y-1.5">
                        {block.items.map((item, j) => (
                          <li key={j}>{item}</li>
                        ))}
                      </ol>
                    );
                  }
                  return <p key={idx}>{block.text}</p>;
                })}
              </div>
            </article>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title="Delete blog article?"
          message={`Permanently delete "${deleteTarget.title}"?`}
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
        />
      )}

      <MediaPickerModal
        open={pickerOpen}
        assets={mediaAssets}
        defaultFolder="Blog"
        onClose={() => setPickerOpen(false)}
        onAssetsChanged={onAssetsChanged}
        onSelect={(url) => setEditing((prev) => (prev ? { ...prev, featuredImageUrl: url } : null))}
      />
    </div>
  );
}
