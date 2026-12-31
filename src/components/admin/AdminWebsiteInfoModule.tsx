import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  WEBSITE_DOC_CATEGORIES,
  type AdminMemberRecord,
  type MediaAssetRecord,
  type OtherSocialLink,
  type SiteSettings,
  type TeamMemberRecord,
  type WebsiteDocCategory,
  type WebsiteInfoContentRecord,
  type WebsiteInfoDocumentItem,
  type WebsiteInfoPageSeo,
  type WebsiteInfoValueItem,
} from '../../types/models';
import {
  deleteTeamMember,
  fetchAllTeamMembersAdmin,
  fetchWebsiteInfoAdmin,
  publishWebsiteInfo,
  saveTeamMember,
  saveWebsiteInfoDraft,
  setTeamMemberVisibility,
  unpublishWebsiteInfo,
} from '../../lib/websiteInfoRepository';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import { saveSiteSettings } from '../../lib/repository';
import {
  computeWebsiteInfoMetrics,
  createEmptyWebsiteInfoDraft,
  isSafeCanonicalUrl,
  isSafeWebsiteUrl,
} from '../../lib/websiteInfoUtils';
import { formatDateTime, isValidSafeUrl } from '../../lib/format';
import { AboutPage } from '../../pages/AboutPage';
import { MediaPickerModal } from './AdminCmsPanels';
import { AdminWebsiteContentPanel } from './AdminBusinessPanels';

type SectionId =
  | 'dashboard'
  | 'company'
  | 'about'
  | 'contact'
  | 'social'
  | 'team'
  | 'documents'
  | 'seo'
  | 'hero';

const CTA_ROUTES = [
  { value: 'quote', label: 'Request a Quote' },
  { value: 'services', label: 'Services' },
  { value: 'cyber-services', label: 'Cyber Services' },
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'pricing', label: 'Pricing' },
  { value: 'contact', label: 'Contact' },
  { value: 'home', label: 'Home' },
];

export interface AdminWebsiteInfoModuleProps {
  settings: SiteSettings;
  mediaAssets: MediaAssetRecord[];
  admins?: AdminMemberRecord[];
  canEditGlobalSettings: boolean;
  onReloadAll: () => Promise<void>;
  onNotify: (msg: string) => void;
  onJumpServices: () => void;
  onJumpSettings?: () => void;
}

export function AdminWebsiteInfoModule({
  settings,
  mediaAssets,
  canEditGlobalSettings,
  onReloadAll,
  onNotify,
  onJumpServices,
  onJumpSettings,
}: AdminWebsiteInfoModuleProps) {
  const [section, setSection] = useState<SectionId>('dashboard');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [draft, setDraft] = useState<WebsiteInfoContentRecord>(() => createEmptyWebsiteInfoDraft('draft', settings));
  const [published, setPublished] = useState<WebsiteInfoContentRecord | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings>({ ...settings });
  const [dirtyContent, setDirtyContent] = useState(false);
  const [dirtySettings, setDirtySettings] = useState(false);
  const [dirtySettingsKeys, setDirtySettingsKeys] = useState<Set<keyof SiteSettings>>(() => new Set());

  // Team state
  const [team, setTeam] = useState<TeamMemberRecord[]>([]);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Partial<TeamMemberRecord> & { sortOrder: number; published: boolean; archived: boolean }>({
    name: '',
    jobTitle: '',
    bio: '',
    photoUrl: '',
    sortOrder: 0,
    published: false,
    archived: false,
  });
  const [savingMember, setSavingMember] = useState(false);
  const [deletingMember, setDeletingMember] = useState<TeamMemberRecord | null>(null);

  // Document creation inline state
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocCategory, setNewDocCategory] = useState<WebsiteDocCategory>('Company Profile PDF');
  const [newDocDescription, setNewDocDescription] = useState('');
  const [newDocUrl, setNewDocUrl] = useState('');
  const [newDocAssetId, setNewDocAssetId] = useState('');
  const [newDocPublished, setNewDocPublished] = useState(false);

  // Modals
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'publish' | 'unpublish' | null>(null);
  const [mediaTarget, setMediaTarget] = useState<
    | null
    | 'logo'
    | 'profileImage'
    | 'aboutHero'
    | 'aboutSecondary'
    | 'teamPhoto'
    | 'companyDoc'
    | 'seoAboutOg'
    | 'seoContactOg'
    | 'seoCompanyOg'
  >(null);

  // Custom social link draft
  const [newSocialLabel, setNewSocialLabel] = useState('');
  const [newSocialUrl, setNewSocialUrl] = useState('');

  useEffect(() => {
    setSettingsDraft({ ...settings });
    setDirtySettings(false);
    setDirtySettingsKeys(new Set());
  }, [settings]);

  const loadModule = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [infoRes, teamList] = await Promise.all([
        fetchWebsiteInfoAdmin(settings),
        fetchAllTeamMembersAdmin(),
      ]);
      setDraft(infoRes.draft);
      setPublished(infoRes.published);
      setTeam(teamList);
      setDirtyContent(false);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load Website Info records. Verify your websiteInfo permission.',
      );
    } finally {
      setLoading(false);
    }
  }, [settings]);

  useEffect(() => {
    void loadModule();
  }, [loadModule]);

  const metrics = useMemo(
    () => computeWebsiteInfoMetrics({ settings, draft, published }),
    [settings, draft, published],
  );

  const publicDocAssets = useMemo(
    () =>
      mediaAssets.filter(
        (a) => a.visibility !== 'private' && a.status !== 'archived' && a.mediaKind === 'document',
      ),
    [mediaAssets],
  );

  const updateCompanyProfile = <K extends keyof WebsiteInfoContentRecord['companyProfile']>(
    key: K,
    value: WebsiteInfoContentRecord['companyProfile'][K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      companyProfile: { ...prev.companyProfile, [key]: value },
    }));
    setDirtyContent(true);
  };

  const updateAbout = <K extends keyof WebsiteInfoContentRecord['aboutPage']>(
    key: K,
    value: WebsiteInfoContentRecord['aboutPage'][K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      aboutPage: { ...prev.aboutPage, [key]: value },
    }));
    setDirtyContent(true);
  };

  const updateSeo = (page: 'about' | 'contact' | 'companyProfile', patch: Partial<WebsiteInfoPageSeo>) => {
    setDraft((prev) => ({
      ...prev,
      seo: {
        ...prev.seo,
        [page]: { ...prev.seo[page], ...patch },
      },
    }));
    setDirtyContent(true);
  };

  const updateSettingsField = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => {
    setSettingsDraft((prev) => ({ ...prev, [key]: value }));
    setDirtySettings(true);
    setDirtySettingsKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  // ---- Save Draft / Publish / Unpublish ----

  const handleSaveDraft = async (summary?: string) => {
    setSaving(true);
    try {
      await saveWebsiteInfoDraft(draft, summary || 'Saved Website Info draft.');
      await loadModule();
      onNotify('Saved Website Info draft (not yet publicly visible).');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save draft.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setSaving(true);
    try {
      await publishWebsiteInfo(draft);
      setConfirmAction(null);
      await Promise.all([loadModule(), onReloadAll()]);
      onNotify('Published Website Info to the public website.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not publish Website Info.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnpublish = async () => {
    setSaving(true);
    try {
      await unpublishWebsiteInfo(draft);
      setConfirmAction(null);
      await Promise.all([loadModule(), onReloadAll()]);
      onNotify('Unpublished Website Info. Public pages now fall back to settings/site.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not unpublish Website Info.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGlobalSettings = async (label: string) => {
    if (!canEditGlobalSettings) return;
    if (dirtySettingsKeys.size === 0) {
      onNotify('No unsaved changes to save.');
      return;
    }
    setSaving(true);
    try {
      await saveSiteSettings(settingsDraft, label, {
        changedKeys: Array.from(dirtySettingsKeys),
      });
      setDirtySettings(false);
      setDirtySettingsKeys(new Set());
      await onReloadAll();
      onNotify(`Saved ${label} to settings/site.`);
    } catch (err) {
      onNotify(formatFirestoreErrorMessage(err, `Could not save ${label}.`));
    } finally {
      setSaving(false);
    }
  };

  // ---- Value List Editors ----

  const renderValueListEditor = (
    title: string,
    items: WebsiteInfoValueItem[],
    onChange: (next: WebsiteInfoValueItem[]) => void,
    addLabel: string,
  ) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">{title}</span>
        <button
          type="button"
          onClick={() => onChange([...items, { title: '', body: '' }])}
          className="inline-flex items-center gap-1 text-xs text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {addLabel}
        </button>
      </div>
      {items.length === 0 ? (
        <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg px-3 py-2.5">
          No entries configured yet. Click &ldquo;{addLabel}&rdquo; to add one.
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.map((row, idx) => (
            <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3">
              <input
                type="text"
                value={row.title}
                onChange={(e) =>
                  onChange(items.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it)))
                }
                placeholder="Title"
                className="md:col-span-4 px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
              <input
                type="text"
                value={row.body}
                onChange={(e) =>
                  onChange(items.map((it, i) => (i === idx ? { ...it, body: e.target.value } : it)))
                }
                placeholder="Description"
                className="md:col-span-7 px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
              <button
                type="button"
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
                className="md:col-span-1 flex items-center justify-center p-2 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                aria-label="Remove item"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // ---- Team Handlers ----

  const openAddMember = () => {
    setEditingMember({
      name: '',
      jobTitle: '',
      bio: '',
      photoUrl: '',
      sortOrder: team.length,
      published: false,
      archived: false,
    });
    setTeamModalOpen(true);
  };

  const openEditMember = (m: TeamMemberRecord) => {
    setEditingMember({ ...m });
    setTeamModalOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMember(true);
    try {
      await saveTeamMember({
        id: editingMember.id,
        name: editingMember.name || '',
        jobTitle: editingMember.jobTitle || '',
        bio: editingMember.bio || '',
        photoUrl: editingMember.photoUrl || undefined,
        sortOrder: editingMember.sortOrder,
        published: editingMember.published,
        archived: editingMember.archived,
      });
      setTeamModalOpen(false);
      await Promise.all([loadModule(), onReloadAll()]);
      onNotify(editingMember.id ? `Updated ${editingMember.name}.` : `Added ${editingMember.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save team member.');
    } finally {
      setSavingMember(false);
    }
  };

  const handleConfirmDeleteMember = async () => {
    if (!deletingMember) return;
    try {
      await deleteTeamMember(deletingMember.id, deletingMember.name);
      setDeletingMember(null);
      await Promise.all([loadModule(), onReloadAll()]);
      onNotify(`Deleted team profile "${deletingMember.name}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete team member.');
    }
  };

  // ---- Company Documents Handlers ----

  const handleAddCompanyDocument = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = newDocUrl.trim();
    if (!newDocTitle.trim() || !cleanUrl) {
      onNotify('Provide both a document title and a safe public URL.');
      return;
    }
    if (!isSafeWebsiteUrl(cleanUrl)) {
      onNotify('Document URL must start with https://, http://, or /.');
      return;
    }
    const nextDoc: WebsiteInfoDocumentItem = {
      id: `wdoc-${Date.now().toString(36)}`,
      title: newDocTitle.trim(),
      category: newDocCategory,
      description: newDocDescription.trim() || undefined,
      mediaAssetId: newDocAssetId || undefined,
      url: cleanUrl,
      visibility: 'public',
      published: newDocPublished,
    };
    setDraft((prev) => ({ ...prev, documents: [...prev.documents, nextDoc] }));
    setDirtyContent(true);
    setNewDocTitle('');
    setNewDocDescription('');
    setNewDocUrl('');
    setNewDocAssetId('');
    setNewDocPublished(false);
    onNotify('Added document to draft. Save Draft or Publish to persist.');
  };

  const handleAddSocialLink = () => {
    if (!canEditGlobalSettings) return;
    const label = newSocialLabel.trim();
    const url = newSocialUrl.trim();
    if (label.length < 2 || !/^https?:\/\//i.test(url) || !isValidSafeUrl(url)) {
      onNotify('Enter a label (min 2 chars) and a valid https:// social profile URL.');
      return;
    }
    const existing: OtherSocialLink[] = Array.isArray(settingsDraft.otherSocialLinks)
      ? settingsDraft.otherSocialLinks
      : [];
    updateSettingsField('otherSocialLinks', [...existing, { label, url }]);
    setNewSocialLabel('');
    setNewSocialUrl('');
  };

  const handleMediaSelect = (url: string, asset: MediaAssetRecord) => {
    if (asset.visibility === 'private' && mediaTarget === 'companyDoc') {
      onNotify('Private internal Media Library files cannot be published as public company documents.');
      return;
    }
    switch (mediaTarget) {
      case 'logo':
        if (canEditGlobalSettings) updateSettingsField('logoUrl', url);
        break;
      case 'profileImage':
        updateCompanyProfile('profileImageUrl', url);
        break;
      case 'aboutHero':
        updateAbout('heroImageUrl', url);
        break;
      case 'aboutSecondary':
        updateAbout('secondaryImageUrl', url);
        break;
      case 'teamPhoto':
        setEditingMember((prev) => ({ ...prev, photoUrl: url }));
        break;
      case 'companyDoc':
        setNewDocUrl(url);
        setNewDocAssetId(asset.id);
        if (!newDocTitle.trim()) setNewDocTitle(asset.title);
        break;
      case 'seoAboutOg':
        updateSeo('about', { ogImageUrl: url });
        break;
      case 'seoContactOg':
        updateSeo('contact', { ogImageUrl: url });
        break;
      case 'seoCompanyOg':
        updateSeo('companyProfile', { ogImageUrl: url });
        break;
    }
    setMediaTarget(null);
  };

  const navItems: Array<{ id: SectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'company', label: 'Company Profile', icon: Building2 },
    { id: 'about', label: 'About Us Page', icon: FileText },
    { id: 'contact', label: 'Contact Info', icon: Phone },
    { id: 'social', label: 'Social Media', icon: Share2 },
    { id: 'team', label: 'Team & Leadership', icon: Users },
    { id: 'documents', label: 'Company Documents', icon: FileText },
    { id: 'seo', label: 'SEO & Metadata', icon: Search },
    { id: 'hero', label: 'Homepage Hero', icon: Globe },
  ];

  const readOnlyNotice = !canEditGlobalSettings && (
    <div className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/35 p-3.5 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2.5">
      <Lock className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
      <div className="space-y-0.5">
        <p className="font-semibold">Read-only view (Global Settings permission required)</p>
        <p className="text-amber-800 dark:text-amber-200/90">
          Contact details, social media profiles, and global defaults live in the authoritative <span className="font-mono">settings/site</span> document (Module 21). Request the <span className="font-mono">settings</span> permission from a Super Administrator to edit these fields.
        </p>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#008975]/10 dark:bg-[#00F6C5]/10 border border-[#008975]/35 dark:border-[#00F6C5]/35 flex items-center justify-center text-[#008975] dark:text-[#00F6C5]">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Website Info</h2>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              Company profile, About Us CMS (draft/preview/publish), team, public documents, and connected <span className="font-mono text-[#008975] dark:text-[#00F6C5]">settings/site</span> info.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadModule()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/50 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview About
          </button>
          <button
            type="button"
            onClick={() => void handleSaveDraft()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/15 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Save Draft
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction('publish')}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Publish
          </button>
          {published?.status === 'published' && (
            <button
              type="button"
              onClick={() => setConfirmAction('unpublish')}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-500/35 bg-white dark:bg-[#0F2532] text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer disabled:opacity-50"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Unpublish
            </button>
          )}
        </div>
      </div>

      {/* Dirty / Publication indicator */}
      {(dirtyContent || dirtySettings) && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-50 dark:bg-amber-950/30 px-4 py-2 text-xs text-amber-800 dark:text-amber-200">
          You have unsaved changes. Save Draft before previewing elsewhere, or Publish when ready to go live.
        </div>
      )}

      {loadError && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={() => void loadModule()} className="underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#DCE5EE] dark:border-[#16404A] pb-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#008975]/15 dark:bg-[#00F6C5]/15 border-[#008975]/50 dark:border-[#00F6C5]/50 text-[#008975] dark:text-[#00F6C5]'
                  : 'bg-white dark:bg-[#0F2532] border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* ==================== 1. DASHBOARD ==================== */}
      {section === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                label: 'Company Profile Completion',
                value: `${metrics.companyCompletionPct}%`,
                note: `${metrics.companyFilledCount} of ${metrics.companyTotalFields} core fields filled`,
                accent: 'text-[#008975] dark:text-[#00F6C5]',
              },
              {
                label: 'About Us Content Status',
                value: metrics.aboutStatus,
                note: published?.publishedAt ? `Published ${formatDateTime(published.publishedAt)}` : 'Not published via Website Info yet',
                accent: metrics.aboutStatus === 'Published' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300',
              },
              {
                label: 'Contact Information Status',
                value: metrics.contactStatus,
                note: `${metrics.contactCompletionPct}% complete in settings/site`,
                accent: metrics.contactCompletionPct === 100 ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300',
              },
              {
                label: 'Social Media Profiles',
                value: metrics.socialStatus,
                note: 'Stored in settings/site',
                accent: metrics.socialCount > 0 ? 'text-[#008975] dark:text-[#00F6C5]' : 'text-[#475569] dark:text-[#AABBC7]',
              },
              {
                label: 'Company Profile Publication',
                value: metrics.profilePublicationStatus,
                note: `${draft.documents.filter((d) => d.published).length} public doc(s) · ${team.filter((m) => m.published && !m.archived).length} published team member(s)`,
                accent: metrics.profilePublicationStatus === 'Published' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300',
              },
              {
                label: 'Last Updated',
                value: metrics.lastUpdatedAt ? formatDateTime(metrics.lastUpdatedAt) : 'Not recorded',
                note: metrics.lastUpdatedBy ? `By ${metrics.lastUpdatedBy}` : 'Authoritative record status',
                accent: 'text-[#091929] dark:text-[#F4F7FA]',
              },
            ].map((card) => (
              <div key={card.label} className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-1">
                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{card.label}</p>
                <p className={`text-xl font-semibold ${card.accent}`}>{loading ? '—' : card.value}</p>
                <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]/80">{card.note}</p>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Connection to Module 21 (Settings &amp; Roles)</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Global business identity, contact info, social links, branding, and global SEO defaults remain stored once in <span className="font-mono text-[#008975] dark:text-[#00F6C5]">settings/site</span>. No duplicate contact or social databases are created.
              </p>
            </div>
            {onJumpSettings && (
              <button
                type="button"
                onClick={onJumpSettings}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/15 cursor-pointer"
              >
                Open Settings &amp; Roles
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================== 2. COMPANY PROFILE ==================== */}
      {section === 'company' && (
        <div className="space-y-6">
          {readOnlyNotice}

          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Core Identity (settings/site)</h3>
              {canEditGlobalSettings && (
                <button
                  type="button"
                  disabled={saving || !dirtySettings}
                  onClick={() => void handleSaveGlobalSettings('company identity')}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-40 cursor-pointer"
                >
                  Save Core Identity
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Official Company Name</span>
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.businessName}
                  onChange={(e) => updateSettingsField('businessName', e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Trading Name</span>
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.tradingName || ''}
                  onChange={(e) => updateSettingsField('tradingName', e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Business Location</span>
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.location}
                  onChange={(e) => updateSettingsField('location', e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Country</span>
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.country || ''}
                  onChange={(e) => updateSettingsField('country', e.target.value)}
                  placeholder="e.g. Kenya"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Company Logo URL</span>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.logoUrl || ''}
                  onChange={(e) => updateSettingsField('logoUrl', e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
                {canEditGlobalSettings && (
                  <button
                    type="button"
                    onClick={() => setMediaTarget('logo')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Media Library
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Extended Company Profile (Draft / Publish)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Industry</span>
                <input
                  type="text"
                  value={draft.companyProfile.industry}
                  onChange={(e) => updateCompanyProfile('industry', e.target.value)}
                  placeholder="e.g. Digital Solutions & Creative Design"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Year Established (optional — leave blank if unspecified)</span>
                <input
                  type="text"
                  maxLength={4}
                  value={draft.companyProfile.yearEstablished || ''}
                  onChange={(e) => updateCompanyProfile('yearEstablished', e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="YYYY"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Short Company Introduction (used in Footer &amp; intro fallbacks)</span>
              <textarea
                rows={2}
                value={draft.companyProfile.shortIntro}
                onChange={(e) => updateCompanyProfile('shortIntro', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Full Company Overview</span>
              <textarea
                rows={4}
                value={draft.companyProfile.fullOverview}
                onChange={(e) => updateCompanyProfile('fullOverview', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Business Description</span>
              <textarea
                rows={3}
                value={draft.companyProfile.businessDescription}
                onChange={(e) => updateCompanyProfile('businessDescription', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Company Mission</span>
                <textarea
                  rows={3}
                  value={draft.companyProfile.mission}
                  onChange={(e) => updateCompanyProfile('mission', e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Company Vision</span>
                <textarea
                  rows={3}
                  value={draft.companyProfile.vision}
                  onChange={(e) => updateCompanyProfile('vision', e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
              </label>
            </div>
            {renderValueListEditor(
              'Core Values',
              draft.companyProfile.coreValues,
              (next) => updateCompanyProfile('coreValues', next),
              'Add Core Value',
            )}
            <div className="space-y-1.5">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Company Profile Image URL</span>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={draft.companyProfile.profileImageUrl || ''}
                  onChange={(e) => updateCompanyProfile('profileImageUrl', e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
                <button
                  type="button"
                  onClick={() => setMediaTarget('profileImage')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Media Library
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 3. ABOUT US PAGE ==================== */}
      {section === 'about' && (
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">About Us Page Content</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Draft changes stay strictly private until published. Use Preview About to see the live AboutPage layout.
              </p>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Page Heading (leave blank to use default styled headline)</span>
            <input
              type="text"
              value={draft.aboutPage.heading}
              onChange={(e) => updateAbout('heading', e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Hero Introduction</span>
            <textarea
              rows={3}
              value={draft.aboutPage.heroIntro}
              onChange={(e) => updateAbout('heroIntro', e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Company Story</span>
            <textarea
              rows={4}
              value={draft.aboutPage.companyStory}
              onChange={(e) => updateAbout('companyStory', e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Who We Are</span>
              <textarea
                rows={4}
                value={draft.aboutPage.whoWeAre}
                onChange={(e) => updateAbout('whoWeAre', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">What We Do</span>
              <textarea
                rows={4}
                value={draft.aboutPage.whatWeDo}
                onChange={(e) => updateAbout('whatWeDo', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Mission Statement</span>
              <textarea
                rows={3}
                value={draft.aboutPage.mission}
                onChange={(e) => updateAbout('mission', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Vision Statement</span>
              <textarea
                rows={3}
                value={draft.aboutPage.vision}
                onChange={(e) => updateAbout('vision', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
          </div>

          {renderValueListEditor(
            'About Page Core Values',
            draft.aboutPage.coreValues,
            (next) => updateAbout('coreValues', next),
            'Add Core Value',
          )}
          {renderValueListEditor(
            'Why Choose Us',
            draft.aboutPage.whyChooseUs,
            (next) => updateAbout('whyChooseUs', next),
            'Add Strength',
          )}

          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Closing Statement</span>
            <textarea
              rows={2}
              value={draft.aboutPage.closingStatement}
              onChange={(e) => updateAbout('closingStatement', e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Primary Call-to-Action Text</span>
              <input
                type="text"
                value={draft.aboutPage.ctaText}
                onChange={(e) => updateAbout('ctaText', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Primary CTA Destination</span>
              <select
                value={draft.aboutPage.ctaRoute}
                onChange={(e) => updateAbout('ctaRoute', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              >
                {CTA_ROUTES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Secondary CTA Text</span>
              <input
                type="text"
                value={draft.aboutPage.secondaryCtaText || ''}
                onChange={(e) => updateAbout('secondaryCtaText', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Secondary CTA Destination</span>
              <select
                value={draft.aboutPage.secondaryCtaRoute || 'services'}
                onChange={(e) => updateAbout('secondaryCtaRoute', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              >
                {CTA_ROUTES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Hero Image URL</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={draft.aboutPage.heroImageUrl || ''}
                  onChange={(e) => updateAbout('heroImageUrl', e.target.value)}
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
                <button
                  type="button"
                  onClick={() => setMediaTarget('aboutHero')}
                  className="px-3 py-2 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                >
                  Pick
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Secondary Story Image URL</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={draft.aboutPage.secondaryImageUrl || ''}
                  onChange={(e) => updateAbout('secondaryImageUrl', e.target.value)}
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
                <button
                  type="button"
                  onClick={() => setMediaTarget('aboutSecondary')}
                  className="px-3 py-2 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                >
                  Pick
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 4. CONTACT INFO (settings/site) ==================== */}
      {section === 'contact' && (
        <div className="space-y-4">
          {readOnlyNotice}
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Authoritative Contact Information (settings/site)</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Directly updates the single Contact &amp; Footer record used across the entire website.</p>
              </div>
              {canEditGlobalSettings && (
                <button
                  type="button"
                  disabled={saving || !dirtySettings}
                  onClick={() => void handleSaveGlobalSettings('contact information')}
                  className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-40 cursor-pointer"
                >
                  Save Contact Info
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Business Email</span>
                <input
                  type="email"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.email}
                  onChange={(e) => updateSettingsField('email', e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Main Phone Number</span>
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.phoneDisplay || ''}
                  onChange={(e) => updateSettingsField('phoneDisplay', e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">WhatsApp Display Number</span>
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.whatsappDisplay}
                  onChange={(e) => {
                    const display = e.target.value;
                    updateSettingsField('whatsappDisplay', display);
                    updateSettingsField('whatsappDigits', display.replace(/[^0-9]/g, ''));
                  }}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Business Address</span>
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.physicalAddress || ''}
                  onChange={(e) => updateSettingsField('physicalAddress', e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Working Hours</span>
                <input
                  type="text"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.workingHours || ''}
                  onChange={(e) => updateSettingsField('workingHours', e.target.value)}
                  placeholder="Mon–Sat, 8:00 AM – 6:00 PM EAT"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Google Maps URL</span>
                <input
                  type="url"
                  disabled={!canEditGlobalSettings}
                  value={settingsDraft.googleMapsUrl || ''}
                  onChange={(e) => updateSettingsField('googleMapsUrl', e.target.value)}
                  placeholder="https://maps.google.com/..."
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Contact Page Introduction</span>
              <textarea
                rows={3}
                disabled={!canEditGlobalSettings}
                value={settingsDraft.contactPageIntro || ''}
                onChange={(e) => updateSettingsField('contactPageIntro', e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
              />
            </label>
          </div>
        </div>
      )}

      {/* ==================== 5. SOCIAL MEDIA (settings/site) ==================== */}
      {section === 'social' && (
        <div className="space-y-4">
          {readOnlyNotice}
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Social Media Profiles (settings/site)</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Only configured safe https:// links appear publicly on the Footer and Contact page.</p>
              </div>
              {canEditGlobalSettings && (
                <button
                  type="button"
                  disabled={saving || !dirtySettings}
                  onClick={() => void handleSaveGlobalSettings('social media links')}
                  className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary disabled:opacity-40 cursor-pointer"
                >
                  Save Social Links
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(
                [
                  ['facebookUrl', 'Facebook'],
                  ['instagramUrl', 'Instagram'],
                  ['linkedinUrl', 'LinkedIn'],
                  ['tiktokUrl', 'TikTok'],
                  ['xUrl', 'X / Twitter'],
                  ['youtubeUrl', 'YouTube'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="block space-y-1">
                  <span className="text-xs text-[#475569] dark:text-[#AABBC7]">{label}</span>
                  <input
                    type="text"
                    disabled={!canEditGlobalSettings}
                    value={settingsDraft[field] || ''}
                    onChange={(e) => updateSettingsField(field, e.target.value)}
                    placeholder={`https://... or @handle`}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] disabled:opacity-60"
                  />
                </label>
              ))}
            </div>

            <div className="pt-4 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-3">
              <h4 className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Custom Social Links</h4>
              {(settingsDraft.otherSocialLinks || []).map((link, idx) => (
                <div key={idx} className="flex flex-wrap items-center justify-between gap-2 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg px-3 py-2 text-xs">
                  <span className="text-[#091929] dark:text-[#F4F7FA]">
                    <strong>{link.label}</strong> · <span className="text-[#475569] dark:text-[#AABBC7] break-all">{link.url}</span>
                  </span>
                  {canEditGlobalSettings && (
                    <button
                      type="button"
                      onClick={() =>
                        updateSettingsField(
                          'otherSocialLinks',
                          (settingsDraft.otherSocialLinks || []).filter((_, i) => i !== idx),
                        )
                      }
                      className="text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {canEditGlobalSettings && (
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newSocialLabel}
                    onChange={(e) => setNewSocialLabel(e.target.value)}
                    placeholder="Label (e.g. Behance)"
                    className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                  <input
                    type="url"
                    value={newSocialUrl}
                    onChange={(e) => setNewSocialUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                  <button
                    type="button"
                    onClick={handleAddSocialLink}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                  >
                    + Add Link
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 6. TEAM & LEADERSHIP ==================== */}
      {section === 'team' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Team &amp; Leadership (Optional)</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Only published, non-archived profiles appear on the About Us page. No fictional profiles are generated.</p>
            </div>
            <button
              type="button"
              onClick={openAddMember}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Team Member
            </button>
          </div>
          {team.length === 0 ? (
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-10 text-center space-y-2">
              <Users className="w-8 h-8 text-[#008975] dark:text-[#00F6C5]/60 mx-auto" />
              <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA]">No team profiles added yet</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Add approved leadership or team members whenever you want them shown publicly.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {team.map((m) => (
                <div key={m.id} className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {m.photoUrl ? (
                        <img src={m.photoUrl} alt={m.name} className="w-11 h-11 rounded-full object-cover border border-[#DCE5EE] dark:border-[#16404A] shrink-0" />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-center text-xs font-semibold text-[#008975] dark:text-[#00F6C5] shrink-0">
                          {m.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{m.name}</p>
                        <p className="text-xs text-[#008975] dark:text-[#00F6C5] truncate">{m.jobTitle}</p>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 text-[10px] rounded-full border ${m.archived ? 'border-rose-500/40 text-rose-700 dark:text-rose-300' : m.published ? 'border-[#008975]/40 dark:border-[#00F6C5]/40 text-[#008975] dark:text-[#00F6C5]' : 'border-amber-500/40 text-amber-700 dark:text-amber-300'}`}>
                      {m.archived ? 'Archived' : m.published ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  {m.bio && <p className="text-xs text-[#475569] dark:text-[#AABBC7] line-clamp-3">{m.bio}</p>}
                  <div className="mt-auto pt-3 border-t border-[#DCE5EE] dark:border-[#16404A] flex flex-wrap gap-1.5 text-[11px]">
                    <button type="button" onClick={() => openEditMember(m)} className="px-2.5 py-1 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] cursor-pointer">Edit</button>
                    {!m.archived && (
                      <button
                        type="button"
                        onClick={() => void setTeamMemberVisibility(m, { published: !m.published }).then(loadModule)}
                        className="px-2.5 py-1 rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                      >
                        {m.published ? 'Unpublish' : 'Publish'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void setTeamMemberVisibility(m, { archived: !m.archived, published: false }).then(loadModule)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
                    >
                      <Archive className="w-3 h-3" />
                      {m.archived ? 'Restore' : 'Archive'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingMember(m)}
                      className="ml-auto p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                      aria-label={`Delete ${m.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 7. COMPANY DOCUMENTS ==================== */}
      {section === 'documents' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Approved Public Company Documents</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                Only explicitly published <strong className="text-[#091929] dark:text-[#F4F7FA]">public</strong> documents appear on the website. Private internal files from Media Library are strictly blocked from selection.
              </p>
            </div>
            <form onSubmit={handleAddCompanyDocument} className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4">
              <input
                type="text"
                required
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                placeholder="Document title (e.g. Company Profile PDF)"
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
              <select
                value={newDocCategory}
                onChange={(e) => setNewDocCategory(e.target.value as WebsiteDocCategory)}
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              >
                {WEBSITE_DOC_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <input
                type="text"
                value={newDocDescription}
                onChange={(e) => setNewDocDescription(e.target.value)}
                placeholder="Short public description (optional)"
                className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newDocUrl}
                  onChange={(e) => setNewDocUrl(e.target.value)}
                  placeholder="https://... or select public PDF"
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
                <button
                  type="button"
                  onClick={() => setMediaTarget('companyDoc')}
                  className="px-3 py-2 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                >
                  Library
                </button>
              </div>
              <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newDocPublished}
                    onChange={(e) => setNewDocPublished(e.target.checked)}
                    className="accent-[#00F6C5]"
                  />
                  Mark approved for public display upon publishing Website Info
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer"
                >
                  Add Document
                </button>
              </div>
            </form>

            {draft.documents.length === 0 ? (
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] py-4 text-center">No public company documents added yet.</p>
            ) : (
              <div className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                {draft.documents.map((docItem) => (
                  <div key={docItem.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#091929] dark:text-[#F4F7FA] truncate">
                        {docItem.title}{' '}
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5]">
                          {docItem.category}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">{docItem.url}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            documents: prev.documents.map((d) =>
                              d.id === docItem.id ? { ...d, published: !d.published } : d,
                            ),
                          }));
                          setDirtyContent(true);
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${docItem.published ? 'border-[#008975]/40 dark:border-[#00F6C5]/40 text-[#008975] dark:text-[#00F6C5]' : 'border-amber-500/40 text-amber-700 dark:text-amber-300'}`}
                      >
                        {docItem.published ? 'Public (Approved)' : 'Draft / Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            documents: prev.documents.filter((d) => d.id !== docItem.id),
                          }));
                          setDirtyContent(true);
                        }}
                        className="p-1.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-300 cursor-pointer"
                        aria-label={`Remove ${docItem.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 8. SEO & METADATA ==================== */}
      {section === 'seo' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 text-xs text-[#475569] dark:text-[#AABBC7] space-y-1">
            <p className="font-semibold text-[#091929] dark:text-[#F4F7FA]">Module 21 Global SEO Defaults (Read-only summary)</p>
            <p>Global Title: <span className="text-[#091929] dark:text-[#F4F7FA]">{settings.metaTitle || 'Unset'}</span></p>
            <p>Global Robots: <span className="text-[#091929] dark:text-[#F4F7FA]">{settings.robotsIndexing || 'index, follow'}</span> · Site URL: <span className="text-[#091929] dark:text-[#F4F7FA]">{settings.siteUrl || 'Unset'}</span></p>
          </div>

          {(
            [
              { key: 'about', label: 'About Us Page SEO', ogTarget: 'seoAboutOg' as const },
              { key: 'contact', label: 'Contact Page SEO', ogTarget: 'seoContactOg' as const },
              { key: 'companyProfile', label: 'Company Profile Metadata', ogTarget: 'seoCompanyOg' as const },
            ] as const
          ).map((entry) => {
            const val = draft.seo[entry.key];
            const canonicalBad = Boolean(val.canonicalUrl && !isSafeCanonicalUrl(val.canonicalUrl));
            return (
              <div key={entry.key} className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">{entry.label}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1">
                    <span className="text-xs text-[#475569] dark:text-[#AABBC7]">SEO Title</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={val.seoTitle || ''}
                      onChange={(e) => updateSeo(entry.key, { seoTitle: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Indexing Preference</span>
                    <select
                      value={val.robotsIndexing || 'index, follow'}
                      onChange={(e) =>
                        updateSeo(entry.key, {
                          robotsIndexing: e.target.value as WebsiteInfoPageSeo['robotsIndexing'],
                        })
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                    >
                      <option value="index, follow">Index, Follow</option>
                      <option value="noindex, follow">No Index, Follow</option>
                      <option value="noindex, nofollow">No Index, No Follow</option>
                    </select>
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Meta Description</span>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={val.metaDescription || ''}
                    onChange={(e) => updateSeo(entry.key, { metaDescription: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                  />
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Open Graph Image URL</span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={val.ogImageUrl || ''}
                        onChange={(e) => updateSeo(entry.key, { ogImageUrl: e.target.value })}
                        className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                      />
                      <button
                        type="button"
                        onClick={() => setMediaTarget(entry.ogTarget)}
                        className="px-3 py-2 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                      >
                        Pick
                      </button>
                    </div>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Canonical URL (optional, https://)</span>
                    <input
                      type="url"
                      value={val.canonicalUrl || ''}
                      onChange={(e) => updateSeo(entry.key, { canonicalUrl: e.target.value })}
                      className={`w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border text-[#091929] dark:text-[#F4F7FA] ${canonicalBad ? 'border-rose-500' : 'border-[#DCE5EE] dark:border-[#16404A]'}`}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== 9. LEGACY HOMEPAGE HERO EDITOR ==================== */}
      {section === 'hero' && (
        <div className="space-y-3">
          {readOnlyNotice}
          {canEditGlobalSettings ? (
            <AdminWebsiteContentPanel
              settings={settings}
              onSaveSettings={async (next) => {
                await saveSiteSettings(next, 'homepage hero content');
                await onReloadAll();
                onNotify('Updated website hero content.');
              }}
              onJumpServices={onJumpServices}
            />
          ) : (
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 text-xs text-[#475569] dark:text-[#AABBC7]">
              Editing homepage hero fields stored on <span className="font-mono text-[#091929] dark:text-[#F4F7FA]">settings/site</span> requires the global <span className="font-mono text-[#091929] dark:text-[#F4F7FA]">settings</span> permission.
            </div>
          )}
        </div>
      )}

      {/* ==================== LIVE ABOUT PAGE PREVIEW MODAL ==================== */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 bg-[#F4F7FA]/90 dark:bg-[#091929]/90 backdrop-blur-sm flex flex-col p-4">
          <div className="flex items-center justify-between gap-3 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-t-2xl px-5 py-3">
            <p className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5]">
              Draft Preview — Actual Public About Us Layout (not visible to visitors until published)
            </p>
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#AABBC7] hover:text-white cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto bg-white rounded-b-2xl border-x border-b border-[#DCE5EE] dark:border-[#16404A]">
            <AboutPage
              settings={settingsDraft}
              websiteInfo={draft}
              teamMembers={team}
              isDraftPreview
              onNavigate={() => {}}
            />
          </div>
        </div>
      )}

      {/* ==================== PUBLISH / UNPUBLISH CONFIRM ==================== */}
      {confirmAction && (
        <div className="fixed inset-0 z-[60] bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
              {confirmAction === 'publish' ? 'Publish Website Info changes?' : 'Unpublish Website Info?'}
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              {confirmAction === 'publish'
                ? 'This makes your draft Company Profile, About Us page, approved public documents, and page SEO overrides live on the public website.'
                : 'Public pages will stop showing Website Info overrides and safely fall back to settings/site.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void (confirmAction === 'publish' ? handlePublish() : handleUnpublish())}
                className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 ${
                  confirmAction === 'publish'
                    ? 'gd-admin-btn-primary'
                    : 'bg-rose-600 text-white hover:bg-rose-500'
                }`}
              >
                {saving ? 'Working…' : confirmAction === 'publish' ? 'Confirm Publish' : 'Confirm Unpublish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TEAM MEMBER MODAL ==================== */}
      {teamModalOpen && (
        <div className="fixed inset-0 z-[60] bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveMember} className="w-full max-w-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
                {editingMember.id ? 'Edit Team Member' : 'Add Team Member'}
              </h3>
              <button type="button" onClick={() => setTeamModalOpen(false)} className="text-[#475569] dark:text-[#AABBC7] hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Full Name *</span>
              <input
                type="text"
                required
                value={editingMember.name || ''}
                onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Job Title *</span>
              <input
                type="text"
                required
                value={editingMember.jobTitle || ''}
                onChange={(e) => setEditingMember({ ...editingMember, jobTitle: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Professional Biography</span>
              <textarea
                rows={3}
                value={editingMember.bio || ''}
                onChange={(e) => setEditingMember({ ...editingMember, bio: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              />
            </label>
            <div className="space-y-1.5">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Profile Photo URL (optional)</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editingMember.photoUrl || ''}
                  onChange={(e) => setEditingMember({ ...editingMember, photoUrl: e.target.value })}
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
                />
                <button
                  type="button"
                  onClick={() => setMediaTarget('teamPhoto')}
                  className="px-3 py-2 text-xs rounded-lg border border-[#008975]/40 dark:border-[#00F6C5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                >
                  Pick
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[#091929] dark:text-[#F4F7FA]">
                <span>Display Order</span>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={editingMember.sortOrder}
                  onChange={(e) => setEditingMember({ ...editingMember, sortOrder: Number(e.target.value) || 0 })}
                  className="w-20 px-2.5 py-1.5 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] tabular-nums"
                />
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-[#008975] dark:text-[#00F6C5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingMember.published}
                  onChange={(e) => setEditingMember({ ...editingMember, published: e.target.checked })}
                  className="accent-[#00F6C5]"
                />
                Published publicly
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTeamModalOpen(false)} className="px-3.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={savingMember} className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#00F6C5] text-[#091929] cursor-pointer disabled:opacity-50">
                {savingMember ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deletingMember && (
        <div className="fixed inset-0 z-[70] bg-[#F4F7FA]/85 dark:bg-[#091929]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Delete team member?</h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Permanently delete <strong className="text-[#091929] dark:text-[#F4F7FA]">{deletingMember.name}</strong>?</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeletingMember(null)} className="px-3.5 py-2 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] cursor-pointer">Cancel</button>
              <button type="button" onClick={() => void handleConfirmDeleteMember()} className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white cursor-pointer">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MEDIA PICKER ==================== */}
      <MediaPickerModal
        open={Boolean(mediaTarget)}
        assets={mediaTarget === 'companyDoc' ? publicDocAssets : mediaAssets}
        defaultFolder={mediaTarget === 'companyDoc' ? 'Documents' : 'Brand Assets'}
        acceptKinds={mediaTarget === 'companyDoc' ? ['document'] : ['image']}
        title={mediaTarget === 'companyDoc' ? 'Choose Approved Public Document' : 'Choose Image from Media Library'}
        onClose={() => setMediaTarget(null)}
        onSelect={handleMediaSelect}
        onAssetsChanged={onReloadAll}
      />
    </div>
  );
}
