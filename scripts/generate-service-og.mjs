import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'og-services');
const MANIFEST_PATH = path.join(ROOT, 'server', 'service-og-manifest.json');
const LOGO_PATH = path.join(ROOT, 'public', 'assets', 'aistudio', 'genius-logo-white_d48a2a48.png');
const SITE_ORIGIN = 'https://www.geniusdigital.co.ke';

const IMG = {
  webDesign: path.join(ROOT, 'src/assets/images/service_website_design_1798128796365.jpg'),
  webDev: path.join(ROOT, 'src/assets/images/service_website_development_1798128796234.jpg'),
  uiux: path.join(ROOT, 'src/assets/images/service_uiux_design_1798128796355.jpg'),
  marketing: path.join(ROOT, 'src/assets/images/service_digital_marketing_1798128796645.jpg'),
  data: path.join(ROOT, 'src/assets/images/service_data_analysis_1798128796382.jpg'),
  dataAnalysis: path.join(ROOT, 'public/assets/aistudio/advisory-board-members-team-leaders-gathering-review-project-outcomes_c8229062.jpg'),
  tech: path.join(ROOT, 'src/assets/images/service_technology_solutions_1798128796378.jpg'),
  graphic: path.join(ROOT, 'src/assets/images/og_graphic_design_1798456721799.jpg'),
  brand: path.join(ROOT, 'src/assets/images/og_brand_identity_clean_1798456735547.jpg'),
  software: path.join(ROOT, 'src/assets/images/og_software_dev_1798456721775.jpg'),
  cyber: path.join(ROOT, 'src/assets/images/og_cyber_online_1798456723526.jpg'),
  portfolioWeb: path.join(ROOT, 'src/assets/images/portfolio_web_platform_1798025863058.jpg'),
  portfolioBrand: path.join(ROOT, 'src/assets/images/portfolio_brand_identity_1798025864031.jpg'),
  portfolioUiux: path.join(ROOT, 'src/assets/images/portfolio_uiux_system_1798025864176.jpg'),
  portfolioPrint: path.join(ROOT, 'src/assets/images/portfolio_print_campaign_1798025864377.jpg'),
};

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(text, maxCharsPerLine, maxLines) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) {
        break;
      }
      current = word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  const usedWords = lines.join(' ').split(' ').filter(Boolean).length;
  if (usedWords < words.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.length > maxCharsPerLine - 3
      ? `${last.slice(0, maxCharsPerLine - 3).replace(/[\s,.;:-]+$/, '')}...`
      : `${last.replace(/[\s,.;:-]+$/, '')}...`;
  }
  return lines;
}

function pickImagePath(svc) {
  const key = (svc.slug || svc.id || '').toLowerCase();
  const map = {
    'software-development': IMG.software,
    'website-design': IMG.webDesign,
    'website-development': IMG.webDev,
    'frontend-development': IMG.portfolioWeb,
    'backend-development': IMG.software,
    'full-stack-development': IMG.webDev,
    'ui-ux-design': IMG.uiux,
    'ui-design': IMG.portfolioUiux,
    'web-application-development': IMG.portfolioWeb,
    'database-design-management': IMG.data,
    'website-maintenance': IMG.tech,
    'custom-business-systems': IMG.software,
    'api-integration': IMG.tech,
    'website-hosting-deployment': IMG.tech,
    'technology-solutions': IMG.tech,
    'graphic-design': IMG.graphic,
    'logo-design': IMG.brand,
    'brand-identity-design': IMG.brand,
    'branding-logo-design': IMG.brand,
    'business-branding': IMG.portfolioBrand,
    'marketing-materials': IMG.portfolioPrint,
    'social-media-graphics': IMG.graphic,
    'posters-and-flyers': IMG.portfolioPrint,
    'business-cards': IMG.brand,
    'company-profiles': IMG.portfolioBrand,
    'digital-illustrations': IMG.uiux,
    'visual-communication': IMG.graphic,
    'data-analysis': IMG.dataAnalysis,
    'data-cleaning': IMG.data,
    'data-visualisation': IMG.data,
    'business-reporting': IMG.data,
    'dashboard-design': IMG.portfolioUiux,
    'digital-marketing': IMG.marketing,
    'social-media-management': IMG.marketing,
    'digital-strategy': IMG.marketing,
    'online-business-support': IMG.tech,
    'kra-services': IMG.cyber,
    'ecitizen-services': IMG.cyber,
    'business-registration-services': IMG.cyber,
    'ats-cv-preparation': IMG.portfolioBrand,
    'good-conduct-applications': IMG.cyber,
    'immigration-passport-assistance': IMG.cyber,
    'birth-certificate-assistance': IMG.cyber,
    'ntsa-services': IMG.cyber,
    'online-application-assistance': IMG.cyber,
    'other-online-cyber-services': IMG.cyber,
  };
  if (map[key]) return map[key];

  const text = `${key} ${svc.title || ''} ${svc.category || ''}`.toLowerCase();
  if (text.includes('kra') || text.includes('ecitizen') || text.includes('ntsa') || text.includes('passport') || text.includes('good conduct') || text.includes('cyber') || text.includes('birth certificate')) return IMG.cyber;
  if (text.includes('graphic') || text.includes('poster') || text.includes('flyer')) return IMG.graphic;
  if (text.includes('brand') || text.includes('logo') || text.includes('card')) return IMG.brand;
  if (text.includes('ui') || text.includes('ux')) return IMG.uiux;
  if (text.includes('data') || text.includes('dashboard') || text.includes('report')) return IMG.data;
  if (text.includes('market') || text.includes('social') || text.includes('strategy')) return IMG.marketing;
  if (text.includes('software') || text.includes('backend') || text.includes('system')) return IMG.software;
  if (text.includes('web') && text.includes('dev')) return IMG.webDev;
  if (text.includes('web')) return IMG.webDesign;
  return IMG.tech;
}

function getAccentBadge(category) {
  const c = String(category || '').toLowerCase();
  if (c.includes('software')) return 'SOFTWARE & TECHNOLOGY';
  if (c.includes('creative')) return 'CREATIVE & BRAND DESIGN';
  if (c.includes('data')) return 'DATA & DIGITAL SOLUTIONS';
  if (c.includes('cyber') || c.includes('government')) return 'ONLINE CYBER ASSISTANCE';
  return 'GENIUS DIGITAL SERVICE';
}

function parseDefaultsFromTs() {
  const src = fs.readFileSync(path.join(ROOT, 'src/data/defaults.ts'), 'utf8');
  const start = src.indexOf('export const DEFAULT_SERVICES');
  const end = src.indexOf('export const DEFAULT_PORTFOLIO');
  const slice = src.slice(start, end);

  const items = [];
  const blockRe = /\{\s*id:\s*'([^']+)'[\s\S]*?active:\s*true[\s\S]*?\}/g;
  const catMap = {
    CAT_TECH: 'Software Development and Technology',
    CAT_DESIGN: 'Creative and Brand Design',
    CAT_DATA: 'Data and Digital Solutions',
    CAT_CYBER: 'Online Cyber and Government Services',
  };
  let m;
  while ((m = blockRe.exec(slice)) !== null) {
    const b = m[0];
    const grab = (field) => {
      const r = new RegExp(`${field}:\\s*(?:'((?:\\\\'|[^'])*)'|"((?:\\\\"|[^"])*)")`);
      const match = b.match(r);
      return match ? (match[1] ?? match[2] ?? '').replace(/\\'/g, "'").replace(/\\"/g, '"') : '';
    };
    const catMatch = b.match(/category:\s*(CAT_[A-Z]+)/);
    const id = m[1];
    items.push({
      id,
      slug: grab('slug') || id,
      title: grab('title'),
      category: catMatch ? catMap[catMatch[1]] || '' : grab('category'),
      shortSummary: grab('shortSummary'),
      description: grab('description'),
    });
  }
  return items;
}

async function fetchLiveServices() {
  const url = 'https://firestore.googleapis.com/v1/projects/hypnotic-task-0smzh/databases/ai-studio-fc43086d-5a12-43f1-9303-f4f25f6d5bcb/documents:runQuery';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'services' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'active' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
          limit: 100,
        },
      }),
    });
    if (!res.ok) return [];
    const arr = await res.json();
    return arr
      .filter((x) => x.document)
      .map((x) => {
        const f = x.document.fields || {};
        const id = x.document.name.split('/').pop();
        return {
          id,
          slug: f.slug?.stringValue || id,
          title: f.title?.stringValue || id,
          category: f.category?.stringValue || '',
          shortSummary: f.shortSummary?.stringValue || '',
          description: f.description?.stringValue || '',
          archived: Boolean(f.archived?.booleanValue),
          publicationStatus: f.publicationStatus?.stringValue || 'published',
        };
      })
      .filter((s) => !s.archived && s.publicationStatus === 'published');
  } catch {
    return [];
  }
}

async function renderCard(svc, logoBuffer) {
  const W = 1200;
  const H = 630;
  const photoPath = pickImagePath(svc);
  const slug = svc.slug.trim().toLowerCase();
  const outFile = path.join(OUT_DIR, `${slug}.jpg`);

  // Prepare right-side hero visual (740x630 crop)
  const photoBuf = await sharp(photoPath)
    .resize(760, H, { fit: 'cover', position: 'center' })
    .modulate({ saturation: 1.06, brightness: 0.92 })
    .toBuffer();

  // Badge / Title / Summary layout
  const badge = getAccentBadge(svc.category);
  const titleLen = (svc.title || '').length;
  const titleFontSize = titleLen <= 18 ? 60 : titleLen <= 30 ? 52 : titleLen <= 44 ? 44 : 38;
  const titleMaxChars = titleFontSize >= 58 ? 16 : titleFontSize >= 50 ? 20 : titleFontSize >= 42 ? 23 : 27;
  const titleLines = wrapText(svc.title, titleMaxChars, 3);
  const titleLineHeight = Math.round(titleFontSize * 1.13);

  const titleStartY = 250;
  const titleEndY = titleStartY + (titleLines.length - 1) * titleLineHeight;
  const descStartY = titleEndY + 48;
  const summaryText = svc.shortSummary || svc.description || `Professional ${svc.title} services by Genius Digital in Nairobi, Kenya.`;
  const descLines = wrapText(summaryText, 44, 3);

  const titleTspans = titleLines
    .map((line, i) => `<tspan x="64" dy="${i === 0 ? 0 : titleLineHeight}">${escapeXml(line)}</tspan>`)
    .join('');

  const descTspans = descLines
    .map((line, i) => `<tspan x="64" dy="${i === 0 ? 0 : 30}">${escapeXml(line)}</tspan>`)
    .join('');

  const shortUrl = `geniusdigital.co.ke/services/${slug}`;
  const displayUrl = shortUrl.length > 52 ? `${shortUrl.slice(0, 49)}...` : shortUrl;

  const overlaySvg = `
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="leftFade" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#091929" stop-opacity="1" />
      <stop offset="44%" stop-color="#091929" stop-opacity="1" />
      <stop offset="60%" stop-color="#091929" stop-opacity="0.88" />
      <stop offset="76%" stop-color="#091929" stop-opacity="0.38" />
      <stop offset="100%" stop-color="#091929" stop-opacity="0.22" />
    </linearGradient>
    <linearGradient id="bottomFade" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#091929" stop-opacity="0.28" />
      <stop offset="68%" stop-color="#091929" stop-opacity="0.08" />
      <stop offset="100%" stop-color="#091929" stop-opacity="0.82" />
    </linearGradient>
    <linearGradient id="accentBar" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#00F6C5" />
      <stop offset="55%" stop-color="#00BFA5" />
      <stop offset="100%" stop-color="#0F2532" stop-opacity="0" />
    </linearGradient>
    <radialGradient id="mintGlow" cx="12%" cy="18%" r="48%">
      <stop offset="0%" stop-color="#00F6C5" stop-opacity="0.16" />
      <stop offset="100%" stop-color="#091929" stop-opacity="0" />
    </radialGradient>
  </defs>

  <!-- Gradient scrims -->
  <rect x="0" y="0" width="${W}" height="${H}" fill="url(#leftFade)" />
  <rect x="0" y="0" width="${W}" height="${H}" fill="url(#bottomFade)" />
  <rect x="0" y="0" width="${W}" height="${H}" fill="url(#mintGlow)" />

  <!-- Top Electric Mint accent hairline -->
  <rect x="0" y="0" width="${W}" height="6" fill="url(#accentBar)" />

  <!-- Subtle architectural border line -->
  <rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="18" fill="none" stroke="#16404A" stroke-opacity="0.65" stroke-width="1.5" />

  <!-- Category tag -->
  <rect x="64" y="160" width="6" height="22" rx="3" fill="#00F6C5" />
  <text x="82" y="177" fill="#00F6C5" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="16" font-weight="700" letter-spacing="2.2">${escapeXml(badge)}</text>

  <!-- Service Title -->
  <text x="64" y="${titleStartY}" fill="#FFFFFF" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="${titleFontSize}" font-weight="700" letter-spacing="-0.8">
    ${titleTspans}
  </text>

  <!-- Description -->
  <text x="64" y="${descStartY}" fill="#CBD5E1" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="21" font-weight="400">
    ${descTspans}
  </text>

  <!-- Footer divider & metadata -->
  <line x1="64" y1="538" x2="660" y2="538" stroke="#16404A" stroke-width="1.5" />
  <rect x="64" y="556" width="168" height="32" rx="8" fill="#00F6C5" />
  <text x="148" y="577" text-anchor="middle" fill="#091929" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="13" font-weight="700" letter-spacing="0.8">REQUEST A QUOTE</text>
  <text x="252" y="577" fill="#AABBC7" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="500">${escapeXml(displayUrl)}</text>

  <!-- Right-side subtle location tag -->
  <rect x="976" y="54" width="164" height="32" rx="8" fill="#091929" fill-opacity="0.72" stroke="#00F6C5" stroke-opacity="0.45" stroke-width="1" />
  <text x="1058" y="75" text-anchor="middle" fill="#F4F7FA" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="12" font-weight="600" letter-spacing="1.2">NAIROBI, KENYA</text>
</svg>`.trim();

  await sharp({
    create: {
      width: W,
      height: H,
      channels: 4,
      background: { r: 9, g: 25, b: 41, alpha: 1 },
    },
  })
    .composite([
      { input: photoBuf, left: W - 760, top: 0 },
      { input: Buffer.from(overlaySvg), left: 0, top: 0 },
      { input: logoBuffer, left: 64, top: 58 },
    ])
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(outFile);

  return `/og-services/${slug}.jpg`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const logoBuffer = await sharp(LOGO_PATH)
    .resize({ height: 52, fit: 'inside' })
    .toBuffer();

  const defaults = parseDefaultsFromTs();
  const live = await fetchLiveServices();
  const bySlug = new Map();
  for (const s of defaults) {
    bySlug.set(s.slug.toLowerCase(), s);
  }
  for (const s of live) {
    const key = s.slug.toLowerCase();
    const prev = bySlug.get(key);
    bySlug.set(key, {
      id: s.id,
      slug: s.slug,
      title: s.title || prev?.title || s.id,
      category: s.category || prev?.category || '',
      shortSummary: s.shortSummary || prev?.shortSummary || '',
      description: s.description || prev?.description || '',
    });
  }

  const allServices = Array.from(bySlug.values()).sort((a, b) => a.slug.localeCompare(b.slug));
  const manifest = {};
  for (const svc of allServices) {
    const ogImagePath = await renderCard(svc, logoBuffer);
    const slug = svc.slug.toLowerCase();
    manifest[slug] = {
      id: svc.id,
      slug,
      title: svc.title,
      category: svc.category,
      shortSummary: svc.shortSummary,
      description: svc.description || svc.shortSummary,
      ogImagePath,
      ogImageUrl: `${SITE_ORIGIN}${ogImagePath}`,
      url: `${SITE_ORIGIN}/services/${encodeURIComponent(slug)}`,
    };
  }

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`Generated ${allServices.length} 1200x630 service OG preview images in public/og-services/`);
  console.log(`Wrote manifest to server/service-og-manifest.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
