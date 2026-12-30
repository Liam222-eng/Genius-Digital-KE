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
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { logAudit } from './repository';
import type {
  SiteSettings,
  TeamMemberRecord,
  WebsiteDocCategory,
  WebsiteInfoContentRecord,
  WebsiteInfoDocumentItem,
  WebsiteInfoPageSeo,
  WebsiteInfoPublicationStatus,
  WebsiteInfoValueItem,
} from '../types/models';
import { WEBSITE_DOC_CATEGORIES } from '../types/models';
import {
  createEmptyWebsiteInfoDraft,
  filterPublicCompanyDocuments,
  isSafeCanonicalUrl,
  isSafeWebsiteUrl,
} from './websiteInfoUtils';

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

function sanitizeValues(items: WebsiteInfoValueItem[] | undefined): WebsiteInfoValueItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((v) => ({
      title: (v?.title || '').trim().slice(0, 100),
      body: (v?.body || '').trim().slice(0, 600),
    }))
    .filter((v) => v.title.length > 0 && v.body.length > 0)
    .slice(0, 12);
}

function sanitizeDocuments(docs: WebsiteInfoDocumentItem[] | undefined): WebsiteInfoDocumentItem[] {
  if (!Array.isArray(docs)) return [];
  const validCategories = new Set<string>(WEBSITE_DOC_CATEGORIES);
  const result: WebsiteInfoDocumentItem[] = [];
  for (const d of docs) {
    const url = (d?.url || '').trim();
    if (!url || !isSafeWebsiteUrl(url)) continue;
    const title = (d?.title || '').trim().slice(0, 140);
    if (title.length < 2) continue;
    const category = (validCategories.has(d?.category)
      ? d.category
      : 'Public Information Document') as WebsiteDocCategory;
    const description = (d?.description || '').trim().slice(0, 300);
    const mediaAssetId = (d?.mediaAssetId || '').trim().slice(0, 128);
    const item: WebsiteInfoDocumentItem = {
      id: (d?.id || `wdoc-${Date.now().toString(36)}`).trim().slice(0, 80),
      title,
      category,
      url: url.slice(0, 1000),
      visibility: 'public',
      published: Boolean(d?.published),
      ...(description ? { description } : {}),
      ...(mediaAssetId ? { mediaAssetId } : {}),
    };
    result.push(item);
    if (result.length >= 20) break;
  }
  return result;
}

function sanitizePageSeo(raw?: WebsiteInfoPageSeo): WebsiteInfoPageSeo {
  const og = (raw?.ogImageUrl || '').trim();
  if (og && !isSafeWebsiteUrl(og)) {
    throw new Error('Open Graph image URL must start with https://, http://, or /.');
  }
  const canonical = (raw?.canonicalUrl || '').trim();
  if (canonical && !isSafeCanonicalUrl(canonical)) {
    throw new Error('Canonical URL must start with https://.');
  }
  const robots =
    raw?.robotsIndexing === 'noindex, nofollow' || raw?.robotsIndexing === 'noindex, follow'
      ? raw.robotsIndexing
      : 'index, follow';

  return {
    seoTitle: (raw?.seoTitle || '').trim().slice(0, 120),
    metaDescription: (raw?.metaDescription || '').trim().slice(0, 300),
    ogImageUrl: og.slice(0, 1000),
    canonicalUrl: canonical.slice(0, 500),
    robotsIndexing: robots,
  };
}

export function normalizeWebsiteInfoDoc(
  id: 'draft' | 'published',
  raw: Record<string, unknown>,
): WebsiteInfoContentRecord {
  const base = createEmptyWebsiteInfoDraft(id);
  const cp = (raw.companyProfile || {}) as Record<string, unknown>;
  const ab = (raw.aboutPage || {}) as Record<string, unknown>;
  const seo = (raw.seo || {}) as Record<string, unknown>;
  const validPub = (val: unknown, fallback: WebsiteInfoPublicationStatus): WebsiteInfoPublicationStatus =>
    val === 'draft' || val === 'published' || val === 'unpublished' ? val : fallback;

  return {
    id,
    status: validPub(raw.status, id === 'published' ? 'published' : 'draft'),
    companyProfile: {
      shortIntro: typeof cp.shortIntro === 'string' ? cp.shortIntro : '',
      fullOverview: typeof cp.fullOverview === 'string' ? cp.fullOverview : '',
      mission: typeof cp.mission === 'string' ? cp.mission : '',
      vision: typeof cp.vision === 'string' ? cp.vision : '',
      coreValues: Array.isArray(cp.coreValues) ? (cp.coreValues as WebsiteInfoValueItem[]) : [],
      businessDescription: typeof cp.businessDescription === 'string' ? cp.businessDescription : '',
      industry: typeof cp.industry === 'string' ? cp.industry : '',
      yearEstablished: typeof cp.yearEstablished === 'string' ? cp.yearEstablished : '',
      profileImageUrl: typeof cp.profileImageUrl === 'string' ? cp.profileImageUrl : '',
      publicationStatus: validPub(cp.publicationStatus, 'draft'),
    },
    aboutPage: {
      heading: typeof ab.heading === 'string' ? ab.heading : '',
      heroIntro: typeof ab.heroIntro === 'string' ? ab.heroIntro : '',
      companyStory: typeof ab.companyStory === 'string' ? ab.companyStory : '',
      whoWeAre: typeof ab.whoWeAre === 'string' ? ab.whoWeAre : '',
      whatWeDo: typeof ab.whatWeDo === 'string' ? ab.whatWeDo : '',
      mission: typeof ab.mission === 'string' ? ab.mission : '',
      vision: typeof ab.vision === 'string' ? ab.vision : '',
      coreValues: Array.isArray(ab.coreValues) ? (ab.coreValues as WebsiteInfoValueItem[]) : [],
      whyChooseUs: Array.isArray(ab.whyChooseUs) ? (ab.whyChooseUs as WebsiteInfoValueItem[]) : [],
      closingStatement: typeof ab.closingStatement === 'string' ? ab.closingStatement : '',
      ctaText: typeof ab.ctaText === 'string' ? ab.ctaText : '',
      ctaRoute: typeof ab.ctaRoute === 'string' ? ab.ctaRoute : 'quote',
      secondaryCtaText: typeof ab.secondaryCtaText === 'string' ? ab.secondaryCtaText : '',
      secondaryCtaRoute: typeof ab.secondaryCtaRoute === 'string' ? ab.secondaryCtaRoute : 'services',
      heroImageUrl: typeof ab.heroImageUrl === 'string' ? ab.heroImageUrl : '',
      secondaryImageUrl: typeof ab.secondaryImageUrl === 'string' ? ab.secondaryImageUrl : '',
      publicationStatus: validPub(ab.publicationStatus, 'draft'),
    },
    documents: Array.isArray(raw.documents) ? (raw.documents as WebsiteInfoDocumentItem[]) : [],
    seo: {
      about: { ...base.seo.about, ...((seo.about || {}) as WebsiteInfoPageSeo) },
      contact: { ...base.seo.contact, ...((seo.contact || {}) as WebsiteInfoPageSeo) },
      companyProfile: { ...base.seo.companyProfile, ...((seo.companyProfile || {}) as WebsiteInfoPageSeo) },
    },
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : undefined,
    updatedByEmail: typeof raw.updatedByEmail === 'string' ? raw.updatedByEmail : undefined,
    updatedAt: tsToIso(raw.updatedAt),
    publishedByUid: typeof raw.publishedByUid === 'string' ? raw.publishedByUid : undefined,
    publishedByEmail: typeof raw.publishedByEmail === 'string' ? raw.publishedByEmail : undefined,
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : tsToIso(raw.publishedAt),
  };
}

function validateAndSanitizeWebsiteInfo(
  data: WebsiteInfoContentRecord,
  docId: 'draft' | 'published',
  nextStatus: WebsiteInfoPublicationStatus,
): Record<string, unknown> {
  const cpImage = (data.companyProfile.profileImageUrl || '').trim();
  if (cpImage && !isSafeWebsiteUrl(cpImage)) {
    throw new Error('Company profile image URL must start with https://, http://, or /.');
  }
  const aboutHeroImg = (data.aboutPage.heroImageUrl || '').trim();
  if (aboutHeroImg && !isSafeWebsiteUrl(aboutHeroImg)) {
    throw new Error('About page hero image URL must start with https://, http://, or /.');
  }
  const aboutSecImg = (data.aboutPage.secondaryImageUrl || '').trim();
  if (aboutSecImg && !isSafeWebsiteUrl(aboutSecImg)) {
    throw new Error('About page secondary image URL must start with https://, http://, or /.');
  }
  const yearEst = (data.companyProfile.yearEstablished || '').trim();
  if (yearEst && !/^\d{4}$/.test(yearEst)) {
    throw new Error('Year established must be a 4-digit year (e.g. 2024) or left blank.');
  }

  const sanitizedDocs = sanitizeDocuments(data.documents);
  const effectiveDocs = docId === 'published' ? filterPublicCompanyDocuments(sanitizedDocs) : sanitizedDocs;

  const user = auth.currentUser;
  const nowIso = new Date().toISOString();

  return cleanOptional({
    id: docId,
    status: nextStatus,
    companyProfile: {
      shortIntro: (data.companyProfile.shortIntro || '').trim().slice(0, 500),
      fullOverview: (data.companyProfile.fullOverview || '').trim().slice(0, 4000),
      mission: (data.companyProfile.mission || '').trim().slice(0, 1000),
      vision: (data.companyProfile.vision || '').trim().slice(0, 1000),
      coreValues: sanitizeValues(data.companyProfile.coreValues),
      businessDescription: (data.companyProfile.businessDescription || '').trim().slice(0, 2000),
      industry: (data.companyProfile.industry || '').trim().slice(0, 120),
      yearEstablished: yearEst,
      profileImageUrl: cpImage.slice(0, 1000),
      publicationStatus:
        nextStatus === 'published'
          ? 'published'
          : nextStatus === 'unpublished'
            ? 'unpublished'
            : data.companyProfile.publicationStatus,
    },
    aboutPage: {
      heading: (data.aboutPage.heading || '').trim().slice(0, 160),
      heroIntro: (data.aboutPage.heroIntro || '').trim().slice(0, 1200),
      companyStory: (data.aboutPage.companyStory || '').trim().slice(0, 4000),
      whoWeAre: (data.aboutPage.whoWeAre || '').trim().slice(0, 2500),
      whatWeDo: (data.aboutPage.whatWeDo || '').trim().slice(0, 2500),
      mission: (data.aboutPage.mission || '').trim().slice(0, 1000),
      vision: (data.aboutPage.vision || '').trim().slice(0, 1000),
      coreValues: sanitizeValues(data.aboutPage.coreValues),
      whyChooseUs: sanitizeValues(data.aboutPage.whyChooseUs),
      closingStatement: (data.aboutPage.closingStatement || '').trim().slice(0, 1000),
      ctaText: (data.aboutPage.ctaText || '').trim().slice(0, 60),
      ctaRoute: (data.aboutPage.ctaRoute || 'quote').trim().slice(0, 40),
      secondaryCtaText: (data.aboutPage.secondaryCtaText || '').trim().slice(0, 60),
      secondaryCtaRoute: (data.aboutPage.secondaryCtaRoute || 'services').trim().slice(0, 40),
      heroImageUrl: aboutHeroImg.slice(0, 1000),
      secondaryImageUrl: aboutSecImg.slice(0, 1000),
      publicationStatus:
        nextStatus === 'published'
          ? 'published'
          : nextStatus === 'unpublished'
            ? 'unpublished'
            : data.aboutPage.publicationStatus,
    },
    documents: effectiveDocs,
    seo: {
      about: sanitizePageSeo(data.seo?.about),
      contact: sanitizePageSeo(data.seo?.contact),
      companyProfile: sanitizePageSeo(data.seo?.companyProfile),
    },
    updatedByUid: (user?.uid || '').slice(0, 128),
    updatedByEmail: (user?.email || '').slice(0, 160),
    updatedAt: serverTimestamp(),
    publishedByUid: nextStatus === 'published' ? (user?.uid || '').slice(0, 128) : data.publishedByUid,
    publishedByEmail: nextStatus === 'published' ? (user?.email || '').slice(0, 160) : data.publishedByEmail,
    publishedAt: nextStatus === 'published' ? nowIso : data.publishedAt,
  });
}

// =========================================================================
// PUBLIC READS
// =========================================================================

export async function fetchPublishedWebsiteInfo(): Promise<WebsiteInfoContentRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'websiteInfo', 'published'));
    if (!snap.exists()) return null;
    const mapped = normalizeWebsiteInfoDoc('published', snap.data() as Record<string, unknown>);
    if (mapped.status !== 'published') return null;
    return mapped;
  } catch {
    return null;
  }
}

export async function fetchPublishedTeamMembers(): Promise<TeamMemberRecord[]> {
  try {
    const q = query(
      collection(db, 'teamMembers'),
      where('published', '==', true),
      where('archived', '==', false),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapTeamMember(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

// =========================================================================
// ADMIN WEBSITE INFO READ / DRAFT / PUBLISH / UNPUBLISH
// =========================================================================

export async function fetchWebsiteInfoAdmin(settings?: SiteSettings): Promise<{
  draft: WebsiteInfoContentRecord;
  published: WebsiteInfoContentRecord | null;
}> {
  try {
    const [draftSnap, pubSnap] = await Promise.all([
      getDoc(doc(db, 'websiteInfo', 'draft')),
      getDoc(doc(db, 'websiteInfo', 'published')),
    ]);
    const published = pubSnap.exists()
      ? normalizeWebsiteInfoDoc('published', pubSnap.data() as Record<string, unknown>)
      : null;
    const draft = draftSnap.exists()
      ? normalizeWebsiteInfoDoc('draft', draftSnap.data() as Record<string, unknown>)
      : published
        ? { ...published, id: 'draft' as const }
        : createEmptyWebsiteInfoDraft('draft', settings);
    return { draft, published };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'websiteInfo');
  }
}

export async function saveWebsiteInfoDraft(
  data: WebsiteInfoContentRecord,
  summary = 'Saved Website Info draft.',
): Promise<void> {
  const payload = validateAndSanitizeWebsiteInfo(data, 'draft', 'draft');
  try {
    await setDoc(doc(db, 'websiteInfo', 'draft'), payload);
    await logAudit('save_website_info_draft', 'websiteInfo', 'draft', summary);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'websiteInfo/draft');
  }
}

export async function publishWebsiteInfo(data: WebsiteInfoContentRecord): Promise<void> {
  const publishedPayload = validateAndSanitizeWebsiteInfo(data, 'published', 'published');
  const draftPayload = validateAndSanitizeWebsiteInfo(data, 'draft', 'published');
  try {
    await Promise.all([
      setDoc(doc(db, 'websiteInfo', 'published'), publishedPayload),
      setDoc(doc(db, 'websiteInfo', 'draft'), draftPayload),
    ]);
    await logAudit(
      'publish_website_info',
      'websiteInfo',
      'published',
      'Published Website Info (Company Profile, About Us, Public Documents & Page SEO).',
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'websiteInfo/published');
  }
}

export async function unpublishWebsiteInfo(currentDraft: WebsiteInfoContentRecord): Promise<void> {
  const draftPayload = validateAndSanitizeWebsiteInfo(currentDraft, 'draft', 'unpublished');
  const unpubPayload = validateAndSanitizeWebsiteInfo(currentDraft, 'published', 'unpublished');
  try {
    await Promise.all([
      setDoc(doc(db, 'websiteInfo', 'published'), unpubPayload),
      setDoc(doc(db, 'websiteInfo', 'draft'), draftPayload),
    ]);
    await logAudit(
      'unpublish_website_info',
      'websiteInfo',
      'published',
      'Unpublished Website Info content from public pages.',
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'websiteInfo/published');
  }
}

// =========================================================================
// TEAM & LEADERSHIP CRUD (Optional — Zero Seeded Fictional Profiles)
// =========================================================================

function mapTeamMember(id: string, raw: Record<string, unknown>): TeamMemberRecord {
  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : '',
    jobTitle: typeof raw.jobTitle === 'string' ? raw.jobTitle : '',
    bio: typeof raw.bio === 'string' ? raw.bio : '',
    photoUrl: typeof raw.photoUrl === 'string' ? raw.photoUrl : undefined,
    sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : 0,
    published: raw.published === true,
    archived: raw.archived === true,
    createdAt: tsToIso(raw.createdAt),
    updatedAt: tsToIso(raw.updatedAt),
  };
}

export async function fetchAllTeamMembersAdmin(): Promise<TeamMemberRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'teamMembers'), limit(100)));
    return snap.docs
      .map((d) => mapTeamMember(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'teamMembers');
  }
}

export async function saveTeamMember(
  input: Omit<TeamMemberRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<TeamMemberRecord> {
  const cleanName = (input.name || '').trim().slice(0, 120);
  if (cleanName.length < 2) throw new Error('Team member name must be at least 2 characters.');
  const cleanTitle = (input.jobTitle || '').trim().slice(0, 120);
  if (cleanTitle.length < 2) throw new Error('Job title must be at least 2 characters.');
  const cleanBio = (input.bio || '').trim().slice(0, 1500);
  const cleanPhoto = (input.photoUrl || '').trim();
  if (cleanPhoto && !isSafeWebsiteUrl(cleanPhoto)) {
    throw new Error('Profile photo URL must start with https://, http://, or /.');
  }

  const isNew = !input.id;
  const docId = input.id ? input.id.trim() : `tm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const payload = cleanOptional({
    id: docId,
    name: cleanName,
    jobTitle: cleanTitle,
    bio: cleanBio,
    photoUrl: cleanPhoto ? cleanPhoto.slice(0, 1000) : undefined,
    sortOrder: Math.max(0, Math.min(999, Math.round(Number(input.sortOrder) || 0))),
    published: Boolean(input.published),
    archived: Boolean(input.archived),
    updatedAt: serverTimestamp(),
  });

  try {
    if (isNew) {
      await setDoc(doc(db, 'teamMembers', docId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      await logAudit('create_team_member', 'teamMembers', docId, `Added team member "${cleanName}" (${cleanTitle}).`);
    } else {
      await updateDoc(doc(db, 'teamMembers', docId), payload);
      await logAudit('update_team_member', 'teamMembers', docId, `Updated team member "${cleanName}" (${cleanTitle}).`);
    }
    return {
      ...input,
      id: docId,
      name: cleanName,
      jobTitle: cleanTitle,
      bio: cleanBio,
      photoUrl: cleanPhoto || undefined,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `teamMembers/${docId}`);
  }
}

export async function setTeamMemberVisibility(
  member: TeamMemberRecord,
  patch: { published?: boolean; archived?: boolean },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'teamMembers', member.id), {
      ...(patch.published !== undefined ? { published: patch.published } : {}),
      ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      updatedAt: serverTimestamp(),
    });
    await logAudit(
      'update_team_member_visibility',
      'teamMembers',
      member.id,
      `Updated visibility for "${member.name}" (published: ${patch.published ?? member.published}, archived: ${patch.archived ?? member.archived}).`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `teamMembers/${member.id}`);
  }
}

export async function deleteTeamMember(id: string, name: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'teamMembers', id));
    await logAudit('delete_team_member', 'teamMembers', id, `Deleted team member "${name}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `teamMembers/${id}`);
  }
}
