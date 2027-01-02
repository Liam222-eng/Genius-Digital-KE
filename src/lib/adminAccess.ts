import { doc, getDoc, Timestamp } from 'firebase/firestore';
import {
  ALL_ADMIN_MODULE_KEYS,
  isSuperAdminRole,
  type AdminMemberRecord,
} from '../types/models';
import { auth, db, isPermanentOwnerAccount } from './firebase';

/**
 * Exact module-permission read matrix matching /firestore.rules verbatim.
 * Keep strictly synchronized with firestore.rules (never weaken rules).
 */
export const ADMIN_READ_MODULES = {
  quotes: ['quotes'],
  enquiries: ['enquiries'],
  cyberRequests: ['cyberServices'],
  cyberServiceCatalog: ['cyberServices'],
  cyberServiceRequests: ['cyberServices'],
  chatHandoffs: ['settings'],
  analyticsEvents: ['analytics', 'overview'],
  mediaAssets: [
    'media',
    'starter',
    'homepage',
    'services',
    'portfolio',
    'pricing',
    'blog',
    'websiteInfo',
    'cyberServices',
    'settings',
  ],
  clients: ['customers', 'projects', 'quotes', 'invoices'],
  projects: ['projects', 'links', 'invoices', 'payments', 'files', 'messages'],
  invoices: ['invoices', 'projects', 'payments'],
  payments: ['payments', 'invoices', 'projects'],
  files: ['files', 'projects'],
  messages: ['messages', 'projects'],
} as const;

export interface AdminReadAccess {
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  member: AdminMemberRecord | null;
  permissions: string[];
  hasAnyModule: (moduleKeys: readonly string[]) => boolean;
  canReadAdminCatalog: boolean;
  canReadSettings: boolean;
  canReadQuotes: boolean;
  canReadEnquiries: boolean;
  canReadCyberRequests: boolean;
  canReadChatHandoffs: boolean;
  canReadAuditLogs: boolean;
  canListAdmins: boolean;
  canReadAnalytics: boolean;
  canReadMediaAssets: boolean;
  canReadClients: boolean;
  canReadProjects: boolean;
  canReadInvoices: boolean;
  canReadPayments: boolean;
  canReadFiles: boolean;
  canReadMessages: boolean;
}

function tsToIsoSafe(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object') {
    const record = val as { toDate?: unknown; seconds?: unknown; nanoseconds?: unknown };
    if (typeof record.toDate === 'function') {
      try {
        const dt = record.toDate() as Date;
        if (dt instanceof Date && !Number.isNaN(dt.getTime())) return dt.toISOString();
      } catch {
        return undefined;
      }
    }
    if (typeof record.seconds === 'number' && Number.isFinite(record.seconds)) {
      const nanos =
        typeof record.nanoseconds === 'number' && Number.isFinite(record.nanoseconds)
          ? record.nanoseconds
          : 0;
      const dt = new Date(record.seconds * 1000 + Math.floor(nanos / 1_000_000));
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
    return undefined;
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.toISOString();
  if (typeof val === 'number' && Number.isFinite(val)) {
    const dt = new Date(val);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

export function normalizeAdminMemberRecord(
  id: string,
  raw: Record<string, unknown> | undefined,
): AdminMemberRecord {
  const data = raw || {};
  const safeEmail = typeof data.email === 'string' ? data.email.trim() : '';
  const safeRole =
    typeof data.role === 'string' && data.role.trim() ? data.role.trim() : 'staff';
  const safeDisplayName =
    typeof data.displayName === 'string' && data.displayName.trim()
      ? data.displayName.trim()
      : safeEmail || id;
  return {
    ...(data as unknown as AdminMemberRecord),
    id,
    uid: typeof data.uid === 'string' && data.uid ? data.uid : id,
    email: safeEmail,
    displayName: safeDisplayName,
    role: safeRole as AdminMemberRecord['role'],
    permissions: Array.isArray(data.permissions)
      ? data.permissions.filter((p): p is string => typeof p === 'string')
      : [],
    active: data.active !== false,
    createdAt: tsToIsoSafe(data.createdAt),
    updatedAt: tsToIsoSafe(data.updatedAt),
  };
}

/**
 * Pure access evaluator mirroring firestore.rules identity + RBAC helpers.
 * Also exported for offline unit/compatibility testing without Firestore network calls.
 */
export function buildAdminReadAccess(params: {
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  member: AdminMemberRecord | null;
}): AdminReadAccess {
  const emailVerified = Boolean(params.uid && params.emailVerified);
  const isOwner =
    emailVerified &&
    isPermanentOwnerAccount({
      uid: params.uid,
      email: params.email,
      emailVerified,
    });
  const hasActiveAdminRecord =
    emailVerified && params.member !== null && params.member.active !== false;
  const isSuperAdmin =
    isOwner || (hasActiveAdminRecord && isSuperAdminRole(params.member?.role));
  const isAdmin = isOwner || hasActiveAdminRecord;
  const permissions = isSuperAdmin
    ? [...ALL_ADMIN_MODULE_KEYS]
    : hasActiveAdminRecord && Array.isArray(params.member?.permissions)
      ? params.member.permissions.filter((p): p is string => typeof p === 'string')
      : [];

  const hasAnyModule = (moduleKeys: readonly string[]): boolean => {
    if (!isAdmin) return false;
    if (isSuperAdmin) return true;
    return moduleKeys.some((key) => permissions.includes(key));
  };

  return {
    uid: params.uid,
    email: params.email,
    emailVerified,
    isOwner,
    isAdmin,
    isSuperAdmin,
    member: hasActiveAdminRecord ? params.member : null,
    permissions,
    hasAnyModule,
    canReadAdminCatalog: isAdmin,
    canReadSettings: hasAnyModule(['settings', 'homepage', 'starter']),
    canReadQuotes: hasAnyModule(ADMIN_READ_MODULES.quotes),
    canReadEnquiries: hasAnyModule(ADMIN_READ_MODULES.enquiries),
    canReadCyberRequests: hasAnyModule(ADMIN_READ_MODULES.cyberRequests),
    canReadChatHandoffs: hasAnyModule(ADMIN_READ_MODULES.chatHandoffs),
    canReadAuditLogs: hasAnyModule(['settings']),
    canListAdmins: isOwner,
    canReadAnalytics: hasAnyModule(ADMIN_READ_MODULES.analyticsEvents),
    canReadMediaAssets: hasAnyModule(ADMIN_READ_MODULES.mediaAssets),
    canReadClients: hasAnyModule(ADMIN_READ_MODULES.clients),
    canReadProjects: hasAnyModule(ADMIN_READ_MODULES.projects),
    canReadInvoices: hasAnyModule(ADMIN_READ_MODULES.invoices),
    canReadPayments: hasAnyModule(ADMIN_READ_MODULES.payments),
    canReadFiles: hasAnyModule(ADMIN_READ_MODULES.files),
    canReadMessages: hasAnyModule(ADMIN_READ_MODULES.messages),
  };
}

/**
 * Resolves the signed-in user's exact Firestore read access.
 * - Unauthenticated / unverified users: zero Firestore reads, all flags false.
 * - Permanent owners: full access immediately with zero extra Firestore reads.
 * - Other verified users: reads ONLY their own /admins/{uid} document (always allowed by rules).
 */
export async function resolveCurrentAdminAccess(): Promise<AdminReadAccess> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return buildAdminReadAccess({
      uid: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: false,
      member: null,
    });
  }

  if (
    isPermanentOwnerAccount({
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
    })
  ) {
    return buildAdminReadAccess({
      uid: user.uid,
      email: user.email,
      emailVerified: true,
      member: null,
    });
  }

  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (!snap.exists()) {
      return buildAdminReadAccess({
        uid: user.uid,
        email: user.email,
        emailVerified: true,
        member: null,
      });
    }
    const member = normalizeAdminMemberRecord(
      snap.id,
      snap.data() as Record<string, unknown>,
    );
    return buildAdminReadAccess({
      uid: user.uid,
      email: user.email,
      emailVerified: true,
      member,
    });
  } catch {
    return buildAdminReadAccess({
      uid: user.uid,
      email: user.email,
      emailVerified: true,
      member: null,
    });
  }
}
