import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Briefcase,
  Check,
  CheckCheck,
  Clock,
  FileSpreadsheet,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Mail,
  Receipt,
  RefreshCw,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  AnalyticsEventRecord,
  AuditLogRecord,
  ClientRecord,
  CrossProjectInvoiceItem,
  CrossProjectMessageItem,
  CrossProjectPaymentItem,
  CyberServiceRequestRecord,
  EnquiryRecord,
  PortalProjectRecord,
  QuoteRecord,
  ServiceItem,
} from '../../types/models';
import { formatDate, formatDateTime, formatKes } from '../../lib/format';

export type DatePreset =
  | 'today'
  | '7d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export type OverviewQuickAction =
  | 'add-customer'
  | 'view-enquiries'
  | 'create-quote'
  | 'create-project'
  | 'create-invoice'
  | 'open-media'
  | 'manage-services';

export interface AdminOverviewPanelProps {
  clients: ClientRecord[];
  enquiries: EnquiryRecord[];
  quotes: QuoteRecord[];
  projects: PortalProjectRecord[];
  services?: ServiceItem[];
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  messages?: CrossProjectMessageItem[];
  cyberRequests: CyberServiceRequestRecord[];
  auditLogs: AuditLogRecord[];
  analyticsEvents?: AnalyticsEventRecord[];
  publishedServicesCount?: number;
  websiteVisits30d?: number;
  unreadClientMessages?: number;
  currency?: string;
  adminUid?: string;
  settingsExists: boolean;
  seeding: boolean;
  loadError?: string;
  refreshing?: boolean;
  onRefresh?: () => Promise<void> | void;
  onSeed: () => Promise<void>;
  onJumpTab: (tab: string) => void;
  onOpenEnquiry?: (enquiryId: string) => void;
  onOpenQuote?: (quote: QuoteRecord) => void;
  onQuickAction?: (action: OverviewQuickAction) => void;
}

const DATE_PRESETS: Array<{ id: DatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'this_year', label: 'This year' },
  { id: 'custom', label: 'Custom' },
];

const PENDING_QUOTE_STATUSES = new Set([
  'New',
  'Reviewing',
  'Quote Prepared',
  'Sent to Customer',
]);

const EXCLUDED_INVOICE_STATUSES = new Set(['Draft', 'Void', 'Cancelled']);
const EXCLUDED_ACTIVE_PROJECT_STATUSES = new Set(['Completed', 'Cancelled', 'Archived']);

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getPresetRange(preset: DatePreset, customStart: string, customEnd: string): {
  startMs: number;
  endMs: number;
  startKey: string;
  endKey: string;
  label: string;
} {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === 'today') {
    return {
      startMs: startOfToday.getTime(),
      endMs: endOfToday.getTime(),
      startKey: toLocalDateKey(startOfToday),
      endKey: toLocalDateKey(endOfToday),
      label: formatDate(startOfToday.toISOString()),
    };
  }
  if (preset === '7d') {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 6);
    return {
      startMs: start.getTime(),
      endMs: endOfToday.getTime(),
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(endOfToday),
      label: `${formatDate(start.toISOString())} – ${formatDate(endOfToday.toISOString())}`,
    };
  }
  if (preset === '30d') {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 29);
    return {
      startMs: start.getTime(),
      endMs: endOfToday.getTime(),
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(endOfToday),
      label: `${formatDate(start.toISOString())} – ${formatDate(endOfToday.toISOString())}`,
    };
  }
  if (preset === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return {
      startMs: start.getTime(),
      endMs: endOfToday.getTime(),
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(endOfToday),
      label: start.toLocaleDateString('en-KE', { month: 'long', year: 'numeric' }),
    };
  }
  if (preset === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return {
      startMs: start.getTime(),
      endMs: end.getTime(),
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(end),
      label: start.toLocaleDateString('en-KE', { month: 'long', year: 'numeric' }),
    };
  }
  if (preset === 'this_year') {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    return {
      startMs: start.getTime(),
      endMs: endOfToday.getTime(),
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(endOfToday),
      label: String(now.getFullYear()),
    };
  }

  // Custom date range
  const sDate = customStart ? new Date(`${customStart}T00:00:00`) : new Date(startOfToday.getTime() - 29 * 86400000);
  const eDate = customEnd ? new Date(`${customEnd}T23:59:59.999`) : endOfToday;
  const safeStart = Number.isNaN(sDate.getTime()) ? startOfToday : sDate;
  const safeEnd = Number.isNaN(eDate.getTime()) ? endOfToday : eDate;
  const [lo, hi] = safeStart.getTime() <= safeEnd.getTime() ? [safeStart, safeEnd] : [safeEnd, safeStart];
  return {
    startMs: lo.getTime(),
    endMs: hi.getTime(),
    startKey: toLocalDateKey(lo),
    endKey: toLocalDateKey(hi),
    label: `${formatDate(lo.toISOString())} – ${formatDate(hi.toISOString())}`,
  };
}

function parseIsoMs(iso?: string): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function inRange(iso: string | undefined, startMs: number, endMs: number): boolean {
  const ms = parseIsoMs(iso);
  if (ms === null) return false;
  return ms >= startMs && ms <= endMs;
}

function formatMoney(amount: number, currency: string): string {
  if (currency === 'KES') return formatKes(amount);
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${currency} ${safe.toLocaleString('en-KE')}`;
}

function statusBadgeClass(status: string): string {
  if (status === 'Completed' || status === 'Paid' || status === 'Accepted' || status === 'Verified') {
    return 'border-[#00F6C5]/40 bg-[#00F6C5]/10 text-[#00F6C5]';
  }
  if (status === 'Overdue' || status === 'Declined' || status === 'Failed' || status === 'Reversed') {
    return 'border-rose-500/40 bg-rose-950/35 text-rose-200';
  }
  if (status === 'New' || status === 'Sent to Customer' || status === 'Pending Verification') {
    return 'border-amber-500/40 bg-amber-950/30 text-amber-200';
  }
  if (status === 'In Progress' || status === 'Partially Paid' || status === 'Reviewing' || status === 'Quote Prepared') {
    return 'border-[#00BFA5]/40 bg-[#091929] text-[#F4F7FA]';
  }
  return 'border-[#16404A] bg-[#091929] text-[#AABBC7]';
}

function readStoredNotifIds(storageKey: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredNotifIds(storageKey: string, ids: string[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(ids.slice(-200)));
  } catch {
    // Non-fatal storage error
  }
}

interface DerivedNotification {
  id: string;
  label: string;
  detail: string;
  tab: string;
  tone: 'mint' | 'warn' | 'neutral';
  enquiryId?: string;
}

interface UnifiedActivity {
  id: string;
  summary: string;
  actor: string;
  timestamp: string;
  ms: number;
  tag: string;
  tab: string;
}

export function AdminOverviewPanel({
  clients,
  enquiries,
  quotes,
  projects,
  services = [],
  invoices,
  payments,
  messages = [],
  cyberRequests,
  auditLogs,
  analyticsEvents = [],
  publishedServicesCount,
  unreadClientMessages,
  currency = 'KES',
  adminUid,
  settingsExists,
  loadError,
  refreshing = false,
  onRefresh,
  onJumpTab,
  onOpenEnquiry,
  onOpenQuote,
  onQuickAction,
}: AdminOverviewPanelProps) {
  const [preset, setPreset] = useState<DatePreset>('30d');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return toLocalDateKey(d);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => toLocalDateKey(new Date()));
  const [projectTab, setProjectTab] = useState<'active' | 'overdue' | 'completed'>('active');
  const [showReadNotifs, setShowReadNotifs] = useState(false);

  const notifStorageKey = `gd_overview_read_notifs_${adminUid || 'admin'}`;
  const [readNotifIds, setReadNotifIds] = useState<string[]>(() => readStoredNotifIds(notifStorageKey));

  const range = useMemo(
    () => getPresetRange(preset, customStart, customEnd),
    [preset, customStart, customEnd],
  );

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);

  // --- Core Statistics (real Firestore data only) ---
  const totalUniqueCustomers = useMemo(() => {
    const seen = new Set<string>();
    for (const c of clients) {
      const email = (c.email || '').trim().toLowerCase();
      seen.add(email || c.id);
    }
    return seen.size;
  }, [clients]);

  const allNewEnquiries = useMemo(
    () => enquiries.filter((e) => e.status === 'New'),
    [enquiries],
  );

  const newEnquiriesInRange = useMemo(
    () => allNewEnquiries.filter((e) => inRange(e.createdAt, range.startMs, range.endMs)),
    [allNewEnquiries, range.startMs, range.endMs],
  );

  const pendingQuotes = useMemo(
    () => quotes.filter((q) => PENDING_QUOTE_STATUSES.has(q.status)),
    [quotes],
  );

  const activeProjectsList = useMemo(
    () => projects.filter((p) => !EXCLUDED_ACTIVE_PROJECT_STATUSES.has(p.status as string)),
    [projects],
  );

  const overdueProjectsList = useMemo(
    () =>
      activeProjectsList.filter(
        (p) => Boolean(p.expectedCompletionDate) && (p.expectedCompletionDate as string) < todayKey,
      ),
    [activeProjectsList, todayKey],
  );

  const completedProjectsList = useMemo(
    () => projects.filter((p) => p.status === 'Completed'),
    [projects],
  );

  const livePublishedServicesCount = useMemo(() => {
    if (typeof publishedServicesCount === 'number' && services.length === 0) {
      return publishedServicesCount;
    }
    return services.filter((s) => s.active && !s.archived).length;
  }, [publishedServicesCount, services]);

  // Invoices & Financials (strictly exclude Draft/Void/Cancelled; never count quotes as revenue)
  const activeInvoices = useMemo(
    () => invoices.filter((x) => !EXCLUDED_INVOICE_STATUSES.has(x.invoice.paymentStatus)),
    [invoices],
  );

  const outstandingInvoicesList = useMemo(
    () =>
      activeInvoices.filter((x) => {
        const balance = Math.max(0, Number(x.invoice.balanceKes ?? (x.invoice.totalKes - x.invoice.amountPaidKes)) || 0);
        return x.invoice.paymentStatus !== 'Paid' && balance > 0;
      }),
    [activeInvoices],
  );

  const outstandingBalanceTotal = useMemo(
    () =>
      outstandingInvoicesList.reduce((sum, x) => {
        const balance = Math.max(0, Number(x.invoice.balanceKes ?? (x.invoice.totalKes - x.invoice.amountPaidKes)) || 0);
        return sum + balance;
      }, 0),
    [outstandingInvoicesList],
  );

  const invoicedInRange = useMemo(
    () =>
      activeInvoices.filter((x) =>
        inRange(x.invoice.issueDate ? `${x.invoice.issueDate}T12:00:00` : x.invoice.createdAt, range.startMs, range.endMs),
      ),
    [activeInvoices, range.startMs, range.endMs],
  );

  const invoicedAmountInRange = useMemo(
    () => invoicedInRange.reduce((sum, x) => sum + (Number(x.invoice.totalKes) || 0), 0),
    [invoicedInRange],
  );

  const invoiceCounts = useMemo(() => {
    let paid = 0;
    let partial = 0;
    let unpaid = 0;
    let overdue = 0;
    for (const item of activeInvoices) {
      const st = item.invoice.paymentStatus;
      if (st === 'Paid') paid += 1;
      else if (st === 'Partially Paid') partial += 1;
      else if (st === 'Overdue') {
        unpaid += 1;
        overdue += 1;
      } else {
        unpaid += 1;
      }
    }
    return { paid, partial, unpaid, overdue };
  }, [activeInvoices]);

  // Verified Payments ONLY (exclude Pending Verification / Failed / Reversed)
  const verifiedPaymentsInRange = useMemo(
    () =>
      payments.filter(
        (p) =>
          p.payment.status === 'Verified' &&
          inRange(p.payment.paidAt || p.payment.createdAt, range.startMs, range.endMs),
      ),
    [payments, range.startMs, range.endMs],
  );

  const verifiedPaymentsTotalInRange = useMemo(
    () => verifiedPaymentsInRange.reduce((sum, p) => sum + (Number(p.payment.amountKes) || 0), 0),
    [verifiedPaymentsInRange],
  );

  const verifiedPaymentsAllTimeTotal = useMemo(
    () =>
      payments
        .filter((p) => p.payment.status === 'Verified')
        .reduce((sum, p) => sum + (Number(p.payment.amountKes) || 0), 0),
    [payments],
  );

  const pendingPaymentVerifications = useMemo(
    () => payments.filter((p) => p.payment.status === 'Pending Verification'),
    [payments],
  );

  const unreadMsgCount = useMemo(() => {
    if (typeof unreadClientMessages === 'number') return unreadClientMessages;
    return messages.filter((m) => m.message.sender === 'client' && !m.message.readByAdmin).length;
  }, [unreadClientMessages, messages]);

  const openCyberCount = useMemo(
    () => cyberRequests.filter((r) => !['Completed', 'Cancelled'].includes(r.status)).length,
    [cyberRequests],
  );

  // --- Stat Cards (8 Required Cards) ---
  const statCards = [
    {
      label: 'Total Customers',
      value: String(totalUniqueCustomers),
      sub: 'Unique client records',
      icon: Users,
      tab: 'customers',
    },
    {
      label: 'New Enquiries',
      value: String(newEnquiriesInRange.length),
      sub: `${allNewEnquiries.length} open total`,
      icon: Mail,
      tab: 'enquiries',
    },
    {
      label: 'Pending Quotations',
      value: String(pendingQuotes.length),
      sub: `${quotes.filter((q) => q.status === 'Sent to Customer').length} awaiting decision`,
      icon: FileSpreadsheet,
      tab: 'quotes',
    },
    {
      label: 'Active Projects',
      value: String(activeProjectsList.length),
      sub: overdueProjectsList.length > 0 ? `${overdueProjectsList.length} overdue` : 'All on schedule',
      icon: Briefcase,
      tab: 'projects',
    },
    {
      label: 'Completed Projects',
      value: String(completedProjectsList.length),
      sub: 'Delivered & closed',
      icon: Check,
      tab: 'projects',
    },
    {
      label: 'Published Services',
      value: String(livePublishedServicesCount),
      sub: 'Visible on public site',
      icon: Layers,
      tab: 'services',
    },
    {
      label: 'Outstanding Invoices',
      value: formatMoney(outstandingBalanceTotal, currency),
      sub: `${outstandingInvoicesList.length} invoice${outstandingInvoicesList.length === 1 ? '' : 's'} unpaid`,
      icon: Receipt,
      tab: 'invoices',
    },
    {
      label: 'Verified Payments',
      value: formatMoney(verifiedPaymentsTotalInRange, currency),
      sub: `${formatMoney(verifiedPaymentsAllTimeTotal, currency)} all-time`,
      icon: Wallet,
      tab: 'payments',
    },
  ];

  // --- Recent Records ---
  const recentEnquiries = useMemo(() => {
    return [...enquiries]
      .sort((a, b) => (parseIsoMs(b.createdAt) || 0) - (parseIsoMs(a.createdAt) || 0))
      .slice(0, 6);
  }, [enquiries]);

  const recentQuotes = useMemo(() => {
    return [...quotes]
      .sort((a, b) => (parseIsoMs(b.createdAt) || 0) - (parseIsoMs(a.createdAt) || 0))
      .slice(0, 6);
  }, [quotes]);

  // --- Notifications (real event-based alerts, persistent read state per admin) ---
  const notifications = useMemo<DerivedNotification[]>(() => {
    const items: DerivedNotification[] = [];

    if (!settingsExists || (services.length === 0 && (publishedServicesCount ?? 0) === 0)) {
      items.push({
        id: 'sys:starter-unpublished',
        label: 'Starter website content is not yet published',
        detail: 'Review or publish services, FAQs, and settings from Starter Content.',
        tab: 'starter',
        tone: 'warn',
      });
    }

    if (overdueProjectsList.length > 0) {
      items.push({
        id: `proj:overdue:${overdueProjectsList.map((p) => p.id).sort().join(',')}`,
        label: `${overdueProjectsList.length} overdue project${overdueProjectsList.length === 1 ? '' : 's'}`,
        detail: `Past expected completion date: ${overdueProjectsList.slice(0, 2).map((p) => p.title).join(', ')}`,
        tab: 'projects',
        tone: 'warn',
      });
    }

    if (invoiceCounts.overdue > 0) {
      items.push({
        id: `inv:overdue:${invoiceCounts.overdue}:${Math.round(outstandingBalanceTotal)}`,
        label: `${invoiceCounts.overdue} overdue invoice${invoiceCounts.overdue === 1 ? '' : 's'} requiring follow-up`,
        detail: `Total outstanding across active invoices: ${formatMoney(outstandingBalanceTotal, currency)}`,
        tab: 'invoices',
        tone: 'warn',
      });
    } else if (outstandingInvoicesList.length > 0) {
      items.push({
        id: `inv:outstanding:${outstandingInvoicesList.length}:${Math.round(outstandingBalanceTotal)}`,
        label: `${outstandingInvoicesList.length} unpaid or partially paid invoice${outstandingInvoicesList.length === 1 ? '' : 's'}`,
        detail: `Remaining balance: ${formatMoney(outstandingBalanceTotal, currency)}`,
        tab: 'invoices',
        tone: 'neutral',
      });
    }

    if (pendingPaymentVerifications.length > 0) {
      items.push({
        id: `pay:pending:${pendingPaymentVerifications.map((p) => p.payment.id).sort().join(',')}`,
        label: `${pendingPaymentVerifications.length} payment${pendingPaymentVerifications.length === 1 ? '' : 's'} awaiting verification`,
        detail: 'Review and verify before counting toward revenue.',
        tab: 'payments',
        tone: 'warn',
      });
    }

    if (verifiedPaymentsInRange.length > 0) {
      items.push({
        id: `pay:verified:${preset}:${verifiedPaymentsInRange.length}:${Math.round(verifiedPaymentsTotalInRange)}`,
        label: `${verifiedPaymentsInRange.length} verified payment${verifiedPaymentsInRange.length === 1 ? '' : 's'} received`,
        detail: `${formatMoney(verifiedPaymentsTotalInRange, currency)} confirmed in selected period.`,
        tab: 'payments',
        tone: 'mint',
      });
    }

    if (allNewEnquiries.length > 0) {
      const latest = recentEnquiries.find((e) => e.status === 'New');
      items.push({
        id: `enq:new:${allNewEnquiries.map((e) => e.id).sort().join(',')}`,
        label: `${allNewEnquiries.length} new customer enquir${allNewEnquiries.length === 1 ? 'y' : 'ies'}`,
        detail: latest ? `Latest from ${latest.fullName}: ${latest.subject}` : 'Waiting for response.',
        tab: 'enquiries',
        tone: 'mint',
        enquiryId: latest?.id,
      });
    }

    const awaitingDecision = quotes.filter((q) => q.status === 'Sent to Customer');
    if (awaitingDecision.length > 0) {
      items.push({
        id: `quote:sent:${awaitingDecision.map((q) => q.id).sort().join(',')}`,
        label: `${awaitingDecision.length} quotation${awaitingDecision.length === 1 ? '' : 's'} awaiting customer decision`,
        detail: awaitingDecision.slice(0, 2).map((q) => q.referenceId).join(', '),
        tab: 'quotes',
        tone: 'mint',
      });
    } else if (pendingQuotes.length > 0) {
      items.push({
        id: `quote:pending:${pendingQuotes.length}`,
        label: `${pendingQuotes.length} pending quotation${pendingQuotes.length === 1 ? '' : 's'} to review`,
        detail: 'Open Quotations to prepare or send to customers.',
        tab: 'quotes',
        tone: 'neutral',
      });
    }

    if (unreadMsgCount > 0) {
      items.push({
        id: `msg:unread:${unreadMsgCount}`,
        label: `${unreadMsgCount} unread client portal message${unreadMsgCount === 1 ? '' : 's'}`,
        detail: 'Reply promptly from Client Messages.',
        tab: 'messages',
        tone: 'mint',
      });
    }

    if (openCyberCount > 0) {
      items.push({
        id: `cyber:open:${openCyberCount}`,
        label: `${openCyberCount} open cyber & government request${openCyberCount === 1 ? '' : 's'}`,
        detail: 'Check Cyber Services for active requests.',
        tab: 'cyber',
        tone: 'neutral',
      });
    }

    return items;
  }, [
    settingsExists,
    services.length,
    publishedServicesCount,
    overdueProjectsList,
    invoiceCounts.overdue,
    outstandingBalanceTotal,
    outstandingInvoicesList.length,
    currency,
    pendingPaymentVerifications,
    verifiedPaymentsInRange.length,
    verifiedPaymentsTotalInRange,
    preset,
    allNewEnquiries,
    recentEnquiries,
    quotes,
    pendingQuotes.length,
    unreadMsgCount,
    openCyberCount,
  ]);

  const unreadNotifs = useMemo(
    () => notifications.filter((n) => !readNotifIds.includes(n.id)),
    [notifications, readNotifIds],
  );
  const visibleNotifs = showReadNotifs ? notifications : unreadNotifs;

  const markNotifRead = (id: string) => {
    setReadNotifIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      writeStoredNotifIds(notifStorageKey, next);
      return next;
    });
  };

  const markAllNotifsRead = () => {
    const ids = notifications.map((n) => n.id);
    setReadNotifIds((prev) => {
      const next = Array.from(new Set([...prev, ...ids]));
      writeStoredNotifIds(notifStorageKey, next);
      return next;
    });
  };

  // --- Unified Recent Activities (real auditLogs + real public arrivals) ---
  const recentActivities = useMemo<UnifiedActivity[]>(() => {
    const list: UnifiedActivity[] = [];

    for (const log of auditLogs) {
      const ms = parseIsoMs(log.createdAt) || 0;
      const safeActor = log.actorEmail ? log.actorEmail.split('@')[0] : 'Admin';
      list.push({
        id: `audit:${log.id}`,
        summary: log.summary,
        actor: safeActor,
        timestamp: log.createdAt || '',
        ms,
        tag: log.entityType || 'Admin',
        tab: 'settings',
      });
    }

    for (const enq of enquiries.slice(0, 10)) {
      const ms = parseIsoMs(enq.createdAt) || 0;
      if (!ms) continue;
      list.push({
        id: `enq:${enq.id}`,
        summary: `New enquiry ${enq.referenceId}: "${enq.subject}"`,
        actor: enq.fullName || 'Website Visitor',
        timestamp: enq.createdAt || '',
        ms,
        tag: 'Enquiry',
        tab: 'enquiries',
      });
    }

    for (const q of quotes.slice(0, 10)) {
      const ms = parseIsoMs(q.createdAt) || 0;
      if (!ms) continue;
      list.push({
        id: `quote:${q.id}`,
        summary: `Quotation ${q.referenceId} (${q.status}) — ${formatMoney(q.totalKes, currency)}`,
        actor: q.fullName || 'Customer',
        timestamp: q.createdAt || '',
        ms,
        tag: 'Quotation',
        tab: 'quotes',
      });
    }

    for (const p of payments.slice(0, 10)) {
      const ts = p.payment.paidAt || p.payment.createdAt;
      const ms = parseIsoMs(ts) || 0;
      if (!ms) continue;
      list.push({
        id: `pay:${p.payment.id}`,
        summary: `Payment ${formatMoney(p.payment.amountKes, currency)} for ${p.payment.invoiceNumber} (${p.payment.status})`,
        actor: p.payment.verifiedBy || p.payment.method || 'Billing',
        timestamp: ts || '',
        ms,
        tag: 'Payment',
        tab: 'payments',
      });
    }

    return list
      .filter((x) => x.ms > 0)
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 12);
  }, [auditLogs, enquiries, quotes, payments, currency]);

  // --- Analytics Summary (real analyticsEvents filtered by date range) ---
  const analyticsSummary = useMemo(() => {
    const filtered = analyticsEvents.filter(
      (ev) => ev.dateKey >= range.startKey && ev.dateKey <= range.endKey,
    );
    const pageViews = filtered.filter((ev) => ev.type === 'page_view');
    const serviceViews = filtered.filter((ev) => ev.type === 'service_view');
    const uniqueVisitors = new Set(pageViews.map((ev) => ev.visitorId)).size;

    const countBy = (arr: string[]) => {
      const map = new Map<string, number>();
      for (const key of arr) {
        const clean = key || 'Unknown';
        map.set(clean, (map.get(clean) || 0) + 1);
      }
      return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    };

    const topPages = countBy(pageViews.map((e) => e.path)).slice(0, 4);
    const topServices = countBy(
      serviceViews.map((e) => e.serviceTitle || e.serviceId || 'Service'),
    ).slice(0, 4);
    const sources = countBy(pageViews.map((e) => e.source));
    const devices = countBy(pageViews.map((e) => e.device));

    return {
      totalVisits: pageViews.length,
      uniqueVisitors,
      totalServiceViews: serviceViews.length,
      topPages,
      topServices,
      sources,
      devices,
      hasData: pageViews.length > 0 || serviceViews.length > 0,
    };
  }, [analyticsEvents, range.startKey, range.endKey]);

  const displayedProjects =
    projectTab === 'active'
      ? activeProjectsList
      : projectTab === 'overdue'
      ? overdueProjectsList
      : completedProjectsList;

  const quickActions: Array<{
    id: OverviewQuickAction;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'add-customer', label: 'Add Customer', icon: UserPlus },
    { id: 'view-enquiries', label: 'View Enquiries', icon: Mail },
    { id: 'create-quote', label: 'Create Quotation', icon: FileSpreadsheet },
    { id: 'create-project', label: 'Create Project', icon: FolderPlus },
    { id: 'create-invoice', label: 'Create Invoice', icon: Receipt },
    { id: 'open-media', label: 'Open Media Library', icon: ImageIcon },
    { id: 'manage-services', label: 'Manage Services', icon: Layers },
  ];

  const handleQuickAction = (action: OverviewQuickAction) => {
    if (onQuickAction) {
      onQuickAction(action);
      return;
    }
    const fallback: Record<OverviewQuickAction, string> = {
      'add-customer': 'customers',
      'view-enquiries': 'enquiries',
      'create-quote': 'quotes',
      'create-project': 'projects',
      'create-invoice': 'invoices',
      'open-media': 'media',
      'manage-services': 'services',
    };
    onJumpTab(fallback[action]);
  };

  return (
    <div className="space-y-6">
      {/* Persistent Error Banner */}
      {loadError && (
        <div
          role="alert"
          className="bg-rose-950/30 border border-rose-500/40 rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-xs text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
            <span>{loadError}</span>
          </div>
          {onRefresh && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void onRefresh()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/20 border border-rose-400/40 text-rose-100 hover:bg-rose-500/30 cursor-pointer disabled:opacity-60"
            >
              {refreshing ? 'Retrying...' : 'Retry'}
            </button>
          )}
        </div>
      )}

      {/* Filter Toolbar & Manual Refresh */}
      <div className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  preset === p.id
                    ? 'bg-[#00F6C5] text-[#091929] border-[#00F6C5] font-semibold'
                    : 'bg-[#091929] text-[#AABBC7] border-[#16404A] hover:border-[#00BFA5]/60 hover:text-[#F4F7FA]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="flex items-center gap-1.5 text-[11px] text-[#AABBC7]">
                From
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#AABBC7]">
                To
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg bg-[#091929] border border-[#16404A] text-[#F4F7FA]"
                />
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
          <span className="text-[11px] text-[#AABBC7] whitespace-nowrap">
            Period: <strong className="text-[#F4F7FA] font-medium">{range.label}</strong>
          </span>
          {onRefresh && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void onRefresh()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#16404A] bg-[#091929] text-xs font-medium text-[#F4F7FA] hover:border-[#00F6C5]/60 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#00F6C5] ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          )}
        </div>
      </div>

      {/* 8 Required Functional Statistic Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onJumpTab(card.tab)}
              className="group text-left bg-[#0F2532] border border-[#16404A] hover:border-[#00F6C5]/60 rounded-2xl p-4 space-y-2.5 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#AABBC7]">{card.label}</p>
                <Icon className="w-4 h-4 text-[#00BFA5] group-hover:text-[#00F6C5] shrink-0" />
              </div>
              <p className="text-2xl font-semibold text-[#F4F7FA] tabular-nums leading-tight">
                {card.value}
              </p>
              <p className="text-[11px] text-[#AABBC7] flex items-center justify-between gap-1">
                <span>{card.sub}</span>
                <ArrowRight className="w-3 h-3 opacity-60 group-hover:opacity-100 group-hover:text-[#00F6C5] transition-opacity shrink-0" />
              </p>
            </button>
          );
        })}
      </div>

      {/* Revenue & Financial Summary */}
      <section className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F4F7FA]">Revenue &amp; Financial Summary</h2>
            <p className="text-xs text-[#AABBC7] mt-0.5">
              Quotation values are excluded from revenue. Only verified payments count as money received.
            </p>
          </div>
          <span className="text-[11px] font-medium text-[#AABBC7] border border-[#16404A] bg-[#091929] px-2.5 py-1 rounded-lg">
            Currency: {currency}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[#091929] border border-[#16404A] p-4 space-y-1">
            <p className="text-xs text-[#AABBC7]">Verified Payments Received ({range.label})</p>
            <p className="text-xl font-semibold text-[#00F6C5] tabular-nums">
              {formatMoney(verifiedPaymentsTotalInRange, currency)}
            </p>
            <p className="text-[11px] text-[#AABBC7]">
              {verifiedPaymentsInRange.length} verified transaction{verifiedPaymentsInRange.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="rounded-xl bg-[#091929] border border-[#16404A] p-4 space-y-1">
            <p className="text-xs text-[#AABBC7]">Invoiced Amount ({range.label})</p>
            <p className="text-xl font-semibold text-[#F4F7FA] tabular-nums">
              {formatMoney(invoicedAmountInRange, currency)}
            </p>
            <p className="text-[11px] text-[#AABBC7]">
              {invoicedInRange.length} issued invoice{invoicedInRange.length === 1 ? '' : 's'} (excl. drafts/void)
            </p>
          </div>

          <div className="rounded-xl bg-[#091929] border border-[#16404A] p-4 space-y-1">
            <p className="text-xs text-[#AABBC7]">Outstanding Invoice Balances (Total)</p>
            <p className="text-xl font-semibold text-amber-200 tabular-nums">
              {formatMoney(outstandingBalanceTotal, currency)}
            </p>
            <p className="text-[11px] text-[#AABBC7]">
              Accounts for partial payments across {outstandingInvoicesList.length} open invoice{outstandingInvoicesList.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-1">
          <button
            type="button"
            onClick={() => onJumpTab('invoices')}
            className="text-left rounded-xl border border-[#16404A] hover:border-[#00F6C5]/40 bg-[#091929]/60 px-3.5 py-2.5 cursor-pointer transition-colors"
          >
            <p className="text-[11px] text-[#AABBC7]">Paid Invoices</p>
            <p className="text-lg font-semibold text-[#00F6C5] tabular-nums">{invoiceCounts.paid}</p>
          </button>
          <button
            type="button"
            onClick={() => onJumpTab('invoices')}
            className="text-left rounded-xl border border-[#16404A] hover:border-[#00BFA5]/50 bg-[#091929]/60 px-3.5 py-2.5 cursor-pointer transition-colors"
          >
            <p className="text-[11px] text-[#AABBC7]">Partially Paid</p>
            <p className="text-lg font-semibold text-[#F4F7FA] tabular-nums">{invoiceCounts.partial}</p>
          </button>
          <button
            type="button"
            onClick={() => onJumpTab('invoices')}
            className="text-left rounded-xl border border-[#16404A] hover:border-amber-400/50 bg-[#091929]/60 px-3.5 py-2.5 cursor-pointer transition-colors"
          >
            <p className="text-[11px] text-[#AABBC7]">Unpaid / Overdue</p>
            <p className="text-lg font-semibold text-amber-200 tabular-nums">
              {invoiceCounts.unpaid}
              {invoiceCounts.overdue > 0 && (
                <span className="ml-1.5 text-[11px] font-medium text-rose-300">
                  ({invoiceCounts.overdue} overdue)
                </span>
              )}
            </p>
          </button>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#F4F7FA]">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.id}
                type="button"
                onClick={() => handleQuickAction(qa.id)}
                className="flex flex-col items-start gap-2 rounded-xl border border-[#16404A] bg-[#091929] hover:border-[#00F6C5]/70 hover:bg-[#16404A]/60 px-3 py-3 text-left transition-colors cursor-pointer"
              >
                <Icon className="w-4 h-4 text-[#00F6C5]" />
                <span className="text-xs font-medium text-[#F4F7FA] leading-snug">{qa.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Notifications Panel */}
      <section className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#F4F7FA] inline-flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#00F6C5]" />
            Notifications
            {unreadNotifs.length > 0 && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#00F6C5] text-[#091929] tabular-nums">
                {unreadNotifs.length}
              </span>
            )}
          </h2>
          <div className="flex items-center gap-3">
            {notifications.length > unreadNotifs.length && (
              <button
                type="button"
                onClick={() => setShowReadNotifs((v) => !v)}
                className="text-xs text-[#AABBC7] hover:text-[#F4F7FA] cursor-pointer"
              >
                {showReadNotifs ? 'Hide read' : `Show read (${notifications.length - unreadNotifs.length})`}
              </button>
            )}
            {unreadNotifs.length > 0 && (
              <button
                type="button"
                onClick={markAllNotifsRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>
        </div>

        {visibleNotifs.length === 0 ? (
          <p className="text-xs text-[#AABBC7] py-2">
            {notifications.length === 0
              ? 'No active alerts. New enquiries, quotation decisions, overdue projects, invoices, and payments appear here automatically.'
              : 'All notifications are marked as read.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {visibleNotifs.map((n) => {
              const isRead = readNotifIds.includes(n.id);
              return (
                <div
                  key={n.id}
                  className={`rounded-xl border px-3.5 py-2.5 flex items-start justify-between gap-3 transition-colors ${
                    isRead
                      ? 'border-[#16404A]/70 bg-[#091929]/50 opacity-70'
                      : n.tone === 'warn'
                      ? 'border-amber-500/40 bg-amber-950/25'
                      : n.tone === 'mint'
                      ? 'border-[#00BFA5]/50 bg-[#091929]'
                      : 'border-[#16404A] bg-[#091929]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (n.enquiryId && onOpenEnquiry) {
                        onOpenEnquiry(n.enquiryId);
                      } else {
                        onJumpTab(n.tab);
                      }
                    }}
                    className="text-left min-w-0 flex-1 space-y-0.5 cursor-pointer"
                  >
                    <p
                      className={`text-xs font-semibold ${
                        n.tone === 'warn'
                          ? 'text-amber-200'
                          : n.tone === 'mint'
                          ? 'text-[#00F6C5]'
                          : 'text-[#F4F7FA]'
                      }`}
                    >
                      {n.label}
                    </p>
                    <p className="text-[11px] text-[#AABBC7] truncate">{n.detail}</p>
                  </button>
                  {!isRead && (
                    <button
                      type="button"
                      title="Mark as read"
                      aria-label={`Mark notification read: ${n.label}`}
                      onClick={() => markNotifRead(n.id)}
                      className="text-[11px] text-[#AABBC7] hover:text-[#00F6C5] px-2 py-1 rounded border border-[#16404A] shrink-0 cursor-pointer"
                    >
                      Read
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Enquiries & Recent Quotations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Enquiries */}
        <section className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#F4F7FA]">Recent Enquiries</h2>
            <button
              type="button"
              onClick={() => onJumpTab('enquiries')}
              className="text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
            >
              View All →
            </button>
          </div>
          {recentEnquiries.length === 0 ? (
            <p className="text-xs text-[#AABBC7] py-8 text-center">
              No contact enquiries received yet.
            </p>
          ) : (
            <div className="divide-y divide-[#16404A]">
              {recentEnquiries.map((enq) => (
                <button
                  key={enq.id}
                  type="button"
                  onClick={() => (onOpenEnquiry ? onOpenEnquiry(enq.id) : onJumpTab('enquiries'))}
                  className="w-full text-left py-3 px-2 -mx-2 rounded-lg hover:bg-[#16404A]/45 transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F7FA] truncate">{enq.fullName}</p>
                      <p className="text-[11px] text-[#AABBC7] truncate">
                        {enq.email}
                        {enq.phone ? ` · ${enq.phone}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${statusBadgeClass(enq.status)}`}
                    >
                      {enq.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#AABBC7] truncate">{enq.subject}</span>
                    <span className="text-[11px] text-[#AABBC7] whitespace-nowrap shrink-0">
                      {formatDate(enq.createdAt)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Quotations */}
        <section className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#F4F7FA]">Recent Quotations</h2>
            <button
              type="button"
              onClick={() => onJumpTab('quotes')}
              className="text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
            >
              View All →
            </button>
          </div>
          {recentQuotes.length === 0 ? (
            <p className="text-xs text-[#AABBC7] py-8 text-center">
              No quotations created yet.
            </p>
          ) : (
            <div className="divide-y divide-[#16404A]">
              {recentQuotes.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => (onOpenQuote ? onOpenQuote(q) : onJumpTab('quotes'))}
                  className="w-full text-left py-3 px-2 -mx-2 rounded-lg hover:bg-[#16404A]/45 transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F7FA] truncate">
                        <span className="font-mono text-xs text-[#00F6C5] mr-2">{q.referenceId}</span>
                        {q.fullName}
                      </p>
                      <p className="text-[11px] text-[#AABBC7]">
                        Created {formatDate(q.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${statusBadgeClass(q.status)}`}
                    >
                      {q.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#AABBC7] truncate">
                      {q.projectTitle || q.selectedServices?.[0]?.title || 'Custom quotation'}
                    </span>
                    <span className="font-semibold text-[#F4F7FA] tabular-nums whitespace-nowrap shrink-0">
                      {formatMoney(q.totalKes, currency)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Project Overview (Active / Overdue / Completed) */}
      <section className="bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#F4F7FA]">Project Overview</h2>
          <div className="flex items-center gap-2">
            {(
              [
                { id: 'active', label: `Active (${activeProjectsList.length})` },
                { id: 'overdue', label: `Overdue (${overdueProjectsList.length})` },
                { id: 'completed', label: `Completed (${completedProjectsList.length})` },
              ] as const
            ).map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => setProjectTab(pt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  projectTab === pt.id
                    ? pt.id === 'overdue'
                      ? 'bg-rose-500/20 text-rose-200 border-rose-500/50 font-semibold'
                      : 'bg-[#00F6C5] text-[#091929] border-[#00F6C5] font-semibold'
                    : 'bg-[#091929] text-[#AABBC7] border-[#16404A] hover:text-[#F4F7FA]'
                }`}
              >
                {pt.label}
              </button>
            ))}
          </div>
        </div>

        {displayedProjects.length === 0 ? (
          <p className="text-xs text-[#AABBC7] py-6 text-center">
            {projectTab === 'active'
              ? 'No active projects right now.'
              : projectTab === 'overdue'
              ? 'No overdue projects — all active timelines are on track.'
              : 'No completed projects recorded yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {displayedProjects.slice(0, 6).map((proj) => {
              const isOverdue =
                !EXCLUDED_ACTIVE_PROJECT_STATUSES.has(proj.status as string) &&
                Boolean(proj.expectedCompletionDate) &&
                (proj.expectedCompletionDate as string) < todayKey;
              const pct = Math.max(0, Math.min(100, Math.round(Number(proj.progressPct) || 0)));

              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => onJumpTab('projects')}
                  className={`text-left rounded-xl border p-4 space-y-3 transition-colors cursor-pointer ${
                    isOverdue
                      ? 'border-rose-500/40 bg-rose-950/15 hover:border-rose-400/70'
                      : 'border-[#16404A] bg-[#091929] hover:border-[#00F6C5]/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F4F7FA] truncate">{proj.title}</p>
                      <p className="text-[11px] text-[#AABBC7] truncate">
                        {proj.clientName}
                        {proj.businessName ? ` · ${proj.businessName}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${statusBadgeClass(
                        isOverdue ? 'Overdue' : proj.status,
                      )}`}
                    >
                      {isOverdue ? 'Overdue' : proj.status}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#AABBC7]">Progress</span>
                      <span className="font-semibold text-[#F4F7FA] tabular-nums">{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#0F2532] border border-[#16404A] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isOverdue ? 'bg-rose-400' : 'bg-[#00F6C5]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#AABBC7]">
                    <span>Start: {proj.startDate ? formatDate(`${proj.startDate}T12:00:00`) : '—'}</span>
                    <span className={isOverdue ? 'text-rose-200 font-medium' : ''}>
                      Due: {proj.expectedCompletionDate ? formatDate(`${proj.expectedCompletionDate}T12:00:00`) : '—'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        {displayedProjects.length > 6 && (
          <div className="text-right">
            <button
              type="button"
              onClick={() => onJumpTab('projects')}
              className="text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
            >
              View all {displayedProjects.length} projects →
            </button>
          </div>
        )}
      </section>

      {/* Recent Activities & Analytics Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Activities */}
        <section className="lg:col-span-6 bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#F4F7FA] inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#00F6C5]" />
              Recent Activities
            </h2>
            <button
              type="button"
              onClick={() => onJumpTab('settings')}
              className="text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
            >
              Audit log
            </button>
          </div>

          {recentActivities.length === 0 ? (
            <p className="text-xs text-[#AABBC7] py-8 text-center">
              No activity recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#16404A] max-h-96 overflow-y-auto pr-1">
              {recentActivities.map((act) => (
                <li key={act.id} className="py-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-[#F4F7FA] leading-relaxed">{act.summary}</p>
                    <button
                      type="button"
                      onClick={() => onJumpTab(act.tab)}
                      className="text-[10px] font-medium px-2 py-0.5 rounded-md border border-[#16404A] bg-[#091929] text-[#AABBC7] hover:text-[#00F6C5] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {act.tag}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#AABBC7]">
                    {act.actor} · {formatDateTime(act.timestamp)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Analytics Summary */}
        <section className="lg:col-span-6 bg-[#0F2532] border border-[#16404A] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#F4F7FA] inline-flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#00F6C5]" />
              Analytics Summary
            </h2>
            <button
              type="button"
              onClick={() => onJumpTab('analytics')}
              className="text-xs font-semibold text-[#00F6C5] hover:text-[#00BFA5] cursor-pointer"
            >
              Full Analytics →
            </button>
          </div>

          {!analyticsSummary.hasData ? (
            <div className="rounded-xl border border-[#16404A] bg-[#091929] p-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-[#F4F7FA]">
                Analytics data is not yet available for this date range.
              </p>
              <p className="text-xs text-[#AABBC7]">
                Visits, traffic sources, top pages, and device breakdowns appear automatically as people browse your live website.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#091929] border border-[#16404A] p-3">
                  <p className="text-[11px] text-[#AABBC7]">Total Visits</p>
                  <p className="text-xl font-semibold text-[#F4F7FA] tabular-nums">
                    {analyticsSummary.totalVisits}
                  </p>
                </div>
                <div className="rounded-xl bg-[#091929] border border-[#16404A] p-3">
                  <p className="text-[11px] text-[#AABBC7]">Unique Visitors</p>
                  <p className="text-xl font-semibold text-[#00F6C5] tabular-nums">
                    {analyticsSummary.uniqueVisitors}
                  </p>
                </div>
                <div className="rounded-xl bg-[#091929] border border-[#16404A] p-3">
                  <p className="text-[11px] text-[#AABBC7]">Service Views</p>
                  <p className="text-xl font-semibold text-[#F4F7FA] tabular-nums">
                    {analyticsSummary.totalServiceViews}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#F4F7FA]">Most Visited Pages</p>
                  {analyticsSummary.topPages.length === 0 ? (
                    <p className="text-[11px] text-[#AABBC7]">No page views recorded.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {analyticsSummary.topPages.map(([path, count]) => (
                        <li key={path} className="flex items-center justify-between text-xs gap-2">
                          <span className="font-mono text-[#AABBC7] truncate">{path}</span>
                          <span className="text-[#F4F7FA] font-semibold tabular-nums shrink-0">{count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#F4F7FA]">Most Viewed Services</p>
                  {analyticsSummary.topServices.length === 0 ? (
                    <p className="text-[11px] text-[#AABBC7]">No service views in range.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {analyticsSummary.topServices.map(([title, count]) => (
                        <li key={title} className="flex items-center justify-between text-xs gap-2">
                          <span className="text-[#AABBC7] truncate">{title}</span>
                          <span className="text-[#F4F7FA] font-semibold tabular-nums shrink-0">{count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#16404A]">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#F4F7FA]">Traffic Sources</p>
                  <div className="space-y-1.5">
                    {analyticsSummary.sources.map(([src, count]) => {
                      const pct = analyticsSummary.totalVisits > 0
                        ? Math.round((count / analyticsSummary.totalVisits) * 100)
                        : 0;
                      return (
                        <div key={src} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#AABBC7]">{src}</span>
                            <span className="text-[#F4F7FA] tabular-nums">{count} ({pct}%)</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#091929] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#00BFA5]"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#F4F7FA]">Device Categories</p>
                  <div className="space-y-1.5">
                    {analyticsSummary.devices.map(([dev, count]) => {
                      const pct = analyticsSummary.totalVisits > 0
                        ? Math.round((count / analyticsSummary.totalVisits) * 100)
                        : 0;
                      return (
                        <div key={dev} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#AABBC7]">{dev}</span>
                            <span className="text-[#F4F7FA] tabular-nums">{count} ({pct}%)</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#091929] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#00F6C5]"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
