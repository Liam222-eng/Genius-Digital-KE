import React, { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  CYBER_REQUEST_STATUSES,
  DEFAULT_PORTAL_VISIBILITY,
  HANDOFF_STATUSES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_RECORD_STATUSES,
  SERVICE_CATEGORIES,
  type AnalyticsEventRecord,
  type AuditLogRecord,
  type ChatHandoffRecord,
  type ClientRecord,
  type CrossProjectFileItem,
  type CrossProjectInvoiceItem,
  type CrossProjectMessageItem,
  type CrossProjectPaymentItem,
  type CyberRequestStatus,
  type CyberServiceRequestRecord,
  type EnquiryRecord,
  type HandoffStatus,
  type InvoicePaymentStatus,
  type PaymentMethod,
  type PaymentRecordStatus,
  type PortalProjectRecord,
  type PortalVisibilityConfig,
  type QuoteRecord,
  type SiteSettings,
} from '../../types/models';
import {
  adminSendPortalMessage,
  createClientRecord,
  createPortalProject,
  deleteClientRecord,
  deletePortalFile,
  markClientMessageRead,
  recordVerifiedPortalPayment,
  regeneratePortalAccessLink,
  revokePortalAccessLink,
  togglePortalFileApproval,
  updateClientRecord,
  updateInvoiceStatus,
  updatePortalVisibility,
} from '../../lib/portalRepository';
import {
  deleteCyberRequest,
  updateCyberRequest,
  updateHandoffStatus,
} from '../../lib/repository';
import {
  buildWhatsAppUrl,
  formatDate,
  formatDateTime,
  formatKes,
} from '../../lib/format';
import { downloadInvoicePdf } from '../../lib/pdf';
import { formatFileSize } from '../../lib/portalToken';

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

const VISIBILITY_LABELS: Array<{ key: keyof PortalVisibilityConfig; label: string }> = [
  { key: 'showDescription', label: 'Project Description' },
  { key: 'showProgress', label: 'Progress Bar' },
  { key: 'showTimeline', label: 'Milestones Timeline' },
  { key: 'showUpdates', label: 'Latest Updates' },
  { key: 'showQuotations', label: 'Quotations' },
  { key: 'showInvoices', label: 'Invoices' },
  { key: 'showPayments', label: 'Payment History' },
  { key: 'showFiles', label: 'Approved Files' },
  { key: 'showMessages', label: 'Messages' },
];

// =========================================================================
// 1. OVERVIEW PANEL (10 Real DB KPIs + Live Charts + Recent Activities)
// =========================================================================

export function AdminOverviewPanel({
  clients,
  enquiries,
  quotes,
  projects,
  invoices,
  payments,
  cyberRequests,
  auditLogs,
  publishedServicesCount = 0,
  websiteVisits30d = 0,
  unreadClientMessages = 0,
  settingsExists,
  seeding,
  onSeed,
  onJumpTab,
}: {
  clients: ClientRecord[];
  enquiries: EnquiryRecord[];
  quotes: QuoteRecord[];
  projects: PortalProjectRecord[];
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  cyberRequests: CyberServiceRequestRecord[];
  auditLogs: AuditLogRecord[];
  publishedServicesCount?: number;
  websiteVisits30d?: number;
  unreadClientMessages?: number;
  settingsExists: boolean;
  seeding: boolean;
  onSeed: () => Promise<void>;
  onJumpTab: (tab: string) => void;
}) {
  const newEnquiries = enquiries.filter((e) => e.status === 'New').length;
  const newQuotes = quotes.filter((q) => q.status === 'New').length;
  const pendingQuotes = quotes.filter((q) => ['New', 'Reviewing', 'Quote Prepared', 'Sent to Customer'].includes(q.status)).length;
  const approvedQuotes = quotes.filter((q) => q.status === 'Accepted').length;
  const activeProjects = projects.filter((p) => p.status !== 'Completed').length;
  const completedProjects = projects.filter((p) => p.status === 'Completed').length;
  const activeInvoices = invoices.filter((x) => !['Draft', 'Void', 'Cancelled'].includes(x.invoice.paymentStatus));
  const unpaidInvoicesCount = activeInvoices.filter((x) => ['Unpaid', 'Partially Paid', 'Overdue'].includes(x.invoice.paymentStatus)).length;
  const overdueInvoicesCount = activeInvoices.filter((x) => x.invoice.paymentStatus === 'Overdue').length;
  const outstandingBalanceKes = activeInvoices.reduce((sum, x) => sum + (x.invoice.balanceKes || 0), 0);
  const paymentsReceivedKes = payments
    .filter((p) => p.payment.status === 'Verified')
    .reduce((sum, p) => sum + (p.payment.amountKes || 0), 0);
  const openCyberCount = cyberRequests.filter((r) => !['Completed', 'Cancelled'].includes(r.status)).length;

  const kpis = [
    { label: 'Published Services', value: String(publishedServicesCount), tab: 'services' },
    { label: 'Website Visits (30d)', value: String(websiteVisits30d), tab: 'analytics' },
    { label: 'Total Customers', value: String(clients.length), tab: 'customers' },
    { label: 'New Enquiries', value: String(newEnquiries), tab: 'enquiries' },
    { label: 'Pending Quotations', value: String(pendingQuotes), tab: 'quotes' },
    { label: 'Approved Quotations', value: String(approvedQuotes), tab: 'quotes' },
    { label: 'Active Projects', value: String(activeProjects), tab: 'projects' },
    { label: 'Completed Projects', value: String(completedProjects), tab: 'projects' },
    { label: 'Unpaid Invoices', value: String(unpaidInvoicesCount), tab: 'invoices' },
    { label: 'Outstanding Balances', value: formatKes(outstandingBalanceKes), tab: 'invoices' },
    { label: 'Payments Received', value: formatKes(paymentsReceivedKes), tab: 'payments' },
    { label: 'Cyber Requests Open', value: String(openCyberCount), tab: 'cyber' },
  ];

  const notifications = [
    newQuotes > 0 ? { label: `${newQuotes} new quotation request${newQuotes === 1 ? '' : 's'} awaiting review`, tab: 'quotes', tone: 'mint' } : null,
    newEnquiries > 0 ? { label: `${newEnquiries} new contact enquir${newEnquiries === 1 ? 'y' : 'ies'} waiting for response`, tab: 'enquiries', tone: 'mint' } : null,
    unreadClientMessages > 0 ? { label: `${unreadClientMessages} unread client portal message${unreadClientMessages === 1 ? '' : 's'}`, tab: 'messages', tone: 'mint' } : null,
    openCyberCount > 0 ? { label: `${openCyberCount} open cyber/government service request${openCyberCount === 1 ? '' : 's'}`, tab: 'cyber', tone: 'neutral' } : null,
    overdueInvoicesCount > 0 ? { label: `${overdueInvoicesCount} overdue invoice${overdueInvoicesCount === 1 ? '' : 's'} requiring follow-up`, tab: 'invoices', tone: 'warn' } : null,
  ].filter((x): x is { label: string; tab: string; tone: string } => Boolean(x));

  const statusBars = [
    { label: 'Quotes', count: quotes.length },
    { label: 'Enquiries', count: enquiries.length },
    { label: 'Projects', count: projects.length },
    { label: 'Invoices', count: invoices.length },
    { label: 'Cyber', count: cyberRequests.length },
  ];
  const maxBar = Math.max(1, ...statusBars.map((b) => b.count));

  return (
    <div className="space-y-6">
      {!settingsExists && (
        <div className="bg-[#0F2532] border border-[#00F6C5]/40 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#F4F7FA]">
              Publish Starter 44-Service Catalogue to Firestore
            </p>
            <p className="text-xs text-[#AABBC7]">
              Review, edit, or publish the 4 official service divisions, sample portfolio previews, FAQs, and hero copy into your live database.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onJumpTab('starter')}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#00F6C5]/60 bg-[#091929] text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] transition-colors cursor-pointer whitespace-nowrap"
            >
              Add, Manage &amp; Edit
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onSeed()}
              className="px-4 py-2 text-xs gd-btn-primary cursor-pointer whitespace-nowrap"
            >
              {seeding ? 'Publishing...' : 'Publish Starter Content'}
            </button>
          </div>
        </div>
      )}

      {/* Important Notifications */}
      <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#F4F7FA] inline-flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#00F6C5]" />
            Important Notifications
          </h2>
          <span className="text-[11px] text-[#AABBC7]">
            {notifications.length === 0 ? 'All caught up' : `${notifications.length} action item${notifications.length === 1 ? '' : 's'}`}
          </span>
        </div>
        {notifications.length === 0 ? (
          <p className="text-xs text-[#AABBC7]">No urgent alerts right now. New quotes, enquiries, messages, and overdue invoices appear here automatically.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {notifications.map((n) => (
              <button
                key={n.label}
                type="button"
                onClick={() => onJumpTab(n.tab)}
                className={`text-left rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  n.tone === 'warn'
                    ? 'border-amber-500/40 bg-amber-950/30 text-amber-200 hover:border-amber-400'
                    : n.tone === 'mint'
                    ? 'border-[#00BFA5]/50 bg-[#091929] text-[#00F6C5] hover:border-[#00F6C5]'
                    : 'border-[#16404A] bg-[#091929] text-[#F4F7FA] hover:border-[#00BFA5]/60'
                }`}
              >
                {n.label} →
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 12 Real KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onJumpTab(kpi.tab)}
            className="text-left bg-[#0F2532] border border-[#16404A] hover:border-[#00F6C5]/60 rounded-2xl p-4 space-y-2 transition-colors cursor-pointer"
          >
            <p className="text-xs text-[#AABBC7]">{kpi.label}</p>
            <p className="text-xl font-semibold text-[#F4F7FA] tabular-nums">{kpi.value}</p>
          </button>
        ))}
      </div>

      {/* Charts & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#F4F7FA]">Live Records Overview</h2>
            <span className="text-xs text-[#AABBC7]">Real database counts</span>
          </div>
          <div className="space-y-3 pt-2">
            {statusBars.map((bar) => (
              <div key={bar.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#AABBC7]">{bar.label}</span>
                  <span className="font-semibold text-[#F4F7FA] tabular-nums">{bar.count}</span>
                </div>
                <div className="h-2.5 rounded-full bg-[#091929] border border-[#16404A] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#00F6C5] transition-all duration-500"
                    style={{ width: `${Math.max(bar.count > 0 ? 6 : 0, (bar.count / maxBar) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#F4F7FA]">Recent Activity</h2>
            <button
              type="button"
              onClick={() => onJumpTab('settings')}
              className="text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
            >
              Audit log
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#AABBC7] py-6 text-center">No administrative actions recorded yet.</p>
          ) : (
            <ul className="divide-y divide-[#16404A] max-h-60 overflow-y-auto">
              {auditLogs.slice(0, 8).map((log) => (
                <li key={log.id} className="py-2.5 space-y-0.5">
                  <p className="text-xs text-[#F4F7FA]">{log.summary}</p>
                  <p className="text-[11px] text-[#AABBC7]">
                    {log.actorEmail} · {formatDateTime(log.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 2. CUSTOMERS PANEL (CRUD + Full History + Create Private Link)
// =========================================================================

export function AdminCustomersPanel({
  clients,
  enquiries,
  quotes,
  projects,
  invoices,
  files,
  onReload,
  onNotify,
  onProjectCreated,
}: {
  clients: ClientRecord[];
  enquiries: EnquiryRecord[];
  quotes: QuoteRecord[];
  projects: PortalProjectRecord[];
  invoices: CrossProjectInvoiceItem[];
  files: CrossProjectFileItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onProjectCreated: (projectRef: string, url: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Partial<ClientRecord> | null>(null);
  const [selectedClient, setSelectedClient] = useState<ClientRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => `${c.fullName} ${c.businessName || ''} ${c.email} ${c.phone || ''}`.toLowerCase().includes(q));
  }, [clients, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.fullName?.trim() || !editing?.email?.trim()) return;
    setSaving(true);
    try {
      if (editing.id) {
        await updateClientRecord(editing.id, {
          fullName: editing.fullName,
          businessName: editing.businessName,
          email: editing.email,
          phone: editing.phone,
          notes: editing.notes,
        });
        onNotify(`Updated customer "${editing.fullName}".`);
      } else {
        await createClientRecord({
          fullName: editing.fullName,
          businessName: editing.businessName,
          email: editing.email,
          phone: editing.phone,
          notes: editing.notes,
        });
        onNotify(`Added customer "${editing.fullName}".`);
      }
      setEditing(null);
      await onReload();
    } catch {
      onNotify('Could not save customer record.');
    } finally {
      setSaving(false);
    }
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
    } catch {
      onNotify('Could not create private project access link.');
    }
  };

  const history = useMemo(() => {
    if (!selectedClient) return null;
    const email = selectedClient.email.toLowerCase();
    const clientProjects = projects.filter((p) => p.clientId === selectedClient.id || (p.clientEmail || '').toLowerCase() === email);
    const projectIds = new Set(clientProjects.map((p) => p.id));
    return {
      enquiries: enquiries.filter((e) => e.email.toLowerCase() === email),
      quotes: quotes.filter((q) => q.email.toLowerCase() === email),
      projects: clientProjects,
      invoices: invoices.filter((i) => projectIds.has(i.projectId)),
      files: files.filter((f) => projectIds.has(f.projectId)),
    };
  }, [selectedClient, enquiries, quotes, projects, invoices, files]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Customers</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            Manage customer profiles, inspect full project/billing history, and issue private portal links.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers..."
            className="px-3.5 py-2 rounded-lg bg-[#0F2532] border border-[#16404A] text-xs text-[#F4F7FA] focus:outline-none focus:border-[#00F6C5]"
          />
          <button
            type="button"
            onClick={() => setEditing({ fullName: '', businessName: '', email: '', phone: '', notes: '' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs gd-btn-primary cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        </div>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="bg-[#0F2532] border border-[#00F6C5]/40 rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">
            {editing.id ? 'Edit Customer' : 'Add New Customer'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <input
              type="text"
              required
              placeholder="Full name *"
              value={editing.fullName || ''}
              onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
              className="px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
            <input
              type="text"
              placeholder="Organisation / Business"
              value={editing.businessName || ''}
              onChange={(e) => setEditing({ ...editing, businessName: e.target.value })}
              className="px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
            <input
              type="email"
              required
              placeholder="Email address *"
              value={editing.email || ''}
              onChange={(e) => setEditing({ ...editing, email: e.target.value })}
              className="px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
            <input
              type="tel"
              placeholder="Phone / WhatsApp"
              value={editing.phone || ''}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              className="px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Private administrative notes (never shown to clients)"
            value={editing.notes || ''}
            onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
          <div className="flex items-center gap-3">
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs gd-btn-primary cursor-pointer">
              {saving ? 'Saving...' : 'Save Customer'}
            </button>
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`${selectedClient ? 'lg:col-span-7' : 'lg:col-span-12'} bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Projects</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#16404A]">
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-4 text-center text-[#AABBC7] text-xs">
                      No customers found yet. Add a customer or convert a quotation into a project.
                    </td>
                  </tr>
                ) : (
                  visible.map((c) => {
                    const prjCount = projects.filter((p) => p.clientId === c.id).length;
                    return (
                      <tr key={c.id} className="hover:bg-[#16404A]/40">
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#F4F7FA]">{c.fullName}</p>
                          {c.businessName && <p className="text-xs text-[#AABBC7]">{c.businessName}</p>}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#AABBC7]">
                          <p>{c.email}</p>
                          {c.phone && <p>{c.phone}</p>}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#F4F7FA] tabular-nums">{prjCount}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2.5">
                          <button type="button" onClick={() => setSelectedClient(c)} className="text-xs font-semibold text-[#00F6C5] cursor-pointer">
                            History
                          </button>
                          <button type="button" onClick={() => setEditing(c)} className="text-xs text-[#AABBC7] hover:text-[#F4F7FA] cursor-pointer">
                            Edit
                          </button>
                          <button type="button" onClick={() => void handleQuickPortalLink(c)} className="text-xs text-[#00BFA5] hover:text-[#00F6C5] cursor-pointer">
                            + Link
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteClientRecord(c.id, c.fullName);
                              if (selectedClient?.id === c.id) setSelectedClient(null);
                              await onReload();
                              onNotify(`Deleted customer "${c.fullName}".`);
                            }}
                            className="text-xs text-red-300 hover:text-red-200 cursor-pointer"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {selectedClient && history && (
          <div className="lg:col-span-5 bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 space-y-4 h-fit">
            <div className="flex items-start justify-between gap-2 border-b border-[#16404A] pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#F4F7FA]">{selectedClient.fullName}</h3>
                <p className="text-xs text-[#AABBC7]">{selectedClient.email}{selectedClient.phone ? ` · ${selectedClient.phone}` : ''}</p>
              </div>
              <button type="button" onClick={() => setSelectedClient(null)} className="text-xs text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer">
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-[#091929] border border-[#16404A] rounded-lg p-3">
                <p className="text-[#AABBC7]">Enquiries</p>
                <p className="text-base font-semibold text-[#F4F7FA] tabular-nums">{history.enquiries.length}</p>
              </div>
              <div className="bg-[#091929] border border-[#16404A] rounded-lg p-3">
                <p className="text-[#AABBC7]">Quotations</p>
                <p className="text-base font-semibold text-[#F4F7FA] tabular-nums">{history.quotes.length}</p>
              </div>
              <div className="bg-[#091929] border border-[#16404A] rounded-lg p-3">
                <p className="text-[#AABBC7]">Projects</p>
                <p className="text-base font-semibold text-[#F4F7FA] tabular-nums">{history.projects.length}</p>
              </div>
              <div className="bg-[#091929] border border-[#16404A] rounded-lg p-3">
                <p className="text-[#AABBC7]">Files</p>
                <p className="text-base font-semibold text-[#F4F7FA] tabular-nums">{history.files.length}</p>
              </div>
            </div>
            {history.projects.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#00F6C5]">Associated Projects</p>
                {history.projects.map((p) => (
                  <div key={p.id} className="text-xs bg-[#091929] border border-[#16404A] rounded-lg px-3 py-2 flex items-center justify-between">
                    <span className="text-[#F4F7FA] truncate">{p.title}</span>
                    <span className="text-[#00BFA5] tabular-nums shrink-0 ml-2">{p.progressPct}%</span>
                  </div>
                ))}
              </div>
            )}
            {history.invoices.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#00F6C5]">Invoices</p>
                {history.invoices.map((i) => (
                  <div key={i.invoice.id} className="text-xs bg-[#091929] border border-[#16404A] rounded-lg px-3 py-2 flex items-center justify-between">
                    <span className="text-[#F4F7FA]">{i.invoice.invoiceNumber}</span>
                    <span className="text-[#AABBC7] tabular-nums">{formatKes(i.invoice.balanceKes)} bal.</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// =========================================================================
// 3. CLIENT ACCESS LINKS PANEL (Revoke, Regenerate, Visibility Permissions)
// =========================================================================

export function AdminLinksPanel({
  projects,
  freshLinks,
  onFreshLink,
  onReload,
  onNotify,
}: {
  projects: PortalProjectRecord[];
  freshLinks: Record<string, string>;
  onFreshLink: (projectId: string, url: string) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [editingVisProject, setEditingVisProject] = useState<PortalProjectRecord | null>(null);
  const [draftVis, setDraftVis] = useState<PortalVisibilityConfig>(DEFAULT_PORTAL_VISIBILITY);
  const [busyId, setBusyId] = useState<string | null>(null);

  const openVis = (p: PortalProjectRecord) => {
    setEditingVisProject(p);
    setDraftVis({ ...DEFAULT_PORTAL_VISIBILITY, ...(p.visibility || {}) });
  };

  const handleSaveVis = async () => {
    if (!editingVisProject) return;
    setBusyId(editingVisProject.id);
    try {
      await updatePortalVisibility(editingVisProject, draftVis);
      setEditingVisProject(null);
      await onReload();
      onNotify(`Saved client visibility rules for ${editingVisProject.projectRef}.`);
    } catch {
      onNotify('Could not update portal visibility settings.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onNotify('Private access link copied to clipboard.');
    } catch {
      onNotify('Could not copy automatically—please select the URL manually.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#F4F7FA]">Client Access Links</h2>
        <p className="text-xs text-[#AABBC7] mt-0.5">
          Passwordless, unpredictable SHA-256 capability links. Revoke, regenerate, or control which sections each customer can see.
        </p>
      </div>

      {editingVisProject && (
        <div className="bg-[#0F2532] border border-[#00F6C5]/40 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-[#F4F7FA]">
              Client View Permissions · {editingVisProject.projectRef} ({editingVisProject.title})
            </h3>
            <button type="button" onClick={() => setEditingVisProject(null)} className="text-xs text-[#AABBC7] cursor-pointer">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {VISIBILITY_LABELS.map((item) => (
              <label key={item.key} className="flex items-center gap-2.5 text-xs text-[#F4F7FA] bg-[#091929] border border-[#16404A] rounded-lg px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftVis[item.key]}
                  onChange={(e) => setDraftVis({ ...draftVis, [item.key]: e.target.checked })}
                  className="accent-[#00F6C5]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
          <p className="text-[11px] text-[#AABBC7]">
            Private administrative notes are stored exclusively in the admin project record and are never shared with clients.
          </p>
          <div className="flex gap-3">
            <button type="button" disabled={busyId === editingVisProject.id} onClick={() => void handleSaveVis()} className="px-4 py-2 text-xs gd-btn-primary cursor-pointer">
              Save Permissions
            </button>
            <button type="button" onClick={() => setEditingVisProject(null)} className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Token Prefix</th>
                <th className="py-3 px-4">Link Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16404A]">
              {projects.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-[#AABBC7] text-xs">
                    No client access links yet. Create a project in Projects or Customers.
                  </td>
                </tr>
              ) : (
                projects.map((p) => {
                  const freshUrl = freshLinks[p.id];
                  return (
                    <tr key={p.id} className="hover:bg-[#16404A]/40">
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#F4F7FA]">{p.title}</p>
                        <p className="text-xs font-mono text-[#00BFA5]">{p.projectRef}</p>
                        {freshUrl && (
                          <div className="mt-1.5 flex items-center gap-2 text-[11px] bg-[#091929] border border-[#00F6C5]/40 rounded px-2 py-1 max-w-xs">
                            <span className="truncate text-[#00F6C5]">{freshUrl}</span>
                            <button type="button" onClick={() => void handleCopy(freshUrl)} className="shrink-0 text-[#F4F7FA] cursor-pointer" title="Copy">
                              <Copy className="w-3 h-3" />
                            </button>
                            <a href={freshUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 text-[#00F6C5]" title="Open">
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#AABBC7]">{p.clientName}</td>
                      <td className="py-3 px-4 text-xs font-mono text-[#AABBC7]">{p.tokenPrefix ? `${p.tokenPrefix}••••` : 'Hashed'}</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span className={p.linkStatus === 'active' ? 'text-[#00F6C5]' : 'text-red-300'}>
                          {p.linkStatus === 'active' ? 'Active' : 'Revoked'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2.5">
                        <button type="button" onClick={() => openVis(p)} className="text-xs font-semibold text-[#F4F7FA] hover:text-[#00F6C5] cursor-pointer">
                          Permissions
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={async () => {
                            setBusyId(p.id);
                            try {
                              const res = await regeneratePortalAccessLink(p);
                              onFreshLink(p.id, res.accessUrl);
                              await onReload();
                              onNotify(`Generated fresh access link for ${p.projectRef} and revoked old link.`);
                            } catch {
                              onNotify('Could not regenerate link.');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#00F6C5] cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Regenerate
                        </button>
                        {p.linkStatus === 'active' && (
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={async () => {
                              setBusyId(p.id);
                              try {
                                await revokePortalAccessLink(p);
                                await onReload();
                                onNotify(`Revoked access link for ${p.projectRef}.`);
                              } catch {
                                onNotify('Could not revoke link.');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="text-xs text-red-300 hover:text-red-200 cursor-pointer"
                          >
                            Revoke
                          </button>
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
    </div>
  );
}

// =========================================================================
// 4. INVOICES & PAYMENTS PANELS (Cross-Project, M-Pesa Ready)
// =========================================================================

export function AdminInvoicesPanel({
  invoices,
  payments,
  settings,
  onReload,
  onNotify,
  onOpenProject,
}: {
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  settings: SiteSettings;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onOpenProject: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState('All');
  const filtered = invoices.filter((i) => statusFilter === 'All' || i.invoice.paymentStatus === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Invoices</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            Track every project invoice, download official PDFs, or update invoice status. Create new invoices inside any Project workspace.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-[#0F2532] border border-[#16404A] text-[#F4F7FA]"
          >
            <option value="All">All statuses</option>
            {INVOICE_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button type="button" onClick={onOpenProject} className="px-4 py-2 text-xs gd-btn-primary cursor-pointer whitespace-nowrap">
            + Issue in Project
          </button>
        </div>
      </div>

      <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                <th className="py-3 px-4">Invoice</th>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Balance</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16404A]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-[#AABBC7] text-xs">
                    No invoices match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={`${row.projectId}-${row.invoice.id}`} className="hover:bg-[#16404A]/40">
                    <td className="py-3 px-4 font-mono text-xs text-[#00F6C5]">{row.invoice.invoiceNumber}</td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-[#F4F7FA]">{row.projectTitle}</p>
                      <p className="text-[11px] text-[#AABBC7]">{row.invoice.clientName || row.projectRef}</p>
                    </td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums text-[#F4F7FA]">{formatKes(row.invoice.totalKes)}</td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums font-semibold text-[#00F6C5]">{formatKes(row.invoice.balanceKes)}</td>
                    <td className="py-3 px-4 text-xs text-[#AABBC7]">{formatDate(row.invoice.dueDate)}</td>
                    <td className="py-3 px-4">
                      <select
                        value={row.invoice.paymentStatus}
                        onChange={async (e) => {
                          await updateInvoiceStatus(row.spaceHash, row.invoice.id, e.target.value as InvoicePaymentStatus);
                          await onReload();
                          onNotify(`Updated ${row.invoice.invoiceNumber} to ${e.target.value}.`);
                        }}
                        className="px-2 py-1 text-xs rounded bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
                      >
                        {INVOICE_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          const matchingPayments = payments
                            .filter((p) => p.projectId === row.projectId && p.payment.invoiceId === row.invoice.id)
                            .map((p) => p.payment);
                          void downloadInvoicePdf(row.invoice, matchingPayments, settings);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#00F6C5] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminPaymentsPanel({
  invoices,
  payments,
  onReload,
  onNotify,
}: {
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [selectedInvoiceKey, setSelectedInvoiceKey] = useState('');
  const [amountKes, setAmountKes] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('M-Pesa');
  const [reference, setReference] = useState('');
  const [mpesaReceipt, setMpesaReceipt] = useState('');
  const [status, setStatus] = useState<PaymentRecordStatus>('Verified');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const openInvoices = invoices.filter((i) => i.invoice.balanceKes > 0 && !['Void', 'Cancelled'].includes(i.invoice.paymentStatus));

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = openInvoices.find((i) => `${i.spaceHash}::${i.invoice.id}` === selectedInvoiceKey);
    if (!target || amountKes <= 0 || !reference.trim()) return;
    setSaving(true);
    try {
      await recordVerifiedPortalPayment(target.spaceHash, target.invoice, {
        amountKes,
        method,
        reference,
        mpesaReceiptNumber: mpesaReceipt || undefined,
        status,
        paidAt: new Date().toISOString().slice(0, 10),
        notes: notes || undefined,
      });
      setAmountKes(0);
      setReference('');
      setMpesaReceipt('');
      setNotes('');
      await onReload();
      onNotify(`Recorded ${status} payment of ${formatKes(amountKes)} for ${target.invoice.invoiceNumber}.`);
    } catch {
      onNotify('Could not record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#F4F7FA]">Payments</h2>
        <p className="text-xs text-[#AABBC7] mt-0.5">
          Record verified full or partial payments manually. M-Pesa receipt fields are ready for future Daraja API integration without claiming unverified payments.
        </p>
      </div>

      <div className="bg-[#0F2532] border border-[#00BFA5]/40 rounded-xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-4 h-4 text-[#00F6C5] shrink-0 mt-0.5" />
        <p className="text-xs text-[#AABBC7]">
          Automated M-Pesa STK Push is not active yet. Only mark a payment as <strong className="text-[#F4F7FA]">Verified</strong> after confirming funds in your account.
        </p>
      </div>

      <form onSubmit={handleRecord} className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#F4F7FA]">Record Verified or Partial Payment</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <select
            required
            value={selectedInvoiceKey}
            onChange={(e) => {
              setSelectedInvoiceKey(e.target.value);
              const hit = openInvoices.find((i) => `${i.spaceHash}::${i.invoice.id}` === e.target.value);
              if (hit) setAmountKes(hit.invoice.balanceKes);
            }}
            className="px-3 py-2 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
          >
            <option value="">Select open invoice...</option>
            {openInvoices.map((row) => (
              <option key={`${row.spaceHash}::${row.invoice.id}`} value={`${row.spaceHash}::${row.invoice.id}`}>
                {row.invoice.invoiceNumber} — {row.projectTitle} ({formatKes(row.invoice.balanceKes)} due)
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            required
            placeholder="Amount (KES)"
            value={amountKes || ''}
            onChange={(e) => setAmountKes(Number(e.target.value) || 0)}
            className="px-3 py-2 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA] tabular-nums"
          />
          <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className="px-3 py-2 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]">
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <input
            type="text"
            required
            placeholder="Transaction reference *"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
          />
          <input
            type="text"
            placeholder="M-Pesa receipt code (optional)"
            value={mpesaReceipt}
            onChange={(e) => setMpesaReceipt(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
          />
          <select value={status} onChange={(e) => setStatus(e.target.value as PaymentRecordStatus)} className="px-3 py-2 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]">
            {PAYMENT_RECORD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            placeholder="Optional note"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
          />
          <button type="submit" disabled={saving || !selectedInvoiceKey} className="px-5 py-2 text-xs gd-btn-primary disabled:opacity-50 cursor-pointer">
            {saving ? 'Recording...' : 'Record Payment'}
          </button>
        </div>
      </form>

      <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                <th className="py-3 px-4">Invoice</th>
                <th className="py-3 px-4">Method / Ref</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16404A]">
              {payments.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-xs text-[#AABBC7]">No payments recorded yet.</td></tr>
              ) : (
                payments.map((row) => (
                  <tr key={`${row.projectId}-${row.payment.id}`}>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-mono text-[#00F6C5]">{row.payment.invoiceNumber}</p>
                      <p className="text-[#AABBC7]">{row.projectTitle}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#F4F7FA]">
                      {row.payment.method} · {row.payment.reference}
                      {row.payment.mpesaReceiptNumber && <span className="text-[#00BFA5]"> ({row.payment.mpesaReceiptNumber})</span>}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-semibold tabular-nums text-[#F4F7FA]">
                      {formatKes(row.payment.amountKes)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#00F6C5]">{row.payment.status}</td>
                    <td className="py-3 px-4 text-xs text-[#AABBC7]">{row.payment.paidAt || formatDate(row.payment.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 5. FILES & DELIVERABLES PANEL
// =========================================================================

export function AdminFilesPanel({
  files,
  onReload,
  onNotify,
  onOpenProject,
}: {
  files: CrossProjectFileItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onOpenProject: () => void;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Files and Deliverables</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            Review deliverables across all client projects and control which items clients can download.
          </p>
        </div>
        <button type="button" onClick={onOpenProject} className="px-4 py-2 text-xs gd-btn-primary cursor-pointer">
          + Upload in Project
        </button>
      </div>

      <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                <th className="py-3 px-4">File</th>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Client Access</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16404A]">
              {files.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-xs text-[#AABBC7]">No project files uploaded yet.</td></tr>
              ) : (
                files.map((row) => (
                  <tr key={`${row.projectId}-${row.file.id}`}>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-[#F4F7FA]">{row.file.title}</p>
                      <p className="text-[#AABBC7]">{row.file.fileName}{row.file.sizeBytes ? ` · ${formatFileSize(row.file.sizeBytes)}` : ''}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#AABBC7]">{row.projectTitle}</td>
                    <td className="py-3 px-4 text-xs text-[#00BFA5]">{row.file.category}</td>
                    <td className="py-3 px-4 text-xs">
                      <button
                        type="button"
                        onClick={async () => {
                          await togglePortalFileApproval(row.spaceHash, row.file.id, !row.file.approvedForClient);
                          await onReload();
                          onNotify(`${row.file.title} ${!row.file.approvedForClient ? 'approved for client' : 'hidden from client'}.`);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer text-[#00F6C5]"
                      >
                        {row.file.approvedForClient ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#AABBC7]" />}
                        {row.file.approvedForClient ? 'Visible' : 'Hidden'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      {row.file.externalUrl && (
                        <a href={row.file.externalUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-[#00F6C5] hover:underline">
                          Open
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await deletePortalFile(row.spaceHash, row.file);
                          await onReload();
                          onNotify(`Deleted "${row.file.title}".`);
                        }}
                        className="text-xs text-red-300 hover:text-red-200 cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 6. UNIFIED MESSAGES PANEL (Client Portal Messages + Chatbot Handoffs)
// =========================================================================

export function AdminMessagesPanel({
  messages,
  handoffs,
  onReload,
  onNotify,
}: {
  messages: CrossProjectMessageItem[];
  handoffs: ChatHandoffRecord[];
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [replyTarget, setReplyTarget] = useState<CrossProjectMessageItem | null>(null);
  const [replyText, setReplyText] = useState('');

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget || !replyText.trim()) return;
    await adminSendPortalMessage(replyTarget.spaceHash, 'Genius Digital Team', 'message', replyText);
    await markClientMessageRead(replyTarget.spaceHash, replyTarget.message.id);
    setReplyText('');
    setReplyTarget(null);
    await onReload();
    onNotify('Reply posted to client project portal.');
  };

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Client Project Messages</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            Direct messages exchanged inside private client project links.
          </p>
        </div>

        {replyTarget && (
          <form onSubmit={handleReply} className="bg-[#0F2532] border border-[#00F6C5]/40 rounded-2xl p-4 space-y-3">
            <p className="text-xs text-[#00F6C5]">Replying to {replyTarget.clientName} ({replyTarget.projectRef})</p>
            <textarea rows={2} required value={replyText} onChange={(e) => setReplyText(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]" />
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-1.5 text-xs gd-btn-primary cursor-pointer">Send Reply</button>
              <button type="button" onClick={() => setReplyTarget(null)} className="px-4 py-1.5 text-xs gd-btn-secondary cursor-pointer">Cancel</button>
            </div>
          </form>
        )}

        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl divide-y divide-[#16404A]">
          {messages.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#AABBC7]">No project messages yet.</p>
          ) : (
            messages.slice(0, 40).map((row) => (
              <div key={`${row.projectId}-${row.message.id}`} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#AABBC7]">
                    <strong className="text-[#F4F7FA]">{row.message.senderName}</strong> · {row.projectTitle} ({row.message.sender}) · {formatDateTime(row.message.createdAt)}
                  </p>
                  <p className="text-sm text-[#F4F7FA]/90 leading-relaxed">{row.message.body}</p>
                </div>
                {row.message.sender === 'client' && (
                  <button type="button" onClick={() => setReplyTarget(row)} className="text-xs font-semibold text-[#00F6C5] shrink-0 cursor-pointer">
                    Reply
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-[#F4F7FA]">Chatbot Handoffs ({handoffs.length})</h3>
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl divide-y divide-[#16404A]">
          {handoffs.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#AABBC7]">No assistant handoff messages captured.</p>
          ) : (
            handoffs.map((h) => (
              <div key={h.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#AABBC7]">
                    <strong className="text-[#F4F7FA]">{h.visitorName || 'Website Visitor'}</strong>
                    {h.visitorContact ? ` · ${h.visitorContact}` : ''} · {formatDateTime(h.createdAt)}
                  </p>
                  <p className="text-sm text-[#F4F7FA]">{h.question}</p>
                </div>
                <select
                  value={h.status}
                  onChange={async (e) => {
                    await updateHandoffStatus(h.id, e.target.value as HandoffStatus);
                    await onReload();
                    onNotify(`Updated handoff status to ${e.target.value}.`);
                  }}
                  className="px-2.5 py-1.5 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA] shrink-0"
                >
                  {HANDOFF_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 7. CYBER SERVICE REQUESTS PANEL (Dedicated Assistance Queue)
// =========================================================================

export function AdminCyberRequestsPanel({
  requests,
  settings,
  onReload,
  onNotify,
  onEditCyberServices,
}: {
  requests: CyberServiceRequestRecord[];
  settings: SiteSettings;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onEditCyberServices?: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState('All');
  const [editing, setEditing] = useState<CyberServiceRequestRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const visible = requests.filter((r) => statusFilter === 'All' || r.status === statusFilter);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await updateCyberRequest(editing.id, editing.referenceId, {
        status: editing.status,
        serviceFeeKes: editing.serviceFeeKes,
        clientStatusNote: editing.clientStatusNote || '',
        adminNotes: editing.adminNotes || '',
      });
      setEditing(null);
      await onReload();
      onNotify(`Updated cyber request ${editing.referenceId}.`);
    } catch {
      onNotify('Could not update cyber service request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Cyber Service Requests</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            Track online application assistance requests with minimal personal data handling.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onEditCyberServices && (
            <button
              type="button"
              onClick={onEditCyberServices}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#00F6C5]/60 bg-[#0F2532] text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] transition-colors cursor-pointer"
            >
              Edit Cyber Services &amp; Fees
            </button>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-[#0F2532] border border-[#16404A] text-[#F4F7FA]"
          >
            <option value="All">All statuses</option>
            {CYBER_REQUEST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="bg-[#0F2532] border border-[#00F6C5]/40 rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F4F7FA]">{editing.serviceTitle} · {editing.referenceId}</h3>
              <p className="text-xs text-[#AABBC7]">{editing.customerName} · {editing.phone} · {editing.email}</p>
            </div>
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-[#AABBC7] cursor-pointer">Close</button>
          </div>
          <p className="text-xs text-[#F4F7FA]/90 bg-[#091929] border border-[#16404A] rounded-lg p-3">{editing.requestDetails}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block space-y-1">
              <span className="text-xs text-[#AABBC7]">Status</span>
              <select
                value={editing.status}
                onChange={(e) => setEditing({ ...editing, status: e.target.value as CyberRequestStatus })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
              >
                {CYBER_REQUEST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#AABBC7]">Assistance Fee (KES)</span>
              <input
                type="number"
                min={0}
                value={editing.serviceFeeKes}
                onChange={(e) => setEditing({ ...editing, serviceFeeKes: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA] tabular-nums"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-[#AABBC7]">Progress message for customer (WhatsApp / email copy)</span>
            <textarea
              rows={2}
              value={editing.clientStatusNote || ''}
              onChange={(e) => setEditing({ ...editing, clientStatusNote: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#AABBC7]">Internal admin notes (private)</span>
            <textarea
              rows={2}
              value={editing.adminNotes || ''}
              onChange={(e) => setEditing({ ...editing, adminNotes: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs gd-btn-primary cursor-pointer">
              {saving ? 'Saving...' : 'Save Request Update'}
            </button>
            <a
              href={buildWhatsAppUrl(
                editing.phone.replace(/[^0-9]/g, '') || settings.whatsappDigits,
                `Hello ${editing.customerName}, update on your Genius Digital assistance request ${editing.referenceId} (${editing.serviceTitle}): Status is "${editing.status}". ${editing.clientStatusNote || ''}`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 text-xs gd-btn-secondary"
            >
              Notify via WhatsApp
            </a>
          </div>
        </form>
      )}

      <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4 text-right">Fee</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16404A]">
              {visible.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-xs text-[#AABBC7]">No cyber service requests yet.</td></tr>
              ) : (
                visible.map((r) => (
                  <tr key={r.id} className="hover:bg-[#16404A]/40">
                    <td className="py-3 px-4 font-mono text-xs text-[#00F6C5]">{r.referenceId}</td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-[#F4F7FA]">{r.customerName}</p>
                      <p className="text-[#AABBC7]">{r.phone}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#F4F7FA]">{r.serviceTitle}</td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums text-[#F4F7FA]">{formatKes(r.serviceFeeKes)}</td>
                    <td className="py-3 px-4 text-xs text-[#00BFA5]">{r.status}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button type="button" onClick={() => setEditing(r)} className="text-xs font-semibold text-[#00F6C5] cursor-pointer">
                        Manage
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCyberRequest(r.id, r.referenceId);
                          await onReload();
                          onNotify(`Deleted cyber request ${r.referenceId}.`);
                        }}
                        className="text-xs text-red-300 hover:text-red-200 cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 8. ANALYTICS & REPORTS PANEL (Real DB Charts + CSV Exports)
// =========================================================================

export function AdminAnalyticsPanel({
  clients,
  enquiries,
  quotes,
  projects,
  invoices,
  payments,
  cyberRequests,
  analyticsEvents = [],
}: {
  clients: ClientRecord[];
  enquiries: EnquiryRecord[];
  quotes: QuoteRecord[];
  projects: PortalProjectRecord[];
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  cyberRequests: CyberServiceRequestRecord[];
  analyticsEvents?: AnalyticsEventRecord[];
}) {
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);

  const cutoffDateKey = useMemo(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - rangeDays);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, [rangeDays]);

  const scopedEvents = useMemo(
    () => analyticsEvents.filter((e) => (e.dateKey || '') >= cutoffDateKey),
    [analyticsEvents, cutoffDateKey],
  );
  const pageViews = useMemo(() => scopedEvents.filter((e) => e.type === 'page_view'), [scopedEvents]);
  const serviceViews = useMemo(() => scopedEvents.filter((e) => e.type === 'service_view'), [scopedEvents]);
  const uniqueVisitors = useMemo(() => new Set(pageViews.map((e) => e.visitorId)).size, [pageViews]);

  const topPages = useMemo(() => {
    const map = new Map<string, number>();
    pageViews.forEach((e) => map.set(e.path || '/', (map.get(e.path || '/') || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [pageViews]);

  const topServices = useMemo(() => {
    const map = new Map<string, number>();
    serviceViews.forEach((e) => {
      const label = e.serviceTitle || e.serviceId || 'Unknown';
      map.set(label, (map.get(label) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [serviceViews]);

  const sources = useMemo(() => {
    const map = new Map<string, number>();
    pageViews.forEach((e) => map.set(e.source || 'Direct', (map.get(e.source || 'Direct') || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [pageViews]);

  const devices = useMemo(() => {
    const map = new Map<string, number>();
    pageViews.forEach((e) => map.set(e.device || 'Desktop', (map.get(e.device || 'Desktop') || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [pageViews]);

  const dailyTraffic = useMemo(() => {
    const map = new Map<string, number>();
    pageViews.forEach((e) => map.set(e.dateKey, (map.get(e.dateKey) || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-14);
  }, [pageViews]);
  const maxDaily = Math.max(1, ...dailyTraffic.map((d) => d[1]));

  const quoteValueTotal = quotes.reduce((s, q) => s + (q.totalKes || 0), 0);
  const acceptedQuotesCount = quotes.filter((q) => q.status === 'Accepted').length;
  const conversionRatePct = quotes.length > 0 ? Math.round((acceptedQuotesCount / quotes.length) * 100) : 0;
  const verifiedRevenue = payments.filter((p) => p.payment.status === 'Verified').reduce((s, p) => s + p.payment.amountKes, 0);
  const outstandingTotal = invoices.filter((i) => !['Draft', 'Void', 'Cancelled'].includes(i.invoice.paymentStatus)).reduce((s, i) => s + i.invoice.balanceKes, 0);

  const projectGroups = useMemo(() => {
    const map = new Map<string, number>();
    projects.forEach((p) => map.set(p.status, (map.get(p.status) || 0) + 1));
    return Array.from(map.entries());
  }, [projects]);

  const quoteGroups = useMemo(() => {
    const map = new Map<string, number>();
    quotes.forEach((q) => map.set(q.status, (map.get(q.status) || 0) + 1));
    return Array.from(map.entries());
  }, [quotes]);

  const enquiryGroups = useMemo(() => {
    const map = new Map<string, number>();
    enquiries.forEach((enq) => map.set(enq.status, (map.get(enq.status) || 0) + 1));
    return Array.from(map.entries());
  }, [enquiries]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Website Analytics &amp; Reports</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            100% real traffic, service views, and business conversion metrics computed from Firestore.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#16404A] bg-[#0F2532] p-0.5">
            {([
              { days: 7, label: '7 Days' },
              { days: 30, label: '30 Days' },
              { days: 90, label: '90 Days' },
            ] as const).map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setRangeDays(opt.days)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  rangeDays === opt.days ? 'bg-[#00F6C5] text-[#091929]' : 'text-[#AABBC7] hover:text-[#F4F7FA]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `genius-digital-traffic-${rangeDays}d.csv`,
                ['Date', 'Type', 'Path', 'Service', 'Source', 'Device', 'VisitorID'],
                scopedEvents.map((e) => [e.dateKey, e.type, e.path, e.serviceTitle || '', e.source, e.device, e.visitorId]),
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs gd-btn-secondary cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Traffic CSV
          </button>
          <button
            type="button"
            onClick={() => downloadCsv('genius-digital-quotes.csv', ['Reference', 'Name', 'Email', 'Status', 'Total KES'], quotes.map((q) => [q.referenceId, q.fullName, q.email, q.status, q.totalKes]))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs gd-btn-secondary cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Quotes CSV
          </button>
          <button
            type="button"
            onClick={() => downloadCsv('genius-digital-invoices.csv', ['Invoice', 'Project', 'Total KES', 'Paid KES', 'Balance KES', 'Status'], invoices.map((i) => [i.invoice.invoiceNumber, i.projectTitle, i.invoice.totalKes, i.invoice.amountPaidKes, i.invoice.balanceKes, i.invoice.paymentStatus]))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs gd-btn-secondary cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Invoices CSV
          </button>
          <button
            type="button"
            onClick={() => downloadCsv('genius-digital-customers.csv', ['Name', 'Organisation', 'Email', 'Phone'], clients.map((c) => [c.fullName, c.businessName || '', c.email, c.phone || '']))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs gd-btn-secondary cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Customers CSV
          </button>
        </div>
      </div>

      {/* Real Traffic & Conversion KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#AABBC7]">Total Visits ({rangeDays}d)</p>
          <p className="text-2xl font-semibold text-[#00F6C5] tabular-nums">{pageViews.length}</p>
        </div>
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#AABBC7]">Unique Visitors</p>
          <p className="text-2xl font-semibold text-[#F4F7FA] tabular-nums">{uniqueVisitors}</p>
        </div>
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#AABBC7]">Quote Conversion</p>
          <p className="text-2xl font-semibold text-[#00F6C5] tabular-nums">{conversionRatePct}%</p>
        </div>
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#AABBC7]">Total Quote Value</p>
          <p className="text-lg font-semibold text-[#F4F7FA] tabular-nums">{formatKes(quoteValueTotal)}</p>
        </div>
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#AABBC7]">Verified Revenue</p>
          <p className="text-lg font-semibold text-[#00F6C5] tabular-nums">{formatKes(verifiedRevenue)}</p>
        </div>
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#AABBC7]">Outstanding Invoices</p>
          <p className="text-lg font-semibold text-[#F4F7FA] tabular-nums">{formatKes(outstandingTotal)}</p>
        </div>
      </div>

      {/* Daily Traffic Bar Chart */}
      <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">Daily Traffic ({rangeDays} days)</h3>
          <span className="text-xs text-[#AABBC7] tabular-nums">{serviceViews.length} service detail views</span>
        </div>
        {dailyTraffic.length === 0 ? (
          <p className="text-xs text-[#AABBC7] py-6 text-center">
            No public page visits recorded in this date window yet. Real visits start appearing automatically as visitors browse the live site.
          </p>
        ) : (
          <div className="grid grid-cols-7 sm:grid-cols-14 gap-2 items-end h-36 pt-2">
            {dailyTraffic.map(([dateKey, count]) => (
              <div key={dateKey} className="flex flex-col items-center gap-1 h-full justify-end">
                <span className="text-[10px] text-[#AABBC7] tabular-nums">{count}</span>
                <div
                  className="w-full max-w-[28px] rounded-t-md bg-[#00F6C5] min-h-[4px]"
                  style={{ height: `${Math.max(6, (count / maxDaily) * 100)}%` }}
                  title={`${dateKey}: ${count} visits`}
                />
                <span className="text-[9px] text-[#AABBC7] tabular-nums">{dateKey.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Most Visited Pages, Most Viewed Services, Sources, Devices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">Most Visited Pages</h3>
          {topPages.length === 0 ? (
            <p className="text-xs text-[#AABBC7]">No page views tracked yet.</p>
          ) : (
            <div className="space-y-2">
              {topPages.map(([path, count]) => (
                <div key={path} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-mono text-[#F4F7FA]">{path}</span>
                    <span className="text-[#00F6C5] tabular-nums">{count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#00F6C5]" style={{ width: `${(count / Math.max(1, pageViews.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">Most Viewed Services</h3>
          {topServices.length === 0 ? (
            <p className="text-xs text-[#AABBC7]">No service detail views tracked yet.</p>
          ) : (
            <div className="space-y-2">
              {topServices.map(([title, count]) => (
                <div key={title} className="space-y-1">
                  <div className="flex justify-between text-xs gap-2">
                    <span className="text-[#F4F7FA] truncate">{title}</span>
                    <span className="text-[#00BFA5] tabular-nums shrink-0">{count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#00BFA5]" style={{ width: `${(count / Math.max(1, serviceViews.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">Traffic Sources</h3>
          {sources.length === 0 ? (
            <p className="text-xs text-[#AABBC7]">No source data yet.</p>
          ) : (
            <div className="space-y-2">
              {sources.map(([src, count]) => (
                <div key={src} className="flex justify-between text-xs border-b border-[#16404A]/60 pb-1.5">
                  <span className="text-[#F4F7FA]">{src}</span>
                  <span className="text-[#00F6C5] tabular-nums">
                    {count} ({Math.round((count / Math.max(1, pageViews.length)) * 100)}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">Device Categories</h3>
          {devices.length === 0 ? (
            <p className="text-xs text-[#AABBC7]">No device data yet.</p>
          ) : (
            <div className="space-y-2">
              {devices.map(([dev, count]) => (
                <div key={dev} className="flex justify-between text-xs border-b border-[#16404A]/60 pb-1.5">
                  <span className="text-[#F4F7FA]">{dev}</span>
                  <span className="text-[#00BFA5] tabular-nums">
                    {count} ({Math.round((count / Math.max(1, pageViews.length)) * 100)}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Business Pipeline Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">Quotations by Status ({quotes.length})</h3>
          {quoteGroups.length === 0 ? (
            <p className="text-xs text-[#AABBC7]">No quotations recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {quoteGroups.map(([label, count]) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs"><span className="text-[#AABBC7]">{label}</span><span className="text-[#F4F7FA] tabular-nums">{count}</span></div>
                  <div className="h-2 rounded-full bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#00F6C5]" style={{ width: `${(count / Math.max(1, quotes.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">Enquiries by Status ({enquiries.length})</h3>
          {enquiryGroups.length === 0 ? (
            <p className="text-xs text-[#AABBC7]">No enquiries recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {enquiryGroups.map(([label, count]) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs"><span className="text-[#AABBC7]">{label}</span><span className="text-[#F4F7FA] tabular-nums">{count}</span></div>
                  <div className="h-2 rounded-full bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#00F6C5]" style={{ width: `${(count / Math.max(1, enquiries.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#F4F7FA]">Projects by Status ({projects.length})</h3>
          {projectGroups.length === 0 ? (
            <p className="text-xs text-[#AABBC7]">No projects created yet.</p>
          ) : (
            <div className="space-y-2.5">
              {projectGroups.map(([label, count]) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs"><span className="text-[#AABBC7]">{label}</span><span className="text-[#F4F7FA] tabular-nums">{count}</span></div>
                  <div className="h-2 rounded-full bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#00BFA5]" style={{ width: `${(count / Math.max(1, projects.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="text-xs text-[#AABBC7]">
        Also tracked: {cyberRequests.length} cyber assistance requests · {acceptedQuotesCount} accepted of {quotes.length} quotations.
      </div>
    </div>
  );
}

// =========================================================================
// 9. WEBSITE CONTENT PANEL (Hero Copy + Featured Home Cards)
// =========================================================================

export function AdminWebsiteContentPanel({
  settings,
  onSaveSettings,
  onJumpServices,
}: {
  settings: SiteSettings;
  onSaveSettings: (next: SiteSettings) => Promise<void>;
  onJumpServices: () => void;
}) {
  const [draft, setDraft] = useState<SiteSettings>({ ...settings });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Website Content</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            Update homepage hero messaging, call-to-action labels, and brand overview without changing code.
          </p>
        </div>
        <button type="button" onClick={onJumpServices} className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer">
          Manage Featured Service Cards
        </button>
      </div>

      <form onSubmit={handleSubmit} className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Hero Eyebrow</span>
            <input
              type="text"
              value={draft.heroEyebrow || ''}
              onChange={(e) => setDraft({ ...draft, heroEyebrow: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Primary CTA Label</span>
            <input
              type="text"
              value={draft.heroPrimaryCta || ''}
              onChange={(e) => setDraft({ ...draft, heroPrimaryCta: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Hero Headline</span>
          <input
            type="text"
            value={draft.heroHeadline || ''}
            onChange={(e) => setDraft({ ...draft, heroHeadline: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Hero Description</span>
          <textarea
            rows={3}
            value={draft.heroDescription || ''}
            onChange={(e) => setDraft({ ...draft, heroDescription: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1 max-w-sm">
          <span className="text-xs font-medium text-[#F4F7FA]">Secondary CTA Label</span>
          <input
            type="text"
            value={draft.heroSecondaryCta || ''}
            onChange={(e) => setDraft({ ...draft, heroSecondaryCta: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs gd-btn-primary cursor-pointer">
          <Check className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Website Content'}
        </button>
      </form>
    </div>
  );
}
