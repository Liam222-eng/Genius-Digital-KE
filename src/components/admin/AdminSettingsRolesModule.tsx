import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  Info,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  Palette,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Search,
  Share2,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ADMIN_DEFAULT_PERMISSIONS_BY_ROLE,
  ADMIN_PERMISSION_MODULES,
  ADMIN_ROLE_OPTIONS,
  PERMANENT_OWNER_ACCESS_LABEL,
  SUPER_ADMIN_ACCESS_LABEL,
  getEffectiveMemberPermissions,
  isSuperAdminRole,
  type AdminMemberRecord,
  type AuditLogRecord,
  type ChatHandoffRecord,
  type FaqItem,
  type MediaAssetRecord,
  type OtherSocialLink,
  type SiteSettings,
} from '../../types/models';
import { DEFAULT_SITE_SETTINGS } from '../../data/defaults';
import firebaseConfig from '../../../firebase-applet-config.json';
import { formatFirestoreErrorMessage, OWNER_EMAILS } from '../../lib/firebase';
import { saveSiteSettings } from '../../lib/repository';
import { buildMailtoUrl, buildTelUrl, buildWhatsAppUrl, formatDateTime, isValidSafeUrl } from '../../lib/format';
import { getSocialLinks } from '../SocialLinksBar';
import { OFFICIAL_LOGO_URL, OFFICIAL_LOGO_WHITE_URL } from '../BrandMark';
import { AuditAndAdminsPanel, ChatbotAdminPanel } from './AdminCatalogPanels';
import { AdminDocumentStudioPanel } from './AdminDocumentStudioPanel';
import { MediaPickerModal } from './AdminCmsPanels';

export type SettingsSectionId =
  | 'general'
  | 'company'
  | 'contact'
  | 'social'
  | 'appearance'
  | 'seo'
  | 'email'
  | 'admins'
  | 'roles'
  | 'audit'
  | 'security'
  | 'system'
  | 'documents'
  | 'faqs';

const SETTINGS_FORM_SECTIONS = new Set<SettingsSectionId>([
  'general',
  'company',
  'contact',
  'social',
  'appearance',
  'seo',
  'email',
]);

const OFFICIAL_BRAND_PALETTE = [
  { name: 'Pure White', hex: '#FFFFFF', usage: 'Light backgrounds & primary surfaces' },
  { name: 'Deep Navy', hex: '#091929', usage: 'Dark surfaces, footer & admin canvas' },
  { name: 'Ocean Slate', hex: '#0F2532', usage: 'Elevated cards & dark panels' },
  { name: 'Teal Border', hex: '#16404A', usage: 'Subtle borders & dividers' },
  { name: 'Electric Mint', hex: '#00F6C5', usage: 'Primary accents, active states & highlights' },
  { name: 'Accent Teal', hex: '#00BFA5', usage: 'Hover states & light-mode accents' },
  { name: 'Ice White', hex: '#F4F7FA', usage: 'Primary text on dark / soft light tint' },
  { name: 'Mist Grey', hex: '#AABBC7', usage: 'Secondary text & subtle metadata' },
];

const NAV_ITEMS: Array<{
  id: SettingsSectionId;
  label: string;
  group: 'Configuration' | 'Access & Security' | 'Utilities';
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'general', label: '1. General Settings', group: 'Configuration', icon: Globe },
  { id: 'company', label: '2. Company Information', group: 'Configuration', icon: Building2 },
  { id: 'contact', label: '3. Contact Information', group: 'Configuration', icon: Phone },
  { id: 'social', label: '4. Social Media', group: 'Configuration', icon: Share2 },
  { id: 'appearance', label: '5. Website Appearance', group: 'Configuration', icon: Palette },
  { id: 'seo', label: '6. SEO & Search', group: 'Configuration', icon: Search },
  { id: 'email', label: '7. Email & Comms', group: 'Configuration', icon: Mail },
  { id: 'admins', label: '8. Admin Accounts', group: 'Access & Security', icon: Users },
  { id: 'roles', label: '9. Roles & Permissions', group: 'Access & Security', icon: KeyRound },
  { id: 'audit', label: '10. Audit Log', group: 'Access & Security', icon: History },
  { id: 'security', label: '11. Security & Access', group: 'Access & Security', icon: ShieldCheck },
  { id: 'system', label: '12. System Information', group: 'Access & Security', icon: Info },
  { id: 'documents', label: 'Document Studio', group: 'Utilities', icon: FileText },
  { id: 'faqs', label: 'Chatbot & FAQs', group: 'Utilities', icon: MessageSquare },
];

const ROUTE_OPTIONS = [
  { value: 'quote', label: 'Request a Quote (/quote)' },
  { value: 'contact', label: 'Contact Page (/contact)' },
  { value: 'services', label: 'Services (/services)' },
  { value: 'portfolio', label: 'Portfolio (/portfolio)' },
  { value: 'pricing', label: 'Pricing & Packages (/pricing)' },
  { value: 'blog', label: 'Blog & Insights (/blog)' },
  { value: 'about', label: 'About (/about)' },
];

type MediaTargetField = 'logoUrl' | 'footerLogoUrl' | 'faviconUrl' | 'ogImageUrl';

const inputClass =
  'w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg placeholder:text-[#AABBC7]/45 focus:outline-none focus:border-[#00F6C5] transition-colors';

const labelTextClass = 'text-xs font-medium text-[#091929] dark:text-[#F4F7FA]';
const helpTextClass = 'text-[11px] text-[#475569] dark:text-[#AABBC7]/80 leading-relaxed';

function Field({
  label,
  help,
  children,
  className = '',
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block space-y-1.5 ${className}`}>
      <span className={labelTextClass}>{label}</span>
      {children}
      {help && <p className={helpTextClass}>{help}</p>}
    </label>
  );
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="border-b border-[#DCE5EE] dark:border-[#16404A] pb-3.5">
        <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">{title}</h3>
        {description && <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-1">{description}</p>}
      </div>
      {children}
    </div>
  );
}

interface AdminSettingsRolesModuleProps {
  settings: SiteSettings;
  mediaAssets: MediaAssetRecord[];
  admins: AdminMemberRecord[];
  auditLogs: AuditLogRecord[];
  faqs: FaqItem[];
  handoffs: ChatHandoffRecord[];
  isSuperAdmin: boolean;
  isPermanentOwner?: boolean;
  currentUserUid?: string;
  currentUserEmail?: string;
  currentUserVerified?: boolean;
  emailConfigured?: boolean;
  onReloadAll: () => Promise<void>;
  onReloadDashboard: () => Promise<void>;
  onReloadMedia: () => Promise<void>;
  onNotify: (msg: string) => void;
  initialSection?: SettingsSectionId;
}

export function AdminSettingsRolesModule({
  settings,
  mediaAssets,
  admins,
  auditLogs,
  faqs,
  handoffs,
  isSuperAdmin,
  isPermanentOwner = false,
  currentUserUid,
  currentUserEmail,
  currentUserVerified,
  emailConfigured = false,
  onReloadAll,
  onReloadDashboard,
  onReloadMedia,
  onNotify,
  initialSection = 'general',
}: AdminSettingsRolesModuleProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(initialSection);
  const [form, setForm] = useState<SiteSettings>(() => ({
    ...DEFAULT_SITE_SETTINGS,
    ...settings,
  }));
  const [dirty, setDirty] = useState(false);
  const [dirtyKeys, setDirtyKeys] = useState<Set<keyof SiteSettings>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<string>('');
  const [confirmMaintenanceOpen, setConfirmMaintenanceOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<MediaTargetField | null>(null);

  // Sync fresh Firestore settings only when there are no unsaved edits.
  useEffect(() => {
    if (!dirty) {
      setForm({
        ...DEFAULT_SITE_SETTINGS,
        ...settings,
      });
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
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const activeSocialLinks = useMemo(() => getSocialLinks(form), [form]);

  const safeAdmins = useMemo(() => (Array.isArray(admins) ? admins : []), [admins]);
  const safeAuditLogs = useMemo(() => (Array.isArray(auditLogs) ? auditLogs : []), [auditLogs]);

  const activeAdminCount = useMemo(
    () => safeAdmins.filter((m) => m?.active !== false).length,
    [safeAdmins],
  );
  const superAdminCount = useMemo(() => {
    const missingOwners = OWNER_EMAILS.filter(
      (oe) =>
        !safeAdmins.some(
          (m) =>
            (m?.email || '').trim().toLowerCase() === oe.toLowerCase() &&
            m?.active !== false &&
            isSuperAdminRole(m?.role),
        ),
    ).length;
    const listedSupers = safeAdmins.filter(
      (m) => m?.active !== false && isSuperAdminRole(m?.role),
    ).length;
    return listedSupers + missingOwners;
  }, [safeAdmins]);

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of safeAdmins) {
      if (m?.active === false) continue;
      const r = m?.role || 'staff';
      counts[r] = (counts[r] || 0) + 1;
    }
    return counts;
  }, [safeAdmins]);

  const otherSocialLinks: OtherSocialLink[] = useMemo(
    () => (Array.isArray(form.otherSocialLinks) ? form.otherSocialLinks : []),
    [form.otherSocialLinks],
  );

  const handleAddOtherSocial = () => {
    if (otherSocialLinks.length >= 6) return;
    updateField('otherSocialLinks', [...otherSocialLinks, { label: '', url: '' }]);
  };

  const handleUpdateOtherSocial = (idx: number, field: 'label' | 'url', value: string) => {
    const next = otherSocialLinks.map((item, i) => (i === idx ? { ...item, [field]: value } : item));
    updateField('otherSocialLinks', next);
  };

  const handleRemoveOtherSocial = (idx: number) => {
    updateField(
      'otherSocialLinks',
      otherSocialLinks.filter((_, i) => i !== idx),
    );
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaveError('');
    if (dirtyKeys.size === 0) {
      onNotify('No unsaved changes to save.');
      return;
    }
    setSaving(true);
    try {
      const sectionMeta = NAV_ITEMS.find((n) => n.id === activeSection);
      const contextLabel = sectionMeta
        ? sectionMeta.label.replace(/^\d+\.\s*/, '')
        : 'Site Settings';
      await saveSiteSettings(form, contextLabel, {
        changedKeys: Array.from(dirtyKeys),
      });
      setDirty(false);
      setDirtyKeys(new Set());
      setLastSavedAt(new Date().toISOString());
      await onReloadAll();
      onNotify(`${contextLabel} saved to settings/site.`);
    } catch (err) {
      setSaveError(
        formatFirestoreErrorMessage(
          err,
          'Could not save settings. Your unsaved edits are still preserved in the form below.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setForm({
      ...DEFAULT_SITE_SETTINGS,
      ...settings,
    });
    setDirty(false);
    setDirtyKeys(new Set());
    setSaveError('');
  };

  const handleMaintenanceToggle = (nextValue: boolean) => {
    if (nextValue && !form.maintenanceMode) {
      setConfirmMaintenanceOpen(true);
      return;
    }
    updateField('maintenanceMode', false);
    if (form.siteVisibility === 'maintenance') {
      updateField('siteVisibility', 'public');
    }
  };

  const confirmEnableMaintenance = () => {
    updateField('maintenanceMode', true);
    updateField('siteVisibility', 'maintenance');
    setConfirmMaintenanceOpen(false);
  };

  const isFormSection = SETTINGS_FORM_SECTIONS.has(activeSection);

  const groupedNav = useMemo(() => {
    const groups: Array<'Configuration' | 'Access & Security' | 'Utilities'> = [
      'Configuration',
      'Access & Security',
      'Utilities',
    ];
    return groups.map((group) => ({
      group,
      items: NAV_ITEMS.filter((item) => item.group === group),
    }));
  }, []);

  const mediaFieldTitles: Record<MediaTargetField, string> = {
    logoUrl: 'Select Primary Website Logo',
    footerLogoUrl: 'Select Footer Logo',
    faviconUrl: 'Select Website Favicon',
    ogImageUrl: 'Select Open Graph Social Share Image',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Settings &amp; Roles</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            Single source of truth for website configuration (<span className="font-mono text-[#008975] dark:text-[#00F6C5]">settings/site</span>), branding, SEO, administrator access, and audit logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <span className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-amber-500/50 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200">
              Unsaved changes
            </span>
          )}
          {lastSavedAt && !dirty && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-md border border-[#00BFA5]/40 bg-[#F4F7FA] dark:bg-[#091929] text-[#008975] dark:text-[#00F6C5]">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Saved {formatDateTime(lastSavedAt)}
            </span>
          )}
        </div>
      </div>

      {/* Responsive layout: Desktop sidebar + Mobile pill scroll */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
        <nav
          aria-label="Settings sections"
          className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-3 lg:sticky lg:top-20"
        >
          <div className="flex lg:flex-col gap-4 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
            {groupedNav.map(({ group, items }) => (
              <div key={group} className="shrink-0 lg:shrink space-y-1">
                <p className="hidden lg:block px-2.5 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#AABBC7]/65">
                  {group}
                </p>
                <div className="flex lg:flex-col gap-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveSection(item.id)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#00F6C5] text-[#091929] font-semibold'
                            : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] hover:bg-[#EEF3F7]/70 dark:hover:bg-[#091929]/70'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </nav>

        <div className="min-w-0 space-y-5">
          {saveError && isFormSection && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/50 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-xs text-red-900 dark:text-red-100 space-y-1"
            >
              <p className="font-semibold">Settings could not be saved</p>
              <p>{saveError}</p>
              <p className="text-red-800 dark:text-red-200/80">Your unsaved edits are still preserved in the form below.</p>
            </div>
          )}

          <form onSubmit={handleSave} className={isFormSection ? 'space-y-5' : 'hidden'}>
            {/* SECTION 1: General Settings */}
            {activeSection === 'general' && (
              <>
                <SectionCard
                  title="1. General Settings"
                  description="Core website identity, locale defaults, visibility status, and business quote defaults."
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Website Name *">
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={form.businessName}
                        onChange={(e) => updateField('businessName', e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Website URL" help="Canonical public origin (e.g., https://www.geniusdigital.co.ke).">
                      <input
                        type="url"
                        maxLength={300}
                        value={form.siteUrl || ''}
                        onChange={(e) => updateField('siteUrl', e.target.value)}
                        placeholder="https://www.geniusdigital.co.ke"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Website Tagline" className="sm:col-span-2">
                      <input
                        type="text"
                        maxLength={220}
                        value={form.tagline}
                        onChange={(e) => updateField('tagline', e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Website Description" className="sm:col-span-2">
                      <textarea
                        rows={3}
                        maxLength={2000}
                        value={form.aboutOverview}
                        onChange={(e) => updateField('aboutOverview', e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Default Language">
                      <select
                        value={form.defaultLanguage || 'en-KE'}
                        onChange={(e) => updateField('defaultLanguage', e.target.value)}
                        className={inputClass}
                      >
                        <option value="en-KE">English (Kenya) — en-KE</option>
                        <option value="en">English — en</option>
                        <option value="sw-KE">Kiswahili (Kenya) — sw-KE</option>
                      </select>
                    </Field>
                    <Field label="Default Timezone">
                      <select
                        value={form.defaultTimezone || 'Africa/Nairobi'}
                        onChange={(e) => updateField('defaultTimezone', e.target.value)}
                        className={inputClass}
                      >
                        <option value="Africa/Nairobi">Africa/Nairobi (EAT, UTC+3)</option>
                        <option value="UTC">UTC</option>
                      </select>
                    </Field>
                    <Field label="Website Visibility Status">
                      <select
                        value={form.siteVisibility || (form.maintenanceMode ? 'maintenance' : 'public')}
                        onChange={(e) => {
                          const next = e.target.value as 'public' | 'private' | 'maintenance';
                          if (next === 'maintenance' && !form.maintenanceMode) {
                            setConfirmMaintenanceOpen(true);
                            return;
                          }
                          updateField('siteVisibility', next);
                          updateField('maintenanceMode', next === 'maintenance');
                        }}
                        className={inputClass}
                      >
                        <option value="public">Public (Live &amp; Accessible)</option>
                        <option value="maintenance">Maintenance Mode (Notice Active)</option>
                        <option value="private">Private / Internal Review</option>
                      </select>
                    </Field>
                    <Field label="Data Retention Window (Days)">
                      <input
                        type="number"
                        min={7}
                        max={3650}
                        value={form.privacyRetentionDays}
                        onChange={(e) => updateField('privacyRetentionDays', Number(e.target.value))}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                </SectionCard>

                <SectionCard
                  title="Maintenance Mode"
                  description="Display a clear maintenance notice across the public website while keeping WhatsApp and email enquiries open."
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border border-[#DCE5EE] dark:border-[#16404A] p-4">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                        Maintenance Mode:{' '}
                        <span className={form.maintenanceMode ? 'text-amber-700 dark:text-amber-300' : 'text-[#008975] dark:text-[#00F6C5]'}>
                          {form.maintenanceMode ? 'Active' : 'Off (Site Live)'}
                        </span>
                      </p>
                      <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                        Enabling maintenance mode requires confirmation and displays the notice below on public pages once saved.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleMaintenanceToggle(!form.maintenanceMode)}
                      className={`px-4 py-2 text-xs font-semibold rounded-lg shrink-0 cursor-pointer transition-colors ${
                        form.maintenanceMode
                          ? 'gd-admin-btn-primary'
                          : 'bg-amber-600/90 text-white hover:bg-amber-500'
                      }`}
                    >
                      {form.maintenanceMode ? 'Turn Off Maintenance Mode' : 'Activate Maintenance Mode'}
                    </button>
                  </div>

                  <Field label="Maintenance Message" help="Shown to public visitors whenever maintenance mode is enabled.">
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={form.maintenanceMessage || ''}
                      onChange={(e) => updateField('maintenanceMessage', e.target.value)}
                      placeholder="Scheduled website maintenance is underway. Enquiries remain open via WhatsApp and email."
                      className={inputClass}
                    />
                  </Field>
                </SectionCard>

                <SectionCard
                  title="Quotation &amp; Document Defaults"
                  description="Default KES currency, tax estimate, quote validity window, and document numbering prefix."
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Field label="Tax Estimate (%)">
                      <input
                        type="number"
                        min={0}
                        max={35}
                        step="0.5"
                        value={form.taxRatePct}
                        onChange={(e) => updateField('taxRatePct', Number(e.target.value))}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Quote Validity (Days)">
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={form.quoteValidityDays}
                        onChange={(e) => updateField('quoteValidityDays', Number(e.target.value))}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Document Prefix" help="e.g., GD for quotations/invoices">
                      <input
                        type="text"
                        maxLength={16}
                        value={form.documentPrefix || ''}
                        onChange={(e) => updateField('documentPrefix', e.target.value.toUpperCase())}
                        placeholder="GD"
                        className={inputClass}
                      />
                    </Field>
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showPricingPublic !== false}
                      onChange={(e) => updateField('showPricingPublic', e.target.checked)}
                      className="accent-[#00F6C5]"
                    />
                    <span>Show starting KES prices publicly across services and packages</span>
                  </label>
                  <Field label="Default Quotation Terms">
                    <textarea
                      rows={5}
                      maxLength={2500}
                      value={form.quoteTerms}
                      onChange={(e) => updateField('quoteTerms', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                </SectionCard>
              </>
            )}

            {/* SECTION 2: Company Information */}
            {activeSection === 'company' && (
              <SectionCard
                title="2. Company Information"
                description="Official business details used across About, Footer, quotations, invoices, and official PDF documents."
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Official Business Name *">
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={form.businessName}
                      onChange={(e) => updateField('businessName', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Trading Name (Optional)">
                    <input
                      type="text"
                      maxLength={100}
                      value={form.tradingName || ''}
                      onChange={(e) => updateField('tradingName', e.target.value)}
                      placeholder="Genius Digital"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Primary Location / City *">
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={form.location}
                      onChange={(e) => updateField('location', e.target.value)}
                      placeholder="Nairobi, Kenya"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Country">
                    <input
                      type="text"
                      maxLength={80}
                      value={form.country || ''}
                      onChange={(e) => updateField('country', e.target.value)}
                      placeholder="Kenya"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Physical Address" className="sm:col-span-2">
                    <input
                      type="text"
                      maxLength={240}
                      value={form.physicalAddress || ''}
                      onChange={(e) => updateField('physicalAddress', e.target.value)}
                      placeholder="Leave blank if operating remotely / online-first"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Company Overview" className="sm:col-span-2">
                    <textarea
                      rows={4}
                      maxLength={2000}
                      value={form.aboutOverview}
                      onChange={(e) => updateField('aboutOverview', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Mission Statement" className="sm:col-span-2">
                    <textarea
                      rows={3}
                      maxLength={800}
                      value={form.missionStatement}
                      onChange={(e) => updateField('missionStatement', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Business Operating Info (Optional)" help="Service coverage, remote availability, or registration notes." className="sm:col-span-2">
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={form.operatingInfo || ''}
                      onChange={(e) => updateField('operatingInfo', e.target.value)}
                      placeholder="e.g., Serving clients remotely across Kenya and East Africa."
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Footer Brand Note" className="sm:col-span-2">
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={form.footerNote || ''}
                      onChange={(e) => updateField('footerNote', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Company Logo URL" help="Defaults to official Genius Digital logo when blank.">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={1000}
                        value={form.logoUrl || ''}
                        onChange={(e) => updateField('logoUrl', e.target.value)}
                        placeholder={OFFICIAL_LOGO_URL}
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => setMediaTarget('logoUrl')}
                        className="px-3 py-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-xs font-medium text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        Pick
                      </button>
                    </div>
                  </Field>
                  <Field label="Website Favicon URL" help="Square PNG icon (512×512 recommended).">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={1000}
                        value={form.faviconUrl || ''}
                        onChange={(e) => updateField('faviconUrl', e.target.value)}
                        placeholder="/favicon.png"
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => setMediaTarget('faviconUrl')}
                        className="px-3 py-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-xs font-medium text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        Pick
                      </button>
                    </div>
                  </Field>
                </div>
              </SectionCard>
            )}

            {/* SECTION 3: Contact Information */}
            {activeSection === 'contact' && (
              <>
                <SectionCard
                  title="3. Contact Information"
                  description="Authoritative single source of truth synced live to the Footer, Contact page, contact forms, PDFs, and WhatsApp links."
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Official Email Address *">
                      <input
                        type="email"
                        required
                        maxLength={160}
                        value={form.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Working Hours">
                      <input
                        type="text"
                        maxLength={200}
                        value={form.workingHours || ''}
                        onChange={(e) => updateField('workingHours', e.target.value)}
                        placeholder="Mon–Sat, 8:00 AM – 6:00 PM EAT"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="WhatsApp Display Number *">
                      <input
                        type="text"
                        required
                        maxLength={32}
                        value={form.whatsappDisplay}
                        onChange={(e) => updateField('whatsappDisplay', e.target.value)}
                        placeholder="+254 790 774 787"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="WhatsApp Digits Only *" help="Country code + number without + or spaces (used for wa.me links).">
                      <input
                        type="text"
                        required
                        maxLength={20}
                        value={form.whatsappDigits}
                        onChange={(e) => updateField('whatsappDigits', e.target.value.replace(/[^0-9]/g, ''))}
                        placeholder="254790774787"
                        className={`${inputClass} font-mono`}
                      />
                    </Field>
                    <Field label="Primary Phone Number (Optional)">
                      <input
                        type="text"
                        maxLength={32}
                        value={form.phoneDisplay || ''}
                        onChange={(e) => updateField('phoneDisplay', e.target.value)}
                        placeholder="+254790774787"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Alternative Phone Number (Optional)">
                      <input
                        type="text"
                        maxLength={32}
                        value={form.altPhoneDisplay || ''}
                        onChange={(e) => updateField('altPhoneDisplay', e.target.value)}
                        placeholder="Optional secondary line"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Location / City *">
                      <input
                        type="text"
                        required
                        maxLength={140}
                        value={form.location}
                        onChange={(e) => updateField('location', e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Physical Address (Optional)">
                      <input
                        type="text"
                        maxLength={240}
                        value={form.physicalAddress || ''}
                        onChange={(e) => updateField('physicalAddress', e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Google Maps Link (Optional)" help="Full https://maps.google.com/... or https://maps.app.goo.gl/... URL." className="sm:col-span-2">
                      <input
                        type="url"
                        maxLength={500}
                        value={form.googleMapsUrl || ''}
                        onChange={(e) => updateField('googleMapsUrl', e.target.value)}
                        placeholder="https://maps.google.com/..."
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Contact Page Intro Text (Optional)" className="sm:col-span-2">
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={form.contactPageIntro || ''}
                        onChange={(e) => updateField('contactPageIntro', e.target.value)}
                        placeholder="Reach out directly on WhatsApp or email, or send a general enquiry using the form below."
                        className={inputClass}
                      />
                    </Field>
                  </div>
                </SectionCard>

                <SectionCard title="Live Contact Link Preview" description="Quick verification of generated public links.">
                  <div className="flex flex-wrap gap-2.5 text-xs">
                    {form.email && (
                      <a
                        href={buildMailtoUrl(form.email, 'Test Enquiry', '')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] hover:text-[#007564] dark:hover:text-[#00F6C5]"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        {form.email}
                      </a>
                    )}
                    {form.whatsappDigits && (
                      <a
                        href={buildWhatsAppUrl(form.whatsappDigits, 'Hello Genius Digital')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        WhatsApp: {form.whatsappDisplay}
                      </a>
                    )}
                    {form.phoneDisplay && buildTelUrl(form.phoneDisplay) && (
                      <a
                        href={buildTelUrl(form.phoneDisplay)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5]"
                      >
                        <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                        {form.phoneDisplay}
                      </a>
                    )}
                    {form.googleMapsUrl && isValidSafeUrl(form.googleMapsUrl) && (
                      <a
                        href={form.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        Google Maps
                      </a>
                    )}
                  </div>
                </SectionCard>
              </>
            )}

            {/* SECTION 4: Social Media & Online Presence */}
            {activeSection === 'social' && (
              <SectionCard
                title="4. Social Media &amp; Online Presence"
                description={`Only configured links appear on the public website (${activeSocialLinks.length} active including WhatsApp). Blank fields remain hidden — no placeholder icons are shown publicly.`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Facebook Page URL" help="Full https://facebook.com/... URL or @handle.">
                    <input
                      type="text"
                      maxLength={500}
                      value={form.facebookUrl || ''}
                      onChange={(e) => updateField('facebookUrl', e.target.value)}
                      placeholder="https://www.facebook.com/..."
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Instagram URL or @handle">
                    <input
                      type="text"
                      maxLength={500}
                      value={form.instagramUrl || ''}
                      onChange={(e) => updateField('instagramUrl', e.target.value)}
                      placeholder="https://www.instagram.com/..."
                      className={inputClass}
                    />
                  </Field>
                  <Field label="LinkedIn Profile / Company URL">
                    <input
                      type="text"
                      maxLength={500}
                      value={form.linkedinUrl || ''}
                      onChange={(e) => updateField('linkedinUrl', e.target.value)}
                      placeholder="https://www.linkedin.com/company/..."
                      className={inputClass}
                    />
                  </Field>
                  <Field label="TikTok URL or @handle">
                    <input
                      type="text"
                      maxLength={500}
                      value={form.tiktokUrl || ''}
                      onChange={(e) => updateField('tiktokUrl', e.target.value)}
                      placeholder="https://www.tiktok.com/@..."
                      className={inputClass}
                    />
                  </Field>
                  <Field label="X / Twitter URL or @handle">
                    <input
                      type="text"
                      maxLength={500}
                      value={form.xUrl || ''}
                      onChange={(e) => updateField('xUrl', e.target.value)}
                      placeholder="https://x.com/..."
                      className={inputClass}
                    />
                  </Field>
                  <Field label="YouTube Channel URL">
                    <input
                      type="text"
                      maxLength={500}
                      value={form.youtubeUrl || ''}
                      onChange={(e) => updateField('youtubeUrl', e.target.value)}
                      placeholder="https://www.youtube.com/@..."
                      className={inputClass}
                    />
                  </Field>
                </div>

                <div className="pt-4 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Additional Social Links</p>
                      <p className={helpTextClass}>Optional extra platforms (e.g., Behance, Dribbble, GitHub, Threads). Max 6 links.</p>
                    </div>
                    <button
                      type="button"
                      disabled={otherSocialLinks.length >= 6}
                      onClick={handleAddOtherSocial}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#00BFA5]/50 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/10 cursor-pointer disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      Add Link
                    </button>
                  </div>
                  {otherSocialLinks.length === 0 ? (
                    <p className="text-xs text-[#475569] dark:text-[#AABBC7]/75 rounded-lg bg-[#F4F7FA]/60 dark:bg-[#091929]/60 border border-[#DCE5EE] dark:border-[#16404A] px-3.5 py-3">
                      No additional social links configured.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {otherSocialLinks.map((entry, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-[180px_1fr_auto] gap-2 items-center">
                          <input
                            type="text"
                            maxLength={40}
                            value={entry.label}
                            onChange={(e) => handleUpdateOtherSocial(idx, 'label', e.target.value)}
                            placeholder="Platform (e.g., GitHub)"
                            className={inputClass}
                          />
                          <input
                            type="url"
                            maxLength={500}
                            value={entry.url}
                            onChange={(e) => handleUpdateOtherSocial(idx, 'url', e.target.value)}
                            placeholder="https://..."
                            className={inputClass}
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveOtherSocial(idx)}
                            aria-label={`Remove ${entry.label || 'social link'}`}
                            className="p-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-red-300 hover:border-red-500/40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </SectionCard>
            )}

            {/* SECTION 5: Website Appearance */}
            {activeSection === 'appearance' && (
              <>
                <SectionCard
                  title="5. Website Appearance &amp; Branding"
                  description="Manage primary/footer logos, favicon, theme preference, and official Genius Digital brand palette."
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {(
                      [
                        {
                          key: 'logoUrl' as MediaTargetField,
                          label: 'Primary Logo (Header)',
                          fallback: OFFICIAL_LOGO_URL,
                          bg: 'bg-white',
                        },
                        {
                          key: 'footerLogoUrl' as MediaTargetField,
                          label: 'Footer Logo (Dark BG)',
                          fallback: OFFICIAL_LOGO_WHITE_URL,
                          bg: 'bg-[#F4F7FA] dark:bg-[#091929]',
                        },
                        {
                          key: 'faviconUrl' as MediaTargetField,
                          label: 'Website Favicon',
                          fallback: '/favicon.png',
                          bg: 'bg-[#F4F7FA] dark:bg-[#091929]',
                        },
                      ]
                    ).map((slot) => {
                      const previewSrc = form[slot.key]?.trim() || slot.fallback;
                      return (
                        <div key={slot.key} className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/70 dark:bg-[#091929]/70 p-4 space-y-3">
                          <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">{slot.label}</p>
                          <div className={`${slot.bg} h-20 rounded-lg border border-[#DCE5EE]/60 dark:border-[#16404A]/60 flex items-center justify-center p-3 overflow-hidden`}>
                            <img src={previewSrc} alt={slot.label} className="max-h-full max-w-full object-contain" />
                          </div>
                          <input
                            type="text"
                            maxLength={1000}
                            value={form[slot.key] || ''}
                            onChange={(e) => updateField(slot.key, e.target.value)}
                            placeholder={slot.fallback}
                            className="w-full px-2.5 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setMediaTarget(slot.key)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-[#00BFA5]/50 text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5]/10 cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" aria-hidden="true" />
                              Media Library
                            </button>
                            {form[slot.key] && (
                              <button
                                type="button"
                                onClick={() => updateField(slot.key, '')}
                                className="text-[11px] text-[#475569] dark:text-[#AABBC7] hover:text-amber-200 cursor-pointer"
                              >
                                Reset default
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
                    <Field label="Default Theme Preference" help="Stored for future theme-aware components; preserves light public layout and dark navy admin portal.">
                      <select
                        value={form.defaultTheme || 'light'}
                        onChange={(e) => updateField('defaultTheme', e.target.value as 'light' | 'dark')}
                        className={inputClass}
                      >
                        <option value="light">Light Public / Dark Navy Admin (Official Default)</option>
                        <option value="dark">Dark Surface Preference</option>
                      </select>
                    </Field>
                    <Field label="Primary Brand Accent Colour" help="Official Electric Mint is #00F6C5. Use valid 6-digit hex codes only.">
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="Pick brand accent colour"
                          value={/^#[0-9A-Fa-f]{6}$/.test(form.brandAccentColor || '') ? form.brandAccentColor : '#00F6C5'}
                          onChange={(e) => updateField('brandAccentColor', e.target.value.toUpperCase())}
                          className="h-9 w-12 rounded-md border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] cursor-pointer"
                        />
                        <input
                          type="text"
                          maxLength={7}
                          value={form.brandAccentColor || ''}
                          onChange={(e) => updateField('brandAccentColor', e.target.value)}
                          placeholder="#00F6C5"
                          className={`${inputClass} font-mono`}
                        />
                        {form.brandAccentColor && (
                          <button
                            type="button"
                            onClick={() => updateField('brandAccentColor', '')}
                            className="p-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                            title="Reset to official #00F6C5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </Field>
                  </div>

                  <div className="pt-3 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-2.5">
                    <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Official Genius Digital Palette Reference</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {OFFICIAL_BRAND_PALETTE.map((swatch) => (
                        <div key={swatch.hex} className="rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/70 dark:bg-[#091929]/70 p-2.5 flex items-center gap-2.5">
                          <span
                            className="w-7 h-7 rounded-md border border-white/15 shrink-0"
                            style={{ backgroundColor: swatch.hex }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{swatch.name}</p>
                            <p className="text-[10px] font-mono text-[#475569] dark:text-[#AABBC7]">{swatch.hex}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </SectionCard>

                <SectionCard
                  title="Public Announcement / Promo Banner"
                  description="Optional announcement bar shown across inner public pages (and synced with Homepage CMS)."
                >
                  <label className="flex items-center gap-2.5 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.promoBannerActive)}
                      onChange={(e) => updateField('promoBannerActive', e.target.checked)}
                      className="accent-[#00F6C5]"
                    />
                    <span>Show announcement banner publicly</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Banner Message" className="sm:col-span-2">
                      <input
                        type="text"
                        maxLength={240}
                        value={form.promoBannerText || ''}
                        onChange={(e) => updateField('promoBannerText', e.target.value)}
                        placeholder="e.g., Now booking Q1 web design & brand identity projects."
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Button / Link Label (Optional)">
                      <input
                        type="text"
                        maxLength={60}
                        value={form.promoBannerCtaLabel || ''}
                        onChange={(e) => updateField('promoBannerCtaLabel', e.target.value)}
                        placeholder="Request a Quote"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Destination Page">
                      <select
                        value={form.promoBannerCtaRoute || 'quote'}
                        onChange={(e) => updateField('promoBannerCtaRoute', e.target.value)}
                        className={inputClass}
                      >
                        {ROUTE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </SectionCard>
              </>
            )}

            {/* SECTION 6: SEO & Search Engine Settings */}
            {activeSection === 'seo' && (
              <SectionCard
                title="6. SEO &amp; Search Engine Settings"
                description="Control default search titles, descriptions, social share images, indexing directives, and real verification/analytics IDs. Never enter fabricated IDs."
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field
                    label={`Default SEO Title (${(form.metaTitle || '').length}/120)`}
                    help="Displayed in browser tabs and search engine result headings."
                    className="sm:col-span-2"
                  >
                    <input
                      type="text"
                      maxLength={120}
                      value={form.metaTitle || ''}
                      onChange={(e) => updateField('metaTitle', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field
                    label={`Default Meta Description (${(form.metaDescription || '').length}/300)`}
                    help="Recommended length: 120–160 characters for clear search snippets."
                    className="sm:col-span-2"
                  >
                    <textarea
                      rows={3}
                      maxLength={300}
                      value={form.metaDescription || ''}
                      onChange={(e) => updateField('metaDescription', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field
                    label="Meta Keywords (Optional)"
                    help="Comma-separated core topics (e.g., web design Nairobi, software development Kenya)."
                    className="sm:col-span-2"
                  >
                    <input
                      type="text"
                      maxLength={400}
                      value={form.metaKeywords || ''}
                      onChange={(e) => updateField('metaKeywords', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field
                    label="Default Open Graph / Social Share Image"
                    help="Recommended size: 1200×630 PNG or JPG. Used when sharing pages on WhatsApp, LinkedIn, X, and Facebook."
                  >
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={1000}
                        value={form.ogImageUrl || ''}
                        onChange={(e) => updateField('ogImageUrl', e.target.value)}
                        placeholder="https://www.geniusdigital.co.ke/og-image.png"
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => setMediaTarget('ogImageUrl')}
                        className="px-3 py-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-xs font-medium text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        Pick
                      </button>
                    </div>
                  </Field>
                  <Field label="Favicon Reference" help="Synced with Google Search and browser tabs via /favicon.png by default.">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={1000}
                        value={form.faviconUrl || ''}
                        onChange={(e) => updateField('faviconUrl', e.target.value)}
                        placeholder="/favicon.png"
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => setMediaTarget('faviconUrl')}
                        className="px-3 py-2 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-xs font-medium text-[#008975] dark:text-[#00F6C5] hover:border-[#008975] dark:hover:border-[#00F6C5] shrink-0 cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        Pick
                      </button>
                    </div>
                  </Field>
                  <Field
                    label="Google Search Console Verification Code"
                    help="Paste only the content value from Google's HTML meta tag verification. Leave blank if using DNS verification."
                  >
                    <input
                      type="text"
                      maxLength={120}
                      value={form.googleSiteVerification || ''}
                      onChange={(e) => updateField('googleSiteVerification', e.target.value)}
                      placeholder="Leave blank if not configured"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                  <Field
                    label="Google Analytics 4 Measurement ID"
                    help="Strict GA4 format (G-XXXXXXXXXX). Loaded only when a valid real Measurement ID is saved."
                  >
                    <input
                      type="text"
                      maxLength={32}
                      value={form.googleAnalyticsId || ''}
                      onChange={(e) => updateField('googleAnalyticsId', e.target.value.toUpperCase())}
                      placeholder="G-XXXXXXXXXX"
                      className={`${inputClass} font-mono`}
                    />
                  </Field>
                  <Field
                    label="Robots Indexing Preference"
                    help="Keep set to 'index, follow' for a live public website so search engines can index your pages."
                    className="sm:col-span-2"
                  >
                    <select
                      value={form.robotsIndexing || 'index, follow'}
                      onChange={(e) =>
                        updateField(
                          'robotsIndexing',
                          e.target.value as 'index, follow' | 'noindex, nofollow' | 'noindex, follow',
                        )
                      }
                      className={inputClass}
                    >
                      <option value="index, follow">index, follow — Allow indexing and link following (Recommended)</option>
                      <option value="noindex, follow">noindex, follow — Hide page from search results, follow links</option>
                      <option value="noindex, nofollow">noindex, nofollow — Block indexing and link following</option>
                    </select>
                  </Field>
                </div>
              </SectionCard>
            )}

            {/* SECTION 7: Email & Communication Settings */}
            {activeSection === 'email' && (
              <SectionCard
                title="7. Email &amp; Communication Settings"
                description="Manage public business contact email, enquiry routing preferences, and sender display name. No SMTP passwords or API keys are ever stored in the browser or Firestore."
              >
                {emailConfigured ? (
                  <div className="rounded-xl border border-[#008975]/35 dark:border-[#00F6C5]/35 bg-[#008975]/10 dark:bg-[#00F6C5]/10 px-4 py-3.5 text-xs text-[#091929] dark:text-[#F4F7FA] space-y-1">
                    <p className="font-semibold flex items-center gap-2 text-[#008975] dark:text-[#00F6C5]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Automated Outbound Email Delivery: Active (Resend)
                    </p>
                    <p className="text-[#334155] dark:text-[#AABBC7] leading-relaxed">
                      Server-side Resend credentials (<span className="font-mono">RESEND_API_KEY</span> and <span className="font-mono">OTP_FROM_EMAIL</span>) are configured. New visitor enquiries, quotation requests, and cyber service orders automatically trigger email alerts to the notification recipient below when enabled.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/35 px-4 py-3.5 text-xs text-amber-900 dark:text-amber-100 space-y-1">
                    <p className="font-semibold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden="true" />
                      Automated Outbound Email Delivery: Not Configured
                    </p>
                    <p className="text-amber-800 dark:text-amber-200/90 leading-relaxed">
                      Set <span className="font-mono">RESEND_API_KEY</span> and <span className="font-mono">OTP_FROM_EMAIL</span> in your server environment variables to activate automatic Resend alerts for new enquiries, quotation requests, and cyber service orders. In the meantime, all submissions are saved safely to Firestore inside the Admin Portal.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Public Business Email *" help="Displayed on Contact page, Footer, PDFs, and mailto: links.">
                    <input
                      type="email"
                      required
                      maxLength={160}
                      value={form.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Enquiry Notification Recipient" help="Inbox that receives automatic alerts for new enquiries, quotes, and cyber requests. Defaults to Public Business Email if blank.">
                    <input
                      type="email"
                      maxLength={160}
                      value={form.enquiryNotificationEmail || ''}
                      onChange={(e) => updateField('enquiryNotificationEmail', e.target.value)}
                      placeholder={form.email}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Sender Display Name" help="Display name shown on outgoing notification emails (e.g., Genius Digital Studio).">
                    <input
                      type="text"
                      maxLength={80}
                      value={form.emailSenderName || ''}
                      onChange={(e) => updateField('emailSenderName', e.target.value)}
                      placeholder={form.businessName}
                      className={inputClass}
                    />
                  </Field>
                  <div className="flex items-end pb-1">
                    <label className="flex items-center gap-2.5 text-xs text-[#091929] dark:text-[#F4F7FA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.enquiryNotificationsEnabled !== false}
                        onChange={(e) => updateField('enquiryNotificationsEnabled', e.target.checked)}
                        className="accent-[#00F6C5]"
                      />
                      <span>Send automatic email alerts for new enquiries, quotes, and cyber requests</span>
                    </label>
                  </div>
                </div>
              </SectionCard>
            )}

            {/* Shared Sticky Save Bar for Sections 1–7 */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl px-5 py-3.5">
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                {dirty
                  ? 'You have unsaved changes. Saving updates the single settings/site document.'
                  : 'All changes saved to settings/site.'}
              </p>
              <div className="flex items-center gap-2.5">
                {dirty && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDiscard}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer disabled:opacity-50"
                  >
                    Discard Changes
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg gd-admin-btn-primary cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </div>
          </form>

          {/* SECTION 8: Administrator Accounts */}
          {activeSection === 'admins' && (
            <AuditAndAdminsPanel
              viewMode="accounts"
              auditLogs={safeAuditLogs}
              admins={safeAdmins}
              isOwner={isPermanentOwner}
              currentUserUid={currentUserUid}
              onReload={onReloadDashboard}
              onNotify={onNotify}
            />
          )}

          {/* SECTION 9: Roles & Permissions Matrix */}
          {activeSection === 'roles' && (
            <div className="space-y-5">
              <SectionCard
                title="9. Roles &amp; Permissions Reference"
                description={`Canonical permission model shared across navigation, route guards, Edit Access modal, and Firestore Security Rules (${ADMIN_PERMISSION_MODULES.length} total modules).`}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {ADMIN_ROLE_OPTIONS.map((roleOpt) => {
                    const isSuper = isSuperAdminRole(roleOpt.value);
                    const defaultPerms = getEffectiveMemberPermissions({
                      role: roleOpt.value,
                      permissions: ADMIN_DEFAULT_PERMISSIONS_BY_ROLE[roleOpt.value],
                    });
                    const count =
                      roleOpt.value === 'super_admin'
                        ? superAdminCount
                        : roleCounts[roleOpt.value] || 0;
                    return (
                      <div
                        key={roleOpt.value}
                        className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/75 dark:bg-[#091929]/75 p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">{roleOpt.label}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                              {roleOpt.value}
                            </span>
                          </div>
                          <span className="text-[11px] font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">
                            {count} active
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] dark:text-[#AABBC7] leading-relaxed">{roleOpt.description}</p>
                        <div className="pt-1 flex items-center justify-between text-[11px]">
                          <span className="text-[#091929] dark:text-[#F4F7FA]/85">
                            {isSuper ? SUPER_ADMIN_ACCESS_LABEL : `${defaultPerms.length} default modules`}
                          </span>
                          {isSuper && (
                            <span className="text-[#008975] dark:text-[#00F6C5] font-medium">Read-only / Automatic</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </SectionCard>

              <SectionCard
                title="21-Module Permission Matrix (Default Role Templates)"
                description="Super Administrator and Owner roles automatically receive all 21 modules even if stored permissions arrays are empty or outdated. Ordinary roles are strictly limited to assigned modules."
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7]">
                        <th className="py-2.5 pr-4 font-semibold">Module</th>
                        {ADMIN_ROLE_OPTIONS.map((r) => (
                          <th key={r.value} className="py-2.5 px-2 text-center font-semibold whitespace-nowrap">
                            {r.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE5EE]/70 dark:divide-[#16404A]/70">
                      {ADMIN_PERMISSION_MODULES.map((mod, idx) => (
                        <tr key={mod.key} className="hover:bg-[#EEF3F7]/50 dark:hover:bg-[#091929]/50">
                          <td className="py-2 pr-4 text-[#091929] dark:text-[#F4F7FA] whitespace-nowrap">
                            <span className="text-[#475569] dark:text-[#AABBC7]/60 mr-2 tabular-nums">{idx + 1}.</span>
                            {mod.label}
                          </td>
                          {ADMIN_ROLE_OPTIONS.map((r) => {
                            const allowed = getEffectiveMemberPermissions({
                              role: r.value,
                              permissions: ADMIN_DEFAULT_PERMISSIONS_BY_ROLE[r.value],
                            }).includes(mod.key);
                            return (
                              <td key={r.value} className="py-2 px-2 text-center">
                                {allowed ? (
                                  <Check className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5] inline-block" aria-label="Allowed" />
                                ) : (
                                  <span className="text-[#475569] dark:text-[#AABBC7]/30" aria-label="Not assigned">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SectionCard>
            </div>
          )}

          {/* SECTION 10: Admins & Audit Log */}
          {activeSection === 'audit' && (
            <AuditAndAdminsPanel
              viewMode="audit"
              auditLogs={safeAuditLogs}
              admins={safeAdmins}
              isOwner={isSuperAdmin}
              currentUserUid={currentUserUid}
              onReload={onReloadDashboard}
              onNotify={onNotify}
            />
          )}

          {/* SECTION 11: Security & Access Control */}
          {activeSection === 'security' && (
            <SectionCard
              title="11. Security &amp; Access Control"
              description="Summary of security rules and account protections enforced across the Admin Portal and Firestore Security Rules."
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                {[
                  {
                    title: 'Firebase Authentication & Verified Email',
                    status: currentUserVerified ? 'Verified Session' : 'Required',
                    body: 'Every administrative read and write requires an authenticated Firebase session with email_verified == true.',
                  },
                  {
                    title: 'Active Account Enforcement',
                    status: 'Enforced',
                    body: 'Inactive admin records (active == false) are immediately blocked by both frontend guards and Firestore Security Rules.',
                  },
                  {
                    title: 'Protected Owner Accounts',
                    status: `${OWNER_EMAILS.length} Protected`,
                    body: 'Original owner accounts retain unrestricted Super Administrator access across recovery and settings administration.',
                  },
                  {
                    title: 'Self-Modification & Last Super Admin Locks',
                    status: 'Enforced',
                    body: 'Administrators cannot change their own role, deactivate themselves, or remove the last active Super Administrator.',
                  },
                  {
                    title: 'Zero Secrets in Client / Firestore Settings',
                    status: 'Enforced',
                    body: 'SMTP passwords, API keys, service credentials, and private tokens are strictly excluded from settings/site and schema allowlists.',
                  },
                  {
                    title: 'Immutable Audit Trail',
                    status: `${safeAuditLogs.length} Logged Events`,
                    body: 'Changes to settings, roles, and admin accounts append immutable audit entries in the auditLogs collection.',
                  },
                ].map((item) => (
                  <div key={item.title} className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/75 dark:bg-[#091929]/75 p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5] shrink-0" aria-hidden="true" />
                        {item.title}
                      </p>
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded border border-[#00BFA5]/40 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] whitespace-nowrap">
                        {item.status}
                      </span>
                    </div>
                    <p className="text-[#475569] dark:text-[#AABBC7] leading-relaxed">{item.body}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 p-4 text-xs text-[#475569] dark:text-[#AABBC7] space-y-1">
                <p className="font-semibold text-[#091929] dark:text-[#F4F7FA]">Current Session</p>
                <p>
                  Signed in as <span className="text-[#091929] dark:text-[#F4F7FA]">{currentUserEmail || 'Unknown'}</span> · UID:{' '}
                  <span className="font-mono text-[#008975] dark:text-[#00F6C5]">{currentUserUid || '—'}</span> · Role Tier:{' '}
                  <span className="text-[#091929] dark:text-[#F4F7FA]">
                    {isPermanentOwner
                      ? PERMANENT_OWNER_ACCESS_LABEL
                      : isSuperAdmin
                        ? SUPER_ADMIN_ACCESS_LABEL
                        : 'Assigned Modules'}
                  </span>
                </p>
              </div>
            </SectionCard>
          )}

          {/* SECTION 12: System Information */}
          {activeSection === 'system' && (
            <SectionCard
              title="12. System Information"
              description="Live non-sensitive configuration summary for troubleshooting and audits. No secrets, tokens, or simulated telemetry are displayed."
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                {[
                  { label: 'Application Name', value: form.businessName || 'Genius Digital' },
                  { label: 'Runtime Mode', value: import.meta.env.MODE || 'production' },
                  { label: 'Firebase Project ID', value: firebaseConfig.projectId || '—', mono: true },
                  { label: 'Firestore Database ID', value: firebaseConfig.firestoreDatabaseId || '(default)', mono: true },
                  { label: 'Primary Settings Document', value: 'settings/site', mono: true },
                  { label: 'Settings Last Updated', value: settings.updatedAt ? formatDateTime(settings.updatedAt) : 'Not yet recorded' },
                  { label: 'Admin Portal Modules', value: `${ADMIN_PERMISSION_MODULES.length} Modules` },
                  { label: 'Admin Accounts (Active / Total)', value: `${activeAdminCount} / ${safeAdmins.length}` },
                  { label: 'Active Super Admins', value: String(superAdminCount) },
                  { label: 'Audit Trail Entries', value: String(safeAuditLogs.length) },
                  { label: 'Configured Public Social Links', value: String(activeSocialLinks.length) },
                  { label: 'Outbound Email Backend', value: 'Not Configured (Firestore Inbox Active)' },
                ].map((row) => (
                  <div key={row.label} className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/75 dark:bg-[#091929]/75 p-4 space-y-1">
                    <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{row.label}</p>
                    <p className={`text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] break-all ${row.mono ? 'font-mono text-xs' : ''}`}>
                      {row.value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA]/60 dark:bg-[#091929]/60 p-4 text-xs text-[#475569] dark:text-[#AABBC7] space-y-1">
                <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" aria-hidden="true" />
                  Firestore Rules Synchronization Note
                </p>
                <p className="leading-relaxed">
                  Local security rules live in <span className="font-mono text-[#091929] dark:text-[#F4F7FA]">firestore.rules</span> and schema documentation in <span className="font-mono text-[#091929] dark:text-[#F4F7FA]">firebase-blueprint.json</span>. After editing rules, ensure they are deployed to Firebase project <span className="font-mono text-[#008975] dark:text-[#00F6C5]">{firebaseConfig.projectId}</span> via <span className="font-mono text-[#091929] dark:text-[#F4F7FA]">firebase deploy --only firestore:rules</span>.
                </p>
              </div>
            </SectionCard>
          )}

          {/* Existing Utilities preserved inside Settings & Roles */}
          {activeSection === 'documents' && (
            <AdminDocumentStudioPanel settings={settings} onNotify={onNotify} />
          )}

          {activeSection === 'faqs' && (
            <ChatbotAdminPanel faqs={faqs} handoffs={handoffs} onReload={onReloadAll} onNotify={onNotify} />
          )}
        </div>
      </div>

      {/* Maintenance Mode Confirmation Modal */}
      {confirmMaintenanceOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-white dark:bg-[#0F2532] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold text-[#091929] dark:text-[#F4F7FA]">Activate Maintenance Mode?</h3>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-1 leading-relaxed">
                  Once you click Save Settings, the maintenance banner will be displayed across the public website informing visitors that maintenance is underway. Direct enquiries via WhatsApp and email remain available.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmMaintenanceOpen(false)}
                className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmEnableMaintenance}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
              >
                Confirm Maintenance Mode
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Existing Media Library Picker Integration */}
      <MediaPickerModal
        open={Boolean(mediaTarget)}
        assets={mediaAssets}
        defaultFolder="Brand Assets"
        acceptKinds={['image']}
        title={mediaTarget ? mediaFieldTitles[mediaTarget] : 'Select Image'}
        onClose={() => setMediaTarget(null)}
        onSelect={(url) => {
          if (mediaTarget) {
            updateField(mediaTarget, url);
          }
          setMediaTarget(null);
        }}
        onAssetsChanged={onReloadMedia}
      />
    </div>
  );
}
