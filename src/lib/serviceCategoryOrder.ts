import type { ServiceCategoryRecord, ServiceItem } from '../types/models';
import { SERVICE_CATEGORIES } from '../types/models';

export const CYBER_GOV_CATEGORY = 'Online, Cyber & Government Services';
export const SOFTWARE_TECH_CATEGORY = 'Software & Technology Services';
export const CREATIVE_DESIGN_CATEGORY = 'Creative & Digital Design Services';
export const DIGITAL_MARKETING_CATEGORY = 'Digital Marketing & Business Growth Services';
export const IT_DATA_CATEGORY = 'IT Support & Data Services';

const LEGACY_CYBER_NAMES = new Set([
  'online, cyber & government services',
  'online cyber and government services',
  'cyber & government services',
  'cyber services',
]);

const LEGACY_SOFTWARE_NAMES = new Set([
  'software & technology services',
  'software development and technology',
  'web & digital',
  'website development',
  'technology solutions',
]);

const LEGACY_CREATIVE_NAMES = new Set([
  'creative & digital design services',
  'creative and brand design',
  'brand & print',
  'branding & logo design',
  'graphic design',
]);

const LEGACY_MARKETING_NAMES = new Set([
  'digital marketing & business growth services',
  'digital marketing',
  'business growth',
]);

const LEGACY_IT_DATA_NAMES = new Set([
  'it support & data services',
  'data & analytics',
  'it support',
]);

const MARKETING_SERVICE_HINTS = [
  'digital-marketing',
  'social-media-management',
  'digital-strategy',
  'seo',
  'marketing',
  'growth',
  'social media management',
  'digital strategy',
];

export const SHORT_SERVICE_CATEGORY_LABELS: Record<string, string> = {
  [CYBER_GOV_CATEGORY]: 'Cyber & Gov',
  [SOFTWARE_TECH_CATEGORY]: 'Software & Tech',
  [CREATIVE_DESIGN_CATEGORY]: 'Creative & Design',
  [DIGITAL_MARKETING_CATEGORY]: 'Marketing & Growth',
  [IT_DATA_CATEGORY]: 'IT & Data',
  // Legacy keys preserved for backwards compatibility
  'Online Cyber and Government Services': 'Cyber & Gov',
  'Software Development and Technology': 'Software & Tech',
  'Creative and Brand Design': 'Creative & Design',
  'Data and Digital Solutions': 'IT & Data',
  'Web & Digital': 'Software & Tech',
  'Brand & Print': 'Creative & Design',
};

export function getShortServiceCategoryLabel(category: string): string {
  const key = (category || '').trim();
  return SHORT_SERVICE_CATEGORY_LABELS[key] || key;
}

export function isCyberGovernmentCategory(category?: string): boolean {
  const norm = (category || '').trim().toLowerCase();
  if (!norm) return false;
  return (
    LEGACY_CYBER_NAMES.has(norm) ||
    (norm.includes('cyber') && norm.includes('government')) ||
    (norm.includes('online') && norm.includes('government'))
  );
}

/**
 * Resolves any stored service record (including legacy Firestore category strings)
 * into its canonical 5-category display group without mutating stored database records.
 */
export function resolveCanonicalServiceCategory(service: {
  category?: string;
  id?: string;
  slug?: string;
  title?: string;
}): string {
  const raw = (service.category || '').trim();
  const norm = raw.toLowerCase();
  if (!norm) return SOFTWARE_TECH_CATEGORY;

  if (LEGACY_CYBER_NAMES.has(norm)) return CYBER_GOV_CATEGORY;
  if (LEGACY_SOFTWARE_NAMES.has(norm)) return SOFTWARE_TECH_CATEGORY;
  if (LEGACY_CREATIVE_NAMES.has(norm)) return CREATIVE_DESIGN_CATEGORY;
  if (LEGACY_MARKETING_NAMES.has(norm)) return DIGITAL_MARKETING_CATEGORY;
  if (LEGACY_IT_DATA_NAMES.has(norm)) return IT_DATA_CATEGORY;

  // Split legacy combined "Data and Digital Solutions" cleanly between Marketing/Growth and IT/Data
  if (norm === 'data and digital solutions') {
    const fingerprint = `${service.slug || ''} ${service.id || ''} ${service.title || ''}`.toLowerCase();
    if (MARKETING_SERVICE_HINTS.some((hint) => fingerprint.includes(hint))) {
      return DIGITAL_MARKETING_CATEGORY;
    }
    return IT_DATA_CATEGORY;
  }

  return raw;
}

/**
 * Normalizes a category name (e.g., from legacy homepage links or CMS records)
 * to its canonical display name while preserving unknown custom category names.
 */
export function normalizeServiceCategoryName(category?: string): string {
  const raw = (category || '').trim();
  if (!raw) return '';
  const norm = raw.toLowerCase();
  if (LEGACY_CYBER_NAMES.has(norm)) return CYBER_GOV_CATEGORY;
  if (LEGACY_SOFTWARE_NAMES.has(norm)) return SOFTWARE_TECH_CATEGORY;
  if (LEGACY_CREATIVE_NAMES.has(norm)) return CREATIVE_DESIGN_CATEGORY;
  if (LEGACY_MARKETING_NAMES.has(norm)) return DIGITAL_MARKETING_CATEGORY;
  if (LEGACY_IT_DATA_NAMES.has(norm)) return IT_DATA_CATEGORY;
  if (norm === 'data and digital solutions') return IT_DATA_CATEGORY;
  return raw;
}

export function matchesServiceCategoryFilter(
  service: Pick<ServiceItem, 'category' | 'id' | 'slug' | 'title'>,
  selectedCategory: string,
): boolean {
  if (!selectedCategory || selectedCategory === 'All') return true;
  if ((service.category || '').trim().toLowerCase() === selectedCategory.trim().toLowerCase()) {
    return true;
  }
  const canonicalSelected = normalizeServiceCategoryName(selectedCategory);
  return resolveCanonicalServiceCategory(service) === canonicalSelected;
}

/**
 * Computes the ordered public service category list.
 * Respects published, non-archived `serviceCategories` records sorted by `sortOrder`
 * when configured in the Services CMS; otherwise uses the official 5-category order.
 */
export function getOrderedServiceCategories(
  publishedServices: ServiceItem[],
  managedCategories: ServiceCategoryRecord[] = [],
  options?: { includeEmptyDefaults?: boolean },
): string[] {
  const activeCanonicalCats = new Set(
    publishedServices.map((s) => resolveCanonicalServiceCategory(s)),
  );
  const hiddenManaged = new Set(
    managedCategories
      .filter((c) => !c.published || c.archived)
      .map((c) => normalizeServiceCategoryName(c.name)),
  );

  const managedPublished = managedCategories
    .filter((c) => c.published && !c.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((c) => normalizeServiceCategoryName(c.name));

  const seen = new Set<string>();
  const ordered: string[] = [];

  const pushUnique = (name: string) => {
    if (!name || seen.has(name) || hiddenManaged.has(name)) return;
    if (!options?.includeEmptyDefaults && !activeCanonicalCats.has(name)) return;
    seen.add(name);
    ordered.push(name);
  };

  if (managedPublished.length > 0) {
    for (const cat of managedPublished) {
      pushUnique(cat);
    }
  }

  for (const cat of SERVICE_CATEGORIES) {
    pushUnique(cat);
  }

  for (const cat of activeCanonicalCats) {
    pushUnique(cat);
  }

  return ordered;
}

export function getServiceCategoryRank(
  category: string,
  orderedCategories: readonly string[] = SERVICE_CATEGORIES,
): number {
  const canonical = normalizeServiceCategoryName(category);
  const idx = orderedCategories.indexOf(canonical);
  return idx >= 0 ? idx : orderedCategories.length;
}
