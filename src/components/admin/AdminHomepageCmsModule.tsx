import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  GitCompare,
  Globe,
  GripVertical,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Monitor,
  Plus,
  RotateCcw,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BlogPostRecord,
  HomepageConfigRecord,
  HomepageRevisionRecord,
  HomepageSectionConfig,
  HomepageSectionStatus,
  HomepageSectionType,
  MediaAssetRecord,
  PortfolioItem,
  ServiceItem,
  SiteSettings,
} from '../../types/models';
import { buildHomepageConfigFromSettings } from '../../data/defaults';
import {
  ALLOWED_HOMEPAGE_ROUTES,
  diffHomepageSections,
  fetchAdminHomepageState,
  publishHomepageDraft,
  restoreHomepageRevision,
  saveHomepageDraft,
  unpublishHomepage,
} from '../../lib/homepageRepository';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import { CmsImage } from '../CmsImage';
import { HomePage } from '../../pages/HomePage';
import { MediaPickerModal } from './AdminCmsPanels';

type EditorTab =
  | 'sections'
  | 'hero'
  | 'promo_banner'
  | 'about'
  | 'services'
  | 'portfolio'
  | 'why_choose_us'
  | 'process'
  | 'statistics'
  | 'testimonials'
  | 'blog'
  | 'cta'
  | 'seo';

const SUPPORTED_SECTION_META: ReadonlyArray<{
  type: HomepageSectionType;
  label: string;
  description: string;
}> = [
  { type: 'promo_banner', label: 'Announcement Banner', description: 'Optional top announcement bar with link.' },
  { type: 'hero', label: 'Hero Section', description: 'Primary headline, CTAs, 3D glass devices, and animations.' },
  { type: 'about', label: 'About Preview', description: 'Concise agency introduction, mission note, and image.' },
  { type: 'services', label: 'Services Preview', description: 'Featured published services from the Services collection.' },
  { type: 'portfolio', label: 'Portfolio Preview', description: 'Featured active portfolio showcases.' },
  { type: 'why_choose_us', label: 'Why Choose Us', description: 'Editable value cards with optional images.' },
  { type: 'process', label: 'Our Process', description: 'Ordered workflow steps from brief to handover.' },
  { type: 'statistics', label: 'Verified Statistics', description: 'Admin-verified figures only. Hidden if empty.' },
  { type: 'testimonials', label: 'Client Testimonials', description: 'Permission-verified quotes only. Hidden if empty.' },
  { type: 'blog', label: 'Blog Preview', description: 'Featured published blog articles.' },
  { type: 'cta', label: 'Call to Action', description: 'Closing quote and optional WhatsApp action block.' },
];

const EDITOR_NAV: ReadonlyArray<{ id: EditorTab; label: string }> = [
  { id: 'sections', label: 'Section Order' },
  { id: 'hero', label: 'Hero & Motion' },
  { id: 'promo_banner', label: 'Banner' },
  { id: 'about', label: 'About' },
  { id: 'services', label: 'Services' },
  { id: 'portfolio', label: 'Portfolio' },
  { id: 'why_choose_us', label: 'Why Us' },
  { id: 'process', label: 'Process' },
  { id: 'statistics', label: 'Statistics' },
  { id: 'testimonials', label: 'Testimonials' },
  { id: 'blog', label: 'Blog' },
  { id: 'cta', label: 'CTA' },
  { id: 'seo', label: 'SEO & Social' },
];

interface PickerTarget {
  label: string;
  folder: string;
  onPick: (url: string) => void;
}

function moveItem<T>(list: T[], fromIdx: number, toIdx: number): T[] {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) {
    return list;
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIdx, 1);
  copy.splice(toIdx, 0, moved);
  return copy;
}

function genItemId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' });
}

function StatusBadge({ status }: { status: HomepageSectionStatus | 'draft' | 'published' | 'restored' | 'unpublished' }) {
  const styles: Record<string, string> = {
    published: 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 text-[#008975] dark:text-[#00F6C5] border-[#008975]/35 dark:border-[#00F6C5]/35',
    draft: 'bg-amber-400/15 text-amber-800 dark:text-amber-200 border-amber-400/35',
    unpublished: 'bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] border-[#DCE5EE] dark:border-[#16404A]',
    archived: 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-400/30',
    restored: 'bg-sky-400/15 text-sky-800 dark:text-sky-200 border-sky-400/35',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded border capitalize ${styles[status] || styles.draft}`}>
      {status}
    </span>
  );
}

function ImageFieldControl({
  label,
  value,
  hint,
  onChange,
  onOpenPicker,
}: {
  label: string;
  value: string;
  hint?: string;
  onChange: (next: string) => void;
  onOpenPicker: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7]">{label}</label>
      <div className="flex items-start gap-2.5">
        <div className="w-16 h-12 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden shrink-0 flex items-center justify-center">
          {value ? (
            <CmsImage src={value} alt={label} className="w-full h-full object-cover" />
          ) : (
            <ImageIcon className="w-4 h-4 text-[#475569] dark:text-[#AABBC7]/50" />
          )}
        </div>
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenPicker}
              className="px-3 py-1.5 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 cursor-pointer"
            >
              {value ? 'Replace from Media Library' : 'Select / Upload Image'}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="https://... or /media/..."
            className="w-full gd-input px-2.5 py-1.5 text-xs"
          />
          {hint && <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]/80">{hint}</p>}
        </div>
      </div>
    </div>
  );
}

export function AdminHomepageCmsModule({
  settings,
  mediaAssets,
  services = [],
  portfolio = [],
  blogPosts = [],
  onReload,
  onAssetsChanged,
}: {
  settings: SiteSettings;
  mediaAssets: MediaAssetRecord[];
  services?: ServiceItem[];
  portfolio?: PortfolioItem[];
  blogPosts?: BlogPostRecord[];
  onReload: () => Promise<void>;
  onAssetsChanged: () => Promise<void>;
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [published, setPublished] = useState<HomepageConfigRecord | null>(null);
  const [draft, setDraft] = useState<HomepageConfigRecord>(() => ({
    ...buildHomepageConfigFromSettings(settings),
    status: 'draft',
  }));
  const [revisions, setRevisions] = useState<HomepageRevisionRecord[]>([]);
  const [hasDraftDoc, setHasDraftDoc] = useState(false);

  const [activeTab, setActiveTab] = useState<EditorTab>('sections');
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [revisionNote, setRevisionNote] = useState('');

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [compareOpen, setCompareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [restoreConfirm, setRestoreConfirm] = useState<HomepageRevisionRecord | null>(null);
  const [unpublishConfirmOpen, setUnpublishConfirmOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const publishedServices = useMemo(
    () => services.filter((s) => s.active && !s.archived),
    [services],
  );
  const publishedPortfolio = useMemo(
    () => portfolio.filter((p) => p.active),
    [portfolio],
  );
  const publishedBlogs = useMemo(
    () => blogPosts.filter((b) => b.published),
    [blogPosts],
  );

  const loadState = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const state = await fetchAdminHomepageState(settings);
      setPublished(state.published);
      setDraft(state.draft);
      setRevisions(state.revisions);
      setHasDraftDoc(state.hasDraftDoc);
    } catch (err) {
      setLoadError(formatFirestoreErrorMessage(err, 'Could not load Homepage CMS records.'));
    } finally {
      setLoading(false);
    }
  }, [settings]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const compareBaseline = useMemo(
    () => published || buildHomepageConfigFromSettings(settings),
    [published, settings],
  );

  const changedSections = useMemo(
    () => diffHomepageSections(compareBaseline, draft),
    [compareBaseline, draft],
  );

  const updateSections = (updater: (secs: HomepageSectionConfig[]) => HomepageSectionConfig[]) => {
    setDraft((prev) => ({
      ...prev,
      sections: updater([...prev.sections].sort((a, b) => a.order - b.order)).map((s, idx) => ({
        ...s,
        order: idx,
      })),
    }));
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await saveHomepageDraft(
        draft,
        changedSections.length > 0 ? changedSections : ['Homepage Draft'],
        revisionNote.trim() || 'Saved homepage draft',
      );
      setRevisionNote('');
      setNotice(`Draft v${res.versionNumber} saved privately. Live homepage was NOT changed.`);
      await loadState();
    } catch (err) {
      setError(formatFirestoreErrorMessage(err, 'Failed to save draft.'));
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    setError('');
    setNotice('');
    try {
      const res = await publishHomepageDraft(
        draft,
        settings,
        changedSections.length > 0 ? changedSections : ['Full Publish'],
        revisionNote.trim() || 'Published homepage live',
      );
      setRevisionNote('');
      if (res.settingsSynced) {
        setNotice(`Homepage v${res.versionNumber} published live and synced with Website Settings.`);
      } else {
        setNotice(`Homepage v${res.versionNumber} published live.`);
        setError(
          res.settingsSyncWarning ||
            'Live homepage was published, but Website Settings sync did not complete.',
        );
      }
      await Promise.all([loadState(), onReload()]);
    } catch (err) {
      setError(formatFirestoreErrorMessage(err, 'Failed to publish homepage.'));
    } finally {
      setPublishing(false);
    }
  };

  const handleConfirmUnpublish = async () => {
    if (!published) {
      setUnpublishConfirmOpen(false);
      return;
    }
    setUnpublishing(true);
    setError('');
    setNotice('');
    try {
      const res = await unpublishHomepage(
        published,
        settings,
        revisionNote.trim() || 'Unpublished live homepage',
      );
      setRevisionNote('');
      setUnpublishConfirmOpen(false);
      if (res.settingsSynced) {
        setNotice('Live homepage unpublished. Your draft and version history were preserved safely.');
      } else {
        setNotice('Live homepage unpublished. Your draft and version history were preserved safely.');
        setError(
          res.settingsSyncWarning ||
            'Live homepage was unpublished, but Website Settings section flags could not be updated.',
        );
      }
      await Promise.all([loadState(), onReload()]);
    } catch (err) {
      setError(formatFirestoreErrorMessage(err, 'Failed to unpublish live homepage.'));
    } finally {
      setUnpublishing(false);
    }
  };

  const handleUnpublishSection = async (sectionId: string) => {
    const nextSections = draft.sections.map((s) =>
      s.id === sectionId ? { ...s, enabled: false, status: 'unpublished' as const } : s,
    );
    const nextConfig: HomepageConfigRecord = { ...draft, sections: nextSections };
    setDraft(nextConfig);
    setNotice('Section marked unpublished in your draft. Click Publish Live to remove it from the public homepage.');
  };

  const handleArchiveSection = (sectionId: string) => {
    updateSections((secs) =>
      secs.map((s) =>
        s.id === sectionId ? { ...s, enabled: false, status: 'archived' as const } : s,
      ),
    );
    setNotice('Section archived in draft. Restore it anytime from Add Supported Section.');
  };

  const handleAddMissingSection = (type: HomepageSectionType) => {
    const existing = draft.sections.find((s) => s.type === type);
    const meta = SUPPORTED_SECTION_META.find((m) => m.type === type);
    if (existing) {
      updateSections((secs) =>
        secs.map((s) =>
          s.id === existing.id ? { ...s, enabled: true, status: 'draft' as const } : s,
        ),
      );
      setNotice(`Restored "${meta?.label || type}" as an enabled draft section.`);
      return;
    }
    updateSections((secs) => [
      ...secs,
      {
        id: type,
        type,
        label: meta?.label || type,
        enabled: true,
        status: 'draft',
        order: secs.length,
      },
    ]);
    setNotice(`Added "${meta?.label || type}" as an enabled draft section.`);
  };

  const handleConfirmRestore = async () => {
    if (!restoreConfirm) return;
    setRestoringId(restoreConfirm.id);
    setError('');
    setNotice('');
    try {
      const res = await restoreHomepageRevision(restoreConfirm);
      setDraft(res.restoredConfig);
      setRestoreConfirm(null);
      setHistoryOpen(false);
      setNotice(`Restored v${restoreConfirm.versionNumber} into draft (now v${res.versionNumber}). Review and click Publish Live when ready.`);
      await loadState();
    } catch (err) {
      setError(formatFirestoreErrorMessage(err, 'Failed to restore revision.'));
    } finally {
      setRestoringId(null);
    }
  };

  const toggleFeaturedId = (
    list: string[],
    id: string,
    max: number,
  ): string[] => {
    if (list.includes(id)) return list.filter((x) => x !== id);
    if (list.length >= max) return list;
    return [...list, id];
  };

  const openMediaPicker = (label: string, folder: string, onPick: (url: string) => void) => {
    setPickerTarget({ label, folder, onPick });
  };

  const sortedSections = [...draft.sections].sort((a, b) => a.order - b.order);
  const missingOrArchivedTypes = SUPPORTED_SECTION_META.filter((m) => {
    const found = draft.sections.find((s) => s.type === m.type);
    return !found || found.status === 'archived';
  });

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-10 flex items-center justify-center gap-3 text-sm text-[#475569] dark:text-[#AABBC7]">
        <Loader2 className="w-4 h-4 animate-spin text-[#008975] dark:text-[#00F6C5]" />
        Loading Homepage CMS draft, published state, and version history...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-[#091929] dark:text-[#F4F7FA]">Homepage CMS</h2>
              <StatusBadge status={published ? 'published' : 'draft'} />
              <span className="text-xs text-[#475569] dark:text-[#AABBC7] tabular-nums">
                Draft v{draft.versionNumber}
                {published ? ` · Live v${published.versionNumber}` : ' · Not yet published to homepageConfigs'}
              </span>
            </div>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              Drafts are stored privately in <code className="text-[#008975] dark:text-[#00F6C5]">homepageConfigs/draft</code> and never appear on the live site until you publish.
              {changedSections.length > 0 ? (
                <span className="text-amber-800 dark:text-amber-200 ml-1">
                  {changedSections.length} pending change{changedSections.length === 1 ? '' : 's'}.
                </span>
              ) : (
                hasDraftDoc && <span className="text-[#008975] dark:text-[#00F6C5] ml-1">Draft matches live homepage.</span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
              Preview Draft
            </button>
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
            >
              <GitCompare className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
              Compare ({changedSections.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
              History ({revisions.length})
            </button>
            <button
              type="button"
              disabled={saving || publishing || unpublishing}
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/20 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Draft
            </button>
            {published && (
              <button
                type="button"
                disabled={saving || publishing || unpublishing}
                onClick={() => setUnpublishConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                {unpublishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <EyeOff className="w-3.5 h-3.5" />}
                Unpublish Live
              </button>
            )}
            <button
              type="button"
              disabled={saving || publishing || unpublishing}
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs gd-btn-primary disabled:opacity-50 cursor-pointer"
            >
              {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Publish Live
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
          <input
            type="text"
            value={revisionNote}
            onChange={(e) => setRevisionNote(e.target.value)}
            maxLength={300}
            placeholder="Optional change note for version history (e.g. Updated hero headline and featured services)..."
            className="flex-1 gd-input px-3 py-1.5 text-xs"
          />
        </div>

        {loadError && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-400/35 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-400/35 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-lg bg-[#008975]/10 dark:bg-[#00F6C5]/10 border border-[#008975]/35 dark:border-[#00F6C5]/35 text-xs text-[#008975] dark:text-[#00F6C5] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
      </div>

      {/* Horizontal Section Navigation */}
      <div className="flex flex-wrap gap-1.5 bg-white/70 dark:bg-[#0F2532]/70 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-2">
        {EDITOR_NAV.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#00F6C5] text-[#091929] font-semibold'
                  : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] hover:bg-[#EEF3F7]/70 dark:hover:bg-[#091929]/70'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Active Panel */}
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 sm:p-6 space-y-6">
        {/* 1. SECTION ORDER & LIFECYCLE */}
        {activeTab === 'sections' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
                  Homepage Section Management
                </h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
                  Drag rows (or use arrows) to reorder. Only enabled sections with status <strong>published</strong> appear on the live homepage.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {sortedSections.map((sec, idx) => (
                <div
                  key={sec.id}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null && dragIndex !== idx) {
                      updateSections((secs) => moveItem(secs, dragIndex, idx));
                    }
                    setDragIndex(null);
                  }}
                  onDragEnd={() => setDragIndex(null)}
                  className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                    dragIndex === idx
                      ? 'border-[#008975] dark:border-[#00F6C5] bg-[#F4F7FA] dark:bg-[#091929]'
                      : 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/75 dark:bg-[#091929]/75 hover:border-[#008975]/35 dark:hover:border-[#00F6C5]/35'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <GripVertical className="w-4 h-4 text-[#475569] dark:text-[#AABBC7]/60 cursor-grab shrink-0" />
                    <span className="text-xs font-mono text-[#008975] dark:text-[#00BFA5] w-6 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{sec.label}</p>
                        <StatusBadge status={sec.status} />
                        {!sec.enabled && (
                          <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">(hidden)</span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                        Type: <code>{sec.type}</code>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => updateSections((secs) => moveItem(secs, idx, idx - 1))}
                      className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedSections.length - 1}
                      onClick={() => updateSections((secs) => moveItem(secs, idx, idx + 1))}
                      className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSections((secs) =>
                          secs.map((s) =>
                            s.id === sec.id
                              ? {
                                  ...s,
                                  enabled: !s.enabled,
                                  status: !s.enabled && s.status === 'archived' ? 'draft' : s.status,
                                }
                              : s,
                          ),
                        )
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer ${
                        sec.enabled
                          ? 'border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5]'
                          : 'border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]'
                      }`}
                    >
                      {sec.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {sec.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <select
                      value={sec.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value as HomepageSectionStatus;
                        updateSections((secs) =>
                          secs.map((s) =>
                            s.id === sec.id
                              ? { ...s, status: nextStatus, enabled: nextStatus === 'archived' ? false : s.enabled }
                              : s,
                          ),
                        );
                      }}
                      className="gd-input px-2 py-1.5 text-xs"
                    >
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="unpublished">Unpublished</option>
                      <option value="archived">Archived</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setActiveTab(sec.type as EditorTab)}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
                    >
                      Edit
                    </button>
                    {sec.status === 'published' && (
                      <button
                        type="button"
                        onClick={() => void handleUnpublishSection(sec.id)}
                        className="px-2 py-1.5 text-xs rounded-lg border border-amber-400/30 text-amber-800 dark:text-amber-200 hover:bg-amber-400/10 cursor-pointer"
                        title="Unpublish section"
                      >
                        Unpublish
                      </button>
                    )}
                    {sec.type !== 'hero' && sec.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => handleArchiveSection(sec.id)}
                        className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                        title="Archive section"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {missingOrArchivedTypes.length > 0 && (
              <div className="pt-4 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-2">
                <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Add / Restore Supported Section</p>
                <div className="flex flex-wrap gap-2">
                  {missingOrArchivedTypes.map((meta) => (
                    <button
                      key={meta.type}
                      type="button"
                      onClick={() => handleAddMissingSection(meta.type)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {meta.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. HERO & ANIMATIONS */}
        {activeTab === 'hero' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
                Hero Content, Visuals &amp; Animation Controls
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
                Displays the static photographic Genius Digital workspace hero alongside the subtle Midnight Ocean <code>NetworkBackground</code> pattern while letting you control copy and layout settings.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Eyebrow / Supporting Heading</label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.hero.eyebrow}
                  onChange={(e) => setDraft((p) => ({ ...p, hero: { ...p.hero, eyebrow: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Main Headline</label>
                <input
                  type="text"
                  maxLength={180}
                  value={draft.hero.headline}
                  onChange={(e) => setDraft((p) => ({ ...p, hero: { ...p.hero, headline: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]/80 mt-1">
                  Tip: Use 3 dot-separated phrases (e.g. “Digital Solutions. Creative Thinking. Business Growth.”) to apply the Electric Mint glow to the middle phrase.
                </p>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Hero Description</label>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={draft.hero.description}
                  onChange={(e) => setDraft((p) => ({ ...p, hero: { ...p.hero, description: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Primary CTA Text</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.hero.primaryCtaText}
                  onChange={(e) => setDraft((p) => ({ ...p, hero: { ...p.hero, primaryCtaText: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Primary CTA Destination</label>
                <select
                  value={draft.hero.primaryCtaRoute}
                  onChange={(e) => setDraft((p) => ({ ...p, hero: { ...p.hero, primaryCtaRoute: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                >
                  {ALLOWED_HOMEPAGE_ROUTES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label} (/{r.value})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Secondary CTA Text</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.hero.secondaryCtaText}
                  onChange={(e) => setDraft((p) => ({ ...p, hero: { ...p.hero, secondaryCtaText: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Secondary CTA Destination</label>
                <select
                  value={draft.hero.secondaryCtaRoute}
                  onChange={(e) => setDraft((p) => ({ ...p, hero: { ...p.hero, secondaryCtaRoute: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                >
                  {ALLOWED_HOMEPAGE_ROUTES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label} (/{r.value})</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Location / Audience Footnote</label>
                <input
                  type="text"
                  maxLength={200}
                  value={draft.hero.locationNote}
                  onChange={(e) => setDraft((p) => ({ ...p, hero: { ...p.hero, locationNote: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="pt-5 border-t border-[#DCE5EE] dark:border-[#16404A] grid grid-cols-1 md:grid-cols-2 gap-5">
              <ImageFieldControl
                label="Hero Background Image (Desktop)"
                value={draft.hero.bgImageUrl}
                hint="Optional subtle overlay image behind the network mesh."
                onChange={(v) => setDraft((p) => ({ ...p, hero: { ...p.hero, bgImageUrl: v } }))}
                onOpenPicker={() =>
                  openMediaPicker('Hero Desktop Background', 'Hero', (url) =>
                    setDraft((p) => ({ ...p, hero: { ...p.hero, bgImageUrl: url } })),
                  )
                }
              />
              <ImageFieldControl
                label="Hero Background Image (Mobile)"
                value={draft.hero.mobileBgImageUrl}
                hint="Optional alternate crop for small screens."
                onChange={(v) => setDraft((p) => ({ ...p, hero: { ...p.hero, mobileBgImageUrl: v } }))}
                onOpenPicker={() =>
                  openMediaPicker('Hero Mobile Background', 'Hero', (url) =>
                    setDraft((p) => ({ ...p, hero: { ...p.hero, mobileBgImageUrl: url } })),
                  )
                }
              />
              <ImageFieldControl
                label="3D Tablet / Laptop Screen Image"
                value={draft.hero.laptopImageUrl}
                hint="Leave empty to use the built-in interactive frosted glass UI preview."
                onChange={(v) => setDraft((p) => ({ ...p, hero: { ...p.hero, laptopImageUrl: v } }))}
                onOpenPicker={() =>
                  openMediaPicker('3D Laptop Screen Image', 'Hero', (url) =>
                    setDraft((p) => ({ ...p, hero: { ...p.hero, laptopImageUrl: url } })),
                  )
                }
              />
              <ImageFieldControl
                label="3D Smartphone Screen Image"
                value={draft.hero.phoneImageUrl}
                hint="Leave empty to use the built-in frosted glass mobile preview."
                onChange={(v) => setDraft((p) => ({ ...p, hero: { ...p.hero, phoneImageUrl: v } }))}
                onOpenPicker={() =>
                  openMediaPicker('3D Smartphone Screen Image', 'Hero', (url) =>
                    setDraft((p) => ({ ...p, hero: { ...p.hero, phoneImageUrl: url } })),
                  )
                }
              />
            </div>

            <div className="pt-5 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-4">
              <h4 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Hero Animation &amp; Visual Effect Settings</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.hero.animation.enableFloating}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        hero: { ...p.hero, animation: { ...p.hero.animation, enableFloating: e.target.checked } },
                      }))
                    }
                  />
                  Floating 3D Devices
                </label>
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.hero.animation.enableMovement}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        hero: { ...p.hero, animation: { ...p.hero.animation, enableMovement: e.target.checked } },
                      }))
                    }
                  />
                  Parallax &amp; Mesh Motion
                </label>
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.hero.animation.enableGlows}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        hero: { ...p.hero, animation: { ...p.hero.animation, enableGlows: e.target.checked } },
                      }))
                    }
                  />
                  Decorative Mint Glows
                </label>
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.hero.showHeroCards}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, hero: { ...p.hero, showHeroCards: e.target.checked } }))
                    }
                  />
                  4 Hero Division Cards
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Animation Speed</label>
                  <select
                    value={draft.hero.animation.speed}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        hero: {
                          ...p.hero,
                          animation: {
                            ...p.hero.animation,
                            speed: e.target.value as 'slow' | 'normal' | 'fast',
                          },
                        },
                      }))
                    }
                    className="w-full gd-input px-3 py-2 text-xs"
                  >
                    <option value="slow">Slow &amp; Calm</option>
                    <option value="normal">Normal (Default)</option>
                    <option value="fast">Energetic</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">
                    Network Mesh Opacity ({Math.round(draft.hero.animation.networkOpacity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.hero.animation.networkOpacity}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        hero: {
                          ...p.hero,
                          animation: { ...p.hero.animation, networkOpacity: Number(e.target.value) },
                        },
                      }))
                    }
                    className="w-full accent-[#00F6C5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">
                    BG Image Overlay Opacity ({Math.round(draft.hero.animation.bgOverlayOpacity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={0.8}
                    step={0.05}
                    value={draft.hero.animation.bgOverlayOpacity}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        hero: {
                          ...p.hero,
                          animation: { ...p.hero.animation, bgOverlayOpacity: Number(e.target.value) },
                        },
                      }))
                    }
                    className="w-full accent-[#00F6C5]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. PROMO BANNER */}
        {activeTab === 'promo_banner' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Announcement Banner</h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Enable or publish this bar in Section Order to show it at the top of the homepage.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Banner Message</label>
                <input
                  type="text"
                  maxLength={240}
                  value={draft.promoBanner.text}
                  onChange={(e) => setDraft((p) => ({ ...p, promoBanner: { ...p.promoBanner, text: e.target.value } }))}
                  placeholder="e.g. Booking new website and brand identity projects for this quarter."
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Link Text</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.promoBanner.ctaLabel}
                  onChange={(e) => setDraft((p) => ({ ...p, promoBanner: { ...p.promoBanner, ctaLabel: e.target.value } }))}
                  placeholder="e.g. Request a Quote"
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Destination Route</label>
                <select
                  value={draft.promoBanner.ctaRoute}
                  onChange={(e) => setDraft((p) => ({ ...p, promoBanner: { ...p.promoBanner, ctaRoute: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                >
                  {ALLOWED_HOMEPAGE_ROUTES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* 4. ABOUT PREVIEW */}
        {activeTab === 'about' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">About Preview Section</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Eyebrow</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.about.eyebrow}
                  onChange={(e) => setDraft((p) => ({ ...p, about: { ...p.about, eyebrow: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Heading</label>
                <input
                  type="text"
                  maxLength={180}
                  value={draft.about.heading}
                  onChange={(e) => setDraft((p) => ({ ...p, about: { ...p.about, heading: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Description</label>
                <textarea
                  rows={4}
                  maxLength={1600}
                  value={draft.about.description}
                  onChange={(e) => setDraft((p) => ({ ...p, about: { ...p.about, description: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Supporting Highlight / Mission Note</label>
                <textarea
                  rows={2}
                  maxLength={1200}
                  value={draft.about.supportingContent}
                  onChange={(e) => setDraft((p) => ({ ...p, about: { ...p.about, supportingContent: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">CTA Button Text</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.about.ctaText}
                  onChange={(e) => setDraft((p) => ({ ...p, about: { ...p.about, ctaText: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">CTA Destination</label>
                <select
                  value={draft.about.ctaRoute}
                  onChange={(e) => setDraft((p) => ({ ...p, about: { ...p.about, ctaRoute: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                >
                  {ALLOWED_HOMEPAGE_ROUTES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <ImageFieldControl
                  label="Optional About Image"
                  value={draft.about.imageUrl}
                  onChange={(v) => setDraft((p) => ({ ...p, about: { ...p.about, imageUrl: v } }))}
                  onOpenPicker={() =>
                    openMediaPicker('About Section Image', 'General', (url) =>
                      setDraft((p) => ({ ...p, about: { ...p.about, imageUrl: url } })),
                    )
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* 5. SERVICES PREVIEW */}
        {activeTab === 'services' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Services Preview (Existing Services Collection)</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Select and reorder published services only. Unpublished or archived services are automatically excluded.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Eyebrow</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.servicesPreview.eyebrow}
                  onChange={(e) => setDraft((p) => ({ ...p, servicesPreview: { ...p.servicesPreview, eyebrow: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Heading</label>
                <input
                  type="text"
                  maxLength={160}
                  value={draft.servicesPreview.heading}
                  onChange={(e) => setDraft((p) => ({ ...p, servicesPreview: { ...p.servicesPreview, heading: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Max Displayed</label>
                <input
                  type="number"
                  min={3}
                  max={12}
                  value={draft.servicesPreview.maxCount}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      servicesPreview: { ...p.servicesPreview, maxCount: Math.max(3, Math.min(12, Number(e.target.value) || 6)) },
                    }))
                  }
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Description</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={draft.servicesPreview.description}
                  onChange={(e) => setDraft((p) => ({ ...p, servicesPreview: { ...p.servicesPreview, description: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  Pinned Featured Order ({draft.servicesPreview.featuredServiceIds.length})
                </p>
                {draft.servicesPreview.featuredServiceIds.length === 0 ? (
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A]">
                    No manual pins set. Homepage automatically picks standout published services across all 4 divisions.
                  </p>
                ) : (
                  draft.servicesPreview.featuredServiceIds.map((id, idx) => {
                    const svc = publishedServices.find((s) => s.id === id);
                    return (
                      <div key={id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A]">
                        <span className="text-xs text-[#091929] dark:text-[#F4F7FA] truncate">
                          <span className="font-mono text-[#008975] dark:text-[#00BFA5] mr-2">{idx + 1}.</span>
                          {svc ? svc.title : `${id} (unpublished/missing)`}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                servicesPreview: {
                                  ...p.servicesPreview,
                                  featuredServiceIds: moveItem(p.servicesPreview.featuredServiceIds, idx, idx - 1),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.servicesPreview.featuredServiceIds.length - 1}
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                servicesPreview: {
                                  ...p.servicesPreview,
                                  featuredServiceIds: moveItem(p.servicesPreview.featuredServiceIds, idx, idx + 1),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                servicesPreview: {
                                  ...p.servicesPreview,
                                  featuredServiceIds: p.servicesPreview.featuredServiceIds.filter((x) => x !== id),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  Published Services ({publishedServices.length})
                </p>
                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                  {publishedServices.length === 0 ? (
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No published services found.</p>
                  ) : (
                    publishedServices.map((svc) => {
                      const picked = draft.servicesPreview.featuredServiceIds.includes(svc.id);
                      return (
                        <button
                          key={svc.id}
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              servicesPreview: {
                                ...p.servicesPreview,
                                featuredServiceIds: toggleFeaturedId(
                                  p.servicesPreview.featuredServiceIds,
                                  svc.id,
                                  12,
                                ),
                              },
                            }))
                          }
                          className={`w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                            picked
                              ? 'border-[#008975]/50 dark:border-[#00F6C5]/50 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5]'
                              : 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/30 dark:hover:border-[#00F6C5]/30'
                          }`}
                        >
                          <span className="truncate">{svc.title}</span>
                          <span className="shrink-0 text-[11px]">{picked ? 'Pinned' : '+ Pin'}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 6. PORTFOLIO PREVIEW */}
        {activeTab === 'portfolio' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Portfolio Preview (Existing Portfolio Collection)</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Select and reorder active portfolio records only. No fake projects are ever added automatically.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Eyebrow</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.portfolioPreview.eyebrow}
                  onChange={(e) => setDraft((p) => ({ ...p, portfolioPreview: { ...p.portfolioPreview, eyebrow: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Heading</label>
                <input
                  type="text"
                  maxLength={160}
                  value={draft.portfolioPreview.heading}
                  onChange={(e) => setDraft((p) => ({ ...p, portfolioPreview: { ...p.portfolioPreview, heading: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Max Displayed</label>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={draft.portfolioPreview.maxCount}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      portfolioPreview: { ...p.portfolioPreview, maxCount: Math.max(2, Math.min(8, Number(e.target.value) || 4)) },
                    }))
                  }
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Description</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={draft.portfolioPreview.description}
                  onChange={(e) => setDraft((p) => ({ ...p, portfolioPreview: { ...p.portfolioPreview, description: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  Pinned Portfolio Order ({draft.portfolioPreview.featuredPortfolioIds.length})
                </p>
                {draft.portfolioPreview.featuredPortfolioIds.length === 0 ? (
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A]">
                    No manual pins set. Homepage displays the first {draft.portfolioPreview.maxCount} active portfolio entries.
                  </p>
                ) : (
                  draft.portfolioPreview.featuredPortfolioIds.map((id, idx) => {
                    const item = publishedPortfolio.find((p) => p.id === id);
                    return (
                      <div key={id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A]">
                        <span className="text-xs text-[#091929] dark:text-[#F4F7FA] truncate">
                          <span className="font-mono text-[#008975] dark:text-[#00BFA5] mr-2">{idx + 1}.</span>
                          {item ? item.title : `${id} (inactive/missing)`}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                portfolioPreview: {
                                  ...p.portfolioPreview,
                                  featuredPortfolioIds: moveItem(p.portfolioPreview.featuredPortfolioIds, idx, idx - 1),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.portfolioPreview.featuredPortfolioIds.length - 1}
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                portfolioPreview: {
                                  ...p.portfolioPreview,
                                  featuredPortfolioIds: moveItem(p.portfolioPreview.featuredPortfolioIds, idx, idx + 1),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                portfolioPreview: {
                                  ...p.portfolioPreview,
                                  featuredPortfolioIds: p.portfolioPreview.featuredPortfolioIds.filter((x) => x !== id),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  Published Portfolio Items ({publishedPortfolio.length})
                </p>
                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                  {publishedPortfolio.length === 0 ? (
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No active portfolio projects available.</p>
                  ) : (
                    publishedPortfolio.map((item) => {
                      const picked = draft.portfolioPreview.featuredPortfolioIds.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              portfolioPreview: {
                                ...p.portfolioPreview,
                                featuredPortfolioIds: toggleFeaturedId(
                                  p.portfolioPreview.featuredPortfolioIds,
                                  item.id,
                                  8,
                                ),
                              },
                            }))
                          }
                          className={`w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                            picked
                              ? 'border-[#008975]/50 dark:border-[#00F6C5]/50 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5]'
                              : 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/30 dark:hover:border-[#00F6C5]/30'
                          }`}
                        >
                          <span className="truncate">{item.title}</span>
                          <span className="shrink-0 text-[11px]">{picked ? 'Pinned' : '+ Pin'}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 7. WHY CHOOSE US */}
        {activeTab === 'why_choose_us' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Why Choose Us</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Use truthful, verifiable service strengths only—avoid unsupported claims.</p>
              </div>
              <button
                type="button"
                disabled={draft.whyChooseUs.items.length >= 12}
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    whyChooseUs: {
                      ...p.whyChooseUs,
                      items: [
                        ...p.whyChooseUs.items,
                        { id: genItemId('why'), title: '', description: '', imageUrl: '', order: p.whyChooseUs.items.length },
                      ],
                    },
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Card
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Eyebrow</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.whyChooseUs.eyebrow}
                  onChange={(e) => setDraft((p) => ({ ...p, whyChooseUs: { ...p.whyChooseUs, eyebrow: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Heading</label>
                <input
                  type="text"
                  maxLength={160}
                  value={draft.whyChooseUs.heading}
                  onChange={(e) => setDraft((p) => ({ ...p, whyChooseUs: { ...p.whyChooseUs, heading: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Description</label>
                <input
                  type="text"
                  maxLength={400}
                  value={draft.whyChooseUs.description}
                  onChange={(e) => setDraft((p) => ({ ...p, whyChooseUs: { ...p.whyChooseUs, description: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="space-y-3">
              {draft.whyChooseUs.items.map((item, idx) => (
                <div key={item.id} className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">Card #{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            whyChooseUs: {
                              ...p.whyChooseUs,
                              items: moveItem(p.whyChooseUs.items, idx, idx - 1).map((x, i) => ({ ...x, order: i })),
                            },
                          }))
                        }
                        className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.whyChooseUs.items.length - 1}
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            whyChooseUs: {
                              ...p.whyChooseUs,
                              items: moveItem(p.whyChooseUs.items, idx, idx + 1).map((x, i) => ({ ...x, order: i })),
                            },
                          }))
                        }
                        className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            whyChooseUs: {
                              ...p.whyChooseUs,
                              items: p.whyChooseUs.items.filter((x) => x.id !== item.id).map((x, i) => ({ ...x, order: i })),
                            },
                          }))
                        }
                        className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="Card title"
                      value={item.title}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          whyChooseUs: {
                            ...p.whyChooseUs,
                            items: p.whyChooseUs.items.map((x) => (x.id === item.id ? { ...x, title: e.target.value } : x)),
                          },
                        }))
                      }
                      className="gd-input px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      maxLength={400}
                      placeholder="Card description"
                      value={item.description}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          whyChooseUs: {
                            ...p.whyChooseUs,
                            items: p.whyChooseUs.items.map((x) => (x.id === item.id ? { ...x, description: e.target.value } : x)),
                          },
                        }))
                      }
                      className="gd-input px-3 py-2 text-sm"
                    />
                  </div>
                  <ImageFieldControl
                    label="Optional Card Image"
                    value={item.imageUrl}
                    onChange={(v) =>
                      setDraft((p) => ({
                        ...p,
                        whyChooseUs: {
                          ...p.whyChooseUs,
                          items: p.whyChooseUs.items.map((x) => (x.id === item.id ? { ...x, imageUrl: v } : x)),
                        },
                      }))
                    }
                    onOpenPicker={() =>
                      openMediaPicker(`Why Choose Us #${idx + 1}`, 'General', (url) =>
                        setDraft((p) => ({
                          ...p,
                          whyChooseUs: {
                            ...p.whyChooseUs,
                            items: p.whyChooseUs.items.map((x) => (x.id === item.id ? { ...x, imageUrl: url } : x)),
                          },
                        })),
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 8. OUR PROCESS */}
        {activeTab === 'process' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Our Process Steps</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Create, edit, reorder, or remove workflow steps shown on the homepage.</p>
              </div>
              <button
                type="button"
                disabled={draft.process.steps.length >= 12}
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    process: {
                      ...p.process,
                      steps: [
                        ...p.process.steps,
                        {
                          id: genItemId('step'),
                          numberLabel: `${String(p.process.steps.length + 1).padStart(2, '0')}.`,
                          title: '',
                          description: '',
                          imageUrl: '',
                          order: p.process.steps.length,
                        },
                      ],
                    },
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Step
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Eyebrow</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.process.eyebrow}
                  onChange={(e) => setDraft((p) => ({ ...p, process: { ...p.process, eyebrow: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Heading</label>
                <input
                  type="text"
                  maxLength={160}
                  value={draft.process.heading}
                  onChange={(e) => setDraft((p) => ({ ...p, process: { ...p.process, heading: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="space-y-3">
              {draft.process.steps.map((step, idx) => (
                <div key={step.id} className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">Step #{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            process: {
                              ...p.process,
                              steps: moveItem(p.process.steps, idx, idx - 1).map((x, i) => ({ ...x, order: i })),
                            },
                          }))
                        }
                        className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.process.steps.length - 1}
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            process: {
                              ...p.process,
                              steps: moveItem(p.process.steps, idx, idx + 1).map((x, i) => ({ ...x, order: i })),
                            },
                          }))
                        }
                        className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            process: {
                              ...p.process,
                              steps: p.process.steps.filter((x) => x.id !== step.id).map((x, i) => ({ ...x, order: i })),
                            },
                          }))
                        }
                        className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <input
                      type="text"
                      maxLength={12}
                      placeholder="01."
                      value={step.numberLabel}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          process: {
                            ...p.process,
                            steps: p.process.steps.map((x) => (x.id === step.id ? { ...x, numberLabel: e.target.value } : x)),
                          },
                        }))
                      }
                      className="md:col-span-2 gd-input px-3 py-2 text-sm font-mono"
                    />
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="Step title"
                      value={step.title}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          process: {
                            ...p.process,
                            steps: p.process.steps.map((x) => (x.id === step.id ? { ...x, title: e.target.value } : x)),
                          },
                        }))
                      }
                      className="md:col-span-4 gd-input px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      maxLength={400}
                      placeholder="Step description"
                      value={step.description}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          process: {
                            ...p.process,
                            steps: p.process.steps.map((x) => (x.id === step.id ? { ...x, description: e.target.value } : x)),
                          },
                        }))
                      }
                      className="md:col-span-6 gd-input px-3 py-2 text-sm"
                    />
                  </div>
                  <ImageFieldControl
                    label="Optional Step Image"
                    value={step.imageUrl}
                    onChange={(v) =>
                      setDraft((p) => ({
                        ...p,
                        process: {
                          ...p.process,
                          steps: p.process.steps.map((x) => (x.id === step.id ? { ...x, imageUrl: v } : x)),
                        },
                      }))
                    }
                    onOpenPicker={() =>
                      openMediaPicker(`Process Step #${idx + 1}`, 'General', (url) =>
                        setDraft((p) => ({
                          ...p,
                          process: {
                            ...p.process,
                            steps: p.process.steps.map((x) => (x.id === step.id ? { ...x, imageUrl: url } : x)),
                          },
                        })),
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 9. VERIFIED STATISTICS */}
        {activeTab === 'statistics' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Verified Statistics</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Only administrator-verified metrics checked below are displayed publicly. When empty, this section stays hidden automatically.
                </p>
              </div>
              <button
                type="button"
                disabled={draft.statistics.items.length >= 12}
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    statistics: {
                      ...p.statistics,
                      items: [
                        ...p.statistics.items,
                        { id: genItemId('stat'), value: '', label: '', note: '', verifiedByAdmin: false, order: p.statistics.items.length },
                      ],
                    },
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Verified Metric
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input
                type="text"
                maxLength={80}
                placeholder="Eyebrow"
                value={draft.statistics.eyebrow}
                onChange={(e) => setDraft((p) => ({ ...p, statistics: { ...p.statistics, eyebrow: e.target.value } }))}
                className="gd-input px-3 py-2 text-sm"
              />
              <input
                type="text"
                maxLength={160}
                placeholder="Heading"
                value={draft.statistics.heading}
                onChange={(e) => setDraft((p) => ({ ...p, statistics: { ...p.statistics, heading: e.target.value } }))}
                className="gd-input px-3 py-2 text-sm"
              />
            </div>
            {draft.statistics.items.length === 0 ? (
              <div className="p-5 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-xs text-[#475569] dark:text-[#AABBC7]">
                No statistics configured. Section remains hidden on the live homepage until you add verified figures and tick <strong>Verified by administrator</strong>.
              </div>
            ) : (
              <div className="space-y-3">
                {draft.statistics.items.map((st, idx) => (
                  <div key={st.id} className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">Metric #{idx + 1}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              statistics: {
                                ...p.statistics,
                                items: moveItem(p.statistics.items, idx, idx - 1).map((x, i) => ({ ...x, order: i })),
                              },
                            }))
                          }
                          className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.statistics.items.length - 1}
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              statistics: {
                                ...p.statistics,
                                items: moveItem(p.statistics.items, idx, idx + 1).map((x, i) => ({ ...x, order: i })),
                              },
                            }))
                          }
                          className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              statistics: {
                                ...p.statistics,
                                items: p.statistics.items.filter((x) => x.id !== st.id).map((x, i) => ({ ...x, order: i })),
                              },
                            }))
                          }
                          className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <input
                        type="text"
                        maxLength={32}
                        placeholder="Verified value"
                        value={st.value}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            statistics: {
                              ...p.statistics,
                              items: p.statistics.items.map((x) => (x.id === st.id ? { ...x, value: e.target.value } : x)),
                            },
                          }))
                        }
                        className="gd-input px-3 py-2 text-sm tabular-nums"
                      />
                      <input
                        type="text"
                        maxLength={80}
                        placeholder="Label (e.g. Completed Projects)"
                        value={st.label}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            statistics: {
                              ...p.statistics,
                              items: p.statistics.items.map((x) => (x.id === st.id ? { ...x, label: e.target.value } : x)),
                            },
                          }))
                        }
                        className="gd-input px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        maxLength={160}
                        placeholder="Optional source note"
                        value={st.note}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            statistics: {
                              ...p.statistics,
                              items: p.statistics.items.map((x) => (x.id === st.id ? { ...x, note: e.target.value } : x)),
                            },
                          }))
                        }
                        className="gd-input px-3 py-2 text-sm"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={st.verifiedByAdmin}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            statistics: {
                              ...p.statistics,
                              items: p.statistics.items.map((x) =>
                                x.id === st.id ? { ...x, verifiedByAdmin: e.target.checked } : x,
                              ),
                            },
                          }))
                        }
                      />
                      Verified accurate by administrator (required to show publicly)
                    </label>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 10. TESTIMONIALS */}
        {activeTab === 'testimonials' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Genuine Client Testimonials</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  Publish real feedback ONLY with explicit customer permission. Zero sample testimonials exist, and this section stays hidden until approved quotes are published.
                </p>
              </div>
              <button
                type="button"
                disabled={draft.testimonials.items.length >= 20}
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    testimonials: {
                      ...p.testimonials,
                      items: [
                        ...p.testimonials.items,
                        {
                          id: genItemId('test'),
                          quote: '',
                          clientName: '',
                          clientRole: '',
                          company: '',
                          imageUrl: '',
                          permissionVerified: false,
                          published: false,
                          order: p.testimonials.items.length,
                        },
                      ],
                    },
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5] cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Testimonial
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input
                type="text"
                maxLength={80}
                placeholder="Eyebrow"
                value={draft.testimonials.eyebrow}
                onChange={(e) => setDraft((p) => ({ ...p, testimonials: { ...p.testimonials, eyebrow: e.target.value } }))}
                className="gd-input px-3 py-2 text-sm"
              />
              <input
                type="text"
                maxLength={160}
                placeholder="Heading"
                value={draft.testimonials.heading}
                onChange={(e) => setDraft((p) => ({ ...p, testimonials: { ...p.testimonials, heading: e.target.value } }))}
                className="gd-input px-3 py-2 text-sm"
              />
            </div>
            {draft.testimonials.items.length === 0 ? (
              <div className="p-5 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-xs text-[#475569] dark:text-[#AABBC7]">
                No testimonials added. Section remains automatically hidden on the public homepage.
              </div>
            ) : (
              <div className="space-y-3">
                {draft.testimonials.items.map((t, idx) => (
                  <div key={t.id} className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">Testimonial #{idx + 1}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              testimonials: {
                                ...p.testimonials,
                                items: moveItem(p.testimonials.items, idx, idx - 1).map((x, i) => ({ ...x, order: i })),
                              },
                            }))
                          }
                          className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.testimonials.items.length - 1}
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              testimonials: {
                                ...p.testimonials,
                                items: moveItem(p.testimonials.items, idx, idx + 1).map((x, i) => ({ ...x, order: i })),
                              },
                            }))
                          }
                          className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              testimonials: {
                                ...p.testimonials,
                                items: p.testimonials.items.filter((x) => x.id !== t.id).map((x, i) => ({ ...x, order: i })),
                              },
                            }))
                          }
                          className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={600}
                      placeholder="Verified client quote"
                      value={t.quote}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          testimonials: {
                            ...p.testimonials,
                            items: p.testimonials.items.map((x) => (x.id === t.id ? { ...x, quote: e.target.value } : x)),
                          },
                        }))
                      }
                      className="w-full gd-input px-3 py-2 text-sm"
                    />
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <input
                        type="text"
                        maxLength={100}
                        placeholder="Client name"
                        value={t.clientName}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            testimonials: {
                              ...p.testimonials,
                              items: p.testimonials.items.map((x) => (x.id === t.id ? { ...x, clientName: e.target.value } : x)),
                            },
                          }))
                        }
                        className="gd-input px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        maxLength={100}
                        placeholder="Role (optional)"
                        value={t.clientRole}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            testimonials: {
                              ...p.testimonials,
                              items: p.testimonials.items.map((x) => (x.id === t.id ? { ...x, clientRole: e.target.value } : x)),
                            },
                          }))
                        }
                        className="gd-input px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        maxLength={120}
                        placeholder="Company (optional)"
                        value={t.company}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            testimonials: {
                              ...p.testimonials,
                              items: p.testimonials.items.map((x) => (x.id === t.id ? { ...x, company: e.target.value } : x)),
                            },
                          }))
                        }
                        className="gd-input px-3 py-2 text-sm"
                      />
                    </div>
                    <ImageFieldControl
                      label="Optional Approved Photo"
                      value={t.imageUrl}
                      onChange={(v) =>
                        setDraft((p) => ({
                          ...p,
                          testimonials: {
                            ...p.testimonials,
                            items: p.testimonials.items.map((x) => (x.id === t.id ? { ...x, imageUrl: v } : x)),
                          },
                        }))
                      }
                      onOpenPicker={() =>
                        openMediaPicker(`Testimonial #${idx + 1}`, 'General', (url) =>
                          setDraft((p) => ({
                            ...p,
                            testimonials: {
                              ...p.testimonials,
                              items: p.testimonials.items.map((x) => (x.id === t.id ? { ...x, imageUrl: url } : x)),
                            },
                          })),
                        )
                      }
                    />
                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={t.permissionVerified}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              testimonials: {
                                ...p.testimonials,
                                items: p.testimonials.items.map((x) =>
                                  x.id === t.id
                                    ? {
                                        ...x,
                                        permissionVerified: e.target.checked,
                                        published: e.target.checked ? x.published : false,
                                      }
                                    : x,
                                ),
                              },
                            }))
                          }
                        />
                        Customer permission verified
                      </label>
                      <label className={`inline-flex items-center gap-2 text-xs ${t.permissionVerified ? 'text-[#008975] dark:text-[#00F6C5] cursor-pointer' : 'text-[#475569] dark:text-[#AABBC7]/50 cursor-not-allowed'}`}>
                        <input
                          type="checkbox"
                          disabled={!t.permissionVerified}
                          checked={t.published && t.permissionVerified}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              testimonials: {
                                ...p.testimonials,
                                items: p.testimonials.items.map((x) => (x.id === t.id ? { ...x, published: e.target.checked } : x)),
                              },
                            }))
                          }
                        />
                        Published on homepage
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 11. BLOG PREVIEW */}
        {activeTab === 'blog' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Blog Preview (Existing Blog Collection)</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Displays published blog articles only. Draft articles are never shown publicly.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Eyebrow</label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.blogPreview.eyebrow}
                  onChange={(e) => setDraft((p) => ({ ...p, blogPreview: { ...p.blogPreview, eyebrow: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Heading</label>
                <input
                  type="text"
                  maxLength={160}
                  value={draft.blogPreview.heading}
                  onChange={(e) => setDraft((p) => ({ ...p, blogPreview: { ...p.blogPreview, heading: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Max Displayed</label>
                <input
                  type="number"
                  min={2}
                  max={6}
                  value={draft.blogPreview.maxCount}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      blogPreview: { ...p.blogPreview, maxCount: Math.max(2, Math.min(6, Number(e.target.value) || 3)) },
                    }))
                  }
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Description</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={draft.blogPreview.description}
                  onChange={(e) => setDraft((p) => ({ ...p, blogPreview: { ...p.blogPreview, description: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  Pinned Articles ({draft.blogPreview.featuredBlogIds.length})
                </p>
                {draft.blogPreview.featuredBlogIds.length === 0 ? (
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A]">
                    Automatically shows the latest published blog articles (if any).
                  </p>
                ) : (
                  draft.blogPreview.featuredBlogIds.map((id, idx) => {
                    const post = publishedBlogs.find((b) => b.id === id);
                    return (
                      <div key={id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A]">
                        <span className="text-xs text-[#091929] dark:text-[#F4F7FA] truncate">
                          {idx + 1}. {post ? post.title : `${id} (draft/missing)`}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                blogPreview: {
                                  ...p.blogPreview,
                                  featuredBlogIds: moveItem(p.blogPreview.featuredBlogIds, idx, idx - 1),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.blogPreview.featuredBlogIds.length - 1}
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                blogPreview: {
                                  ...p.blogPreview,
                                  featuredBlogIds: moveItem(p.blogPreview.featuredBlogIds, idx, idx + 1),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                blogPreview: {
                                  ...p.blogPreview,
                                  featuredBlogIds: p.blogPreview.featuredBlogIds.filter((x) => x !== id),
                                },
                              }))
                            }
                            className="p-1 text-[#475569] dark:text-[#AABBC7] hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  Published Articles ({publishedBlogs.length})
                </p>
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {publishedBlogs.length === 0 ? (
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7] p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A]">
                      No published blog articles yet. Publish posts in the Blog module first.
                    </p>
                  ) : (
                    publishedBlogs.map((post) => {
                      const picked = draft.blogPreview.featuredBlogIds.includes(post.id);
                      return (
                        <button
                          key={post.id}
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              blogPreview: {
                                ...p.blogPreview,
                                featuredBlogIds: toggleFeaturedId(p.blogPreview.featuredBlogIds, post.id, 6),
                              },
                            }))
                          }
                          className={`w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                            picked
                              ? 'border-[#008975]/50 dark:border-[#00F6C5]/50 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#008975] dark:text-[#00F6C5]'
                              : 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 text-[#091929] dark:text-[#F4F7FA]'
                          }`}
                        >
                          <span className="truncate">{post.title}</span>
                          <span className="shrink-0 text-[11px]">{picked ? 'Pinned' : '+ Pin'}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 12. CALL TO ACTION */}
        {activeTab === 'cta' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Closing Call-to-Action Section</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Heading</label>
                <input
                  type="text"
                  maxLength={180}
                  value={draft.cta.heading}
                  onChange={(e) => setDraft((p) => ({ ...p, cta: { ...p.cta, heading: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Description</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={draft.cta.description}
                  onChange={(e) => setDraft((p) => ({ ...p, cta: { ...p.cta, description: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Primary Button Text</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.cta.primaryButtonText}
                  onChange={(e) => setDraft((p) => ({ ...p, cta: { ...p.cta, primaryButtonText: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Primary Button Destination</label>
                <select
                  value={draft.cta.primaryButtonRoute}
                  onChange={(e) => setDraft((p) => ({ ...p, cta: { ...p.cta, primaryButtonRoute: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                >
                  {ALLOWED_HOMEPAGE_ROUTES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.cta.showWhatsAppButton}
                    onChange={(e) => setDraft((p) => ({ ...p, cta: { ...p.cta, showWhatsAppButton: e.target.checked } }))}
                  />
                  Show WhatsApp Button
                </label>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">WhatsApp Button Label</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.cta.whatsAppLabel}
                  onChange={(e) => setDraft((p) => ({ ...p, cta: { ...p.cta, whatsAppLabel: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <ImageFieldControl
                  label="Optional CTA Background Image"
                  value={draft.cta.bgImageUrl}
                  onChange={(v) => setDraft((p) => ({ ...p, cta: { ...p.cta, bgImageUrl: v } }))}
                  onOpenPicker={() =>
                    openMediaPicker('CTA Background Image', 'Banners', (url) =>
                      setDraft((p) => ({ ...p, cta: { ...p.cta, bgImageUrl: url } })),
                    )
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* 13. SEO & SOCIAL SHARING */}
        {activeTab === 'seo' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
                Homepage SEO &amp; Social Sharing
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Updates existing HTML meta, canonical, Open Graph, and Twitter/X tags cleanly without duplicates. Social image URLs must use absolute <code>https://</code> links.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">SEO Title ({draft.seo.seoTitle.length}/120)</label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.seo.seoTitle}
                  onChange={(e) => setDraft((p) => ({ ...p, seo: { ...p.seo, seoTitle: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Canonical URL (HTTPS)</label>
                <input
                  type="url"
                  maxLength={300}
                  value={draft.seo.canonicalUrl}
                  onChange={(e) => setDraft((p) => ({ ...p, seo: { ...p.seo, canonicalUrl: e.target.value } }))}
                  placeholder="https://www.geniusdigital.co.ke/"
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">
                  Meta Description ({draft.seo.metaDescription.length}/300)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={draft.seo.metaDescription}
                  onChange={(e) => setDraft((p) => ({ ...p, seo: { ...p.seo, metaDescription: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Open Graph Title</label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.seo.ogTitle}
                  onChange={(e) => setDraft((p) => ({ ...p, seo: { ...p.seo, ogTitle: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Open Graph Image URL (HTTPS)</label>
                <input
                  type="url"
                  maxLength={1000}
                  value={draft.seo.ogImageUrl}
                  onChange={(e) => setDraft((p) => ({ ...p, seo: { ...p.seo, ogImageUrl: e.target.value } }))}
                  placeholder="https://www.geniusdigital.co.ke/og-image.png"
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Open Graph Description</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={draft.seo.ogDescription}
                  onChange={(e) => setDraft((p) => ({ ...p, seo: { ...p.seo, ogDescription: e.target.value } }))}
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] dark:text-[#AABBC7] mb-1">Twitter / X Image URL (HTTPS)</label>
                <input
                  type="url"
                  maxLength={1000}
                  value={draft.seo.twitterImageUrl}
                  onChange={(e) => setDraft((p) => ({ ...p, seo: { ...p.seo, twitterImageUrl: e.target.value } }))}
                  placeholder="https://www.geniusdigital.co.ke/og-image.png"
                  className="w-full gd-input px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] space-y-1.5">
              <p className="text-[11px] uppercase tracking-wider text-[#008975] dark:text-[#00BFA5] font-semibold">Search Snippet Preview</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] truncate">{draft.seo.canonicalUrl || 'https://www.geniusdigital.co.ke/'}</p>
              <p className="text-base font-semibold text-[#008975] dark:text-[#00F6C5]">{draft.seo.seoTitle || settings.metaTitle}</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] line-clamp-2">{draft.seo.metaDescription || settings.metaDescription}</p>
            </div>
          </div>
        )}
      </div>

      {/* Live Draft Preview Modal (reuses the real public HomePage component) */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col">
          <div className="flex items-center justify-between gap-3 px-5 py-3 bg-white dark:bg-[#0F2532] border-b border-[#DCE5EE] dark:border-[#16404A]">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Draft Homepage Preview</span>
              <StatusBadge status="draft" />
              <span className="hidden sm:inline text-xs text-[#475569] dark:text-[#AABBC7]">Private preview — not visible to visitors until published.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`p-1.5 rounded-lg border cursor-pointer ${previewViewport === 'desktop' ? 'border-[#008975] dark:border-[#00F6C5] text-[#008975] dark:text-[#00F6C5]' : 'border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]'}`}
                title="Desktop preview"
              >
                <Monitor className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`p-1.5 rounded-lg border cursor-pointer ${previewViewport === 'mobile' ? 'border-[#008975] dark:border-[#00F6C5] text-[#008975] dark:text-[#00F6C5]' : 'border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]'}`}
                title="Mobile preview"
              >
                <Smartphone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto bg-[#F4F7FA] dark:bg-[#091929] flex justify-center">
            <div className={previewViewport === 'mobile' ? 'w-[390px] border-x border-[#DCE5EE] dark:border-[#16404A] min-h-full bg-[#F4F7FA] dark:bg-[#091929]' : 'w-full'}>
              <HomePage
                settings={settings}
                services={publishedServices}
                portfolio={publishedPortfolio}
                blogPosts={publishedBlogs}
                homepageConfig={draft}
                isDraftPreview
                onNavigate={() => {}}
                onStartQuoteWithService={() => {}}
                onOpenProject={() => {}}
                onOpenServicesCategory={() => {}}
              />
            </div>
          </div>
        </div>
      )}

      {/* Compare Draft vs Published Modal */}
      {compareOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE5EE] dark:border-[#16404A]">
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Compare Draft vs Published</h3>
              <button type="button" onClick={() => setCompareOpen(false)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {changedSections.length === 0 ? (
                <p className="text-sm text-[#008975] dark:text-[#00F6C5]">No differences detected between your draft and the currently live homepage.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {changedSections.map((name) => (
                      <span key={name} className="px-2.5 py-1 text-xs rounded-lg bg-amber-400/15 border border-amber-400/35 text-amber-800 dark:text-amber-200">
                        {name}
                      </span>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] space-y-2">
                      <p className="font-semibold text-[#008975] dark:text-[#00F6C5]">Currently Published (v{compareBaseline.versionNumber})</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>Headline:</strong> {compareBaseline.hero.headline}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>Visible Sections:</strong> {compareBaseline.sections.filter((s) => s.enabled && s.status === 'published').map((s) => s.label).join(', ') || 'None'}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>SEO Title:</strong> {compareBaseline.seo.seoTitle}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>Verified Stats:</strong> {compareBaseline.statistics.items.filter((x) => x.verifiedByAdmin).length}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>Approved Testimonials:</strong> {compareBaseline.testimonials.items.filter((x) => x.permissionVerified && x.published).length}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-amber-400/35 space-y-2">
                      <p className="font-semibold text-amber-800 dark:text-amber-200">Current Draft (v{draft.versionNumber})</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>Headline:</strong> {draft.hero.headline}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>Enabled Sections:</strong> {draft.sections.filter((s) => s.enabled && s.status !== 'archived').map((s) => s.label).join(', ') || 'None'}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>SEO Title:</strong> {draft.seo.seoTitle}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>Verified Stats:</strong> {draft.statistics.items.filter((x) => x.verifiedByAdmin).length}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]"><strong>Approved Testimonials:</strong> {draft.testimonials.items.filter((x) => x.permissionVerified && x.published).length}</p>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Version History Drawer */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
          <div className="bg-white dark:bg-[#0F2532] border-l border-[#DCE5EE] dark:border-[#16404A] w-full max-w-md h-full flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE5EE] dark:border-[#16404A]">
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Homepage Version History</h3>
              <button type="button" onClick={() => setHistoryOpen(false)} className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {revisions.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7] p-3">
                  No saved revisions yet. Save a draft or publish live to start recording version history.
                </p>
              ) : (
                revisions.map((rev) => (
                  <div key={rev.id} className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-[#091929] dark:text-[#F4F7FA]">v{rev.versionNumber}</span>
                        <StatusBadge status={rev.status} />
                      </div>
                      <span className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{formatDateTime(rev.createdAt)}</span>
                    </div>
                    <p className="text-xs text-[#091929] dark:text-[#F4F7FA]">{rev.note}</p>
                    <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">By {rev.actorEmail || rev.actorUid}</p>
                    {rev.changedSections.length > 0 && (
                      <p className="text-[11px] text-[#008975] dark:text-[#00BFA5]">{rev.changedSections.join(', ')}</p>
                    )}
                    <button
                      type="button"
                      disabled={restoringId === rev.id}
                      onClick={() => setRestoreConfirm(rev)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore to Draft
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Modal */}
      {restoreConfirm && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Restore Version v{restoreConfirm.versionNumber}?
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">
              This will load the snapshot from <strong>{formatDateTime(restoreConfirm.createdAt)}</strong> into your private draft without deleting existing version history. Your live homepage will remain unchanged until you click <strong>Publish Live</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreConfirm(null)}
                className="px-3.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(restoringId)}
                onClick={handleConfirmRestore}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs gd-btn-primary disabled:opacity-50 cursor-pointer"
              >
                {restoringId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Restore to Draft
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unpublish Confirmation Modal */}
      {unpublishConfirmOpen && published && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Unpublish Live Homepage (v{published.versionNumber})?
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">
              This removes the live published configuration from the public homepage immediately. A snapshot of v{published.versionNumber} is saved in Version History, and your private draft remains intact so you can keep editing or republish at any time.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={unpublishing}
                onClick={() => setUnpublishConfirmOpen(false)}
                className="px-3.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={unpublishing}
                onClick={handleConfirmUnpublish}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-amber-500/50 bg-amber-500 text-[#091929] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                {unpublishing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Unpublish Live
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reusable Media Library Picker Modal */}
      <MediaPickerModal
        open={Boolean(pickerTarget)}
        assets={mediaAssets}
        defaultFolder={pickerTarget?.folder || 'Hero'}
        onClose={() => setPickerTarget(null)}
        onSelect={(url) => {
          pickerTarget?.onPick(url);
          setPickerTarget(null);
        }}
        onAssetsChanged={onAssetsChanged}
      />
    </div>
  );
}
