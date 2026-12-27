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
  writeBatch,
} from 'firebase/firestore';
import type {
  BlogPostRecord,
  HomepageConfigRecord,
  MediaAssetRecord,
  MediaAssetStatus,
  MediaFileCategory,
  MediaFolderRecord,
  MediaVisibility,
  PortfolioItem,
  ServiceItem,
  SiteSettings,
} from '../types/models';
import { SUGGESTED_MEDIA_FOLDERS } from '../types/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { isValidSafeUrl, slugifyId } from './format';
import { logAudit } from './repository';
import {
  compressImageIfNeeded,
  extractMediaAssetId,
  fetchMediaRawPayload,
  invalidateMediaCache,
  MAX_INLINE_MEDIA_BASE64_LEN,
  MAX_INLINE_MEDIA_BYTES,
  MAX_MEDIA_URL_LEN,
  primeMediaCache,
} from './cmsRepository';

export const ALLOWED_IMAGE_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
] as const;

export const ALLOWED_VIDEO_MIMES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
] as const;

export const ALLOWED_DOCUMENT_MIMES = [
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const;

export const ALL_ALLOWED_MIMES = [
  ...ALLOWED_IMAGE_MIMES,
  ...ALLOWED_VIDEO_MIMES,
  ...ALLOWED_DOCUMENT_MIMES,
] as const;

export const UPLOAD_ACCEPT_ATTR = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.mp4',
  '.webm',
  '.mov',
  '.pdf',
  '.txt',
  '.csv',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
].join(',');

export interface MediaReferenceHit {
  module: 'Homepage CMS' | 'Services' | 'Portfolio' | 'Blog' | 'Website Info';
  label: string;
  field: string;
}

function tsToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

function generateMediaId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function readFileAsBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      if (idx === -1) {
        reject(new Error('Invalid file encoding.'));
        return;
      }
      resolve(result.slice(idx + 1));
    };
    reader.readAsDataURL(file);
  });
}

export function classifyMediaKind(mimeType?: string, fileName?: string, url?: string): MediaFileCategory {
  const m = (mimeType || '').toLowerCase().trim();
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('image/')) return 'image';
  if (m && m !== 'application/octet-stream' && (m.startsWith('application/') || m.startsWith('text/'))) {
    return 'document';
  }
  const refs = [
    (fileName || '').toLowerCase().split('?')[0].split('#')[0],
    (url || '').toLowerCase().split('?')[0].split('#')[0],
  ];
  for (const ref of refs) {
    if (/\.(mp4|webm|mov|ogg|m4v)$/.test(ref)) return 'video';
    if (/\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv)$/.test(ref)) return 'document';
    if (/\.(png|jpe?g|webp|gif|svg|avif)$/.test(ref)) return 'image';
  }
  return m.startsWith('application/') || m.startsWith('text/') ? 'document' : 'image';
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'External';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function inferMimeFromFile(file: File): string {
  if (file.type && file.type.trim()) return file.type.toLowerCase().trim();
  const ext = file.name.toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'svg':
      return 'image/svg+xml';
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'mov':
      return 'video/quicktime';
    case 'ogg':
      return 'video/ogg';
    case 'pdf':
      return 'application/pdf';
    case 'txt':
      return 'text/plain';
    case 'csv':
      return 'text/csv';
    case 'doc':
      return 'application/msword';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'ppt':
      return 'application/vnd.ms-powerpoint';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    default:
      return '';
  }
}

export async function validateMediaOnServer(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  folder: string;
}): Promise<{
  ok: true;
  safeFileName: string;
  mediaKind: MediaFileCategory;
  visibility: MediaVisibility;
  maxInlineBytes: number;
  cloudBlobConfigured: boolean;
}> {
  const res = await fetch('/api/media/validate', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => null)) as
    | {
        ok?: boolean;
        error?: string;
        safeFileName?: string;
        mediaKind?: MediaFileCategory;
        visibility?: MediaVisibility;
        maxInlineBytes?: number;
        cloudBlobConfigured?: boolean;
      }
    | null;
  if (!res.ok || !data?.ok || !data.safeFileName || !data.mediaKind) {
    throw new Error(data?.error || 'Server rejected this file upload.');
  }
  return {
    ok: true,
    safeFileName: data.safeFileName,
    mediaKind: data.mediaKind,
    visibility: data.visibility === 'private' ? 'private' : 'public',
    maxInlineBytes: data.maxInlineBytes || MAX_INLINE_MEDIA_BYTES,
    cloudBlobConfigured: Boolean(data.cloudBlobConfigured),
  };
}

export async function sanitizeSvgOnServer(svgText: string): Promise<{ sanitizedSvg: string; sizeBytes: number }> {
  const res = await fetch('/api/media/sanitize-svg', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({ svg: svgText }),
  });
  const data = (await res.json().catch(() => null)) as
    | { ok?: boolean; error?: string; sanitizedSvg?: string; sizeBytes?: number }
    | null;
  if (!res.ok || !data?.ok || !data.sanitizedSvg) {
    throw new Error(data?.error || 'SVG failed security sanitization.');
  }
  return { sanitizedSvg: data.sanitizedSvg, sizeBytes: data.sizeBytes || data.sanitizedSvg.length };
}

function cleanTags(tags?: string[]): string[] {
  if (!tags) return [];
  return Array.from(
    new Set(
      tags
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean),
    ),
  ).slice(0, 15);
}

// --- Media Folders CRUD ---

const SUGGESTED_FOLDER_DESCRIPTIONS: Record<string, string> = {
  'Brand Assets': 'Logos, wordmarks, icons, favicons, and official brand identity graphics.',
  'Website Banners': 'Promotional banners, call-to-action backgrounds, and wide headers.',
  'Homepage Images': 'Hero mockups, device visuals, and featured homepage graphics.',
  'Services Images': 'Cover images and galleries for Genius Digital services.',
  'Portfolio Images': 'Case study covers, screenshots, mockups, and deliverables.',
  'Blog Images': 'Featured graphics and inline illustrations for articles and guides.',
  'Client Documents': 'Private PDFs, contracts, proposals, and client-only documents.',
  'General Media': 'Shared assets and miscellaneous uploads across the website.',
};

export async function fetchMediaFolders(): Promise<MediaFolderRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'mediaFolders'), limit(100)));
    return snap.docs
      .map((d) => ({
        ...(d.data() as MediaFolderRecord),
        id: d.id,
        createdAt: tsToIso(d.data().createdAt),
        updatedAt: tsToIso(d.data().updatedAt),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  } catch (err) {
    return handleFirestoreError(err, OperationType.LIST, 'mediaFolders');
  }
}

export async function initializeSuggestedFolders(existing: MediaFolderRecord[]): Promise<number> {
  const existingSlugs = new Set(existing.map((f) => f.slug.toLowerCase()));
  const existingNames = new Set(existing.map((f) => f.name.trim().toLowerCase()));
  const missing = SUGGESTED_MEDIA_FOLDERS.filter(
    (name) => !existingSlugs.has(slugifyId(name).toLowerCase()) && !existingNames.has(name.toLowerCase()),
  );
  if (missing.length === 0) return 0;

  const batch = writeBatch(db);
  missing.forEach((name, idx) => {
    const slug = slugifyId(name).slice(0, 64);
    batch.set(doc(db, 'mediaFolders', slug), {
      id: slug,
      name,
      slug,
      description: SUGGESTED_FOLDER_DESCRIPTIONS[name] || '',
      isDefault: true,
      sortOrder: existing.length + idx + 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
  await logAudit(
    'init_media_folders',
    'mediaFolder',
    'suggested',
    `Initialized ${missing.length} suggested media folders.`,
  );
  return missing.length;
}

export async function createMediaFolder(
  nameRaw: string,
  descriptionRaw: string,
  existing: MediaFolderRecord[],
): Promise<MediaFolderRecord> {
  const name = nameRaw.trim().slice(0, 60);
  if (name.length < 2) throw new Error('Folder name must be at least 2 characters.');
  const slug = slugifyId(name).slice(0, 64);
  if (slug.length < 2) throw new Error('Folder slug must be at least 2 characters.');

  if (existing.some((f) => f.name.trim().toLowerCase() === name.toLowerCase() || f.slug.toLowerCase() === slug)) {
    throw new Error(`A folder named "${name}" already exists.`);
  }

  const maxOrder = existing.reduce((m, f) => Math.max(m, f.sortOrder || 0), 0);
  await setDoc(doc(db, 'mediaFolders', slug), {
    id: slug,
    name,
    slug,
    description: descriptionRaw.trim().slice(0, 240),
    isDefault: false,
    sortOrder: Math.min(500, maxOrder + 1),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await logAudit('create_media_folder', 'mediaFolder', slug, `Created media folder "${name}".`);
  return {
    id: slug,
    name,
    slug,
    description: descriptionRaw.trim().slice(0, 240),
    isDefault: false,
    sortOrder: Math.min(500, maxOrder + 1),
  };
}

export async function renameMediaFolder(
  folder: MediaFolderRecord,
  newNameRaw: string,
  newDescriptionRaw: string,
  existing: MediaFolderRecord[],
  assetsInFolder: MediaAssetRecord[],
): Promise<void> {
  const name = newNameRaw.trim().slice(0, 60);
  if (name.length < 2) throw new Error('Folder name must be at least 2 characters.');
  const slug = slugifyId(name).slice(0, 64);
  if (
    existing.some(
      (f) => f.id !== folder.id && (f.name.trim().toLowerCase() === name.toLowerCase() || f.slug.toLowerCase() === slug),
    )
  ) {
    throw new Error(`Another folder named "${name}" already exists.`);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'mediaFolders', folder.id), {
    name,
    slug,
    description: newDescriptionRaw.trim().slice(0, 240),
    updatedAt: serverTimestamp(),
  });

  // Update folder label on all existing media items inside it (never modifies URLs/IDs!)
  if (name !== folder.name && assetsInFolder.length > 0) {
    for (const asset of assetsInFolder) {
      batch.update(doc(db, 'mediaAssets', asset.id), {
        folder: name,
        updatedAt: serverTimestamp(),
      });
    }
  }
  await batch.commit();
  await logAudit(
    'rename_media_folder',
    'mediaFolder',
    folder.id,
    `Renamed media folder "${folder.name}" to "${name}" (${assetsInFolder.length} item(s) updated).`,
  );
}

export async function deleteEmptyMediaFolder(
  folder: MediaFolderRecord,
  assetsInFolderCount: number,
): Promise<void> {
  if (assetsInFolderCount > 0) {
    throw new Error(
      `Cannot delete "${folder.name}" while ${assetsInFolderCount} file(s) are inside it. Move those files first.`,
    );
  }
  await deleteDoc(doc(db, 'mediaFolders', folder.id));
  await logAudit('delete_media_folder', 'mediaFolder', folder.id, `Deleted empty media folder "${folder.name}".`);
}

// --- Media Asset Upload / Replace / Edit / Delete ---

export async function uploadMediaAssetFile(params: {
  file: File;
  title?: string;
  folder: string;
  visibility?: MediaVisibility;
  altText?: string;
  caption?: string;
  description?: string;
  tags?: string[];
  existingId?: string;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<MediaAssetRecord> {
  const { file, existingId, onProgress } = params;
  const folder = params.folder.trim().slice(0, 60) || 'General Media';
  const rawMime = inferMimeFromFile(file);
  if (!rawMime || !ALL_ALLOWED_MIMES.includes(rawMime as (typeof ALL_ALLOWED_MIMES)[number])) {
    throw new Error(`Unsupported file type (${file.name}). Allowed: PNG, JPEG, WEBP, GIF, sanitized SVG, PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, CSV, and HTTPS video links.`);
  }

  onProgress?.(15, 'Validating file on server...');
  const serverCheck = await validateMediaOnServer({
    fileName: file.name,
    mimeType: rawMime,
    sizeBytes: file.size,
    folder,
  });

  const mediaKind = serverCheck.mediaKind;
  const visibility: MediaVisibility =
    params.visibility || (folder.toLowerCase() === 'client documents' ? 'private' : serverCheck.visibility);

  let finalBlob: Blob = file;
  let finalMime = rawMime;
  let finalFileName = serverCheck.safeFileName;

  if (rawMime === 'image/svg+xml') {
    onProgress?.(35, 'Sanitizing SVG markup...');
    const svgText = await file.text();
    const clean = await sanitizeSvgOnServer(svgText);
    finalBlob = new Blob([clean.sanitizedSvg], { type: 'image/svg+xml' });
    finalMime = 'image/svg+xml';
  } else if (rawMime === 'image/png' || rawMime === 'image/jpeg' || rawMime === 'image/webp') {
    if (file.size > MAX_INLINE_MEDIA_BYTES) {
      onProgress?.(35, 'Optimizing image size...');
      const compressed = await compressImageIfNeeded(file);
      finalBlob = compressed;
      finalMime = compressed.type.toLowerCase();
      finalFileName = compressed.name.slice(0, 180);
    }
  } else if (finalBlob.size > MAX_INLINE_MEDIA_BYTES) {
    throw new Error(
      `Inline persistent storage supports up to 500 KB for this file type (${Math.ceil(finalBlob.size / 1024)} KB). Use an HTTPS URL instead.`,
    );
  }

  onProgress?.(60, 'Encoding for persistent storage...');
  const dataBase64 = await readFileAsBase64(finalBlob);
  if (dataBase64.length > MAX_INLINE_MEDIA_BASE64_LEN) {
    throw new Error('Encoded file exceeds the safe Firestore document size limit (500 KB).');
  }

  const assetId = existingId || generateMediaId(mediaKind === 'document' ? 'doc' : 'img');
  const url = existingId ? `/media/${assetId}?v=${Date.now()}` : `/media/${assetId}`;
  const displayName = (params.title || file.name.replace(/\.[^.]+$/, '')).trim().slice(0, 140) || 'Untitled Media';
  const originalFileName = file.name.trim().slice(0, 180) || finalFileName;
  const uploadedBy = (auth.currentUser?.email || auth.currentUser?.uid || 'admin').slice(0, 160);
  const cleanTagList = cleanTags(params.tags);

  onProgress?.(82, 'Saving metadata and file...');
  try {
    const batch = writeBatch(db);
    const metaRef = doc(db, 'mediaAssets', assetId);
    const contentRef = doc(db, 'mediaAssets', assetId, 'content', 'data');

    const metaUpdate: Record<string, unknown> = {
      title: displayName,
      folder,
      fileName: finalFileName,
      originalFileName,
      mimeType: finalMime,
      mediaKind,
      sizeBytes: finalBlob.size,
      storageType: 'inline',
      url,
      visibility,
      status: 'active',
      uploadedBy,
      updatedAt: serverTimestamp(),
    };
    if (params.altText !== undefined) metaUpdate.altText = params.altText.trim().slice(0, 240);
    if (params.caption !== undefined) metaUpdate.caption = params.caption.trim().slice(0, 320);
    if (params.description !== undefined) metaUpdate.description = params.description.trim().slice(0, 1000);
    if (params.tags !== undefined) metaUpdate.tags = cleanTagList;

    if (existingId) {
      batch.update(metaRef, metaUpdate);
    } else {
      batch.set(metaRef, {
        id: assetId,
        ...metaUpdate,
        altText: params.altText?.trim().slice(0, 240) || '',
        caption: params.caption?.trim().slice(0, 320) || '',
        description: params.description?.trim().slice(0, 1000) || '',
        tags: cleanTagList,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(contentRef, {
      assetId,
      mimeType: finalMime,
      visibility,
      dataBase64,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    if (mediaKind === 'image') {
      primeMediaCache(assetId, `data:${finalMime};base64,${dataBase64}`, url);
    } else {
      invalidateMediaCache(assetId);
    }

    await logAudit(
      existingId ? 'replace_media' : 'upload_media',
      'media',
      assetId,
      `${existingId ? 'Replaced' : 'Uploaded'} ${mediaKind} "${displayName}" (${formatFileSize(finalBlob.size)}, ${visibility}) in "${folder}".`,
    );

    onProgress?.(100, 'Done');
    return {
      id: assetId,
      title: displayName,
      folder,
      fileName: finalFileName,
      originalFileName,
      mimeType: finalMime,
      mediaKind,
      sizeBytes: finalBlob.size,
      storageType: 'inline',
      url,
      altText: params.altText?.trim().slice(0, 240) || '',
      caption: params.caption?.trim().slice(0, 320) || '',
      description: params.description?.trim().slice(0, 1000) || '',
      tags: cleanTagList,
      uploadedBy,
      visibility,
      status: 'active',
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, `mediaAssets/${assetId}`);
  }
}

export async function saveExternalMediaRecord(params: {
  title: string;
  folder: string;
  externalUrl: string;
  mediaKind?: MediaFileCategory;
  visibility?: MediaVisibility;
  altText?: string;
  caption?: string;
  description?: string;
  tags?: string[];
  existingId?: string;
}): Promise<MediaAssetRecord> {
  const url = params.externalUrl.trim();
  if (!/^https:\/\/.+/i.test(url) || !isValidSafeUrl(url)) {
    throw new Error('External media link must be a valid URL starting with https://');
  }
  if (url.length > MAX_MEDIA_URL_LEN) {
    throw new Error(`Media URL exceeds maximum length (${MAX_MEDIA_URL_LEN} characters).`);
  }

  const cleanTitle = params.title.trim().slice(0, 140);
  if (!cleanTitle) throw new Error('Enter a display name for this media link.');
  const folder = params.folder.trim().slice(0, 60) || 'General Media';
  const fileName = url.split('/').pop()?.split('?')[0]?.slice(0, 180) || 'external-media';
  const mediaKind = params.mediaKind || classifyMediaKind('', fileName, url);
  const mimeType =
    mediaKind === 'video' ? 'video/external' : mediaKind === 'document' ? 'application/external' : 'image/external';
  const visibility: MediaVisibility =
    params.visibility || (folder.toLowerCase() === 'client documents' ? 'private' : 'public');
  const uploadedBy = (auth.currentUser?.email || auth.currentUser?.uid || 'admin').slice(0, 160);
  const assetId = params.existingId || generateMediaId(mediaKind === 'video' ? 'vid' : 'ext');
  const cleanTagList = cleanTags(params.tags);

  try {
    const payload = {
      title: cleanTitle,
      folder,
      fileName,
      originalFileName: fileName,
      mimeType,
      mediaKind,
      sizeBytes: 0,
      storageType: 'external' as const,
      url,
      altText: params.altText?.trim().slice(0, 240) || '',
      caption: params.caption?.trim().slice(0, 320) || '',
      description: params.description?.trim().slice(0, 1000) || '',
      tags: cleanTagList,
      uploadedBy,
      visibility,
      status: 'active' as const,
      updatedAt: serverTimestamp(),
    };

    if (params.existingId) {
      await updateDoc(doc(db, 'mediaAssets', assetId), payload);
      invalidateMediaCache(assetId);
    } else {
      await setDoc(doc(db, 'mediaAssets', assetId), {
        id: assetId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }

    await logAudit(
      params.existingId ? 'replace_media' : 'create_media',
      'media',
      assetId,
      `${params.existingId ? 'Replaced' : 'Linked'} external ${mediaKind} "${cleanTitle}" in "${folder}".`,
    );

    return {
      id: assetId,
      ...payload,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    return handleFirestoreError(err, OperationType.WRITE, `mediaAssets/${assetId}`);
  }
}

export async function updateMediaAssetDetails(
  asset: MediaAssetRecord,
  updates: {
    title: string;
    folder: string;
    altText: string;
    caption: string;
    description: string;
    tags: string[];
    visibility: MediaVisibility;
    status: MediaAssetStatus;
  },
): Promise<void> {
  const title = updates.title.trim().slice(0, 140);
  if (!title) throw new Error('Display name is required.');
  const folder = updates.folder.trim().slice(0, 60) || 'General Media';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'mediaAssets', asset.id), {
      title,
      folder,
      altText: updates.altText.trim().slice(0, 240),
      caption: updates.caption.trim().slice(0, 320),
      description: updates.description.trim().slice(0, 1000),
      tags: cleanTags(updates.tags),
      visibility: updates.visibility,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });

    // Keep visibility synced on inline content document so private docs are protected in Firestore rules
    if (asset.storageType === 'inline' && (asset.visibility || 'public') !== updates.visibility) {
      batch.update(doc(db, 'mediaAssets', asset.id, 'content', 'data'), {
        visibility: updates.visibility,
      });
    }

    await batch.commit();
    await logAudit(
      'update_media',
      'media',
      asset.id,
      `Updated "${title}" (folder: "${folder}", visibility: ${updates.visibility}, status: ${updates.status}).`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `mediaAssets/${asset.id}`);
  }
}

export async function fetchMediaBlobUrlForPreview(asset: MediaAssetRecord): Promise<string | null> {
  if (asset.storageType === 'external') {
    return isValidSafeUrl(asset.url) ? asset.url : null;
  }
  const assetId = extractMediaAssetId(asset.url) || asset.id;
  const payload = await fetchMediaRawPayload(assetId);
  if (!payload) return null;
  const binary = atob(payload.dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: payload.mimeType });
  return URL.createObjectURL(blob);
}

// --- Safe Delete Reference Scanner ---

function scanObjectUrls(
  obj: unknown,
  needle: string,
  pathPrefix: string,
  hits: Array<{ field: string }>,
): void {
  if (!obj) return;
  if (typeof obj === 'string') {
    if (obj.trim() === needle || obj.includes(needle)) {
      hits.push({ field: pathPrefix });
    }
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => scanObjectUrls(item, needle, `${pathPrefix}[${idx}]`, hits));
    return;
  }
  if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (typeof v === 'string' && /url|image|logo|banner|icon|favicon/i.test(k)) {
        if (v.trim() === needle || v.includes(needle)) {
          hits.push({ field: pathPrefix ? `${pathPrefix}.${k}` : k });
        }
      } else if (typeof v === 'object' && v !== null) {
        scanObjectUrls(v, needle, pathPrefix ? `${pathPrefix}.${k}` : k, hits);
      }
    }
  }
}

export async function findMediaAssetReferences(params: {
  asset: MediaAssetRecord;
  services: ServiceItem[];
  portfolio: PortfolioItem[];
  blogPosts: BlogPostRecord[];
  settings: SiteSettings | null;
}): Promise<MediaReferenceHit[]> {
  const { asset, services, portfolio, blogPosts, settings } = params;
  const needle = asset.url.trim();
  if (!needle) return [];
  const hits: MediaReferenceHit[] = [];

  // 1. Homepage CMS (both draft and published)
  try {
    const [pubSnap, draftSnap] = await Promise.all([
      getDoc(doc(db, 'homepageConfigs', 'published')),
      getDoc(doc(db, 'homepageConfigs', 'draft')),
    ]);
    for (const [label, snap] of [
      ['Published Homepage', pubSnap],
      ['Draft Homepage', draftSnap],
    ] as const) {
      if (snap.exists()) {
        const subHits: Array<{ field: string }> = [];
        scanObjectUrls(snap.data() as HomepageConfigRecord, needle, '', subHits);
        for (const h of subHits) {
          hits.push({ module: 'Homepage CMS', label, field: h.field });
        }
      }
    }
  } catch {
    // Non-fatal if homepage config does not exist yet
  }

  const assetIdNeedle = asset.id.trim();
  const matchesAssetUrl = (candidate?: string): boolean => {
    if (!candidate) return false;
    const trimmed = candidate.trim();
    if (trimmed === needle) return true;
    const candId = extractMediaAssetId(trimmed);
    return Boolean(candId && assetIdNeedle && candId === assetIdNeedle);
  };

  // 2. Services
  for (const svc of services) {
    if (matchesAssetUrl(svc.imageUrl)) {
      hits.push({ module: 'Services', label: svc.title, field: 'Primary image' });
    }
    if (matchesAssetUrl(svc.ogImageUrl)) {
      hits.push({ module: 'Services', label: svc.title, field: 'Social sharing image' });
    }
    if ((svc.galleryUrls || []).some((u) => matchesAssetUrl(u))) {
      hits.push({ module: 'Services', label: svc.title, field: 'Gallery image' });
    }
  }

  // 3. Portfolio
  for (const item of portfolio) {
    if (item.coverImageUrl === needle || (assetIdNeedle && item.mainMediaId === assetIdNeedle)) {
      hits.push({ module: 'Portfolio', label: item.title, field: 'Main featured image' });
    }
    if (item.thumbnailUrl === needle || (assetIdNeedle && item.thumbnailMediaId === assetIdNeedle)) {
      hits.push({ module: 'Portfolio', label: item.title, field: 'Thumbnail image' });
    }
    const galleryMatched =
      (item.galleryUrls || []).includes(needle) ||
      (item.galleryItems || []).some(
        (g) => g.url === needle || (assetIdNeedle && g.mediaId === assetIdNeedle),
      );
    if (galleryMatched) {
      hits.push({ module: 'Portfolio', label: item.title, field: 'Gallery image' });
    }
    if (item.videoUrl === needle) {
      hits.push({ module: 'Portfolio', label: item.title, field: 'Video' });
    }
    if (item.documentUrl === needle) {
      hits.push({ module: 'Portfolio', label: item.title, field: 'Document' });
    }
  }

  // 4. Blog
  for (const post of blogPosts) {
    if (post.featuredImageUrl === needle) {
      hits.push({ module: 'Blog', label: post.title, field: 'Featured image' });
    }
  }

  // 5. Site Settings / Website Info
  if (settings) {
    const subHits: Array<{ field: string }> = [];
    scanObjectUrls(settings, needle, '', subHits);
    for (const h of subHits) {
      hits.push({ module: 'Website Info', label: 'Site Settings', field: h.field });
    }
  }

  return hits;
}

export async function deleteMediaAssetSafely(
  asset: MediaAssetRecord,
  references: MediaReferenceHit[],
): Promise<void> {
  if (references.length > 0) {
    throw new Error(
      `This file is currently used in ${references.length} place(s). Remove those references or archive it instead.`,
    );
  }
  try {
    if (asset.storageType === 'inline') {
      await deleteDoc(doc(db, 'mediaAssets', asset.id, 'content', 'data')).catch(() => undefined);
    }
    await deleteDoc(doc(db, 'mediaAssets', asset.id));
    invalidateMediaCache(asset.id);
    await logAudit('delete_media', 'media', asset.id, `Safely deleted unused media "${asset.title}".`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `mediaAssets/${asset.id}`);
  }
}
