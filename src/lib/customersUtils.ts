import type {
  AuditLogRecord,
  ClientRecord,
  CrossProjectFileItem,
  CrossProjectInvoiceItem,
  CrossProjectMessageItem,
  CrossProjectPaymentItem,
  CustomerActivityEntry,
  CustomerActivityKind,
  CustomerProfileMeta,
  CustomerSource,
  CustomerStatus,
  CustomerType,
  EnquiryRecord,
  PortalProjectRecord,
  QuoteRecord,
} from '../types/models';
import { CUSTOMER_SOURCES, CUSTOMER_STATUSES, CUSTOMER_TYPES } from '../types/models';
import { isValidSafeUrl } from './format';

const META_PREFIX = '[[GD_META_V1:';
const META_SUFFIX = ']]';
/** Matches firestore.rules isValidClientRecord -> isOptionalString(data, 'notes', 1500) */
export const MAX_CLIENT_NOTES_LEN = 1500;

/**
 * Per-field maximum lengths aligned with AdminCustomersModule inputs and
 * guaranteed to keep valid metadata headers safely below the 1,500-char ceiling.
 */
export const CUSTOMER_FIELD_LIMITS = {
  fullName: 120,
  businessName: 140,
  email: 160,
  phone: 40,
  altPhone: 32,
  address: 120,
  city: 60,
  country: 60,
  registrationNumber: 50,
  industry: 60,
  website: 160,
  assignedAdminUid: 128,
  assignedAdminName: 80,
  plainNotes: 900,
} as const;

const ACTIVITY_KIND_TO_CODE: Record<CustomerActivityKind, string> = {
  created: 'c',
  updated: 'u',
  status: 's',
  note: 'n',
  project: 'p',
  quote: 'q',
  enquiry: 'e',
  invoice: 'i',
  payment: '$',
  file: 'f',
  message: 'm',
};

const CODE_TO_ACTIVITY_KIND: Record<string, CustomerActivityKind> = Object.fromEntries(
  Object.entries(ACTIVITY_KIND_TO_CODE).map(([k, v]) => [v, k as CustomerActivityKind]),
);

const SHORT_KEY_MAP: Array<[keyof CustomerProfileMeta, string]> = [
  ['customerCode', 'cc'],
  ['customerType', 't'],
  ['altPhone', 'ap'],
  ['address', 'ad'],
  ['city', 'ci'],
  ['country', 'co'],
  ['registrationNumber', 'rn'],
  ['industry', 'in'],
  ['website', 'w'],
  ['status', 'st'],
  ['registeredDate', 'rd'],
  ['assignedAdminUid', 'au'],
  ['assignedAdminName', 'an'],
  ['source', 'so'],
];

const ACTIVE_PROJECT_EXCLUDED = new Set(['Completed', 'On Hold']);
const CLOSED_INVOICE_STATUSES = new Set(['Paid', 'Cancelled', 'Void', 'Draft']);

export function generateCustomerCode(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) rand += chars[bytes[i] % chars.length];
  } else {
    for (let i = 0; i < 4; i += 1) rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `CUST-${yyyy}${mm}${dd}-${rand}`;
}

export function deriveDisplayCustomerCode(client: Pick<ClientRecord, 'id' | 'customerCode'>): string {
  if (client.customerCode && client.customerCode.trim()) return client.customerCode.trim();
  const tail = client.id.replace(/^cli[_-]?/i, '').slice(-8).toUpperCase();
  return `CUST-${tail || client.id.toUpperCase()}`;
}

function normalizeEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  if (typeof val === 'string' && (allowed as readonly string[]).includes(val)) {
    return val as T;
  }
  return fallback;
}

export function decodeClientNotesEnvelope(rawNotes?: string): {
  meta: CustomerProfileMeta;
  plainNotes: string;
} {
  const raw = typeof rawNotes === 'string' ? rawNotes : '';
  if (!raw.startsWith(META_PREFIX)) {
    return { meta: {}, plainNotes: raw };
  }
  const endIdx = raw.indexOf(META_SUFFIX, META_PREFIX.length);
  if (endIdx < 0) {
    return { meta: {}, plainNotes: raw };
  }
  const jsonPart = raw.slice(META_PREFIX.length, endIdx);
  const rest = raw.slice(endIdx + META_SUFFIX.length).replace(/^\n/, '');
  try {
    const parsed = JSON.parse(jsonPart) as Record<string, unknown>;
    const meta: CustomerProfileMeta = {};
    for (const [longKey, shortKey] of SHORT_KEY_MAP) {
      const value = parsed[shortKey];
      if (typeof value === 'string' && value.trim()) {
        (meta as Record<string, unknown>)[longKey] = value.trim();
      }
    }
    if (Array.isArray(parsed.ac)) {
      meta.activities = parsed.ac
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          t: typeof e.t === 'string' ? e.t : '',
          k: typeof e.k === 'string' ? e.k : 'u',
          m: typeof e.m === 'string' ? e.m : '',
          ...(typeof e.a === 'string' && e.a ? { a: e.a } : {}),
        }))
        .filter((e) => e.t && e.m);
    }
    return { meta, plainNotes: rest };
  } catch {
    return { meta: {}, plainNotes: raw };
  }
}

function buildCompactMetaObject(meta: CustomerProfileMeta): Record<string, unknown> {
  const compact: Record<string, unknown> = {};
  for (const [longKey, shortKey] of SHORT_KEY_MAP) {
    const raw = meta[longKey];
    if (typeof raw === 'string' && raw.trim()) {
      compact[shortKey] = raw.trim();
    }
  }
  if (meta.activities && meta.activities.length > 0) {
    compact.ac = meta.activities.slice(-6).map((e) => ({
      t: e.t,
      k: e.k,
      m: e.m.slice(0, 90),
      ...(e.a ? { a: e.a.slice(0, 28) } : {}),
    }));
  }
  return compact;
}

export type EncodeNotesResult =
  | {
      ok: true;
      value: string;
      droppedActivities: number;
    }
  | {
      ok: false;
      code: 'META_TOO_LARGE' | 'NOTES_TOO_LARGE' | 'INVALID_ENVELOPE';
      error: string;
      remainingCapacity: number;
    };

function serializeEnvelopeCandidate(meta: CustomerProfileMeta, plainNotes: string): string {
  const compact = buildCompactMetaObject(meta);
  if (Object.keys(compact).length === 0) return plainNotes;
  const header = `${META_PREFIX}${JSON.stringify(compact)}${META_SUFFIX}`;
  return plainNotes ? `${header}\n${plainNotes}` : header;
}

function isValidSerializedEnvelope(value: string, expectedPlain: string, hasMeta: boolean): boolean {
  if (value.length > MAX_CLIENT_NOTES_LEN) return false;
  if (!hasMeta) return value === expectedPlain;
  if (!value.startsWith(META_PREFIX)) return false;
  const endIdx = value.indexOf(META_SUFFIX, META_PREFIX.length);
  if (endIdx < 0) return false;
  const jsonPart = value.slice(META_PREFIX.length, endIdx);
  try {
    const parsed = JSON.parse(jsonPart);
    return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
  } catch {
    return false;
  }
}

/**
 * Computes exact remaining characters available for plain notes inside the 1,500-char
 * `clients.notes` field after reserving the metadata envelope (without embedded activities,
 * since oldest activities are dropped first to make room for notes).
 */
export function getClientNotesRemainingCapacity(
  meta: CustomerProfileMeta,
  existingPlainNotes?: string,
): number {
  const metaWithoutActivities: CustomerProfileMeta = { ...meta, activities: [] };
  const compact = buildCompactMetaObject(metaWithoutActivities);
  const hasMeta = Object.keys(compact).length > 0;
  const headerOnly = hasMeta ? `${META_PREFIX}${JSON.stringify(compact)}${META_SUFFIX}` : '';
  const maxPlain = hasMeta
    ? Math.max(0, MAX_CLIENT_NOTES_LEN - headerOnly.length - 1)
    : MAX_CLIENT_NOTES_LEN;
  const current = (existingPlainNotes || '').replace(/\r\n/g, '\n').trim();
  if (!current) return maxPlain;
  // Reserve 1 char for the newline separator when appending to existing notes
  return Math.max(0, maxPlain - current.length - 1);
}

/**
 * Encodes structured customer profile metadata + plain admin notes into the existing
 * Firestore `clients.notes` string field WITHOUT ever truncating the metadata header
 * or silently clipping `plainNotes`.
 */
export function encodeClientNotesEnvelopeStrict(
  meta: CustomerProfileMeta,
  plainNotes?: string,
): EncodeNotesResult {
  const cleanPlain = (plainNotes || '').replace(/\r\n/g, '\n').trim();
  const workingMeta: CustomerProfileMeta = {
    ...meta,
    activities: meta.activities ? [...meta.activities] : [],
  };
  let droppedActivities = 0;

  let candidate = serializeEnvelopeCandidate(workingMeta, cleanPlain);
  // Drop oldest embedded activities first if over budget
  while (
    candidate.length > MAX_CLIENT_NOTES_LEN &&
    workingMeta.activities &&
    workingMeta.activities.length > 0
  ) {
    workingMeta.activities.shift();
    droppedActivities += 1;
    candidate = serializeEnvelopeCandidate(workingMeta, cleanPlain);
  }

  const hasMeta = Object.keys(buildCompactMetaObject(workingMeta)).length > 0;
  if (candidate.length > MAX_CLIENT_NOTES_LEN) {
    const headerOnly = serializeEnvelopeCandidate(workingMeta, '');
    const remainingCapacity = hasMeta
      ? Math.max(0, MAX_CLIENT_NOTES_LEN - headerOnly.length - 1)
      : MAX_CLIENT_NOTES_LEN;
    if (hasMeta && headerOnly.length > MAX_CLIENT_NOTES_LEN) {
      return {
        ok: false,
        code: 'META_TOO_LARGE',
        error: `Customer profile details exceed the ${MAX_CLIENT_NOTES_LEN}-character storage limit (${headerOnly.length} chars). Shorten address, industry, website, or business fields and try again.`,
        remainingCapacity: 0,
      };
    }
    return {
      ok: false,
      code: 'NOTES_TOO_LARGE',
      error: `Notes exceed the available customer record capacity (${cleanPlain.length} chars; maximum ${remainingCapacity} chars with the current profile details). Shorten the notes and try again.`,
      remainingCapacity,
    };
  }

  if (!isValidSerializedEnvelope(candidate, cleanPlain, hasMeta)) {
    return {
      ok: false,
      code: 'INVALID_ENVELOPE',
      error: 'Customer metadata could not be serialized safely. No changes were saved.',
      remainingCapacity: 0,
    };
  }

  return { ok: true, value: candidate, droppedActivities };
}

/**
 * Throws a clear error if metadata or notes cannot fit cleanly inside `clients.notes`
 * rather than ever returning a truncated or corrupted JSON envelope.
 */
export function encodeClientNotesEnvelope(
  meta: CustomerProfileMeta,
  plainNotes?: string,
): string {
  const result = encodeClientNotesEnvelopeStrict(meta, plainNotes);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.value;
}

export function buildMergedClientNote(
  existingPlainNotes: string | undefined,
  noteText: string,
  actor: string,
  dateStamp = new Date().toISOString().slice(0, 10),
): string {
  const cleanExisting = (existingPlainNotes || '').replace(/\r\n/g, '\n').trim();
  const cleanNote = noteText.replace(/\r\n/g, '\n').trim();
  const appendedLine = `[${dateStamp} · ${actor.trim() || 'Admin'}] ${cleanNote}`;
  return cleanExisting ? `${cleanExisting}\n${appendedLine}` : appendedLine;
}

export function appendMetaActivity(
  existing: CustomerProfileMeta['activities'],
  kind: CustomerActivityKind,
  message: string,
  actor?: string,
): NonNullable<CustomerProfileMeta['activities']> {
  const entry = {
    t: new Date().toISOString(),
    k: ACTIVITY_KIND_TO_CODE[kind] || 'u',
    m: message.trim().slice(0, 90),
    ...(actor?.trim() ? { a: actor.trim().slice(0, 28) } : {}),
  };
  return [...(existing || []), entry].slice(-8);
}

export function hydrateClientRecord(raw: ClientRecord): ClientRecord {
  const { meta, plainNotes } = decodeClientNotesEnvelope(raw.notes);
  const inferredType: CustomerType = raw.businessName?.trim() ? 'Business' : 'Individual';
  const embeddedActivities: CustomerActivityEntry[] = (meta.activities || []).map((a, idx) => ({
    id: `meta-${raw.id}-${idx}-${a.t}`,
    kind: CODE_TO_ACTIVITY_KIND[a.k] || 'updated',
    title: a.m,
    actor: a.a,
    timestamp: a.t,
    source: 'customer',
  }));

  return {
    ...raw,
    plainNotes: raw.plainNotes ?? plainNotes,
    customerCode: raw.customerCode || meta.customerCode || deriveDisplayCustomerCode(raw),
    customerType: normalizeEnum(raw.customerType || meta.customerType, CUSTOMER_TYPES, inferredType),
    altPhone: raw.altPhone ?? meta.altPhone ?? '',
    address: raw.address ?? meta.address ?? '',
    city: raw.city ?? meta.city ?? '',
    country: raw.country ?? meta.country ?? '',
    registrationNumber: raw.registrationNumber ?? meta.registrationNumber ?? '',
    industry: raw.industry ?? meta.industry ?? '',
    website: raw.website ?? meta.website ?? '',
    status: normalizeEnum(raw.status || meta.status, CUSTOMER_STATUSES, 'Active'),
    registeredDate:
      raw.registeredDate ||
      meta.registeredDate ||
      (raw.createdAt ? raw.createdAt.slice(0, 10) : ''),
    assignedAdminUid: raw.assignedAdminUid ?? meta.assignedAdminUid ?? '',
    assignedAdminName: raw.assignedAdminName ?? meta.assignedAdminName ?? '',
    source: normalizeEnum(raw.source || meta.source, CUSTOMER_SOURCES, 'Direct'),
    activities: raw.activities || embeddedActivities,
  };
}

export function normalizePhoneDigits(phone?: string): string {
  return (phone || '').replace(/\D/g, '');
}

export function findDuplicateClient(
  clients: ClientRecord[],
  input: { email?: string; phone?: string; excludeId?: string },
): { client: ClientRecord; reason: 'email' | 'phone' } | null {
  const targetEmail = (input.email || '').trim().toLowerCase();
  const targetPhone = normalizePhoneDigits(input.phone);

  if (targetEmail) {
    const byEmail = clients.find(
      (c) => c.id !== input.excludeId && (c.email || '').trim().toLowerCase() === targetEmail,
    );
    if (byEmail) return { client: byEmail, reason: 'email' };
  }

  if (targetPhone.length >= 9) {
    const tail = targetPhone.slice(-9);
    const byPhone = clients.find((c) => {
      if (c.id === input.excludeId) return false;
      const p1 = normalizePhoneDigits(c.phone);
      const p2 = normalizePhoneDigits(c.altPhone);
      return (p1.length >= 9 && p1.slice(-9) === tail) || (p2.length >= 9 && p2.slice(-9) === tail);
    });
    if (byPhone) return { client: byPhone, reason: 'phone' };
  }

  return null;
}

export interface CustomerFormInput {
  fullName: string;
  customerType: CustomerType;
  businessName: string;
  email: string;
  phone: string;
  altPhone: string;
  address: string;
  city: string;
  country: string;
  registrationNumber: string;
  industry: string;
  website: string;
  status: CustomerStatus;
  registeredDate: string;
  assignedAdminUid: string;
  assignedAdminName: string;
  source: CustomerSource;
  plainNotes: string;
}

export function validateCustomerMetadataLimits(
  meta: Partial<CustomerProfileMeta>,
): string | null {
  const checks: Array<[string | undefined, number, string]> = [
    [meta.altPhone, CUSTOMER_FIELD_LIMITS.altPhone, 'Alternative phone number'],
    [meta.address, CUSTOMER_FIELD_LIMITS.address, 'Physical address'],
    [meta.city, CUSTOMER_FIELD_LIMITS.city, 'City'],
    [meta.country, CUSTOMER_FIELD_LIMITS.country, 'Country'],
    [meta.registrationNumber, CUSTOMER_FIELD_LIMITS.registrationNumber, 'Registration number'],
    [meta.industry, CUSTOMER_FIELD_LIMITS.industry, 'Industry'],
    [meta.website, CUSTOMER_FIELD_LIMITS.website, 'Website URL'],
    [meta.assignedAdminUid, CUSTOMER_FIELD_LIMITS.assignedAdminUid, 'Assigned admin ID'],
    [meta.assignedAdminName, CUSTOMER_FIELD_LIMITS.assignedAdminName, 'Assigned admin name'],
  ];
  for (const [val, maxLen, label] of checks) {
    if (typeof val === 'string' && val.trim().length > maxLen) {
      return `${label} must be ${maxLen} characters or fewer.`;
    }
  }
  if (meta.assignedAdminUid && meta.assignedAdminUid.trim() && !/^[a-zA-Z0-9_-]+$/.test(meta.assignedAdminUid.trim())) {
    return 'Assigned admin ID contains invalid characters.';
  }
  return null;
}

export function validateCustomerInput(input: CustomerFormInput): string | null {
  const name = input.fullName.trim();
  if (name.length < 2) return 'Full name must be at least 2 characters.';
  if (name.length > CUSTOMER_FIELD_LIMITS.fullName) {
    return `Full name must be ${CUSTOMER_FIELD_LIMITS.fullName} characters or fewer.`;
  }

  const email = input.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
  if (email.length > CUSTOMER_FIELD_LIMITS.email) {
    return `Email address must be ${CUSTOMER_FIELD_LIMITS.email} characters or fewer.`;
  }

  if (input.businessName.trim().length > CUSTOMER_FIELD_LIMITS.businessName) {
    return `Company or business name must be ${CUSTOMER_FIELD_LIMITS.businessName} characters or fewer.`;
  }
  if (input.customerType === 'Business' && !input.businessName.trim()) {
    return 'Company or business name is required for Business customers.';
  }

  if (input.phone.trim()) {
    const digits = normalizePhoneDigits(input.phone);
    if (digits.length < 6 || input.phone.trim().length > CUSTOMER_FIELD_LIMITS.phone) {
      return 'Enter a valid primary phone number.';
    }
  }
  if (input.altPhone.trim()) {
    const altDigits = normalizePhoneDigits(input.altPhone);
    if (altDigits.length < 6 || input.altPhone.trim().length > CUSTOMER_FIELD_LIMITS.altPhone) {
      return 'Enter a valid alternative phone number.';
    }
  }

  let normalizedWebsite: string | undefined;
  const website = input.website.trim();
  if (website) {
    const normalized = /^https?:\/\//i.test(website) ? website : `https://${website}`;
    if (!isValidSafeUrl(normalized) || normalized.length > CUSTOMER_FIELD_LIMITS.website) {
      return `Website must be a valid http:// or https:// URL (${CUSTOMER_FIELD_LIMITS.website} characters or fewer).`;
    }
    normalizedWebsite = normalized;
  }

  const metaErr = validateCustomerMetadataLimits({
    altPhone: input.altPhone,
    address: input.address,
    city: input.city,
    country: input.country,
    registrationNumber: input.registrationNumber,
    industry: input.industry,
    website: normalizedWebsite,
    assignedAdminUid: input.assignedAdminUid,
    assignedAdminName: input.assignedAdminName,
  });
  if (metaErr) return metaErr;

  if (input.plainNotes.trim().length > CUSTOMER_FIELD_LIMITS.plainNotes) {
    return `Internal notes must be ${CUSTOMER_FIELD_LIMITS.plainNotes} characters or fewer to fit within the database record limit.`;
  }

  // Verify combined serialized envelope fits cleanly inside the 1,500-char Firestore limit
  const encodedCheck = encodeClientNotesEnvelopeStrict(
    {
      customerCode: 'CUST-20260101-XXXX',
      customerType: input.customerType,
      altPhone: input.altPhone.trim() || undefined,
      address: input.address.trim() || undefined,
      city: input.city.trim() || undefined,
      country: input.country.trim() || undefined,
      registrationNumber: input.registrationNumber.trim() || undefined,
      industry: input.industry.trim() || undefined,
      website: normalizedWebsite,
      status: input.status,
      registeredDate: input.registeredDate || undefined,
      assignedAdminUid: input.assignedAdminUid.trim() || undefined,
      assignedAdminName: input.assignedAdminName.trim() || undefined,
      source: input.source,
    },
    input.plainNotes,
  );
  if (!encodedCheck.ok) {
    return encodedCheck.error;
  }
  return null;
}

/**
 * Merges paginated customer slices while deduplicating by document ID.
 */
export function mergeClientsDeduped(
  existing: ClientRecord[],
  incoming: ClientRecord[],
): ClientRecord[] {
  const seen = new Set(existing.map((c) => c.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Translates Firestore permission errors during cross-module customer creation
 * into an actionable message identifying the required `customers` module permission.
 */
export function formatCustomerCreationPermissionError(
  err: unknown,
  context: 'project creation' | 'quotation conversion' | 'cyber service conversion' | 'enquiry conversion',
): string | null {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const lower = raw.toLowerCase();
  const isPermissionError =
    lower.includes('permission') || lower.includes('insufficient') || lower.includes('missing or insufficient');
  if (!isPermissionError) return null;
  if (raw.includes('clients/') || lower.includes('"clients')) {
    return `Creating a new customer record during ${context} requires the "Customers" module permission. Ask a Super Admin to grant Customers access, or link an existing customer instead.`;
  }
  return `Permission denied during ${context}. Verify your account has the required module permissions (including "Customers" if registering a new client).`;
}

export interface CustomerFinancialSummary {
  projects: PortalProjectRecord[];
  projectCount: number;
  ongoingProjectCount: number;
  hasActiveProjects: boolean;
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  totalInvoicedKes: number;
  totalPaidKes: number;
  outstandingBalanceKes: number;
  hasOutstandingInvoices: boolean;
  hasFinancialRecords: boolean;
}

export function buildCustomerFinancialSummary(
  client: ClientRecord,
  projects: PortalProjectRecord[],
  invoices: CrossProjectInvoiceItem[],
  payments: CrossProjectPaymentItem[],
): CustomerFinancialSummary {
  const email = (client.email || '').trim().toLowerCase();
  const clientProjects = projects.filter(
    (p) => p.clientId === client.id || (Boolean(email) && (p.clientEmail || '').trim().toLowerCase() === email),
  );
  const projectIds = new Set(clientProjects.map((p) => p.id));

  const clientInvoices = invoices.filter(
    (inv) =>
      projectIds.has(inv.projectId) ||
      (Boolean(email) && (inv.invoice.clientEmail || '').trim().toLowerCase() === email),
  );
  const invoiceProjectIds = new Set(clientInvoices.map((i) => i.projectId));

  const clientPayments = payments.filter(
    (pay) => projectIds.has(pay.projectId) || invoiceProjectIds.has(pay.projectId),
  );

  const nonCancelledInvoices = clientInvoices.filter(
    (i) => i.invoice.paymentStatus !== 'Cancelled' && i.invoice.paymentStatus !== 'Void',
  );
  const totalInvoicedKes = nonCancelledInvoices.reduce(
    (sum, i) => sum + (Number(i.invoice.totalKes) || 0),
    0,
  );
  const totalPaidKes = nonCancelledInvoices.reduce(
    (sum, i) => sum + (Number(i.invoice.amountPaidKes) || 0),
    0,
  );
  const outstandingBalanceKes = nonCancelledInvoices.reduce((sum, i) => {
    if (CLOSED_INVOICE_STATUSES.has(i.invoice.paymentStatus)) return sum;
    return sum + Math.max(0, Number(i.invoice.balanceKes) || 0);
  }, 0);

  const ongoingProjectCount = clientProjects.filter(
    (p) => !ACTIVE_PROJECT_EXCLUDED.has(p.status),
  ).length;

  return {
    projects: clientProjects,
    projectCount: clientProjects.length,
    ongoingProjectCount,
    hasActiveProjects: ongoingProjectCount > 0,
    invoices: clientInvoices,
    payments: clientPayments,
    totalInvoicedKes,
    totalPaidKes,
    outstandingBalanceKes,
    hasOutstandingInvoices: outstandingBalanceKes > 0,
    hasFinancialRecords: clientInvoices.length > 0 || clientPayments.length > 0,
  };
}

export function canPermanentlyDeleteCustomer(summary: CustomerFinancialSummary): {
  allowed: boolean;
  reason?: string;
} {
  if (summary.hasFinancialRecords && summary.hasActiveProjects) {
    return {
      allowed: false,
      reason:
        'This customer has active projects and linked invoices or payments. Archive the customer instead to preserve records.',
    };
  }
  if (summary.hasFinancialRecords) {
    return {
      allowed: false,
      reason:
        'This customer has linked invoices or payments. Financial records cannot be orphaned—archive the customer instead.',
    };
  }
  if (summary.hasActiveProjects) {
    return {
      allowed: false,
      reason:
        'This customer has ongoing projects. Complete or close active projects, or archive the customer instead.',
    };
  }
  return { allowed: true };
}

export interface CustomerDashboardMetrics {
  total: number;
  active: number;
  newLast30Days: number;
  individual: number;
  business: number;
  withOngoingProjects: number;
  withOutstandingInvoices: number;
}

export function computeCustomerMetrics(
  clients: ClientRecord[],
  projects: PortalProjectRecord[],
  invoices: CrossProjectInvoiceItem[],
  payments: CrossProjectPaymentItem[],
): CustomerDashboardMetrics {
  const cutoffMs = Date.now() - 30 * 86_400_000;
  let active = 0;
  let newLast30Days = 0;
  let individual = 0;
  let business = 0;
  let withOngoingProjects = 0;
  let withOutstandingInvoices = 0;

  for (const raw of clients) {
    const c = hydrateClientRecord(raw);
    if (c.status === 'Active') active += 1;
    if (c.customerType === 'Business') business += 1;
    else individual += 1;

    const regDate = c.registeredDate || c.createdAt || '';
    const regMs = regDate ? Date.parse(regDate) : NaN;
    if (Number.isFinite(regMs) && regMs >= cutoffMs) newLast30Days += 1;

    const summary = buildCustomerFinancialSummary(c, projects, invoices, payments);
    if (summary.hasActiveProjects) withOngoingProjects += 1;
    if (summary.hasOutstandingInvoices) withOutstandingInvoices += 1;
  }

  return {
    total: clients.length,
    active,
    newLast30Days,
    individual,
    business,
    withOngoingProjects,
    withOutstandingInvoices,
  };
}

export function buildCustomerActivityTimeline(params: {
  client: ClientRecord;
  auditLogs: AuditLogRecord[];
  enquiries: EnquiryRecord[];
  quotes: QuoteRecord[];
  projects: PortalProjectRecord[];
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  files: CrossProjectFileItem[];
  messages: CrossProjectMessageItem[];
}): CustomerActivityEntry[] {
  const { client, auditLogs, enquiries, quotes, projects, invoices, payments, files, messages } = params;
  const items: CustomerActivityEntry[] = [];
  const seenKeys = new Set<string>();

  const push = (entry: CustomerActivityEntry) => {
    if (!entry.timestamp) return;
    const dedupKey = `${entry.kind}:${entry.title}:${entry.timestamp.slice(0, 16)}`;
    if (seenKeys.has(dedupKey)) return;
    seenKeys.add(dedupKey);
    items.push(entry);
  };

  // Base created event
  if (client.createdAt) {
    push({
      id: `created-${client.id}`,
      kind: 'created',
      title: 'Customer record created',
      detail: `Registered as ${client.customerType || 'Individual'} (${deriveDisplayCustomerCode(client)})`,
      timestamp: client.createdAt,
      source: 'customer',
    });
  }

  // Embedded customer-level activity entries (readable by any customers-module admin)
  for (const act of client.activities || []) {
    push(act);
  }

  // Global audit logs filtered to this customer (available to Super Admins / settings-permitted admins)
  for (const log of auditLogs) {
    if (log.entityType === 'client' && log.entityId === client.id && log.createdAt) {
      const kind: CustomerActivityKind = log.action.includes('create')
        ? 'created'
        : log.action.includes('status') || log.action.includes('archive')
          ? 'status'
          : log.action.includes('note')
            ? 'note'
            : 'updated';
      push({
        id: `audit-${log.id}`,
        kind,
        title: log.summary || log.action,
        actor: log.actorEmail,
        timestamp: log.createdAt,
        source: 'audit',
      });
    }
  }

  for (const enq of enquiries) {
    if (enq.createdAt) {
      push({
        id: `enq-${enq.id}`,
        kind: 'enquiry',
        title: `Enquiry received: ${enq.subject}`,
        detail: `${enq.referenceId} · ${enq.status}`,
        timestamp: enq.createdAt,
        source: 'enquiry',
      });
    }
  }

  for (const q of quotes) {
    if (q.createdAt) {
      push({
        id: `quote-${q.id}`,
        kind: 'quote',
        title: `Quotation ${q.referenceId} (${q.status})`,
        detail: q.projectTitle,
        timestamp: q.createdAt,
        source: 'quote',
      });
    }
  }

  for (const p of projects) {
    if (p.createdAt) {
      push({
        id: `prj-${p.id}`,
        kind: 'project',
        title: `Project linked: ${p.title}`,
        detail: `${p.projectRef} · ${p.status} (${p.progressPct}%)`,
        timestamp: p.createdAt,
        source: 'project',
      });
    }
  }

  for (const inv of invoices) {
    const ts = inv.invoice.createdAt || inv.invoice.issueDate;
    if (ts) {
      push({
        id: `inv-${inv.invoice.id}`,
        kind: 'invoice',
        title: `Invoice created: ${inv.invoice.invoiceNumber}`,
        detail: `${inv.projectTitle} · ${inv.invoice.paymentStatus}`,
        timestamp: ts,
        source: 'invoice',
      });
    }
  }

  for (const pay of payments) {
    const ts = pay.payment.paidAt || pay.payment.createdAt;
    if (ts) {
      push({
        id: `pay-${pay.payment.id}`,
        kind: 'payment',
        title: `Payment recorded: ${pay.payment.reference || pay.payment.invoiceNumber}`,
        detail: `${pay.payment.method} · ${pay.payment.status}`,
        timestamp: ts,
        source: 'payment',
      });
    }
  }

  for (const f of files) {
    if (f.file.createdAt) {
      push({
        id: `file-${f.file.id}`,
        kind: 'file',
        title: `File uploaded: ${f.file.title || f.file.fileName}`,
        detail: f.file.category,
        timestamp: f.file.createdAt,
        source: 'file',
      });
    }
  }

  for (const m of messages) {
    if (m.message.createdAt) {
      push({
        id: `msg-${m.message.id}`,
        kind: 'message',
        title: `${m.message.sender === 'client' ? 'Client' : 'Admin'} message (${m.message.kind})`,
        detail: m.message.body.slice(0, 120),
        actor: m.message.senderName,
        timestamp: m.message.createdAt,
        source: 'message',
      });
    }
  }

  return items.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

export function formatCustomerCopyText(client: ClientRecord): string {
  const c = hydrateClientRecord(client);
  return [
    `Name: ${c.fullName}`,
    `Customer ID: ${deriveDisplayCustomerCode(c)}`,
    c.businessName ? `Company: ${c.businessName}` : '',
    `Type: ${c.customerType || 'Individual'}`,
    `Email: ${c.email}`,
    c.phone ? `Phone: ${c.phone}` : '',
    c.altPhone ? `Alt Phone: ${c.altPhone}` : '',
    [c.address, c.city, c.country].filter(Boolean).length
      ? `Location: ${[c.address, c.city, c.country].filter(Boolean).join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
