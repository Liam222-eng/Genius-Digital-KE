import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const CANONICAL_ORIGIN = 'https://www.geniusdigital.co.ke';
const FIRESTORE_BASE =
  'https://firestore.googleapis.com/v1/projects/hypnotic-task-0smzh/databases/ai-studio-fc43086d-5a12-43f1-9303-f4f25f6d5bcb/documents';

let manifestCache = null;
function getManifest() {
  if (manifestCache) return manifestCache;
  try {
    const manifestUrl = new URL('./service-og-manifest.json', import.meta.url);
    const raw = fs.readFileSync(manifestUrl, 'utf8');
    manifestCache = JSON.parse(raw);
  } catch {
    manifestCache = {};
  }
  return manifestCache;
}

const htmlCache = { value: null, expiresAt: 0 };
const liveServiceCache = new Map();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeSlug(raw) {
  try {
    return decodeURIComponent(String(raw || ''))
      .trim()
      .toLowerCase()
      .replace(/^\/+|\/+$/g, '');
  } catch {
    return String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^\/+|\/+$/g, '');
  }
}

function buildDescription(service) {
  const title = service.title || 'Digital Service';
  const summary = String(
    service.seoDescription ||
      service.metaDescription ||
      service.shortSummary ||
      service.description ||
      '',
  )
    .replace(/\s+/g, ' ')
    .trim();
  if (!summary) {
    return `Professional ${title} services by Genius Digital. Explore our service and contact us for a quotation.`;
  }
  const titleEndsInService = /\bservices?$/i.test(title.trim());
  const cta = titleEndsInService
    ? `Explore ${title} and contact Genius Digital for a quotation.`
    : `Explore our ${title} service and contact Genius Digital for a quotation.`;
  const combined = `${summary} ${cta}`.replace(/\s+/g, ' ').trim();
  return combined.length > 220 ? `${combined.slice(0, 217).replace(/[\s,.;:-]+$/, '')}...` : combined;
}

function toPublicImageUrl(rawImg) {
  const clean = String(rawImg || '').trim();
  if (!clean) return null;
  if (/^https:\/\//i.test(clean)) return clean;
  const mediaMatch = clean.match(/^\/media\/([a-zA-Z0-9_-]{1,128})(\?[^#]*)?/i);
  if (mediaMatch) {
    const querySuffix = mediaMatch[2] || '';
    return `${CANONICAL_ORIGIN}/api/media-og/${encodeURIComponent(mediaMatch[1])}${querySuffix}`;
  }
  if (clean.startsWith('/') && !clean.startsWith('/media/')) {
    return `${CANONICAL_ORIGIN}${clean}`;
  }
  return null;
}

function resolveOgImageUrl(service, kind) {
  // 1. Explicit custom or auto-generated 1200x630 OG image from Admin Portal
  const explicitOg = toPublicImageUrl(service.ogImageUrl);
  if (explicitOg) return explicitOg;

  // 2. Live Admin Portal service cover image wins over static build-time cards
  const coverUrl = toPublicImageUrl(service.imageUrl);
  if (coverUrl) return coverUrl;

  // 3. Pre-generated static 1200x630 JPEG card only when no live image is published
  const slug = normalizeSlug(service.slug || service.id);
  const manifest = getManifest();
  if (kind !== 'cyber' && manifest[slug]?.ogImageUrl) {
    return manifest[slug].ogImageUrl;
  }

  // 4. Guaranteed site default 1200x630 image
  return `${CANONICAL_ORIGIN}/og-image.png`;
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveServiceBySlug(slug, kind) {
  const cacheKey = `${kind}:${slug}`;
  const cached = liveServiceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const collectionId = kind === 'cyber' ? 'cyberServiceCatalog' : 'services';
  const filters =
    kind === 'cyber'
      ? [
          { fieldFilter: { field: { fieldPath: 'publicationStatus' }, op: 'EQUAL', value: { stringValue: 'published' } } },
          { fieldFilter: { field: { fieldPath: 'slug' }, op: 'EQUAL', value: { stringValue: slug } } },
        ]
      : [
          { fieldFilter: { field: { fieldPath: 'active' }, op: 'EQUAL', value: { booleanValue: true } } },
          { fieldFilter: { field: { fieldPath: 'slug' }, op: 'EQUAL', value: { stringValue: slug } } },
        ];

  const data = await fetchJsonWithTimeout(
    `${FIRESTORE_BASE}:runQuery`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: { compositeFilter: { op: 'AND', filters } },
          limit: 1,
        },
      }),
    },
    1800,
  );

  let found = null;
  if (Array.isArray(data)) {
    const docEntry = data.find((x) => x.document);
    if (docEntry?.document?.fields) {
      const f = docEntry.document.fields;
      const archived = Boolean(f.archived?.booleanValue);
      const pubStatus = f.publicationStatus?.stringValue;
      if (!archived && (!pubStatus || pubStatus === 'published')) {
        const id = docEntry.document.name.split('/').pop();
        found = {
          id,
          slug: f.slug?.stringValue || id,
          title: f.title?.stringValue || id,
          category: f.category?.stringValue || '',
          shortSummary: f.shortSummary?.stringValue || f.shortDescription?.stringValue || '',
          description: f.description?.stringValue || f.fullDescription?.stringValue || '',
          imageUrl: f.imageUrl?.stringValue || '',
          ogImageUrl: f.ogImageUrl?.stringValue || '',
          seoTitle: f.seoTitle?.stringValue || '',
          seoDescription: f.seoDescription?.stringValue || f.metaDescription?.stringValue || '',
          metaDescription: f.metaDescription?.stringValue || '',
        };
      }
    }
  }

  // Keep server-side cache short so Admin Portal publishes propagate within seconds
  liveServiceCache.set(cacheKey, {
    data: found,
    expiresAt: Date.now() + (found ? 30_000 : 10_000),
  });
  return found;
}

export async function resolveServiceForOg(rawSlug, kind = 'service') {
  const slug = normalizeSlug(rawSlug);
  if (!slug || !/^[a-z0-9_-]{1,128}$/i.test(slug)) return null;

  const manifest = getManifest();
  const staticEntry = kind !== 'cyber' ? manifest[slug] || null : null;

  const live = await fetchLiveServiceBySlug(slug, kind);
  if (live) {
    return {
      ...live,
      ogImageUrl: resolveOgImageUrl(live, kind),
      url:
        kind === 'cyber'
          ? `${CANONICAL_ORIGIN}/cyber-services/${encodeURIComponent(slug)}`
          : `${CANONICAL_ORIGIN}/services/${encodeURIComponent(slug)}`,
    };
  }

  if (staticEntry) {
    return {
      id: staticEntry.id,
      slug: staticEntry.slug,
      title: staticEntry.title,
      category: staticEntry.category,
      shortSummary: staticEntry.shortSummary,
      description: staticEntry.description,
      imageUrl: staticEntry.ogImageUrl,
      ogImageUrl: staticEntry.ogImageUrl,
      url: `${CANONICAL_ORIGIN}/services/${encodeURIComponent(slug)}`,
    };
  }

  return null;
}

export async function loadBaseIndexHtml(reqOrigin) {
  const distIndex = path.join(ROOT_DIR, 'dist', 'index.html');
  if (fs.existsSync(distIndex)) {
    return fs.readFileSync(distIndex, 'utf8');
  }

  const now = Date.now();
  if (htmlCache.value && htmlCache.expiresAt > now) {
    return htmlCache.value;
  }

  // On Vercel serverless, fetch the deployed static index.html from the same origin (no redirect)
  const originCandidates = [reqOrigin, CANONICAL_ORIGIN].filter(
    (u) => typeof u === 'string' && /^https?:\/\//i.test(u),
  );
  for (const origin of originCandidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${origin.replace(/\/+$/, '')}/index.html`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'GeniusDigital-OG-Renderer/1.0' },
      });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        if (html.includes('<div id="root">')) {
          htmlCache.value = html;
          htmlCache.expiresAt = now + 60_000;
          return html;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  const rootIndex = path.join(ROOT_DIR, 'index.html');
  if (fs.existsSync(rootIndex)) {
    return fs.readFileSync(rootIndex, 'utf8');
  }
  return null;
}

function replaceMetaTag(html, attr, key, content) {
  const safeVal = escapeHtml(content);
  const re = new RegExp(`<meta\\s+[^>]*${attr}=["']${key}["'][^>]*>`, 'i');
  const tag = `<meta ${attr}="${key}" content="${safeVal}" />`;
  if (re.test(html)) {
    return html.replace(re, tag);
  }
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

function replaceTitle(html, title) {
  const safeTitle = escapeHtml(title);
  if (/<title[^>]*>[\s\S]*?<\/title>/i.test(html)) {
    return html.replace(/<title[^>]*>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  }
  return html.replace('</head>', `    <title>${safeTitle}</title>\n  </head>`);
}

function replaceCanonical(html, url) {
  const re = /<link\s+[^>]*rel=["']canonical["'][^>]*>/i;
  if (!url) {
    return html.replace(re, '');
  }
  const tag = `<link rel="canonical" href="${escapeHtml(url)}" />`;
  if (re.test(html)) {
    return html.replace(re, tag);
  }
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

export function injectServiceMetadata(baseHtml, service) {
  if (!service) {
    let out = baseHtml;
    out = replaceTitle(out, 'Service Not Found — Genius Digital');
    out = replaceCanonical(out, null);
    out = replaceMetaTag(out, 'name', 'robots', 'noindex, nofollow');
    out = replaceMetaTag(out, 'name', 'description', 'The requested Genius Digital service could not be found.');
    out = replaceMetaTag(out, 'property', 'og:title', 'Service Not Found | Genius Digital');
    out = replaceMetaTag(out, 'property', 'og:description', 'Explore all digital, creative, data, and online assistance services at Genius Digital.');
    return out;
  }

  const title = service.seoTitle?.trim() || `${service.title} | Genius Digital`;
  const description = buildDescription(service);
  const ogImageUrl = service.ogImageUrl || `${CANONICAL_ORIGIN}/og-image.png`;
  const canonicalUrl = service.url;
  const altText = `${service.title} — Genius Digital service preview`;

  let out = baseHtml;
  out = replaceTitle(out, title);
  out = replaceMetaTag(out, 'name', 'description', description);
  out = replaceCanonical(out, canonicalUrl);
  out = replaceMetaTag(out, 'property', 'og:type', 'website');
  out = replaceMetaTag(out, 'property', 'og:title', title);
  out = replaceMetaTag(out, 'property', 'og:description', description);
  out = replaceMetaTag(out, 'property', 'og:url', canonicalUrl);
  out = replaceMetaTag(out, 'property', 'og:site_name', 'Genius Digital');
  out = replaceMetaTag(out, 'property', 'og:image', ogImageUrl);
  out = replaceMetaTag(out, 'property', 'og:image:width', '1200');
  out = replaceMetaTag(out, 'property', 'og:image:height', '630');
  out = replaceMetaTag(out, 'property', 'og:image:alt', altText);
  out = replaceMetaTag(out, 'name', 'twitter:card', 'summary_large_image');
  out = replaceMetaTag(out, 'name', 'twitter:title', title);
  out = replaceMetaTag(out, 'name', 'twitter:description', description);
  out = replaceMetaTag(out, 'name', 'twitter:image', ogImageUrl);
  out = replaceMetaTag(out, 'name', 'twitter:image:alt', altText);

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: service.title,
    description,
    url: canonicalUrl,
    image: ogImageUrl,
    serviceType: service.category || service.title,
    provider: {
      '@type': 'Organization',
      '@id': `${CANONICAL_ORIGIN}/#organization`,
      name: 'Genius Digital',
      url: `${CANONICAL_ORIGIN}/`,
    },
    areaServed: 'Kenya',
  }).replace(/</g, '\\u003c');

  if (!out.includes('id="gd-service-jsonld"')) {
    out = out.replace(
      '</head>',
      `    <script id="gd-service-jsonld" type="application/ld+json">${jsonLd}</script>\n  </head>`,
    );
  }
  return out;
}

/**
 * @param {{ slug: string; kind?: string; reqOrigin?: string; baseHtmlOverride?: string | null }} options
 */
export async function renderServiceOgHtml({ slug, kind = 'service', reqOrigin = '', baseHtmlOverride = null }) {
  const service = await resolveServiceForOg(slug, kind);
  const baseHtml = baseHtmlOverride || (await loadBaseIndexHtml(reqOrigin));
  if (!baseHtml) {
    return { status: 500, html: '<!doctype html><html><body>Service preview unavailable.</body></html>' };
  }
  const html = injectServiceMetadata(baseHtml, service);
  return { status: service ? 200 : 404, html, service };
}

const ALLOWED_OG_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export async function fetchPublicMediaOgImage(assetId) {
  const cleanId = String(assetId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) return null;

  const meta = await fetchJsonWithTimeout(`${FIRESTORE_BASE}/mediaAssets/${encodeURIComponent(cleanId)}`, {}, 2500);
  if (!meta?.fields) return null;
  const folder = String(meta.fields.folder?.stringValue || '').toLowerCase();
  if (folder === 'client documents') return null;

  const content = await fetchJsonWithTimeout(
    `${FIRESTORE_BASE}/mediaAssets/${encodeURIComponent(cleanId)}/content/data`,
    {},
    3500,
  );
  const mimeType = String(content?.fields?.mimeType?.stringValue || '').toLowerCase();
  const dataBase64 = String(content?.fields?.dataBase64?.stringValue || '');
  if (!ALLOWED_OG_IMAGE_MIMES.has(mimeType) || !dataBase64) return null;

  return {
    mimeType,
    buffer: Buffer.from(dataBase64, 'base64'),
  };
}

const CORE_SITEMAP_ROUTES = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/about', changefreq: 'monthly', priority: '0.8' },
  { path: '/services', changefreq: 'weekly', priority: '0.9' },
  { path: '/cyber-services', changefreq: 'weekly', priority: '0.8' },
  { path: '/portfolio', changefreq: 'weekly', priority: '0.9' },
  { path: '/pricing', changefreq: 'weekly', priority: '0.8' },
  { path: '/blog', changefreq: 'weekly', priority: '0.8' },
  { path: '/quote', changefreq: 'monthly', priority: '0.9' },
  { path: '/contact', changefreq: 'monthly', priority: '0.8' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.4' },
];

export async function getSitemapEntries() {
  const entries = CORE_SITEMAP_ROUTES.map((r) => ({
    loc: `${CANONICAL_ORIGIN}${r.path}`,
    changefreq: r.changefreq,
    priority: r.priority,
    lastmod: null,
  }));
  const seen = new Set(entries.map((e) => e.loc));

  const addEntry = (loc, changefreq, priority, lastmod = null) => {
    if (!seen.has(loc)) {
      seen.add(loc);
      entries.push({ loc, changefreq, priority, lastmod });
    }
  };

  // Fetch all published main services
  const serviceRows = await fetchJsonWithTimeout(
    `${FIRESTORE_BASE}:runQuery`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'services' }],
          where: { fieldFilter: { field: { fieldPath: 'active' }, op: 'EQUAL', value: { booleanValue: true } } },
          limit: 500,
        },
      }),
    },
    2500,
  );

  let foundLiveServices = 0;
  if (Array.isArray(serviceRows)) {
    for (const row of serviceRows) {
      const doc = row?.document;
      if (!doc?.fields) continue;
      const f = doc.fields;
      const archived = Boolean(f.archived?.booleanValue);
      const pubStatus = f.publicationStatus?.stringValue;
      if (archived || (pubStatus && pubStatus !== 'published')) continue;
      const slug = normalizeSlug(f.slug?.stringValue || doc.name.split('/').pop());
      if (!slug || !/^[a-z0-9_-]{1,128}$/i.test(slug)) continue;
      const rawUpdated = f.updatedAt?.timestampValue || doc.updateTime || '';
      const lastmod = rawUpdated ? String(rawUpdated).slice(0, 10) : null;
      addEntry(`${CANONICAL_ORIGIN}/services/${encodeURIComponent(slug)}`, 'weekly', '0.8', lastmod);
      foundLiveServices += 1;
    }
  }

  // Only fall back to static manifest if Firestore query actually failed/timed out (not when validly empty)
  if (!Array.isArray(serviceRows) && foundLiveServices === 0) {
    for (const entry of Object.values(getManifest())) {
      const slug = normalizeSlug(entry.slug || entry.id);
      if (slug) {
        addEntry(`${CANONICAL_ORIGIN}/services/${encodeURIComponent(slug)}`, 'weekly', '0.8', null);
      }
    }
  }

  // Fetch all published defensive cyber services
  const cyberRows = await fetchJsonWithTimeout(
    `${FIRESTORE_BASE}:runQuery`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'cyberServiceCatalog' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'publicationStatus' },
              op: 'EQUAL',
              value: { stringValue: 'published' },
            },
          },
          limit: 200,
        },
      }),
    },
    2500,
  );

  if (Array.isArray(cyberRows)) {
    for (const row of cyberRows) {
      const doc = row?.document;
      if (!doc?.fields) continue;
      const f = doc.fields;
      const slug = normalizeSlug(f.slug?.stringValue || doc.name.split('/').pop());
      if (!slug || !/^[a-z0-9_-]{1,128}$/i.test(slug)) continue;
      const rawUpdated = f.updatedAt?.timestampValue || doc.updateTime || '';
      const lastmod = rawUpdated ? String(rawUpdated).slice(0, 10) : null;
      addEntry(`${CANONICAL_ORIGIN}/cyber-services/${encodeURIComponent(slug)}`, 'weekly', '0.8', lastmod);
    }
  }

  // Fetch all published blog posts
  const blogRows = await fetchJsonWithTimeout(
    `${FIRESTORE_BASE}:runQuery`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'blogPosts' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'published' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
          limit: 200,
        },
      }),
    },
    2500,
  );

  if (Array.isArray(blogRows)) {
    for (const row of blogRows) {
      const doc = row?.document;
      if (!doc?.fields) continue;
      const f = doc.fields;
      const slug = normalizeSlug(f.slug?.stringValue || doc.name.split('/').pop());
      if (!slug || !/^[a-z0-9_-]{1,128}$/i.test(slug)) continue;
      const rawUpdated = f.updatedAt?.timestampValue || f.publishedAt?.stringValue || doc.updateTime || '';
      const lastmod = /^\d{4}-\d{2}-\d{2}/.test(String(rawUpdated)) ? String(rawUpdated).slice(0, 10) : null;
      addEntry(`${CANONICAL_ORIGIN}/blog/${encodeURIComponent(slug)}`, 'monthly', '0.7', lastmod);
    }
  }

  return entries;
}

export async function renderSitemapXml() {
  const entries = await getSitemapEntries();
  const body = entries
    .map((e) => {
      const lastmodTag = e.lastmod ? `<lastmod>${escapeHtml(e.lastmod)}</lastmod>` : '';
      return `  <url><loc>${escapeHtml(e.loc)}</loc>${lastmodTag}<changefreq>${e.changefreq}</changefreq><priority>${e.priority}</priority></url>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

