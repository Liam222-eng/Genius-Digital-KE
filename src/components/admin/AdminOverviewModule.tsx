import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Briefcase,
  Check,
  CheckCheck,
  Clock,
  Eye,
  FileSpreadsheet,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  Mail,
  MousePointerClick,
  Radio,
  Receipt,
  RefreshCw,
  Search,
  Share2,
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
  LiveVisitorSnapshot,
  PortalProjectRecord,
  QuoteRecord,
  ServiceItem,
} from '../../types/models';
import { formatDate, formatDateTime, formatKes } from '../../lib/format';
import {
  BusinessPipelineBars,
  FinancialMixBars,
  TrafficSourcesDonut,
  TrafficTrendChart,
} from './AdminCharts';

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
  liveVisitors?: LiveVisitorSnapshot | null;
  analyticsStorageMode?: 'server_file' | 'memory_ephemeral' | 'firestore_only';
  publishedServicesCount?: number;
  websiteVisits30d?: number;
  unreadClientMessages?: number;
  currency?: string;
  adminUid?: string;
  settingsExists: boolean;
  seeding: boolean;
  loadError?: string;
  refreshing?: boolean;
  restrictedModules?: string[];
  onRefresh?: () => Promise<void> | void;
  onSeed: () => Promise<void>;
  onJumpTab: (tab: string) => void;
  onOpenEnquiry?: (enquiryId: string) => void;
  onOpenQuote?: (quote: QuoteRecord) => void;
  onQuickAction?: (action: OverviewQuickAction) => void;
  completeness?: {
    clientsComplete?: boolean;
    projectsComplete?: boolean;
    invoicesComplete?: boolean;
    paymentsComplete?: boolean;
    filesComplete?: boolean;
    messagesComplete?: boolean;
    quotesComplete?: boolean;
    enquiriesComplete?: boolean;
    aggregatesProjectsScanned?: number;
    aggregatesProjectsTotal?: number;
    aggregatesTruncated?: boolean;
  };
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

  const sDate = customStart
    ? new Date(`${customStart}T00:00:00`)
    : new Date(startOfToday.getTime() - 29 * 86400000);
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
    return 'border-[#008975]/30 bg-[#ECFDF8] text-[#007564] dark:border-[#00F6C5]/40 dark:bg-[#00F6C5]/10 dark:text-[#00F6C5]';
  }
  if (status === 'Overdue' || status === 'Declined' || status === 'Failed' || status === 'Reversed') {
    return 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200';
  }
  if (status === 'New' || status === 'Sent to Customer' || status === 'Pending Verification') {
    return 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200';
  }
  if (status === 'In Progress' || status === 'Partially Paid' || status === 'Reviewing' || status === 'Quote Prepared') {
    return 'border-sky-300 bg-sky-50 text-sky-800 dark:border-[#00BFA5]/40 dark:bg-[#091929] dark:text-[#F4F7FA]';
  }
  return 'border-[#DCE5EE] bg-[#F4F7FA] text-[#475569] dark:border-[#16404A] dark:bg-[#091929] dark:text-[#AABBC7]';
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

function classifyChannel(source: string): 'organic' | 'direct' | 'social' | 'referral' | 'other' {
  const s = (source || '').trim().toLowerCase();
  if (!s || s === 'direct') return 'direct';
  if (s.includes('search') || s.includes('google') || s.includes('bing') || s.includes('organic')) {
    return 'organic';
  }
  if (
    s.includes('social') ||
    s.includes('facebook') ||
    s.includes('instagram') ||
    s.includes('twitter') ||
    s.includes('linkedin') ||
    s.includes('tiktok') ||
    s.includes('whatsapp') ||
    s.includes('youtube')
  ) {
    return 'social';
  }
  if (s.includes('referral')) return 'referral';
  return 'other';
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
  liveVisitors = null,
  analyticsStorageMode,
  publishedServicesCount,
  unreadClientMessages,
  currency = 'KES',
  adminUid,
  settingsExists,
  loadError,
  refreshing = false,
  restrictedModules = [],
  onRefresh,
  onJumpTab,
  onOpenEnquiry,
  onOpenQuote,
  onQuickAction,
  completeness,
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

  const restrictedSet = useMemo(() => new Set(restrictedModules), [restrictedModules]);
  const isRestricted = (mod: string) => restrictedSet.has(mod);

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

  // Invoices & Financials (exclude Draft/Void/Cancelled; never count quotes as revenue)
  const activeInvoices = useMemo(
    () => invoices.filter((x) => !EXCLUDED_INVOICE_STATUSES.has(x.invoice.paymentStatus)),
    [invoices],
  );

  const outstandingInvoicesList = useMemo(
    () =>
      activeInvoices.filter((x) => {
        const balance = Math.max(
          0,
          Number(x.invoice.balanceKes ?? (x.invoice.totalKes - x.invoice.amountPaidKes)) || 0,
        );
        return x.invoice.paymentStatus !== 'Paid' && balance > 0;
      }),
    [activeInvoices],
  );

  const outstandingBalanceTotal = useMemo(
    () =>
      outstandingInvoicesList.reduce((sum, x) => {
        const balance = Math.max(
          0,
          Number(x.invoice.balanceKes ?? (x.invoice.totalKes - x.invoice.amountPaidKes)) || 0,
        );
        return sum + balance;
      }, 0),
    [outstandingInvoicesList],
  );

  const invoicedInRange = useMemo(
    () =>
      activeInvoices.filter((x) =>
        inRange(
          x.invoice.issueDate ? `${x.invoice.issueDate}T12:00:00` : x.invoice.createdAt,
          range.startMs,
          range.endMs,
        ),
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

  // Verified Payments ONLY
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

  const clientsComplete = completeness?.clientsComplete ?? true;
  const projectsComplete = completeness?.projectsComplete ?? true;
  const invoicesComplete = completeness?.invoicesComplete ?? true;
  const paymentsComplete = completeness?.paymentsComplete ?? true;
  const quotesComplete = completeness?.quotesComplete ?? true;
  const enquiriesComplete = completeness?.enquiriesComplete ?? true;
  const aggHint =
    completeness?.aggregatesTruncated &&
    typeof completeness.aggregatesProjectsScanned === 'number' &&
    typeof completeness.aggregatesProjectsTotal === 'number'
      ? `first ${completeness.aggregatesProjectsScanned} of ${completeness.aggregatesProjectsTotal} projects`
      : 'partial loaded set';

  // --- Stat Cards (softly coloured in Light mode, Deep Teal glass in Dark mode) ---
  const statCards: Array<{
    label: string;
    value: string;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
    tab: string;
    toneClass: string;
    iconWrapClass: string;
    restricted: boolean;
  }> = [
    {
      label: 'Total Customers',
      value: isRestricted('customers')
        ? '—'
        : clientsComplete
        ? String(totalUniqueCustomers)
        : `${totalUniqueCustomers}+`,
      sub: isRestricted('customers')
        ? 'Restricted for your role'
        : clientsComplete
        ? 'Unique client records'
        : 'Partial loaded set — more exist',
      icon: Users,
      tab: 'customers',
      toneClass: 'gd-stat-sky',
      iconWrapClass: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
      restricted: isRestricted('customers'),
    },
    {
      label: 'New Enquiries',
      value: isRestricted('enquiries')
        ? '—'
        : enquiriesComplete
        ? String(newEnquiriesInRange.length)
        : `${newEnquiriesInRange.length}+`,
      sub: isRestricted('enquiries')
        ? 'Restricted for your role'
        : enquiriesComplete
        ? `${allNewEnquiries.length} open total`
        : `${allNewEnquiries.length}+ open (latest 150 loaded)`,
      icon: Mail,
      tab: 'enquiries',
      toneClass: 'gd-stat-mint',
      iconWrapClass: 'bg-emerald-100 text-[#007564] dark:bg-[#00F6C5]/15 dark:text-[#00F6C5]',
      restricted: isRestricted('enquiries'),
    },
    {
      label: 'Pending Quotations',
      value: isRestricted('quotes')
        ? '—'
        : quotesComplete
        ? String(pendingQuotes.length)
        : `${pendingQuotes.length}+`,
      sub: isRestricted('quotes')
        ? 'Restricted for your role'
        : quotesComplete
        ? `${quotes.filter((q) => q.status === 'Sent to Customer').length} awaiting decision`
        : `${quotes.filter((q) => q.status === 'Sent to Customer').length}+ awaiting (latest 150 loaded)`,
      icon: FileSpreadsheet,
      tab: 'quotes',
      toneClass: 'gd-stat-teal',
      iconWrapClass: 'bg-teal-100 text-teal-800 dark:bg-[#00BFA5]/15 dark:text-[#00BFA5]',
      restricted: isRestricted('quotes'),
    },
    {
      label: 'Active Projects',
      value: isRestricted('projects')
        ? '—'
        : projectsComplete
        ? String(activeProjectsList.length)
        : `${activeProjectsList.length}+`,
      sub: isRestricted('projects')
        ? 'Restricted for your role'
        : !projectsComplete
        ? 'Partial loaded set — more exist'
        : overdueProjectsList.length > 0
        ? `${overdueProjectsList.length} overdue`
        : 'All on schedule',
      icon: Briefcase,
      tab: 'projects',
      toneClass: 'gd-stat-sky',
      iconWrapClass: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
      restricted: isRestricted('projects'),
    },
    {
      label: 'Completed Projects',
      value: isRestricted('projects')
        ? '—'
        : projectsComplete
        ? String(completedProjectsList.length)
        : `${completedProjectsList.length}+`,
      sub: isRestricted('projects')
        ? 'Restricted for your role'
        : projectsComplete
        ? 'Delivered & closed'
        : 'Partial loaded set — more exist',
      icon: Check,
      tab: 'projects',
      toneClass: 'gd-stat-mint',
      iconWrapClass: 'bg-emerald-100 text-[#007564] dark:bg-[#00F6C5]/15 dark:text-[#00F6C5]',
      restricted: isRestricted('projects'),
    },
    {
      label: 'Published Services',
      value: isRestricted('services') ? '—' : String(livePublishedServicesCount),
      sub: isRestricted('services') ? 'Restricted for your role' : 'Visible on public site',
      icon: Layers,
      tab: 'services',
      toneClass: 'gd-stat-teal',
      iconWrapClass: 'bg-teal-100 text-teal-800 dark:bg-[#00BFA5]/15 dark:text-[#00BFA5]',
      restricted: isRestricted('services'),
    },
    {
      label: 'Outstanding Invoices',
      value: isRestricted('invoices')
        ? '—'
        : invoicesComplete
        ? formatMoney(outstandingBalanceTotal, currency)
        : `${formatMoney(outstandingBalanceTotal, currency)}+`,
      sub: isRestricted('invoices')
        ? 'Restricted for your role'
        : invoicesComplete
        ? `${outstandingInvoicesList.length} invoice${outstandingInvoicesList.length === 1 ? '' : 's'} unpaid`
        : `${outstandingInvoicesList.length}+ unpaid (${aggHint})`,
      icon: Receipt,
      tab: 'invoices',
      toneClass: 'gd-stat-amber',
      iconWrapClass: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
      restricted: isRestricted('invoices'),
    },
    {
      label: 'Verified Payments',
      value: isRestricted('payments')
        ? '—'
        : paymentsComplete
        ? formatMoney(verifiedPaymentsTotalInRange, currency)
        : `${formatMoney(verifiedPaymentsTotalInRange, currency)}+`,
      sub: isRestricted('payments')
        ? 'Restricted for your role'
        : paymentsComplete
        ? `${formatMoney(verifiedPaymentsAllTimeTotal, currency)} all-time`
        : `${formatMoney(verifiedPaymentsAllTimeTotal, currency)}+ loaded (${aggHint})`,
      icon: Wallet,
      tab: 'payments',
      toneClass: 'gd-stat-mint',
      iconWrapClass: 'bg-emerald-100 text-[#007564] dark:bg-[#00F6C5]/15 dark:text-[#00F6C5]',
      restricted: isRestricted('payments'),
    },
  ];

  // --- Recent Records ---
  const recentEnquiries = useMemo(
    () =>
      [...enquiries]
        .sort((a, b) => (parseIsoMs(b.createdAt) || 0) - (parseIsoMs(a.createdAt) || 0))
        .slice(0, 6),
    [enquiries],
  );

  const recentQuotes = useMemo(
    () =>
      [...quotes]
        .sort((a, b) => (parseIsoMs(b.createdAt) || 0) - (parseIsoMs(a.createdAt) || 0))
        .slice(0, 6),
    [quotes],
  );

  // --- Notifications (real event-based alerts, persistent read state per admin) ---
  const notifications = useMemo<DerivedNotification[]>(() => {
    const items: DerivedNotification[] = [];

    if (
      !isRestricted('starter') &&
      !isRestricted('services') &&
      (!settingsExists || (services.length === 0 && (publishedServicesCount ?? 0) === 0))
    ) {
      items.push({
        id: 'sys:starter-unpublished',
        label: 'Starter website content is not yet published',
        detail: 'Review or publish services, FAQs, and settings from Starter Content.',
        tab: 'starter',
        tone: 'warn',
      });
    }

    if (!isRestricted('projects') && overdueProjectsList.length > 0) {
      items.push({
        id: `proj:overdue:${overdueProjectsList.map((p) => p.id).sort().join(',')}`,
        label: `${overdueProjectsList.length} overdue project${overdueProjectsList.length === 1 ? '' : 's'}`,
        detail: `Past expected completion date: ${overdueProjectsList.slice(0, 2).map((p) => p.title).join(', ')}`,
        tab: 'projects',
        tone: 'warn',
      });
    }

    if (!isRestricted('invoices')) {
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
    }

    if (!isRestricted('payments')) {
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
    }

    if (!isRestricted('enquiries') && allNewEnquiries.length > 0) {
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

    if (!isRestricted('quotes')) {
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
    }

    if (!isRestricted('messages') && unreadMsgCount > 0) {
      items.push({
        id: `msg:unread:${unreadMsgCount}`,
        label: `${unreadMsgCount} unread client portal message${unreadMsgCount === 1 ? '' : 's'}`,
        detail: 'Reply promptly from Client Messages.',
        tab: 'messages',
        tone: 'mint',
      });
    }

    if (!isRestricted('cyber') && openCyberCount > 0) {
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
    restrictedSet,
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

  // --- Unified Recent Administrative Activities ---
  const recentActivities = useMemo<UnifiedActivity[]>(() => {
    const list: UnifiedActivity[] = [];

    if (!isRestricted('settings')) {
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
    }

    if (!isRestricted('enquiries')) {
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
    }

    if (!isRestricted('quotes')) {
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
    }

    if (!isRestricted('payments')) {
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
    }

    return list
      .filter((x) => x.ms > 0)
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 12);
  }, [restrictedSet, auditLogs, enquiries, quotes, payments, currency]);

  // --- Website Traffic & Channel Analytics (real analyticsEvents filtered by date range) ---
  const analyticsSummary = useMemo(() => {
    const filtered = analyticsEvents.filter(
      (ev) => ev.dateKey >= range.startKey && ev.dateKey <= range.endKey,
    );
    const pageViews = filtered.filter((ev) => ev.type === 'page_view');
    const serviceViews = filtered.filter((ev) => ev.type === 'service_view');
    const uniqueVisitors = new Set(pageViews.map((ev) => ev.visitorId)).size;

    const channelVisitors = {
      organic: new Set<string>(),
      direct: new Set<string>(),
      social: new Set<string>(),
      referral: new Set<string>(),
      campaign: new Set<string>(),
    };
    const channelViews = {
      organic: 0,
      direct: 0,
      social: 0,
      referral: 0,
      campaign: 0,
    };

    for (const ev of pageViews) {
      const s = (ev.source || '').trim().toLowerCase();
      let ch: 'organic' | 'direct' | 'social' | 'referral' | 'campaign' = 'direct';
      if (s === 'campaign') ch = 'campaign';
      else {
        const mapped = classifyChannel(ev.source);
        ch = mapped === 'other' ? 'direct' : mapped;
      }
      channelViews[ch] += 1;
      if (ev.visitorId) channelVisitors[ch].add(ev.visitorId);
    }

    const countBy = (arr: string[]) => {
      const map = new Map<string, number>();
      for (const key of arr) {
        const clean = key || 'Unknown';
        map.set(clean, (map.get(clean) || 0) + 1);
      }
      return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    };

    const topPages = countBy(pageViews.map((e) => e.path)).slice(0, 6);
    const topServices = countBy(
      serviceViews.map((e) => e.serviceTitle || e.serviceId || 'Service'),
    ).slice(0, 6);
    const sources = countBy(pageViews.map((e) => e.source)).map(([name, count]) => ({
      name,
      count,
    }));
    const devices = countBy(pageViews.map((e) => e.device));

    return {
      totalVisits: pageViews.length,
      uniqueVisitors,
      totalServiceViews: serviceViews.length,
      organicVisitors: channelVisitors.organic.size || channelViews.organic,
      directVisitors: channelVisitors.direct.size || channelViews.direct,
      socialVisitors: channelVisitors.social.size || channelViews.social,
      referralVisitors: channelVisitors.referral.size || channelViews.referral,
      campaignVisitors: channelVisitors.campaign.size || channelViews.campaign,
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
    module: string;
  }> = [
    { id: 'add-customer', label: 'Add Customer', icon: UserPlus, module: 'customers' },
    { id: 'view-enquiries', label: 'View Enquiries', icon: Mail, module: 'enquiries' },
    { id: 'create-quote', label: 'Create Quotation', icon: FileSpreadsheet, module: 'quotes' },
    { id: 'create-project', label: 'Create Project', icon: FolderPlus, module: 'projects' },
    { id: 'create-invoice', label: 'Create Invoice', icon: Receipt, module: 'invoices' },
    { id: 'open-media', label: 'Open Media Library', icon: ImageIcon, module: 'media' },
    { id: 'manage-services', label: 'Manage Services', icon: Layers, module: 'services' },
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

  const analyticsRestricted = isRestricted('analytics');

  const trafficMetrics: Array<{
    label: string;
    value: string;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
    unavailable?: boolean;
  }> = [
    {
      label: 'Total Website Visitors',
      value: analyticsRestricted ? 'Restricted' : String(analyticsSummary.uniqueVisitors),
      sub: analyticsRestricted ? 'Analytics access required' : 'Unique visitors in period',
      icon: Globe,
    },
    {
      label: 'Page Views',
      value: analyticsRestricted ? 'Restricted' : String(analyticsSummary.totalVisits),
      sub: analyticsRestricted
        ? 'Analytics access required'
        : `${analyticsSummary.totalServiceViews} service views`,
      icon: Eye,
    },
    {
      label: 'Organic Search',
      value: analyticsRestricted ? 'Restricted' : String(analyticsSummary.organicVisitors),
      sub: analyticsRestricted ? 'Analytics access required' : 'Search engine arrivals',
      icon: Search,
    },
    {
      label: 'Direct Visitors',
      value: analyticsRestricted ? 'Restricted' : String(analyticsSummary.directVisitors),
      sub: analyticsRestricted ? 'Analytics access required' : 'Typed URL & bookmarks',
      icon: MousePointerClick,
    },
    {
      label: 'Social Visitors',
      value: analyticsRestricted ? 'Restricted' : String(analyticsSummary.socialVisitors),
      sub: analyticsRestricted ? 'Analytics access required' : 'Social & WhatsApp links',
      icon: Share2,
    },
    {
      label: 'Referral Visitors',
      value: analyticsRestricted ? 'Restricted' : String(analyticsSummary.referralVisitors),
      sub: analyticsRestricted
        ? 'Analytics access required'
        : analyticsSummary.campaignVisitors > 0
        ? `+${analyticsSummary.campaignVisitors} campaign`
        : 'External site referrals',
      icon: Link2,
    },
    {
      label: 'Live Visitors',
      value: analyticsRestricted
        ? 'Restricted'
        : liveVisitors
        ? String(liveVisitors.count)
        : '—',
      sub: analyticsRestricted
        ? 'Analytics access required'
        : liveVisitors
        ? `${liveVisitors.activeSessions} active session${liveVisitors.activeSessions === 1 ? '' : 's'} (${Math.round(liveVisitors.timeoutSeconds / 60)}m window)`
        : 'Live feed unavailable',
      icon: Radio,
      unavailable: !analyticsRestricted && !liveVisitors,
    },
  ];

  const pipelineItems = [
    {
      label: 'Enquiries',
      count: enquiries.length,
      sub: `${allNewEnquiries.length} new`,
      barClass: 'bg-[#008975] dark:bg-[#00F6C5]',
      restricted: isRestricted('enquiries'),
      tab: 'enquiries',
    },
    {
      label: 'Quotations',
      count: quotes.length,
      sub: `${pendingQuotes.length} pending`,
      barClass: 'bg-[#0284C7] dark:bg-[#38BDF8]',
      restricted: isRestricted('quotes'),
      tab: 'quotes',
    },
    {
      label: 'Projects',
      count: projects.length,
      sub: `${activeProjectsList.length} active`,
      barClass: 'bg-[#00BFA5]',
      restricted: isRestricted('projects'),
      tab: 'projects',
    },
    {
      label: 'Invoices',
      count: activeInvoices.length,
      sub: `${outstandingInvoicesList.length} unpaid`,
      barClass: 'bg-[#D97706] dark:bg-[#FBBF24]',
      restricted: isRestricted('invoices'),
      tab: 'invoices',
    },
    {
      label: 'Payments',
      count: payments.filter((p) => p.payment.status === 'Verified').length,
      sub: `${pendingPaymentVerifications.length} pending verification`,
      barClass: 'bg-[#007564] dark:bg-[#00F6C5]',
      restricted: isRestricted('payments'),
      tab: 'payments',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Persistent Error Banner */}
      {loadError && (
        <div
          role="alert"
          className="bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-500/40 rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-xs text-rose-800 dark:text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-300" />
            <span>{loadError}</span>
          </div>
          {onRefresh && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void onRefresh()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-100 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-400/40 text-rose-800 dark:text-rose-100 hover:bg-rose-200 dark:hover:bg-rose-500/30 cursor-pointer disabled:opacity-60"
            >
              {refreshing ? 'Retrying...' : 'Retry'}
            </button>
          )}
        </div>
      )}

      {/* Date Range Toolbar & Manual Refresh */}
      <div className="gd-admin-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {DATE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  preset === p.id
                    ? 'gd-admin-btn-primary font-semibold'
                    : 'bg-[#F8FAFC] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975]/50 dark:hover:border-[#00BFA5]/60 hover:text-[#091929] dark:hover:text-[#F4F7FA]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#AABBC7]">
                From
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg gd-input"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#AABBC7]">
                To
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-lg gd-input"
                />
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
          <span className="text-[11px] text-[#64748B] dark:text-[#AABBC7] whitespace-nowrap">
            Period:{' '}
            <strong className="text-[#091929] dark:text-[#F4F7FA] font-semibold">
              {range.label}
            </strong>
          </span>
          {onRefresh && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void onRefresh()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium gd-btn-secondary cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#008975] dark:text-[#00F6C5] ${
                  refreshing ? 'animate-spin' : ''
                }`}
              />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          )}
        </div>
      </div>

      {/* Primary Business KPI Strip (8 Softly Coloured Cards in Light, Deep Teal Glass in Dark) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              disabled={card.restricted}
              onClick={() => onJumpTab(card.tab)}
              className={`group text-left border rounded-2xl p-4 sm:p-5 space-y-3 transition-all cursor-pointer disabled:cursor-default disabled:opacity-75 hover:border-[#008975]/60 dark:hover:border-[#00F6C5]/55 hover:-translate-y-0.5 disabled:hover:translate-y-0 ${card.toneClass}`}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-[#475569] dark:text-[#AABBC7]">
                  {card.label}
                </p>
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.iconWrapClass}`}
                >
                  {card.restricted ? (
                    <Lock className="w-4 h-4" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </span>
              </div>
              <p className="text-2xl font-bold text-[#091929] dark:text-[#F4F7FA] tabular-nums leading-tight tracking-tight">
                {card.value}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7] flex items-center justify-between gap-1">
                <span className="truncate">{card.sub}</span>
                {!card.restricted && (
                  <ArrowRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:text-[#008975] dark:group-hover:text-[#00F6C5] transition-opacity shrink-0" />
                )}
              </p>
            </button>
          );
        })}
      </div>

      {/* Website Traffic & Analytics Overview (Prepared for all required analytics metrics, zero fake data) */}
      <section className="gd-admin-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] inline-flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
              Website Traffic &amp; Visitor Analytics
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#AABBC7] mt-0.5">
              First-party privacy-safe traffic analytics excluding administrators and bots.
              {analyticsStorageMode === 'memory_ephemeral'
                ? ' Server analytics currently run in ephemeral container memory.'
                : ''}
            </p>
          </div>
          {!analyticsRestricted && (
            <button
              type="button"
              onClick={() => onJumpTab('analytics')}
              className="text-xs font-semibold text-[#008975] hover:text-[#007564] dark:text-[#00F6C5] dark:hover:text-[#00BFA5] cursor-pointer whitespace-nowrap"
            >
              Open Full Analytics →
            </button>
          )}
        </div>

        {/* 7 Channel & Visitor Metric Slots */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {trafficMetrics.map((m) => {
            const Icon = m.icon;
            return (
              <div
                key={m.label}
                className={`rounded-xl border p-3.5 space-y-1.5 ${
                  m.unavailable
                    ? 'border-dashed border-[#CBD5E1] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/55'
                    : 'border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <p className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7] truncate">
                    {m.label}
                  </p>
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      m.unavailable
                        ? 'text-[#64748B] dark:text-[#AABBC7]'
                        : 'text-[#008975] dark:text-[#00F6C5]'
                    }`}
                  />
                </div>
                <p
                  className={`font-bold tabular-nums leading-tight ${
                    m.unavailable || analyticsRestricted
                      ? 'text-sm text-[#64748B] dark:text-[#AABBC7]'
                      : 'text-xl text-[#091929] dark:text-[#F4F7FA]'
                  }`}
                >
                  {m.value}
                </p>
                <p className="text-[10px] text-[#64748B] dark:text-[#AABBC7] leading-snug">
                  {m.sub}
                </p>
              </div>
            );
          })}
        </div>

        {/* Charts Row: Traffic Trend (8 cols) + Traffic Sources Donut (4 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1">
          <div className="lg:col-span-8 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#FFFFFF] dark:bg-[#091929]/65 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Visitor &amp; Page View Trend
              </h3>
              <span className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                {range.label}
              </span>
            </div>
            <TrafficTrendChart
              events={analyticsEvents}
              startKey={range.startKey}
              endKey={range.endKey}
              isRestricted={analyticsRestricted}
              onViewAnalytics={analyticsRestricted ? undefined : () => onJumpTab('analytics')}
            />
          </div>

          <div className="lg:col-span-4 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#FFFFFF] dark:bg-[#091929]/65 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Traffic Sources
            </h3>
            <TrafficSourcesDonut
              sources={analyticsSummary.sources}
              totalVisits={analyticsSummary.totalVisits}
              isRestricted={analyticsRestricted}
            />
          </div>
        </div>

        {/* Popular Website Pages, Most Viewed Services & Devices */}
        {!analyticsRestricted && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/60 p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Popular Website Pages
              </h3>
              {analyticsSummary.topPages.length === 0 ? (
                <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                  No page views recorded in this period.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {analyticsSummary.topPages.map(([path, count]) => (
                    <li key={path} className="flex items-center justify-between text-xs gap-2">
                      <span className="font-mono text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">
                        {path}
                      </span>
                      <span className="text-[#091929] dark:text-[#F4F7FA] font-semibold tabular-nums shrink-0">
                        {count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/60 p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Most Viewed Services
              </h3>
              {analyticsSummary.topServices.length === 0 ? (
                <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                  No service views recorded in this period.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {analyticsSummary.topServices.map(([title, count]) => (
                    <li key={title} className="flex items-center justify-between text-xs gap-2">
                      <span className="text-[#475569] dark:text-[#AABBC7] truncate">{title}</span>
                      <span className="text-[#091929] dark:text-[#F4F7FA] font-semibold tabular-nums shrink-0">
                        {count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/60 p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-[#091929] dark:text-[#F4F7FA]">
                Device Breakdown
              </h3>
              {analyticsSummary.devices.length === 0 ? (
                <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                  No device data recorded in this period.
                </p>
              ) : (
                <div className="space-y-2">
                  {analyticsSummary.devices.map(([dev, count]) => {
                    const pct =
                      analyticsSummary.totalVisits > 0
                        ? Math.round((count / analyticsSummary.totalVisits) * 100)
                        : 0;
                    return (
                      <div key={dev} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[#475569] dark:text-[#AABBC7]">{dev}</span>
                          <span className="text-[#091929] dark:text-[#F4F7FA] font-medium tabular-nums">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#16404A] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#008975] dark:bg-[#00F6C5]"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Revenue & Financial Summary */}
      <section className="gd-admin-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Revenue &amp; Financial Summary
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#AABBC7] mt-0.5">
              Quotation values are excluded from revenue. Only verified payments count as money received.
            </p>
          </div>
          <span className="text-[11px] font-medium text-[#475569] dark:text-[#AABBC7] border border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929] px-2.5 py-1 rounded-lg">
            Currency: {currency}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-xl gd-stat-mint border p-4 space-y-1">
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Verified Payments</p>
              <p className="text-lg font-bold text-[#007564] dark:text-[#00F6C5] tabular-nums">
                {isRestricted('payments')
                  ? 'Restricted'
                  : formatMoney(verifiedPaymentsTotalInRange, currency)}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                {isRestricted('payments')
                  ? 'Access required'
                  : `${verifiedPaymentsInRange.length} verified txn${verifiedPaymentsInRange.length === 1 ? '' : 's'}`}
              </p>
            </div>

            <div className="rounded-xl gd-stat-sky border p-4 space-y-1">
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Invoiced Amount</p>
              <p className="text-lg font-bold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                {isRestricted('invoices')
                  ? 'Restricted'
                  : formatMoney(invoicedAmountInRange, currency)}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                {isRestricted('invoices')
                  ? 'Access required'
                  : `${invoicedInRange.length} issued invoice${invoicedInRange.length === 1 ? '' : 's'}`}
              </p>
            </div>

            <div className="rounded-xl gd-stat-amber border p-4 space-y-1">
              <p className="text-xs text-[#475569] dark:text-[#AABBC7]">Outstanding Balance</p>
              <p className="text-lg font-bold text-amber-800 dark:text-amber-200 tabular-nums">
                {isRestricted('invoices')
                  ? 'Restricted'
                  : formatMoney(outstandingBalanceTotal, currency)}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                {isRestricted('invoices')
                  ? 'Access required'
                  : `${outstandingInvoicesList.length} open invoice${outstandingInvoicesList.length === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929]/65 p-4">
            <FinancialMixBars
              verifiedTotal={verifiedPaymentsTotalInRange}
              invoicedTotal={invoicedAmountInRange}
              outstandingTotal={outstandingBalanceTotal}
              currency={currency}
              isRestricted={isRestricted('invoices') || isRestricted('payments')}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <button
            type="button"
            disabled={isRestricted('invoices')}
            onClick={() => onJumpTab('invoices')}
            className="text-left rounded-xl border border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975]/50 dark:hover:border-[#00F6C5]/40 bg-[#F8FAFC] dark:bg-[#091929]/60 px-4 py-3 cursor-pointer transition-colors disabled:cursor-default disabled:opacity-70"
          >
            <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">Paid Invoices</p>
            <p className="text-lg font-bold text-[#007564] dark:text-[#00F6C5] tabular-nums">
              {isRestricted('invoices') ? '—' : invoiceCounts.paid}
            </p>
          </button>
          <button
            type="button"
            disabled={isRestricted('invoices')}
            onClick={() => onJumpTab('invoices')}
            className="text-left rounded-xl border border-[#DCE5EE] dark:border-[#16404A] hover:border-[#008975]/50 dark:hover:border-[#00BFA5]/50 bg-[#F8FAFC] dark:bg-[#091929]/60 px-4 py-3 cursor-pointer transition-colors disabled:cursor-default disabled:opacity-70"
          >
            <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">Partially Paid</p>
            <p className="text-lg font-bold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
              {isRestricted('invoices') ? '—' : invoiceCounts.partial}
            </p>
          </button>
          <button
            type="button"
            disabled={isRestricted('invoices')}
            onClick={() => onJumpTab('invoices')}
            className="text-left rounded-xl border border-[#DCE5EE] dark:border-[#16404A] hover:border-amber-400/70 dark:hover:border-amber-400/50 bg-[#F8FAFC] dark:bg-[#091929]/60 px-4 py-3 cursor-pointer transition-colors disabled:cursor-default disabled:opacity-70"
          >
            <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">Unpaid / Overdue</p>
            <p className="text-lg font-bold text-amber-800 dark:text-amber-200 tabular-nums">
              {isRestricted('invoices') ? (
                '—'
              ) : (
                <>
                  {invoiceCounts.unpaid}
                  {invoiceCounts.overdue > 0 && (
                    <span className="ml-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                      ({invoiceCounts.overdue} overdue)
                    </span>
                  )}
                </>
              )}
            </p>
          </button>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="gd-admin-card rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA]">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            const locked = isRestricted(qa.module);
            return (
              <button
                key={qa.id}
                type="button"
                disabled={locked}
                onClick={() => handleQuickAction(qa.id)}
                className="flex flex-col items-start gap-2 rounded-xl border border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929] hover:border-[#008975]/65 dark:hover:border-[#00F6C5]/70 hover:bg-[#ECFDF8] dark:hover:bg-[#16404A]/60 px-3 py-3 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[#F8FAFC] dark:disabled:hover:bg-[#091929]"
              >
                {locked ? (
                  <Lock className="w-4 h-4 text-[#64748B] dark:text-[#AABBC7]" />
                ) : (
                  <Icon className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
                )}
                <span className="text-xs font-medium text-[#091929] dark:text-[#F4F7FA] leading-snug">
                  {qa.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Notifications Panel */}
      <section className="gd-admin-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] inline-flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
            Actionable Alerts
            {unreadNotifs.length > 0 && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md gd-admin-btn-primary tabular-nums">
                {unreadNotifs.length}
              </span>
            )}
          </h2>
          <div className="flex items-center gap-3">
            {notifications.length > unreadNotifs.length && (
              <button
                type="button"
                onClick={() => setShowReadNotifs((v) => !v)}
                className="text-xs text-[#475569] dark:text-[#AABBC7] hover:text-[#091929] dark:hover:text-[#F4F7FA] cursor-pointer"
              >
                {showReadNotifs
                  ? 'Hide read'
                  : `Show read (${notifications.length - unreadNotifs.length})`}
              </button>
            )}
            {unreadNotifs.length > 0 && (
              <button
                type="button"
                onClick={markAllNotifsRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#008975] hover:text-[#007564] dark:text-[#00F6C5] dark:hover:text-[#00BFA5] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>
        </div>

        {visibleNotifs.length === 0 ? (
          <p className="text-xs text-[#64748B] dark:text-[#AABBC7] py-2">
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
                      ? 'border-[#E2E8F0] dark:border-[#16404A]/70 bg-[#F8FAFC] dark:bg-[#091929]/50 opacity-70'
                      : n.tone === 'warn'
                      ? 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/25'
                      : n.tone === 'mint'
                      ? 'border-[#99E9D8] bg-[#ECFDF8] dark:border-[#00BFA5]/50 dark:bg-[#091929]'
                      : 'border-[#DCE5EE] bg-[#F8FAFC] dark:border-[#16404A] dark:bg-[#091929]'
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
                          ? 'text-amber-900 dark:text-amber-200'
                          : n.tone === 'mint'
                          ? 'text-[#007564] dark:text-[#00F6C5]'
                          : 'text-[#091929] dark:text-[#F4F7FA]'
                      }`}
                    >
                      {n.label}
                    </p>
                    <p className="text-[11px] text-[#475569] dark:text-[#AABBC7] truncate">
                      {n.detail}
                    </p>
                  </button>
                  {!isRead && (
                    <button
                      type="button"
                      title="Mark as read"
                      aria-label={`Mark notification read: ${n.label}`}
                      onClick={() => markNotifRead(n.id)}
                      className="text-[11px] text-[#475569] dark:text-[#AABBC7] hover:text-[#008975] dark:hover:text-[#00F6C5] px-2 py-1 rounded border border-[#CBD5E1] dark:border-[#16404A] bg-white dark:bg-transparent shrink-0 cursor-pointer"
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
        <section className="gd-admin-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Recent Enquiries
            </h2>
            {!isRestricted('enquiries') && (
              <button
                type="button"
                onClick={() => onJumpTab('enquiries')}
                className="text-xs font-semibold text-[#008975] hover:text-[#007564] dark:text-[#00F6C5] dark:hover:text-[#00BFA5] cursor-pointer"
              >
                View All →
              </button>
            )}
          </div>
          {isRestricted('enquiries') ? (
            <p className="text-xs text-[#64748B] dark:text-[#AABBC7] py-8 text-center">
              Enquiries are restricted for your role.
            </p>
          ) : recentEnquiries.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#AABBC7] py-8 text-center">
              No contact enquiries received yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#16404A]">
              {recentEnquiries.map((enq) => (
                <button
                  key={enq.id}
                  type="button"
                  onClick={() => (onOpenEnquiry ? onOpenEnquiry(enq.id) : onJumpTab('enquiries'))}
                  className="w-full text-left py-3 px-2 -mx-2 rounded-lg hover:bg-[#F4F7FA] dark:hover:bg-[#16404A]/45 transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA] truncate">
                        {enq.fullName}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7] truncate">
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
                    <span className="text-[#475569] dark:text-[#AABBC7] truncate">
                      {enq.subject}
                    </span>
                    <span className="text-[11px] text-[#64748B] dark:text-[#AABBC7] whitespace-nowrap shrink-0">
                      {formatDate(enq.createdAt)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="gd-admin-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
              Recent Quotations
            </h2>
            {!isRestricted('quotes') && (
              <button
                type="button"
                onClick={() => onJumpTab('quotes')}
                className="text-xs font-semibold text-[#008975] hover:text-[#007564] dark:text-[#00F6C5] dark:hover:text-[#00BFA5] cursor-pointer"
              >
                View All →
              </button>
            )}
          </div>
          {isRestricted('quotes') ? (
            <p className="text-xs text-[#64748B] dark:text-[#AABBC7] py-8 text-center">
              Quotations are restricted for your role.
            </p>
          ) : recentQuotes.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#AABBC7] py-8 text-center">
              No quotations created yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#16404A]">
              {recentQuotes.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => (onOpenQuote ? onOpenQuote(q) : onJumpTab('quotes'))}
                  className="w-full text-left py-3 px-2 -mx-2 rounded-lg hover:bg-[#F4F7FA] dark:hover:bg-[#16404A]/45 transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#091929] dark:text-[#F4F7FA] truncate">
                        <span className="font-mono text-xs text-[#008975] dark:text-[#00F6C5] mr-2">
                          {q.referenceId}
                        </span>
                        {q.fullName}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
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
                    <span className="text-[#475569] dark:text-[#AABBC7] truncate">
                      {q.projectTitle || q.selectedServices?.[0]?.title || 'Custom quotation'}
                    </span>
                    <span className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums whitespace-nowrap shrink-0">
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
      <section className="gd-admin-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA]">
            Project Overview
          </h2>
          {!isRestricted('projects') && (
            <div className="flex flex-wrap items-center gap-2">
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
                        ? 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-500/50 font-semibold'
                        : 'gd-admin-btn-primary font-semibold'
                      : 'bg-[#F8FAFC] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] border-[#DCE5EE] dark:border-[#16404A] hover:text-[#091929] dark:hover:text-[#F4F7FA]'
                  }`}
                >
                  {pt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {isRestricted('projects') ? (
          <p className="text-xs text-[#64748B] dark:text-[#AABBC7] py-6 text-center">
            Projects are restricted for your role.
          </p>
        ) : displayedProjects.length === 0 ? (
          <p className="text-xs text-[#64748B] dark:text-[#AABBC7] py-6 text-center">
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
                      ? 'border-rose-300 bg-rose-50 hover:border-rose-400 dark:border-rose-500/40 dark:bg-rose-950/15 dark:hover:border-rose-400/70'
                      : 'border-[#DCE5EE] bg-[#F8FAFC] hover:border-[#008975]/60 dark:border-[#16404A] dark:bg-[#091929] dark:hover:border-[#00F6C5]/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#091929] dark:text-[#F4F7FA] truncate">
                        {proj.title}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7] truncate">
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
                      <span className="text-[#64748B] dark:text-[#AABBC7]">Progress</span>
                      <span className="font-semibold text-[#091929] dark:text-[#F4F7FA] tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E2E8F0] dark:bg-[#0F2532] border border-[#CBD5E1]/60 dark:border-[#16404A] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isOverdue ? 'bg-rose-500 dark:bg-rose-400' : 'bg-[#008975] dark:bg-[#00F6C5]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                    <span>
                      Start: {proj.startDate ? formatDate(`${proj.startDate}T12:00:00`) : '—'}
                    </span>
                    <span className={isOverdue ? 'text-rose-700 dark:text-rose-200 font-medium' : ''}>
                      Due:{' '}
                      {proj.expectedCompletionDate
                        ? formatDate(`${proj.expectedCompletionDate}T12:00:00`)
                        : '—'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        {!isRestricted('projects') && displayedProjects.length > 6 && (
          <div className="text-right">
            <button
              type="button"
              onClick={() => onJumpTab('projects')}
              className="text-xs font-semibold text-[#008975] hover:text-[#007564] dark:text-[#00F6C5] dark:hover:text-[#00BFA5] cursor-pointer"
            >
              View all {displayedProjects.length} projects →
            </button>
          </div>
        )}
      </section>

      {/* Recent Administrative Activity & Business Pipeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 gd-admin-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
              Recent Administrative Activity
            </h2>
            {!isRestricted('settings') && (
              <button
                type="button"
                onClick={() => onJumpTab('settings')}
                className="text-xs font-semibold text-[#008975] hover:text-[#007564] dark:text-[#00F6C5] dark:hover:text-[#00BFA5] cursor-pointer"
              >
                Audit log
              </button>
            )}
          </div>

          {recentActivities.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#AABBC7] py-8 text-center">
              No administrative activity recorded for your accessible modules yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#E2E8F0] dark:divide-[#16404A] max-h-96 overflow-y-auto pr-1">
              {recentActivities.map((act) => (
                <li key={act.id} className="py-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-[#091929] dark:text-[#F4F7FA] leading-relaxed">
                      {act.summary}
                    </p>
                    <button
                      type="button"
                      onClick={() => onJumpTab(act.tab)}
                      className="text-[10px] font-medium px-2 py-0.5 rounded-md border border-[#DCE5EE] dark:border-[#16404A] bg-[#F8FAFC] dark:bg-[#091929] text-[#475569] dark:text-[#AABBC7] hover:text-[#008975] dark:hover:text-[#00F6C5] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {act.tag}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">
                    {act.actor} · {formatDateTime(act.timestamp)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 gd-admin-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#091929] dark:text-[#F4F7FA] inline-flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#008975] dark:text-[#00F6C5]" />
              Business Pipeline
            </h2>
            <span className="text-[11px] text-[#64748B] dark:text-[#AABBC7]">All-time counts</span>
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#AABBC7]">
            Live record totals across your authorized sales, delivery, and billing workflows.
          </p>
          <BusinessPipelineBars items={pipelineItems} onSelectTab={(next) => onJumpTab(next)} />
        </section>
      </div>
    </div>
  );
}
