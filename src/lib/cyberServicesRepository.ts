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
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { createAdminQuoteRecord, logAudit, submitContactEnquiry } from './repository';
import { notifySubmissionInBackground } from './notifications';
import {
  createClientRecord,
  createPortalProject,
  fetchAllClientsForLookupDetailed,
  uploadPortalFile,
} from './portalRepository';
import { findDuplicateClient, formatCustomerCreationPermissionError } from './customersUtils';
import { makeReferenceId } from './format';
import type {
  ClientRecord,
  CyberDocumentType,
  CyberEngagementRequestRecord,
  CyberEngagementStatus,
  CyberRequestDocumentRecord,
  CyberServiceCatalogItem,
  CyberServiceCategory,
  CyberServicePricingVisibility,
  CyberServicePublicationStatus,
  PortalProjectRecord,
  QuoteStatus,
  SelectedServiceLine,
} from '../types/models';
import { CYBER_SERVICE_CATEGORIES } from '../types/models';

const MAX_INLINE_DOC_BYTES = 600 * 1024; // 600 KB (matches portalRepository inline cap)

function tsToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && 'toDate' in (val as Record<string, unknown>)) {
    const fn = (val as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      try {
        return fn().toISOString();
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function cleanOptional<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function makeShortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

function validateSafeImageUrl(raw?: string): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 1000) {
    throw new Error('Service image URL must be 1000 characters or fewer.');
  }
  if (/^https?:\/\//i.test(trimmed) || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  throw new Error('Service image URL must start with https://, http://, or /.');
}

function validateOptionalExternalUrl(raw?: string, label = 'URL'): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 500 || !/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    throw new Error(`${label} must start with https:// or http:// (up to 500 characters).`);
  }
  return trimmed;
}

function mapCatalogDoc(id: string, raw: Record<string, unknown>): CyberServiceCatalogItem {
  return {
    id,
    title: typeof raw.title === 'string' ? raw.title : '',
    slug: typeof raw.slug === 'string' ? raw.slug : id,
    category: (CYBER_SERVICE_CATEGORIES.includes(raw.category as CyberServiceCategory)
      ? raw.category
      : 'Cybersecurity Consultation') as CyberServiceCategory,
    shortDescription: typeof raw.shortDescription === 'string' ? raw.shortDescription : '',
    fullDescription: typeof raw.fullDescription === 'string' ? raw.fullDescription : '',
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    features: Array.isArray(raw.features)
      ? raw.features.filter((x): x is string => typeof x === 'string')
      : [],
    clientRequirements: Array.isArray(raw.clientRequirements)
      ? raw.clientRequirements.filter((x): x is string => typeof x === 'string')
      : [],
    estimatedDelivery: typeof raw.estimatedDelivery === 'string' ? raw.estimatedDelivery : undefined,
    pricingVisibility: (['hidden', 'starting', 'fixed', 'quote'].includes(
      raw.pricingVisibility as string,
    )
      ? raw.pricingVisibility
      : 'quote') as CyberServicePricingVisibility,
    priceKes: typeof raw.priceKes === 'number' ? raw.priceKes : undefined,
    requiresAuthorization: raw.requiresAuthorization === true,
    featured: raw.featured === true,
    publicationStatus: (['draft', 'published', 'unpublished', 'archived'].includes(
      raw.publicationStatus as string,
    )
      ? raw.publicationStatus
      : 'draft') as CyberServicePublicationStatus,
    seoTitle: typeof raw.seoTitle === 'string' ? raw.seoTitle : undefined,
    seoDescription: typeof raw.seoDescription === 'string' ? raw.seoDescription : undefined,
    createdAt: tsToIso(raw.createdAt),
    updatedAt: tsToIso(raw.updatedAt),
  };
}

function mapRequestDoc(id: string, raw: Record<string, unknown>): CyberEngagementRequestRecord {
  return {
    id,
    referenceId: typeof raw.referenceId === 'string' ? raw.referenceId : id,
    serviceId: typeof raw.serviceId === 'string' ? raw.serviceId : undefined,
    serviceTitle: typeof raw.serviceTitle === 'string' ? raw.serviceTitle : '',
    serviceCategory: typeof raw.serviceCategory === 'string' ? raw.serviceCategory : undefined,
    clientId: typeof raw.clientId === 'string' ? raw.clientId : undefined,
    clientName: typeof raw.clientName === 'string' ? raw.clientName : '',
    clientEmail: typeof raw.clientEmail === 'string' ? raw.clientEmail : '',
    clientPhone: typeof raw.clientPhone === 'string' ? raw.clientPhone : '',
    organisation: typeof raw.organisation === 'string' ? raw.organisation : undefined,
    needsDescription: typeof raw.needsDescription === 'string' ? raw.needsDescription : '',
    targetUrl: typeof raw.targetUrl === 'string' ? raw.targetUrl : undefined,
    preferredTimeframe: typeof raw.preferredTimeframe === 'string' ? raw.preferredTimeframe : undefined,
    requiresAuthorization: raw.requiresAuthorization === true,
    authorizationConfirmed: raw.authorizationConfirmed === true,
    authorizedEntity: typeof raw.authorizedEntity === 'string' ? raw.authorizedEntity : undefined,
    approvedDomainOrSystem:
      typeof raw.approvedDomainOrSystem === 'string' ? raw.approvedDomainOrSystem : undefined,
    assessmentScope: typeof raw.assessmentScope === 'string' ? raw.assessmentScope : undefined,
    excludedSystems: typeof raw.excludedSystems === 'string' ? raw.excludedSystems : undefined,
    authorizationValidFrom:
      typeof raw.authorizationValidFrom === 'string' ? raw.authorizationValidFrom : undefined,
    authorizationValidUntil:
      typeof raw.authorizationValidUntil === 'string' ? raw.authorizationValidUntil : undefined,
    authorizationApproved: raw.authorizationApproved === true,
    authorizationReviewedByUid:
      typeof raw.authorizationReviewedByUid === 'string'
        ? raw.authorizationReviewedByUid
        : undefined,
    authorizationReviewedByEmail:
      typeof raw.authorizationReviewedByEmail === 'string'
        ? raw.authorizationReviewedByEmail
        : undefined,
    authorizationApprovedAt:
      typeof raw.authorizationApprovedAt === 'string' ? raw.authorizationApprovedAt : undefined,
    authorizationDocumentId:
      typeof raw.authorizationDocumentId === 'string' ? raw.authorizationDocumentId : undefined,
    authorizationDocumentName:
      typeof raw.authorizationDocumentName === 'string' ? raw.authorizationDocumentName : undefined,
    status: (typeof raw.status === 'string' ? raw.status : 'New') as CyberEngagementStatus,
    assignedAdminUid: typeof raw.assignedAdminUid === 'string' ? raw.assignedAdminUid : undefined,
    assignedAdminName: typeof raw.assignedAdminName === 'string' ? raw.assignedAdminName : undefined,
    internalNotes: typeof raw.internalNotes === 'string' ? raw.internalNotes : undefined,
    linkedEnquiryId: typeof raw.linkedEnquiryId === 'string' ? raw.linkedEnquiryId : undefined,
    linkedQuoteId: typeof raw.linkedQuoteId === 'string' ? raw.linkedQuoteId : undefined,
    linkedProjectId: typeof raw.linkedProjectId === 'string' ? raw.linkedProjectId : undefined,
    privacyAccepted: raw.privacyAccepted === true,
    completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : undefined,
    createdAt: tsToIso(raw.createdAt),
    updatedAt: tsToIso(raw.updatedAt),
  };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.readAsDataURL(file);
  });
}

// =========================================================================
// PUBLIC READS (Published Services ONLY)
// =========================================================================

export async function fetchPublishedCyberServices(): Promise<CyberServiceCatalogItem[]> {
  try {
    const q = query(
      collection(db, 'cyberServiceCatalog'),
      where('publicationStatus', '==', 'published'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapCatalogDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cyberServiceCatalog');
  }
}

export async function fetchPublishedCyberServiceBySlug(
  slug: string,
): Promise<CyberServiceCatalogItem | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return null;
  try {
    const q = query(
      collection(db, 'cyberServiceCatalog'),
      where('publicationStatus', '==', 'published'),
      where('slug', '==', cleanSlug),
      limit(1),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return mapCatalogDoc(d.id, d.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cyberServiceCatalog');
  }
}

// =========================================================================
// PUBLIC CONSULTATION SUBMISSION (Links to Enquiries + Cyber Requests)
// =========================================================================

export async function submitCyberEngagementRequest(payload: {
  serviceId?: string;
  serviceTitle: string;
  serviceCategory?: string;
  requiresAuthorization: boolean;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  organisation?: string;
  needsDescription: string;
  targetUrl?: string;
  preferredTimeframe?: string;
  authorizationConfirmed: boolean;
  authorizedEntity?: string;
  approvedDomainOrSystem?: string;
  assessmentScope?: string;
  privacyAccepted: boolean;
}): Promise<{ referenceId: string; enquiryRef: string }> {
  const cleanName = payload.clientName.trim().slice(0, 120);
  if (cleanName.length < 2) throw new Error('Please enter your full name.');

  const cleanEmail = payload.clientEmail.trim().slice(0, 160);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const cleanPhone = payload.clientPhone.trim().slice(0, 40);
  if (cleanPhone.length < 6) throw new Error('Please enter a valid phone or WhatsApp number.');

  const cleanNeeds = payload.needsDescription.trim().slice(0, 3000);
  if (cleanNeeds.length < 10) {
    throw new Error('Please describe your requirements (at least 10 characters).');
  }

  if (!payload.privacyAccepted) {
    throw new Error('Please confirm the privacy notice before submitting your request.');
  }

  if (payload.requiresAuthorization && !payload.authorizationConfirmed) {
    throw new Error(
      'You must confirm ownership or explicit authorization for the website/system before requesting this assessment.',
    );
  }

  const cleanTargetUrl = validateOptionalExternalUrl(payload.targetUrl, 'Website / system URL');
  const referenceId = makeReferenceId('CS');
  const enquiryRef = makeReferenceId('ENQ');

  // Step 1: Connect directly to existing Enquiries system (non-blocking reference)
  try {
    await submitContactEnquiry(
      {
        referenceId: enquiryRef,
        fullName: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        subject: `Cyber Service Consultation: ${payload.serviceTitle.slice(0, 90)}`,
        message: `${cleanNeeds}${cleanTargetUrl ? `\n\nTarget URL: ${cleanTargetUrl}` : ''}${
          payload.requiresAuthorization
            ? `\nAuthorization confirmed: ${payload.authorizationConfirmed ? 'Yes' : 'No'}`
            : ''
        }\nCyber Request Ref: ${referenceId}`.slice(0, 2000),
        privacyAccepted: true,
      },
      { skipNotification: true },
    );
  } catch (enqErr) {
    console.warn('Could not mirror consultation to enquiries collection:', enqErr);
  }

  const data = cleanOptional({
    referenceId,
    serviceId: payload.serviceId?.trim().slice(0, 128) || undefined,
    serviceTitle: payload.serviceTitle.trim().slice(0, 140),
    serviceCategory: payload.serviceCategory?.trim().slice(0, 80) || undefined,
    clientName: cleanName,
    clientEmail: cleanEmail,
    clientPhone: cleanPhone,
    organisation: payload.organisation?.trim().slice(0, 140) || undefined,
    needsDescription: cleanNeeds,
    targetUrl: cleanTargetUrl,
    preferredTimeframe: payload.preferredTimeframe?.trim().slice(0, 120) || undefined,
    requiresAuthorization: Boolean(payload.requiresAuthorization),
    authorizationConfirmed: Boolean(payload.authorizationConfirmed),
    authorizedEntity: payload.authorizedEntity?.trim().slice(0, 160) || undefined,
    approvedDomainOrSystem: payload.approvedDomainOrSystem?.trim().slice(0, 240) || undefined,
    assessmentScope: payload.assessmentScope?.trim().slice(0, 2000) || undefined,
    authorizationApproved: false,
    status: 'New',
    linkedEnquiryId: enquiryRef,
    privacyAccepted: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'cyberServiceRequests', referenceId), data);
    notifySubmissionInBackground({
      type: 'cyber_service',
      referenceId,
      fullName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      organisation: payload.organisation?.trim().slice(0, 140),
      serviceTitle: payload.serviceTitle.trim().slice(0, 140),
      serviceCategory: payload.serviceCategory?.trim().slice(0, 80),
      preferredTimeframe: payload.preferredTimeframe?.trim().slice(0, 120),
      targetUrl: cleanTargetUrl,
      authorizationConfirmed: payload.requiresAuthorization
        ? Boolean(payload.authorizationConfirmed)
        : undefined,
      message: cleanNeeds,
    });
    return { referenceId, enquiryRef };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `cyberServiceRequests/${referenceId}`);
  }
}

// =========================================================================
// ADMIN CATALOGUE MANAGEMENT
// =========================================================================

export async function fetchAllCyberServicesAdmin(): Promise<CyberServiceCatalogItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'cyberServiceCatalog'), limit(200)));
    return snap.docs
      .map((d) => mapCatalogDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cyberServiceCatalog');
  }
}

export async function saveCyberServiceItem(
  item: Omit<CyberServiceCatalogItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  existingItems: CyberServiceCatalogItem[],
): Promise<CyberServiceCatalogItem> {
  const cleanTitle = (item.title || '').trim().slice(0, 140);
  if (cleanTitle.length < 2) throw new Error('Service title must be at least 2 characters.');

  const cleanSlug = slugify(item.slug || cleanTitle);
  if (cleanSlug.length < 2) throw new Error('Provide a valid unique URL slug (letters, numbers, hyphens).');

  const isNew = !item.id;
  const docId = item.id ? item.id.trim() : makeShortId('csc');

  // Enforce unique slug across catalogue
  const duplicate = existingItems.find(
    (other) => other.slug.toLowerCase() === cleanSlug && other.id !== docId,
  );
  if (duplicate) {
    throw new Error(`Slug "${cleanSlug}" is already used by "${duplicate.title}". Choose a unique slug.`);
  }

  const cleanShort = (item.shortDescription || '').trim().slice(0, 320);
  if (cleanShort.length < 5) throw new Error('Short description must be at least 5 characters.');

  const cleanFull = (item.fullDescription || '').trim().slice(0, 4000);
  if (cleanFull.length < 10) throw new Error('Full description must be at least 10 characters.');

  const cleanImage = validateSafeImageUrl(item.imageUrl);
  const cleanFeatures = (item.features || [])
    .map((f) => f.trim().slice(0, 180))
    .filter(Boolean)
    .slice(0, 20);
  const cleanRequirements = (item.clientRequirements || [])
    .map((r) => r.trim().slice(0, 180))
    .filter(Boolean)
    .slice(0, 15);

  const includePrice = item.pricingVisibility === 'starting' || item.pricingVisibility === 'fixed';
  const cleanPrice =
    includePrice && item.priceKes !== undefined && !Number.isNaN(Number(item.priceKes))
      ? Math.max(0, Math.min(50000000, Math.round(Number(item.priceKes))))
      : undefined;

  if (includePrice && (cleanPrice === undefined || cleanPrice <= 0)) {
    throw new Error('Enter a valid positive KES price or change pricing visibility to Hidden / Request a Quote.');
  }

  const payload = cleanOptional({
    id: docId,
    title: cleanTitle,
    slug: cleanSlug,
    category: item.category,
    shortDescription: cleanShort,
    fullDescription: cleanFull,
    imageUrl: cleanImage,
    features: cleanFeatures,
    clientRequirements: cleanRequirements,
    estimatedDelivery: item.estimatedDelivery?.trim().slice(0, 100) || undefined,
    pricingVisibility: item.pricingVisibility,
    priceKes: cleanPrice,
    requiresAuthorization: Boolean(item.requiresAuthorization),
    featured: Boolean(item.featured),
    publicationStatus: item.publicationStatus,
    seoTitle: item.seoTitle?.trim().slice(0, 120) || undefined,
    seoDescription: item.seoDescription?.trim().slice(0, 300) || undefined,
    updatedAt: serverTimestamp(),
  });

  try {
    if (isNew) {
      await setDoc(doc(db, 'cyberServiceCatalog', docId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      await logAudit(
        'create_cyber_service',
        'cyberServiceCatalog',
        docId,
        `Created cyber service "${cleanTitle}" (${item.publicationStatus}).`,
      );
    } else {
      await updateDoc(doc(db, 'cyberServiceCatalog', docId), payload);
      await logAudit(
        item.publicationStatus === 'published' ? 'publish_cyber_service' : 'update_cyber_service',
        'cyberServiceCatalog',
        docId,
        `Updated cyber service "${cleanTitle}" (status: ${item.publicationStatus}).`,
      );
    }
    return {
      ...item,
      id: docId,
      title: cleanTitle,
      slug: cleanSlug,
      shortDescription: cleanShort,
      fullDescription: cleanFull,
      imageUrl: cleanImage,
      features: cleanFeatures,
      clientRequirements: cleanRequirements,
      priceKes: cleanPrice,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `cyberServiceCatalog/${docId}`);
  }
}

export async function setCyberServicePublicationStatus(
  item: CyberServiceCatalogItem,
  nextStatus: CyberServicePublicationStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'cyberServiceCatalog', item.id), {
      publicationStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await logAudit(
      nextStatus === 'published'
        ? 'publish_cyber_service'
        : nextStatus === 'unpublished'
          ? 'unpublish_cyber_service'
          : 'archive_cyber_service',
      'cyberServiceCatalog',
      item.id,
      `Set cyber service "${item.title}" to "${nextStatus}".`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cyberServiceCatalog/${item.id}`);
  }
}

export async function deleteCyberServiceItem(id: string, title: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cyberServiceCatalog', id));
    await logAudit('delete_cyber_service', 'cyberServiceCatalog', id, `Deleted cyber service "${title}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cyberServiceCatalog/${id}`);
  }
}

// =========================================================================
// ADMIN CLIENT REQUESTS MANAGEMENT
// =========================================================================

export async function fetchAllCyberEngagementRequestsAdmin(): Promise<CyberEngagementRequestRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'cyberServiceRequests'), orderBy('createdAt', 'desc'), limit(250)),
    );
    return snap.docs.map((d) => mapRequestDoc(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cyberServiceRequests');
  }
}

export async function updateCyberEngagementRequest(
  id: string,
  referenceId: string,
  patch: Partial<CyberEngagementRequestRecord>,
  current: CyberEngagementRequestRecord,
): Promise<void> {
  const nextStatus = patch.status ?? current.status;
  const nextRequiresAuth = patch.requiresAuthorization ?? current.requiresAuthorization;
  const nextAuthApproved = patch.authorizationApproved ?? current.authorizationApproved;
  const nextScope = (patch.assessmentScope ?? current.assessmentScope ?? '').trim();

  if (
    nextRequiresAuth &&
    (nextStatus === 'In Progress' || nextStatus === 'Completed') &&
    (!nextAuthApproved || nextScope.length < 10)
  ) {
    throw new Error(
      'Authorization and a clearly defined assessment scope (at least 10 characters) must be approved before marking this request In Progress or Completed.',
    );
  }

  const user = auth.currentUser;
  const authJustApproved = !current.authorizationApproved && nextAuthApproved;
  const statusChanged = nextStatus !== current.status;

  const cleanTargetUrl =
    patch.targetUrl !== undefined
      ? validateOptionalExternalUrl(patch.targetUrl, 'Website / system URL')
      : undefined;

  const updateData = cleanOptional({
    status: nextStatus,
    requiresAuthorization: nextRequiresAuth,
    authorizationConfirmed:
      patch.authorizationConfirmed !== undefined ? Boolean(patch.authorizationConfirmed) : undefined,
    authorizedEntity:
      patch.authorizedEntity !== undefined ? patch.authorizedEntity.trim().slice(0, 160) : undefined,
    approvedDomainOrSystem:
      patch.approvedDomainOrSystem !== undefined
        ? patch.approvedDomainOrSystem.trim().slice(0, 240)
        : undefined,
    assessmentScope:
      patch.assessmentScope !== undefined ? patch.assessmentScope.trim().slice(0, 2000) : undefined,
    excludedSystems:
      patch.excludedSystems !== undefined ? patch.excludedSystems.trim().slice(0, 1200) : undefined,
    authorizationValidFrom:
      patch.authorizationValidFrom !== undefined
        ? patch.authorizationValidFrom.trim().slice(0, 32)
        : undefined,
    authorizationValidUntil:
      patch.authorizationValidUntil !== undefined
        ? patch.authorizationValidUntil.trim().slice(0, 32)
        : undefined,
    authorizationApproved: nextAuthApproved,
    authorizationReviewedByUid: authJustApproved ? (user?.uid || '').slice(0, 128) : undefined,
    authorizationReviewedByEmail: authJustApproved ? (user?.email || '').slice(0, 160) : undefined,
    authorizationApprovedAt: authJustApproved ? new Date().toISOString() : undefined,
    authorizationDocumentId:
      patch.authorizationDocumentId !== undefined
        ? patch.authorizationDocumentId.trim().slice(0, 128)
        : undefined,
    authorizationDocumentName:
      patch.authorizationDocumentName !== undefined
        ? patch.authorizationDocumentName.trim().slice(0, 180)
        : undefined,
    targetUrl: cleanTargetUrl,
    preferredTimeframe:
      patch.preferredTimeframe !== undefined
        ? patch.preferredTimeframe.trim().slice(0, 120)
        : undefined,
    assignedAdminUid:
      patch.assignedAdminUid !== undefined ? patch.assignedAdminUid.trim().slice(0, 128) : undefined,
    assignedAdminName:
      patch.assignedAdminName !== undefined ? patch.assignedAdminName.trim().slice(0, 120) : undefined,
    internalNotes:
      patch.internalNotes !== undefined ? patch.internalNotes.trim().slice(0, 2500) : undefined,
    completedAt:
      nextStatus === 'Completed' && !current.completedAt
        ? new Date().toISOString()
        : undefined,
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(doc(db, 'cyberServiceRequests', id), updateData);
    if (authJustApproved) {
      await logAudit(
        'approve_cyber_authorization',
        'cyberServiceRequests',
        id,
        `Approved client authorization and scope for cyber request ${referenceId}.`,
      );
    }
    if (statusChanged) {
      await logAudit(
        'update_cyber_request_status',
        'cyberServiceRequests',
        id,
        `Updated cyber request ${referenceId} status from "${current.status}" to "${nextStatus}".`,
      );
    } else if (!authJustApproved) {
      await logAudit(
        'update_cyber_request',
        'cyberServiceRequests',
        id,
        `Updated cyber request ${referenceId} details.`,
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cyberServiceRequests/${id}`);
  }
}

export async function deleteCyberEngagementRequest(id: string, referenceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cyberServiceRequests', id));
    await logAudit(
      'delete_cyber_request',
      'cyberServiceRequests',
      id,
      `Deleted cyber service request ${referenceId}.`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cyberServiceRequests/${id}`);
  }
}

// =========================================================================
// PRIVATE DOCUMENTS SUBCOLLECTION (Admin-Only, Never Public URLs)
// =========================================================================

export async function fetchCyberRequestDocuments(
  requestId: string,
): Promise<CyberRequestDocumentRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'cyberServiceRequests', requestId, 'documents'),
        orderBy('createdAt', 'desc'),
        limit(50),
      ),
    );
    return snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        requestId,
        title: typeof raw.title === 'string' ? raw.title : '',
        fileName: typeof raw.fileName === 'string' ? raw.fileName : '',
        docType: (typeof raw.docType === 'string' ? raw.docType : 'Authorization Document') as CyberDocumentType,
        mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : 'application/octet-stream',
        sizeBytes: typeof raw.sizeBytes === 'number' ? raw.sizeBytes : 0,
        description: typeof raw.description === 'string' ? raw.description : undefined,
        uploadedByUid: typeof raw.uploadedByUid === 'string' ? raw.uploadedByUid : '',
        uploadedByEmail: typeof raw.uploadedByEmail === 'string' ? raw.uploadedByEmail : '',
        createdAt: tsToIso(raw.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `cyberServiceRequests/${requestId}/documents`);
  }
}

export async function fetchCyberRequestDocumentContent(
  requestId: string,
  docId: string,
): Promise<{ fileName: string; mimeType: string; dataBase64: string }> {
  try {
    const snap = await getDoc(doc(db, 'cyberServiceRequests', requestId, 'documents', docId));
    if (!snap.exists()) throw new Error('Document not found.');
    const raw = snap.data() as Record<string, unknown>;
    const dataBase64 = typeof raw.dataBase64 === 'string' ? raw.dataBase64 : '';
    if (!dataBase64) throw new Error('Document content is empty.');
    return {
      fileName: typeof raw.fileName === 'string' ? raw.fileName : 'document',
      mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : 'application/octet-stream',
      dataBase64,
    };
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) throw err;
    handleFirestoreError(err, OperationType.GET, `cyberServiceRequests/${requestId}/documents/${docId}`);
  }
}

export async function uploadCyberRequestDocument(
  requestId: string,
  referenceId: string,
  input: {
    title: string;
    docType: CyberDocumentType;
    description?: string;
    file: File;
    linkAsAuthorizationDoc?: boolean;
  },
): Promise<CyberRequestDocumentRecord> {
  if (input.file.size > MAX_INLINE_DOC_BYTES) {
    throw new Error('Secure inline uploads are limited to 600 KB. Compress the PDF/document before uploading.');
  }
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to upload documents.');

  const docId = makeShortId('cdoc');
  const dataBase64 = await fileToBase64(input.file);
  const cleanTitle = input.title.trim().slice(0, 160);
  const cleanFileName = input.file.name.slice(0, 180);

  try {
    await setDoc(
      doc(db, 'cyberServiceRequests', requestId, 'documents', docId),
      cleanOptional({
        id: docId,
        requestId,
        title: cleanTitle,
        fileName: cleanFileName,
        docType: input.docType,
        mimeType: (input.file.type || 'application/octet-stream').slice(0, 120),
        sizeBytes: input.file.size,
        dataBase64,
        description: input.description?.trim().slice(0, 600) || undefined,
        uploadedByUid: user.uid.slice(0, 128),
        uploadedByEmail: (user.email || '').slice(0, 160),
        createdAt: serverTimestamp(),
      }),
    );

    if (input.linkAsAuthorizationDoc) {
      await updateDoc(doc(db, 'cyberServiceRequests', requestId), {
        authorizationDocumentId: docId,
        authorizationDocumentName: cleanFileName,
        updatedAt: serverTimestamp(),
      });
    }

    await logAudit(
      'upload_cyber_document',
      'cyberServiceRequests',
      requestId,
      `Uploaded confidential "${input.docType}" (${cleanTitle}) to cyber request ${referenceId}.`,
    );

    return {
      id: docId,
      requestId,
      title: cleanTitle,
      fileName: cleanFileName,
      docType: input.docType,
      mimeType: input.file.type || 'application/octet-stream',
      sizeBytes: input.file.size,
      description: input.description?.trim() || undefined,
      uploadedByUid: user.uid,
      uploadedByEmail: user.email || '',
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `cyberServiceRequests/${requestId}/documents/${docId}`);
  }
}

export async function deleteCyberRequestDocument(
  requestId: string,
  referenceId: string,
  docId: string,
  title: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cyberServiceRequests', requestId, 'documents', docId));
    await logAudit(
      'delete_cyber_document',
      'cyberServiceRequests',
      requestId,
      `Removed document "${title}" from cyber request ${referenceId}.`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cyberServiceRequests/${requestId}/documents/${docId}`);
  }
}

// =========================================================================
// INTEGRATIONS: QUOTATIONS, PROJECTS, CUSTOMERS & FILES/DELIVERABLES
// =========================================================================

export async function createQuoteFromCyberRequest(
  req: CyberEngagementRequestRecord,
  options: {
    lineItems: SelectedServiceLine[];
    taxRatePct: number;
    validityDays: number;
    scopeAndExclusions: string;
    estimatedDelivery?: string;
    status?: QuoteStatus;
  },
): Promise<string> {
  const validItems: SelectedServiceLine[] = options.lineItems
    .map((li) => {
      const quantity = Math.max(1, Math.round(Number(li.quantity) || 1));
      const unitPriceKes = Math.max(0, Math.round(Number(li.unitPriceKes) || 0));
      return {
        serviceId: li.serviceId,
        title: li.title.trim().slice(0, 140),
        unitLabel: (li.unitLabel || 'Engagement').trim().slice(0, 60),
        quantity,
        unitPriceKes,
        lineAmountKes: quantity * unitPriceKes,
      };
    })
    .filter((li) => li.title.length >= 2);

  if (validItems.length === 0) {
    throw new Error('Add at least one valid quotation line item.');
  }

  const subtotalKes = validItems.reduce((sum, li) => sum + li.lineAmountKes, 0);
  const taxRatePct = Math.max(0, Math.min(35, Number(options.taxRatePct) || 0));
  const taxAmountKes = Math.round((subtotalKes * taxRatePct) / 100);
  const referenceId = makeReferenceId('GD');
  const nextStatus: QuoteStatus = options.status || 'Quote Prepared';

  const quoteId = await createAdminQuoteRecord({
    referenceId,
    fullName: req.clientName,
    organisation: req.organisation,
    email: req.clientEmail,
    phone: req.clientPhone,
    projectTitle: `${req.serviceTitle} (${req.referenceId})`.slice(0, 160),
    projectType: req.serviceCategory || 'Cybersecurity Services',
    description: `${req.needsDescription}\n\n--- Scope & Exclusions ---\n${options.scopeAndExclusions.trim()}${
      options.estimatedDelivery ? `\nEstimated Delivery: ${options.estimatedDelivery.trim()}` : ''
    }`.slice(0, 3000),
    preferredContact: 'Email',
    referenceLink: req.targetUrl,
    additionalNotes: `Created from Cyber Service Request ${req.referenceId}.`.slice(0, 1200),
    selectedServices: validItems,
    subtotalKes,
    taxRatePct,
    taxAmountKes,
    totalKes: subtotalKes + taxAmountKes,
    validityDays: Math.max(1, Math.min(180, Math.round(Number(options.validityDays) || 30))),
    status: nextStatus,
    sentAt: nextStatus === 'Sent to Customer' ? new Date().toISOString() : undefined,
    privacyAccepted: true,
  });

  await updateDoc(doc(db, 'cyberServiceRequests', req.id), {
    linkedQuoteId: quoteId,
    status: nextStatus === 'Sent to Customer' ? 'Quotation Sent' : 'Quotation Required',
    updatedAt: serverTimestamp(),
  });

  await logAudit(
    'create_cyber_quote',
    'cyberServiceRequests',
    req.id,
    `Created quotation ${quoteId} from cyber service request ${req.referenceId}.`,
  );

  return quoteId;
}

export async function convertCyberRequestToProject(
  req: CyberEngagementRequestRecord,
  existingClients: ClientRecord[],
  options: {
    expectedCompletionDate?: string;
    startDate?: string;
    existingClientsComplete?: boolean;
  },
): Promise<{ project: PortalProjectRecord; accessUrl: string; clientId: string }> {
  if (req.requiresAuthorization && (!req.authorizationApproved || !(req.assessmentScope || '').trim())) {
    throw new Error(
      'Authorization and assessment scope must be approved before converting this request into an active project.',
    );
  }
  if (req.linkedProjectId) {
    throw new Error(`This request is already linked to project ${req.linkedProjectId}.`);
  }

  // Verify against the full customer list when caller only holds a partial page — never duplicate!
  let pool = existingClients;
  if (!options.existingClientsComplete) {
    const lookup = await fetchAllClientsForLookupDetailed();
    if (!lookup.isComplete && !lookup.forbidden) {
      throw new Error(
        lookup.error ||
          'Could not verify all existing customer records before converting this request. Retry when your connection is stable.',
      );
    }
    if (!lookup.forbidden) {
      pool = lookup.clients;
    }
  }

  const matchedById = req.clientId ? pool.find((c) => c.id === req.clientId) : undefined;
  const matchedDup = findDuplicateClient(pool, {
    email: req.clientEmail,
    phone: req.clientPhone,
  });
  let client = matchedById || matchedDup?.client;

  if (!client) {
    try {
      client = await createClientRecord({
        fullName: req.clientName,
        businessName: req.organisation,
        email: req.clientEmail,
        phone: req.clientPhone,
        notes: `Created via Cyber Service Request ${req.referenceId}.`,
      });
    } catch (err) {
      const permMsg = formatCustomerCreationPermissionError(err, 'cyber service conversion');
      if (permMsg) throw new Error(permMsg);
      throw err;
    }
  }

  const descriptionParts = [
    req.needsDescription,
    req.approvedDomainOrSystem ? `Approved Domain / System: ${req.approvedDomainOrSystem}` : '',
    req.assessmentScope ? `Agreed Scope:\n${req.assessmentScope}` : '',
    req.excludedSystems ? `Excluded Systems:\n${req.excludedSystems}` : '',
    req.assignedAdminName ? `Assigned Administrator: ${req.assignedAdminName}` : '',
  ].filter(Boolean);

  const created = await createPortalProject({
    clientId: client.id,
    clientName: client.fullName,
    businessName: client.businessName,
    clientEmail: client.email,
    title: `${req.serviceTitle} (${req.referenceId})`.slice(0, 160),
    serviceCategory: req.serviceCategory || 'Cybersecurity Services',
    description: descriptionParts.join('\n\n').slice(0, 3000),
    startDate: options.startDate,
    expectedCompletionDate: options.expectedCompletionDate,
    status: 'Confirmed',
    progressPct: 10,
    sourceQuoteId: req.linkedQuoteId,
  });

  await updateDoc(doc(db, 'cyberServiceRequests', req.id), {
    clientId: client.id,
    linkedProjectId: created.project.id,
    status: req.status === 'Approved' ? 'In Progress' : req.status,
    updatedAt: serverTimestamp(),
  });

  await logAudit(
    'convert_cyber_request_to_project',
    'cyberServiceRequests',
    req.id,
    `Converted cyber service request ${req.referenceId} into project ${created.project.projectRef} (${created.project.id}).`,
  );

  return {
    project: created.project,
    accessUrl: created.accessUrl,
    clientId: client.id,
  };
}

export async function attachFileToLinkedProjectDeliverables(
  project: PortalProjectRecord,
  input: {
    title: string;
    docType: CyberDocumentType;
    description?: string;
    file: File;
    approvedForClient: boolean;
  },
): Promise<void> {
  if (!project.currentSpaceHash) {
    throw new Error('Linked project has no active client portal space.');
  }
  const category =
    input.docType === 'Completion Document' || input.docType === 'Security Review Report'
      ? 'Final Deliverables'
      : 'Documents';
  await uploadPortalFile(project.currentSpaceHash, {
    title: input.title,
    category,
    description: input.description,
    approvedForClient: input.approvedForClient,
    file: input.file,
  });
}
