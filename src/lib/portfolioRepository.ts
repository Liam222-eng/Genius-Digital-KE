import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  SUGGESTED_PORTFOLIO_CATEGORIES,
  type HomepageConfigRecord,
  type PortfolioCategoryRecord,
  type PortfolioGalleryItem,
  type PortfolioItem,
  type PortfolioPublicationStatus,
} from '../types/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { isValidSafeUrl, slugifyId } from './format';
import { logAudit } from './repository';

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

export function getEffectivePortfolioStatus(item: PortfolioItem): PortfolioPublicationStatus {
  if (item.publicationStatus) return item.publicationStatus;
  return item.active ? 'published' : 'unpublished';
}

export function isPortfolioPubliclyVisible(item: PortfolioItem): boolean {
  return Boolean(item.active) && getEffectivePortfolioStatus(item) === 'published';
}

export function getProjectDisplayImage(item: PortfolioItem): string {
  return item.thumbnailUrl?.trim() || item.coverImageUrl?.trim() || item.galleryUrls?.[0]?.trim() || '';
}

export function getProjectGallery(item: PortfolioItem): PortfolioGalleryItem[] {
  if (item.galleryItems && item.galleryItems.length > 0) {
    const clean = item.galleryItems
      .filter((g) => Boolean(g && typeof g.url === 'string' && g.url.trim()))
      .map((g) => ({
        url: g.url.trim(),
        ...(g.mediaId?.trim() ? { mediaId: g.mediaId.trim().slice(0, 128) } : {}),
        ...(g.altText?.trim() ? { altText: g.altText.trim().slice(0, 200) } : {}),
      }));
    if (clean.length > 0) return clean;
  }
  if (item.galleryUrls && item.galleryUrls.length > 0) {
    return item.galleryUrls
      .filter((u) => Boolean(u && u.trim()))
      .map((u) => ({ url: u.trim() }));
  }
  if (item.coverImageUrl?.trim()) {
    return [{ url: item.coverImageUrl.trim(), ...(item.mainMediaId ? { mediaId: item.mainMediaId } : {}) }];
  }
  return [];
}

export function validateProjectExternalUrl(raw: string | undefined, label: string, maxLen = 500): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.length > maxLen) {
    throw new Error(`${label} must be ${maxLen} characters or fewer.`);
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error(`${label} must start with https:// or http://.`);
  }
  if (!isValidSafeUrl(trimmed)) {
    throw new Error(`${label} is not a valid URL.`);
  }
  return trimmed;
}

function validateOptionalMediaUrl(raw: string | undefined, label: string, maxLen = 1000): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.length > maxLen) {
    throw new Error(`${label} must be ${maxLen} characters or fewer.`);
  }
  if (!isValidSafeUrl(trimmed)) {
    throw new Error(`${label} must be a valid https://, http://, or relative URL.`);
  }
  return trimmed;
}

export function sanitizeSlug(raw: string): string {
  const clean = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return clean;
}

export function makeUniqueSlug(baseText: string, existingSlugs: Set<string>): string {
  const base = sanitizeSlug(baseText) || `project-${Date.now()}`;
  if (!existingSlugs.has(base)) return base;
  let counter = 2;
  while (counter < 1000) {
    const suffix = `-${counter}`;
    const candidate = `${base.slice(0, 120 - suffix.length)}${suffix}`;
    if (!existingSlugs.has(candidate)) return candidate;
    counter += 1;
  }
  return `${base.slice(0, 100)}-${Date.now()}`;
}

export function buildDuplicatePortfolioDraft(
  source: PortfolioItem,
  existingItems: PortfolioItem[],
  createdByEmail?: string,
): PortfolioItem {
  const existingSlugs = new Set(
    existingItems
      .map((p) => (p.slug || sanitizeSlug(p.title)).toLowerCase())
      .filter(Boolean),
  );
  const existingIds = new Set(existingItems.map((p) => p.id));
  const baseTitle = `${source.title} (Copy)`.slice(0, 140);
  let newId = `project-${Date.now()}`;
  while (existingIds.has(newId)) {
    newId = `project-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
  }
  const slug = makeUniqueSlug(`${source.slug || source.title}-copy`, existingSlugs);
  const maxSort = existingItems.reduce((m, p) => Math.max(m, p.sortOrder || 0), 0);

  return {
    ...source,
    id: newId,
    title: baseTitle,
    slug,
    galleryUrls: [...(source.galleryUrls || [])],
    galleryItems: source.galleryItems ? source.galleryItems.map((g) => ({ ...g })) : undefined,
    servicesProvided: source.servicesProvided ? [...source.servicesProvided] : undefined,
    technologiesUsed: source.technologiesUsed ? [...source.technologiesUsed] : undefined,
    featured: false,
    featuredOrder: undefined,
    publicationStatus: 'draft',
    active: false,
    sortOrder: Math.min(1000, maxSort + 1),
    createdBy: createdByEmail || auth.currentUser?.email || source.createdBy || '',
    createdAt: undefined,
    updatedAt: undefined,
  };
}

function cleanStringArray(arr: string[] | undefined, maxItems: number, maxLen = 80): string[] {
  if (!arr) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const clean = item.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

// --- Portfolio Categories ---

const DEFAULT_CATEGORY_DESCRIPTIONS: Record<string, string> = {
  'Website Design': 'Visual layouts, landing pages, and responsive web design systems.',
  'Web Development': 'Full-stack business websites, web applications, and custom portals.',
  'Software Development': 'Custom software systems, workflow tools, and API integrations.',
  'UI/UX Design': 'Wireframes, user flows, prototypes, and interface design studies.',
  'Graphic Design': 'Posters, flyers, brochures, social media kits, and print collateral.',
  'Branding & Identity': 'Logos, brand systems, stationery, and visual guidelines.',
  'Digital Marketing': 'Campaign creatives, SEO structure, and digital growth assets.',
  'Data Analysis': 'Dashboards, reporting templates, and analytics solutions.',
  Other: 'Additional approved showcases across digital disciplines.',
};

export function buildDefaultPortfolioCategories(): PortfolioCategoryRecord[] {
  return SUGGESTED_PORTFOLIO_CATEGORIES.map((name, idx) => ({
    id: slugifyId(name).slice(0, 64),
    name,
    slug: slugifyId(name).slice(0, 80),
    description: DEFAULT_CATEGORY_DESCRIPTIONS[name] || '',
    sortOrder: idx + 1,
    active: true,
    archived: false,
  }));
}

export async function fetchPublicPortfolioCategories(): Promise<PortfolioCategoryRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'portfolioCategories'),
        where('active', '==', true),
        where('archived', '==', false),
        limit(80),
      ),
    );
    if (snap.empty) return [];
    return snap.docs
      .map((d) => ({
        ...(d.data() as PortfolioCategoryRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
        updatedAt: tsToIso(d.data().updatedAt),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  } catch (err) {
    console.warn('Portfolio categories fetch skipped or initializing:', err);
    return [];
  }
}

export async function fetchAdminPortfolioCategories(): Promise<PortfolioCategoryRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'portfolioCategories'), limit(120)));
    return snap.docs
      .map((d) => ({
        ...(d.data() as PortfolioCategoryRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
        updatedAt: tsToIso(d.data().updatedAt),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  } catch (err) {
    return handleFirestoreError(err, OperationType.LIST, 'portfolioCategories');
  }
}

export async function initializeSuggestedPortfolioCategories(
  existing: PortfolioCategoryRecord[],
): Promise<number> {
  const existingSlugs = new Set(existing.map((c) => c.slug.toLowerCase()));
  const existingNames = new Set(existing.map((c) => c.name.trim().toLowerCase()));
  const missing = buildDefaultPortfolioCategories().filter(
    (d) =>
      !existingSlugs.has(d.slug.toLowerCase()) &&
      !existingNames.has(d.name.trim().toLowerCase()),
  );
  if (missing.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    missing.forEach((cat, idx) => {
      batch.set(doc(db, 'portfolioCategories', cat.id), {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        sortOrder: existing.length + idx + 1,
        active: true,
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    await logAudit(
      'init_portfolio_categories',
      'portfolioCategory',
      'defaults',
      `Initialized ${missing.length} suggested portfolio categories.`,
    );
    return missing.length;
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, 'portfolioCategories');
  }
}

export async function savePortfolioCategory(
  cat: PortfolioCategoryRecord,
  isNew: boolean,
  options?: {
    previousName?: string;
    allProjects?: PortfolioItem[];
    existingCategories?: PortfolioCategoryRecord[];
  },
): Promise<number> {
  const name = cat.name.trim().slice(0, 80);
  if (name.length < 2) throw new Error('Category name must be at least 2 characters.');
  const slug = sanitizeSlug(cat.slug || name).slice(0, 80);
  if (slug.length < 2) throw new Error('Category slug must be at least 2 characters.');

  if (options?.existingCategories) {
    const duplicate = options.existingCategories.find(
      (c) =>
        c.id !== cat.id &&
        (c.name.trim().toLowerCase() === name.toLowerCase() || c.slug.toLowerCase() === slug.toLowerCase()),
    );
    if (duplicate) {
      throw new Error(`A portfolio category named "${name}" already exists.`);
    }
  }

  try {
    const docId = isNew ? slug.slice(0, 64) : cat.id;
    const payload = cleanOptional({
      id: docId,
      name,
      slug,
      description: cat.description.trim().slice(0, 400),
      sortOrder: Math.max(0, Math.min(500, Math.round(Number(cat.sortOrder) || 0))),
      active: Boolean(cat.active),
      archived: Boolean(cat.archived),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
      updatedAt: serverTimestamp(),
    });

    if (isNew) {
      await setDoc(doc(db, 'portfolioCategories', docId), payload);
    } else {
      await updateDoc(doc(db, 'portfolioCategories', docId), {
        name: payload.name,
        slug: payload.slug,
        description: payload.description,
        sortOrder: payload.sortOrder,
        active: payload.active,
        archived: payload.archived,
        updatedAt: serverTimestamp(),
      });
    }

    // Safely cascade rename to assigned projects without changing IDs or URLs
    let renamedCount = 0;
    const prevName = options?.previousName?.trim();
    if (!isNew && prevName && prevName !== name && options?.allProjects?.length) {
      const affected = options.allProjects.filter(
        (p) => p.categoryId === docId || p.category.trim().toLowerCase() === prevName.toLowerCase(),
      );
      if (affected.length > 0) {
        const batch = writeBatch(db);
        for (const p of affected) {
          batch.update(doc(db, 'portfolio', p.id), {
            category: name,
            categoryId: docId,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        renamedCount = affected.length;
      }
    }

    await logAudit(
      isNew ? 'create_portfolio_category' : 'update_portfolio_category',
      'portfolioCategory',
      docId,
      `${isNew ? 'Created' : 'Updated'} portfolio category "${name}"${renamedCount > 0 ? ` (updated ${renamedCount} project(s))` : ''}.`,
    );
    return renamedCount;
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, `portfolioCategories/${cat.id}`);
  }
}

export async function deletePortfolioCategorySafely(
  cat: PortfolioCategoryRecord,
  allProjects: PortfolioItem[],
): Promise<void> {
  const inUse = allProjects.filter(
    (p) => p.categoryId === cat.id || p.category.trim().toLowerCase() === cat.name.trim().toLowerCase(),
  );
  if (inUse.length > 0) {
    throw new Error(
      `Cannot delete "${cat.name}" because ${inUse.length} project(s) still use it. Reassign those projects first.`,
    );
  }
  try {
    await deleteDoc(doc(db, 'portfolioCategories', cat.id));
    await logAudit(
      'delete_portfolio_category',
      'portfolioCategory',
      cat.id,
      `Deleted unused portfolio category "${cat.name}".`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `portfolioCategories/${cat.id}`);
  }
}

// --- Portfolio Projects CRUD ---

export async function savePortfolioProject(
  item: PortfolioItem,
  isNew: boolean,
  options?: {
    existingItems?: PortfolioItem[];
    actorEmail?: string;
  },
): Promise<PortfolioItem> {
  const title = item.title.trim().slice(0, 140);
  if (title.length < 2) throw new Error('Project title must be at least 2 characters.');
  const category = item.category.trim().slice(0, 80);
  if (category.length < 2) throw new Error('Select a project category.');

  const existingSlugs = new Set(
    (options?.existingItems || [])
      .filter((p) => p.id !== item.id)
      .map((p) => (p.slug || sanitizeSlug(p.title)).toLowerCase())
      .filter(Boolean),
  );
  const desiredSlug = sanitizeSlug(item.slug || title);
  const slug =
    desiredSlug.length >= 2 && !existingSlugs.has(desiredSlug)
      ? desiredSlug
      : makeUniqueSlug(desiredSlug || title, existingSlugs);

  const cleanCover = validateOptionalMediaUrl(item.coverImageUrl, 'Main featured image URL', 1000) || '';
  const cleanThumb = validateOptionalMediaUrl(item.thumbnailUrl, 'Thumbnail image URL', 1000);
  const cleanVideo = validateOptionalMediaUrl(item.videoUrl, 'Video URL', 500);
  const cleanDoc = validateOptionalMediaUrl(item.documentUrl, 'Document URL', 1000);
  const cleanLiveUrl = validateProjectExternalUrl(item.liveUrl, 'Live website URL', 500);
  const cleanExternalUrl = validateProjectExternalUrl(item.externalUrl, 'External project URL', 500);
  const cleanCaseStudyUrl = validateProjectExternalUrl(item.caseStudyUrl, 'Case study URL', 500);

  const normalizedGalleryItems: PortfolioGalleryItem[] = [];
  const rawGalleryItems: PortfolioGalleryItem[] =
    item.galleryItems && item.galleryItems.length > 0
      ? item.galleryItems
      : (item.galleryUrls || []).map((u) => ({ url: u }));

  for (const g of rawGalleryItems) {
    const cleanUrl = validateOptionalMediaUrl(g.url, 'Gallery image URL', 1000);
    if (!cleanUrl) continue;
    normalizedGalleryItems.push(
      cleanOptional({
        url: cleanUrl,
        mediaId: g.mediaId?.trim().slice(0, 128) || undefined,
        altText: g.altText?.trim().slice(0, 200) || undefined,
      }) as unknown as PortfolioGalleryItem,
    );
    if (normalizedGalleryItems.length >= 12) break;
  }

  const galleryUrls = normalizedGalleryItems.map((g) => g.url);
  const status: PortfolioPublicationStatus = getEffectivePortfolioStatus(item);
  // Strict invariant enforced by firestore.rules: non-published items always have active = false
  const active = status === 'published';

  const servicesProvided = cleanStringArray(item.servicesProvided, 12, 80);
  const technologiesUsed = cleanStringArray(item.technologiesUsed, 16, 60);

  const payload = cleanOptional({
    id: item.id,
    title,
    slug,
    category,
    categoryId: item.categoryId?.trim().slice(0, 128) || undefined,
    projectType: item.projectType?.trim().slice(0, 80) || undefined,
    clientName: item.clientName?.trim().slice(0, 120) || undefined,
    completionDate: item.completionDate?.trim().slice(0, 32) || undefined,
    summary: item.summary.trim().slice(0, 360),
    description: item.description.trim().slice(0, 4000),
    coverImageUrl: cleanCover,
    mainMediaId: item.mainMediaId?.trim().slice(0, 128) || undefined,
    thumbnailUrl: cleanThumb,
    thumbnailMediaId: item.thumbnailMediaId?.trim().slice(0, 128) || undefined,
    galleryUrls,
    galleryItems: normalizedGalleryItems.length > 0 ? normalizedGalleryItems : undefined,
    videoUrl: cleanVideo,
    documentUrl: cleanDoc,
    documentLabel: item.documentLabel?.trim().slice(0, 120) || undefined,
    deliverablesLabel: item.deliverablesLabel?.trim().slice(0, 200) || undefined,
    servicesProvided: servicesProvided.length > 0 ? servicesProvided : undefined,
    technologiesUsed: technologiesUsed.length > 0 ? technologiesUsed : undefined,
    objectives: item.objectives?.trim().slice(0, 2000) || undefined,
    challenges: item.challenges?.trim().slice(0, 2000) || undefined,
    solution: item.solution?.trim().slice(0, 2000) || undefined,
    results: item.results?.trim().slice(0, 2000) || undefined,
    liveUrl: cleanLiveUrl,
    externalUrl: cleanExternalUrl,
    caseStudyUrl: cleanCaseStudyUrl,
    featured: Boolean(item.featured),
    featuredOrder:
      item.featuredOrder !== undefined
        ? Math.max(0, Math.min(1000, Math.round(Number(item.featuredOrder) || 0)))
        : undefined,
    publicationStatus: status,
    createdBy: (isNew ? options?.actorEmail || auth.currentUser?.email : item.createdBy)
      ?.trim()
      .slice(0, 160) || undefined,
    isSample: Boolean(item.isSample),
    sortOrder: Math.max(0, Math.min(1000, Math.round(Number(item.sortOrder) || 0))),
    active,
    ...(isNew ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'portfolio', item.id), payload);
    await logAudit(
      isNew ? 'create_portfolio' : 'update_portfolio',
      'portfolio',
      item.id,
      `${isNew ? 'Created' : 'Updated'} portfolio project "${title}" (${status}).`,
    );
    return {
      ...item,
      title,
      slug,
      category,
      coverImageUrl: cleanCover,
      thumbnailUrl: cleanThumb,
      galleryUrls,
      galleryItems: normalizedGalleryItems,
      servicesProvided,
      technologiesUsed,
      liveUrl: cleanLiveUrl,
      externalUrl: cleanExternalUrl,
      caseStudyUrl: cleanCaseStudyUrl,
      videoUrl: cleanVideo,
      documentUrl: cleanDoc,
      publicationStatus: status,
      active,
    };
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, `portfolio/${item.id}`);
  }
}

export async function setPortfolioProjectStatus(
  item: PortfolioItem,
  status: PortfolioPublicationStatus,
): Promise<void> {
  const active = status === 'published';
  try {
    await updateDoc(doc(db, 'portfolio', item.id), {
      publicationStatus: status,
      active,
      ...(status === 'archived' ? { featured: false } : {}),
      updatedAt: serverTimestamp(),
    });
    await logAudit(
      `portfolio_status_${status}`,
      'portfolio',
      item.id,
      `Set portfolio project "${item.title}" status to ${status}.`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portfolio/${item.id}`);
  }
}

export async function togglePortfolioFeatured(
  item: PortfolioItem,
  featured: boolean,
  featuredOrder?: number,
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'portfolio', item.id),
      cleanOptional({
        featured,
        featuredOrder:
          featured && featuredOrder !== undefined
            ? Math.max(0, Math.min(1000, Math.round(featuredOrder)))
            : item.featuredOrder,
        updatedAt: serverTimestamp(),
      }),
    );
    await logAudit(
      featured ? 'feature_portfolio' : 'unfeature_portfolio',
      'portfolio',
      item.id,
      `${featured ? 'Featured' : 'Unfeatured'} portfolio project "${item.title}".`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `portfolio/${item.id}`);
  }
}

export async function reorderFeaturedPortfolioProjects(orderedIds: string[]): Promise<void> {
  if (orderedIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    orderedIds.forEach((id, idx) => {
      batch.update(doc(db, 'portfolio', id), {
        featured: true,
        featuredOrder: idx + 1,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    await logAudit(
      'reorder_featured_portfolio',
      'portfolio',
      'featured-order',
      `Updated featured order for ${orderedIds.length} portfolio project(s).`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'portfolio');
  }
}

export async function deletePortfolioProject(item: PortfolioItem): Promise<void> {
  try {
    await deleteDoc(doc(db, 'portfolio', item.id));
    await logAudit(
      'delete_portfolio',
      'portfolio',
      item.id,
      `Deleted portfolio project "${item.title}".`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `portfolio/${item.id}`);
  }
}

/**
 * Syncs selected featured project IDs and maxCount directly into Homepage CMS draft config
 * so featured showcase uses live portfolio records without creating duplicate entries.
 */
export async function syncFeaturedProjectsToHomepageDraft(
  featuredIds: string[],
  maxCount: number,
): Promise<boolean> {
  try {
    const draftRef = doc(db, 'homepageConfigs', 'draft');
    const draftSnap = await getDoc(draftRef);
    const targetRef = draftSnap.exists() ? draftRef : doc(db, 'homepageConfigs', 'published');
    const snap = draftSnap.exists() ? draftSnap : await getDoc(targetRef);
    if (!snap.exists()) return false;

    const existing = snap.data() as HomepageConfigRecord;
    const boundedIds = Array.from(new Set(featuredIds.filter(Boolean))).slice(0, 8);
    const boundedMax = Math.max(2, Math.min(8, Math.round(maxCount || 4)));

    await setDoc(draftRef, {
      ...existing,
      status: 'draft',
      portfolioPreview: {
        ...existing.portfolioPreview,
        featuredPortfolioIds: boundedIds,
        maxCount: boundedMax,
      },
      updatedByUid: auth.currentUser?.uid || existing.updatedByUid || '',
      updatedByEmail: auth.currentUser?.email || existing.updatedByEmail || '',
      updatedAt: serverTimestamp(),
    });
    await logAudit(
      'sync_featured_portfolio_homepage',
      'homepageConfig',
      'draft',
      `Synced ${boundedIds.length} featured portfolio project(s) (max ${boundedMax}) to Homepage CMS draft.`,
    );
    return true;
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, 'homepageConfigs/draft');
  }
}
