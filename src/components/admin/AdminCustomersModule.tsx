import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowUpDown,
  Building2,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Link2,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  CUSTOMER_SOURCES,
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  SERVICE_CATEGORIES,
  type AdminMemberRecord,
  type AuditLogRecord,
  type ClientRecord,
  type CrossProjectFileItem,
  type CrossProjectInvoiceItem,
  type CrossProjectMessageItem,
  type CrossProjectPaymentItem,
  type CustomerSource,
  type CustomerStatus,
  type CustomerType,
  type EnquiryRecord,
  type PortalProjectRecord,
  type QuoteRecord,
  type SiteSettings,
} from '../../types/models';
import { DEFAULT_SITE_SETTINGS } from '../../data/defaults';
import {
  addClientInternalNote,
  changeClientStatus,
  createClientRecord,
  createPortalProject,
  deleteClientRecord,
  updateClientRecord,
} from '../../lib/portalRepository';
import {
  buildCustomerActivityTimeline,
  buildCustomerFinancialSummary,
  canPermanentlyDeleteCustomer,
  computeCustomerMetrics,
  deriveDisplayCustomerCode,
  findDuplicateClient,
  formatCustomerCopyText,
  generateCustomerCode,
  getClientNotesRemainingCapacity,
  hydrateClientRecord,
  validateCustomerInput,
  type CustomerFormInput,
} from '../../lib/customersUtils';
import {
  buildMailtoUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  formatDate,
  formatDateTime,
  formatKes,
} from '../../lib/format';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import { downloadInvoicePdf } from '../../lib/pdf';
import { formatFileSize } from '../../lib/portalToken';

export interface AdminCustomersPanelProps {
  clients: ClientRecord[];
  enquiries: EnquiryRecord[];
  quotes: QuoteRecord[];
  projects: PortalProjectRecord[];
  invoices: CrossProjectInvoiceItem[];
  payments?: CrossProjectPaymentItem[];
  files: CrossProjectFileItem[];
  messages?: CrossProjectMessageItem[];
  auditLogs?: AuditLogRecord[];
  admins?: AdminMemberRecord[];
  currentUserUid?: string;
  currentUserName?: string;
  canManageCustomers?: boolean;
  settings?: SiteSettings;
  clientsHasMore?: boolean;
  loadingMoreClients?: boolean;
  projectsComplete?: boolean;
  invoicesComplete?: boolean;
  onLoadMoreClients?: () => Promise<void>;
  initialOpenAdd?: boolean;
  onClearInitialAdd?: () => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onProjectCreated: (projectRef: string, url: string) => void;
}

type SortKey = 'name' | 'code' | 'type' | 'projects' | 'invoiced' | 'balance' | 'registered' | 'status';
type DatePreset = 'all' | '7d' | '30d' | '90d' | 'custom';
type ProfileTab = 'overview' | 'projects' | 'quotes' | 'billing' | 'files' | 'comms' | 'activity';

const PAGE_SIZE = 10;

const STATUS_BADGE_CLASSES: Record<CustomerStatus, string> = {
  Active:
    'bg-[#008975]/12 text-[#007564] border-[#008975]/30 dark:bg-[#00F6C5]/12 dark:text-[#00F6C5] dark:border-[#00F6C5]/30',
  Lead:
    'bg-sky-500/12 text-sky-700 border-sky-500/30 dark:bg-sky-400/12 dark:text-sky-300 dark:border-sky-400/30',
  Inactive:
    'bg-amber-500/12 text-amber-800 border-amber-500/30 dark:bg-amber-400/12 dark:text-amber-300 dark:border-amber-400/30',
  Archived:
    'bg-slate-500/12 text-slate-700 border-slate-500/30 dark:bg-slate-400/12 dark:text-slate-300 dark:border-slate-400/30',
};

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg focus:outline-none focus:border-[#008975] dark:focus:border-[#00F6C5]';

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function emptyForm(defaultAdminUid = '', defaultAdminName = ''): CustomerFormInput {
  return {
    fullName: '',
    customerType: 'Individual',
    businessName: '',
    email: '',
    phone: '',
    altPhone: '',
    address: '',
    city: 'Nairobi',
    country: 'Kenya',
    registrationNumber: '',
    industry: '',
    website: '',
    status: 'Active',
    registeredDate: new Date().toISOString().slice(0, 10),
    assignedAdminUid: defaultAdminUid,
    assignedAdminName: defaultAdminName,
    source: 'Direct',
    plainNotes: '',
  };
}

function clientToForm(raw: ClientRecord): CustomerFormInput {
  const c = hydrateClientRecord(raw);
  return {
    fullName: c.fullName || '',
    customerType: c.customerType || 'Individual',
    businessName: c.businessName || '',
    email: c.email || '',
    phone: c.phone || '',
    altPhone: c.altPhone || '',
    address: c.address || '',
    city: c.city || '',
    country: c.country || '',
    registrationNumber: c.registrationNumber || '',
    industry: c.industry || '',
    website: c.website || '',
    status: c.status || 'Active',
    registeredDate: c.registeredDate || (c.createdAt ? c.createdAt.slice(0, 10) : ''),
    assignedAdminUid: c.assignedAdminUid || '',
    assignedAdminName: c.assignedAdminName || '',
    source: c.source || 'Direct',
    plainNotes: c.plainNotes || '',
  };
}

export function AdminCustomersPanel({
  clients,
  enquiries,
  quotes,
  projects,
  invoices,
  payments = [],
  files,
  messages = [],
  auditLogs = [],
  admins = [],
  currentUserUid = '',
  currentUserName = 'Admin',
  canManageCustomers = true,
  settings,
  clientsHasMore = false,
  loadingMoreClients = false,
  projectsComplete = true,
  invoicesComplete = true,
  onLoadMoreClients,
  initialOpenAdd,
  onClearInitialAdd,
  onReload,
  onNotify,
  onProjectCreated,
}: AdminCustomersPanelProps) {
  const hydratedClients = useMemo(
    () => clients.map((c) => hydrateClientRecord(c)),
    [clients],
  );

  // Filters, sorting, pagination
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | CustomerType>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | CustomerStatus>('All');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('registered');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  // Selected profile & sub-tab
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTab>('overview');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Registration / edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [draftCode, setDraftCode] = useState('');
  const [form, setForm] = useState<CustomerFormInput>(() => emptyForm(currentUserUid, currentUserName));
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Quick note & status actions
  const [newNote, setNewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Delete/Archive confirmation dialog
  const [deleteTarget, setDeleteTarget] = useState<ClientRecord | null>(null);

  useEffect(() => {
    if (initialOpenAdd && canManageCustomers) {
      openCreateModal();
      onClearInitialAdd?.();
    } else if (initialOpenAdd) {
      onClearInitialAdd?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOpenAdd, canManageCustomers]);

  const staffOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (currentUserUid) map.set(currentUserUid, currentUserName || 'Current Admin');
    for (const a of admins) {
      if (a.active !== false) map.set(a.uid, a.displayName || a.email);
    }
    return Array.from(map.entries()).map(([uid, name]) => ({ uid, name }));
  }, [admins, currentUserUid, currentUserName]);

  const metrics = useMemo(
    () => computeCustomerMetrics(hydratedClients, projects, invoices, payments),
    [hydratedClients, projects, invoices, payments],
  );

  const summariesById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildCustomerFinancialSummary>>();
    for (const c of hydratedClients) {
      map.set(c.id, buildCustomerFinancialSummary(c, projects, invoices, payments));
    }
    return map;
  }, [hydratedClients, projects, invoices, payments]);

  const selectedClient = useMemo(
    () => (selectedClientId ? hydratedClients.find((c) => c.id === selectedClientId) || null : null),
    [hydratedClients, selectedClientId],
  );

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const presetMs =
      datePreset === '7d'
        ? now - 7 * 86_400_000
        : datePreset === '30d'
          ? now - 30 * 86_400_000
          : datePreset === '90d'
            ? now - 90 * 86_400_000
            : null;
    const fromMs = datePreset === 'custom' && customFrom ? Date.parse(`${customFrom}T00:00:00`) : null;
    const toMs = datePreset === 'custom' && customTo ? Date.parse(`${customTo}T23:59:59.999`) : null;

    const list = hydratedClients.filter((c) => {
      if (typeFilter !== 'All' && c.customerType !== typeFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;

      if (presetMs !== null || fromMs !== null || toMs !== null) {
        const regStr = c.registeredDate || c.createdAt || '';
        const regMs = regStr ? Date.parse(regStr) : NaN;
        if (!Number.isFinite(regMs)) return false;
        if (presetMs !== null && regMs < presetMs) return false;
        if (fromMs !== null && regMs < fromMs) return false;
        if (toMs !== null && regMs > toMs) return false;
      }

      if (q) {
        const hay = `${c.fullName} ${c.businessName || ''} ${c.email} ${c.phone || ''} ${c.altPhone || ''} ${deriveDisplayCustomerCode(c)} ${c.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const sa = summariesById.get(a.id);
      const sb = summariesById.get(b.id);
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = a.fullName.localeCompare(b.fullName);
          break;
        case 'code':
          cmp = deriveDisplayCustomerCode(a).localeCompare(deriveDisplayCustomerCode(b));
          break;
        case 'type':
          cmp = (a.customerType || '').localeCompare(b.customerType || '');
          break;
        case 'projects':
          cmp = (sa?.projectCount || 0) - (sb?.projectCount || 0);
          break;
        case 'invoiced':
          cmp = (sa?.totalInvoicedKes || 0) - (sb?.totalInvoicedKes || 0);
          break;
        case 'balance':
          cmp = (sa?.outstandingBalanceKes || 0) - (sb?.outstandingBalanceKes || 0);
          break;
        case 'status':
          cmp = (a.status || '').localeCompare(b.status || '');
          break;
        case 'registered':
        default:
          cmp = (a.registeredDate || a.createdAt || '').localeCompare(
            b.registeredDate || b.createdAt || '',
          );
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [
    hydratedClients,
    search,
    typeFilter,
    statusFilter,
    datePreset,
    customFrom,
    customTo,
    sortKey,
    sortDir,
    summariesById,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(
    () => filteredAndSorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredAndSorted, safePage],
  );

  useEffect(() => {
    setPage(1);
  }, [search, typeFilter, statusFilter, datePreset, customFrom, customTo]);

  const duplicateWarning = useMemo(() => {
    if (!formOpen) return null;
    if (!form.email.trim() && !form.phone.trim()) return null;
    return findDuplicateClient(hydratedClients, {
      email: form.email,
      phone: form.phone,
      excludeId: editingClient?.id,
    });
  }, [formOpen, form.email, form.phone, hydratedClients, editingClient]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'code' || key === 'type' || key === 'status' ? 'asc' : 'desc');
    }
  };

  const openCreateModal = () => {
    if (!canManageCustomers) {
      onNotify('You do not have permission to register customers.');
      return;
    }
    setEditingClient(null);
    setDraftCode(generateCustomerCode());
    setForm(emptyForm(currentUserUid, currentUserName));
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (client: ClientRecord) => {
    if (!canManageCustomers) {
      onNotify('You do not have permission to edit customers.');
      return;
    }
    setEditingClient(client);
    setDraftCode(deriveDisplayCustomerCode(client));
    setForm(clientToForm(client));
    setFormError('');
    setFormOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageCustomers) {
      setFormError('You do not have permission to modify customer records.');
      return;
    }
    const validationErr = validateCustomerInput(form);
    if (validationErr) {
      setFormError(validationErr);
      return;
    }
    if (duplicateWarning && !editingClient) {
      setFormError(
        `A customer with this ${duplicateWarning.reason} already exists: ${duplicateWarning.client.fullName} (${deriveDisplayCustomerCode(duplicateWarning.client)}).`,
      );
      return;
    }
    if (duplicateWarning && editingClient && duplicateWarning.reason === 'email') {
      setFormError(
        `Another customer already uses that email: ${duplicateWarning.client.fullName}.`,
      );
      return;
    }

    const assignedMatch = staffOptions.find((s) => s.uid === form.assignedAdminUid);
    const metaPayload = {
      customerCode: draftCode || generateCustomerCode(),
      customerType: form.customerType,
      altPhone: form.altPhone.trim() || undefined,
      address: form.address.trim() || undefined,
      city: form.city.trim() || undefined,
      country: form.country.trim() || undefined,
      registrationNumber: form.registrationNumber.trim() || undefined,
      industry: form.industry.trim() || undefined,
      website: form.website.trim()
        ? /^https?:\/\//i.test(form.website.trim())
          ? form.website.trim()
          : `https://${form.website.trim()}`
        : undefined,
      status: form.status,
      registeredDate: form.registeredDate || new Date().toISOString().slice(0, 10),
      assignedAdminUid: form.assignedAdminUid || undefined,
      assignedAdminName: assignedMatch?.name || form.assignedAdminName || undefined,
      source: form.source,
    };

    setSaving(true);
    setFormError('');
    try {
      let auditWarning: string | undefined;
      const onAuditWarning = (msg: string) => {
        auditWarning = msg;
      };
      if (editingClient) {
        await updateClientRecord(editingClient.id, {
          fullName: form.fullName,
          businessName: form.businessName || undefined,
          email: form.email,
          phone: form.phone || undefined,
          notes: form.plainNotes,
          rawExistingNotes: editingClient.notes,
          expectedUpdatedAt: editingClient.updatedAt,
          meta: metaPayload,
          activityLabel: 'Customer profile updated',
          actorName: currentUserName,
          onAuditWarning,
        });
        onNotify(auditWarning || `Updated customer "${form.fullName.trim()}".`);
      } else {
        const created = await createClientRecord({
          fullName: form.fullName,
          businessName: form.businessName || undefined,
          email: form.email,
          phone: form.phone || undefined,
          notes: form.plainNotes || undefined,
          meta: metaPayload,
          actorName: currentUserName,
          onAuditWarning,
        });
        onNotify(
          auditWarning ||
            `Registered customer "${created.fullName}" (${deriveDisplayCustomerCode(created)}).`,
        );
      }
      setFormOpen(false);
      await onReload();
    } catch (err) {
      setFormError(formatFirestoreErrorMessage(err, 'Could not save customer record.'));
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (client: ClientRecord, status: CustomerStatus) => {
    if (!canManageCustomers) {
      onNotify('You do not have permission to change customer status.');
      return;
    }
    if (client.status === status) return;
    setBusyActionId(client.id);
    try {
      let auditWarning: string | undefined;
      await changeClientStatus(client, status, currentUserName, (msg) => {
        auditWarning = msg;
      });
      await onReload();
      onNotify(auditWarning || `Changed "${client.fullName}" status to ${status}.`);
    } catch (err) {
      onNotify(formatFirestoreErrorMessage(err, 'Could not update customer status.'));
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient || !newNote.trim()) return;
    if (!canManageCustomers) {
      onNotify('You do not have permission to add customer notes.');
      return;
    }
    setSavingNote(true);
    try {
      let auditWarning: string | undefined;
      await addClientInternalNote(selectedClient, newNote, currentUserName, (msg) => {
        auditWarning = msg;
      });
      setNewNote('');
      await onReload();
      onNotify(auditWarning || `Added internal note to "${selectedClient.fullName}".`);
    } catch (err) {
      onNotify(formatFirestoreErrorMessage(err, 'Could not save internal note.'));
    } finally {
      setSavingNote(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (!canManageCustomers) {
      onNotify('You do not have permission to delete customers.');
      return;
    }
    const summary = summariesById.get(deleteTarget.id);
    if (summary && !canPermanentlyDeleteCustomer(summary).allowed) {
      onNotify('Permanent deletion is blocked for customers with linked financial records or active projects.');
      return;
    }
    setBusyActionId(deleteTarget.id);
    try {
      let auditWarning: string | undefined;
      await deleteClientRecord(deleteTarget.id, deleteTarget.fullName, (msg) => {
        auditWarning = msg;
      });
      if (selectedClientId === deleteTarget.id) setSelectedClientId(null);
      setDeleteTarget(null);
      await onReload();
      onNotify(auditWarning || `Deleted customer "${deleteTarget.fullName}".`);
    } catch (err) {
      onNotify(formatFirestoreErrorMessage(err, 'Could not delete customer.'));
    } finally {
      setBusyActionId(null);
    }
  };

  const handleArchiveFromDialog = async () => {
    if (!deleteTarget) return;
    await handleStatusChange(deleteTarget, 'Archived');
    setDeleteTarget(null);
  };

  const handleQuickPortalLink = async (client: ClientRecord) => {
    try {
      const res = await createPortalProject({
        clientId: client.id,
        clientName: client.fullName,
        businessName: client.businessName,
        clientEmail: client.email,
        title: `${client.businessName || client.fullName} — Project`,
        serviceCategory: SERVICE_CATEGORIES[0],
        description: `Private client project space created for ${client.fullName}.`,
        status: 'Pending',
        progressPct: 0,
      });
      await onReload();
      onProjectCreated(res.project.projectRef, res.accessUrl);
      onNotify(`Created private access link for ${client.fullName}.`);
    } catch (err) {
      onNotify(formatFirestoreErrorMessage(err, 'Could not create private project access link.'));
    }
  };

  const handleCopyContact = async (client: ClientRecord) => {
    try {
      await navigator.clipboard.writeText(formatCustomerCopyText(client));
      setCopiedId(client.id);
      setTimeout(() => setCopiedId(null), 2000);
      onNotify(`Copied contact details for ${client.fullName}.`);
    } catch {
      onNotify('Could not copy automatically.');
    }
  };

  const handleExportCsv = () => {
    if (!canManageCustomers) {
      onNotify('You do not have permission to export customer records.');
      return;
    }
    downloadCsv(
      `genius-digital-customers-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Customer ID',
        'Full Name',
        'Type',
        'Company',
        'Email',
        'Phone',
        'Alt Phone',
        'City',
        'Country',
        'Status',
        'Source',
        'Assigned Admin',
        'Projects',
        'Total Invoiced (KES)',
        'Outstanding Balance (KES)',
        'Registered Date',
      ],
      filteredAndSorted.map((c) => {
        const s = summariesById.get(c.id);
        return [
          deriveDisplayCustomerCode(c),
          c.fullName,
          c.customerType || 'Individual',
          c.businessName || '',
          c.email,
          c.phone || '',
          c.altPhone || '',
          c.city || '',
          c.country || '',
          c.status || 'Active',
          c.source || 'Direct',
          c.assignedAdminName || '',
          s?.projectCount || 0,
          s?.totalInvoicedKes || 0,
          s?.outstandingBalanceKes || 0,
          c.registeredDate || (c.createdAt ? c.createdAt.slice(0, 10) : ''),
        ];
      }),
    );
    onNotify(`Exported ${filteredAndSorted.length} customer record(s) to CSV.`);
  };

  // Profile bundle for selected customer
  const profileBundle = useMemo(() => {
    if (!selectedClient) return null;
    const email = (selectedClient.email || '').trim().toLowerCase();
    const summary =
      summariesById.get(selectedClient.id) ||
      buildCustomerFinancialSummary(selectedClient, projects, invoices, payments);
    const projectIds = new Set(summary.projects.map((p) => p.id));
    const linkedEnquiries = enquiries.filter((e) => (e.email || '').trim().toLowerCase() === email);
    const linkedQuotes = quotes.filter((q) => (q.email || '').trim().toLowerCase() === email);
    const linkedFiles = files.filter((f) => projectIds.has(f.projectId));
    const linkedMessages = messages.filter((m) => projectIds.has(m.projectId));
    const timeline = buildCustomerActivityTimeline({
      client: selectedClient,
      auditLogs,
      enquiries: linkedEnquiries,
      quotes: linkedQuotes,
      projects: summary.projects,
      invoices: summary.invoices,
      payments: summary.payments,
      files: linkedFiles,
      messages: linkedMessages,
    });
    return {
      summary,
      enquiries: linkedEnquiries,
      quotes: linkedQuotes,
      files: linkedFiles,
      messages: linkedMessages,
      timeline,
    };
  }, [selectedClient, summariesById, projects, invoices, payments, enquiries, quotes, files, messages, auditLogs]);

  // --- Shared Modal JSX (rendered in both Directory & Profile views) ---
  const modalNode = formOpen && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091929]/70 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={editingClient ? 'Edit Customer' : 'Register Customer'}
    >
      <form
        onSubmit={handleSaveCustomer}
        className="w-full max-w-3xl my-auto bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-between gap-4 bg-[#F4F7FA]/75 dark:bg-[#091929]/60">
          <div>
            <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
              {editingClient ? 'Edit Customer Profile' : 'Register New Customer'}
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5 font-mono">
              ID: {draftCode}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFormOpen(false)}
            aria-label="Close customer form"
            className="p-1.5 rounded-lg text-[#475569] dark:text-[#AABBC7] hover:bg-[#DCE5EE]/50 dark:hover:bg-[#16404A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          {formError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          {duplicateWarning && !formError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                Possible duplicate by {duplicateWarning.reason}:{' '}
                <strong>{duplicateWarning.client.fullName}</strong> (
                {deriveDisplayCustomerCode(duplicateWarning.client)}).
              </span>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setSelectedClientId(duplicateWarning.client.id);
                  setProfileTab('overview');
                }}
                className="font-semibold underline underline-offset-2 cursor-pointer"
              >
                Open existing profile
              </button>
            </div>
          )}

          {/* Personal Information */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
              Personal Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Customer Type *
                </label>
                <select
                  value={form.customerType}
                  onChange={(e) => setForm({ ...form, customerType: e.target.value as CustomerType })}
                  className={INPUT_CLASS}
                >
                  {CUSTOMER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Company / Business Name {form.customerType === 'Business' ? '*' : ''}
                </label>
                <input
                  type="text"
                  maxLength={140}
                  required={form.customerType === 'Business'}
                  value={form.businessName}
                  onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Primary Phone / WhatsApp
                </label>
                <input
                  type="tel"
                  maxLength={40}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+254 7..."
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Alternative Phone
                </label>
                <input
                  type="tel"
                  maxLength={32}
                  value={form.altPhone}
                  onChange={(e) => setForm({ ...form, altPhone: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Physical Address
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  City
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Country
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={form.country}
                  onChange={(e) => setForm({ ...form, country: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </div>

          {/* Business Information */}
          <div className="space-y-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
              Business Information (Optional)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Registration Number
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={form.registrationNumber}
                  onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Industry
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={form.industry}
                  onChange={(e) => setForm({ ...form, industry: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Website
                </label>
                <input
                  type="text"
                  maxLength={160}
                  placeholder="https://"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </div>

          {/* Additional Information */}
          <div className="space-y-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#008975] dark:text-[#00F6C5]">
              Additional Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as CustomerStatus })}
                  className={INPUT_CLASS}
                >
                  {CUSTOMER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Date Registered
                </label>
                <input
                  type="date"
                  value={form.registeredDate}
                  onChange={(e) => setForm({ ...form, registeredDate: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Assigned Admin
                </label>
                <select
                  value={form.assignedAdminUid}
                  onChange={(e) => {
                    const match = staffOptions.find((s) => s.uid === e.target.value);
                    setForm({
                      ...form,
                      assignedAdminUid: e.target.value,
                      assignedAdminName: match?.name || '',
                    });
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">Unassigned</option>
                  {staffOptions.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                  Source
                </label>
                <select
                  value={form.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value as CustomerSource })}
                  className={INPUT_CLASS}
                >
                  {CUSTOMER_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#091929] dark:text-[#F4F7FA] mb-1">
                Internal Administrative Notes
              </label>
              <textarea
                rows={3}
                maxLength={900}
                value={form.plainNotes}
                onChange={(e) => setForm({ ...form, plainNotes: e.target.value })}
                placeholder="Private notes visible only to authorized administrators..."
                className={INPUT_CLASS}
              />
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] mt-1">
                {form.plainNotes.length}/900 characters · Stored inside the protected customer record.
              </p>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[#DCE5EE] dark:border-[#16404A] flex items-center justify-end gap-3 bg-[#F4F7FA]/60 dark:bg-[#091929]/50">
          <button
            type="button"
            onClick={() => setFormOpen(false)}
            className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs gd-btn-primary cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : editingClient ? 'Save Changes' : 'Register Customer'}
          </button>
        </div>
      </form>
    </div>
  );

  const deleteDialogNode = deleteTarget && (() => {
    const summary =
      summariesById.get(deleteTarget.id) ||
      buildCustomerFinancialSummary(deleteTarget, projects, invoices, payments);
    const guard = canPermanentlyDeleteCustomer(summary);
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#091929]/70 backdrop-blur-sm p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Archive or Delete Customer"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4 shadow-2xl">
          <h3 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
            {guard.allowed ? 'Delete or Archive Customer?' : 'Permanent Deletion Blocked'}
          </h3>
          <p className="text-sm text-[#475569] dark:text-[#AABBC7] leading-relaxed">
            {guard.allowed ? (
              <>
                You are about to remove <strong>{deleteTarget.fullName}</strong> (
                {deriveDisplayCustomerCode(deleteTarget)}). Archiving is recommended so you can
                restore the record later.
              </>
            ) : (
              <>
                <strong>{deleteTarget.fullName}</strong> cannot be permanently deleted.{' '}
                {guard.reason}
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer"
            >
              Cancel
            </button>
            {deleteTarget.status !== 'Archived' && (
              <button
                type="button"
                disabled={busyActionId === deleteTarget.id}
                onClick={() => void handleArchiveFromDialog()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#008975] dark:bg-[#00F6C5] text-white dark:text-[#091929] cursor-pointer disabled:opacity-60"
              >
                <Archive className="w-3.5 h-3.5" />
                Archive Customer
              </button>
            )}
            {guard.allowed && (
              <button
                type="button"
                disabled={busyActionId === deleteTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Permanently
              </button>
            )}
          </div>
        </div>
      </div>
    );
  })();

  // =========================================================================
  // DEDICATED CUSTOMER PROFILE VIEW
  // =========================================================================
  if (selectedClient && profileBundle) {
    const { summary, enquiries: linkedEnq, quotes: linkedQuotes, files: linkedFiles, messages: linkedMessages, timeline } =
      profileBundle;
    const telUrl = buildTelUrl(selectedClient.phone);
    const mailUrl = buildMailtoUrl(
      selectedClient.email,
      `Hello ${selectedClient.fullName} — Genius Digital`,
      '',
    );
    const waUrl = selectedClient.phone
      ? buildWhatsAppUrl(
          selectedClient.phone,
          `Hello ${selectedClient.fullName}, reaching out from Genius Digital.`,
        )
      : '';
    const profileTabs: Array<{ id: ProfileTab; label: string; count?: number }> = [
      { id: 'overview', label: 'Overview' },
      { id: 'projects', label: 'Projects & Links', count: summary.projectCount },
      { id: 'quotes', label: 'Quotations & Enquiries', count: linkedQuotes.length + linkedEnq.length },
      { id: 'billing', label: 'Invoices & Payments', count: summary.invoices.length + summary.payments.length },
      { id: 'files', label: 'Files', count: linkedFiles.length },
      { id: 'comms', label: 'Communication', count: linkedMessages.length },
      { id: 'activity', label: 'Notes & Activity', count: timeline.length },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedClientId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#008975] dark:text-[#00F6C5] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Customer Directory
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {canManageCustomers && (
              <>
                <select
                  aria-label="Change customer status"
                  disabled={busyActionId === selectedClient.id}
                  value={selectedClient.status || 'Active'}
                  onChange={(e) =>
                    void handleStatusChange(selectedClient, e.target.value as CustomerStatus)
                  }
                  className="px-3 py-1.5 text-xs bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
                >
                  {CUSTOMER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => openEditModal(selectedClient)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs gd-btn-secondary cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleQuickPortalLink(selectedClient)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs gd-btn-primary cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  New Portal Link
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedClient)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-red-500/35 text-red-700 dark:text-red-300 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </>
            )}
          </div>
        </div>

        {/* Profile Header */}
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-semibold text-[#091929] dark:text-[#F4F7FA]">
                  {selectedClient.fullName}
                </h2>
                <span
                  className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${STATUS_BADGE_CLASSES[selectedClient.status || 'Active']}`}
                >
                  {selectedClient.status || 'Active'}
                </span>
                <span className="px-2 py-0.5 text-[11px] font-medium border border-[#DCE5EE] dark:border-[#16404A] text-[#475569] dark:text-[#AABBC7] rounded">
                  {selectedClient.customerType || 'Individual'}
                </span>
              </div>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                <span className="font-mono text-[#008975] dark:text-[#00F6C5]">
                  {deriveDisplayCustomerCode(selectedClient)}
                </span>
                {selectedClient.businessName ? ` · ${selectedClient.businessName}` : ''}
                {selectedClient.city || selectedClient.country
                  ? ` · ${[selectedClient.city, selectedClient.country].filter(Boolean).join(', ')}`
                  : ''}
              </p>
            </div>

            {/* Quick Communication Actions */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={mailUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5]"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </a>
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#008975]/35 dark:border-[#00F6C5]/35 bg-[#008975]/10 dark:bg-[#00F6C5]/10 text-[#007564] dark:text-[#00F6C5]"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              )}
              {telUrl && (
                <a
                  href={telUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5]"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Call
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleCopyContact(selectedClient)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] text-[#091929] dark:text-[#F4F7FA] cursor-pointer"
              >
                {copiedId === selectedClient.id ? (
                  <Check className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copy Info
              </button>
            </div>
          </div>

          {/* Financial & Project Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#DCE5EE] dark:border-[#16404A]">
            <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5">
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Projects</p>
              <p className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                {summary.projectCount}
                <span className="text-xs font-normal text-[#475569] dark:text-[#AABBC7] ml-1.5">
                  ({summary.ongoingProjectCount} active)
                </span>
              </p>
            </div>
            <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5">
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Total Invoiced</p>
              <p className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                {formatKes(summary.totalInvoicedKes)}
              </p>
            </div>
            <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5">
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Total Paid</p>
              <p className="text-lg font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">
                {formatKes(summary.totalPaidKes)}
              </p>
            </div>
            <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5">
              <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">Outstanding Balance</p>
              <p
                className={`text-lg font-semibold tabular-nums ${
                  summary.outstandingBalanceKes > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-[#091929] dark:text-[#F4F7FA]'
                }`}
              >
                {formatKes(summary.outstandingBalanceKes)}
              </p>
            </div>
          </div>
        </div>

        {/* Sub-tab Navigation */}
        <div className="flex overflow-x-auto gap-1.5 border-b border-[#DCE5EE] dark:border-[#16404A] pb-2">
          {profileTabs.map((t) => {
            const active = profileTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setProfileTab(t.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#091929] text-[#00F6C5] dark:bg-[#00F6C5] dark:text-[#091929]'
                    : 'text-[#475569] dark:text-[#AABBC7] hover:bg-[#F4F7FA] dark:hover:bg-[#0F2532]'
                }`}
              >
                {t.label}
                {typeof t.count === 'number' && (
                  <span className="ml-1.5 opacity-75 tabular-nums">({t.count})</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        {profileTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-5">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Customer Details
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Customer ID</dt>
                  <dd className="font-mono text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {deriveDisplayCustomerCode(selectedClient)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">System Record ID</dt>
                  <dd className="font-mono text-[#475569] dark:text-[#AABBC7] mt-0.5">
                    {selectedClient.id}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Email</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">{selectedClient.email}</dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Primary Phone</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {selectedClient.phone || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Alternative Phone</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {selectedClient.altPhone || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Address / City / Country</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {[selectedClient.address, selectedClient.city, selectedClient.country]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Company / Business</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {selectedClient.businessName || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Business Reg. No.</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {selectedClient.registrationNumber || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Industry</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {selectedClient.industry || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Website</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {selectedClient.website ? (
                      <a
                        href={selectedClient.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#008975] dark:text-[#00F6C5] underline underline-offset-2"
                      >
                        {selectedClient.website}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Date Registered</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {formatDate(selectedClient.registeredDate || selectedClient.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Source</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {selectedClient.source || 'Direct'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Assigned Administrator</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {selectedClient.assignedAdminName || 'Unassigned'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#475569] dark:text-[#AABBC7]">Last Updated</dt>
                  <dd className="text-[#091929] dark:text-[#F4F7FA] mt-0.5">
                    {formatDateTime(selectedClient.updatedAt)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Internal Administrative Notes
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7] whitespace-pre-line leading-relaxed bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-3.5 min-h-[96px]">
                {selectedClient.plainNotes || 'No internal notes recorded yet.'}
              </p>
              {canManageCustomers && (
                <form onSubmit={handleAddNote} className="space-y-2.5">
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="Add a timestamped internal note..."
                    className={INPUT_CLASS}
                  />
                  <button
                    type="submit"
                    disabled={savingNote || !newNote.trim()}
                    className="px-4 py-1.5 text-xs gd-btn-primary cursor-pointer disabled:opacity-50"
                  >
                    {savingNote ? 'Saving...' : 'Add Note'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {profileTab === 'projects' && (
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
            {summary.projects.length === 0 ? (
              <p className="py-10 px-6 text-center text-xs text-[#475569] dark:text-[#AABBC7]">
                No linked projects yet.
              </p>
            ) : (
              <div className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                {summary.projects.map((p) => (
                  <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                        {p.title}
                      </p>
                      <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                        <span className="font-mono text-[#008975] dark:text-[#00F6C5]">
                          {p.projectRef}
                        </span>{' '}
                        · {p.serviceCategory} · Link: {p.linkStatus}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="px-2 py-0.5 rounded border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]">
                        {p.status}
                      </span>
                      <span className="font-mono font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">
                        {p.progressPct}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {profileTab === 'quotes' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Quotations ({linkedQuotes.length})
              </h3>
              {linkedQuotes.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No linked quotations.</p>
              ) : (
                <div className="space-y-2">
                  {linkedQuotes.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#008975] dark:text-[#00F6C5]">
                          {q.referenceId}
                        </span>
                        <span className="text-[#475569] dark:text-[#AABBC7]">{q.status}</span>
                      </div>
                      <p className="text-[#091929] dark:text-[#F4F7FA] font-medium">
                        {q.projectTitle}
                      </p>
                      <p className="text-[#475569] dark:text-[#AABBC7] tabular-nums">
                        {formatKes(q.totalKes)} · {formatDate(q.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Enquiries ({linkedEnq.length})
              </h3>
              {linkedEnq.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No linked enquiries.</p>
              ) : (
                <div className="space-y-2">
                  {linkedEnq.map((enq) => (
                    <div
                      key={enq.id}
                      className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#008975] dark:text-[#00F6C5]">
                          {enq.referenceId}
                        </span>
                        <span className="text-[#475569] dark:text-[#AABBC7]">{enq.status}</span>
                      </div>
                      <p className="text-[#091929] dark:text-[#F4F7FA] font-medium">{enq.subject}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7] line-clamp-2">{enq.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {profileTab === 'billing' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Invoices ({summary.invoices.length})
              </h3>
              {summary.invoices.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No invoices yet.</p>
              ) : (
                <div className="space-y-2">
                  {summary.invoices.map((item) => (
                    <div
                      key={item.invoice.id}
                      className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-mono font-semibold text-[#091929] dark:text-[#F4F7FA]">
                          {item.invoice.invoiceNumber}
                        </p>
                        <p className="text-[#475569] dark:text-[#AABBC7]">
                          {item.projectTitle} · {item.invoice.paymentStatus}
                        </p>
                        <p className="text-[#475569] dark:text-[#AABBC7] tabular-nums">
                          Total {formatKes(item.invoice.totalKes)} · Bal.{' '}
                          {formatKes(item.invoice.balanceKes)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadInvoicePdf(
                            item.invoice,
                            summary.payments.map((p) => p.payment),
                            settings || DEFAULT_SITE_SETTINGS,
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] hover:border-[#008975] dark:hover:border-[#00F6C5] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Payment History ({summary.payments.length})
              </h3>
              {summary.payments.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No payments recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {summary.payments.map((item) => (
                    <div
                      key={item.payment.id}
                      className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">
                          {formatKes(item.payment.amountKes)}
                        </span>
                        <span className="text-[#475569] dark:text-[#AABBC7]">
                          {item.payment.status}
                        </span>
                      </div>
                      <p className="text-[#091929] dark:text-[#F4F7FA]">
                        {item.payment.method} · Ref: {item.payment.reference || item.payment.invoiceNumber}
                      </p>
                      <p className="text-[#475569] dark:text-[#AABBC7]">
                        {formatDateTime(item.payment.paidAt || item.payment.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {profileTab === 'files' && (
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
            {linkedFiles.length === 0 ? (
              <p className="py-10 px-6 text-center text-xs text-[#475569] dark:text-[#AABBC7]">
                No files or deliverables linked to this customer yet.
              </p>
            ) : (
              <div className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
                {linkedFiles.map((item) => (
                  <div key={item.file.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-4 h-4 text-[#008975] dark:text-[#00F6C5] shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-[#091929] dark:text-[#F4F7FA] truncate">
                          {item.file.title || item.file.fileName}
                        </p>
                        <p className="text-[#475569] dark:text-[#AABBC7]">
                          {item.projectTitle} · {item.file.category} · {formatFileSize(item.file.sizeBytes)}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[#008975] dark:text-[#00F6C5]">
                      {item.file.approvedForClient ? 'Shared with client' : 'Internal only'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {profileTab === 'comms' && (
          <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Communication History ({linkedMessages.length} portal message(s))
            </h3>
            {linkedMessages.length === 0 ? (
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                No portal messages yet. Use Email, WhatsApp, or Call above to reach {selectedClient.fullName}.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {linkedMessages.map((item) => (
                  <div
                    key={item.message.id}
                    className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#091929] dark:text-[#F4F7FA]">
                        {item.message.senderName} ({item.message.sender})
                      </span>
                      <span className="text-[#475569] dark:text-[#AABBC7]">
                        {formatDateTime(item.message.createdAt)}
                      </span>
                    </div>
                    <p className="text-[#475569] dark:text-[#AABBC7] leading-relaxed">
                      {item.message.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {profileTab === 'activity' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3 h-fit">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Add Internal Note
              </h3>
              {canManageCustomers ? (
                <form onSubmit={handleAddNote} className="space-y-2.5">
                  <textarea
                    rows={3}
                    maxLength={240}
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="Record follow-ups, billing preferences, or internal reminders..."
                    className={INPUT_CLASS}
                  />
                  <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                    Approx.{' '}
                    {getClientNotesRemainingCapacity(
                      {
                        customerCode: selectedClient.customerCode,
                        customerType: selectedClient.customerType,
                        altPhone: selectedClient.altPhone,
                        address: selectedClient.address,
                        city: selectedClient.city,
                        country: selectedClient.country,
                        registrationNumber: selectedClient.registrationNumber,
                        industry: selectedClient.industry,
                        website: selectedClient.website,
                        status: selectedClient.status,
                        registeredDate: selectedClient.registeredDate,
                        assignedAdminUid: selectedClient.assignedAdminUid,
                        assignedAdminName: selectedClient.assignedAdminName,
                        source: selectedClient.source,
                      },
                      selectedClient.plainNotes,
                    )}{' '}
                    characters remaining in this customer record.
                  </p>
                  <button
                    type="submit"
                    disabled={savingNote || !newNote.trim()}
                    className="px-4 py-2 text-xs gd-btn-primary cursor-pointer disabled:opacity-50"
                  >
                    {savingNote ? 'Saving...' : 'Save Note'}
                  </button>
                </form>
              ) : (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                  You have read-only access to customer records.
                </p>
              )}
              {selectedClient.plainNotes && (
                <div className="pt-3 border-t border-[#DCE5EE] dark:border-[#16404A]">
                  <p className="text-[11px] font-semibold text-[#091929] dark:text-[#F4F7FA] mb-1">
                    Saved Notes
                  </p>
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7] whitespace-pre-line leading-relaxed">
                    {selectedClient.plainNotes}
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Chronological Activity History
              </h3>
              {timeline.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No activity recorded yet.</p>
              ) : (
                <ol className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                  {timeline.map((act) => (
                    <li
                      key={act.id}
                      className="rounded-xl bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] p-3 text-xs space-y-0.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#008975] dark:text-[#00F6C5] uppercase text-[10px] tracking-wide">
                          {act.kind}
                        </span>
                        <span className="text-[#475569] dark:text-[#AABBC7]">
                          {formatDateTime(act.timestamp)}
                        </span>
                      </div>
                      <p className="text-[#091929] dark:text-[#F4F7FA] font-medium">{act.title}</p>
                      {act.detail && (
                        <p className="text-[#475569] dark:text-[#AABBC7]">{act.detail}</p>
                      )}
                      {act.actor && (
                        <p className="text-[10px] text-[#475569] dark:text-[#AABBC7]">
                          By {act.actor}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}

        {modalNode}
        {deleteDialogNode}
      </div>
    );
  }

  // =========================================================================
  // CUSTOMER DASHBOARD + DIRECTORY VIEW
  // =========================================================================
  const clientsComplete = !clientsHasMore;
  const kpiCards = [
    { label: 'Total Customers', value: clientsComplete ? metrics.total : `${metrics.total}+`, icon: Users },
    { label: 'Active Customers', value: clientsComplete ? metrics.active : `${metrics.active}+`, icon: Check },
    { label: 'New (30 Days)', value: clientsComplete ? metrics.newLast30Days : `${metrics.newLast30Days}+`, icon: Plus },
    { label: 'Individual', value: clientsComplete ? metrics.individual : `${metrics.individual}+`, icon: User },
    { label: 'Business', value: clientsComplete ? metrics.business : `${metrics.business}+`, icon: Building2 },
    {
      label: 'Ongoing Projects',
      value: clientsComplete && projectsComplete ? metrics.withOngoingProjects : `${metrics.withOngoingProjects}+`,
      icon: FolderKanban,
    },
    {
      label: 'Outstanding Invoices',
      value: clientsComplete && invoicesComplete ? metrics.withOutstandingInvoices : `${metrics.withOutstandingInvoices}+`,
      icon: FileText,
    },
  ];

  const SortHeader = ({ label, sort }: { label: string; sort: SortKey }) => (
    <button
      type="button"
      onClick={() => toggleSort(sort)}
      className="inline-flex items-center gap-1 hover:text-[#008975] dark:hover:text-[#00F6C5] cursor-pointer whitespace-nowrap"
    >
      <span>{label}</span>
      <ArrowUpDown className="w-3 h-3 opacity-60" />
    </button>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Customers</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            Manage customer profiles, billing summaries, communication actions, and portal links.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canManageCustomers && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs gd-btn-secondary cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs gd-btn-primary cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Customer
              </button>
            </>
          )}
        </div>
      </div>

      {/* Real-data KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-xl p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-[#475569] dark:text-[#AABBC7]">
                <span className="text-[11px] leading-tight">{kpi.label}</span>
                <Icon className="w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5] shrink-0" />
              </div>
              <p className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                {kpi.value}
              </p>
            </div>
          );
        })}
      </div>

      {(clientsHasMore || !projectsComplete || !invoicesComplete) && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
          <span>
            {clientsHasMore
              ? `Statistics and search currently reflect the first ${hydratedClients.length} loaded customer records. More customers exist in the database.`
              : 'Customer directory is fully loaded, '}
            {!projectsComplete ? ' Project counts reflect a partial loaded subset.' : ''}
            {!invoicesComplete ? ' Invoice balances reflect a partial scanned subset of projects.' : ''}
          </span>
          {clientsHasMore && onLoadMoreClients && (
            <button
              type="button"
              disabled={loadingMoreClients}
              onClick={() => void onLoadMoreClients()}
              className="px-3 py-1 rounded-lg border border-amber-600/40 dark:border-amber-400/40 font-semibold hover:bg-amber-500/15 cursor-pointer disabled:opacity-60"
            >
              {loadingMoreClients ? 'Loading...' : 'Load more customers'}
            </button>
          )}
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="relative md:col-span-5">
            <Search className="w-4 h-4 text-[#475569] dark:text-[#AABBC7] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, email, or phone..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg focus:outline-none focus:border-[#008975] dark:focus:border-[#00F6C5]"
            />
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Filter by customer type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'All' | CustomerType)}
              className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            >
              <option value="All">All types</option>
              {CUSTOMER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Filter by customer status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | CustomerStatus)}
              className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            >
              <option value="All">All statuses</option>
              {CUSTOMER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Filter by registration date"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DatePreset)}
              className="w-full px-3 py-2 text-xs bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            >
              <option value="all">All registration dates</option>
              <option value="7d">Registered last 7 days</option>
              <option value="30d">Registered last 30 days</option>
              <option value="90d">Registered last 90 days</option>
              <option value="custom">Custom date range</option>
            </select>
          </div>
        </div>
        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
            <label className="inline-flex items-center gap-2 text-[#475569] dark:text-[#AABBC7]">
              From
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-2.5 py-1.5 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-[#475569] dark:text-[#AABBC7]">
              To
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-2.5 py-1.5 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
              />
            </label>
          </div>
        )}
      </div>

      {/* Desktop Directory Table */}
      <div className="hidden lg:block bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F7FA]/80 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-3 px-4"><SortHeader label="Customer" sort="name" /></th>
                <th className="py-3 px-3"><SortHeader label="ID" sort="code" /></th>
                <th className="py-3 px-3">Contact</th>
                <th className="py-3 px-3"><SortHeader label="Type" sort="type" /></th>
                <th className="py-3 px-3"><SortHeader label="Projects" sort="projects" /></th>
                <th className="py-3 px-3"><SortHeader label="Invoiced" sort="invoiced" /></th>
                <th className="py-3 px-3"><SortHeader label="Balance" sort="balance" /></th>
                <th className="py-3 px-3"><SortHeader label="Registered" sort="registered" /></th>
                <th className="py-3 px-3"><SortHeader label="Status" sort="status" /></th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 px-4 text-center text-[#475569] dark:text-[#AABBC7]">
                    No matching customers found.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((c) => {
                  const s = summariesById.get(c.id);
                  return (
                    <tr key={c.id} className="hover:bg-[#E7F1F3]/40 dark:hover:bg-[#16404A]/35">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClientId(c.id);
                            setProfileTab('overview');
                          }}
                          className="text-left cursor-pointer group"
                        >
                          <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] group-hover:text-[#008975] dark:group-hover:text-[#00F6C5]">
                            {c.fullName}
                          </p>
                          {c.businessName && (
                            <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
                              {c.businessName}
                            </p>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-[#008975] dark:text-[#00BFA5] whitespace-nowrap">
                        {deriveDisplayCustomerCode(c)}
                      </td>
                      <td className="py-3 px-3 text-[#475569] dark:text-[#AABBC7]">
                        <p>{c.email}</p>
                        {c.phone && <p className="tabular-nums">{c.phone}</p>}
                      </td>
                      <td className="py-3 px-3 text-[#091929] dark:text-[#F4F7FA]">
                        {c.customerType || 'Individual'}
                      </td>
                      <td className="py-3 px-3 text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                        {s?.projectCount || 0}
                      </td>
                      <td className="py-3 px-3 text-[#091929] dark:text-[#F4F7FA] tabular-nums whitespace-nowrap">
                        {formatKes(s?.totalInvoicedKes || 0)}
                      </td>
                      <td
                        className={`py-3 px-3 tabular-nums whitespace-nowrap font-medium ${
                          (s?.outstandingBalanceKes || 0) > 0
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-[#475569] dark:text-[#AABBC7]'
                        }`}
                      >
                        {formatKes(s?.outstandingBalanceKes || 0)}
                      </td>
                      <td className="py-3 px-3 text-[#475569] dark:text-[#AABBC7] whitespace-nowrap">
                        {formatDate(c.registeredDate || c.createdAt)}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold border rounded whitespace-nowrap ${STATUS_BADGE_CLASSES[c.status || 'Active']}`}
                        >
                          {c.status || 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClientId(c.id);
                            setProfileTab('overview');
                          }}
                          className="font-semibold text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                        >
                          Profile
                        </button>
                        {canManageCustomers && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(c)}
                              className="text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              className="text-red-700 dark:text-red-300 hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Responsive Mobile & Tablet Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 lg:hidden">
        {paginatedRows.length === 0 ? (
          <div className="md:col-span-2 bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-8 text-center text-xs text-[#475569] dark:text-[#AABBC7]">
            No matching customers found.
          </div>
        ) : (
          paginatedRows.map((c) => {
            const s = summariesById.get(c.id);
            return (
              <div
                key={c.id}
                className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">
                      {c.fullName}
                    </p>
                    <p className="text-[11px] font-mono text-[#008975] dark:text-[#00BFA5]">
                      {deriveDisplayCustomerCode(c)} · {c.customerType || 'Individual'}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold border rounded shrink-0 ${STATUS_BADGE_CLASSES[c.status || 'Active']}`}
                  >
                    {c.status || 'Active'}
                  </span>
                </div>
                <div className="text-xs text-[#475569] dark:text-[#AABBC7] space-y-0.5">
                  <p className="truncate">{c.email}</p>
                  {c.phone && <p className="tabular-nums">{c.phone}</p>}
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] pt-2 border-t border-[#DCE5EE] dark:border-[#16404A]">
                  <div>
                    <p className="text-[#475569] dark:text-[#AABBC7]">Projects</p>
                    <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                      {s?.projectCount || 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#475569] dark:text-[#AABBC7]">Invoiced</p>
                    <p className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                      {formatKes(s?.totalInvoicedKes || 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#475569] dark:text-[#AABBC7]">Balance</p>
                    <p className="font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                      {formatKes(s?.outstandingBalanceKes || 0)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-3 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClientId(c.id);
                      setProfileTab('overview');
                    }}
                    className="font-semibold text-[#008975] dark:text-[#00F6C5] cursor-pointer"
                  >
                    View Profile
                  </button>
                  {canManageCustomers && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        className="text-[#475569] dark:text-[#AABBC7] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(c)}
                        className="text-red-700 dark:text-red-300 cursor-pointer"
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {filteredAndSorted.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#475569] dark:text-[#AABBC7]">
          <span>
            Showing {(safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filteredAndSorted.length)} of {filteredAndSorted.length}{' '}
            customers
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <span className="tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {modalNode}
      {deleteDialogNode}
    </div>
  );
}
