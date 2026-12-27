import type {
  CyberEngagementRequestRecord,
  CyberEngagementStatus,
  CyberServiceCatalogItem,
} from '../types/models';
import { formatKes } from './format';

export const CYBER_PENDING_STATUSES: ReadonlySet<CyberEngagementStatus> = new Set([
  'New',
  'Under Review',
  'Awaiting Client Information',
  'Awaiting Authorization',
  'Quotation Required',
  'Quotation Sent',
]);

export function slugifyCyberTitle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function formatCyberPricingLabel(
  service: Pick<CyberServiceCatalogItem, 'pricingVisibility' | 'priceKes'>,
): string | null {
  if (service.pricingVisibility === 'hidden') return null;
  if (service.pricingVisibility === 'quote') return 'Request a Quote';
  if (
    service.pricingVisibility === 'starting' &&
    typeof service.priceKes === 'number' &&
    service.priceKes > 0
  ) {
    return `From ${formatKes(service.priceKes)}`;
  }
  if (
    service.pricingVisibility === 'fixed' &&
    typeof service.priceKes === 'number' &&
    service.priceKes > 0
  ) {
    return formatKes(service.priceKes);
  }
  return 'Request a Quote';
}

export function canTransitionCyberRequestStatus(
  req: Pick<
    CyberEngagementRequestRecord,
    'requiresAuthorization' | 'authorizationApproved' | 'assessmentScope'
  >,
  nextStatus: CyberEngagementStatus,
): { allowed: boolean; reason?: string } {
  if (
    req.requiresAuthorization &&
    (nextStatus === 'In Progress' || nextStatus === 'Completed') &&
    (!req.authorizationApproved || (req.assessmentScope || '').trim().length < 10)
  ) {
    return {
      allowed: false,
      reason:
        'Authorization and a clearly defined assessment scope (at least 10 characters) must be approved before marking this request In Progress or Completed.',
    };
  }
  return { allowed: true };
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Mitigate spreadsheet formula injection when opened in Excel/Sheets
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildCyberRequestsCsv(requests: CyberEngagementRequestRecord[]): string {
  const headers = [
    'Reference ID',
    'Created At',
    'Completed At',
    'Service Title',
    'Category',
    'Client Name',
    'Organisation',
    'Email',
    'Phone',
    'Target URL',
    'Status',
    'Requires Authorization',
    'Client Confirmed Authorization',
    'Authorization Approved',
    'Assigned Admin',
    'Linked Enquiry',
    'Linked Quote',
    'Linked Project',
  ];

  const rows = requests.map((r) => [
    r.referenceId,
    r.createdAt || '',
    r.completedAt || '',
    r.serviceTitle,
    r.serviceCategory || '',
    r.clientName,
    r.organisation || '',
    r.clientEmail,
    r.clientPhone,
    r.targetUrl || '',
    r.status,
    r.requiresAuthorization ? 'Yes' : 'No',
    r.authorizationConfirmed ? 'Yes' : 'No',
    r.authorizationApproved ? 'Yes' : 'No',
    r.assignedAdminName || '',
    r.linkedEnquiryId || '',
    r.linkedQuoteId || '',
    r.linkedProjectId || '',
  ]);

  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export interface CyberReportMetrics {
  totalRequests: number;
  pendingCount: number;
  inProgressCount: number;
  completedCount: number;
  byCategory: Array<{ label: string; count: number }>;
  byStatus: Array<{ label: string; count: number }>;
  mostRequestedServices: Array<{ label: string; count: number }>;
  avgProcessingHours: number | null;
  processingSampleCount: number;
}

export function computeCyberReportMetrics(
  requests: CyberEngagementRequestRecord[],
  dateFrom?: string,
  dateTo?: string,
): CyberReportMetrics {
  const fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00.000Z`) : Number.NaN;
  const toMs = dateTo ? Date.parse(`${dateTo}T23:59:59.999Z`) : Number.NaN;

  const filtered = requests.filter((r) => {
    if (!Number.isNaN(fromMs) || !Number.isNaN(toMs)) {
      const createdMs = r.createdAt ? Date.parse(r.createdAt) : Number.NaN;
      if (Number.isNaN(createdMs)) return false;
      if (!Number.isNaN(fromMs) && createdMs < fromMs) return false;
      if (!Number.isNaN(toMs) && createdMs > toMs) return false;
    }
    return true;
  });

  const categoryMap = new Map<string, number>();
  const statusMap = new Map<string, number>();
  const serviceMap = new Map<string, number>();

  let pendingCount = 0;
  let inProgressCount = 0;
  let completedCount = 0;
  let totalProcessingHours = 0;
  let processingSampleCount = 0;

  for (const r of filtered) {
    const cat = (r.serviceCategory || 'Uncategorized').trim() || 'Uncategorized';
    categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);

    statusMap.set(r.status, (statusMap.get(r.status) || 0) + 1);

    const svc = (r.serviceTitle || 'General Consultation').trim() || 'General Consultation';
    serviceMap.set(svc, (serviceMap.get(svc) || 0) + 1);

    if (CYBER_PENDING_STATUSES.has(r.status)) pendingCount += 1;
    if (r.status === 'In Progress') inProgressCount += 1;
    if (r.status === 'Completed') {
      completedCount += 1;
      const startMs = r.createdAt ? Date.parse(r.createdAt) : Number.NaN;
      const endMs = r.completedAt ? Date.parse(r.completedAt) : Number.NaN;
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
        totalProcessingHours += (endMs - startMs) / (1000 * 60 * 60);
        processingSampleCount += 1;
      }
    }
  }

  const sortDesc = (entries: Iterable<[string, number]>) =>
    Array.from(entries)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    totalRequests: filtered.length,
    pendingCount,
    inProgressCount,
    completedCount,
    byCategory: sortDesc(categoryMap.entries()),
    byStatus: sortDesc(statusMap.entries()),
    mostRequestedServices: sortDesc(serviceMap.entries()).slice(0, 8),
    avgProcessingHours:
      processingSampleCount > 0 ? Math.round((totalProcessingHours / processingSampleCount) * 10) / 10 : null,
    processingSampleCount,
  };
}

export function formatProcessingDuration(hours: number | null): string {
  if (hours === null) return 'Insufficient completed timestamps';
  if (hours < 24) return `${hours.toFixed(1)} hrs`;
  const days = hours / 24;
  return `${days.toFixed(1)} days (${hours.toFixed(1)} hrs)`;
}

export function decodeBase64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export function bytesToReadableSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
