import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Link2,
  Mail,
  MousePointerClick,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { requestDailyVisitorReport, type DailyVisitorReportResponse } from '../../lib/analytics';
import { formatFirestoreErrorMessage } from '../../lib/firebase';
import {
  CYBER_REQUEST_STATUSES,
  DEFAULT_PORTAL_VISIBILITY,
  HANDOFF_STATUSES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_RECORD_STATUSES,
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
  type LiveVisitorSnapshot,
  type PaymentMethod,
  type PaymentRecordStatus,
  type PortalProjectRecord,
  type PortalVisibilityConfig,
  type QuoteRecord,
  type SiteSettings,
} from '../../types/models';
import { TrafficTrendChart } from './AdminCharts';
import {
  adminSendPortalMessage,
  deletePortalFile,
  markClientMessageRead,
  recordVerifiedPortalPayment,
  regeneratePortalAccessLink,
  revokePortalAccessLink,
  togglePortalFileApproval,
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
// 1. OVERVIEW PANEL (MODULE 01 — delegated to AdminOverviewModule.tsx)
// =========================================================================

export { AdminOverviewPanel, type AdminOverviewPanelProps, type OverviewQuickAction } from './AdminOverviewModule';

// =========================================================================
// 2. CUSTOMERS PANEL (MODULE 02 — delegated to AdminCustomersModule.tsx)
// =========================================================================

export { AdminCustomersPanel, type AdminCustomersPanelProps } from './AdminCustomersModule';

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
        <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Client Access Links</h2>
        <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
          Passwordless, unpredictable SHA-256 capability links. Revoke, regenerate, or control which sections each customer can see.
        </p>
      </div>

      {editingVisProject && (
        <div className="bg-white dark:bg-[#0F2532] border border-[#008975]/40 dark:border-[#00F6C5]/40 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Client View Permissions · {editingVisProject.projectRef} ({editingVisProject.title})
            </h3>
            <button type="button" onClick={() => setEditingVisProject(null)} className="text-xs text-[#475569] dark:text-[#AABBC7] cursor-pointer">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {VISIBILITY_LABELS.map((item) => (
              <label key={item.key} className="flex items-center gap-2.5 text-xs text-[#091929] dark:text-[#F4F7FA] bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg px-3 py-2.5 cursor-pointer">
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
          <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">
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

      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Token Prefix</th>
                <th className="py-3 px-4">Link Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {projects.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-[#475569] dark:text-[#AABBC7] text-xs">
                    No client access links yet. Create a project in Projects or Customers.
                  </td>
                </tr>
              ) : (
                projects.map((p) => {
                  const freshUrl = freshLinks[p.id];
                  return (
                    <tr key={p.id} className="hover:bg-[#E7F1F3]/40 dark:hover:bg-[#16404A]/40">
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{p.title}</p>
                        <p className="text-xs font-mono text-[#008975] dark:text-[#00BFA5]">{p.projectRef}</p>
                        {freshUrl && (
                          <div className="mt-1.5 flex items-center gap-2 text-[11px] bg-[#F4F7FA] dark:bg-[#091929] border border-[#008975]/40 dark:border-[#00F6C5]/40 rounded px-2 py-1 max-w-xs">
                            <span className="truncate text-[#008975] dark:text-[#00F6C5]">{freshUrl}</span>
                            <button type="button" onClick={() => void handleCopy(freshUrl)} className="shrink-0 text-[#091929] dark:text-[#F4F7FA] cursor-pointer" title="Copy">
                              <Copy className="w-3 h-3" />
                            </button>
                            <a href={freshUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 text-[#008975] dark:text-[#00F6C5]" title="Open">
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#475569] dark:text-[#AABBC7]">{p.clientName}</td>
                      <td className="py-3 px-4 text-xs font-mono text-[#475569] dark:text-[#AABBC7]">{p.tokenPrefix ? `${p.tokenPrefix}••••` : 'Hashed'}</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span className={p.linkStatus === 'active' ? 'text-[#008975] dark:text-[#00F6C5]' : 'text-red-700 dark:text-red-300'}>
                          {p.linkStatus === 'active' ? 'Active' : 'Revoked'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2.5">
                        <button type="button" onClick={() => openVis(p)} className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA] hover:text-[#007564] dark:hover:text-[#00F6C5] cursor-pointer">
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
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#008975] dark:text-[#00F6C5] cursor-pointer"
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
                            className="text-xs text-red-700 dark:text-red-300 hover:text-red-200 cursor-pointer"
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
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Invoices</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            Track every project invoice, download official PDFs, or update invoice status. Create new invoices inside any Project workspace.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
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

      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-3 px-4">Invoice</th>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Balance</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-[#475569] dark:text-[#AABBC7] text-xs">
                    No invoices match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={`${row.projectId}-${row.invoice.id}`} className="hover:bg-[#E7F1F3]/40 dark:hover:bg-[#16404A]/40">
                    <td className="py-3 px-4 font-mono text-xs text-[#008975] dark:text-[#00F6C5]">{row.invoice.invoiceNumber}</td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">{row.projectTitle}</p>
                      <p className="text-[11px] text-[#475569] dark:text-[#AABBC7]">{row.invoice.clientName || row.projectRef}</p>
                    </td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums text-[#091929] dark:text-[#F4F7FA]">{formatKes(row.invoice.totalKes)}</td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums font-semibold text-[#008975] dark:text-[#00F6C5]">{formatKes(row.invoice.balanceKes)}</td>
                    <td className="py-3 px-4 text-xs text-[#475569] dark:text-[#AABBC7]">{formatDate(row.invoice.dueDate)}</td>
                    <td className="py-3 px-4">
                      <select
                        value={row.invoice.paymentStatus}
                        onChange={async (e) => {
                          await updateInvoiceStatus(row.spaceHash, row.invoice.id, e.target.value as InvoicePaymentStatus);
                          await onReload();
                          onNotify(`Updated ${row.invoice.invoiceNumber} to ${e.target.value}.`);
                        }}
                        className="px-2 py-1 text-xs rounded bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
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
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#008975] dark:text-[#00F6C5] cursor-pointer"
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
        <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Payments</h2>
        <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
          Record verified full or partial payments manually. M-Pesa receipt fields are ready for future Daraja API integration without claiming unverified payments.
        </p>
      </div>

      <div className="bg-white dark:bg-[#0F2532] border border-[#00BFA5]/40 rounded-xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-4 h-4 text-[#008975] dark:text-[#00F6C5] shrink-0 mt-0.5" />
        <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
          Automated M-Pesa STK Push is not active yet. Only mark a payment as <strong className="text-[#091929] dark:text-[#F4F7FA]">Verified</strong> after confirming funds in your account.
        </p>
      </div>

      <form onSubmit={handleRecord} className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Record Verified or Partial Payment</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <select
            required
            value={selectedInvoiceKey}
            onChange={(e) => {
              setSelectedInvoiceKey(e.target.value);
              const hit = openInvoices.find((i) => `${i.spaceHash}::${i.invoice.id}` === e.target.value);
              if (hit) setAmountKes(hit.invoice.balanceKes);
            }}
            className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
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
            className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] tabular-nums"
          />
          <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]">
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <input
            type="text"
            required
            placeholder="Transaction reference *"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
          />
          <input
            type="text"
            placeholder="M-Pesa receipt code (optional)"
            value={mpesaReceipt}
            onChange={(e) => setMpesaReceipt(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
          />
          <select value={status} onChange={(e) => setStatus(e.target.value as PaymentRecordStatus)} className="px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]">
            {PAYMENT_RECORD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            placeholder="Optional note"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
          />
          <button type="submit" disabled={saving || !selectedInvoiceKey} className="px-5 py-2 text-xs gd-btn-primary disabled:opacity-50 cursor-pointer">
            {saving ? 'Recording...' : 'Record Payment'}
          </button>
        </div>
      </form>

      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-3 px-4">Invoice</th>
                <th className="py-3 px-4">Method / Ref</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {payments.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-xs text-[#475569] dark:text-[#AABBC7]">No payments recorded yet.</td></tr>
              ) : (
                payments.map((row) => (
                  <tr key={`${row.projectId}-${row.payment.id}`}>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-mono text-[#008975] dark:text-[#00F6C5]">{row.payment.invoiceNumber}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]">{row.projectTitle}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#091929] dark:text-[#F4F7FA]">
                      {row.payment.method} · {row.payment.reference}
                      {row.payment.mpesaReceiptNumber && <span className="text-[#008975] dark:text-[#00BFA5]"> ({row.payment.mpesaReceiptNumber})</span>}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-semibold tabular-nums text-[#091929] dark:text-[#F4F7FA]">
                      {formatKes(row.payment.amountKes)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#008975] dark:text-[#00F6C5]">{row.payment.status}</td>
                    <td className="py-3 px-4 text-xs text-[#475569] dark:text-[#AABBC7]">{row.payment.paidAt || formatDate(row.payment.createdAt)}</td>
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
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Files and Deliverables</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            Review deliverables across all client projects and control which items clients can download.
          </p>
        </div>
        <button type="button" onClick={onOpenProject} className="px-4 py-2 text-xs gd-btn-primary cursor-pointer">
          + Upload in Project
        </button>
      </div>

      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-3 px-4">File</th>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Client Access</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {files.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-xs text-[#475569] dark:text-[#AABBC7]">No project files uploaded yet.</td></tr>
              ) : (
                files.map((row) => (
                  <tr key={`${row.projectId}-${row.file.id}`}>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{row.file.title}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]">{row.file.fileName}{row.file.sizeBytes ? ` · ${formatFileSize(row.file.sizeBytes)}` : ''}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569] dark:text-[#AABBC7]">{row.projectTitle}</td>
                    <td className="py-3 px-4 text-xs text-[#008975] dark:text-[#00BFA5]">{row.file.category}</td>
                    <td className="py-3 px-4 text-xs">
                      <button
                        type="button"
                        onClick={async () => {
                          await togglePortalFileApproval(row.spaceHash, row.file.id, !row.file.approvedForClient);
                          await onReload();
                          onNotify(`${row.file.title} ${!row.file.approvedForClient ? 'approved for client' : 'hidden from client'}.`);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer text-[#008975] dark:text-[#00F6C5]"
                      >
                        {row.file.approvedForClient ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#475569] dark:text-[#AABBC7]" />}
                        {row.file.approvedForClient ? 'Visible' : 'Hidden'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      {row.file.externalUrl && (
                        <a href={row.file.externalUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-[#008975] dark:text-[#00F6C5] hover:underline">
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
                        className="text-xs text-red-700 dark:text-red-300 hover:text-red-200 cursor-pointer"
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
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Client Project Messages</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            Direct messages exchanged inside private client project links.
          </p>
        </div>

        {replyTarget && (
          <form onSubmit={handleReply} className="bg-white dark:bg-[#0F2532] border border-[#008975]/40 dark:border-[#00F6C5]/40 rounded-2xl p-4 space-y-3">
            <p className="text-xs text-[#008975] dark:text-[#00F6C5]">Replying to {replyTarget.clientName} ({replyTarget.projectRef})</p>
            <textarea rows={2} required value={replyText} onChange={(e) => setReplyText(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]" />
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-1.5 text-xs gd-btn-primary cursor-pointer">Send Reply</button>
              <button type="button" onClick={() => setReplyTarget(null)} className="px-4 py-1.5 text-xs gd-btn-secondary cursor-pointer">Cancel</button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
          {messages.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#475569] dark:text-[#AABBC7]">No project messages yet.</p>
          ) : (
            messages.slice(0, 40).map((row) => (
              <div key={`${row.projectId}-${row.message.id}`} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                    <strong className="text-[#091929] dark:text-[#F4F7FA]">{row.message.senderName}</strong> · {row.projectTitle} ({row.message.sender}) · {formatDateTime(row.message.createdAt)}
                  </p>
                  <p className="text-sm text-[#091929] dark:text-[#F4F7FA]/90 leading-relaxed">{row.message.body}</p>
                </div>
                {row.message.sender === 'client' && (
                  <button type="button" onClick={() => setReplyTarget(row)} className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5] shrink-0 cursor-pointer">
                    Reply
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-[#091929] dark:text-[#F4F7FA]">Chatbot Handoffs ({handoffs.length})</h3>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
          {handoffs.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#475569] dark:text-[#AABBC7]">No assistant handoff messages captured.</p>
          ) : (
            handoffs.map((h) => (
              <div key={h.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
                    <strong className="text-[#091929] dark:text-[#F4F7FA]">{h.visitorName || 'Website Visitor'}</strong>
                    {h.visitorContact ? ` · ${h.visitorContact}` : ''} · {formatDateTime(h.createdAt)}
                  </p>
                  <p className="text-sm text-[#091929] dark:text-[#F4F7FA]">{h.question}</p>
                </div>
                <select
                  value={h.status}
                  onChange={async (e) => {
                    await updateHandoffStatus(h.id, e.target.value as HandoffStatus);
                    await onReload();
                    onNotify(`Updated handoff status to ${e.target.value}.`);
                  }}
                  className="px-2.5 py-1.5 text-xs rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] shrink-0"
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
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Cyber Service Requests</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            Track online application assistance requests with minimal personal data handling.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onEditCyberServices && (
            <button
              type="button"
              onClick={onEditCyberServices}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#008975]/60 dark:border-[#00F6C5]/60 bg-white dark:bg-[#0F2532] text-[#008975] dark:text-[#00F6C5] hover:bg-[#00F6C5] hover:text-[#091929] transition-colors cursor-pointer"
            >
              Edit Cyber Services &amp; Fees
            </button>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
          >
            <option value="All">All statuses</option>
            {CYBER_REQUEST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="bg-white dark:bg-[#0F2532] border border-[#008975]/40 dark:border-[#00F6C5]/40 rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">{editing.serviceTitle} · {editing.referenceId}</h3>
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">{editing.customerName} · {editing.phone} · {editing.email}</p>
            </div>
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-[#475569] dark:text-[#AABBC7] cursor-pointer">Close</button>
          </div>
          <p className="text-xs text-[#091929] dark:text-[#F4F7FA]/90 bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg p-3">{editing.requestDetails}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Status</span>
              <select
                value={editing.status}
                onChange={(e) => setEditing({ ...editing, status: e.target.value as CyberRequestStatus })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
              >
                {CYBER_REQUEST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Assistance Fee (KES)</span>
              <input
                type="number"
                min={0}
                value={editing.serviceFeeKes}
                onChange={(e) => setEditing({ ...editing, serviceFeeKes: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] tabular-nums"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Progress message for customer (WhatsApp / email copy)</span>
            <textarea
              rows={2}
              value={editing.clientStatusNote || ''}
              onChange={(e) => setEditing({ ...editing, clientStatusNote: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Internal admin notes (private)</span>
            <textarea
              rows={2}
              value={editing.adminNotes || ''}
              onChange={(e) => setEditing({ ...editing, adminNotes: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA]"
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

      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F7FA]/75 dark:bg-[#091929]/75 border-b border-[#DCE5EE] dark:border-[#16404A] text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4 text-right">Fee</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5EE] dark:divide-[#16404A]">
              {visible.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-xs text-[#475569] dark:text-[#AABBC7]">No cyber service requests yet.</td></tr>
              ) : (
                visible.map((r) => (
                  <tr key={r.id} className="hover:bg-[#E7F1F3]/40 dark:hover:bg-[#16404A]/40">
                    <td className="py-3 px-4 font-mono text-xs text-[#008975] dark:text-[#00F6C5]">{r.referenceId}</td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-[#091929] dark:text-[#F4F7FA]">{r.customerName}</p>
                      <p className="text-[#475569] dark:text-[#AABBC7]">{r.phone}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#091929] dark:text-[#F4F7FA]">{r.serviceTitle}</td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums text-[#091929] dark:text-[#F4F7FA]">{formatKes(r.serviceFeeKes)}</td>
                    <td className="py-3 px-4 text-xs text-[#008975] dark:text-[#00BFA5]">{r.status}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button type="button" onClick={() => setEditing(r)} className="text-xs font-semibold text-[#008975] dark:text-[#00F6C5] cursor-pointer">
                        Manage
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCyberRequest(r.id, r.referenceId);
                          await onReload();
                          onNotify(`Deleted cyber request ${r.referenceId}.`);
                        }}
                        className="text-xs text-red-700 dark:text-red-300 hover:text-red-200 cursor-pointer"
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
  liveVisitors = null,
  analyticsStorageMode,
  emailConfigured,
  notificationRecipients = ['info@geniusdigital.co.ke', 'geniusdigitalcreatives@gmail.com'],
}: {
  clients: ClientRecord[];
  enquiries: EnquiryRecord[];
  quotes: QuoteRecord[];
  projects: PortalProjectRecord[];
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  cyberRequests: CyberServiceRequestRecord[];
  analyticsEvents?: AnalyticsEventRecord[];
  liveVisitors?: LiveVisitorSnapshot | null;
  analyticsStorageMode?: 'server_file' | 'memory_ephemeral' | 'firestore_only';
  emailConfigured?: boolean;
  notificationRecipients?: string[];
}) {
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);
  const [reportBusy, setReportBusy] = useState<'preview' | 'send' | null>(null);
  const [reportResult, setReportResult] = useState<DailyVisitorReportResponse | null>(null);
  const [reportMessage, setReportMessage] = useState('');

  const todayDateKey = useMemo(() => {
    const d = new Date();
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, []);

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
  const quoteClickEvents = useMemo(() => scopedEvents.filter((e) => e.type === 'quote_click'), [scopedEvents]);
  const whatsappClickEvents = useMemo(() => scopedEvents.filter((e) => e.type === 'whatsapp_click'), [scopedEvents]);
  const buttonClickEvents = useMemo(
    () => scopedEvents.filter((e) => e.type === 'quote_click' || e.type === 'whatsapp_click'),
    [scopedEvents],
  );
  const todayPageViews = useMemo(
    () => analyticsEvents.filter((e) => e.type === 'page_view' && e.dateKey === todayDateKey),
    [analyticsEvents, todayDateKey],
  );
  const todayUniqueVisitors = useMemo(
    () => new Set(todayPageViews.map((e) => e.visitorId)).size,
    [todayPageViews],
  );
  const uniqueVisitors = useMemo(() => new Set(pageViews.map((e) => e.visitorId)).size, [pageViews]);

  const visitorTypeCounts = useMemo(() => {
    const byVisitor = new Map<string, 'new' | 'returning'>();
    pageViews.forEach((e) => {
      const existing = byVisitor.get(e.visitorId);
      if (!existing || e.visitorType === 'returning') {
        byVisitor.set(e.visitorId, e.visitorType === 'returning' ? 'returning' : 'new');
      }
    });
    let newCount = 0;
    let returningCount = 0;
    byVisitor.forEach((v) => {
      if (v === 'returning') returningCount += 1;
      else newCount += 1;
    });
    return { newCount, returningCount };
  }, [pageViews]);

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

  const browsers = useMemo(() => {
    const map = new Map<string, number>();
    pageViews.forEach((e) => map.set(e.browser || 'Other', (map.get(e.browser || 'Other') || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [pageViews]);

  const uniqueSessions = useMemo(
    () => new Set(pageViews.map((e) => e.sessionId || `${e.visitorId}:${e.dateKey}`)).size,
    [pageViews],
  );

  const totalSubmissionsInRange = useMemo(() => {
    const cutoffMs = Date.parse(`${cutoffDateKey}T00:00:00.000Z`);
    const inRange = (iso?: string) => {
      if (!iso) return false;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) && ms >= cutoffMs;
    };
    return {
      enquiries: enquiries.filter((item) => inRange(item.createdAt)).length,
      quotes: quotes.filter((item) => inRange(item.createdAt)).length,
      cyber: cyberRequests.filter((item) => inRange(item.createdAt)).length,
    };
  }, [cutoffDateKey, enquiries, quotes, cyberRequests]);

  const totalLeadSubmissions =
    totalSubmissionsInRange.enquiries +
    totalSubmissionsInRange.quotes +
    totalSubmissionsInRange.cyber;
  const enquiryConversionPct =
    uniqueVisitors > 0 ? Math.min(100, Math.round((totalLeadSubmissions / uniqueVisitors) * 100)) : 0;

  async function handleDailyReportAction(mode: 'preview' | 'send') {
    setReportBusy(mode);
    setReportMessage('');
    try {
      const result = await requestDailyVisitorReport({
        dateKey: todayDateKey,
        dryRun: mode === 'preview',
        force: mode === 'send',
      });
      if (!result) {
        setReportMessage('Could not reach the reporting service. Verify your admin session and try again.');
        return;
      }
      setReportResult(result);
      if (mode === 'preview') {
        setReportMessage(`Loaded live summary for ${result.dateKey} UTC.`);
      } else if (result.email.sent) {
        setReportMessage(
          `Daily visitor report sent to ${result.email.recipientCount} recipient${result.email.recipientCount === 1 ? '' : 's'}.`,
        );
      } else if (!result.email.configured) {
        setReportMessage(
          'Email delivery is not configured on the backend yet. Set RESEND_API_KEY and OTP_FROM_EMAIL in Vercel to enable automated emails.',
        );
      } else {
        setReportMessage('Email delivery failed. Check server logs safely for status details.');
      }
    } finally {
      setReportBusy(null);
    }
  }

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
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Website Analytics &amp; Reports</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            First-party privacy-safe traffic analytics (server ingestion merged with legacy Firestore records).
            {analyticsStorageMode === 'memory_ephemeral'
              ? ' Note: currently running in ephemeral serverless memory.'
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#DCE5EE] dark:border-[#16404A] bg-white dark:bg-[#0F2532] p-0.5">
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
                  rangeDays === opt.days ? 'gd-admin-btn-primary' : 'text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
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
                ['Date', 'Type', 'Path', 'LandingPath', 'Service', 'ActionLabel', 'Source', 'ReferrerHost', 'UTMSource', 'UTMMedium', 'UTMCampaign', 'Device', 'Browser', 'VisitorType', 'VisitorID', 'SessionID'],
                scopedEvents.map((e) => [
                  e.dateKey,
                  e.type,
                  e.path,
                  e.landingPath || '',
                  e.serviceTitle || '',
                  e.actionLabel || '',
                  e.source === 'Search' ? 'Organic Search' : e.source,
                  e.referrerHost || '',
                  e.utmSource || '',
                  e.utmMedium || '',
                  e.utmCampaign || '',
                  e.device,
                  e.browser || 'Other',
                  e.visitorType || 'new',
                  e.visitorId,
                  e.sessionId || '',
                ]),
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
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Live Visitors</p>
          <p className="text-2xl font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">
            {liveVisitors ? liveVisitors.count : '—'}
          </p>
          <p className="text-[10px] text-[#64748B] dark:text-[#AABBC7]">
            {liveVisitors ? `${liveVisitors.activeSessions} active session${liveVisitors.activeSessions === 1 ? '' : 's'}` : 'Offline'}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Today&apos;s Visits</p>
          <p className="text-2xl font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">{todayPageViews.length}</p>
          <p className="text-[10px] text-[#64748B] dark:text-[#AABBC7]">{todayUniqueVisitors} unique today</p>
        </div>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Page Views ({rangeDays}d)</p>
          <p className="text-2xl font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">{pageViews.length}</p>
        </div>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Unique Visitors</p>
          <p className="text-2xl font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">{uniqueVisitors}</p>
          <p className="text-[10px] text-[#64748B] dark:text-[#AABBC7]">{uniqueSessions} sessions</p>
        </div>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Button Clicks</p>
          <p className="text-2xl font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">{buttonClickEvents.length}</p>
          <p className="text-[10px] text-[#64748B] dark:text-[#AABBC7]">{quoteClickEvents.length} Quote · {whatsappClickEvents.length} WA</p>
        </div>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Enquiry Conversion</p>
          <p className="text-2xl font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">{enquiryConversionPct}%</p>
          <p className="text-[10px] text-[#64748B] dark:text-[#AABBC7]">{totalLeadSubmissions} submissions ({rangeDays}d)</p>
        </div>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Quote Conversion</p>
          <p className="text-2xl font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">{conversionRatePct}%</p>
        </div>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Verified Revenue</p>
          <p className="text-lg font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">{formatKes(verifiedRevenue)}</p>
        </div>
      </div>

      {/* Revenue & Quote Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl px-5 py-3.5 flex items-center justify-between">
          <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Total Quote Value</span>
          <span className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">{formatKes(quoteValueTotal)}</span>
        </div>
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl px-5 py-3.5 flex items-center justify-between">
          <span className="text-xs text-[#475569] dark:text-[#AABBC7]">Outstanding Invoices</span>
          <span className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">{formatKes(outstandingTotal)}</span>
        </div>
      </div>

      {/* Daily & Monthly Traffic Trend Chart */}
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
            Traffic Trend ({rangeDays} days)
          </h3>
          <span className="text-xs text-[#475569] dark:text-[#AABBC7] tabular-nums">
            {serviceViews.length} service detail views
          </span>
        </div>
        <TrafficTrendChart
          events={analyticsEvents}
          startKey={cutoffDateKey}
          endKey={todayDateKey}
          defaultGranularity={rangeDays === 90 ? 'monthly' : 'daily'}
        />
      </div>

      {/* Active Public Sessions (Real-Time Presence) */}
      {liveVisitors && liveVisitors.sessions.length > 0 && (
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Active Public Sessions ({liveVisitors.activeSessions})
            </h3>
            <span className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
              Auto-expires after {Math.round(liveVisitors.timeoutSeconds / 60)} min of inactivity
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] text-[#64748B] dark:text-[#AABBC7] border-b border-[#DCE5EE] dark:border-[#16404A]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Current Page</th>
                  <th className="py-2 pr-3 font-medium">Landing Page</th>
                  <th className="py-2 pr-3 font-medium">Source</th>
                  <th className="py-2 pr-3 font-medium">Device</th>
                  <th className="py-2 font-medium text-right">Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#16404A]/60">
                {liveVisitors.sessions.slice(0, 12).map((s) => (
                  <tr key={s.sessionId}>
                    <td className="py-2 pr-3 font-mono text-[#091929] dark:text-[#F4F7FA]">{s.path}</td>
                    <td className="py-2 pr-3 font-mono text-[#475569] dark:text-[#AABBC7]">{s.landingPath}</td>
                    <td className="py-2 pr-3 text-[#091929] dark:text-[#F4F7FA]">
                      {s.source === 'Search' ? 'Organic Search' : s.source}
                    </td>
                    <td className="py-2 pr-3 text-[#475569] dark:text-[#AABBC7]">{s.device}</td>
                    <td className="py-2 text-right text-[#64748B] dark:text-[#AABBC7] tabular-nums">
                      {new Date(s.lastSeenAt).toLocaleTimeString('en-KE', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Most Visited Pages, Most Viewed Services, Sources, Devices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Most Visited Pages</h3>
          {topPages.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No page views tracked yet.</p>
          ) : (
            <div className="space-y-2">
              {topPages.map(([path, count]) => (
                <div key={path} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-mono text-[#091929] dark:text-[#F4F7FA]">{path}</span>
                    <span className="text-[#008975] dark:text-[#00F6C5] tabular-nums">{count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#008975] dark:bg-[#00F6C5]" style={{ width: `${(count / Math.max(1, pageViews.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Most Viewed Services</h3>
          {topServices.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No service detail views tracked yet.</p>
          ) : (
            <div className="space-y-2">
              {topServices.map(([title, count]) => (
                <div key={title} className="space-y-1">
                  <div className="flex justify-between text-xs gap-2">
                    <span className="text-[#091929] dark:text-[#F4F7FA] truncate">{title}</span>
                    <span className="text-[#008975] dark:text-[#00BFA5] tabular-nums shrink-0">{count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#00BFA5]" style={{ width: `${(count / Math.max(1, serviceViews.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Traffic Sources</h3>
          {sources.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No source data yet.</p>
          ) : (
            <div className="space-y-2">
              {sources.map(([src, count]) => (
                <div key={src} className="flex justify-between text-xs border-b border-[#DCE5EE]/60 dark:border-[#16404A]/60 pb-1.5">
                  <span className="text-[#091929] dark:text-[#F4F7FA]">
                    {src === 'Search' ? 'Organic Search' : src}
                  </span>
                  <span className="text-[#008975] dark:text-[#00F6C5] tabular-nums">
                    {count} ({Math.round((count / Math.max(1, pageViews.length)) * 100)}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Device Categories</h3>
          {devices.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No device data yet.</p>
          ) : (
            <div className="space-y-2">
              {devices.map(([dev, count]) => (
                <div key={dev} className="flex justify-between text-xs border-b border-[#DCE5EE]/60 dark:border-[#16404A]/60 pb-1.5">
                  <span className="text-[#091929] dark:text-[#F4F7FA]">{dev}</span>
                  <span className="text-[#008975] dark:text-[#00BFA5] tabular-nums">
                    {count} ({Math.round((count / Math.max(1, pageViews.length)) * 100)}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Website Activity: Button Clicks, Browser Categories, New vs Returning & Conversions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <MousePointerClick className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
            <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Important Button Clicks &amp; Conversions</h3>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between border-b border-[#DCE5EE]/60 dark:border-[#16404A]/60 pb-1.5">
              <span className="text-[#475569] dark:text-[#AABBC7]">Request a Quote clicks</span>
              <span className="font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">{quoteClickEvents.length}</span>
            </div>
            <div className="flex justify-between border-b border-[#DCE5EE]/60 dark:border-[#16404A]/60 pb-1.5">
              <span className="text-[#475569] dark:text-[#AABBC7]">WhatsApp contact clicks</span>
              <span className="font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">{whatsappClickEvents.length}</span>
            </div>
            <div className="flex justify-between border-b border-[#DCE5EE]/60 dark:border-[#16404A]/60 pb-1.5">
              <span className="text-[#475569] dark:text-[#AABBC7]">Contact enquiries ({rangeDays}d)</span>
              <span className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">{totalSubmissionsInRange.enquiries}</span>
            </div>
            <div className="flex justify-between border-b border-[#DCE5EE]/60 dark:border-[#16404A]/60 pb-1.5">
              <span className="text-[#475569] dark:text-[#AABBC7]">Quotation requests ({rangeDays}d)</span>
              <span className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">{totalSubmissionsInRange.quotes}</span>
            </div>
            <div className="flex justify-between pb-1">
              <span className="text-[#475569] dark:text-[#AABBC7]">Cyber services requests ({rangeDays}d)</span>
              <span className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">{totalSubmissionsInRange.cyber}</span>
            </div>
          </div>
          {buttonClickEvents.length > 0 && (
            <div className="pt-2 border-t border-[#DCE5EE] dark:border-[#16404A] space-y-1.5">
              <p className="text-[11px] font-medium text-[#64748B] dark:text-[#AABBC7]">Recent Tracked Clicks</p>
              {buttonClickEvents.slice(0, 5).map((ev) => (
                <div key={ev.id} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#091929] dark:text-[#F4F7FA] truncate">
                    {ev.type === 'whatsapp_click' ? 'WhatsApp' : 'Quote'} · <span className="font-mono text-[#475569] dark:text-[#AABBC7]">{ev.path}</span>
                  </span>
                  <span className="text-[#64748B] dark:text-[#AABBC7] tabular-nums shrink-0">{ev.dateKey}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Browser Categories</h3>
          {browsers.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No browser data recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {browsers.map(([browser, count]) => (
                <div key={browser} className="flex justify-between text-xs border-b border-[#DCE5EE]/60 dark:border-[#16404A]/60 pb-1.5">
                  <span className="text-[#091929] dark:text-[#F4F7FA]">{browser}</span>
                  <span className="text-[#008975] dark:text-[#00BFA5] tabular-nums">
                    {count} ({Math.round((count / Math.max(1, pageViews.length)) * 100)}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">New vs Returning Visitors</h3>
          {uniqueVisitors === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No visitor history recorded yet.</p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#091929] dark:text-[#F4F7FA]">New Visitors</span>
                  <span className="text-[#008975] dark:text-[#00F6C5] tabular-nums">
                    {visitorTypeCounts.newCount} ({Math.round((visitorTypeCounts.newCount / Math.max(1, uniqueVisitors)) * 100)}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden">
                  <div className="h-full bg-[#008975] dark:bg-[#00F6C5]" style={{ width: `${(visitorTypeCounts.newCount / Math.max(1, uniqueVisitors)) * 100}%` }} />
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#091929] dark:text-[#F4F7FA]">Returning Visitors</span>
                  <span className="text-[#008975] dark:text-[#00BFA5] tabular-nums">
                    {visitorTypeCounts.returningCount} ({Math.round((visitorTypeCounts.returningCount / Math.max(1, uniqueVisitors)) * 100)}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden">
                  <div className="h-full bg-[#00BFA5]" style={{ width: `${(visitorTypeCounts.returningCount / Math.max(1, uniqueVisitors)) * 100}%` }} />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Daily Visitor Report & Email Alert Status */}
      <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Daily Visitor Report &amp; Email Alerts</h3>
            </div>
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">
              Recipients: {notificationRecipients.join(', ')}
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
              {emailConfigured === true
                ? 'Backend email delivery is ready. Immediate alerts fire for enquiries, quote requests, cyber requests, Request a Quote clicks, and WhatsApp clicks.'
                : emailConfigured === false
                  ? 'Backend email delivery is awaiting RESEND_API_KEY and OTP_FROM_EMAIL configuration on the server. Tracking and live dashboards remain active.'
                  : 'Checking email delivery status…'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={reportBusy !== null}
              onClick={() => void handleDailyReportAction('preview')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs gd-btn-secondary cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reportBusy === 'preview' ? 'animate-spin' : ''}`} /> Preview Today&apos;s Report
            </button>
            <button
              type="button"
              disabled={reportBusy !== null}
              onClick={() => void handleDailyReportAction('send')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs gd-admin-btn-primary rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" /> Send Report Now
            </button>
          </div>
        </div>

        {reportMessage && (
          <p className="text-xs text-[#091929] dark:text-[#F4F7FA] bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] rounded-lg px-3 py-2">
            {reportMessage}
          </p>
        )}

        {reportResult && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-3">
              <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">Report Date</p>
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] font-mono">{reportResult.summary.dateKey}</p>
            </div>
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-3">
              <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">Visits / Unique</p>
              <p className="text-sm font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">
                {reportResult.summary.totalVisits} / {reportResult.summary.uniqueVisitors}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-3">
              <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">New / Returning</p>
              <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                {reportResult.summary.newVisitors} / {reportResult.summary.returningVisitors}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F4F7FA] dark:bg-[#091929] p-3">
              <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">Quote / WhatsApp Clicks</p>
              <p className="text-sm font-semibold text-[#008975] dark:text-[#00F6C5] tabular-nums">
                {reportResult.summary.buttonClicks.quoteClick} / {reportResult.summary.buttonClicks.whatsappClick}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Business Pipeline Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Quotations by Status ({quotes.length})</h3>
          {quoteGroups.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No quotations recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {quoteGroups.map(([label, count]) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs"><span className="text-[#475569] dark:text-[#AABBC7]">{label}</span><span className="text-[#091929] dark:text-[#F4F7FA] tabular-nums">{count}</span></div>
                  <div className="h-2 rounded-full bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#008975] dark:bg-[#00F6C5]" style={{ width: `${(count / Math.max(1, quotes.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Enquiries by Status ({enquiries.length})</h3>
          {enquiryGroups.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No enquiries recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {enquiryGroups.map(([label, count]) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs"><span className="text-[#475569] dark:text-[#AABBC7]">{label}</span><span className="text-[#091929] dark:text-[#F4F7FA] tabular-nums">{count}</span></div>
                  <div className="h-2 rounded-full bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#008975] dark:bg-[#00F6C5]" style={{ width: `${(count / Math.max(1, enquiries.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Projects by Status ({projects.length})</h3>
          {projectGroups.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#AABBC7]">No projects created yet.</p>
          ) : (
            <div className="space-y-2.5">
              {projectGroups.map(([label, count]) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs"><span className="text-[#475569] dark:text-[#AABBC7]">{label}</span><span className="text-[#091929] dark:text-[#F4F7FA] tabular-nums">{count}</span></div>
                  <div className="h-2 rounded-full bg-[#F4F7FA] dark:bg-[#091929] overflow-hidden">
                    <div className="h-full bg-[#00BFA5]" style={{ width: `${(count / Math.max(1, projects.length)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="text-xs text-[#475569] dark:text-[#AABBC7]">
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
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (!dirty) {
      setDraft({ ...settings });
    }
  }, [settings, dirty]);

  const updateDraft = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => {
    setDirty(true);
    setSaveError('');
    setSavedMsg('');
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    setSavedMsg('');
    try {
      await onSaveSettings(draft);
      setDirty(false);
      setSavedMsg('Website content saved and published live.');
    } catch (err) {
      setSaveError(formatFirestoreErrorMessage(err, 'Could not save website content.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#091929] dark:text-[#F4F7FA]">Website Content</h2>
          <p className="text-xs text-[#475569] dark:text-[#AABBC7] mt-0.5">
            Update homepage hero messaging and call-to-action labels. Saves to the shared <code className="text-[#008975] dark:text-[#00F6C5]">settings/site</code> record.
          </p>
        </div>
        <button type="button" onClick={onJumpServices} className="px-4 py-2 text-xs gd-btn-secondary cursor-pointer">
          Manage Featured Service Cards
        </button>
      </div>

      {saveError && (
        <div role="alert" className="rounded-xl border border-red-500/50 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-xs text-red-900 dark:text-red-100">
          {saveError}
        </div>
      )}
      {savedMsg && !saveError && (
        <div role="status" className="rounded-xl border border-[#00BFA5]/50 bg-[#F4F7FA]/70 dark:bg-[#091929]/70 px-4 py-3 text-xs text-[#008975] dark:text-[#00F6C5]">
          {savedMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white dark:bg-[#0F2532] border border-[#DCE5EE] dark:border-[#16404A] rounded-2xl p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Hero Eyebrow</span>
            <input
              type="text"
              maxLength={120}
              value={draft.heroEyebrow || ''}
              onChange={(e) => updateDraft('heroEyebrow', e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Primary CTA Label</span>
            <input
              type="text"
              maxLength={60}
              value={draft.heroPrimaryCta || ''}
              onChange={(e) => updateDraft('heroPrimaryCta', e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
            />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Hero Headline</span>
          <input
            type="text"
            maxLength={180}
            value={draft.heroHeadline || ''}
            onChange={(e) => updateDraft('heroHeadline', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Hero Description</span>
          <textarea
            rows={3}
            maxLength={600}
            value={draft.heroDescription || ''}
            onChange={(e) => updateDraft('heroDescription', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1 max-w-sm">
          <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA]">Secondary CTA Label</span>
          <input
            type="text"
            maxLength={60}
            value={draft.heroSecondaryCta || ''}
            onChange={(e) => updateDraft('heroSecondaryCta', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#F4F7FA] dark:bg-[#091929] border border-[#DCE5EE] dark:border-[#16404A] text-[#091929] dark:text-[#F4F7FA] rounded-lg"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs gd-btn-primary cursor-pointer disabled:opacity-60">
            <Check className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Website Content'}
          </button>
          <button
            type="button"
            disabled={saving || !dirty}
            onClick={() => {
              setDraft({ ...settings });
              setDirty(false);
              setSaveError('');
              setSavedMsg('');
            }}
            className="px-4 py-2.5 text-xs gd-btn-secondary cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
