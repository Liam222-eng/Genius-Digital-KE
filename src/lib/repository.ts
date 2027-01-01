import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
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
import {
  DEFAULT_FAQS,
  DEFAULT_PORTFOLIO,
  DEFAULT_SERVICES,
  DEFAULT_SITE_SETTINGS,
} from '../data/defaults';
import {
  ALL_ADMIN_MODULE_KEYS,
  isSuperAdminRole,
  type AdminMemberRecord,
  type AdminRole,
  type AuditLogRecord,
  type ChatHandoffRecord,
  type CyberRequestStatus,
  type CyberServiceRequestRecord,
  type EnquiryHistoryEntry,
  type EnquiryHistoryKind,
  type EnquiryRecord,
  type EnquiryStatus,
  type FaqItem,
  type HandoffStatus,
  type PortfolioItem,
  type QuoteRecord,
  type QuoteStatus,
  type SelectedServiceLine,
  type ServiceItem,
  type SiteSettings,
} from '../types/models';
import {
  auth,
  db,
  handleFirestoreError,
  isOwnerAccountEmail,
  isOwnerAccountUid,
  isPermanentOwnerAccount,
  isProtectedOwnerMember,
  OperationType,
} from './firebase';
import {
  normalizeAdminMemberRecord,
  resolveCurrentAdminAccess,
  type AdminReadAccess,
} from './adminAccess';
import { isValidSafeUrl, normalizeSocialUrl, resolveOfficialPublicEmail } from './format';
import { notifySubmissionInBackground } from './notifications';

const MAX_SAFE_URL_LEN = 1000;

function validateOptionalUrl(raw: string | undefined, label: string): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if (!isValidSafeUrl(value)) {
    throw new Error(`${label} must start with https://, http://, or /`);
  }
  if (/[\r\n]/.test(value) || (/^https?:\/\//i.test(value) && /\s/.test(value))) {
    throw new Error(`${label} must not contain spaces or line breaks.`);
  }
  if (value.length > MAX_SAFE_URL_LEN) {
    throw new Error(`${label} is too long (maximum ${MAX_SAFE_URL_LEN} characters).`);
  }
  return value;
}

function tsToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'object') {
    const record = val as { toDate?: unknown; seconds?: unknown; nanoseconds?: unknown };
    if (typeof record.toDate === 'function') {
      try {
        const dt = record.toDate() as Date;
        if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
          return dt.toISOString();
        }
      } catch {
        return undefined;
      }
    }
    if (typeof record.seconds === 'number' && Number.isFinite(record.seconds)) {
      const nanos = typeof record.nanoseconds === 'number' && Number.isFinite(record.nanoseconds) ? record.nanoseconds : 0;
      const ms = record.seconds * 1000 + Math.floor(nanos / 1_000_000);
      const dt = new Date(ms);
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
    return undefined;
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    const dt = new Date(val);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

function asSafeString(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return fallback;
}

function asSafeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((item): item is string => typeof item === 'string');
}

function cleanOptional<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export async function fetchPublicCatalog(): Promise<{
  settings: SiteSettings | null;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  faqs: FaqItem[];
  loadedFromDb: boolean;
  hadError: boolean;
}> {
  let settings: SiteSettings | null = null;
  let services: ServiceItem[] = [];
  let portfolio: PortfolioItem[] = [];
  let faqs: FaqItem[] = [];
  let loadedFromDb = false;
  let hadError = false;

  try {
    const [settingsSnap, servicesSnap, portfolioSnap, faqsSnap] = await Promise.all([
      getDoc(doc(db, 'settings', 'site')),
      getDocs(query(collection(db, 'services'), where('active', '==', true), limit(200))),
      getDocs(query(collection(db, 'portfolio'), where('active', '==', true), limit(80))),
      getDocs(query(collection(db, 'faqs'), where('active', '==', true), limit(80))),
    ]);

    if (settingsSnap.exists()) {
      const d = settingsSnap.data();
      settings = {
        ...(d as SiteSettings),
        email: resolveOfficialPublicEmail((d as SiteSettings).email),
        updatedAt: tsToIso(d.updatedAt),
      };
      loadedFromDb = true;
    }

    services = servicesSnap.docs
      .map((snap) => ({ ...(snap.data() as ServiceItem), id: snap.id, updatedAt: tsToIso(snap.data().updatedAt) }))
      .filter((svc) => !svc.archived && (!svc.publicationStatus || svc.publicationStatus === 'published'))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    portfolio = portfolioSnap.docs
      .map((snap) => ({
        ...(snap.data() as PortfolioItem),
        id: snap.id,
        createdAt: tsToIso(snap.data().createdAt),
        updatedAt: tsToIso(snap.data().updatedAt),
      }))
      .filter((p) => p.active && (!p.publicationStatus || p.publicationStatus === 'published'))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    faqs = faqsSnap.docs
      .map((snap) => ({ ...(snap.data() as FaqItem), id: snap.id, updatedAt: tsToIso(snap.data().updatedAt) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    loadedFromDb = true;
  } catch (err) {
    hadError = true;
    console.error('Could not load live catalog from Firestore:', err);
  }

  return { settings, services, portfolio, faqs, loadedFromDb, hadError };
}

export async function checkIsCurrentUserAdmin(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  if (
    isPermanentOwnerAccount({
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
    })
  ) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (!snap.exists()) return false;
    const data = snap.data();
    return data.active !== false;
  } catch {
    return false;
  }
}

export async function logAudit(
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) return;
  try {
    await addDoc(collection(db, 'auditLogs'), {
      actorUid: user.uid,
      actorEmail: user.email,
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 60),
      entityId: entityId.slice(0, 128),
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'auditLogs');
  }
}

// --- Public Submissions ---

export interface NewQuotePayload {
  referenceId: string;
  fullName: string;
  organisation?: string;
  email: string;
  phone: string;
  projectTitle?: string;
  projectType?: string;
  description: string;
  estimatedBudget?: string;
  referenceLink?: string;
  preferredContact: 'WhatsApp' | 'Email' | 'Phone';
  additionalNotes?: string;
  selectedServices: SelectedServiceLine[];
  subtotalKes: number;
  taxRatePct: number;
  taxAmountKes: number;
  totalKes: number;
  validityDays: number;
  privacyAccepted: boolean;
}

export async function submitQuoteRequest(payload: NewQuotePayload): Promise<string> {
  const docId = payload.referenceId;
  try {
    const data = cleanOptional({
      referenceId: payload.referenceId,
      fullName: payload.fullName.trim().slice(0, 120),
      organisation: payload.organisation?.trim().slice(0, 140) || undefined,
      email: payload.email.trim().slice(0, 160),
      phone: payload.phone.trim().slice(0, 40),
      projectTitle: payload.projectTitle?.trim().slice(0, 160) || undefined,
      projectType: payload.projectType?.trim().slice(0, 80) || undefined,
      description: payload.description.trim().slice(0, 3000),
      estimatedBudget: payload.estimatedBudget?.trim().slice(0, 80) || undefined,
      referenceLink: payload.referenceLink?.trim().slice(0, 400) || undefined,
      preferredContact: payload.preferredContact,
      additionalNotes: payload.additionalNotes?.trim().slice(0, 1200) || undefined,
      selectedServices: payload.selectedServices.slice(0, 12),
      currency: 'KES',
      subtotalKes: Math.round(payload.subtotalKes),
      taxRatePct: payload.taxRatePct,
      taxAmountKes: Math.round(payload.taxAmountKes),
      totalKes: Math.round(payload.subtotalKes) + Math.round(payload.taxAmountKes),
      validityDays: payload.validityDays,
      status: 'New',
      privacyAccepted: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'quotes', docId), data);
    const servicesSummary = payload.selectedServices
      .slice(0, 12)
      .map((s) => `${s.title} x${s.quantity}`)
      .join(', ');
    notifySubmissionInBackground({
      type: 'quote',
      referenceId: docId,
      fullName: payload.fullName.trim().slice(0, 120),
      email: payload.email.trim().slice(0, 160),
      phone: payload.phone.trim().slice(0, 40),
      organisation: payload.organisation?.trim().slice(0, 140),
      projectTitle: payload.projectTitle?.trim().slice(0, 160),
      projectType: payload.projectType?.trim().slice(0, 80),
      estimatedBudget: payload.estimatedBudget?.trim().slice(0, 80),
      preferredContact: payload.preferredContact,
      totalKes: Math.round(payload.subtotalKes) + Math.round(payload.taxAmountKes),
      servicesSummary: servicesSummary.slice(0, 600),
      message: payload.description.trim().slice(0, 3000),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quotes/${docId}`);
  }
}

export async function submitContactEnquiry(
  payload: {
    referenceId: string;
    fullName: string;
    email: string;
    phone?: string;
    subject: string;
    message: string;
    privacyAccepted: boolean;
  },
  options?: { skipNotification?: boolean },
): Promise<string> {
  const docId = payload.referenceId;
  try {
    const data = cleanOptional({
      referenceId: payload.referenceId,
      fullName: payload.fullName.trim().slice(0, 120),
      email: payload.email.trim().slice(0, 160),
      phone: payload.phone?.trim().slice(0, 40) || undefined,
      subject: payload.subject.trim().slice(0, 160),
      message: payload.message.trim().slice(0, 2500),
      status: 'New',
      privacyAccepted: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'enquiries', docId), data);
    if (!options?.skipNotification) {
      notifySubmissionInBackground({
        type: 'enquiry',
        referenceId: docId,
        fullName: payload.fullName.trim().slice(0, 120),
        email: payload.email.trim().slice(0, 160),
        phone: payload.phone?.trim().slice(0, 40),
        subject: payload.subject.trim().slice(0, 160),
        message: payload.message.trim().slice(0, 2500),
      });
    }
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `enquiries/${docId}`);
  }
}

export async function submitChatHandoff(payload: {
  kind: 'handoff' | 'unresolved';
  visitorName?: string;
  visitorContact?: string;
  question: string;
  botResponse?: string;
  consentGiven: boolean;
}): Promise<string> {
  try {
    const data = cleanOptional({
      kind: payload.kind,
      visitorName: payload.visitorName?.trim().slice(0, 120) || undefined,
      visitorContact: payload.visitorContact?.trim().slice(0, 160) || undefined,
      question: payload.question.trim().slice(0, 1200),
      botResponse: payload.botResponse?.trim().slice(0, 1500) || undefined,
      status: 'New',
      consentGiven: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const ref = await addDoc(collection(db, 'chatHandoffs'), data);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'chatHandoffs');
  }
}

export async function submitCyberRequest(payload: {
  referenceId: string;
  serviceId?: string;
  serviceTitle: string;
  customerName: string;
  email: string;
  phone: string;
  preferredContact: 'WhatsApp' | 'Email' | 'Phone';
  requestDetails: string;
  documentsNote?: string;
  serviceFeeKes: number;
  privacyAccepted: boolean;
}): Promise<string> {
  const docId = payload.referenceId;
  try {
    const data = cleanOptional({
      referenceId: payload.referenceId,
      serviceId: payload.serviceId?.trim().slice(0, 80) || undefined,
      serviceTitle: payload.serviceTitle.trim().slice(0, 140),
      customerName: payload.customerName.trim().slice(0, 120),
      email: payload.email.trim().slice(0, 160),
      phone: payload.phone.trim().slice(0, 40),
      preferredContact: payload.preferredContact,
      requestDetails: payload.requestDetails.trim().slice(0, 2000),
      documentsNote: payload.documentsNote?.trim().slice(0, 500) || undefined,
      serviceFeeKes: Math.max(0, Math.round(Number(payload.serviceFeeKes) || 0)),
      status: 'Received',
      privacyAccepted: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'cyberRequests', docId), data);
    notifySubmissionInBackground({
      type: 'cyber',
      referenceId: docId,
      fullName: payload.customerName.trim().slice(0, 120),
      email: payload.email.trim().slice(0, 160),
      phone: payload.phone.trim().slice(0, 40),
      preferredContact: payload.preferredContact,
      serviceTitle: payload.serviceTitle.trim().slice(0, 140),
      documentsNote: payload.documentsNote?.trim().slice(0, 500),
      totalKes: Math.max(0, Math.round(Number(payload.serviceFeeKes) || 0)),
      message: payload.requestDetails.trim().slice(0, 2000),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `cyberRequests/${docId}`);
  }
}

// --- Admin Queries ---

export async function fetchAdminDashboardData(accessOverride?: AdminReadAccess): Promise<{
  settings: SiteSettings;
  settingsExists: boolean;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  faqs: FaqItem[];
  quotes: QuoteRecord[];
  enquiries: EnquiryRecord[];
  cyberRequests: CyberServiceRequestRecord[];
  handoffs: ChatHandoffRecord[];
  auditLogs: AuditLogRecord[];
  admins: AdminMemberRecord[];
  quotesHasMore: boolean;
  enquiriesHasMore: boolean;
  cyberRequestsHasMore: boolean;
  handoffsHasMore: boolean;
  auditLogsHasMore: boolean;
  unavailableModules: string[];
}> {
  const access = accessOverride ?? (await resolveCurrentAdminAccess());
  const unavailableModules: string[] = [];

  if (!access.isAdmin) {
    return {
      settingsExists: false,
      settings: DEFAULT_SITE_SETTINGS,
      services: [],
      portfolio: [],
      faqs: [],
      quotes: [],
      enquiries: [],
      cyberRequests: [],
      handoffs: [],
      auditLogs: [],
      admins: [],
      quotesHasMore: false,
      enquiriesHasMore: false,
      cyberRequestsHasMore: false,
      handoffsHasMore: false,
      auditLogsHasMore: false,
      unavailableModules: [
        'settings',
        'services',
        'portfolio',
        'faqs',
        'quotes',
        'enquiries',
        'cyberServices',
        'chatHandoffs',
        'auditLogs',
        'admins',
      ],
    };
  }

  if (!access.canReadQuotes) unavailableModules.push('quotes');
  if (!access.canReadEnquiries) unavailableModules.push('enquiries');
  if (!access.canReadCyberRequests) unavailableModules.push('cyberServices');
  if (!access.canReadChatHandoffs) unavailableModules.push('chatHandoffs');
  if (!access.canReadAuditLogs) unavailableModules.push('auditLogs');
  if (!access.canListAdmins) unavailableModules.push('admins');

  const [
    settingsRes,
    servicesRes,
    portfolioRes,
    faqsRes,
    quotesRes,
    enquiriesRes,
    cyberRes,
    handoffsRes,
    auditRes,
    adminsRes,
  ] = await Promise.allSettled([
    access.canReadSettings ? getDoc(doc(db, 'settings', 'site')) : Promise.resolve(null),
    access.canReadAdminCatalog
      ? getDocs(query(collection(db, 'services'), limit(200)))
      : Promise.resolve(null),
    access.canReadAdminCatalog
      ? getDocs(query(collection(db, 'portfolio'), limit(100)))
      : Promise.resolve(null),
    access.canReadAdminCatalog
      ? getDocs(query(collection(db, 'faqs'), limit(100)))
      : Promise.resolve(null),
    access.canReadQuotes
      ? getDocs(query(collection(db, 'quotes'), orderBy('createdAt', 'desc'), limit(151)))
      : Promise.resolve(null),
    access.canReadEnquiries
      ? getDocs(query(collection(db, 'enquiries'), orderBy('createdAt', 'desc'), limit(151)))
      : Promise.resolve(null),
    access.canReadCyberRequests
      ? getDocs(query(collection(db, 'cyberRequests'), orderBy('createdAt', 'desc'), limit(151)))
      : Promise.resolve(null),
    access.canReadChatHandoffs
      ? getDocs(query(collection(db, 'chatHandoffs'), orderBy('createdAt', 'desc'), limit(151)))
      : Promise.resolve(null),
    access.canReadAuditLogs
      ? getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(101)))
      : Promise.resolve(null),
    access.canListAdmins
      ? getDocs(query(collection(db, 'admins'), limit(50)))
      : Promise.resolve(null),
  ]);

  const warnIfRejected = (label: string, res: PromiseSettledResult<unknown>) => {
    if (res.status === 'rejected') {
      unavailableModules.push(label);
      console.warn(`Admin dashboard read skipped for ${label}:`, res.reason);
    }
  };

  warnIfRejected('settings', settingsRes);
  warnIfRejected('services', servicesRes);
  warnIfRejected('portfolio', portfolioRes);
  warnIfRejected('faqs', faqsRes);
  warnIfRejected('quotes', quotesRes);
  warnIfRejected('enquiries', enquiriesRes);
  warnIfRejected('cyberServices', cyberRes);
  warnIfRejected('chatHandoffs', handoffsRes);
  warnIfRejected('auditLogs', auditRes);
  warnIfRejected('admins', adminsRes);

  const settingsSnap = settingsRes.status === 'fulfilled' ? settingsRes.value : null;
  const servicesSnap = servicesRes.status === 'fulfilled' ? servicesRes.value : null;
  const portfolioSnap = portfolioRes.status === 'fulfilled' ? portfolioRes.value : null;
  const faqsSnap = faqsRes.status === 'fulfilled' ? faqsRes.value : null;
  const quotesSnap = quotesRes.status === 'fulfilled' ? quotesRes.value : null;
  const enquiriesSnap = enquiriesRes.status === 'fulfilled' ? enquiriesRes.value : null;
  const cyberSnap = cyberRes.status === 'fulfilled' ? cyberRes.value : null;
  const handoffsSnap = handoffsRes.status === 'fulfilled' ? handoffsRes.value : null;
  const auditSnap = auditRes.status === 'fulfilled' ? auditRes.value : null;
  const adminsSnap = adminsRes.status === 'fulfilled' ? adminsRes.value : null;

  return {
    settingsExists: Boolean(settingsSnap && settingsSnap.exists()),
    settings:
      settingsSnap && settingsSnap.exists()
        ? ({
            ...DEFAULT_SITE_SETTINGS,
            ...settingsSnap.data(),
            updatedAt: tsToIso(settingsSnap.data().updatedAt),
          } as SiteSettings)
        : DEFAULT_SITE_SETTINGS,
    services: servicesSnap
      ? servicesSnap.docs
          .map((d) => ({ ...(d.data() as ServiceItem), id: d.id, updatedAt: tsToIso(d.data().updatedAt) }))
          .sort((a, b) => a.sortOrder - b.sortOrder)
      : [],
    portfolio: portfolioSnap
      ? portfolioSnap.docs
          .map((d) => ({
            ...(d.data() as PortfolioItem),
            id: d.id,
            createdAt: tsToIso(d.data().createdAt),
            updatedAt: tsToIso(d.data().updatedAt),
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder)
      : [],
    faqs: faqsSnap
      ? faqsSnap.docs
          .map((d) => ({ ...(d.data() as FaqItem), id: d.id, updatedAt: tsToIso(d.data().updatedAt) }))
          .sort((a, b) => a.sortOrder - b.sortOrder)
      : [],
    quotes: quotesSnap
      ? quotesSnap.docs.slice(0, 150).map((d) => ({
          ...(d.data() as QuoteRecord),
          id: d.id,
          createdAt: tsToIso(d.data().createdAt),
          updatedAt: tsToIso(d.data().updatedAt),
        }))
      : [],
    enquiries: enquiriesSnap
      ? enquiriesSnap.docs.slice(0, 150).map((d) => ({
          ...(d.data() as EnquiryRecord),
          id: d.id,
          createdAt: tsToIso(d.data().createdAt),
          updatedAt: tsToIso(d.data().updatedAt),
        }))
      : [],
    cyberRequests: cyberSnap
      ? cyberSnap.docs.slice(0, 150).map((d) => ({
          ...(d.data() as CyberServiceRequestRecord),
          id: d.id,
          createdAt: tsToIso(d.data().createdAt),
          updatedAt: tsToIso(d.data().updatedAt),
        }))
      : [],
    handoffs: handoffsSnap
      ? handoffsSnap.docs.slice(0, 150).map((d) => ({
          ...(d.data() as ChatHandoffRecord),
          id: d.id,
          createdAt: tsToIso(d.data().createdAt),
          updatedAt: tsToIso(d.data().updatedAt),
        }))
      : [],
    auditLogs: auditSnap
      ? auditSnap.docs.slice(0, 100).map((d) => {
          const raw = (d.data() || {}) as Record<string, unknown>;
          return {
            ...(raw as unknown as AuditLogRecord),
            id: d.id,
            actorUid: asSafeString(raw.actorUid),
            actorEmail: asSafeString(raw.actorEmail, 'Unknown user'),
            action: asSafeString(raw.action, 'action'),
            entityType: asSafeString(raw.entityType),
            entityId: asSafeString(raw.entityId),
            summary: asSafeString(raw.summary, 'Activity logged'),
            createdAt: tsToIso(raw.createdAt),
          };
        })
      : [],
    admins: adminsSnap
      ? adminsSnap.docs.map((d) =>
          normalizeAdminMemberRecord(d.id, d.data() as Record<string, unknown>),
        )
      : [],
    quotesHasMore: Boolean(quotesSnap && quotesSnap.docs.length > 150),
    enquiriesHasMore: Boolean(enquiriesSnap && enquiriesSnap.docs.length > 150),
    cyberRequestsHasMore: Boolean(cyberSnap && cyberSnap.docs.length > 150),
    handoffsHasMore: Boolean(handoffsSnap && handoffsSnap.docs.length > 150),
    auditLogsHasMore: Boolean(auditSnap && auditSnap.docs.length > 100),
    unavailableModules,
  };
}

export async function publishStarterContentToFirestore(): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'settings', 'site'),
      cleanOptional({ ...DEFAULT_SITE_SETTINGS, updatedAt: serverTimestamp() }),
    );
    for (const svc of DEFAULT_SERVICES) {
      batch.set(doc(db, 'services', svc.id), cleanOptional({ ...svc, updatedAt: serverTimestamp() }));
    }
    for (const item of DEFAULT_PORTFOLIO) {
      batch.set(
        doc(db, 'portfolio', item.id),
        cleanOptional({ ...item, updatedAt: serverTimestamp() }),
      );
    }
    for (const faq of DEFAULT_FAQS) {
      batch.set(doc(db, 'faqs', faq.id), cleanOptional({ ...faq, updatedAt: serverTimestamp() }));
    }
    await batch.commit();
    await logAudit(
      'seed_starter_content',
      'system',
      'initial',
      `Published starter settings, ${DEFAULT_SERVICES.length} services, ${DEFAULT_PORTFOLIO.length} sample portfolio items, and ${DEFAULT_FAQS.length} FAQs to Firestore.`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seed');
  }
}

export async function syncMissingServicesToFirestore(existingIds: Set<string>): Promise<number> {
  const missing = DEFAULT_SERVICES.filter((svc) => !existingIds.has(svc.id));
  if (missing.length === 0) return 0;
  try {
    const batch = writeBatch(db);
    for (const svc of missing) {
      batch.set(
        doc(db, 'services', svc.id),
        cleanOptional({ ...svc, updatedAt: serverTimestamp() }),
      );
    }
    await batch.commit();
    await logAudit(
      'sync_missing_services',
      'service',
      'bulk',
      `Synced ${missing.length} website services to Firestore without overwriting existing services.`,
    );
    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'services');
  }
}

export async function syncMissingPortfolioToFirestore(existingIds: Set<string>): Promise<number> {
  const missing = DEFAULT_PORTFOLIO.filter((item) => !existingIds.has(item.id));
  if (missing.length === 0) return 0;
  try {
    const batch = writeBatch(db);
    for (const item of missing) {
      batch.set(
        doc(db, 'portfolio', item.id),
        cleanOptional({ ...item, updatedAt: serverTimestamp() }),
      );
    }
    await batch.commit();
    await logAudit(
      'sync_missing_portfolio',
      'portfolio',
      'bulk',
      `Synced ${missing.length} starter portfolio previews to Firestore.`,
    );
    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'portfolio');
  }
}

export async function syncMissingFaqsToFirestore(existingIds: Set<string>): Promise<number> {
  const missing = DEFAULT_FAQS.filter((faq) => !existingIds.has(faq.id));
  if (missing.length === 0) return 0;
  try {
    const batch = writeBatch(db);
    for (const faq of missing) {
      batch.set(
        doc(db, 'faqs', faq.id),
        cleanOptional({ ...faq, updatedAt: serverTimestamp() }),
      );
    }
    await batch.commit();
    await logAudit(
      'sync_missing_faqs',
      'faq',
      'bulk',
      `Synced ${missing.length} starter FAQs to Firestore.`,
    );
    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'faqs');
  }
}

export async function publishSelectedStarterContent(options: {
  includeSettings: boolean;
  includeServices: boolean;
  includePortfolio: boolean;
  includeFaqs: boolean;
  overwriteExisting: boolean;
  settingsDraft?: SiteSettings;
  settingsExists: boolean;
  existingServiceIds: Set<string>;
  existingPortfolioIds: Set<string>;
  existingFaqIds: Set<string>;
}): Promise<{
  settingsSaved: boolean;
  servicesWritten: number;
  portfolioWritten: number;
  faqsWritten: number;
}> {
  const batch = writeBatch(db);
  let settingsSaved = false;
  let servicesWritten = 0;
  let portfolioWritten = 0;
  let faqsWritten = 0;

  if (options.includeSettings && (options.overwriteExisting || !options.settingsExists)) {
    const source = options.settingsDraft || DEFAULT_SITE_SETTINGS;
    batch.set(
      doc(db, 'settings', 'site'),
      cleanOptional({
        ...DEFAULT_SITE_SETTINGS,
        ...source,
        tiktokUrl: normalizeSocialUrl('tiktok', source.tiktokUrl),
        xUrl: normalizeSocialUrl('x', source.xUrl),
        instagramUrl: normalizeSocialUrl('instagram', source.instagramUrl),
        linkedinUrl: normalizeSocialUrl('linkedin', source.linkedinUrl),
        facebookUrl: normalizeSocialUrl('facebook', source.facebookUrl),
        whatsappDigits: source.whatsappDigits.replace(/[^0-9]/g, '').slice(0, 20),
        updatedAt: serverTimestamp(),
      }),
    );
    settingsSaved = true;
  }

  if (options.includeServices) {
    const targets = options.overwriteExisting
      ? DEFAULT_SERVICES
      : DEFAULT_SERVICES.filter((svc) => !options.existingServiceIds.has(svc.id));
    for (const svc of targets) {
      batch.set(doc(db, 'services', svc.id), cleanOptional({ ...svc, updatedAt: serverTimestamp() }));
    }
    servicesWritten = targets.length;
  }

  if (options.includePortfolio) {
    const targets = options.overwriteExisting
      ? DEFAULT_PORTFOLIO
      : DEFAULT_PORTFOLIO.filter((item) => !options.existingPortfolioIds.has(item.id));
    for (const item of targets) {
      batch.set(doc(db, 'portfolio', item.id), cleanOptional({ ...item, updatedAt: serverTimestamp() }));
    }
    portfolioWritten = targets.length;
  }

  if (options.includeFaqs) {
    const targets = options.overwriteExisting
      ? DEFAULT_FAQS
      : DEFAULT_FAQS.filter((faq) => !options.existingFaqIds.has(faq.id));
    for (const faq of targets) {
      batch.set(doc(db, 'faqs', faq.id), cleanOptional({ ...faq, updatedAt: serverTimestamp() }));
    }
    faqsWritten = targets.length;
  }

  if (!settingsSaved && servicesWritten === 0 && portfolioWritten === 0 && faqsWritten === 0) {
    return { settingsSaved, servicesWritten, portfolioWritten, faqsWritten };
  }

  try {
    await batch.commit();
    await logAudit(
      'publish_starter_selected',
      'system',
      'starter',
      `Published starter content (settings: ${settingsSaved ? 'yes' : 'no'}, services: ${servicesWritten}, portfolio: ${portfolioWritten}, FAQs: ${faqsWritten}, overwrite: ${options.overwriteExisting ? 'yes' : 'no'}).`,
    );
    return { settingsSaved, servicesWritten, portfolioWritten, faqsWritten };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'starter-content');
  }
}

// --- Admin Mutations ---

export interface SaveSiteSettingsOptions {
  /**
   * When provided, sends only the specified edited keys (+ updatedAt) via updateDoc
   * so untouched production fields are never overwritten with defaults and edits to
   * existing fields remain compatible with older deployed hasOnly() rulesets.
   */
  changedKeys?: ReadonlyArray<keyof SiteSettings>;
}

export async function saveSiteSettings(
  settings: SiteSettings,
  auditContext?: string,
  options?: SaveSiteSettingsOptions,
): Promise<void> {
  const validateSocialField = (
    platform: 'tiktok' | 'facebook' | 'x' | 'linkedin' | 'instagram' | 'youtube',
    label: string,
    raw?: string,
  ): string => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    const normalized = normalizeSocialUrl(platform, trimmed);
    if (!normalized) {
      throw new Error(`Enter a valid ${label} profile URL (https://..., up to 500 characters) or @handle.`);
    }
    return normalized;
  };

  const cleanBusinessName = (settings.businessName || '').trim().slice(0, 100);
  if (cleanBusinessName.length < 2) {
    throw new Error('Business name must be at least 2 characters.');
  }
  const cleanLocation = (settings.location || '').trim().slice(0, 140);
  if (cleanLocation.length < 2) {
    throw new Error('Location must be at least 2 characters.');
  }
  const cleanEmail = (settings.email || '').trim().slice(0, 160);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Enter a valid official contact email address.');
  }
  const cleanWhatsappDisplay = (settings.whatsappDisplay || '').trim().slice(0, 32);
  if (cleanWhatsappDisplay.length < 6) {
    throw new Error('WhatsApp display number must be at least 6 characters.');
  }
  const cleanWhatsappDigits = (settings.whatsappDigits || '').replace(/[^0-9]/g, '').slice(0, 20);
  if (cleanWhatsappDigits.length < 6) {
    throw new Error('WhatsApp digits-only number must contain at least 6 digits.');
  }

  const cleanSiteUrlRaw = (settings.siteUrl || '').trim();
  let cleanSiteUrl: string | undefined;
  if (cleanSiteUrlRaw) {
    if (!/^https?:\/\/[^\s]+$/i.test(cleanSiteUrlRaw) || cleanSiteUrlRaw.length > 300) {
      throw new Error('Website URL must start with https:// or http:// (up to 300 characters).');
    }
    cleanSiteUrl = cleanSiteUrlRaw;
  }

  const cleanMapsUrl = validateOptionalUrl(settings.googleMapsUrl, 'Google Maps URL');
  if (cleanMapsUrl && cleanMapsUrl.length > 500) {
    throw new Error('Google Maps URL must be 500 characters or fewer.');
  }
  const cleanMapsExternal =
    cleanMapsUrl && /^https?:\/\/[^\s]+$/i.test(cleanMapsUrl) ? cleanMapsUrl : undefined;
  if (cleanMapsUrl && !cleanMapsExternal) {
    throw new Error('Google Maps URL must start with https:// or http:// and contain no spaces.');
  }

  const cleanNotificationEmailRaw = (settings.enquiryNotificationEmail || '').trim().slice(0, 160);
  if (cleanNotificationEmailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanNotificationEmailRaw)) {
    throw new Error('Enter a valid enquiry notification email address.');
  }

  const cleanGaIdRaw = (settings.googleAnalyticsId || '').trim().toUpperCase();
  if (cleanGaIdRaw && !/^G-[A-Z0-9]{6,15}$/.test(cleanGaIdRaw)) {
    throw new Error('Google Analytics Measurement ID must match the GA4 format (e.g., G-XXXXXXXXXX).');
  }

  const cleanAccentRaw = (settings.brandAccentColor || '').trim();
  if (cleanAccentRaw && !/^#[0-9A-Fa-f]{6}$/.test(cleanAccentRaw)) {
    throw new Error('Brand accent colour must be a valid 6-digit hex code (e.g., #00F6C5).');
  }

  const cleanOtherSocialLinks = Array.isArray(settings.otherSocialLinks)
    ? settings.otherSocialLinks
        .map((entry) => ({
          label: (entry?.label || '').trim().slice(0, 40),
          url: (entry?.url || '').trim().slice(0, 500),
        }))
        .filter((entry) => entry.label || entry.url)
        .slice(0, 6)
    : undefined;
  if (cleanOtherSocialLinks) {
    for (const entry of cleanOtherSocialLinks) {
      if (!entry.label || entry.label.length < 2) {
        throw new Error('Each additional social link must include a platform label (at least 2 characters).');
      }
      if (!/^https?:\/\/[^\s]+$/i.test(entry.url)) {
        throw new Error(`Additional social link "${entry.label}" must start with https:// or http://.`);
      }
    }
  }

  const cleanLogoUrl = validateOptionalUrl(settings.logoUrl, 'Website logo URL');
  const cleanFooterLogoUrl = validateOptionalUrl(settings.footerLogoUrl, 'Footer logo URL');
  const cleanFaviconUrl = validateOptionalUrl(settings.faviconUrl, 'Website favicon URL');
  const cleanOgImageUrl = validateOptionalUrl(settings.ogImageUrl, 'Open Graph (social share) image URL');

  const allowedVisibility = new Set(['public', 'private', 'maintenance']);
  const siteVisibility =
    settings.siteVisibility && allowedVisibility.has(settings.siteVisibility)
      ? settings.siteVisibility
      : undefined;

  const allowedRobots = new Set(['index, follow', 'noindex, nofollow', 'noindex, follow']);
  const robotsIndexing =
    settings.robotsIndexing && allowedRobots.has(settings.robotsIndexing)
      ? settings.robotsIndexing
      : undefined;

  const allowedThemes = new Set(['light', 'dark']);
  const defaultTheme =
    settings.defaultTheme && allowedThemes.has(settings.defaultTheme)
      ? settings.defaultTheme
      : undefined;

  const rawFields: Record<string, unknown> = {
    businessName: cleanBusinessName,
    tradingName: settings.tradingName?.trim().slice(0, 100) || undefined,
    country: settings.country?.trim().slice(0, 80) || undefined,
    operatingInfo: settings.operatingInfo?.trim().slice(0, 400) || undefined,
    siteUrl: cleanSiteUrl,
    defaultLanguage: settings.defaultLanguage?.trim().slice(0, 20) || undefined,
    defaultTimezone: settings.defaultTimezone?.trim().slice(0, 60) || undefined,
    siteVisibility,
    location: cleanLocation,
    email: cleanEmail,
    phoneDisplay: settings.phoneDisplay?.trim().slice(0, 32) || undefined,
    altPhoneDisplay: settings.altPhoneDisplay?.trim().slice(0, 32) || undefined,
    physicalAddress: settings.physicalAddress?.trim().slice(0, 240) || undefined,
    googleMapsUrl: cleanMapsExternal,
    workingHours: settings.workingHours?.trim().slice(0, 200) || undefined,
    contactPageIntro: settings.contactPageIntro?.trim().slice(0, 400) || undefined,
    whatsappDisplay: cleanWhatsappDisplay,
    whatsappDigits: cleanWhatsappDigits,
    tagline: (settings.tagline || '').trim().slice(0, 220),
    aboutOverview: (settings.aboutOverview || '').trim().slice(0, 2000),
    missionStatement: (settings.missionStatement || '').trim().slice(0, 800),
    footerNote: settings.footerNote?.trim().slice(0, 400) || undefined,
    currency: 'KES',
    taxRatePct: Math.max(0, Math.min(35, Number(settings.taxRatePct) || 0)),
    quoteValidityDays: Math.max(1, Math.min(180, Math.round(Number(settings.quoteValidityDays) || 30))),
    quoteTerms: (settings.quoteTerms || '').slice(0, 2500),
    documentPrefix: settings.documentPrefix?.trim().toUpperCase().slice(0, 16) || undefined,
    tiktokUrl: validateSocialField('tiktok', 'TikTok', settings.tiktokUrl),
    xUrl: validateSocialField('x', 'X (Twitter)', settings.xUrl),
    instagramUrl: validateSocialField('instagram', 'Instagram', settings.instagramUrl),
    linkedinUrl: validateSocialField('linkedin', 'LinkedIn', settings.linkedinUrl),
    facebookUrl: validateSocialField('facebook', 'Facebook', settings.facebookUrl),
    youtubeUrl: validateSocialField('youtube', 'YouTube', settings.youtubeUrl),
    otherSocialLinks: cleanOtherSocialLinks && cleanOtherSocialLinks.length > 0 ? cleanOtherSocialLinks : [],
    privacyRetentionDays: Math.max(7, Math.min(3650, Math.round(Number(settings.privacyRetentionDays) || 365))),
    showPricingPublic: settings.showPricingPublic !== undefined ? Boolean(settings.showPricingPublic) : undefined,
    heroEyebrow: settings.heroEyebrow?.trim().slice(0, 120) || undefined,
    heroHeadline: settings.heroHeadline?.trim().slice(0, 180) || undefined,
    heroDescription: settings.heroDescription?.trim().slice(0, 600) || undefined,
    heroPrimaryCta: settings.heroPrimaryCta?.trim().slice(0, 60) || undefined,
    heroPrimaryCtaRoute: settings.heroPrimaryCtaRoute?.trim().slice(0, 40) || undefined,
    heroSecondaryCta: settings.heroSecondaryCta?.trim().slice(0, 60) || undefined,
    heroSecondaryCtaRoute: settings.heroSecondaryCtaRoute?.trim().slice(0, 40) || undefined,
    heroBgImageUrl: validateOptionalUrl(settings.heroBgImageUrl, 'Hero background image URL'),
    heroLaptopImageUrl: validateOptionalUrl(settings.heroLaptopImageUrl, 'Hero laptop image URL'),
    heroPhoneImageUrl: validateOptionalUrl(settings.heroPhoneImageUrl, 'Hero phone image URL'),
    promoBannerActive: settings.promoBannerActive !== undefined ? Boolean(settings.promoBannerActive) : undefined,
    promoBannerText: settings.promoBannerText?.trim().slice(0, 240) || undefined,
    promoBannerCtaLabel: settings.promoBannerCtaLabel?.trim().slice(0, 60) || undefined,
    promoBannerCtaRoute: settings.promoBannerCtaRoute?.trim().slice(0, 40) || undefined,
    servicesSectionHeading: settings.servicesSectionHeading?.trim().slice(0, 160) || undefined,
    servicesSectionDesc: settings.servicesSectionDesc?.trim().slice(0, 400) || undefined,
    portfolioSectionHeading: settings.portfolioSectionHeading?.trim().slice(0, 160) || undefined,
    portfolioSectionDesc: settings.portfolioSectionDesc?.trim().slice(0, 400) || undefined,
    processSectionHeading: settings.processSectionHeading?.trim().slice(0, 160) || undefined,
    ctaHeading: settings.ctaHeading?.trim().slice(0, 180) || undefined,
    ctaDescription: settings.ctaDescription?.trim().slice(0, 400) || undefined,
    homeSections: settings.homeSections
      ? {
          showHeroCards: Boolean(settings.homeSections.showHeroCards),
          showPromoBanner: Boolean(settings.homeSections.showPromoBanner),
          showServices: Boolean(settings.homeSections.showServices),
          showPortfolio: Boolean(settings.homeSections.showPortfolio),
          showProcess: Boolean(settings.homeSections.showProcess),
          showCta: Boolean(settings.homeSections.showCta),
        }
      : undefined,
    navLabels: settings.navLabels
      ? cleanOptional({
          home: settings.navLabels.home?.trim().slice(0, 32) || undefined,
          about: settings.navLabels.about?.trim().slice(0, 32) || undefined,
          services: settings.navLabels.services?.trim().slice(0, 32) || undefined,
          portfolio: settings.navLabels.portfolio?.trim().slice(0, 32) || undefined,
          pricing: settings.navLabels.pricing?.trim().slice(0, 32) || undefined,
          blog: settings.navLabels.blog?.trim().slice(0, 32) || undefined,
          contact: settings.navLabels.contact?.trim().slice(0, 32) || undefined,
        })
      : undefined,
    metaTitle: settings.metaTitle?.trim().slice(0, 120) || undefined,
    metaDescription: settings.metaDescription?.trim().slice(0, 300) || undefined,
    metaKeywords: settings.metaKeywords?.trim().slice(0, 400) || undefined,
    ogImageUrl: cleanOgImageUrl,
    googleSiteVerification: settings.googleSiteVerification?.trim().slice(0, 120) || undefined,
    googleAnalyticsId: cleanGaIdRaw || undefined,
    robotsIndexing,
    enquiryNotificationEmail: cleanNotificationEmailRaw || undefined,
    emailSenderName: settings.emailSenderName?.trim().slice(0, 80) || undefined,
    enquiryNotificationsEnabled:
      settings.enquiryNotificationsEnabled !== undefined
        ? Boolean(settings.enquiryNotificationsEnabled)
        : undefined,
    logoUrl: cleanLogoUrl,
    footerLogoUrl: cleanFooterLogoUrl,
    faviconUrl: cleanFaviconUrl,
    defaultTheme,
    brandAccentColor: cleanAccentRaw || undefined,
    maintenanceMode: settings.maintenanceMode !== undefined ? Boolean(settings.maintenanceMode) : undefined,
    maintenanceMessage: settings.maintenanceMessage?.trim().slice(0, 400) || undefined,
    updatedAt: serverTimestamp(),
  };

  // Force-refresh ID token claims so stale sessions never send outdated email_verified state.
  const activeUser = auth.currentUser;
  if (activeUser) {
    try {
      const tokenResult = await activeUser.getIdTokenResult(true);
      if (tokenResult.claims.email_verified !== true) {
        throw new Error(
          'Your Google sign-in token does not include a verified email claim. Sign out, sign back in with your verified Google account, and try saving again.',
        );
      }
    } catch (tokenErr) {
      if (tokenErr instanceof Error && tokenErr.message.includes('verified email claim')) {
        throw tokenErr;
      }
      // Transient refresh failure: let Firestore evaluate and return the authoritative error.
    }
  }

  const requestedKeys = options?.changedKeys
    ? Array.from(new Set(options.changedKeys.filter((k) => k in rawFields && k !== 'updatedAt')))
    : null;

  const settingsRef = doc(db, 'settings', 'site');
  try {
    if (requestedKeys && requestedKeys.length > 0) {
      const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const key of requestedKeys) {
        const val = rawFields[key];
        patch[key] = val === undefined ? deleteField() : val;
      }
      try {
        await updateDoc(settingsRef, patch);
      } catch (updateErr) {
        const code = (updateErr as { code?: unknown })?.code;
        if (code === 'not-found') {
          await setDoc(settingsRef, cleanOptional(rawFields));
        } else {
          throw updateErr;
        }
      }
    } else {
      await setDoc(settingsRef, cleanOptional(rawFields));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/site');
  }

  // Non-fatal audit trail write: never report settings save as failed after Firestore write succeeded.
  try {
    const summary = auditContext?.trim()
      ? `Updated ${auditContext.trim()} in site settings.`
      : 'Updated site settings, social links, and configuration.';
    await logAudit('update_settings', 'settings', 'site', summary.slice(0, 280));
  } catch (auditErr) {
    console.warn('Settings saved, but audit log entry could not be written:', auditErr);
  }
}

export async function saveServiceItem(item: ServiceItem, isNew: boolean): Promise<void> {
  try {
    const cleanImageUrl = validateOptionalUrl(item.imageUrl, 'Service primary image URL');
    const cleanOgUrl = validateOptionalUrl(item.ogImageUrl, 'Service social sharing image URL');
    const cleanGallery = (item.galleryUrls || [])
      .map((u) => validateOptionalUrl(u, 'Service gallery image URL'))
      .filter((u): u is string => Boolean(u))
      .filter((u, idx, arr) => arr.indexOf(u) === idx)
      .slice(0, 8);
    const cleanTags = (item.tags || [])
      .map((t) => t.trim().slice(0, 40))
      .filter(Boolean)
      .filter((t, idx, arr) => arr.indexOf(t) === idx)
      .slice(0, 10);

    const status =
      item.publicationStatus ||
      (item.archived ? 'archived' : item.active ? 'published' : 'unpublished');
    const isArchived = status === 'archived';
    const effectiveActive = status === 'published';
    const pricingType = item.pricingType || (item.quoteOnly ? 'Custom Quote' : 'Starting From');
    const cleanPrice = Math.max(0, Math.round(Number(item.startingPriceKes) || 0));

    const data = cleanOptional({
      id: item.id,
      title: item.title.trim().slice(0, 120),
      slug: item.slug.trim().toLowerCase().slice(0, 100),
      category: item.category.trim().slice(0, 80),
      shortSummary: item.shortSummary.trim().slice(0, 320),
      description: item.description.trim().slice(0, 1600),
      deliverables: item.deliverables.map((s) => s.trim()).filter(Boolean).slice(0, 10),
      processNote: item.processNote?.trim().slice(0, 500) || '',
      startingPriceKes: cleanPrice,
      unitLabel: item.unitLabel.trim().slice(0, 60),
      scopeNote: item.scopeNote?.trim().slice(0, 320) || '',
      pricingType,
      quoteOnly: pricingType === 'Custom Quote' ? true : Boolean(item.quoteOnly),
      currency: 'KES',
      showPricePublic: item.showPricePublic !== false,
      pricingNotes: item.pricingNotes?.trim().slice(0, 400) || '',
      tags: cleanTags,
      publicationStatus: status,
      seoTitle: item.seoTitle?.trim().slice(0, 120) || '',
      metaDescription: item.metaDescription?.trim().slice(0, 300) || '',
      ogImageUrl: cleanOgUrl || '',
      imageUrl: cleanImageUrl || '',
      galleryUrls: cleanGallery.length > 0 ? cleanGallery : [],
      featuredOnHome: effectiveActive ? Boolean(item.featuredOnHome) : false,
      archived: isArchived,
      sortOrder: Math.max(0, Math.round(Number(item.sortOrder) || 0)),
      active: effectiveActive,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'services', item.id), data);
    await logAudit(
      isNew ? 'create_service' : 'update_service',
      'service',
      item.id,
      `${isNew ? 'Created' : 'Updated'} service "${item.title}" (${status} · ${pricingType}${cleanPrice > 0 ? ` · KES ${cleanPrice}` : ' · price unset'}).`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `services/${item.id}`);
  }
}

export async function deleteServiceItem(id: string, title: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'services', id));
    await logAudit('delete_service', 'service', id, `Deleted service "${title}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `services/${id}`);
  }
}

export async function savePortfolioItem(item: PortfolioItem, isNew: boolean): Promise<void> {
  try {
    const cleanCover = validateOptionalUrl(item.coverImageUrl, 'Portfolio cover image URL') || '';
    const cleanGallery = item.galleryUrls
      .map((u) => validateOptionalUrl(u, 'Portfolio gallery image URL'))
      .filter((u): u is string => Boolean(u))
      .slice(0, 8);
    const cleanDoc = validateOptionalUrl(item.documentUrl, 'Portfolio document URL');
    const cleanVideo = validateOptionalUrl(item.videoUrl, 'Portfolio video URL');
    const data = cleanOptional({
      id: item.id,
      title: item.title.trim().slice(0, 140),
      category: item.category.trim().slice(0, 80),
      summary: item.summary.trim().slice(0, 360),
      description: item.description.trim().slice(0, 2000),
      coverImageUrl: cleanCover,
      galleryUrls: cleanGallery,
      videoUrl: cleanVideo,
      documentUrl: cleanDoc,
      documentLabel: item.documentLabel?.trim().slice(0, 120) || undefined,
      deliverablesLabel: item.deliverablesLabel?.trim().slice(0, 200) || undefined,
      isSample: Boolean(item.isSample),
      sortOrder: Math.max(0, Math.round(Number(item.sortOrder) || 0)),
      active: Boolean(item.active),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'portfolio', item.id), data);
    await logAudit(
      isNew ? 'create_portfolio' : 'update_portfolio',
      'portfolio',
      item.id,
      `${isNew ? 'Added' : 'Updated'} portfolio item "${item.title}".`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `portfolio/${item.id}`);
  }
}

export async function deletePortfolioItem(id: string, title: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'portfolio', id));
    await logAudit('delete_portfolio', 'portfolio', id, `Deleted portfolio item "${title}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `portfolio/${id}`);
  }
}

export async function saveFaqItem(item: FaqItem, isNew: boolean): Promise<void> {
  try {
    const data = cleanOptional({
      id: item.id,
      question: item.question.trim().slice(0, 240),
      answer: item.answer.trim().slice(0, 1400),
      category: item.category.trim().slice(0, 60),
      keywords: item.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean).slice(0, 8),
      sortOrder: Math.max(0, Math.round(Number(item.sortOrder) || 0)),
      active: Boolean(item.active),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'faqs', item.id), data);
    await logAudit(
      isNew ? 'create_faq' : 'update_faq',
      'faq',
      item.id,
      `${isNew ? 'Added' : 'Updated'} FAQ "${item.question.slice(0, 60)}".`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `faqs/${item.id}`);
  }
}

export async function deleteFaqItem(id: string, question: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'faqs', id));
    await logAudit('delete_faq', 'faq', id, `Deleted FAQ "${question.slice(0, 60)}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `faqs/${id}`);
  }
}

export async function updateQuoteRecord(
  quoteId: string,
  referenceId: string,
  patch: {
    status: QuoteStatus;
    adminNotes: string;
    selectedServices: SelectedServiceLine[];
    subtotalKes: number;
    discountKes?: number;
    discountLabel?: string;
    taxRatePct: number;
    taxAmountKes: number;
    totalKes: number;
    validityDays: number;
    sentAt?: string;
    clientDecisionNote?: string;
  },
): Promise<void> {
  try {
    const sub = Math.max(0, Math.round(patch.subtotalKes));
    const disc = Math.max(0, Math.min(sub, Math.round(Number(patch.discountKes) || 0)));
    const tax = Math.max(0, Math.round(patch.taxAmountKes));
    const total = Math.max(0, sub - disc) + tax;
    const updateData = cleanOptional({
      status: patch.status,
      adminNotes: patch.adminNotes.slice(0, 2000),
      selectedServices: patch.selectedServices.slice(0, 12),
      subtotalKes: sub,
      discountKes: disc,
      discountLabel: patch.discountLabel?.trim().slice(0, 120) || '',
      taxRatePct: patch.taxRatePct,
      taxAmountKes: tax,
      totalKes: total,
      validityDays: patch.validityDays,
      sentAt: patch.sentAt ? patch.sentAt.slice(0, 40) : undefined,
      clientDecisionNote: patch.clientDecisionNote !== undefined ? patch.clientDecisionNote.trim().slice(0, 800) : undefined,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'quotes', quoteId), updateData);
    await logAudit(
      'update_quote',
      'quote',
      quoteId,
      `Updated quotation ${referenceId} to status "${patch.status}" (Total KES ${total.toLocaleString('en-KE')}).`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotes/${quoteId}`);
  }
}

export async function updateEnquiryRecord(
  id: string,
  referenceId: string,
  status: EnquiryStatus,
  adminNotes: string,
  assignment?: { assignedToUid?: string; assignedToName?: string },
): Promise<void> {
  try {
    const payload = cleanOptional({
      status,
      adminNotes: adminNotes.slice(0, 1200),
      assignedToUid: assignment !== undefined ? (assignment.assignedToUid || '').slice(0, 128) : undefined,
      assignedToName: assignment !== undefined ? (assignment.assignedToName || '').slice(0, 120) : undefined,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'enquiries', id), payload);
    await logAudit('update_enquiry', 'enquiry', id, `Updated enquiry ${referenceId} to "${status}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `enquiries/${id}`);
  }
}

export async function fetchEnquiryHistory(enquiryId: string): Promise<EnquiryHistoryEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'enquiries', enquiryId, 'history'), orderBy('createdAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => ({
      ...(d.data() as EnquiryHistoryEntry),
      id: d.id,
      createdAt: tsToIso(d.data().createdAt),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `enquiries/${enquiryId}/history`);
  }
}

export async function addEnquiryHistoryEntry(
  enquiryId: string,
  kind: EnquiryHistoryKind,
  body: string,
): Promise<EnquiryHistoryEntry> {
  const user = auth.currentUser;
  const actorEmail = (user?.email || 'info@geniusdigital.co.ke').slice(0, 160);
  const actorName = (user?.displayName || actorEmail.split('@')[0] || 'Admin').slice(0, 120);
  const cleanBody = body.trim().slice(0, 1500);
  if (!cleanBody) throw new Error('History note cannot be empty.');
  try {
    const ref = await addDoc(collection(db, 'enquiries', enquiryId, 'history'), {
      kind,
      body: cleanBody,
      actorName,
      actorEmail,
      createdAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      kind,
      body: cleanBody,
      actorName,
      actorEmail,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `enquiries/${enquiryId}/history`);
  }
}

export async function updateHandoffStatus(id: string, status: HandoffStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'chatHandoffs', id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAudit('update_handoff', 'chatHandoff', id, `Updated chatbot handoff to "${status}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chatHandoffs/${id}`);
  }
}

export async function updateCyberRequest(
  id: string,
  referenceId: string,
  patch: {
    status: CyberRequestStatus;
    serviceFeeKes: number;
    clientStatusNote: string;
    adminNotes: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'cyberRequests', id), {
      status: patch.status,
      serviceFeeKes: Math.max(0, Math.round(Number(patch.serviceFeeKes) || 0)),
      clientStatusNote: patch.clientStatusNote.trim().slice(0, 1000),
      adminNotes: patch.adminNotes.trim().slice(0, 1500),
      updatedAt: serverTimestamp(),
    });
    await logAudit('update_cyber_request', 'cyberRequest', id, `Updated cyber request ${referenceId} to "${patch.status}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cyberRequests/${id}`);
  }
}

export async function deleteCyberRequest(id: string, referenceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cyberRequests', id));
    await logAudit('delete_cyber_request', 'cyberRequest', id, `Deleted cyber request ${referenceId}.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cyberRequests/${id}`);
  }
}

export async function createAdminQuoteRecord(
  payload: NewQuotePayload & {
    status?: QuoteStatus;
    discountKes?: number;
    discountLabel?: string;
    sentAt?: string;
  },
): Promise<string> {
  const docId = payload.referenceId;
  try {
    const sub = Math.max(0, Math.round(payload.subtotalKes));
    const disc = Math.max(0, Math.min(sub, Math.round(Number(payload.discountKes) || 0)));
    const tax = Math.max(0, Math.round(payload.taxAmountKes));
    const total = Math.max(0, sub - disc) + tax;
    const data = cleanOptional({
      referenceId: payload.referenceId,
      fullName: payload.fullName.trim().slice(0, 120),
      organisation: payload.organisation?.trim().slice(0, 140) || undefined,
      email: payload.email.trim().slice(0, 160),
      phone: payload.phone.trim().slice(0, 40),
      projectTitle: payload.projectTitle?.trim().slice(0, 160) || undefined,
      projectType: payload.projectType?.trim().slice(0, 80) || undefined,
      description: payload.description.trim().slice(0, 3000),
      estimatedBudget: payload.estimatedBudget?.trim().slice(0, 80) || undefined,
      referenceLink: payload.referenceLink?.trim().slice(0, 400) || undefined,
      preferredContact: payload.preferredContact,
      additionalNotes: payload.additionalNotes?.trim().slice(0, 1200) || undefined,
      selectedServices: payload.selectedServices.slice(0, 12),
      currency: 'KES',
      subtotalKes: sub,
      discountKes: disc,
      discountLabel: payload.discountLabel?.trim().slice(0, 120) || undefined,
      taxRatePct: payload.taxRatePct,
      taxAmountKes: tax,
      totalKes: total,
      validityDays: payload.validityDays,
      status: payload.status || 'Quote Prepared',
      sentAt: payload.sentAt ? payload.sentAt.slice(0, 40) : undefined,
      privacyAccepted: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'quotes', docId), data);
    await logAudit('create_quote', 'quote', docId, `Created quotation ${docId} for "${payload.fullName}" (KES ${total.toLocaleString('en-KE')}).`);
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quotes/${docId}`);
  }
}

export async function addAdminMember(member: {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  permissions?: string[];
  active?: boolean;
}): Promise<void> {
  const cleanUid = member.uid.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
    throw new Error('Firebase User UID may only contain letters, numbers, hyphens, and underscores.');
  }
  const cleanEmail = member.email.trim().slice(0, 160);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Enter a valid email address for the admin member.');
  }
  const cleanName = (member.displayName || cleanEmail).trim().slice(0, 120);
  const targetsProtectedOwner = isOwnerAccountUid(cleanUid) || isOwnerAccountEmail(cleanEmail);
  const callerIsOwner = isPermanentOwnerAccount({
    uid: auth.currentUser?.uid,
    email: auth.currentUser?.email,
    emailVerified: auth.currentUser?.emailVerified,
  });
  if (targetsProtectedOwner && !callerIsOwner) {
    throw new Error('Only a verified permanent website owner can register or modify an owner record.');
  }
  const effectiveRole: AdminRole = targetsProtectedOwner ? 'owner' : member.role;
  const effectiveActive = targetsProtectedOwner ? true : member.active !== false;
  const cleanPerms =
    targetsProtectedOwner || isSuperAdminRole(effectiveRole)
      ? ALL_ADMIN_MODULE_KEYS
      : (member.permissions || []).filter(Boolean).slice(0, 25);

  try {
    await setDoc(
      doc(db, 'admins', cleanUid),
      cleanOptional({
        uid: cleanUid,
        email: cleanEmail,
        displayName: cleanName,
        role: effectiveRole,
        permissions: cleanPerms,
        active: effectiveActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
  }

  try {
    await logAudit('add_admin', 'admin', cleanUid, `Added admin member ${cleanEmail} (${effectiveRole}).`);
  } catch (auditErr) {
    console.warn('Admin member added, but audit log entry could not be written:', auditErr);
  }
}

export async function updateAdminMember(member: {
  uid: string;
  displayName: string;
  role: AdminRole;
  permissions: string[];
  active?: boolean;
}): Promise<void> {
  const cleanUid = member.uid.trim();
  const cleanName = member.displayName.trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Display name is required.');
  }
  const currentUser = auth.currentUser;
  const callerIsOwner = isPermanentOwnerAccount({
    uid: currentUser?.uid,
    email: currentUser?.email,
    emailVerified: currentUser?.emailVerified,
  });

  // Check existing record so protected owners cannot be demoted, deactivated, or stripped of privileges.
  let existingEmail = '';
  try {
    const existingSnap = await getDoc(doc(db, 'admins', cleanUid));
    if (existingSnap.exists()) {
      existingEmail = asSafeString(existingSnap.data()?.email);
    }
  } catch {
    // Firestore Security Rules remain the authoritative enforcement layer.
  }

  const targetsProtectedOwner = isProtectedOwnerMember({
    id: cleanUid,
    uid: cleanUid,
    email: existingEmail,
  });
  if (targetsProtectedOwner) {
    if (!callerIsOwner) {
      throw new Error('Protected website owner accounts cannot be modified by another administrator.');
    }
    if (member.active === false) {
      throw new Error('Protected website owner accounts cannot be deactivated.');
    }
    if (!isSuperAdminRole(member.role)) {
      throw new Error('Protected website owner accounts cannot be demoted below Owner / Super Administrator.');
    }
  }

  if (currentUser && currentUser.uid === cleanUid && member.active === false) {
    throw new Error('You cannot deactivate your own active administrator account.');
  }
  const effectiveRole: AdminRole = targetsProtectedOwner
    ? isSuperAdminRole(member.role)
      ? member.role
      : 'owner'
    : member.role;
  const effectiveActive = targetsProtectedOwner ? true : member.active !== false;
  const cleanPerms =
    targetsProtectedOwner || isSuperAdminRole(effectiveRole)
      ? ALL_ADMIN_MODULE_KEYS
      : (member.permissions || []).filter(Boolean).slice(0, 25);

  try {
    await updateDoc(doc(db, 'admins', cleanUid), {
      displayName: cleanName,
      role: effectiveRole,
      permissions: cleanPerms,
      active: effectiveActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `admins/${cleanUid}`);
  }

  try {
    await logAudit(
      'update_admin',
      'admin',
      cleanUid,
      `Updated access for ${cleanName} (${effectiveRole}, ${effectiveActive ? 'active' : 'inactive'}).`,
    );
  } catch (auditErr) {
    console.warn('Admin member updated, but audit log entry could not be written:', auditErr);
  }
}

export async function removeAdminMember(uid: string, email: string): Promise<void> {
  const cleanUid = uid.trim();
  let existingEmail = email;
  try {
    const existingSnap = await getDoc(doc(db, 'admins', cleanUid));
    if (existingSnap.exists()) {
      const dbEmail = asSafeString(existingSnap.data()?.email);
      if (dbEmail) existingEmail = dbEmail;
    }
  } catch {
    // Firestore Security Rules remain authoritative.
  }
  if (isProtectedOwnerMember({ id: cleanUid, uid: cleanUid, email: existingEmail })) {
    throw new Error('Protected website owner accounts cannot be removed.');
  }

  try {
    await deleteDoc(doc(db, 'admins', cleanUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${cleanUid}`);
  }

  try {
    await logAudit('remove_admin', 'admin', cleanUid, `Removed admin member ${existingEmail}.`);
  } catch (auditErr) {
    console.warn('Admin member removed, but audit log entry could not be written:', auditErr);
  }
}
