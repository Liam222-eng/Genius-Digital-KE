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
import type {
  BlogPostRecord,
  MediaAssetRecord,
  MediaFolder,
  PricingPackageRecord,
} from '../types/models';
import { db, handleFirestoreError, OperationType } from './firebase';
import { resolveCurrentAdminAccess, type AdminReadAccess } from './adminAccess';
import { logAudit } from './repository';
import { isValidSafeUrl } from './format';

export const ALLOWED_MEDIA_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export const MAX_INLINE_MEDIA_BYTES = 500 * 1024; // 500 KB max for inline persistent Firestore storage
export const MAX_INLINE_MEDIA_BASE64_LEN = 750_000;

const MEDIA_PREFIX = '/media/';
const mediaUrlCache = new Map<string, string>();
const mediaInflight = new Map<string, Promise<string | null>>();
type MediaCacheListener = (assetId: string) => void;
const mediaCacheListeners = new Set<MediaCacheListener>();

export function subscribeMediaCacheInvalidation(listener: MediaCacheListener): () => void {
  mediaCacheListeners.add(listener);
  return () => {
    mediaCacheListeners.delete(listener);
  };
}

function notifyMediaCacheListeners(assetId: string): void {
  for (const listener of mediaCacheListeners) {
    try {
      listener(assetId);
    } catch {
      // Ignore individual subscriber errors so all image listeners are notified
    }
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

export function isInlineMediaUrl(url?: string): boolean {
  return Boolean(url && url.startsWith(MEDIA_PREFIX) && url.length > MEDIA_PREFIX.length);
}

export function extractMediaAssetId(url: string): string | null {
  if (!isInlineMediaUrl(url)) return null;
  const rawPath = url.slice(MEDIA_PREFIX.length).split('?')[0].split('#')[0].trim();
  return /^[a-zA-Z0-9_-]{1,128}$/.test(rawPath) ? rawPath : null;
}

export function getMediaCacheKey(assetIdOrUrl: string): string | null {
  const trimmed = (assetIdOrUrl || '').trim();
  if (!trimmed) return null;
  if (isInlineMediaUrl(trimmed)) {
    const assetId = extractMediaAssetId(trimmed);
    if (!assetId) return null;
    const queryIdx = trimmed.indexOf('?');
    const hashIdx = trimmed.indexOf('#');
    const cleanQuery =
      queryIdx === -1
        ? ''
        : trimmed.slice(queryIdx, hashIdx === -1 ? undefined : hashIdx).trim();
    return cleanQuery ? `${assetId}${cleanQuery}` : assetId;
  }
  return /^[a-zA-Z0-9_-]{1,128}$/.test(trimmed) ? trimmed : null;
}

export function primeMediaCache(assetId: string, dataUrl: string, versionedUrl?: string): void {
  const baseId = extractMediaAssetId(assetId) || assetId.trim();
  if (!baseId) return;
  // Clear older versioned keys silently, populate fresh data URL, then notify mounted images
  invalidateMediaCache(baseId, false);
  mediaUrlCache.set(baseId, dataUrl);
  if (versionedUrl) {
    const key = getMediaCacheKey(versionedUrl);
    if (key) mediaUrlCache.set(key, dataUrl);
  }
  notifyMediaCacheListeners(baseId);
}

export function invalidateMediaCache(assetId: string, notify = true): void {
  const baseId = extractMediaAssetId(assetId) || assetId.trim();
  if (!baseId) return;
  for (const key of Array.from(mediaUrlCache.keys())) {
    if (key === baseId || key.startsWith(`${baseId}?`)) {
      mediaUrlCache.delete(key);
    }
  }
  for (const key of Array.from(mediaInflight.keys())) {
    if (key === baseId || key.startsWith(`${baseId}?`)) {
      mediaInflight.delete(key);
    }
  }
  if (notify) {
    notifyMediaCacheListeners(baseId);
  }
}

const INLINE_RENDERABLE_IMAGE_MIMES = new Set<string>([
  ...ALLOWED_MEDIA_MIME_TYPES,
  'image/svg+xml',
]);

export async function fetchMediaRawPayload(
  assetId: string,
): Promise<{ mimeType: string; dataBase64: string } | null> {
  const cleanId = extractMediaAssetId(assetId) || assetId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'mediaAssets', cleanId, 'content', 'data'));
    if (!snap.exists()) return null;
    const d = snap.data() as { mimeType?: string; dataBase64?: string };
    if (!d.mimeType || !d.dataBase64) return null;
    return { mimeType: d.mimeType, dataBase64: d.dataBase64 };
  } catch {
    return null;
  }
}

export async function fetchMediaDataUrl(assetIdOrUrl: string): Promise<string | null> {
  const cacheKey = getMediaCacheKey(assetIdOrUrl);
  if (!cacheKey) return null;
  const assetId = cacheKey.split('?')[0];

  const cached = mediaUrlCache.get(cacheKey);
  if (cached) return cached;

  const existing = mediaInflight.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const payload = await fetchMediaRawPayload(assetId);
      if (!payload) return null;
      if (!INLINE_RENDERABLE_IMAGE_MIMES.has(payload.mimeType)) {
        return null;
      }
      const dataUrl = `data:${payload.mimeType};base64,${payload.dataBase64}`;
      mediaUrlCache.set(cacheKey, dataUrl);
      return dataUrl;
    } catch {
      return null;
    } finally {
      mediaInflight.delete(cacheKey);
    }
  })();

  mediaInflight.set(cacheKey, promise);
  return promise;
}

export async function resolveMediaUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  const assetId = extractMediaAssetId(trimmed);
  if (assetId) {
    const resolved = await fetchMediaDataUrl(trimmed);
    return resolved || undefined;
  }
  return isValidSafeUrl(trimmed) ? trimmed : undefined;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid image encoding.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.readAsDataURL(file);
  });
}

export const MAX_MEDIA_URL_LEN = 1000;
const COMPRESS_TARGET_BYTES = 450 * 1024;
const COMPRESS_MAX_DIM = 1600;

export function validateImageFile(
  file: File,
  options?: { allowLargerForCompression?: boolean },
): { ok: true } | { ok: false; error: string } {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_MEDIA_MIME_TYPES.includes(mime as (typeof ALLOWED_MEDIA_MIME_TYPES)[number])) {
    return {
      ok: false,
      error: 'Only PNG, JPEG, WEBP, and GIF images are accepted (SVG files are blocked for security).',
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'Selected image file appears empty.' };
  }
  if (file.size > 15 * 1024 * 1024) {
    return { ok: false, error: 'Image is larger than 15 MB. Please select a smaller image file.' };
  }
  if (!options?.allowLargerForCompression && file.size > MAX_INLINE_MEDIA_BYTES) {
    return {
      ok: false,
      error: `Image is ${(file.size / 1024).toFixed(0)} KB. Inline persistent uploads must be 500 KB or smaller. For larger files, use a compressed image or link an HTTPS URL.`,
    };
  }
  if (options?.allowLargerForCompression && mime === 'image/gif' && file.size > MAX_INLINE_MEDIA_BYTES) {
    return {
      ok: false,
      error: `Animated GIF is ${(file.size / 1024).toFixed(0)} KB. Please keep GIFs under 500 KB or upload as PNG/JPEG/WEBP.`,
    };
  }
  return { ok: true };
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image. Try PNG, JPEG, or WEBP.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Automatically resizes and compresses large photos from mobile cameras or desktop
 * so they fit comfortably under Firestore's inline storage limit without failing mid-upload.
 */
export async function compressImageIfNeeded(file: File): Promise<File> {
  const mime = (file.type || '').toLowerCase();
  if (file.size <= MAX_INLINE_MEDIA_BYTES || mime === 'image/gif') {
    return file;
  }
  const img = await loadImageElement(file);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) return file;

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
  const attempts: Array<{ maxDim: number; quality: number; type: string; ext: string }> = [
    { maxDim: COMPRESS_MAX_DIM, quality: 0.85, type: 'image/webp', ext: 'webp' },
    { maxDim: COMPRESS_MAX_DIM, quality: 0.72, type: 'image/webp', ext: 'webp' },
    { maxDim: 1280, quality: 0.68, type: 'image/jpeg', ext: 'jpg' },
    { maxDim: 1024, quality: 0.62, type: 'image/jpeg', ext: 'jpg' },
    { maxDim: 840, quality: 0.55, type: 'image/jpeg', ext: 'jpg' },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;

  let smallestBlob: { blob: Blob; type: string; ext: string } | null = null;
  for (const step of attempts) {
    const scale = Math.min(1, step.maxDim / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    if (step.type === 'image/jpeg') {
      ctx.fillStyle = '#091929';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const blob = await canvasToBlob(canvas, step.type, step.quality);
    if (!blob) continue;
    if (!smallestBlob || blob.size < smallestBlob.blob.size) {
      smallestBlob = { blob, type: blob.type || step.type, ext: step.ext };
    }
    if (blob.size <= COMPRESS_TARGET_BYTES) {
      return new File([blob], `${baseName}.${step.ext}`, { type: blob.type || step.type });
    }
  }

  if (smallestBlob && smallestBlob.blob.size <= MAX_INLINE_MEDIA_BYTES) {
    return new File([smallestBlob.blob], `${baseName}.${smallestBlob.ext}`, { type: smallestBlob.type });
  }
  throw new Error(
    `Could not compress this image below 500 KB (smallest was ${smallestBlob ? Math.round(smallestBlob.blob.size / 1024) : '?'} KB). Try a smaller photo or paste an HTTPS image link.`,
  );
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

// --- Public CMS Fetches ---

export async function fetchPublicCmsData(): Promise<{
  pricingPackages: PricingPackageRecord[];
  blogPosts: BlogPostRecord[];
}> {
  let pricingPackages: PricingPackageRecord[] = [];
  let blogPosts: BlogPostRecord[] = [];

  try {
    const [pkgSnap, blogSnap] = await Promise.all([
      getDocs(query(collection(db, 'pricingPackages'), where('active', '==', true), limit(50))),
      getDocs(query(collection(db, 'blogPosts'), where('published', '==', true), limit(60))),
    ]);

    pricingPackages = pkgSnap.docs
      .map((d) => ({
        ...(d.data() as PricingPackageRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
        updatedAt: tsToIso(d.data().updatedAt),
      }))
      .filter((p) => p.active && (!p.publicationStatus || p.publicationStatus === 'published'))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    blogPosts = blogSnap.docs
      .map((d) => ({ ...(d.data() as BlogPostRecord), id: d.id, updatedAt: tsToIso(d.data().updatedAt) }))
      .filter((p) => p.published === true && (!p.status || p.status === 'published'))
      .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  } catch (err) {
    console.warn('CMS public data fetch skipped or initializing:', err);
  }

  return { pricingPackages, blogPosts };
}

// --- Admin CMS Fetches ---

export async function fetchAllCmsAdminData(
  accessOverride?: AdminReadAccess,
): Promise<{
  mediaAssets: MediaAssetRecord[];
  pricingPackages: PricingPackageRecord[];
  blogPosts: BlogPostRecord[];
  unavailableModules: string[];
}> {
  const access = accessOverride ?? (await resolveCurrentAdminAccess());
  const unavailableModules: string[] = [];

  if (!access.isAdmin) {
    return {
      mediaAssets: [],
      pricingPackages: [],
      blogPosts: [],
      unavailableModules: ['media', 'pricing', 'blog'],
    };
  }

  if (!access.canReadMediaAssets) unavailableModules.push('media');

  const [mediaRes, pkgRes, blogRes] = await Promise.allSettled([
    access.canReadMediaAssets
      ? getDocs(query(collection(db, 'mediaAssets'), limit(200)))
      : Promise.resolve(null),
    access.canReadAdminCatalog
      ? getDocs(query(collection(db, 'pricingPackages'), limit(100)))
      : Promise.resolve(null),
    access.canReadAdminCatalog
      ? getDocs(query(collection(db, 'blogPosts'), limit(150)))
      : Promise.resolve(null),
  ]);

  if (mediaRes.status === 'rejected') {
    unavailableModules.push('media');
    console.warn('CMS read skipped for mediaAssets:', mediaRes.reason);
  }
  if (pkgRes.status === 'rejected') {
    unavailableModules.push('pricing');
    console.warn('CMS read skipped for pricingPackages:', pkgRes.reason);
  }
  if (blogRes.status === 'rejected') {
    unavailableModules.push('blog');
    console.warn('CMS read skipped for blogPosts:', blogRes.reason);
  }

  const mediaSnap = mediaRes.status === 'fulfilled' ? mediaRes.value : null;
  const pkgSnap = pkgRes.status === 'fulfilled' ? pkgRes.value : null;
  const blogSnap = blogRes.status === 'fulfilled' ? blogRes.value : null;

  const mediaAssets = mediaSnap
    ? mediaSnap.docs
        .map((d) => ({
          ...(d.data() as MediaAssetRecord),
          id: d.id,
          createdAt: tsToIso(d.data().createdAt),
          updatedAt: tsToIso(d.data().updatedAt),
        }))
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    : [];

  const pricingPackages = pkgSnap
    ? pkgSnap.docs
        .map((d) => ({
          ...(d.data() as PricingPackageRecord),
          id: d.id,
          createdAt: tsToIso(d.data().createdAt),
          updatedAt: tsToIso(d.data().updatedAt),
        }))
        .sort((a, b) => a.sortOrder - b.sortOrder)
    : [];

  const blogPosts = blogSnap
    ? blogSnap.docs
        .map((d) => ({
          ...(d.data() as BlogPostRecord),
          id: d.id,
          updatedAt: tsToIso(d.data().updatedAt),
        }))
        .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''))
    : [];

  return { mediaAssets, pricingPackages, blogPosts, unavailableModules };
}

// --- Media Library Mutations ---

export async function uploadInlineMediaAsset(params: {
  file: File;
  title: string;
  folder: MediaFolder | string;
  existingId?: string;
}): Promise<MediaAssetRecord> {
  const initialCheck = validateImageFile(params.file, { allowLargerForCompression: true });
  if (!initialCheck.ok) throw new Error(initialCheck.error);

  const optimizedFile = await compressImageIfNeeded(params.file);
  const finalCheck = validateImageFile(optimizedFile);
  if (!finalCheck.ok) throw new Error(finalCheck.error);

  const dataBase64 = await readFileAsBase64(optimizedFile);
  if (dataBase64.length > MAX_INLINE_MEDIA_BASE64_LEN) {
    throw new Error('Encoded image exceeds the safe Firestore document size limit. Please use a smaller image or HTTPS link.');
  }

  const assetId = params.existingId || generateId('img');
  const url = params.existingId
    ? `${MEDIA_PREFIX}${assetId}?v=${Date.now()}`
    : `${MEDIA_PREFIX}${assetId}`;
  const cleanTitle = (params.title || params.file.name.replace(/\.[^.]+$/, '')).trim().slice(0, 140) || 'Untitled Image';
  const cleanFolder = String(params.folder || 'General').trim().slice(0, 40) || 'General';
  const cleanFileName = optimizedFile.name.trim().slice(0, 180) || `${assetId}.webp`;
  const mimeType = optimizedFile.type.toLowerCase();

  try {
    const batch = writeBatch(db);
    const metaRef = doc(db, 'mediaAssets', assetId);
    const contentRef = doc(db, 'mediaAssets', assetId, 'content', 'data');

    if (params.existingId) {
      batch.update(metaRef, {
        title: cleanTitle,
        folder: cleanFolder,
        fileName: cleanFileName,
        mimeType,
        sizeBytes: optimizedFile.size,
        storageType: 'inline',
        url,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(metaRef, {
        id: assetId,
        title: cleanTitle,
        folder: cleanFolder,
        fileName: cleanFileName,
        mimeType,
        sizeBytes: optimizedFile.size,
        storageType: 'inline',
        url,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(contentRef, {
      assetId,
      mimeType,
      dataBase64,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    primeMediaCache(assetId, `data:${mimeType};base64,${dataBase64}`, url);
    await logAudit(
      params.existingId ? 'replace_media' : 'upload_media',
      'media',
      assetId,
      `${params.existingId ? 'Replaced' : 'Uploaded'} image "${cleanTitle}" in folder "${cleanFolder}" (${(optimizedFile.size / 1024).toFixed(0)} KB).`,
    );

    return {
      id: assetId,
      title: cleanTitle,
      folder: cleanFolder,
      fileName: cleanFileName,
      mimeType,
      sizeBytes: optimizedFile.size,
      storageType: 'inline',
      url,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `mediaAssets/${assetId}`);
  }
}

export async function saveExternalMediaAsset(params: {
  title: string;
  folder: MediaFolder | string;
  externalUrl: string;
  existingId?: string;
}): Promise<MediaAssetRecord> {
  const url = params.externalUrl.trim();
  if (!/^https:\/\/.+/i.test(url) || !isValidSafeUrl(url)) {
    throw new Error('External image URL must be a valid link starting with https://');
  }
  if (url.length > MAX_MEDIA_URL_LEN) {
    throw new Error(`Image URL is too long (maximum ${MAX_MEDIA_URL_LEN} characters).`);
  }

  const assetId = params.existingId || generateId('ext');
  const cleanTitle = params.title.trim().slice(0, 140);
  if (!cleanTitle) throw new Error('Enter a title for this media item.');
  const cleanFolder = String(params.folder || 'General').trim().slice(0, 40) || 'General';
  const fileName = url.split('/').pop()?.split('?')[0]?.slice(0, 180) || 'external-image';

  try {
    if (params.existingId) {
      await updateDoc(doc(db, 'mediaAssets', assetId), {
        title: cleanTitle,
        folder: cleanFolder,
        fileName,
        mimeType: 'image/external',
        sizeBytes: 0,
        storageType: 'external',
        url,
        updatedAt: serverTimestamp(),
      });
      invalidateMediaCache(assetId);
    } else {
      await setDoc(doc(db, 'mediaAssets', assetId), {
        id: assetId,
        title: cleanTitle,
        folder: cleanFolder,
        fileName,
        mimeType: 'image/external',
        sizeBytes: 0,
        storageType: 'external',
        url,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await logAudit(
      params.existingId ? 'update_media' : 'create_media',
      'media',
      assetId,
      `${params.existingId ? 'Updated' : 'Linked'} external image "${cleanTitle}" in folder "${cleanFolder}".`,
    );

    return {
      id: assetId,
      title: cleanTitle,
      folder: cleanFolder,
      fileName,
      mimeType: 'image/external',
      sizeBytes: 0,
      storageType: 'external',
      url,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `mediaAssets/${assetId}`);
  }
}

export async function updateMediaAssetMeta(
  id: string,
  title: string,
  folder: MediaFolder | string,
): Promise<void> {
  const cleanTitle = title.trim().slice(0, 140);
  if (!cleanTitle) throw new Error('Enter a title for this media item.');
  const cleanFolder = String(folder || 'General').trim().slice(0, 40) || 'General';
  try {
    await updateDoc(doc(db, 'mediaAssets', id), {
      title: cleanTitle,
      folder: cleanFolder,
      updatedAt: serverTimestamp(),
    });
    await logAudit('update_media', 'media', id, `Updated media "${cleanTitle}" metadata (folder: "${cleanFolder}").`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `mediaAssets/${id}`);
  }
}

export async function deleteMediaAsset(asset: MediaAssetRecord): Promise<void> {
  try {
    if (asset.storageType === 'inline') {
      await deleteDoc(doc(db, 'mediaAssets', asset.id, 'content', 'data')).catch(() => undefined);
    }
    await deleteDoc(doc(db, 'mediaAssets', asset.id));
    invalidateMediaCache(asset.id);
    await logAudit('delete_media', 'media', asset.id, `Deleted media asset "${asset.title}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `mediaAssets/${asset.id}`);
  }
}

// --- Pricing Packages Mutations ---

export async function savePricingPackage(pkg: PricingPackageRecord, isNew: boolean): Promise<void> {
  try {
    const data = cleanOptional({
      id: pkg.id,
      name: pkg.name.trim().slice(0, 120),
      category: pkg.category.trim().slice(0, 80),
      description: pkg.description.trim().slice(0, 600),
      priceKes: Math.max(0, Math.round(Number(pkg.priceKes) || 0)),
      quoteOnly: Boolean(pkg.quoteOnly),
      billingLabel: pkg.billingLabel.trim().slice(0, 60),
      features: pkg.features.map((f) => f.trim()).filter(Boolean).slice(0, 12),
      featured: Boolean(pkg.featured),
      active: Boolean(pkg.active),
      sortOrder: Math.max(0, Math.round(Number(pkg.sortOrder) || 0)),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'pricingPackages', pkg.id), data);
    await logAudit(
      isNew ? 'create_pricing_package' : 'update_pricing_package',
      'pricingPackage',
      pkg.id,
      `${isNew ? 'Created' : 'Updated'} pricing package "${pkg.name}" (${pkg.quoteOnly ? 'Quote Only' : `KES ${Math.round(pkg.priceKes).toLocaleString('en-KE')}`}).`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pricingPackages/${pkg.id}`);
  }
}

export async function deletePricingPackage(id: string, name: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'pricingPackages', id));
    await logAudit('delete_pricing_package', 'pricingPackage', id, `Deleted pricing package "${name}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pricingPackages/${id}`);
  }
}

// --- Blog Posts Mutations ---

export async function saveBlogPost(post: BlogPostRecord, isNew: boolean): Promise<void> {
  try {
    const cleanSlug =
      post.slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 120) || post.id;

    const resolvedStatus: 'draft' | 'published' | 'archived' =
      post.status === 'draft' || post.status === 'published' || post.status === 'archived'
        ? post.status
        : post.published
          ? 'published'
          : 'draft';
    const isPublished = resolvedStatus === 'published';

    const cleanTags = Array.isArray(post.tags)
      ? Array.from(
          new Set(
            post.tags
              .map((t) => (typeof t === 'string' ? t.trim().slice(0, 40) : ''))
              .filter(Boolean),
          ),
        ).slice(0, 12)
      : undefined;

    const rawMinutes =
      typeof post.readingTimeMinutes === 'number' && Number.isFinite(post.readingTimeMinutes)
        ? Math.max(1, Math.min(120, Math.round(post.readingTimeMinutes)))
        : undefined;

    const data = cleanOptional({
      id: post.id,
      title: post.title.trim().slice(0, 180),
      slug: cleanSlug,
      category: post.category.trim().slice(0, 60) || 'Website & Software Development',
      excerpt: post.excerpt.trim().slice(0, 400),
      content: post.content.trim().slice(0, 12000),
      featuredImageUrl: post.featuredImageUrl?.trim()
        ? (() => {
            const url = post.featuredImageUrl.trim();
            if (!isValidSafeUrl(url) || url.length > MAX_MEDIA_URL_LEN) {
              throw new Error(`Featured image URL must be a valid link up to ${MAX_MEDIA_URL_LEN} characters.`);
            }
            return url;
          })()
        : undefined,
      authorName: post.authorName.trim().slice(0, 100) || 'Genius Digital Team',
      publishedAt: post.publishedAt.trim().slice(0, 32) || new Date().toISOString().slice(0, 10),
      readingTimeMinutes: rawMinutes,
      tags: cleanTags && cleanTags.length > 0 ? cleanTags : undefined,
      featured: post.featured !== undefined ? Boolean(post.featured) : undefined,
      status: resolvedStatus,
      seoTitle: post.seoTitle?.trim().slice(0, 120) || undefined,
      seoDescription: post.seoDescription?.trim().slice(0, 300) || undefined,
      published: isPublished,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'blogPosts', post.id), data);
    await logAudit(
      isNew ? 'create_blog_post' : 'update_blog_post',
      'blogPost',
      post.id,
      `${isNew ? 'Created' : 'Updated'} blog post "${post.title}" (${resolvedStatus}).`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `blogPosts/${post.id}`);
  }
}

export async function deleteBlogPost(id: string, title: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'blogPosts', id));
    await logAudit('delete_blog_post', 'blogPost', id, `Deleted blog post "${title}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `blogPosts/${id}`);
  }
}
