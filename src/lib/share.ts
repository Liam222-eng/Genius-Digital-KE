import { CANONICAL_SITE_ORIGIN, buildRoutePath } from './routing';
import { getServiceImage } from '../data/defaults';

export interface ShareableService {
  id: string;
  slug: string;
  title: string;
  category?: string;
  shortSummary: string;
  description?: string;
  imageUrl?: string;
  ogImageUrl?: string;
  kind?: 'service' | 'cyber';
  seoTitle?: string;
  seoDescription?: string;
  metaDescription?: string;
}

/**
 * Known slugs that have a dedicated 1200x630 static JPEG preview card in /public/og-services/.
 * Any newly added service slug automatically falls back to its public image URL, /api/media-og/:id, or /og-image.png.
 */
const STATIC_OG_SLUGS = new Set<string>([
  'api-integration',
  'ats-cv-preparation',
  'backend-development',
  'birth-certificate-assistance',
  'brand-identity-design',
  'branding-logo-design',
  'business-branding',
  'business-cards',
  'business-registration-services',
  'business-reporting',
  'company-profiles',
  'custom-business-systems',
  'dashboard-design',
  'data-analysis',
  'data-cleaning',
  'data-visualisation',
  'database-design-management',
  'digital-illustrations',
  'digital-marketing',
  'digital-strategy',
  'ecitizen-services',
  'frontend-development',
  'full-stack-development',
  'good-conduct-applications',
  'graphic-design',
  'immigration-passport-assistance',
  'kra-services',
  'logo-design',
  'marketing-materials',
  'ntsa-services',
  'online-application-assistance',
  'online-business-support',
  'other-online-cyber-services',
  'posters-and-flyers',
  'social-media-graphics',
  'social-media-management',
  'software-development',
  'technology-solutions',
  'ui-design',
  'ui-ux-design',
  'visual-communication',
  'web-application-development',
  'website-design',
  'website-development',
  'website-hosting-deployment',
  'website-maintenance',
]);

export function normalizeServiceSlug(slugOrId: string): string {
  return String(slugOrId || '')
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
}

export function getServiceShareUrl(slug: string, kind: 'service' | 'cyber' = 'service'): string {
  const cleanSlug = normalizeServiceSlug(slug);
  const path =
    kind === 'cyber'
      ? buildRoutePath('cyber-services', { cyberSlug: cleanSlug })
      : buildRoutePath('services', { serviceSlug: cleanSlug });
  return `${CANONICAL_SITE_ORIGIN}${path}`;
}

export function hasStaticOgCard(slugOrId: string): boolean {
  return STATIC_OG_SLUGS.has(normalizeServiceSlug(slugOrId));
}

function resolvePublicImageCandidate(raw: string): string | null {
  const clean = (raw || '').trim();
  if (!clean) return null;
  if (/^https:\/\//i.test(clean)) return clean;
  const mediaMatch = clean.match(/^\/media\/([a-zA-Z0-9_-]{1,128})(\?[^#]*)?/i);
  if (mediaMatch) {
    const querySuffix = mediaMatch[2] || '';
    return `${CANONICAL_SITE_ORIGIN}/api/media-og/${encodeURIComponent(mediaMatch[1])}${querySuffix}`;
  }
  if (clean.startsWith('/') && !clean.startsWith('/media/')) {
    return `${CANONICAL_SITE_ORIGIN}${clean}`;
  }
  return null;
}

export function getServiceOgImageUrl(service: ShareableService): string {
  const cleanSlug = normalizeServiceSlug(service.slug || service.id);
  const kind = service.kind || 'service';

  // 1. Admin custom or auto-generated 1200x630 OG image always wins
  const explicitOg = resolvePublicImageCandidate(service.ogImageUrl || '');
  if (explicitOg) return explicitOg;

  // 2. Live Admin Portal service cover image wins over static build-time cards
  const coverUrl = resolvePublicImageCandidate(service.imageUrl || '');
  if (coverUrl) return coverUrl;

  // 3. Pre-generated static 1200x630 JPEG card only when no live image is published
  if (kind === 'service' && STATIC_OG_SLUGS.has(cleanSlug)) {
    return `${CANONICAL_SITE_ORIGIN}/og-services/${encodeURIComponent(cleanSlug)}.jpg`;
  }

  const fallbackPath = getServiceImage(service);
  if (fallbackPath.startsWith('/')) {
    return `${CANONICAL_SITE_ORIGIN}${fallbackPath}`;
  }
  return `${CANONICAL_SITE_ORIGIN}/og-image.png`;
}

export function buildServiceShareMessage(title: string, url: string): string {
  return `Explore ${title} by Genius Digital. Discover our service and contact us for a quotation: ${url}`;
}

export function buildServiceShareTextOnly(title: string): string {
  return `Explore ${title} by Genius Digital. Discover our service and contact us for a quotation.`;
}

export function buildServiceSocialMetadata(service: ShareableService) {
  const kind = service.kind || 'service';
  const cleanSlug = normalizeServiceSlug(service.slug || service.id);
  const canonicalUrl = getServiceShareUrl(cleanSlug, kind);
  const title = service.seoTitle?.trim() || `${service.title} | Genius Digital`;
  const summary = (
    service.seoDescription ||
    service.metaDescription ||
    service.shortSummary ||
    service.description ||
    ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const titleEndsInService = /\bservices?$/i.test(service.title.trim());
  const cta = titleEndsInService
    ? `Explore ${service.title} and contact Genius Digital for a quotation.`
    : `Explore our ${service.title} service and contact Genius Digital for a quotation.`;
  const description = summary
    ? `${summary} ${cta}`.replace(/\s+/g, ' ').slice(0, 220)
    : `Professional ${service.title} services by Genius Digital. ${cta}`;
  const ogImageUrl = getServiceOgImageUrl(service);

  return {
    title,
    description,
    ogImageUrl,
    canonicalUrl,
  };
}

export function buildPlatformShareUrls(service: ShareableService) {
  const kind = service.kind || 'service';
  const cleanSlug = normalizeServiceSlug(service.slug || service.id);
  const url = getServiceShareUrl(cleanSlug, kind);
  const message = buildServiceShareMessage(service.title, url);
  const textOnly = buildServiceShareTextOnly(service.title);

  return {
    url,
    message,
    textOnly,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(message)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(textOnly)}&url=${encodeURIComponent(url)}`,
  };
}

export function isNativeShareSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function triggerNativeShare(service: ShareableService): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!isNativeShareSupported()) return 'unsupported';
  const { url, textOnly } = buildPlatformShareUrls(service);
  try {
    await navigator.share({
      title: `${service.title} | Genius Digital`,
      text: textOnly,
      url,
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export async function copyShareLink(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
