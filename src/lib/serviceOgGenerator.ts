import type { ServiceItem } from '../types/models';
import { getServiceImage } from '../data/defaults';
import { extractMediaAssetId, fetchMediaRawPayload, uploadInlineMediaAsset } from './cmsRepository';
import { CANONICAL_SITE_ORIGIN } from './routing';
import { getServiceOgImageUrl, hasStaticOgCard, normalizeServiceSlug } from './share';

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
const MAX_OG_JPEG_BYTES = 460 * 1024; // Comfortably below Firestore 500 KB inline limit

export interface GeneratedOgResult {
  ok: true;
  ogImageUrl: string;
  assetId: string;
  sizeBytes: number;
  width: number;
  height: number;
}

export interface GeneratedOgFailure {
  ok: false;
  error: string;
  fallbackUrl: string;
}

export type ServiceOgGenerationResult = GeneratedOgResult | GeneratedOgFailure;

/**
 * Generates clean SEO title and meta description defaults when an administrator leaves them blank.
 * Existing custom SEO values are always preserved verbatim.
 */
export function buildAutoServiceSeoDefaults(service: Pick<ServiceItem, 'title' | 'shortSummary' | 'description' | 'seoTitle' | 'metaDescription'>) {
  const title = service.title.trim();
  const existingSeoTitle = (service.seoTitle || '').trim();
  const seoTitle = existingSeoTitle || `${title} | Genius Digital`.slice(0, 120);

  const existingMetaDesc = (service.metaDescription || '').trim();
  if (existingMetaDesc) {
    return { seoTitle, metaDescription: existingMetaDesc.slice(0, 300) };
  }

  const base = (service.shortSummary || service.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  const titleEndsInService = /\bservices?$/i.test(title);
  const cta = titleEndsInService
    ? `Explore ${title} and contact Genius Digital for a quotation.`
    : `Explore our ${title} service and contact Genius Digital for a quotation.`;
  const raw = base
    ? `${base} ${cta}`
    : `Professional ${title} services by Genius Digital. ${cta}`;
  const normalized = raw.replace(/\s+/g, ' ').trim();
  const metaDescription =
    normalized.length > 220
      ? `${normalized.slice(0, 217).replace(/[\s,.;:-]+$/, '')}...`
      : normalized;

  return { seoTitle, metaDescription: metaDescription.slice(0, 300) };
}

/**
 * Resolves the fallback OG image URL that crawlers will receive if auto-generation fails or hasn't completed.
 */
export function getFallbackOgPreviewUrl(service: ServiceItem): string {
  return getServiceOgImageUrl({
    id: service.id,
    slug: service.slug || service.id,
    title: service.title,
    category: service.category,
    shortSummary: service.shortSummary,
    description: service.description,
    imageUrl: service.imageUrl,
    ogImageUrl: service.ogImageUrl,
    kind: 'service',
  });
}

export function shouldAutoGenerateOgPreview(service: ServiceItem, isNew: boolean): boolean {
  const hasCustomOg = Boolean((service.ogImageUrl || '').trim());
  if (hasCustomOg) return false;
  const slug = normalizeServiceSlug(service.slug || service.id);
  if (hasStaticOgCard(slug)) return false;
  return isNew || service.publicationStatus === 'published' || service.active;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines) break;
      current = word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Ellipsize last line if text exceeded maxLines
  const consumed = lines.join(' ').split(/\s+/).filter(Boolean).length;
  if (consumed < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 3 && ctx.measureText(`${last}...`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last.replace(/[\s,.;:-]+$/, '')}...`;
  }
  return lines;
}

function loadCorsSafeImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(val);
      }
    };
    const timer = setTimeout(() => finish(null), 4500);
    if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

async function resolveCoverImageForCanvas(service: ServiceItem): Promise<HTMLImageElement | null> {
  const candidates = [service.imageUrl, getServiceImage(service)].filter(
    (u): u is string => Boolean(u && u.trim()),
  );
  for (const raw of candidates) {
    const clean = raw.trim();
    const mediaId = extractMediaAssetId(clean);
    if (mediaId) {
      try {
        const rawPayload = await fetchMediaRawPayload(mediaId);
        if (rawPayload && rawPayload.mimeType.startsWith('image/') && rawPayload.dataBase64) {
          const dataUrl = `data:${rawPayload.mimeType};base64,${rawPayload.dataBase64}`;
          const loaded = await loadCorsSafeImage(dataUrl);
          if (loaded) return loaded;
        }
      } catch {
        // Ignore media fetch failure and fall back to next candidate or geometric art
      }
      continue;
    }
    const loaded = await loadCorsSafeImage(clean);
    if (loaded) return loaded;
  }
  return null;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a crisp 1200x630 branded Genius Digital social preview JPEG in the browser
 * and returns a File ready for upload to Media Library.
 */
export async function renderServiceOgCardFile(service: ServiceItem): Promise<File> {
  if (typeof document === 'undefined') {
    throw new Error('Browser canvas is required to generate a service preview image.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = OG_IMAGE_WIDTH;
  canvas.height = OG_IMAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }

  // 1. Base brand gradient (Midnight Ocean -> Deep Teal)
  const bg = ctx.createLinearGradient(0, 0, OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT);
  bg.addColorStop(0, '#091929');
  bg.addColorStop(0.58, '#0D2130');
  bg.addColorStop(1, '#0F2532');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT);

  // 2. Right visual panel (cover photo if CORS-safe, otherwise bespoke geometric visual)
  const panelX = 720;
  const coverImg = await resolveCoverImageForCanvas(service);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(panelX + 52, 0);
  ctx.lineTo(OG_IMAGE_WIDTH, 0);
  ctx.lineTo(OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT);
  ctx.lineTo(panelX, OG_IMAGE_HEIGHT);
  ctx.closePath();
  ctx.clip();

  if (coverImg && coverImg.naturalWidth > 0 && coverImg.naturalHeight > 0) {
    const targetW = OG_IMAGE_WIDTH - panelX;
    const targetH = OG_IMAGE_HEIGHT;
    const imgRatio = coverImg.naturalWidth / coverImg.naturalHeight;
    const boxRatio = targetW / targetH;
    let drawW = targetW;
    let drawH = targetH;
    let offsetX = panelX;
    let offsetY = 0;
    if (imgRatio > boxRatio) {
      drawW = targetH * imgRatio;
      offsetX = panelX - (drawW - targetW) / 2;
    } else {
      drawH = targetW / imgRatio;
      offsetY = -(drawH - targetH) / 2;
    }
    try {
      ctx.drawImage(coverImg, offsetX, offsetY, drawW, drawH);
      // Dark readability wash matching brand colors
      const overlay = ctx.createLinearGradient(panelX, 0, OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT);
      overlay.addColorStop(0, 'rgba(9, 25, 41, 0.58)');
      overlay.addColorStop(0.5, 'rgba(15, 37, 50, 0.28)');
      overlay.addColorStop(1, 'rgba(9, 25, 41, 0.45)');
      ctx.fillStyle = overlay;
      ctx.fillRect(panelX, 0, targetW, targetH);
    } catch {
      // Fallback fill if drawImage fails
      ctx.fillStyle = '#0F2532';
      ctx.fillRect(panelX, 0, targetW, targetH);
    }
  } else {
    // Bespoke geometric brand graphic
    const panelGrad = ctx.createLinearGradient(panelX, 0, OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT);
    panelGrad.addColorStop(0, '#0F2532');
    panelGrad.addColorStop(1, '#091929');
    ctx.fillStyle = panelGrad;
    ctx.fillRect(panelX, 0, OG_IMAGE_WIDTH - panelX, OG_IMAGE_HEIGHT);

    // Subtle concentric mint arcs
    ctx.strokeStyle = 'rgba(0, 246, 197, 0.16)';
    ctx.lineWidth = 2;
    for (const radius of [120, 190, 260, 330]) {
      ctx.beginPath();
      ctx.arc(OG_IMAGE_WIDTH - 40, OG_IMAGE_HEIGHT / 2, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    const glow = ctx.createRadialGradient(
      OG_IMAGE_WIDTH - 180,
      OG_IMAGE_HEIGHT / 2,
      10,
      OG_IMAGE_WIDTH - 180,
      OG_IMAGE_HEIGHT / 2,
      260,
    );
    glow.addColorStop(0, 'rgba(0, 246, 197, 0.28)');
    glow.addColorStop(1, 'rgba(0, 191, 165, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(panelX, 0, OG_IMAGE_WIDTH - panelX, OG_IMAGE_HEIGHT);
  }
  ctx.restore();

  // Diagonal Electric Mint accent stripe separating left copy & right visual
  ctx.strokeStyle = '#00F6C5';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(panelX + 52, 0);
  ctx.lineTo(panelX, OG_IMAGE_HEIGHT);
  ctx.stroke();

  // Top mint accent bar
  const topBar = ctx.createLinearGradient(0, 0, 720, 0);
  topBar.addColorStop(0, '#00F6C5');
  topBar.addColorStop(1, '#00BFA5');
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, OG_IMAGE_WIDTH, 6);

  // Subtle ambient mint glow behind left panel
  const leftGlow = ctx.createRadialGradient(140, 130, 10, 140, 130, 340);
  leftGlow.addColorStop(0, 'rgba(0, 246, 197, 0.12)');
  leftGlow.addColorStop(1, 'rgba(0, 246, 197, 0)');
  ctx.fillStyle = leftGlow;
  ctx.fillRect(0, 0, 720, OG_IMAGE_HEIGHT);

  // 3. Brand header (left top)
  const padX = 64;
  drawRoundedRect(ctx, padX, 56, 36, 36, 8);
  ctx.fillStyle = '#00F6C5';
  ctx.fill();
  ctx.fillStyle = '#091929';
  ctx.font = '800 21px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('G', padX + 10, 82);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('GENIUS', padX + 50, 81);
  ctx.fillStyle = '#00F6C5';
  ctx.font = '700 22px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('DIGITAL', padX + 142, 81);

  // 4. Category tag
  const categoryLabel = (service.category || 'Digital Service').toUpperCase().slice(0, 42);
  ctx.font = '700 14px Inter, system-ui, -apple-system, sans-serif';
  const catWidth = Math.min(580, ctx.measureText(categoryLabel).width + 30);
  drawRoundedRect(ctx, padX, 130, catWidth, 34, 6);
  ctx.fillStyle = 'rgba(0, 246, 197, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 246, 197, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#00F6C5';
  ctx.fillText(categoryLabel, padX + 15, 152);

  // 5. Auto-sized Service Title (max 3 lines)
  const cleanTitle = service.title.trim() || 'Digital Service';
  const titleFontSize = cleanTitle.length > 42 ? 40 : cleanTitle.length > 26 ? 48 : 56;
  ctx.font = `800 ${titleFontSize}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  const titleLines = wrapCanvasText(ctx, cleanTitle, 610, 3);
  const titleLineHeight = Math.round(titleFontSize * 1.15);
  let y = 230;
  for (const line of titleLines) {
    ctx.fillText(line, padX, y);
    y += titleLineHeight;
  }

  // 6. Short Summary (max 3 lines)
  const summaryText = (service.metaDescription || service.shortSummary || service.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  ctx.font = '400 22px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#D5E2EA';
  const summaryLines = wrapCanvasText(ctx, summaryText, 595, 3);
  let sy = Math.max(y + 18, 345);
  for (const line of summaryLines) {
    ctx.fillText(line, padX, sy);
    sy += 32;
  }

  // 7. Bottom divider + canonical URL + CTA label
  ctx.strokeStyle = 'rgba(0, 191, 165, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, 535);
  ctx.lineTo(665, 535);
  ctx.stroke();

  const slug = normalizeServiceSlug(service.slug || service.id);
  ctx.font = '500 17px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#00F6C5';
  const urlDisplay = `${CANONICAL_SITE_ORIGIN.replace(/^https?:\/\//, '')}/services/${slug}`;
  ctx.fillText(urlDisplay.length > 48 ? `${urlDisplay.slice(0, 45)}...` : urlDisplay, padX, 574);

  ctx.font = '700 13px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#AABBC7';
  ctx.fillText('KENYA  ·  SERVICES & QUOTATIONS', padX, 600);

  // 8. Export as JPEG under Firestore 500 KB inline limit (always exact 1200x630)
  const qualities = [0.9, 0.82, 0.74, 0.64, 0.54];
  let blob: Blob | null = null;
  for (const q of qualities) {
    try {
      const candidate = await canvasToJpegBlob(canvas, q);
      if (candidate) {
        blob = candidate;
        if (candidate.size <= MAX_OG_JPEG_BYTES) break;
      }
    } catch {
      throw new Error('Could not export the generated social preview image (canvas security restriction).');
    }
  }
  if (!blob) {
    throw new Error('Browser failed to encode the 1200×630 JPEG preview image.');
  }
  if (blob.size > 500 * 1024) {
    throw new Error(`Generated preview image is too large (${Math.round(blob.size / 1024)} KB). Upload a smaller custom OG image.`);
  }

  return new File([blob], `og-${slug || 'service'}.jpg`, { type: 'image/jpeg' });
}

/**
 * Generates a 1200x630 branded JPEG preview card for a service and stores it in Media Library
 * so /api/media-og/:assetId serves it publicly over HTTPS to social crawlers.
 * Never throws: returns a structured failure with fallbackUrl so service creation/publishing can proceed.
 */
export async function generateAndUploadServiceOgImage(
  service: ServiceItem,
  existingAssetId?: string,
): Promise<ServiceOgGenerationResult> {
  const fallbackUrl = getFallbackOgPreviewUrl(service);
  try {
    const file = await renderServiceOgCardFile(service);
    const asset = await uploadInlineMediaAsset({
      file,
      title: `${service.title.trim() || 'Service'} OG Preview (1200x630)`,
      folder: 'Services',
      existingId: existingAssetId,
    });
    return {
      ok: true,
      ogImageUrl: asset.url,
      assetId: asset.id,
      sizeBytes: asset.sizeBytes,
      width: OG_IMAGE_WIDTH,
      height: OG_IMAGE_HEIGHT,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Preview generation failed.';
    return {
      ok: false,
      error: rawMsg,
      fallbackUrl,
    };
  }
}
