import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
} from 'firebase/firestore';
import type {
  ClientRecord,
  CrossProjectFileItem,
  CrossProjectInvoiceItem,
  CrossProjectMessageItem,
  CrossProjectPaymentItem,
  InvoiceLineItem,
  InvoicePaymentStatus,
  PaymentMethod,
  PaymentRecordStatus,
  PortalDashboardBundle,
  PortalFileCategory,
  PortalFileRecord,
  PortalInvoiceRecord,
  PortalMessageRecord,
  PortalMilestoneRecord,
  PortalPaymentRecord,
  PortalProjectRecord,
  PortalQuotationRecord,
  PortalQuotationStatus,
  PortalSpaceRecord,
  PortalTokenHistoryRecord,
  PortalUpdateRecord,
  PortalVisibilityConfig,
  ProjectStatus,
  QuoteRecord,
  SelectedServiceLine,
} from '../types/models';
import { DEFAULT_PORTAL_VISIBILITY } from '../types/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  buildPortalAccessUrl,
  fileToBase64,
  generateRawPortalToken,
  hashPortalToken,
  makePortalRef,
  makeShortEntityId,
} from './portalToken';
import { resolveCurrentAdminAccess, type AdminReadAccess } from './adminAccess';
import { logAudit } from './repository';
import {
  appendMetaActivity,
  buildMergedClientNote,
  decodeClientNotesEnvelope,
  encodeClientNotesEnvelopeStrict,
  findDuplicateClient,
  formatCustomerCreationPermissionError,
  generateCustomerCode,
  getClientNotesRemainingCapacity,
  hydrateClientRecord,
  validateCustomerMetadataLimits,
} from './customersUtils';
import {
  isValidDocumentSnapshotCursor,
  mergeRecordsDeduped,
  paginateAllPages,
} from './paginationUtils';
import type { CustomerProfileMeta, CustomerStatus } from '../types/models';

export const CLIENTS_PAGE_SIZE = 150;
export const PROJECTS_PAGE_SIZE = 150;
export const CROSS_PROJECT_AGG_SCAN_LIMIT = 60;
const CROSS_PROJECT_AGG_BATCH_SIZE = 15;
export type ClientsPageCursor = DocumentSnapshot | null;
export type ProjectsPageCursor = DocumentSnapshot | null;

const MAX_INLINE_FILE_BYTES = 600 * 1024; // 600 KB (base64 safely under Firestore 1 MiB doc cap)

async function logClientAuditNonFatal(
  action: string,
  entityId: string,
  summary: string,
  onAuditWarning?: (message: string) => void,
): Promise<string | undefined> {
  try {
    await logAudit(action, 'client', entityId, summary);
    return undefined;
  } catch (auditErr) {
    const msg = 'Customer record was saved, but the audit log entry could not be recorded.';
    console.warn(`${msg} (${action}, clients/${entityId}):`, auditErr);
    onAuditWarning?.(msg);
    return msg;
  }
}

function tsToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

function cleanOptional<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function sortByDateDesc<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function sortByDateAsc<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}

// =========================================================================
// 1. CLIENT-FACING PASSWORDLESS PORTAL ACCESS (Zero auth, strictly token-hash)
// =========================================================================

export async function loadClientPortalByRawToken(rawToken: string): Promise<{
  status: 'ok' | 'invalid' | 'revoked' | 'expired';
  tokenHash?: string;
  expiresAt?: string;
  bundle?: PortalDashboardBundle;
}> {
  const clean = rawToken.trim();
  if (!clean || clean.length < 32) {
    return { status: 'invalid' };
  }

  let tokenHash = '';
  try {
    tokenHash = await hashPortalToken(clean);
  } catch {
    return { status: 'invalid' };
  }

  try {
    const spaceSnap = await getDoc(doc(db, 'portalSpaces', tokenHash));
    if (!spaceSnap.exists()) {
      return { status: 'invalid' };
    }
    const sd = spaceSnap.data();
    if (sd.active !== true) {
      return { status: 'revoked' };
    }

    const expiresAt = sd.expiresAt ? String(sd.expiresAt) : undefined;
    if (expiresAt) {
      const expiryMs = /^\d{4}-\d{2}-\d{2}$/.test(expiresAt)
        ? Date.parse(`${expiresAt}T23:59:59.999Z`)
        : Date.parse(expiresAt);
      if (Number.isFinite(expiryMs) && expiryMs < Date.now()) {
        return { status: 'expired', expiresAt };
      }
    }

    const rawVis = sd.visibility && typeof sd.visibility === 'object' ? (sd.visibility as Partial<PortalVisibilityConfig>) : {};
    const visibility: PortalVisibilityConfig = {
      ...DEFAULT_PORTAL_VISIBILITY,
      ...rawVis,
    };

    const space: PortalSpaceRecord = {
      projectId: String(sd.projectId),
      projectRef: String(sd.projectRef),
      clientName: String(sd.clientName),
      businessName: sd.businessName ? String(sd.businessName) : undefined,
      title: String(sd.title),
      serviceCategory: String(sd.serviceCategory),
      description: String(sd.description || ''),
      startDate: sd.startDate ? String(sd.startDate) : undefined,
      expectedCompletionDate: sd.expectedCompletionDate ? String(sd.expectedCompletionDate) : undefined,
      expiresAt,
      progressPct: Number(sd.progressPct || 0),
      status: sd.status as ProjectStatus,
      active: Boolean(sd.active),
      visibility,
      revokedAt: tsToIso(sd.revokedAt),
      createdAt: tsToIso(sd.createdAt),
      updatedAt: tsToIso(sd.updatedAt),
    };

    const base = `portalSpaces/${tokenHash}`;
    const [
      milestonesSnap,
      updatesSnap,
      quotationsSnap,
      invoicesSnap,
      paymentsSnap,
      filesSnap,
      messagesSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, base, 'milestones'), limit(100))),
      getDocs(query(collection(db, base, 'updates'), limit(100))),
      getDocs(query(collection(db, base, 'quotations'), limit(50))),
      getDocs(query(collection(db, base, 'invoices'), limit(50))),
      getDocs(query(collection(db, base, 'payments'), limit(100))),
      getDocs(query(collection(db, base, 'files'), where('approvedForClient', '==', true), limit(100))),
      getDocs(query(collection(db, base, 'messages'), limit(200))),
    ]);

    const milestones: PortalMilestoneRecord[] = milestonesSnap.docs
      .map((d) => ({
        ...(d.data() as PortalMilestoneRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
        updatedAt: tsToIso(d.data().updatedAt),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const updates: PortalUpdateRecord[] = sortByDateDesc(
      updatesSnap.docs.map((d) => ({
        ...(d.data() as PortalUpdateRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
      })),
    );

    const quotations: PortalQuotationRecord[] = sortByDateDesc(
      quotationsSnap.docs.map((d) => ({
        ...(d.data() as PortalQuotationRecord),
        id: d.id,
        clientDecisionAt: tsToIso(d.data().clientDecisionAt),
        createdAt: tsToIso(d.data().createdAt),
        updatedAt: tsToIso(d.data().updatedAt),
      })),
    );

    const invoices: PortalInvoiceRecord[] = sortByDateDesc(
      invoicesSnap.docs.map((d) => ({
        ...(d.data() as PortalInvoiceRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
        updatedAt: tsToIso(d.data().updatedAt),
      })),
    );

    const payments: PortalPaymentRecord[] = sortByDateDesc(
      paymentsSnap.docs.map((d) => ({
        ...(d.data() as PortalPaymentRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
      })),
    );

    const files: PortalFileRecord[] = sortByDateDesc(
      filesSnap.docs.map((d) => ({
        ...(d.data() as PortalFileRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
        updatedAt: tsToIso(d.data().updatedAt),
      })),
    );

    const messages: PortalMessageRecord[] = sortByDateAsc(
      messagesSnap.docs.map((d) => ({
        ...(d.data() as PortalMessageRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
      })),
    );

    return {
      status: 'ok',
      tokenHash,
      bundle: { space, milestones, updates, quotations, invoices, payments, files, messages },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      return { status: 'revoked' };
    }
    throw err;
  }
}

export async function clientRespondToQuotation(
  tokenHash: string,
  quoteId: string,
  decision: 'Accepted' | 'Declined',
  note: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'portalSpaces', tokenHash, 'quotations', quoteId), {
      status: decision,
      clientDecisionNote: note.trim().slice(0, 500),
      clientDecisionAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portalSpaces/${tokenHash}/quotations/${quoteId}`);
  }
}

export async function clientSendMessage(
  tokenHash: string,
  senderName: string,
  kind: 'message' | 'revision' | 'feedback',
  body: string,
): Promise<void> {
  const id = makeShortEntityId('msg');
  try {
    await setDoc(doc(db, 'portalSpaces', tokenHash, 'messages', id), {
      id,
      sender: 'client',
      senderName: senderName.trim().slice(0, 120) || 'Client',
      kind,
      body: body.trim().slice(0, 2500),
      readByAdmin: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `portalSpaces/${tokenHash}/messages/${id}`);
  }
}

export async function fetchPortalFileInlineContent(
  tokenHash: string,
  fileId: string,
): Promise<{ mimeType: string; dataBase64: string } | null> {
  try {
    const snap = await getDoc(doc(db, 'portalSpaces', tokenHash, 'fileContents', fileId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return { mimeType: String(d.mimeType), dataBase64: String(d.dataBase64) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `portalSpaces/${tokenHash}/fileContents/${fileId}`);
  }
}

// =========================================================================
// 2. ADMIN PORTAL MANAGEMENT (Verified Firebase Admin Auth Required)
// =========================================================================

function mapClientDoc(d: DocumentSnapshot): ClientRecord {
  const data = d.data() as ClientRecord;
  return hydrateClientRecord({
    ...data,
    id: d.id,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  });
}

function mapProjectDoc(d: DocumentSnapshot): PortalProjectRecord {
  const data = d.data() as PortalProjectRecord;
  return {
    ...data,
    id: d.id,
    tokenCreatedAt: tsToIso(data.tokenCreatedAt),
    lastTokenRotatedAt: tsToIso(data.lastTokenRotatedAt),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export interface AdminPortalOverviewResult {
  clients: ClientRecord[];
  projects: PortalProjectRecord[];
  clientsHasMore: boolean;
  clientsNextCursor: ClientsPageCursor;
  clientsComplete: boolean;
  projectsHasMore: boolean;
  projectsNextCursor: ProjectsPageCursor;
  projectsComplete: boolean;
  clientsError?: string;
  projectsError?: string;
  unavailableModules: string[];
}

export async function fetchAdminPortalOverview(
  accessOverride?: AdminReadAccess,
  options?: {
    loadAllProjects?: boolean;
    loadAllClients?: boolean;
    clientsPageSize?: number;
    projectsPageSize?: number;
  },
): Promise<AdminPortalOverviewResult> {
  const access = accessOverride ?? (await resolveCurrentAdminAccess());
  const unavailableModules: string[] = [];
  const loadAllProjects = options?.loadAllProjects ?? true;
  const loadAllClients = options?.loadAllClients ?? false;
  const clientsPageSize = Math.max(
    1,
    Math.min(CLIENTS_PAGE_SIZE, options?.clientsPageSize ?? CLIENTS_PAGE_SIZE),
  );
  const projectsPageSize = Math.max(
    1,
    Math.min(PROJECTS_PAGE_SIZE, options?.projectsPageSize ?? PROJECTS_PAGE_SIZE),
  );

  if (!access.canReadClients) unavailableModules.push('clients');
  if (!access.canReadProjects) unavailableModules.push('projects');

  if (!access.canReadClients && !access.canReadProjects) {
    return {
      clients: [],
      projects: [],
      clientsHasMore: false,
      clientsNextCursor: null,
      clientsComplete: false,
      projectsHasMore: false,
      projectsNextCursor: null,
      projectsComplete: false,
      unavailableModules,
    };
  }

  const [clientsRes, projectsRes] = await Promise.allSettled([
    access.canReadClients
      ? loadAllClients
        ? fetchAllClientsForLookupDetailed(access, { pageSize: clientsPageSize })
        : fetchClientsPage({ pageSize: clientsPageSize, accessOverride: access })
      : Promise.resolve(null),
    access.canReadProjects
      ? loadAllProjects
        ? fetchAllProjectsForLookupDetailed(access, { pageSize: projectsPageSize })
        : fetchProjectsPage({ pageSize: projectsPageSize, accessOverride: access })
      : Promise.resolve(null),
  ]);

  let clients: ClientRecord[] = [];
  let clientsHasMore = false;
  let clientsNextCursor: ClientsPageCursor = null;
  let clientsComplete = false;
  let clientsError: string | undefined;

  if (clientsRes.status === 'rejected') {
    unavailableModules.push('clients');
    clientsError =
      clientsRes.reason instanceof Error
        ? clientsRes.reason.message
        : 'Could not load customer records.';
    console.warn('Portal overview read skipped for clients:', clientsRes.reason);
  } else if (clientsRes.value) {
    if ('isComplete' in clientsRes.value) {
      clients = clientsRes.value.clients;
      clientsComplete = clientsRes.value.isComplete;
      clientsHasMore = !clientsRes.value.isComplete && !clientsRes.value.forbidden;
      clientsError = clientsRes.value.error;
      if (clientsRes.value.forbidden) {
        unavailableModules.push('clients');
      }
    } else {
      clients = clientsRes.value.clients;
      clientsHasMore = clientsRes.value.hasMore;
      clientsNextCursor = clientsRes.value.nextCursor;
      clientsComplete = !clientsRes.value.hasMore && !clientsRes.value.forbidden;
      if (clientsRes.value.forbidden) {
        unavailableModules.push('clients');
      }
    }
  }

  let projects: PortalProjectRecord[] = [];
  let projectsHasMore = false;
  let projectsNextCursor: ProjectsPageCursor = null;
  let projectsComplete = false;
  let projectsError: string | undefined;

  if (projectsRes.status === 'rejected') {
    unavailableModules.push('projects');
    projectsError =
      projectsRes.reason instanceof Error
        ? projectsRes.reason.message
        : 'Could not load project records.';
    console.warn('Portal overview read skipped for projects:', projectsRes.reason);
  } else if (projectsRes.value) {
    if ('isComplete' in projectsRes.value) {
      projects = projectsRes.value.projects;
      projectsComplete = projectsRes.value.isComplete;
      projectsHasMore = !projectsRes.value.isComplete && !projectsRes.value.forbidden;
      projectsError = projectsRes.value.error;
      if (projectsRes.value.forbidden) {
        unavailableModules.push('projects');
      }
    } else {
      projects = projectsRes.value.projects;
      projectsHasMore = projectsRes.value.hasMore;
      projectsNextCursor = projectsRes.value.nextCursor;
      projectsComplete = !projectsRes.value.hasMore && !projectsRes.value.forbidden;
      if (projectsRes.value.forbidden) {
        unavailableModules.push('projects');
      }
    }
  }

  return {
    clients,
    projects,
    clientsHasMore,
    clientsNextCursor,
    clientsComplete,
    projectsHasMore,
    projectsNextCursor,
    projectsComplete,
    clientsError,
    projectsError,
    unavailableModules,
  };
}

/**
 * Fetches a single deterministic cursor-based page of customer records.
 * Uses only the built-in single-field descending index on `createdAt` with a
 * DocumentSnapshot cursor (which Firestore implicitly tie-breaks by document path DESC,
 * avoiding any undeployed composite index requirement) and strictly enforces
 * `access.canReadClients` before querying Firestore.
 */
export async function fetchClientsPage(params?: {
  pageSize?: number;
  cursor?: ClientsPageCursor;
  accessOverride?: AdminReadAccess;
}): Promise<{
  clients: ClientRecord[];
  hasMore: boolean;
  nextCursor: ClientsPageCursor;
  forbidden?: boolean;
}> {
  const access = params?.accessOverride ?? (await resolveCurrentAdminAccess());
  if (!access.canReadClients) {
    return { clients: [], hasMore: false, nextCursor: null, forbidden: true };
  }
  if (params?.cursor !== undefined && params?.cursor !== null && !isValidDocumentSnapshotCursor(params.cursor)) {
    throw new Error('Invalid customer pagination cursor. Refresh the customer list and try again.');
  }
  const pageSize = Math.max(1, Math.min(CLIENTS_PAGE_SIZE, params?.pageSize ?? CLIENTS_PAGE_SIZE));
  try {
    const q = params?.cursor
      ? query(
          collection(db, 'clients'),
          orderBy('createdAt', 'desc'),
          startAfter(params.cursor),
          limit(pageSize + 1),
        )
      : query(collection(db, 'clients'), orderBy('createdAt', 'desc'), limit(pageSize + 1));
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      clients: docs.map((d) => mapClientDoc(d)),
      hasMore,
      nextCursor: hasMore && docs.length > 0 ? docs[docs.length - 1] : null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clients');
  }
}

/**
 * Fetches a single deterministic cursor-based page of project records.
 * Uses only the built-in single-field descending index on `createdAt` with a
 * DocumentSnapshot cursor (implicit __name__ DESC tie-breaker; zero composite index required)
 * and strictly enforces `access.canReadProjects`.
 */
export async function fetchProjectsPage(params?: {
  pageSize?: number;
  cursor?: ProjectsPageCursor;
  accessOverride?: AdminReadAccess;
}): Promise<{
  projects: PortalProjectRecord[];
  hasMore: boolean;
  nextCursor: ProjectsPageCursor;
  forbidden?: boolean;
}> {
  const access = params?.accessOverride ?? (await resolveCurrentAdminAccess());
  if (!access.canReadProjects) {
    return { projects: [], hasMore: false, nextCursor: null, forbidden: true };
  }
  if (params?.cursor !== undefined && params?.cursor !== null && !isValidDocumentSnapshotCursor(params.cursor)) {
    throw new Error('Invalid project pagination cursor. Refresh the project list and try again.');
  }
  const pageSize = Math.max(1, Math.min(PROJECTS_PAGE_SIZE, params?.pageSize ?? PROJECTS_PAGE_SIZE));
  try {
    const q = params?.cursor
      ? query(
          collection(db, 'projects'),
          orderBy('createdAt', 'desc'),
          startAfter(params.cursor),
          limit(pageSize + 1),
        )
      : query(collection(db, 'projects'), orderBy('createdAt', 'desc'), limit(pageSize + 1));
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      projects: docs.map((d) => mapProjectDoc(d)),
      hasMore,
      nextCursor: hasMore && docs.length > 0 ? docs[docs.length - 1] : null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'projects');
  }
}

/**
 * Walks all accessible customer pages without an arbitrary 10-page / 1,500-record ceiling.
 * Always reports exact completeness (`isComplete`, `forbidden`, `error`) so callers never
 * mistake an incomplete scan for the full database.
 */
export async function fetchAllClientsForLookupDetailed(
  accessOverride?: AdminReadAccess,
  options?: { pageSize?: number },
): Promise<{
  clients: ClientRecord[];
  isComplete: boolean;
  pagesLoaded: number;
  forbidden: boolean;
  error?: string;
}> {
  const access = accessOverride ?? (await resolveCurrentAdminAccess());
  if (!access.canReadClients) {
    return {
      clients: [],
      isComplete: false,
      pagesLoaded: 0,
      forbidden: true,
      error: 'Permission denied while reading customer records.',
    };
  }
  const pageSize = Math.max(1, Math.min(CLIENTS_PAGE_SIZE, options?.pageSize ?? CLIENTS_PAGE_SIZE));
  const result = await paginateAllPages<ClientRecord, DocumentSnapshot>({
    fetchPage: async (cursor) => {
      const page = await fetchClientsPage({ pageSize, cursor, accessOverride: access });
      return {
        items: page.clients,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        forbidden: page.forbidden,
      };
    },
    getCursorKey: (snap) => snap.id,
  });
  return {
    clients: result.items,
    isComplete: result.isComplete,
    pagesLoaded: result.pagesLoaded,
    forbidden: result.forbidden,
    error: result.error,
  };
}

/**
 * Loads all accessible customers for duplicate detection during conversions.
 * Throws if pagination fails partway through so incomplete results are never
 * silently treated as complete (which could create duplicate customer records).
 */
export async function fetchAllClientsForLookup(
  accessOverride?: AdminReadAccess,
): Promise<ClientRecord[]> {
  const result = await fetchAllClientsForLookupDetailed(accessOverride);
  if (result.forbidden) {
    return [];
  }
  if (!result.isComplete) {
    throw new Error(
      result.error ||
        'Could not finish checking existing customer records. Retry before creating a new customer.',
    );
  }
  return result.clients;
}

/**
 * Walks all accessible project pages without the old fixed 150-project limit.
 * Always reports exact completeness (`isComplete`, `forbidden`, `error`).
 */
export async function fetchAllProjectsForLookupDetailed(
  accessOverride?: AdminReadAccess,
  options?: { pageSize?: number },
): Promise<{
  projects: PortalProjectRecord[];
  isComplete: boolean;
  pagesLoaded: number;
  forbidden: boolean;
  error?: string;
}> {
  const access = accessOverride ?? (await resolveCurrentAdminAccess());
  if (!access.canReadProjects) {
    return {
      projects: [],
      isComplete: false,
      pagesLoaded: 0,
      forbidden: true,
      error: 'Permission denied while reading project records.',
    };
  }
  const pageSize = Math.max(1, Math.min(PROJECTS_PAGE_SIZE, options?.pageSize ?? PROJECTS_PAGE_SIZE));
  const result = await paginateAllPages<PortalProjectRecord, DocumentSnapshot>({
    fetchPage: async (cursor) => {
      const page = await fetchProjectsPage({ pageSize, cursor, accessOverride: access });
      return {
        items: page.projects,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        forbidden: page.forbidden,
      };
    },
    getCursorKey: (snap) => snap.id,
  });
  return {
    projects: result.items,
    isComplete: result.isComplete,
    pagesLoaded: result.pagesLoaded,
    forbidden: result.forbidden,
    error: result.error,
  };
}

export async function fetchAdminProjectDetail(project: PortalProjectRecord): Promise<{
  bundle: PortalDashboardBundle;
  tokenHistory: PortalTokenHistoryRecord[];
}> {
  const spaceHash = project.currentSpaceHash;
  const base = `portalSpaces/${spaceHash}`;
  try {
    const [
      spaceSnap,
      milestonesSnap,
      updatesSnap,
      quotationsSnap,
      invoicesSnap,
      paymentsSnap,
      filesSnap,
      messagesSnap,
      historySnap,
    ] = await Promise.all([
      getDoc(doc(db, 'portalSpaces', spaceHash)),
      getDocs(query(collection(db, base, 'milestones'), limit(100))),
      getDocs(query(collection(db, base, 'updates'), limit(100))),
      getDocs(query(collection(db, base, 'quotations'), limit(50))),
      getDocs(query(collection(db, base, 'invoices'), limit(50))),
      getDocs(query(collection(db, base, 'payments'), limit(100))),
      getDocs(query(collection(db, base, 'files'), limit(100))),
      getDocs(query(collection(db, base, 'messages'), limit(200))),
      getDocs(query(collection(db, 'projects', project.id, 'tokenHistory'), limit(50))),
    ]);

    const sd = spaceSnap.exists() ? spaceSnap.data() : {};
    const rawVis = sd.visibility && typeof sd.visibility === 'object' ? (sd.visibility as Partial<PortalVisibilityConfig>) : project.visibility || {};
    const visibility: PortalVisibilityConfig = {
      ...DEFAULT_PORTAL_VISIBILITY,
      ...rawVis,
    };
    const space: PortalSpaceRecord = {
      projectId: project.id,
      projectRef: project.projectRef,
      clientName: String(sd.clientName || project.clientName),
      businessName: sd.businessName ? String(sd.businessName) : project.businessName,
      title: String(sd.title || project.title),
      serviceCategory: String(sd.serviceCategory || project.serviceCategory),
      description: String(sd.description ?? project.description),
      startDate: sd.startDate ? String(sd.startDate) : project.startDate,
      expectedCompletionDate: sd.expectedCompletionDate ? String(sd.expectedCompletionDate) : project.expectedCompletionDate,
      expiresAt: sd.expiresAt ? String(sd.expiresAt) : project.expiresAt,
      progressPct: Number(sd.progressPct ?? project.progressPct ?? 0),
      status: (sd.status || project.status) as ProjectStatus,
      active: Boolean(sd.active),
      visibility,
      revokedAt: tsToIso(sd.revokedAt),
      createdAt: tsToIso(sd.createdAt) || project.createdAt,
      updatedAt: tsToIso(sd.updatedAt) || project.updatedAt,
    };

    return {
      bundle: {
        space,
        milestones: milestonesSnap.docs
          .map((d) => ({ ...(d.data() as PortalMilestoneRecord), id: d.id, createdAt: tsToIso(d.data().createdAt), updatedAt: tsToIso(d.data().updatedAt) }))
          .sort((a, b) => a.sortOrder - b.sortOrder),
        updates: sortByDateDesc(updatesSnap.docs.map((d) => ({ ...(d.data() as PortalUpdateRecord), id: d.id, createdAt: tsToIso(d.data().createdAt) }))),
        quotations: sortByDateDesc(quotationsSnap.docs.map((d) => ({ ...(d.data() as PortalQuotationRecord), id: d.id, clientDecisionAt: tsToIso(d.data().clientDecisionAt), createdAt: tsToIso(d.data().createdAt), updatedAt: tsToIso(d.data().updatedAt) }))),
        invoices: sortByDateDesc(invoicesSnap.docs.map((d) => ({ ...(d.data() as PortalInvoiceRecord), id: d.id, createdAt: tsToIso(d.data().createdAt), updatedAt: tsToIso(d.data().updatedAt) }))),
        payments: sortByDateDesc(paymentsSnap.docs.map((d) => ({ ...(d.data() as PortalPaymentRecord), id: d.id, createdAt: tsToIso(d.data().createdAt) }))),
        files: sortByDateDesc(filesSnap.docs.map((d) => ({ ...(d.data() as PortalFileRecord), id: d.id, createdAt: tsToIso(d.data().createdAt), updatedAt: tsToIso(d.data().updatedAt) }))),
        messages: sortByDateAsc(messagesSnap.docs.map((d) => ({ ...(d.data() as PortalMessageRecord), id: d.id, createdAt: tsToIso(d.data().createdAt) }))),
      },
      tokenHistory: sortByDateDesc(
        historySnap.docs.map((d) => ({
          ...(d.data() as PortalTokenHistoryRecord),
          id: d.id,
          createdAt: tsToIso(d.data().createdAt),
          revokedAt: tsToIso(d.data().revokedAt),
        })),
      ),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `projects/${project.id}/detail`);
  }
}

export async function createClientRecord(input: {
  fullName: string;
  businessName?: string;
  email: string;
  phone?: string;
  notes?: string;
  meta?: Omit<CustomerProfileMeta, 'activities'>;
  actorName?: string;
  onAuditWarning?: (message: string) => void;
}): Promise<ClientRecord> {
  const id = makeShortEntityId('cli');
  const nowIso = new Date().toISOString();
  const actor = input.actorName || auth.currentUser?.displayName || auth.currentUser?.email || 'Admin';
  const meta: CustomerProfileMeta = {
    customerCode: input.meta?.customerCode || generateCustomerCode(),
    customerType: input.meta?.customerType || (input.businessName?.trim() ? 'Business' : 'Individual'),
    status: input.meta?.status || 'Active',
    registeredDate: input.meta?.registeredDate || nowIso.slice(0, 10),
    source: input.meta?.source || 'Direct',
    altPhone: input.meta?.altPhone,
    address: input.meta?.address,
    city: input.meta?.city,
    country: input.meta?.country,
    registrationNumber: input.meta?.registrationNumber,
    industry: input.meta?.industry,
    website: input.meta?.website,
    assignedAdminUid: input.meta?.assignedAdminUid,
    assignedAdminName: input.meta?.assignedAdminName,
    activities: appendMetaActivity(
      [],
      'created',
      `Registered (${metaSourceLabel(input.meta?.source)})`,
      actor,
    ),
  };
  const metaErr = validateCustomerMetadataLimits(meta);
  if (metaErr) {
    throw new Error(metaErr);
  }
  const encodedResult = encodeClientNotesEnvelopeStrict(meta, input.notes);
  if (!encodedResult.ok) {
    throw new Error(encodedResult.error);
  }
  const encodedNotes = encodedResult.value;
  try {
    const data = cleanOptional({
      id,
      fullName: input.fullName.trim().slice(0, 120),
      businessName: input.businessName?.trim().slice(0, 140) || undefined,
      email: input.email.trim().slice(0, 160),
      phone: input.phone?.trim().slice(0, 40) || undefined,
      notes: encodedNotes || undefined,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'clients', id), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clients/${id}`);
  }
  await logClientAuditNonFatal(
    'create_client',
    id,
    `Created client "${input.fullName.trim()}".`,
    input.onAuditWarning,
  );
  return hydrateClientRecord({
    id,
    fullName: input.fullName.trim(),
    businessName: input.businessName?.trim() || undefined,
    email: input.email.trim(),
    phone: input.phone?.trim() || undefined,
    notes: encodedNotes || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

function metaSourceLabel(source?: string): string {
  return source && source.trim() ? source.trim() : 'Direct';
}

export async function createPortalProject(input: {
  clientId: string;
  clientName: string;
  businessName?: string;
  clientEmail?: string;
  title: string;
  serviceCategory: string;
  description: string;
  startDate?: string;
  expectedCompletionDate?: string;
  expiresAt?: string;
  status: ProjectStatus;
  progressPct: number;
  sourceQuoteId?: string;
  initialQuotation?: Omit<PortalQuotationRecord, 'id' | 'createdAt' | 'updatedAt'>;
}): Promise<{ project: PortalProjectRecord; accessUrl: string; rawToken: string }> {
  const projectId = makeShortEntityId('prj');
  const projectRef = makePortalRef('PRJ');
  const rawToken = generateRawPortalToken();
  const tokenHash = await hashPortalToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 8);
  const progressPct = Math.max(0, Math.min(100, Math.round(input.progressPct)));
  const cleanExpiresAt = input.expiresAt?.trim().slice(0, 32) || undefined;

  try {
    const batch = writeBatch(db);
    const projectDoc = cleanOptional({
      id: projectId,
      projectRef,
      clientId: input.clientId,
      clientName: input.clientName.trim().slice(0, 120),
      businessName: input.businessName?.trim().slice(0, 140) || undefined,
      clientEmail: input.clientEmail?.trim().slice(0, 160) || undefined,
      title: input.title.trim().slice(0, 160),
      serviceCategory: input.serviceCategory.trim().slice(0, 80),
      description: input.description.trim().slice(0, 3000),
      startDate: input.startDate?.trim() || undefined,
      expectedCompletionDate: input.expectedCompletionDate?.trim() || undefined,
      expiresAt: cleanExpiresAt,
      progressPct,
      status: input.status,
      currentSpaceHash: tokenHash,
      linkStatus: 'active',
      tokenPrefix,
      sourceQuoteId: input.sourceQuoteId || undefined,
      tokenCreatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const spaceDoc = cleanOptional({
      projectId,
      projectRef,
      clientName: input.clientName.trim().slice(0, 120),
      businessName: input.businessName?.trim().slice(0, 140) || undefined,
      title: input.title.trim().slice(0, 160),
      serviceCategory: input.serviceCategory.trim().slice(0, 80),
      description: input.description.trim().slice(0, 3000),
      startDate: input.startDate?.trim() || undefined,
      expectedCompletionDate: input.expectedCompletionDate?.trim() || undefined,
      expiresAt: cleanExpiresAt,
      progressPct,
      status: input.status,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'projects', projectId), projectDoc);
    batch.set(doc(db, 'portalSpaces', tokenHash), spaceDoc);
    batch.set(doc(db, 'projects', projectId, 'tokenHistory', tokenHash), {
      tokenHash,
      tokenPrefix,
      status: 'active',
      createdAt: serverTimestamp(),
    });

    if (input.initialQuotation) {
      const qId = makeShortEntityId('qt');
      const sub = Math.round(input.initialQuotation.subtotalKes);
      const tax = Math.round(input.initialQuotation.taxAmountKes);
      batch.set(
        doc(db, 'portalSpaces', tokenHash, 'quotations', qId),
        cleanOptional({
          ...input.initialQuotation,
          id: qId,
          subtotalKes: sub,
          taxAmountKes: tax,
          totalKes: sub + tax,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }

    await batch.commit();
    await logAudit('create_portal_project', 'project', projectId, `Created client portal project ${projectRef} "${input.title.trim()}" and issued access link.`);

    return {
      project: {
        id: projectId,
        projectRef,
        clientId: input.clientId,
        clientName: input.clientName.trim(),
        businessName: input.businessName?.trim() || undefined,
        clientEmail: input.clientEmail?.trim() || undefined,
        title: input.title.trim(),
        serviceCategory: input.serviceCategory.trim(),
        description: input.description.trim(),
        startDate: input.startDate || undefined,
        expectedCompletionDate: input.expectedCompletionDate || undefined,
        expiresAt: cleanExpiresAt,
        progressPct,
        status: input.status,
        currentSpaceHash: tokenHash,
        linkStatus: 'active',
        tokenPrefix,
        sourceQuoteId: input.sourceQuoteId || undefined,
        createdAt: new Date().toISOString(),
      },
      accessUrl: buildPortalAccessUrl(rawToken),
      rawToken,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}`);
  }
}

export async function convertQuoteToPortalProject(
  quote: QuoteRecord,
  existingClients?: ClientRecord[],
  existingClientsComplete = false,
): Promise<{
  project: PortalProjectRecord;
  accessUrl: string;
}> {
  let pool: ClientRecord[];
  if (existingClients && existingClientsComplete) {
    pool = existingClients;
  } else {
    const lookup = await fetchAllClientsForLookupDetailed();
    if (!lookup.isComplete && !lookup.forbidden) {
      throw new Error(
        lookup.error ||
          'Could not verify all existing customer records before converting this quotation. Retry when your connection is stable.',
      );
    }
    pool = lookup.forbidden ? existingClients || [] : lookup.clients;
  }
  const existingMatch = findDuplicateClient(pool, { email: quote.email, phone: quote.phone });
  let client = existingMatch?.client;
  if (!client) {
    try {
      client = await createClientRecord({
        fullName: quote.fullName,
        businessName: quote.organisation,
        email: quote.email,
        phone: quote.phone,
        notes: `Converted from quote request ${quote.referenceId}`,
        meta: {
          customerType: quote.organisation?.trim() ? 'Business' : 'Individual',
          source: 'Website',
          status: 'Active',
        },
      });
    } catch (err) {
      const permMsg = formatCustomerCreationPermissionError(err, 'quotation conversion');
      if (permMsg) throw new Error(permMsg);
      throw err;
    }
  }

  const issueDate = new Date().toISOString().slice(0, 10);
  const expiry = new Date(Date.now() + (quote.validityDays || 30) * 86_400_000).toISOString().slice(0, 10);
  const firstCategory = quote.projectType || quote.selectedServices[0]?.title || 'Digital Solutions';

  const result = await createPortalProject({
    clientId: client.id,
    clientName: quote.fullName,
    businessName: quote.organisation,
    clientEmail: quote.email,
    title: quote.projectTitle || `${quote.fullName} — Project`,
    serviceCategory: firstCategory.slice(0, 80),
    description: quote.description,
    startDate: issueDate,
    status: 'Pending',
    progressPct: 10,
    sourceQuoteId: quote.id,
    initialQuotation: {
      referenceId: quote.referenceId,
      title: quote.projectTitle || `Quotation ${quote.referenceId}`,
      description: quote.description,
      clientName: quote.fullName,
      businessName: quote.organisation,
      clientEmail: quote.email,
      clientPhone: quote.phone,
      selectedServices: quote.selectedServices,
      currency: 'KES',
      subtotalKes: quote.subtotalKes,
      taxRatePct: quote.taxRatePct,
      taxAmountKes: quote.taxAmountKes,
      totalKes: quote.totalKes,
      issueDate,
      expiryDate: expiry,
      validityDays: quote.validityDays || 30,
      status: quote.status === 'Accepted' ? 'Accepted' : 'Sent to Customer',
    },
  });

  return { project: result.project, accessUrl: result.accessUrl };
}

export async function updatePortalProjectDetails(
  project: PortalProjectRecord,
  patch: {
    title: string;
    serviceCategory: string;
    description: string;
    startDate?: string;
    expectedCompletionDate?: string;
    expiresAt?: string;
    progressPct: number;
    status: ProjectStatus;
    adminNotes?: string;
  },
): Promise<void> {
  const progressPct = Math.max(0, Math.min(100, Math.round(patch.progressPct)));
  const cleanExpiresAt = patch.expiresAt?.trim().slice(0, 32) || '';
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'projects', project.id),
      cleanOptional({
        title: patch.title.trim().slice(0, 160),
        serviceCategory: patch.serviceCategory.trim().slice(0, 80),
        description: patch.description.trim().slice(0, 3000),
        startDate: patch.startDate || '',
        expectedCompletionDate: patch.expectedCompletionDate || '',
        expiresAt: cleanExpiresAt,
        progressPct,
        status: patch.status,
        adminNotes: patch.adminNotes?.slice(0, 2000) || '',
        updatedAt: serverTimestamp(),
      }),
    );
    batch.update(
      doc(db, 'portalSpaces', project.currentSpaceHash),
      cleanOptional({
        title: patch.title.trim().slice(0, 160),
        serviceCategory: patch.serviceCategory.trim().slice(0, 80),
        description: patch.description.trim().slice(0, 3000),
        startDate: patch.startDate || '',
        expectedCompletionDate: patch.expectedCompletionDate || '',
        expiresAt: cleanExpiresAt,
        progressPct,
        status: patch.status,
        updatedAt: serverTimestamp(),
      }),
    );
    await batch.commit();
    await logAudit('update_portal_project', 'project', project.id, `Updated ${project.projectRef} (${patch.status}, ${progressPct}%).`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${project.id}`);
  }
}

export async function revokePortalAccessLink(project: PortalProjectRecord): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'portalSpaces', project.currentSpaceHash), {
      active: false,
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'projects', project.id), {
      linkStatus: 'revoked',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'projects', project.id, 'tokenHistory', project.currentSpaceHash), {
      status: 'revoked',
      revokedAt: serverTimestamp(),
    });
    await batch.commit();
    await logAudit('revoke_portal_link', 'project', project.id, `Revoked client portal access link for ${project.projectRef}.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portalSpaces/${project.currentSpaceHash}`);
  }
}

export async function regeneratePortalAccessLink(
  project: PortalProjectRecord,
  expiresAt?: string,
): Promise<{
  newTokenHash: string;
  tokenPrefix: string;
  accessUrl: string;
}> {
  const oldHash = project.currentSpaceHash;
  const rawToken = generateRawPortalToken();
  const newHash = await hashPortalToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 8);

  const subcollections = [
    'milestones',
    'updates',
    'quotations',
    'invoices',
    'payments',
    'files',
    'fileContents',
    'messages',
  ];

  try {
    const oldSpaceSnap = await getDoc(doc(db, 'portalSpaces', oldHash));
    const oldSpaceData = oldSpaceSnap.exists() ? oldSpaceSnap.data() : {};

    // Read all subcollection docs to migrate atomically to the new capability space
    const copyOps: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
    for (const col of subcollections) {
      const snap = await getDocs(query(collection(db, 'portalSpaces', oldHash, col), limit(250)));
      snap.docs.forEach((d) => {
        copyOps.push({ col, id: d.id, data: d.data() });
      });
    }

    // 1. Create new active portalSpace and disable old one immediately
    const coreBatch = writeBatch(db);
    coreBatch.set(
      doc(db, 'portalSpaces', newHash),
      cleanOptional({
        projectId: project.id,
        projectRef: project.projectRef,
        clientName: oldSpaceData.clientName || project.clientName,
        businessName: oldSpaceData.businessName || project.businessName,
        title: oldSpaceData.title || project.title,
        serviceCategory: oldSpaceData.serviceCategory || project.serviceCategory,
        description: oldSpaceData.description ?? project.description,
        startDate: oldSpaceData.startDate || project.startDate,
        expectedCompletionDate: oldSpaceData.expectedCompletionDate || project.expectedCompletionDate,
        expiresAt:
          expiresAt !== undefined
            ? expiresAt.trim().slice(0, 32)
            : oldSpaceData.expiresAt || project.expiresAt || undefined,
        progressPct: Number(oldSpaceData.progressPct ?? project.progressPct ?? 0),
        status: oldSpaceData.status || project.status,
        visibility: oldSpaceData.visibility || project.visibility || DEFAULT_PORTAL_VISIBILITY,
        active: true,
        createdAt: oldSpaceData.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // 2. Copy first chunk inside same batch if <= 380 docs, otherwise split chunks
    const firstChunk = copyOps.slice(0, 380);
    for (const op of firstChunk) {
      const payload = { ...op.data };
      if (op.col !== 'updates' && op.col !== 'payments' && op.col !== 'fileContents' && op.col !== 'messages') {
        payload.updatedAt = serverTimestamp();
      }
      coreBatch.set(doc(db, 'portalSpaces', newHash, op.col, op.id), payload);
    }

    if (oldSpaceSnap.exists()) {
      coreBatch.update(doc(db, 'portalSpaces', oldHash), {
        active: false,
        revokedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    coreBatch.update(
      doc(db, 'projects', project.id),
      cleanOptional({
        currentSpaceHash: newHash,
        linkStatus: 'active',
        tokenPrefix,
        expiresAt:
          expiresAt !== undefined
            ? expiresAt.trim().slice(0, 32)
            : project.expiresAt || undefined,
        lastTokenRotatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    coreBatch.set(doc(db, 'projects', project.id, 'tokenHistory', newHash), {
      tokenHash: newHash,
      tokenPrefix,
      status: 'active',
      createdAt: serverTimestamp(),
    });

    const oldHistSnap = await getDoc(doc(db, 'projects', project.id, 'tokenHistory', oldHash));
    if (oldHistSnap.exists()) {
      coreBatch.update(doc(db, 'projects', project.id, 'tokenHistory', oldHash), {
        status: 'revoked',
        revokedAt: serverTimestamp(),
      });
    }

    await coreBatch.commit();

    // Remaining chunks if project had > 380 records
    for (let i = 380; i < copyOps.length; i += 400) {
      const chunkBatch = writeBatch(db);
      for (const op of copyOps.slice(i, i + 400)) {
        const payload = { ...op.data };
        if (op.col !== 'updates' && op.col !== 'payments' && op.col !== 'fileContents' && op.col !== 'messages') {
          payload.updatedAt = serverTimestamp();
        }
        chunkBatch.set(doc(db, 'portalSpaces', newHash, op.col, op.id), payload);
      }
      await chunkBatch.commit();
    }

    await logAudit('regenerate_portal_link', 'project', project.id, `Regenerated client portal link for ${project.projectRef} and revoked previous link.`);

    return {
      newTokenHash: newHash,
      tokenPrefix,
      accessUrl: buildPortalAccessUrl(rawToken),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `projects/${project.id}/regenerate-link`);
  }
}

// --- Milestones & Updates ---

export async function savePortalMilestone(
  spaceHash: string,
  milestone: {
    id?: string;
    title: string;
    description?: string;
    dueDate?: string;
    completedDate?: string;
    status: ProjectStatus;
    sortOrder: number;
  },
): Promise<void> {
  const id = milestone.id || makeShortEntityId('ms');
  const isNew = !milestone.id;
  try {
    const ref = doc(db, 'portalSpaces', spaceHash, 'milestones', id);
    if (isNew) {
      await setDoc(
        ref,
        cleanOptional({
          id,
          title: milestone.title.trim().slice(0, 140),
          description: milestone.description?.trim().slice(0, 1000) || undefined,
          dueDate: milestone.dueDate || undefined,
          completedDate: milestone.completedDate || undefined,
          status: milestone.status,
          sortOrder: Math.max(0, Math.min(1000, Math.round(milestone.sortOrder))),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      await updateDoc(
        ref,
        cleanOptional({
          title: milestone.title.trim().slice(0, 140),
          description: milestone.description?.trim().slice(0, 1000) || '',
          dueDate: milestone.dueDate || '',
          completedDate: milestone.completedDate || '',
          status: milestone.status,
          sortOrder: Math.max(0, Math.min(1000, Math.round(milestone.sortOrder))),
          updatedAt: serverTimestamp(),
        }),
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `portalSpaces/${spaceHash}/milestones/${id}`);
  }
}

export async function deletePortalMilestone(spaceHash: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'portalSpaces', spaceHash, 'milestones', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `portalSpaces/${spaceHash}/milestones/${id}`);
  }
}

export async function addPortalUpdate(
  spaceHash: string,
  input: { title: string; body: string; statusSnapshot?: string; progressPctSnapshot?: number },
): Promise<void> {
  const id = makeShortEntityId('upd');
  try {
    await setDoc(
      doc(db, 'portalSpaces', spaceHash, 'updates', id),
      cleanOptional({
        id,
        title: input.title.trim().slice(0, 160),
        body: input.body.trim().slice(0, 2500),
        statusSnapshot: input.statusSnapshot,
        progressPctSnapshot:
          typeof input.progressPctSnapshot === 'number'
            ? Math.max(0, Math.min(100, Math.round(input.progressPctSnapshot)))
            : undefined,
        createdAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `portalSpaces/${spaceHash}/updates/${id}`);
  }
}

// --- Quotations inside Portal ---

export async function savePortalQuotation(
  spaceHash: string,
  quote: {
    id?: string;
    referenceId: string;
    title: string;
    description?: string;
    clientName?: string;
    businessName?: string;
    clientEmail?: string;
    clientPhone?: string;
    selectedServices: SelectedServiceLine[];
    taxRatePct: number;
    issueDate?: string;
    expiryDate?: string;
    validityDays: number;
    terms?: string;
    status: PortalQuotationStatus;
  },
): Promise<void> {
  const id = quote.id || makeShortEntityId('qt');
  const subtotalKes = quote.selectedServices.reduce(
    (sum, s) => sum + Math.round(s.unitPriceKes) * Math.max(1, Math.round(s.quantity)),
    0,
  );
  const taxRatePct = Math.max(0, Math.min(35, Number(quote.taxRatePct) || 0));
  const taxAmountKes = Math.round((subtotalKes * taxRatePct) / 100);
  const totalKes = subtotalKes + taxAmountKes;

  try {
    const ref = doc(db, 'portalSpaces', spaceHash, 'quotations', id);
    const payload = cleanOptional({
      id,
      referenceId: quote.referenceId.trim().slice(0, 40),
      title: quote.title.trim().slice(0, 160),
      description: quote.description?.trim().slice(0, 3000) || undefined,
      clientName: quote.clientName?.trim().slice(0, 120) || undefined,
      businessName: quote.businessName?.trim().slice(0, 140) || undefined,
      clientEmail: quote.clientEmail?.trim().slice(0, 160) || undefined,
      clientPhone: quote.clientPhone?.trim().slice(0, 40) || undefined,
      selectedServices: quote.selectedServices.slice(0, 15),
      currency: 'KES',
      subtotalKes,
      taxRatePct,
      taxAmountKes,
      totalKes,
      issueDate: quote.issueDate || new Date().toISOString().slice(0, 10),
      expiryDate: quote.expiryDate || undefined,
      validityDays: Math.max(1, Math.min(365, Math.round(quote.validityDays || 30))),
      terms: quote.terms?.slice(0, 2500) || undefined,
      status: quote.status,
      updatedAt: serverTimestamp(),
    });
    if (!quote.id) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `portalSpaces/${spaceHash}/quotations/${id}`);
  }
}

export async function updatePortalQuotationStatus(
  spaceHash: string,
  quoteId: string,
  status: PortalQuotationStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'portalSpaces', spaceHash, 'quotations', quoteId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portalSpaces/${spaceHash}/quotations/${quoteId}`);
  }
}

// --- Invoices & Verified Payments ---

export async function createPortalInvoice(
  spaceHash: string,
  input: {
    invoiceNumber?: string;
    projectName: string;
    clientName?: string;
    businessName?: string;
    clientEmail?: string;
    lineItems: InvoiceLineItem[];
    taxRatePct: number;
    issueDate: string;
    dueDate: string;
    paymentStatus: InvoicePaymentStatus;
    notes?: string;
  },
): Promise<void> {
  const id = makeShortEntityId('inv');
  const invoiceNumber = input.invoiceNumber?.trim() || makePortalRef('INV');
  const normalizedLines = input.lineItems.slice(0, 20).map((l) => {
    const unit = Math.max(0, Math.round(l.unitPriceKes));
    const qty = Math.max(1, Math.round(l.quantity));
    return {
      description: l.description.trim().slice(0, 200),
      unitLabel: l.unitLabel.trim().slice(0, 40) || 'Item',
      unitPriceKes: unit,
      quantity: qty,
      lineAmountKes: unit * qty,
    };
  });
  const subtotalKes = normalizedLines.reduce((sum, l) => sum + l.lineAmountKes, 0);
  const taxRatePct = Math.max(0, Math.min(35, Number(input.taxRatePct) || 0));
  const taxAmountKes = Math.round((subtotalKes * taxRatePct) / 100);
  const totalKes = subtotalKes + taxAmountKes;

  try {
    await setDoc(
      doc(db, 'portalSpaces', spaceHash, 'invoices', id),
      cleanOptional({
        id,
        invoiceNumber,
        projectName: input.projectName.trim().slice(0, 160),
        clientName: input.clientName?.trim().slice(0, 120) || undefined,
        businessName: input.businessName?.trim().slice(0, 140) || undefined,
        clientEmail: input.clientEmail?.trim().slice(0, 160) || undefined,
        lineItems: normalizedLines,
        currency: 'KES',
        subtotalKes,
        taxRatePct,
        taxAmountKes,
        totalKes,
        amountPaidKes: 0,
        balanceKes: totalKes,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        paymentStatus: input.paymentStatus,
        notes: input.notes?.trim().slice(0, 1500) || undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await logAudit('create_invoice', 'invoice', id, `Created invoice ${invoiceNumber} (KES ${totalKes.toLocaleString('en-KE')}).`);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `portalSpaces/${spaceHash}/invoices/${id}`);
  }
}

export async function recordVerifiedPortalPayment(
  spaceHash: string,
  invoice: PortalInvoiceRecord,
  input: {
    amountKes: number;
    method: PaymentMethod;
    reference: string;
    mpesaReceiptNumber?: string;
    status: PaymentRecordStatus;
    paidAt: string;
    notes?: string;
  },
): Promise<void> {
  const id = makeShortEntityId('pay');
  const amountKes = Math.max(1, Math.round(input.amountKes));
  const adminEmail = auth.currentUser?.email || 'admin';

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'portalSpaces', spaceHash, 'payments', id),
      cleanOptional({
        id,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        amountKes,
        method: input.method,
        reference: input.reference.trim().slice(0, 120),
        mpesaReceiptNumber: input.mpesaReceiptNumber?.trim().slice(0, 60) || undefined,
        status: input.status,
        verifiedBy: input.status === 'Verified' ? adminEmail : undefined,
        paidAt: input.paidAt,
        notes: input.notes?.trim().slice(0, 500) || undefined,
        createdAt: serverTimestamp(),
      }),
    );

    // Only Verified payments reduce the invoice balance and mark Paid / Partially Paid
    if (input.status === 'Verified') {
      const nextPaid = Math.min(invoice.totalKes, invoice.amountPaidKes + amountKes);
      const nextBalance = Math.max(0, invoice.totalKes - nextPaid);
      const nextStatus: InvoicePaymentStatus =
        nextBalance <= 0 ? 'Paid' : nextPaid > 0 ? 'Partially Paid' : 'Unpaid';

      batch.update(doc(db, 'portalSpaces', spaceHash, 'invoices', invoice.id), {
        amountPaidKes: nextPaid,
        balanceKes: nextBalance,
        paymentStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await logAudit(
      'record_payment',
      'payment',
      id,
      `Recorded ${input.status} ${input.method} payment of KES ${amountKes.toLocaleString('en-KE')} for ${invoice.invoiceNumber}.`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `portalSpaces/${spaceHash}/payments/${id}`);
  }
}

export async function updateInvoiceStatus(
  spaceHash: string,
  invoiceId: string,
  paymentStatus: InvoicePaymentStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'portalSpaces', spaceHash, 'invoices', invoiceId), {
      paymentStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portalSpaces/${spaceHash}/invoices/${invoiceId}`);
  }
}

// --- Files & Deliverables ---

export async function uploadPortalFile(
  spaceHash: string,
  input: {
    title: string;
    category: PortalFileCategory;
    description?: string;
    approvedForClient: boolean;
    file?: File;
    externalUrl?: string;
    fileName?: string;
  },
): Promise<void> {
  const id = makeShortEntityId('fil');
  try {
    if (input.file) {
      if (input.file.size > MAX_INLINE_FILE_BYTES) {
        throw new Error(
          'Direct uploads are limited to 600 KB in browser-to-Firestore mode. For larger videos, ZIPs, or high-resolution packs, upload to your cloud storage and paste the secure link.',
        );
      }
      const dataBase64 = await fileToBase64(input.file);
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'portalSpaces', spaceHash, 'files', id),
        cleanOptional({
          id,
          title: input.title.trim().slice(0, 160),
          fileName: input.file.name.slice(0, 180),
          category: input.category,
          storageType: 'inline',
          mimeType: (input.file.type || 'application/octet-stream').slice(0, 120),
          sizeBytes: input.file.size,
          description: input.description?.trim().slice(0, 600) || undefined,
          approvedForClient: input.approvedForClient,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      batch.set(doc(db, 'portalSpaces', spaceHash, 'fileContents', id), {
        fileId: id,
        mimeType: (input.file.type || 'application/octet-stream').slice(0, 120),
        dataBase64,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit('upload_portal_file', 'file', id, `Uploaded deliverable "${input.title.trim()}" (${input.category}).`);
      return;
    }

    const url = (input.externalUrl || '').trim();
    if (!url || (!url.startsWith('https://') && !url.startsWith('http://'))) {
      throw new Error('Provide either a file (up to 600 KB) or a valid https:// file URL.');
    }
    await setDoc(
      doc(db, 'portalSpaces', spaceHash, 'files', id),
      cleanOptional({
        id,
        title: input.title.trim().slice(0, 160),
        fileName: (input.fileName || input.title).trim().slice(0, 180),
        category: input.category,
        storageType: 'external',
        externalUrl: url.slice(0, 800),
        mimeType: 'application/octet-stream',
        sizeBytes: 0,
        description: input.description?.trim().slice(0, 600) || undefined,
        approvedForClient: input.approvedForClient,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await logAudit('add_portal_file_link', 'file', id, `Added external deliverable link "${input.title.trim()}".`);
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `portalSpaces/${spaceHash}/files/${id}`);
  }
}

export async function togglePortalFileApproval(
  spaceHash: string,
  fileId: string,
  approvedForClient: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'portalSpaces', spaceHash, 'files', fileId), {
      approvedForClient,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portalSpaces/${spaceHash}/files/${fileId}`);
  }
}

export async function deletePortalFile(spaceHash: string, file: PortalFileRecord): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'portalSpaces', spaceHash, 'files', file.id));
    if (file.storageType === 'inline') {
      batch.delete(doc(db, 'portalSpaces', spaceHash, 'fileContents', file.id));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `portalSpaces/${spaceHash}/files/${file.id}`);
  }
}

// --- Admin Messages ---

export async function adminSendPortalMessage(
  spaceHash: string,
  senderName: string,
  kind: 'message' | 'update',
  body: string,
): Promise<void> {
  const id = makeShortEntityId('msg');
  try {
    await setDoc(doc(db, 'portalSpaces', spaceHash, 'messages', id), {
      id,
      sender: 'admin',
      senderName: senderName.trim().slice(0, 120) || 'Genius Digital Team',
      kind,
      body: body.trim().slice(0, 2500),
      readByAdmin: true,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `portalSpaces/${spaceHash}/messages/${id}`);
  }
}

export async function markClientMessageRead(spaceHash: string, messageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'portalSpaces', spaceHash, 'messages', messageId), {
      readByAdmin: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portalSpaces/${spaceHash}/messages/${messageId}`);
  }
}

export async function updateClientRecord(
  id: string,
  input: {
    fullName: string;
    businessName?: string;
    email: string;
    phone?: string;
    notes?: string;
    rawExistingNotes?: string;
    expectedUpdatedAt?: string;
    meta?: Partial<CustomerProfileMeta>;
    activityLabel?: string;
    actorName?: string;
    onAuditWarning?: (message: string) => void;
  },
): Promise<void> {
  const actor = input.actorName || auth.currentUser?.displayName || auth.currentUser?.email || 'Admin';
  if (input.meta) {
    const metaErr = validateCustomerMetadataLimits(input.meta);
    if (metaErr) throw new Error(metaErr);
  }
  const ref = doc(db, 'clients', id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('This customer record no longer exists. Refresh the directory and try again.');
      }
      const serverData = snap.data() as ClientRecord;
      const serverUpdatedAt = tsToIso(serverData.updatedAt);
      if (
        input.expectedUpdatedAt &&
        serverUpdatedAt &&
        serverUpdatedAt !== input.expectedUpdatedAt
      ) {
        throw new Error(
          'This customer record was updated by another administrator while you were editing. Reload the latest profile and try again.',
        );
      }

      let finalNotes = input.notes?.trim() ?? '';
      if (input.meta || input.rawExistingNotes !== undefined || typeof serverData.notes === 'string') {
        const existing = decodeClientNotesEnvelope(serverData.notes ?? input.rawExistingNotes);
        const mergedMeta: CustomerProfileMeta = {
          ...existing.meta,
          ...(input.meta || {}),
          activities: appendMetaActivity(
            existing.meta.activities,
            'updated',
            input.activityLabel || 'Customer details updated',
            actor,
          ),
        };
        const plain = input.notes !== undefined ? input.notes : existing.plainNotes;
        const encoded = encodeClientNotesEnvelopeStrict(mergedMeta, plain);
        if (!encoded.ok) {
          throw new Error(encoded.error);
        }
        finalNotes = encoded.value;
      } else if (finalNotes.length > 1500) {
        throw new Error('Notes exceed the 1,500-character customer record limit. Shorten the notes and try again.');
      }

      tx.update(
        ref,
        cleanOptional({
          fullName: input.fullName.trim().slice(0, 120),
          businessName: input.businessName?.trim().slice(0, 140) || '',
          email: input.email.trim().slice(0, 160),
          phone: input.phone?.trim().slice(0, 40) || '',
          notes: finalNotes,
          updatedAt: serverTimestamp(),
        }),
      );
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('another administrator') ||
        err.message.includes('no longer exists') ||
        err.message.includes('storage limit') ||
        err.message.includes('capacity') ||
        err.message.includes('characters or fewer') ||
        err.message.includes('serialized safely'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `clients/${id}`);
  }
  await logClientAuditNonFatal(
    'update_client',
    id,
    `Updated customer "${input.fullName.trim()}".`,
    input.onAuditWarning,
  );
}

export async function changeClientStatus(
  client: ClientRecord,
  newStatus: CustomerStatus,
  actorName?: string,
  onAuditWarning?: (message: string) => void,
): Promise<void> {
  const actor = actorName || auth.currentUser?.displayName || auth.currentUser?.email || 'Admin';
  const ref = doc(db, 'clients', client.id);
  let oldStatus: string = client.status || 'Active';
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('This customer record no longer exists. Refresh the directory and try again.');
      }
      const serverData = snap.data() as ClientRecord;
      const existing = decodeClientNotesEnvelope(serverData.notes);
      oldStatus = existing.meta.status || client.status || 'Active';
      const inferredType = serverData.businessName?.trim() ? 'Business' : 'Individual';
      const mergedMeta: CustomerProfileMeta = {
        ...existing.meta,
        customerType: existing.meta.customerType || client.customerType || inferredType,
        customerCode: existing.meta.customerCode || client.customerCode,
        status: newStatus,
        activities: appendMetaActivity(
          existing.meta.activities,
          'status',
          `Status: ${oldStatus} -> ${newStatus}`,
          actor,
        ),
      };
      const encoded = encodeClientNotesEnvelopeStrict(mergedMeta, existing.plainNotes);
      if (!encoded.ok) {
        throw new Error(encoded.error);
      }
      tx.update(ref, {
        notes: encoded.value,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('no longer exists') ||
        err.message.includes('storage limit') ||
        err.message.includes('capacity') ||
        err.message.includes('serialized safely'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `clients/${client.id}`);
  }
  await logClientAuditNonFatal(
    newStatus === 'Archived' ? 'archive_client' : 'status_client',
    client.id,
    `Changed status of "${client.fullName}" from ${oldStatus} to ${newStatus}.`,
    onAuditWarning,
  );
}

export async function addClientInternalNote(
  client: ClientRecord,
  noteText: string,
  actorName?: string,
  onAuditWarning?: (message: string) => void,
): Promise<void> {
  const clean = noteText.trim();
  if (!clean) return;
  const actor = actorName || auth.currentUser?.displayName || auth.currentUser?.email || 'Admin';
  const ref = doc(db, 'clients', client.id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('This customer record no longer exists. Refresh the directory and try again.');
      }
      const serverData = snap.data() as ClientRecord;
      const existing = decodeClientNotesEnvelope(serverData.notes);
      const inferredType = serverData.businessName?.trim() ? 'Business' : 'Individual';
      const baseMeta: CustomerProfileMeta = {
        ...existing.meta,
        customerType: existing.meta.customerType || client.customerType || inferredType,
        customerCode: existing.meta.customerCode || client.customerCode,
        status: existing.meta.status || client.status || 'Active',
      };
      const mergedPlain = buildMergedClientNote(existing.plainNotes, clean, actor);
      const mergedMeta: CustomerProfileMeta = {
        ...baseMeta,
        activities: appendMetaActivity(
          existing.meta.activities,
          'note',
          `Note: ${clean.slice(0, 70)}`,
          actor,
        ),
      };
      const encoded = encodeClientNotesEnvelopeStrict(mergedMeta, mergedPlain);
      if (!encoded.ok) {
        const remaining = getClientNotesRemainingCapacity(baseMeta, existing.plainNotes);
        throw new Error(
          remaining <= 0
            ? 'This customer record has no remaining note capacity (1,500-character limit reached). Shorten or consolidate existing notes before adding a new one.'
            : `This note cannot fit without truncating text. Approximately ${remaining} characters remain (including the date/author prefix). Shorten the note or consolidate older notes first.`,
        );
      }
      tx.update(ref, {
        notes: encoded.value,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('no longer exists') ||
        err.message.includes('remaining note capacity') ||
        err.message.includes('cannot fit without truncating') ||
        err.message.includes('storage limit') ||
        err.message.includes('capacity') ||
        err.message.includes('serialized safely'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `clients/${client.id}`);
  }
  await logClientAuditNonFatal(
    'note_client',
    client.id,
    `Added internal note to "${client.fullName}".`,
    onAuditWarning,
  );
}

export async function deleteClientRecord(
  id: string,
  fullName: string,
  onAuditWarning?: (message: string) => void,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clients', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `clients/${id}`);
  }
  await logClientAuditNonFatal(
    'delete_client',
    id,
    `Deleted customer "${fullName}".`,
    onAuditWarning,
  );
}

export async function updatePortalVisibility(
  project: PortalProjectRecord,
  visibility: PortalVisibilityConfig,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'projects', project.id), {
      visibility,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'portalSpaces', project.currentSpaceHash), {
      visibility,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await logAudit('update_portal_visibility', 'project', project.id, `Updated client view permissions for ${project.projectRef}.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${project.id}/visibility`);
  }
}

export async function updatePortalInvoice(
  spaceHash: string,
  invoiceId: string,
  existingAmountPaidKes: number,
  input: {
    projectName: string;
    lineItems: InvoiceLineItem[];
    taxRatePct: number;
    dueDate: string;
    paymentStatus: InvoicePaymentStatus;
    notes?: string;
  },
): Promise<void> {
  const normalizedLines = input.lineItems.slice(0, 20).map((l) => {
    const unit = Math.max(0, Math.round(l.unitPriceKes));
    const qty = Math.max(1, Math.round(l.quantity));
    return {
      description: l.description.trim().slice(0, 200),
      unitLabel: l.unitLabel.trim().slice(0, 40) || 'Item',
      unitPriceKes: unit,
      quantity: qty,
      lineAmountKes: unit * qty,
    };
  });
  const subtotalKes = normalizedLines.reduce((sum, l) => sum + l.lineAmountKes, 0);
  const taxRatePct = Math.max(0, Math.min(35, Number(input.taxRatePct) || 0));
  const taxAmountKes = Math.round((subtotalKes * taxRatePct) / 100);
  const totalKes = subtotalKes + taxAmountKes;
  const amountPaidKes = Math.max(0, Math.min(totalKes, Math.round(existingAmountPaidKes)));
  const balanceKes = Math.max(0, totalKes - amountPaidKes);

  try {
    await updateDoc(
      doc(db, 'portalSpaces', spaceHash, 'invoices', invoiceId),
      cleanOptional({
        projectName: input.projectName.trim().slice(0, 160),
        lineItems: normalizedLines,
        subtotalKes,
        taxRatePct,
        taxAmountKes,
        totalKes,
        amountPaidKes,
        balanceKes,
        dueDate: input.dueDate,
        paymentStatus: input.paymentStatus,
        notes: input.notes?.trim().slice(0, 1500) || '',
        updatedAt: serverTimestamp(),
      }),
    );
    await logAudit('update_invoice', 'invoice', invoiceId, `Updated invoice ${invoiceId} (${input.paymentStatus}, KES ${totalKes.toLocaleString('en-KE')}).`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portalSpaces/${spaceHash}/invoices/${invoiceId}`);
  }
}

export async function fetchCrossProjectAdminAggregates(
  projects: PortalProjectRecord[],
  accessOverride?: AdminReadAccess,
  options?: { maxProjects?: number },
): Promise<{
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  files: CrossProjectFileItem[];
  messages: CrossProjectMessageItem[];
  invoicesComplete: boolean;
  paymentsComplete: boolean;
  filesComplete: boolean;
  messagesComplete: boolean;
  projectsScanned: number;
  projectsTotal: number;
  truncatedByProjectLimit: boolean;
}> {
  const invoices: CrossProjectInvoiceItem[] = [];
  const payments: CrossProjectPaymentItem[] = [];
  const files: CrossProjectFileItem[] = [];
  const messages: CrossProjectMessageItem[] = [];

  const maxProjects = Math.max(1, options?.maxProjects ?? CROSS_PROJECT_AGG_SCAN_LIMIT);
  const projectsTotal = projects.length;

  if (projectsTotal === 0) {
    return {
      invoices,
      payments,
      files,
      messages,
      invoicesComplete: true,
      paymentsComplete: true,
      filesComplete: true,
      messagesComplete: true,
      projectsScanned: 0,
      projectsTotal: 0,
      truncatedByProjectLimit: false,
    };
  }

  const access = accessOverride ?? (await resolveCurrentAdminAccess());
  if (
    !access.canReadProjects ||
    (!access.canReadInvoices &&
      !access.canReadPayments &&
      !access.canReadFiles &&
      !access.canReadMessages)
  ) {
    return {
      invoices,
      payments,
      files,
      messages,
      invoicesComplete: false,
      paymentsComplete: false,
      filesComplete: false,
      messagesComplete: false,
      projectsScanned: 0,
      projectsTotal,
      truncatedByProjectLimit: false,
    };
  }

  const scanProjects = projects.slice(0, maxProjects);
  const truncatedByProjectLimit = projectsTotal > scanProjects.length;
  let invoicesComplete = access.canReadInvoices && !truncatedByProjectLimit;
  let paymentsComplete = access.canReadPayments && !truncatedByProjectLimit;
  let filesComplete = access.canReadFiles && !truncatedByProjectLimit;
  let messagesComplete = access.canReadMessages && !truncatedByProjectLimit;

  const INV_LIMIT = 50;
  const PAY_LIMIT = 100;
  const FILE_LIMIT = 80;
  const MSG_LIMIT = 100;

  for (let i = 0; i < scanProjects.length; i += CROSS_PROJECT_AGG_BATCH_SIZE) {
    const batch = scanProjects.slice(i, i + CROSS_PROJECT_AGG_BATCH_SIZE);
    await Promise.allSettled(
      batch.map(async (project) => {
        const base = `portalSpaces/${project.currentSpaceHash}`;
        const [invRes, payRes, filRes, msgRes] = await Promise.allSettled([
          access.canReadInvoices
            ? getDocs(query(collection(db, base, 'invoices'), limit(INV_LIMIT)))
            : Promise.resolve(null),
          access.canReadPayments
            ? getDocs(query(collection(db, base, 'payments'), limit(PAY_LIMIT)))
            : Promise.resolve(null),
          access.canReadFiles
            ? getDocs(query(collection(db, base, 'files'), limit(FILE_LIMIT)))
            : Promise.resolve(null),
          access.canReadMessages
            ? getDocs(query(collection(db, base, 'messages'), limit(MSG_LIMIT)))
            : Promise.resolve(null),
        ]);

        if (invRes.status === 'rejected') {
          invoicesComplete = false;
        } else if (invRes.value) {
          if (invRes.value.docs.length >= INV_LIMIT) invoicesComplete = false;
          invRes.value.docs.forEach((d) => {
            invoices.push({
              projectId: project.id,
              projectRef: project.projectRef,
              projectTitle: project.title,
              spaceHash: project.currentSpaceHash,
              invoice: {
                ...(d.data() as PortalInvoiceRecord),
                id: d.id,
                createdAt: tsToIso(d.data().createdAt),
                updatedAt: tsToIso(d.data().updatedAt),
              },
            });
          });
        }
        if (payRes.status === 'rejected') {
          paymentsComplete = false;
        } else if (payRes.value) {
          if (payRes.value.docs.length >= PAY_LIMIT) paymentsComplete = false;
          payRes.value.docs.forEach((d) => {
            payments.push({
              projectId: project.id,
              projectRef: project.projectRef,
              projectTitle: project.title,
              spaceHash: project.currentSpaceHash,
              payment: {
                ...(d.data() as PortalPaymentRecord),
                id: d.id,
                createdAt: tsToIso(d.data().createdAt),
              },
            });
          });
        }
        if (filRes.status === 'rejected') {
          filesComplete = false;
        } else if (filRes.value) {
          if (filRes.value.docs.length >= FILE_LIMIT) filesComplete = false;
          filRes.value.docs.forEach((d) => {
            files.push({
              projectId: project.id,
              projectRef: project.projectRef,
              projectTitle: project.title,
              spaceHash: project.currentSpaceHash,
              file: {
                ...(d.data() as PortalFileRecord),
                id: d.id,
                createdAt: tsToIso(d.data().createdAt),
                updatedAt: tsToIso(d.data().updatedAt),
              },
            });
          });
        }
        if (msgRes.status === 'rejected') {
          messagesComplete = false;
        } else if (msgRes.value) {
          if (msgRes.value.docs.length >= MSG_LIMIT) messagesComplete = false;
          msgRes.value.docs.forEach((d) => {
            messages.push({
              projectId: project.id,
              projectRef: project.projectRef,
              projectTitle: project.title,
              clientName: project.clientName,
              spaceHash: project.currentSpaceHash,
              message: {
                ...(d.data() as PortalMessageRecord),
                id: d.id,
                createdAt: tsToIso(d.data().createdAt),
              },
            });
          });
        }
      }),
    );
  }

  invoices.sort((a, b) => (b.invoice.createdAt || '').localeCompare(a.invoice.createdAt || ''));
  payments.sort((a, b) => (b.payment.createdAt || '').localeCompare(a.payment.createdAt || ''));
  files.sort((a, b) => (b.file.createdAt || '').localeCompare(a.file.createdAt || ''));
  messages.sort((a, b) => (b.message.createdAt || '').localeCompare(a.message.createdAt || ''));

  return {
    invoices,
    payments,
    files,
    messages,
    invoicesComplete,
    paymentsComplete,
    filesComplete,
    messagesComplete,
    projectsScanned: scanProjects.length,
    projectsTotal,
    truncatedByProjectLimit,
  };
}

export { mergeRecordsDeduped };
