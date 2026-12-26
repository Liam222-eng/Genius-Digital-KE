import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CATEGORY_DESCRIPTIONS } from '../data/defaults';
import type {
  PortalProjectRecord,
  QuoteRecord,
  ServiceCategoryRecord,
  ServiceItem,
  ServicePublicationStatus,
} from '../types/models';
import { SERVICE_CATEGORIES } from '../types/models';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isValidSafeUrl, slugifyId } from './format';
import { logAudit } from './repository';

function tsToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

export function getEffectiveServiceStatus(svc: ServiceItem): ServicePublicationStatus {
  if (svc.publicationStatus) return svc.publicationStatus;
  if (svc.archived) return 'archived';
  if (svc.active) return 'published';
  return 'unpublished';
}

export function buildDefaultServiceCategories(): ServiceCategoryRecord[] {
  return SERVICE_CATEGORIES.map((name, idx) => ({
    id: slugifyId(name).slice(0, 64),
    name,
    slug: slugifyId(name).slice(0, 80),
    description: CATEGORY_DESCRIPTIONS[name] || '',
    imageUrl: '',
    sortOrder: idx + 1,
    published: true,
    archived: false,
  }));
}

export async function fetchPublicServiceCategories(): Promise<ServiceCategoryRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'serviceCategories'),
        where('published', '==', true),
        where('archived', '==', false),
        limit(60),
      ),
    );
    if (snap.empty) return [];
    return snap.docs
      .map((d) => ({
        ...(d.data() as ServiceCategoryRecord),
        id: d.id,
        updatedAt: tsToIso(d.data().updatedAt),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (err) {
    console.warn('Service categories fetch skipped or initializing:', err);
    return [];
  }
}

export async function fetchAdminServiceCategories(): Promise<ServiceCategoryRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'serviceCategories'), limit(100)));
    return snap.docs
      .map((d) => ({
        ...(d.data() as ServiceCategoryRecord),
        id: d.id,
        updatedAt: tsToIso(d.data().updatedAt),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (err) {
    return handleFirestoreError(err, OperationType.LIST, 'serviceCategories');
  }
}

export async function initializeDefaultServiceCategories(
  existing: ServiceCategoryRecord[],
): Promise<number> {
  const existingSlugs = new Set(existing.map((c) => c.slug.toLowerCase()));
  const existingNames = new Set(existing.map((c) => c.name.trim().toLowerCase()));
  const defaults = buildDefaultServiceCategories().filter(
    (d) => !existingSlugs.has(d.slug.toLowerCase()) && !existingNames.has(d.name.trim().toLowerCase()),
  );
  if (defaults.length === 0) return 0;

  const batch = writeBatch(db);
  for (const cat of defaults) {
    batch.set(doc(db, 'serviceCategories', cat.id), {
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      imageUrl: '',
      sortOrder: cat.sortOrder,
      published: true,
      archived: false,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  await logAudit(
    'init_service_categories',
    'serviceCategory',
    'defaults',
    `Initialized ${defaults.length} official service categories.`,
  );
  return defaults.length;
}

export async function saveServiceCategory(
  category: ServiceCategoryRecord,
  isNew: boolean,
  existingList: ServiceCategoryRecord[],
): Promise<ServiceCategoryRecord> {
  const name = category.name.trim().slice(0, 80);
  if (name.length < 2) {
    throw new Error('Category name must be at least 2 characters.');
  }
  const slug = slugifyId(category.slug.trim() || name).slice(0, 80);
  if (slug.length < 2) {
    throw new Error('Category slug must be at least 2 characters.');
  }

  const duplicateName = existingList.find(
    (c) => c.id !== category.id && c.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicateName) {
    throw new Error(`A category named "${name}" already exists.`);
  }
  const duplicateSlug = existingList.find(
    (c) => c.id !== category.id && c.slug.trim().toLowerCase() === slug.toLowerCase(),
  );
  if (duplicateSlug) {
    throw new Error(`A category with slug "${slug}" already exists.`);
  }

  const imageUrl = (category.imageUrl || '').trim();
  if (imageUrl && (!isValidSafeUrl(imageUrl) || imageUrl.length > 1000)) {
    throw new Error('Category image URL must start with https://, http://, or / (max 1000 chars).');
  }
  if (imageUrl.startsWith('data:')) {
    throw new Error('Category image cannot store inline base64 data. Use Media Library or an HTTPS URL.');
  }

  const id = isNew ? slug : category.id;
  const archived = Boolean(category.archived);
  const published = archived ? false : Boolean(category.published);

  const payload = {
    id,
    name,
    slug,
    description: category.description.trim().slice(0, 500),
    imageUrl,
    sortOrder: Math.max(0, Math.min(500, Math.round(Number(category.sortOrder) || 0))),
    published,
    archived,
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'serviceCategories', id), payload);
  await logAudit(
    isNew ? 'create_service_category' : 'update_service_category',
    'serviceCategory',
    id,
    `${isNew ? 'Created' : 'Updated'} service category "${name}" (${archived ? 'Archived' : published ? 'Published' : 'Unpublished'}).`,
  );

  return {
    ...category,
    id,
    name,
    slug,
    imageUrl,
    published,
    archived,
  };
}

export async function deleteServiceCategory(
  category: ServiceCategoryRecord,
  servicesInCategoryCount: number,
): Promise<void> {
  if (servicesInCategoryCount > 0) {
    throw new Error(
      `Cannot delete "${category.name}" while ${servicesInCategoryCount} service(s) belong to it. Reassign those services first or archive this category.`,
    );
  }
  await deleteDoc(doc(db, 'serviceCategories', category.id));
  await logAudit(
    'delete_service_category',
    'serviceCategory',
    category.id,
    `Deleted unused service category "${category.name}".`,
  );
}

export async function reassignServicesCategory(
  servicesToMove: ServiceItem[],
  newCategoryName: string,
): Promise<number> {
  if (servicesToMove.length === 0) return 0;
  const cleanCat = newCategoryName.trim().slice(0, 80);
  if (cleanCat.length < 2) throw new Error('Target category name is required.');

  const batch = writeBatch(db);
  for (const svc of servicesToMove) {
    batch.update(doc(db, 'services', svc.id), {
      category: cleanCat,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  await logAudit(
    'reassign_services_category',
    'service',
    cleanCat,
    `Moved ${servicesToMove.length} service(s) to category "${cleanCat}".`,
  );
  return servicesToMove.length;
}

export async function bulkUpdateServices(
  servicesToUpdate: ServiceItem[],
  action:
    | { type: 'status'; status: ServicePublicationStatus }
    | { type: 'category'; category: string }
    | { type: 'featured'; featured: boolean },
): Promise<number> {
  if (servicesToUpdate.length === 0) return 0;
  const batch = writeBatch(db);
  let summary = '';

  for (const svc of servicesToUpdate) {
    const ref = doc(db, 'services', svc.id);
    if (action.type === 'status') {
      const archived = action.status === 'archived';
      const active = action.status === 'published';
      batch.update(ref, {
        publicationStatus: action.status,
        active,
        archived,
        featuredOnHome: active ? Boolean(svc.featuredOnHome) : false,
        updatedAt: serverTimestamp(),
      });
      summary = `Bulk set status "${action.status}" on ${servicesToUpdate.length} service(s).`;
    } else if (action.type === 'category') {
      const cleanCat = action.category.trim().slice(0, 80);
      batch.update(ref, { category: cleanCat, updatedAt: serverTimestamp() });
      summary = `Bulk changed category to "${cleanCat}" for ${servicesToUpdate.length} service(s).`;
    } else {
      const canFeature = svc.active && !svc.archived;
      batch.update(ref, {
        featuredOnHome: action.featured && canFeature,
        updatedAt: serverTimestamp(),
      });
      summary = `Bulk ${action.featured ? 'featured' : 'unfeatured'} ${servicesToUpdate.length} service(s).`;
    }
  }

  await batch.commit();
  await logAudit('bulk_update_services', 'service', 'bulk', summary);
  return servicesToUpdate.length;
}

export function findServiceReferences(
  service: ServiceItem,
  quotes: QuoteRecord[],
  projects: PortalProjectRecord[],
): { quoteCount: number; projectCount: number; sampleRefs: string[] } {
  const matchingQuotes = quotes.filter((q) =>
    (q.selectedServices || []).some(
      (line) => line.serviceId === service.id || line.title.trim().toLowerCase() === service.title.trim().toLowerCase(),
    ),
  );
  const matchingQuoteIds = new Set(matchingQuotes.map((q) => q.id));
  const matchingProjects = projects.filter(
    (p) => (p.sourceQuoteId && matchingQuoteIds.has(p.sourceQuoteId)),
  );
  const sampleRefs = [
    ...matchingQuotes.slice(0, 3).map((q) => q.referenceId),
    ...matchingProjects.slice(0, 2).map((p) => p.projectRef),
  ];
  return {
    quoteCount: matchingQuotes.length,
    projectCount: matchingProjects.length,
    sampleRefs,
  };
}
