import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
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

const MAX_INLINE_FILE_BYTES = 600 * 1024; // 600 KB (base64 safely under Firestore 1 MiB doc cap)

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

export async function fetchAdminPortalOverview(
  accessOverride?: AdminReadAccess,
): Promise<{
  clients: ClientRecord[];
  projects: PortalProjectRecord[];
  unavailableModules: string[];
}> {
  const access = accessOverride ?? (await resolveCurrentAdminAccess());
  const unavailableModules: string[] = [];

  if (!access.canReadClients) unavailableModules.push('clients');
  if (!access.canReadProjects) unavailableModules.push('projects');

  if (!access.canReadClients && !access.canReadProjects) {
    return { clients: [], projects: [], unavailableModules };
  }

  const [clientsRes, projectsRes] = await Promise.allSettled([
    access.canReadClients
      ? getDocs(query(collection(db, 'clients'), orderBy('createdAt', 'desc'), limit(150)))
      : Promise.resolve(null),
    access.canReadProjects
      ? getDocs(query(collection(db, 'projects'), orderBy('createdAt', 'desc'), limit(150)))
      : Promise.resolve(null),
  ]);

  if (clientsRes.status === 'rejected') {
    unavailableModules.push('clients');
    console.warn('Portal overview read skipped for clients:', clientsRes.reason);
  }
  if (projectsRes.status === 'rejected') {
    unavailableModules.push('projects');
    console.warn('Portal overview read skipped for projects:', projectsRes.reason);
  }

  const clientsSnap = clientsRes.status === 'fulfilled' ? clientsRes.value : null;
  const projectsSnap = projectsRes.status === 'fulfilled' ? projectsRes.value : null;

  return {
    clients: clientsSnap
      ? clientsSnap.docs.map((d) => ({
          ...(d.data() as ClientRecord),
          id: d.id,
          createdAt: tsToIso(d.data().createdAt),
          updatedAt: tsToIso(d.data().updatedAt),
        }))
      : [],
    projects: projectsSnap
      ? projectsSnap.docs.map((d) => ({
          ...(d.data() as PortalProjectRecord),
          id: d.id,
          tokenCreatedAt: tsToIso(d.data().tokenCreatedAt),
          lastTokenRotatedAt: tsToIso(d.data().lastTokenRotatedAt),
          createdAt: tsToIso(d.data().createdAt),
          updatedAt: tsToIso(d.data().updatedAt),
        }))
      : [],
    unavailableModules,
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
}): Promise<ClientRecord> {
  const id = makeShortEntityId('cli');
  try {
    const data = cleanOptional({
      id,
      fullName: input.fullName.trim().slice(0, 120),
      businessName: input.businessName?.trim().slice(0, 140) || undefined,
      email: input.email.trim().slice(0, 160),
      phone: input.phone?.trim().slice(0, 40) || undefined,
      notes: input.notes?.trim().slice(0, 1500) || undefined,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'clients', id), data);
    await logAudit('create_client', 'client', id, `Created client "${input.fullName.trim()}".`);
    return {
      id,
      fullName: input.fullName.trim(),
      businessName: input.businessName?.trim() || undefined,
      email: input.email.trim(),
      phone: input.phone?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clients/${id}`);
  }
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

export async function convertQuoteToPortalProject(quote: QuoteRecord): Promise<{
  project: PortalProjectRecord;
  accessUrl: string;
}> {
  const client = await createClientRecord({
    fullName: quote.fullName,
    businessName: quote.organisation,
    email: quote.email,
    phone: quote.phone,
    notes: `Converted from quote request ${quote.referenceId}`,
  });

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
  },
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'clients', id),
      cleanOptional({
        fullName: input.fullName.trim().slice(0, 120),
        businessName: input.businessName?.trim().slice(0, 140) || '',
        email: input.email.trim().slice(0, 160),
        phone: input.phone?.trim().slice(0, 40) || '',
        notes: input.notes?.trim().slice(0, 1500) || '',
        updatedAt: serverTimestamp(),
      }),
    );
    await logAudit('update_client', 'client', id, `Updated customer "${input.fullName.trim()}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clients/${id}`);
  }
}

export async function deleteClientRecord(id: string, fullName: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clients', id));
    await logAudit('delete_client', 'client', id, `Deleted customer "${fullName}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `clients/${id}`);
  }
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
): Promise<{
  invoices: CrossProjectInvoiceItem[];
  payments: CrossProjectPaymentItem[];
  files: CrossProjectFileItem[];
  messages: CrossProjectMessageItem[];
}> {
  const invoices: CrossProjectInvoiceItem[] = [];
  const payments: CrossProjectPaymentItem[] = [];
  const files: CrossProjectFileItem[] = [];
  const messages: CrossProjectMessageItem[] = [];

  if (projects.length === 0) {
    return { invoices, payments, files, messages };
  }

  const access = accessOverride ?? (await resolveCurrentAdminAccess());
  if (
    !access.canReadProjects ||
    (!access.canReadInvoices &&
      !access.canReadPayments &&
      !access.canReadFiles &&
      !access.canReadMessages)
  ) {
    return { invoices, payments, files, messages };
  }

  await Promise.allSettled(
    projects.slice(0, 60).map(async (project) => {
      const base = `portalSpaces/${project.currentSpaceHash}`;
      const [invRes, payRes, filRes, msgRes] = await Promise.allSettled([
        access.canReadInvoices
          ? getDocs(query(collection(db, base, 'invoices'), limit(50)))
          : Promise.resolve(null),
        access.canReadPayments
          ? getDocs(query(collection(db, base, 'payments'), limit(100)))
          : Promise.resolve(null),
        access.canReadFiles
          ? getDocs(query(collection(db, base, 'files'), limit(80)))
          : Promise.resolve(null),
        access.canReadMessages
          ? getDocs(query(collection(db, base, 'messages'), limit(100)))
          : Promise.resolve(null),
      ]);

      if (invRes.status === 'fulfilled' && invRes.value) {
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
      if (payRes.status === 'fulfilled' && payRes.value) {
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
      if (filRes.status === 'fulfilled' && filRes.value) {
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
      if (msgRes.status === 'fulfilled' && msgRes.value) {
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

  invoices.sort((a, b) => (b.invoice.createdAt || '').localeCompare(a.invoice.createdAt || ''));
  payments.sort((a, b) => (b.payment.createdAt || '').localeCompare(a.payment.createdAt || ''));
  files.sort((a, b) => (b.file.createdAt || '').localeCompare(a.file.createdAt || ''));
  messages.sort((a, b) => (b.message.createdAt || '').localeCompare(a.message.createdAt || ''));

  return { invoices, payments, files, messages };
}
