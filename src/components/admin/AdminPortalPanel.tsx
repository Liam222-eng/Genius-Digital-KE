import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import {
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_RECORD_STATUSES,
  PORTAL_FILE_CATEGORIES,
  PORTAL_QUOTE_STATUSES,
  PROJECT_STATUSES,
  type ClientRecord,
  type InvoiceLineItem,
  type InvoicePaymentStatus,
  type PaymentMethod,
  type PaymentRecordStatus,
  type PortalDashboardBundle,
  type PortalFileCategory,
  type PortalInvoiceRecord,
  type PortalProjectRecord,
  type PortalQuotationStatus,
  type PortalTokenHistoryRecord,
  type ProjectStatus,
  type SiteSettings,
} from '../../types/models';
import {
  addPortalUpdate,
  adminSendPortalMessage,
  createClientRecord,
  createPortalInvoice,
  createPortalProject,
  deletePortalFile,
  deletePortalMilestone,
  fetchAdminPortalOverview,
  fetchAdminProjectDetail,
  fetchAllClientsForLookupDetailed,
  markClientMessageRead,
  recordVerifiedPortalPayment,
  regeneratePortalAccessLink,
  revokePortalAccessLink,
  savePortalMilestone,
  savePortalQuotation,
  togglePortalFileApproval,
  updateInvoiceStatus,
  updatePortalProjectDetails,
  updatePortalQuotationStatus,
  uploadPortalFile,
} from '../../lib/portalRepository';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  formatDate,
  formatDateTime,
  formatKes,
} from '../../lib/format';
import { formatFileSize, makePortalRef } from '../../lib/portalToken';
import { downloadInvoicePdf, downloadReceiptPdf } from '../../lib/pdf';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import {
  findDuplicateClient,
  formatCustomerCreationPermissionError,
} from '../../lib/customersUtils';
import { formatCompletenessCount } from '../../lib/paginationUtils';

interface AdminPortalPanelProps {
  settings: SiteSettings;
  onNotify: (msg: string) => void;
  initialClients?: ClientRecord[];
  initialProjects?: PortalProjectRecord[];
  clientsComplete?: boolean;
  projectsComplete?: boolean;
  projectsHasMore?: boolean;
  loadingMoreProjects?: boolean;
  onLoadMoreProjects?: () => Promise<void>;
  onReloadPortal?: () => Promise<void>;
  initialIssuedLink?: { projectRef: string; url: string } | null;
  onClearInitialLink?: () => void;
  initialOpenCreate?: boolean;
  onClearInitialCreate?: () => void;
}

type ProjectSubTab = 'details' | 'timeline' | 'quotations' | 'billing' | 'files' | 'messages';

export function AdminPortalPanel({
  settings,
  onNotify,
  initialClients,
  initialProjects,
  clientsComplete: parentClientsComplete,
  projectsComplete: parentProjectsComplete,
  projectsHasMore = false,
  loadingMoreProjects = false,
  onLoadMoreProjects,
  onReloadPortal,
  initialIssuedLink,
  onClearInitialLink,
  initialOpenCreate,
  onClearInitialCreate,
}: AdminPortalPanelProps) {
  const hasParentData = initialClients !== undefined && initialProjects !== undefined;
  const [localClients, setLocalClients] = useState<ClientRecord[]>([]);
  const [localProjects, setLocalProjects] = useState<PortalProjectRecord[]>([]);
  const [localClientsComplete, setLocalClientsComplete] = useState(false);
  const [localProjectsComplete, setLocalProjectsComplete] = useState(false);
  const [loading, setLoading] = useState(!hasParentData);
  const clients = hasParentData ? initialClients : localClients;
  const projects = hasParentData ? initialProjects : localProjects;
  const clientsComplete = hasParentData ? Boolean(parentClientsComplete) : localClientsComplete;
  const projectsComplete = hasParentData ? Boolean(parentProjectsComplete) : localProjectsComplete;
  const [selectedProject, setSelectedProject] = useState<PortalProjectRecord | null>(null);
  const [detail, setDetail] = useState<{
    bundle: PortalDashboardBundle;
    tokenHistory: PortalTokenHistoryRecord[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [subTab, setSubTab] = useState<ProjectSubTab>('details');

  // Newly generated raw access link banner (shown only at creation/rotation)
  const [issuedLink, setIssuedLink] = useState<{
    projectRef: string;
    url: string;
    clientName?: string;
    clientEmail?: string;
    clientPhone?: string;
    expiresAt?: string;
  } | null>(initialIssuedLink || null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Create form modal/panel state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newBusinessName, setNewBusinessName] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newProjTitle, setNewProjTitle] = useState('');
  const [newProjCategory, setNewProjCategory] = useState('Website Development');
  const [newProjDesc, setNewProjDesc] = useState('');
  const [newStartDate, setNewStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [newEndDate, setNewEndDate] = useState('');
  const [newExpiresAt, setNewExpiresAt] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (initialIssuedLink) {
      setIssuedLink(initialIssuedLink);
      onClearInitialLink?.();
    }
  }, [initialIssuedLink, onClearInitialLink]);

  useEffect(() => {
    if (initialOpenCreate) {
      setSelectedProject(null);
      setShowCreateForm(true);
      onClearInitialCreate?.();
    }
  }, [initialOpenCreate, onClearInitialCreate]);

  const loadOverview = useCallback(async () => {
    if (hasParentData && onReloadPortal) {
      await onReloadPortal();
      return;
    }
    setLoading(true);
    try {
      const data = await fetchAdminPortalOverview();
      setLocalClients(data.clients);
      setLocalProjects(data.projects);
      setLocalClientsComplete(data.clientsComplete);
      setLocalProjectsComplete(data.projectsComplete);
      setSelectedProject((prev) => {
        if (!prev) return null;
        return data.projects.find((p) => p.id === prev.id) || null;
      });
    } catch {
      onNotify('Could not load client portal projects.');
    } finally {
      setLoading(false);
    }
  }, [hasParentData, onReloadPortal, onNotify]);

  const loadDetail = useCallback(
    async (project: PortalProjectRecord) => {
      setLoadingDetail(true);
      try {
        const res = await fetchAdminProjectDetail(project);
        setDetail(res);
      } catch {
        onNotify('Could not load project workspace records.');
      } finally {
        setLoadingDetail(false);
      }
    },
    [onNotify],
  );

  useEffect(() => {
    if (!hasParentData) {
      void loadOverview();
    } else {
      setLoading(false);
    }
  }, [hasParentData, loadOverview]);

  useEffect(() => {
    if (hasParentData) {
      setSelectedProject((prev) => {
        if (!prev) return null;
        return projects.find((p) => p.id === prev.id) || prev;
      });
    }
  }, [hasParentData, projects]);

  useEffect(() => {
    if (selectedProject) {
      void loadDetail(selectedProject);
    } else {
      setDetail(null);
    }
  }, [selectedProject, loadDetail]);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
      onNotify('Private client access link copied.');
    } catch {
      onNotify('Copy failed — please select and copy the link manually.');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      let lookupPool = clients;
      if (!clientsComplete) {
        const lookup = await fetchAllClientsForLookupDetailed();
        if (!lookup.isComplete && !lookup.forbidden) {
          throw new Error(
            lookup.error ||
              'Could not verify all existing customer records before creating this project. Retry when your connection is stable.',
          );
        }
        if (!lookup.forbidden) {
          lookupPool = lookup.clients;
        }
      }
      const existingClient = findDuplicateClient(lookupPool, {
        email: newClientEmail,
        phone: newClientPhone || undefined,
      })?.client;
      const client =
        existingClient ||
        (await createClientRecord({
          fullName: newClientName,
          businessName: newBusinessName || undefined,
          email: newClientEmail,
          phone: newClientPhone || undefined,
          meta: {
            customerType: newBusinessName.trim() ? 'Business' : 'Individual',
            source: 'Direct',
            status: 'Active',
          },
        }));
      const res = await createPortalProject({
        clientId: client.id,
        clientName: client.fullName,
        businessName: client.businessName,
        clientEmail: client.email,
        title: newProjTitle,
        serviceCategory: newProjCategory,
        description: newProjDesc,
        startDate: newStartDate || undefined,
        expectedCompletionDate: newEndDate || undefined,
        expiresAt: newExpiresAt || undefined,
        status: 'Pending',
        progressPct: 5,
      });
      setIssuedLink({
        projectRef: res.project.projectRef,
        url: res.accessUrl,
        clientName: client.fullName,
        clientEmail: client.email,
        clientPhone: client.phone,
        expiresAt: res.project.expiresAt,
      });
      setShowCreateForm(false);
      setNewClientName('');
      setNewBusinessName('');
      setNewClientEmail('');
      setNewClientPhone('');
      setNewProjTitle('');
      setNewProjDesc('');
      setNewEndDate('');
      setNewExpiresAt('');
      await loadOverview();
      setSelectedProject(res.project);
      onNotify(`Created project ${res.project.projectRef} and issued private link.`);
    } catch (err) {
      const permMsg = formatCustomerCreationPermissionError(err, 'project creation');
      onNotify(
        permMsg ||
          formatFirestoreErrorMessage(
            err,
            'Could not create client project. Check required fields.',
          ),
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Client Project Portal</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            {formatCompletenessCount(clients.length, clientsComplete)} client
            {clients.length === 1 && clientsComplete ? '' : 's'} ·{' '}
            {formatCompletenessCount(projects.length, projectsComplete)} project
            {projects.length === 1 && projectsComplete ? '' : 's'} · Passwordless private link access
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {showCreateForm ? 'Close Form' : 'New Client Project'}
        </button>
      </div>

      {/* One-time private access link reveal banner */}
      {issuedLink && (() => {
        const inviteGreeting = issuedLink.clientName ? `Hello ${issuedLink.clientName},` : 'Hello,';
        const expiryNote = issuedLink.expiresAt ? `\nThis link expires on ${formatDate(issuedLink.expiresAt)}.` : '';
        const inviteMessage = `${inviteGreeting}\n\nYour private Genius Digital Client Portal link for project ${issuedLink.projectRef} is ready:\n${issuedLink.url}${expiryNote}\n\nYou can view progress, quotations, invoices, approved files, and message our team directly.\n\n— ${settings.businessName}`;
        const phoneDigits = (issuedLink.clientPhone || '').replace(/\D+/g, '');
        return (
          <div className="bg-white dark:bg-[#0F2532] border border-[#008975]/45 dark:border-[#00F6C5]/45 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] inline-flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
                Private Access Link Issued ({issuedLink.projectRef})
                {issuedLink.expiresAt && (
                  <span className="text-xs font-normal text-[#475569] dark:text-[#AABBC7]">
                    · Expires {formatDate(issuedLink.expiresAt)}
                  </span>
                )}
              </p>
              <button
                type="button"
                onClick={() => setIssuedLink(null)}
                className="text-xs text-[#475569] dark:text-[#AABBC7] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              Share this private link with the client. For security, the raw link is not stored in the database and cannot be viewed again after dismissal (you can always regenerate a new link).
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={issuedLink.url}
                className="flex-1 px-3 py-2 text-xs font-mono bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg text-[#091929] dark:text-[#F4F7FA]"
              />
              <button
                type="button"
                onClick={() => void copyText(issuedLink.url)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer shrink-0"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Copied' : 'Copy Link'}
              </button>
              <a
                href={issuedLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#091929] dark:text-[#F4F7FA] bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] hover:bg-[#E7F1F3]/60 dark:hover:bg-[#16404A]/60 rounded-lg shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open
              </a>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={buildWhatsAppUrl(phoneDigits, inviteMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#008975] dark:text-[#00F6C5] bg-[#F4F7FA] dark:bg-[#091929] border border-[#008975]/40 dark:border-[#00F6C5]/40 hover:bg-[#E7F1F3]/60 dark:hover:bg-[#16404A]/60 rounded-lg"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send via WhatsApp
              </a>
              <a
                href={buildMailtoUrl(
                  issuedLink.clientEmail || '',
                  `Your Genius Digital Project Portal (${issuedLink.projectRef})`,
                  inviteMessage,
                )}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#091929] dark:text-[#F4F7FA] bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] hover:bg-[#E7F1F3]/60 dark:hover:bg-[#16404A]/60 rounded-lg"
              >
                <Mail className="w-3.5 h-3.5" />
                Send via Email
              </a>
            </div>
          </div>
        );
      })()}

      {/* New Client Project Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateProject}
          className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">Create Client & Project</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Client Full Name *</span>
              <input
                type="text"
                required
                minLength={2}
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Business / Organisation</span>
              <input
                type="text"
                value={newBusinessName}
                onChange={(e) => setNewBusinessName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Client Email *</span>
              <input
                type="email"
                required
                value={newClientEmail}
                onChange={(e) => setNewClientEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Phone / WhatsApp</span>
              <input
                type="text"
                value={newClientPhone}
                onChange={(e) => setNewClientPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Title *</span>
              <input
                type="text"
                required
                minLength={2}
                value={newProjTitle}
                onChange={(e) => setNewProjTitle(e.target.value)}
                placeholder="e.g., Corporate Website Redesign & Branding"
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Service Category *</span>
              <input
                type="text"
                required
                value={newProjCategory}
                onChange={(e) => setNewProjCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Start Date</span>
                <input
                  type="date"
                  value={newStartDate}
                  onChange={(e) => setNewStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Target Date</span>
                <input
                  type="date"
                  value={newEndDate}
                  onChange={(e) => setNewEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Link Expiry Date (optional)</span>
              <input
                type="date"
                value={newExpiresAt}
                onChange={(e) => setNewExpiresAt(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Description *</span>
              <textarea
                rows={3}
                required
                value={newProjDesc}
                onChange={(e) => setNewProjDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs text-[#475569] dark:text-[#AABBC7] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-5 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Creating...' : 'Create & Generate Private Link'}
            </button>
          </div>
        </form>
      )}

      {/* Projects List */}
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl overflow-hidden">
        {loading ? (
          <p className="p-8 text-center text-sm text-[#475569] dark:text-[#AABBC7]">Loading client projects...</p>
        ) : projects.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#475569] dark:text-[#AABBC7]">
            No client portal projects yet. Create one above or convert a quotation from the Quotations tab.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Client</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Progress</th>
                  <th className="py-3 px-4">Link</th>
                  <th className="py-3 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                {projects.map((p) => (
                  <tr
                    key={p.id}
                    className={
                      selectedProject?.id === p.id ? 'bg-[#E2EDF2] dark:bg-[#16404A]' : 'hover:bg-[#E7F1F3]/60 dark:hover:bg-[#16404A]/60'
                    }
                  >
                    <td className="py-3 px-4">
                      <p className="font-mono text-[11px] text-[#008975] dark:text-[#00F6C5]">{p.projectRef}</p>
                      <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{p.title}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-[#091929] dark:text-[#F4F7FA]">{p.clientName}</p>
                      {p.businessName && (
                        <p className="text-xs text-[#475569] dark:text-[#AABBC7]">{p.businessName}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#091929] dark:text-[#F4F7FA] whitespace-nowrap">
                      {p.status}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-[#091929] dark:text-[#F4F7FA]">
                      {p.progressPct}%
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {(() => {
                        const isExpired = Boolean(
                          p.expiresAt &&
                            Number.isFinite(Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(p.expiresAt) ? `${p.expiresAt}T23:59:59.999Z` : p.expiresAt)) &&
                            Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(p.expiresAt) ? `${p.expiresAt}T23:59:59.999Z` : p.expiresAt) < Date.now(),
                        );
                        if (p.linkStatus !== 'active') {
                          return (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium border bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-200 border-red-500/40">
                              Revoked
                            </span>
                          );
                        }
                        if (isExpired) {
                          return (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium border bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-500/40">
                              Expired
                            </span>
                          );
                        }
                        return (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium border bg-[#00F6C5]/12 text-[#008975] dark:text-[#00F6C5] border-[#008975]/40 dark:border-[#00F6C5]/40">
                            Active{p.expiresAt ? ` · ${formatDate(p.expiresAt)}` : ''}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProject(p);
                          setSubTab('details');
                        }}
                        className="text-xs font-medium text-[#008975] dark:text-[#00F6C5] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer"
                      >
                        Open Workspace
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {projectsHasMore && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
          <span>
            Showing the first <strong>{projects.length}</strong> loaded projects. More projects exist in the database.
          </span>
          {onLoadMoreProjects && (
            <button
              type="button"
              disabled={loadingMoreProjects}
              onClick={() => void onLoadMoreProjects()}
              className="px-3 py-1 rounded-lg border border-amber-600/40 dark:border-amber-400/40 font-semibold hover:bg-amber-500/15 cursor-pointer disabled:opacity-60"
            >
              {loadingMoreProjects ? 'Loading...' : 'Load more projects'}
            </button>
          )}
        </div>
      )}

      {/* Selected Project Workspace */}
      {selectedProject && (
        <div className="bg-white dark:bg-[#0F2532] border border-[#008975]/45 dark:border-[#00F6C5]/45 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5EE] dark:border-[#16404A] pb-4">
            <div>
              <p className="font-mono text-xs text-[#008975] dark:text-[#00F6C5]">{selectedProject.projectRef}</p>
              <h3 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">{selectedProject.title}</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                {selectedProject.clientName}
                {selectedProject.businessName ? ` · ${selectedProject.businessName}` : ''}
                {' · '}Token prefix: <span className="font-mono">{selectedProject.tokenPrefix || '—'}...</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const matchedClient = clients.find((c) => c.id === selectedProject.clientId);
                    const res = await regeneratePortalAccessLink(selectedProject, selectedProject.expiresAt);
                    setIssuedLink({
                      projectRef: selectedProject.projectRef,
                      url: res.accessUrl,
                      clientName: selectedProject.clientName,
                      clientEmail: selectedProject.clientEmail || matchedClient?.email,
                      clientPhone: matchedClient?.phone,
                      expiresAt: selectedProject.expiresAt,
                    });
                    await loadOverview();
                    onNotify('New private link generated. Previous link has been revoked.');
                  } catch {
                    onNotify('Could not regenerate access link.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate Link
              </button>
              {selectedProject.linkStatus === 'active' && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await revokePortalAccessLink(selectedProject);
                      await loadOverview();
                      onNotify('Client access link revoked.');
                    } catch {
                      onNotify('Could not revoke access link.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/60 border border-red-500/40 hover:bg-red-900/60 rounded-lg cursor-pointer"
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  Revoke Link
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'details', label: 'Details & Links' },
                { id: 'timeline', label: 'Timeline & Updates' },
                { id: 'quotations', label: 'Quotations' },
                { id: 'billing', label: 'Invoices & Payments' },
                { id: 'files', label: 'Files & Deliverables' },
                { id: 'messages', label: 'Messages' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                  subTab === t.id
                    ? 'bg-[#00F6C5] text-[#091929] font-semibold'
                    : 'bg-[#F4F7FA] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:bg-[#EEF3F7] dark:hover:bg-[#091929]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {loadingDetail || !detail ? (
            <p className="py-8 text-center text-sm text-[#475569] dark:text-[#AABBC7]">Loading workspace...</p>
          ) : (
            <>
              {subTab === 'details' && (
                <ProjectDetailsEditor
                  project={selectedProject}
                  tokenHistory={detail.tokenHistory}
                  onSaved={async () => {
                    await loadOverview();
                    onNotify('Project details saved.');
                  }}
                />
              )}
              {subTab === 'timeline' && (
                <ProjectTimelineEditor
                  project={selectedProject}
                  bundle={detail.bundle}
                  onReload={async () => {
                    await loadDetail(selectedProject);
                    onNotify('Timeline updated.');
                  }}
                />
              )}
              {subTab === 'quotations' && (
                <ProjectQuotationsEditor
                  project={selectedProject}
                  bundle={detail.bundle}
                  defaultTaxRate={settings.taxRatePct}
                  onReload={async () => {
                    await loadDetail(selectedProject);
                    onNotify('Quotation updated.');
                  }}
                />
              )}
              {subTab === 'billing' && (
                <ProjectBillingEditor
                  project={selectedProject}
                  bundle={detail.bundle}
                  settings={settings}
                  onReload={async () => {
                    await loadDetail(selectedProject);
                    onNotify('Billing updated.');
                  }}
                />
              )}
              {subTab === 'files' && (
                <ProjectFilesEditor
                  project={selectedProject}
                  bundle={detail.bundle}
                  onNotify={onNotify}
                  onReload={async () => {
                    await loadDetail(selectedProject);
                  }}
                />
              )}
              {subTab === 'messages' && (
                <ProjectMessagesEditor
                  project={selectedProject}
                  bundle={detail.bundle}
                  onReload={async () => {
                    await loadDetail(selectedProject);
                  }}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// --- Sub-editors ---

function ProjectDetailsEditor({
  project,
  tokenHistory,
  onSaved,
}: {
  project: PortalProjectRecord;
  tokenHistory: PortalTokenHistoryRecord[];
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(project.title);
  const [category, setCategory] = useState(project.serviceCategory);
  const [desc, setDesc] = useState(project.description);
  const [startDate, setStartDate] = useState(project.startDate || '');
  const [endDate, setEndDate] = useState(project.expectedCompletionDate || '');
  const [expiresAt, setExpiresAt] = useState(project.expiresAt || '');
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [progress, setProgress] = useState(project.progressPct);
  const [adminNotes, setAdminNotes] = useState(project.adminNotes || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(project.title);
    setCategory(project.serviceCategory);
    setDesc(project.description);
    setStartDate(project.startDate || '');
    setEndDate(project.expectedCompletionDate || '');
    setExpiresAt(project.expiresAt || '');
    setStatus(project.status);
    setProgress(project.progressPct);
    setAdminNotes(project.adminNotes || '');
  }, [project]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1 sm:col-span-2">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Project Title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ProjectStatus)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          >
            {PROJECT_STATUSES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Progress ({progress}%)</span>
          <input
            type="range"
            min={0}
            max={100}
            value={progress}
            onChange={(e) => setProgress(Number(e.target.value))}
            className="w-full accent-[#00F6C5] mt-2"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Service Category</span>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Start Date</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Expected Completion</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
        </div>
        <label className="block space-y-1 sm:col-span-2">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Client Link Expiry Date (optional — leave blank for no expiry)</span>
          <input
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            className="w-full sm:w-64 px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1 sm:col-span-2">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Client-Visible Description</span>
          <textarea
            rows={3}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1 sm:col-span-2">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Internal Admin Notes (hidden from client)</span>
          <textarea
            rows={2}
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          try {
            await updatePortalProjectDetails(project, {
              title,
              serviceCategory: category,
              description: desc,
              startDate,
              expectedCompletionDate: endDate,
              expiresAt,
              status,
              progressPct: progress,
              adminNotes,
            });
            await onSaved();
          } finally {
            setSaving(false);
          }
        }}
        className="px-4 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
      >
        {saving ? 'Saving...' : 'Save Project Details'}
      </button>

      {tokenHistory.length > 0 && (
        <div className="pt-4 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-2">
          <h4 className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Access Link Audit History</h4>
          <ul className="divide-y divide-[#DCE5EE] dark:divide-[#16404A] text-xs">
            {tokenHistory.map((h) => (
              <li key={h.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[#475569] dark:text-[#AABBC7]">
                  prefix: {h.tokenPrefix}... · sha256: {h.tokenHash.slice(0, 12)}...
                </span>
                <span className={h.status === 'active' ? 'text-[#008975] dark:text-[#00F6C5] font-medium' : 'text-red-700 dark:text-red-300'}>
                  {h.status} · issued {formatDateTime(h.createdAt)}
                  {h.revokedAt ? ` · revoked ${formatDateTime(h.revokedAt)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ProjectTimelineEditor({
  project,
  bundle,
  onReload,
}: {
  project: PortalProjectRecord;
  bundle: PortalDashboardBundle;
  onReload: () => Promise<void>;
}) {
  const [msTitle, setMsTitle] = useState('');
  const [msDue, setMsDue] = useState('');
  const [msStatus, setMsStatus] = useState<ProjectStatus>('Pending');
  const [updTitle, setUpdTitle] = useState('');
  const [updBody, setUpdBody] = useState('');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-4">
        <h4 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Milestones</h4>
        <div className="space-y-2">
          {bundle.milestones.map((m) => (
            <div key={m.id} className="p-3 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA] truncate">{m.title}</p>
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">{m.dueDate ? `Due ${formatDate(m.dueDate)}` : 'No target date'}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={m.status}
                  onChange={async (e) => {
                    await savePortalMilestone(project.currentSpaceHash, {
                      id: m.id,
                      title: m.title,
                      description: m.description,
                      dueDate: m.dueDate,
                      completedDate: e.target.value === 'Completed' ? new Date().toISOString().slice(0, 10) : m.completedDate,
                      status: e.target.value as ProjectStatus,
                      sortOrder: m.sortOrder,
                    });
                    await onReload();
                  }}
                  className="px-2 py-1 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded"
                >
                  {PROJECT_STATUSES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    await deletePortalMilestone(project.currentSpaceHash, m.id);
                    await onReload();
                  }}
                  className="p-1 text-red-700 dark:text-red-300 hover:bg-red-950/60 rounded cursor-pointer"
                  aria-label="Delete milestone"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="p-4 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl space-y-2.5">
          <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Add Milestone</p>
          <input
            type="text"
            placeholder="Milestone title"
            value={msTitle}
            onChange={(e) => setMsTitle(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={msDue}
              onChange={(e) => setMsDue(e.target.value)}
              className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
            <select
              value={msStatus}
              onChange={(e) => setMsStatus(e.target.value as ProjectStatus)}
              className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            >
              {PROJECT_STATUSES.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={!msTitle.trim()}
            onClick={async () => {
              await savePortalMilestone(project.currentSpaceHash, {
                title: msTitle,
                dueDate: msDue || undefined,
                status: msStatus,
                sortOrder: bundle.milestones.length + 1,
              });
              setMsTitle('');
              setMsDue('');
              await onReload();
            }}
            className="px-3 py-1.5 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-50"
          >
            Add Milestone
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <h4 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Post Project Update</h4>
        <div className="p-4 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl space-y-2.5">
          <input
            type="text"
            placeholder="Update heading"
            value={updTitle}
            onChange={(e) => setUpdTitle(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
          <textarea
            rows={3}
            placeholder="Describe progress, next steps, or what you need from the client..."
            value={updBody}
            onChange={(e) => setUpdBody(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
          <button
            type="button"
            disabled={!updTitle.trim() || !updBody.trim()}
            onClick={async () => {
              await addPortalUpdate(project.currentSpaceHash, {
                title: updTitle,
                body: updBody,
                statusSnapshot: project.status,
                progressPctSnapshot: project.progressPct,
              });
              setUpdTitle('');
              setUpdBody('');
              await onReload();
            }}
            className="px-3 py-1.5 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-50"
          >
            Publish Update
          </button>
        </div>
        <ul className="divide-y divide-[#DCE5EE] dark:divide-[#16404A] text-xs">
          {bundle.updates.map((u) => (
            <li key={u.id} className="py-2.5 space-y-0.5">
              <p className="font-semibold text-[#091929] dark:text-[#F4F7FA]">{u.title}</p>
              <p className="text-[#475569] dark:text-[#AABBC7]">{u.body}</p>
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]/75">{formatDateTime(u.createdAt)}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ProjectQuotationsEditor({
  project,
  bundle,
  defaultTaxRate,
  onReload,
}: {
  project: PortalProjectRecord;
  bundle: PortalDashboardBundle;
  defaultTaxRate: number;
  onReload: () => Promise<void>;
}) {
  const [title, setTitle] = useState(`${project.title} — Quotation`);
  const [lineTitle, setLineTitle] = useState(project.serviceCategory);
  const [unitPrice, setUnitPrice] = useState(25000);
  const [qty, setQty] = useState(1);
  const [validityDays, setValidityDays] = useState(30);

  return (
    <div className="space-y-4">
      <div className="p-4 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl space-y-3">
        <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Issue New Quotation to Client Portal</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Quotation title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg sm:col-span-2"
          />
          <input
            type="text"
            placeholder="Line item description"
            value={lineTitle}
            onChange={(e) => setLineTitle(e.target.value)}
            className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              min={0}
              value={unitPrice}
              onChange={(e) => setUnitPrice(Number(e.target.value) || 0)}
              placeholder="KES"
              className="px-2 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
            />
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value) || 1)}
              className="px-2 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
            />
            <input
              type="number"
              min={1}
              value={validityDays}
              onChange={(e) => setValidityDays(Number(e.target.value) || 30)}
              className="px-2 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            const issueDate = new Date().toISOString().slice(0, 10);
            const expiryDate = new Date(Date.now() + validityDays * 86_400_000).toISOString().slice(0, 10);
            await savePortalQuotation(project.currentSpaceHash, {
              referenceId: makePortalRef('QT'),
              title,
              description: project.description,
              clientName: project.clientName,
              businessName: project.businessName,
              clientEmail: project.clientEmail,
              selectedServices: [
                {
                  serviceId: 'custom',
                  title: lineTitle,
                  unitLabel: 'Project',
                  unitPriceKes: unitPrice,
                  quantity: qty,
                  lineAmountKes: unitPrice * qty,
                },
              ],
              taxRatePct: defaultTaxRate,
              issueDate,
              expiryDate,
              validityDays,
              status: 'Sent to Customer',
            });
            await onReload();
          }}
          className="px-3.5 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
        >
          Send Quotation to Client
        </button>
      </div>

      <div className="space-y-2">
        {bundle.quotations.map((q) => (
          <div key={q.id} className="p-4 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] text-[#008975] dark:text-[#00F6C5]">{q.referenceId}</p>
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">{q.title}</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                {formatKes(q.totalKes)} · Valid until {q.expiryDate ? formatDate(q.expiryDate) : `${q.validityDays}d`}
              </p>
              {q.clientDecisionNote && (
                <p className="text-xs text-[#091929] dark:text-[#F4F7FA] mt-1">Client note: "{q.clientDecisionNote}"</p>
              )}
            </div>
            <select
              value={q.status}
              onChange={async (e) => {
                await updatePortalQuotationStatus(
                  project.currentSpaceHash,
                  q.id,
                  e.target.value as PortalQuotationStatus,
                );
                await onReload();
              }}
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg"
            >
              {PORTAL_QUOTE_STATUSES.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProjectBillingEditor({
  project,
  bundle,
  settings,
  onReload,
}: {
  project: PortalProjectRecord;
  bundle: PortalDashboardBundle;
  settings: SiteSettings;
  onReload: () => Promise<void>;
}) {
  const [invDesc, setInvDesc] = useState(project.title);
  const [invAmount, setInvAmount] = useState(25000);
  const [invDue, setInvDue] = useState(
    new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
  );
  const [payInvoice, setPayInvoice] = useState<PortalInvoiceRecord | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('M-Pesa');
  const [payRef, setPayRef] = useState('');
  const [payStatus, setPayStatus] = useState<PaymentRecordStatus>('Verified');

  return (
    <div className="space-y-5">
      <div className="p-4 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl space-y-3">
        <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">Create Invoice</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            placeholder="Invoice line description"
            value={invDesc}
            onChange={(e) => setInvDesc(e.target.value)}
            className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg sm:col-span-2"
          />
          <input
            type="number"
            min={1}
            value={invAmount}
            onChange={(e) => setInvAmount(Number(e.target.value) || 0)}
            placeholder="Amount (KES)"
            className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg tabular-nums"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs text-[#475569] dark:text-[#AABBC7] inline-flex items-center gap-2">
            Due date:
            <input
              type="date"
              value={invDue}
              onChange={(e) => setInvDue(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <button
            type="button"
            onClick={async () => {
              const items: InvoiceLineItem[] = [
                {
                  description: invDesc,
                  unitLabel: 'Project',
                  unitPriceKes: invAmount,
                  quantity: 1,
                  lineAmountKes: invAmount,
                },
              ];
              await createPortalInvoice(project.currentSpaceHash, {
                projectName: project.title,
                clientName: project.clientName,
                businessName: project.businessName,
                clientEmail: project.clientEmail,
                lineItems: items,
                taxRatePct: settings.taxRatePct,
                issueDate: new Date().toISOString().slice(0, 10),
                dueDate: invDue,
                paymentStatus: 'Unpaid',
              });
              await onReload();
            }}
            className="px-3.5 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
          >
            Issue Invoice
          </button>
        </div>
      </div>

      {payInvoice && (
        <div className="p-4 bg-white dark:bg-[#0F2532] border border-[#008975]/45 dark:border-[#00F6C5]/45 rounded-xl space-y-3">
          <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
            Record Payment for {payInvoice.invoiceNumber} (Balance {formatKes(payInvoice.balanceKes)})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="number"
              min={1}
              value={payAmount}
              onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
              placeholder="Amount KES"
              className="px-3 py-2 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg tabular-nums"
            />
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
              className="px-3 py-2 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="M-Pesa / Bank ref"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              className="px-3 py-2 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg"
            />
            <select
              value={payStatus}
              onChange={(e) => setPayStatus(e.target.value as PaymentRecordStatus)}
              className="px-3 py-2 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg"
            >
              {PAYMENT_RECORD_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!payRef.trim() || payAmount <= 0}
              onClick={async () => {
                await recordVerifiedPortalPayment(project.currentSpaceHash, payInvoice, {
                  amountKes: payAmount,
                  method: payMethod,
                  reference: payRef,
                  mpesaReceiptNumber: payMethod === 'M-Pesa' ? payRef : undefined,
                  status: payStatus,
                  paidAt: new Date().toISOString().slice(0, 10),
                });
                setPayInvoice(null);
                setPayRef('');
                await onReload();
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-50"
            >
              Save Payment Record
            </button>
            <button
              type="button"
              onClick={() => setPayInvoice(null)}
              className="px-3 py-1.5 text-xs text-[#475569] dark:text-[#AABBC7] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {bundle.invoices.map((inv) => (
          <div key={inv.id} className="p-4 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] text-[#008975] dark:text-[#00F6C5]">{inv.invoiceNumber}</p>
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                {formatKes(inv.totalKes)} · Paid {formatKes(inv.amountPaidKes)} · Bal {formatKes(inv.balanceKes)}
              </p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Due {formatDate(inv.dueDate)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={inv.paymentStatus}
                onChange={async (e) => {
                  await updateInvoiceStatus(
                    project.currentSpaceHash,
                    inv.id,
                    e.target.value as InvoicePaymentStatus,
                  );
                  await onReload();
                }}
                className="px-2 py-1 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded"
              >
                {INVOICE_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setPayInvoice(inv);
                  setPayAmount(inv.balanceKes || inv.totalKes);
                }}
                className="px-2.5 py-1 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded cursor-pointer"
              >
                Record Payment
              </button>
              <button
                type="button"
                onClick={() => void downloadInvoicePdf(inv, bundle.payments, settings)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#091929] dark:text-[#F4F7FA] bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Invoice PDF
              </button>
              {bundle.payments
                .filter((p) => p.invoiceId === inv.id)
                .slice(0, 1)
                .map((pay) => (
                  <button
                    key={pay.id}
                    type="button"
                    onClick={() => void downloadReceiptPdf(pay, inv, settings)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#008975] dark:text-[#00F6C5] bg-white dark:bg-[#0F2532] border border-[#008975]/40 dark:border-[#00F6C5]/40 rounded cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Receipt PDF
                  </button>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProjectFilesEditor({
  project,
  bundle,
  onNotify,
  onReload,
}: {
  project: PortalProjectRecord;
  bundle: PortalDashboardBundle;
  onNotify: (msg: string) => void;
  onReload: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PortalFileCategory>('Final Deliverables');
  const [externalUrl, setExternalUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [approved, setApproved] = useState(true);
  const [uploading, setUploading] = useState(false);

  return (
    <div className="space-y-4">
      <div className="p-4 border border-[#DCE5EE] dark:border-[#16404A] rounded-xl space-y-3">
        <p className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
          Upload Deliverable (Direct &le; 600 KB or Secure Cloud Link for larger videos/ZIPs)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Deliverable title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as PortalFileCategory)}
            className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          >
            {PORTAL_FILE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            type="file"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="px-3 py-1.5 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
          <input
            type="url"
            placeholder="Or paste https:// cloud file link"
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
            className="px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="text-xs text-[#091929] dark:text-[#F4F7FA] inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
              className="accent-[#00F6C5]"
            />
            Approved & visible to client immediately
          </label>
          <button
            type="button"
            disabled={uploading || !title.trim() || (!selectedFile && !externalUrl.trim())}
            onClick={async () => {
              setUploading(true);
              try {
                await uploadPortalFile(project.currentSpaceHash, {
                  title,
                  category,
                  approvedForClient: approved,
                  file: selectedFile || undefined,
                  externalUrl: externalUrl || undefined,
                });
                setTitle('');
                setExternalUrl('');
                setSelectedFile(null);
                onNotify('Deliverable added.');
                await onReload();
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Upload failed.');
              } finally {
                setUploading(false);
              }
            }}
            className="px-3.5 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : 'Save Deliverable'}
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {bundle.files.map((f) => (
          <div key={f.id} className="p-3.5 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">{f.title}</p>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                {f.category} · {f.fileName} · {f.storageType === 'external' ? 'Cloud link' : formatFileSize(f.sizeBytes)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await togglePortalFileApproval(project.currentSpaceHash, f.id, !f.approvedForClient);
                  await onReload();
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                  f.approvedForClient
                    ? 'bg-[#00F6C5]/12 text-[#008975] dark:text-[#00F6C5] border-[#008975]/40 dark:border-[#00F6C5]/40'
                    : 'bg-white dark:bg-[#0F2532] text-[#475569] dark:text-[#AABBC7] border-[#DCE5EE] dark:border-[#16404A]'
                }`}
              >
                {f.approvedForClient ? 'Approved' : 'Hidden Draft'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deletePortalFile(project.currentSpaceHash, f);
                  await onReload();
                }}
                className="p-1.5 text-red-700 dark:text-red-300 hover:bg-red-950/60 rounded cursor-pointer"
                aria-label="Delete deliverable"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProjectMessagesEditor({
  project,
  bundle,
  onReload,
}: {
  project: PortalProjectRecord;
  bundle: PortalDashboardBundle;
  onReload: () => Promise<void>;
}) {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  return (
    <div className="space-y-4">
      <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
        {bundle.messages.length === 0 ? (
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] py-4 text-center">No messages yet.</p>
        ) : (
          bundle.messages.map((m) => (
            <div
              key={m.id}
              className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                m.sender === 'admin'
                  ? 'bg-[#00F6C5] text-[#091929] border-[#008975] dark:border-[#00F6C5] font-semibold ml-8'
                  : 'bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] border-[#DCE5EE] dark:border-[#16404A] mr-8'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={m.sender === 'admin' ? 'text-[#091929] font-semibold' : 'text-[#008975] dark:text-[#00F6C5] font-semibold'}>
                  {m.senderName} ({m.kind})
                </span>
                <span className={m.sender === 'admin' ? 'text-[#091929]/75 font-normal' : 'text-[#475569] dark:text-[#AABBC7]'}>
                  {formatDateTime(m.createdAt)}
                </span>
              </div>
              <p className={`text-sm leading-relaxed whitespace-pre-line ${m.sender === 'admin' ? 'font-medium text-[#091929]' : ''}`}>{m.body}</p>
              {m.sender === 'client' && m.readByAdmin === false && (
                <button
                  type="button"
                  onClick={async () => {
                    await markClientMessageRead(project.currentSpaceHash, m.id);
                    await onReload();
                  }}
                  className="text-[11px] underline text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Reply to client as Genius Digital Team..."
          className="flex-1 px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
        />
        <button
          type="button"
          disabled={sending || !reply.trim()}
          onClick={async () => {
            setSending(true);
            try {
              await adminSendPortalMessage(
                project.currentSpaceHash,
                'Genius Digital Team',
                'message',
                reply,
              );
              setReply('');
              await onReload();
            } finally {
              setSending(false);
            }
          }}
          className="px-4 py-2 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer disabled:opacity-50"
        >
          Send Reply
        </button>
      </div>
    </div>
  );
}
