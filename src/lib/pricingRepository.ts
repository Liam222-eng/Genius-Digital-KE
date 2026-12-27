import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  PRICING_CURRENCIES,
  PRICING_PACKAGE_STATUSES,
  PRICING_PACKAGE_TYPES,
  type CrossProjectInvoiceItem,
  type PricingCurrency,
  type PricingFeatureItem,
  type PricingPackageRecord,
  type PricingPackageStatus,
  type PricingPackageType,
  type QuoteRecord,
  type SelectedServiceLine,
} from '../types/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { isValidSafeUrl, slugifyId } from './format';
import { logAudit } from './repository';

export const MAX_FEATURED_PACKAGES = 6;
export const MAX_PACKAGE_FEATURES = 24;
const MAX_PRICE_AMOUNT = 100_000_000;

function cleanOptional<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function generatePricingPackageId(name = 'pkg'): string {
  const base = slugifyId(name).slice(0, 28) || 'pkg';
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 6)
      : Math.random().toString(36).slice(2, 8);
  return `pkg-${base}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

// --- Pure Status, Type, Currency & Formatting Helpers ---

export function getEffectivePricingStatus(pkg: PricingPackageRecord): PricingPackageStatus {
  if (
    pkg.publicationStatus &&
    (PRICING_PACKAGE_STATUSES as readonly string[]).includes(pkg.publicationStatus)
  ) {
    return pkg.publicationStatus;
  }
  return pkg.active ? 'published' : 'draft';
}

export function isPricingPubliclyVisible(pkg: PricingPackageRecord): boolean {
  return Boolean(pkg.active && getEffectivePricingStatus(pkg) === 'published');
}

export function getEffectivePricingType(pkg: PricingPackageRecord): PricingPackageType {
  if (
    pkg.pricingType &&
    (PRICING_PACKAGE_TYPES as readonly string[]).includes(pkg.pricingType)
  ) {
    return pkg.pricingType;
  }
  if (pkg.quoteOnly) return 'Custom Quote';
  if ((Number(pkg.priceKes) || 0) === 0) return 'Free';
  return 'Starting From';
}

export function getEffectiveCurrency(pkg: PricingPackageRecord): PricingCurrency {
  if (
    pkg.currency &&
    (PRICING_CURRENCIES as readonly string[]).includes(pkg.currency)
  ) {
    return pkg.currency;
  }
  return 'KES';
}

export function formatCurrencyAmount(amount: number, currency: PricingCurrency = 'KES'): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  const locale = currency === 'KES' ? 'en-KE' : 'en-US';
  return `${currency} ${safe.toLocaleString(locale)}`;
}

export function formatPackagePriceDisplay(
  pkg: PricingPackageRecord,
  showPrices = true,
): string {
  if (!showPrices) return 'Request Quote';
  const type = getEffectivePricingType(pkg);
  if (type === 'Custom Quote' || pkg.quoteOnly) return 'Custom Quote';
  if (type === 'Free') return 'Free';
  const formatted = formatCurrencyAmount(pkg.priceKes, getEffectiveCurrency(pkg));
  if (type === 'Starting From') return `From ${formatted}`;
  return formatted;
}

export function formatPackageBillingInterval(pkg: PricingPackageRecord): string {
  const explicit = (pkg.billingInterval || '').trim();
  if (explicit) return explicit;
  const label = (pkg.billingLabel || '').trim();
  if (label) return label;
  const type = getEffectivePricingType(pkg);
  switch (type) {
    case 'Hourly':
      return 'Per hour';
    case 'Monthly':
      return 'Per month';
    case 'Yearly':
      return 'Per year';
    case 'Fixed Price':
      return 'One-time fixed fee';
    case 'Free':
      return 'No charge';
    case 'Custom Quote':
      return 'Custom quotation';
    default:
      return 'Starting estimate';
  }
}

export function sanitizePackageSlug(input: string): string {
  const clean = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 110);
  return clean.length >= 2 ? clean : `pkg-${clean || 'item'}`;
}

export function makeUniquePackageSlug(
  baseNameOrSlug: string,
  existingPackages: PricingPackageRecord[],
  excludeId?: string,
): string {
  const base = sanitizePackageSlug(baseNameOrSlug);
  const taken = new Set(
    existingPackages
      .filter((p) => p.id !== excludeId)
      .map((p) => (p.slug ? p.slug.toLowerCase() : sanitizePackageSlug(p.name))),
  );
  if (!taken.has(base)) return base;
  let counter = 2;
  while (counter < 999) {
    const candidate = `${base.slice(0, 104)}-${counter}`;
    if (!taken.has(candidate)) return candidate;
    counter += 1;
  }
  return `${base.slice(0, 96)}-${Date.now().toString(36)}`;
}

export function getPackageFeatureItems(pkg: PricingPackageRecord): PricingFeatureItem[] {
  if (Array.isArray(pkg.featureItems) && pkg.featureItems.length > 0) {
    return pkg.featureItems
      .filter((item) => item && typeof item.text === 'string' && item.text.trim().length > 0)
      .slice(0, MAX_PACKAGE_FEATURES)
      .map((item) => ({
        text: item.text.trim().slice(0, 160),
        included: Boolean(item.included),
        ...(item.note && item.note.trim() ? { note: item.note.trim().slice(0, 160) } : {}),
      }));
  }
  return (pkg.features || [])
    .map((f) => f.trim())
    .filter(Boolean)
    .slice(0, MAX_PACKAGE_FEATURES)
    .map((text) => ({ text: text.slice(0, 160), included: true }));
}

export function buildDuplicatePackageDraft(
  source: PricingPackageRecord,
  existingPackages: PricingPackageRecord[],
): PricingPackageRecord {
  const copyName = `${source.name.trim().slice(0, 112)} (Copy)`;
  const uniqueSlug = makeUniquePackageSlug(
    `${source.slug || source.name}-copy`,
    existingPackages,
  );
  const clonedItems = getPackageFeatureItems(source).map((item) => ({ ...item }));
  return {
    ...source,
    id: generatePricingPackageId(source.name),
    name: copyName,
    slug: uniqueSlug,
    features: clonedItems.filter((i) => i.included).map((i) => i.text),
    featureItems: clonedItems,
    featured: false,
    popular: false,
    publicationStatus: 'draft',
    active: false,
    sortOrder: existingPackages.length + 1,
    createdAt: undefined,
    updatedAt: undefined,
  };
}

export function validatePricingPackageInput(input: PricingPackageRecord): {
  valid: boolean;
  error?: string;
} {
  const name = (input.name || '').trim();
  if (name.length < 2) {
    return { valid: false, error: 'Package name must be at least 2 characters.' };
  }
  if (name.length > 120) {
    return { valid: false, error: 'Package name cannot exceed 120 characters.' };
  }

  const category = (input.category || '').trim();
  if (!category) {
    return { valid: false, error: 'Select or enter a package category.' };
  }

  const description = (input.description || '').trim();
  if (description.length > 2000) {
    return { valid: false, error: 'Full description cannot exceed 2,000 characters.' };
  }

  const currency = getEffectiveCurrency(input);
  if (!(PRICING_CURRENCIES as readonly string[]).includes(currency)) {
    return { valid: false, error: 'Unsupported currency selected.' };
  }

  const priceNum = Number(input.priceKes);
  if (!Number.isFinite(priceNum) || priceNum < 0) {
    return { valid: false, error: 'Package price cannot be negative.' };
  }
  if (priceNum > MAX_PRICE_AMOUNT) {
    return { valid: false, error: 'Package price exceeds the maximum supported limit.' };
  }

  if (input.originalPrice !== undefined && input.originalPrice !== null) {
    const origNum = Number(input.originalPrice);
    if (!Number.isFinite(origNum) || origNum < 0 || origNum > MAX_PRICE_AMOUNT) {
      return { valid: false, error: 'Original/reference price must be zero or positive.' };
    }
  }

  if (input.imageUrl && input.imageUrl.trim()) {
    const trimmed = input.imageUrl.trim();
    if (!isValidSafeUrl(trimmed)) {
      return {
        valid: false,
        error: 'Package image URL must use https://, http://, or a relative path.',
      };
    }
  }

  return { valid: true };
}

// --- Comparison Grouping (same service or category only, >= 2 packages) ---

export interface PricingComparisonGroup {
  key: string;
  title: string;
  groupType: 'service' | 'category';
  packages: PricingPackageRecord[];
  featureLabels: string[];
}

export function groupPackagesForComparison(
  packages: PricingPackageRecord[],
): PricingComparisonGroup[] {
  const map = new Map<
    string,
    { title: string; groupType: 'service' | 'category'; packages: PricingPackageRecord[] }
  >();

  for (const pkg of packages) {
    const hasService = Boolean(pkg.serviceId && pkg.serviceId.trim());
    const key = hasService
      ? `service:${pkg.serviceId!.trim()}`
      : `category:${(pkg.category || 'General').trim().toLowerCase()}`;
    const title = hasService
      ? (pkg.serviceTitle || pkg.category || 'Service Packages').trim()
      : (pkg.category || 'Packages').trim();
    const existing = map.get(key);
    if (existing) {
      existing.packages.push(pkg);
    } else {
      map.set(key, {
        title,
        groupType: hasService ? 'service' : 'category',
        packages: [pkg],
      });
    }
  }

  const groups: PricingComparisonGroup[] = [];
  for (const [key, entry] of map.entries()) {
    // Only build comparison groups when 2 or more packages share the same service or category
    if (entry.packages.length < 2) continue;

    const sortedPackages = [...entry.packages].sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return (a.priceKes || 0) - (b.priceKes || 0);
    });

    const seenLabels = new Map<string, string>();
    for (const pkg of sortedPackages) {
      for (const feat of getPackageFeatureItems(pkg)) {
        const norm = feat.text.trim().toLowerCase();
        if (norm && !seenLabels.has(norm)) {
          seenLabels.set(norm, feat.text.trim());
        }
      }
    }

    groups.push({
      key,
      title: entry.title,
      groupType: entry.groupType,
      packages: sortedPackages,
      featureLabels: Array.from(seenLabels.values()),
    });
  }

  return groups.sort((a, b) => a.title.localeCompare(b.title));
}

// --- Historical Quotation & Invoice Protection ---

export interface PackageReferenceCheckResult {
  quoteRefs: string[];
  invoiceRefs: string[];
  totalCount: number;
}

export function findPackageReferencesInQuotes(
  pkg: PricingPackageRecord,
  quotes: QuoteRecord[] = [],
  invoices: CrossProjectInvoiceItem[] = [],
): PackageReferenceCheckResult {
  const quoteRefs: string[] = [];
  const invoiceRefs: string[] = [];
  const pkgNameLower = pkg.name.trim().toLowerCase();

  for (const q of quotes) {
    const referenced = (q.selectedServices || []).some(
      (line) =>
        line.serviceId === pkg.id ||
        (pkgNameLower.length >= 3 && line.title.trim().toLowerCase() === pkgNameLower),
    );
    if (referenced) quoteRefs.push(q.referenceId || q.id);
  }

  for (const invItem of invoices) {
    const inv = invItem.invoice;
    const referenced = (inv.lineItems || []).some((line) => {
      const desc = line.description.trim().toLowerCase();
      return (
        pkgNameLower.length >= 3 &&
        (desc === pkgNameLower ||
          desc.startsWith(`${pkgNameLower} (`) ||
          desc.startsWith(`${pkgNameLower} —`) ||
          desc.startsWith(`${pkgNameLower} -`))
      );
    });
    if (referenced) invoiceRefs.push(inv.invoiceNumber || inv.id);
  }

  return {
    quoteRefs,
    invoiceRefs,
    totalCount: quoteRefs.length + invoiceRefs.length,
  };
}

/**
 * Copies the package's current commercial details into an independent quotation line snapshot.
 * Future edits to the PricingPackage record never mutate saved quotations.
 */
export function buildQuoteLineFromPackage(
  pkg: PricingPackageRecord,
  quantity = 1,
): SelectedServiceLine {
  const safeQty = Math.min(50, Math.max(1, Math.round(Number(quantity) || 1)));
  const currency = getEffectiveCurrency(pkg);
  const type = getEffectivePricingType(pkg);
  const isCustomOrFree = type === 'Custom Quote' || pkg.quoteOnly || type === 'Free';
  const interval = formatPackageBillingInterval(pkg);

  // Never silently convert non-KES amounts 1:1 into KES quotation math
  const isForeignCurrency = currency !== 'KES' && !isCustomOrFree;
  const unitPriceKes =
    isCustomOrFree || isForeignCurrency ? 0 : Math.max(0, Math.round(Number(pkg.priceKes) || 0));

  const unitLabel = isForeignCurrency
    ? `${formatCurrencyAmount(pkg.priceKes, currency)} · ${interval} (confirm KES)`
    : `${type} · ${interval}`.slice(0, 80);

  return {
    serviceId: pkg.id,
    title: pkg.name.trim().slice(0, 140),
    unitLabel: unitLabel.slice(0, 80),
    unitPriceKes,
    quantity: safeQty,
    lineAmountKes: unitPriceKes * safeQty,
  };
}

// --- Firestore Persistence ---

function buildNormalizedFirestorePayload(
  pkg: PricingPackageRecord,
  existingPackages: PricingPackageRecord[],
  isNew: boolean,
  actorEmail?: string,
): Record<string, unknown> {
  const status = getEffectivePricingStatus(pkg);
  const type = getEffectivePricingType(pkg);
  const currency = getEffectiveCurrency(pkg);
  const quoteOnly = type === 'Custom Quote' ? true : Boolean(pkg.quoteOnly);
  const priceKes =
    type === 'Free' || type === 'Custom Quote'
      ? 0
      : Math.max(0, Math.min(MAX_PRICE_AMOUNT, Math.round(Number(pkg.priceKes) || 0)));

  const normalizedItems = getPackageFeatureItems(pkg);
  const includedStrings = normalizedItems
    .filter((i) => i.included)
    .map((i) => i.text)
    .slice(0, MAX_PACKAGE_FEATURES);

  const uniqueSlug = makeUniquePackageSlug(
    pkg.slug && pkg.slug.trim() ? pkg.slug : pkg.name,
    existingPackages,
    isNew ? undefined : pkg.id,
  );

  const safeBillingLabel = (pkg.billingLabel || formatPackageBillingInterval(pkg))
    .trim()
    .slice(0, 60);

  const payload = cleanOptional({
    id: pkg.id,
    name: pkg.name.trim().slice(0, 120),
    slug: uniqueSlug,
    category: pkg.category.trim().slice(0, 80),
    serviceId: pkg.serviceId?.trim().slice(0, 128) || undefined,
    serviceTitle: pkg.serviceTitle?.trim().slice(0, 140) || undefined,
    shortDescription: pkg.shortDescription?.trim().slice(0, 300) || undefined,
    description: pkg.description.trim().slice(0, 2000),
    imageUrl: pkg.imageUrl?.trim().slice(0, 1000) || undefined,
    mediaId: pkg.mediaId?.trim().slice(0, 128) || undefined,
    pricingType: type,
    currency,
    priceKes,
    originalPrice:
      pkg.originalPrice !== undefined && Number(pkg.originalPrice) > 0
        ? Math.min(MAX_PRICE_AMOUNT, Math.round(Number(pkg.originalPrice)))
        : undefined,
    billingInterval: pkg.billingInterval?.trim().slice(0, 60) || undefined,
    pricingNotes: pkg.pricingNotes?.trim().slice(0, 400) || undefined,
    taxNote: pkg.taxNote?.trim().slice(0, 200) || undefined,
    quoteOnly,
    billingLabel: safeBillingLabel || 'Custom quote',
    features: includedStrings,
    featureItems: normalizedItems,
    featured: status === 'archived' ? false : Boolean(pkg.featured),
    popular: status === 'archived' ? false : Boolean(pkg.popular),
    customLabel: pkg.customLabel?.trim().slice(0, 40) || undefined,
    publicationStatus: status,
    // Security invariant: non-published packages ALWAYS have active == false
    active: status === 'published',
    sortOrder: Math.max(0, Math.min(1000, Math.round(Number(pkg.sortOrder) || 0))),
    ...(isNew
      ? {
          createdBy: (actorEmail || auth.currentUser?.email || 'admin').slice(0, 160),
          createdAt: serverTimestamp(),
        }
      : {}),
    updatedAt: serverTimestamp(),
  });

  return payload;
}

export async function savePricingPackageRecord(
  pkg: PricingPackageRecord,
  options: {
    isNew: boolean;
    existingPackages: PricingPackageRecord[];
    actorEmail?: string;
  },
): Promise<{ id: string; slug: string }> {
  const check = validatePricingPackageInput(pkg);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid pricing package details.');
  }

  const payload = buildNormalizedFirestorePayload(
    pkg,
    options.existingPackages,
    options.isNew,
    options.actorEmail,
  );
  const status = payload.publicationStatus as PricingPackageStatus;

  try {
    const ref = doc(db, 'pricingPackages', pkg.id);
    if (options.isNew) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }
    const priceDesc =
      payload.quoteOnly || payload.pricingType === 'Custom Quote'
        ? 'Custom Quote'
        : formatCurrencyAmount(Number(payload.priceKes), payload.currency as PricingCurrency);
    await logAudit(
      options.isNew ? 'create_pricing_package' : 'update_pricing_package',
      'pricingPackage',
      pkg.id,
      `${options.isNew ? 'Created' : 'Updated'} pricing package "${pkg.name}" (${priceDesc}, status: ${status}).`,
    );
    return { id: pkg.id, slug: String(payload.slug) };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pricingPackages/${pkg.id}`);
  }
}

export async function setPricingPackageStatus(
  pkg: PricingPackageRecord,
  status: PricingPackageStatus,
): Promise<void> {
  try {
    const isPublished = status === 'published';
    const isArchived = status === 'archived';
    await updateDoc(doc(db, 'pricingPackages', pkg.id), {
      publicationStatus: status,
      active: isPublished,
      ...(isArchived ? { featured: false, popular: false } : {}),
      updatedAt: serverTimestamp(),
    });
    await logAudit(
      `pricing_status_${status}`,
      'pricingPackage',
      pkg.id,
      `Set pricing package "${pkg.name}" status to ${status}.`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pricingPackages/${pkg.id}`);
  }
}

export async function togglePricingPackageFeatured(
  pkg: PricingPackageRecord,
  featured: boolean,
  existingPackages: PricingPackageRecord[],
): Promise<void> {
  if (featured) {
    const currentFeaturedCount = existingPackages.filter(
      (p) => p.id !== pkg.id && p.featured && getEffectivePricingStatus(p) !== 'archived',
    ).length;
    if (currentFeaturedCount >= MAX_FEATURED_PACKAGES) {
      throw new Error(
        `Maximum of ${MAX_FEATURED_PACKAGES} featured packages reached. Unfeature another package first.`,
      );
    }
  }
  try {
    await updateDoc(doc(db, 'pricingPackages', pkg.id), {
      featured: Boolean(featured),
      updatedAt: serverTimestamp(),
    });
    await logAudit(
      featured ? 'feature_pricing_package' : 'unfeature_pricing_package',
      'pricingPackage',
      pkg.id,
      `${featured ? 'Featured' : 'Unfeatured'} pricing package "${pkg.name}".`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pricingPackages/${pkg.id}`);
  }
}

export async function togglePricingPackagePopular(
  pkg: PricingPackageRecord,
  popular: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'pricingPackages', pkg.id), {
      popular: Boolean(popular),
      updatedAt: serverTimestamp(),
    });
    await logAudit(
      popular ? 'mark_popular_pricing_package' : 'unmark_popular_pricing_package',
      'pricingPackage',
      pkg.id,
      `${popular ? 'Marked' : 'Unmarked'} pricing package "${pkg.name}" as popular.`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pricingPackages/${pkg.id}`);
  }
}

export async function deletePricingPackageSafely(
  pkg: PricingPackageRecord,
  quotes: QuoteRecord[],
  invoices: CrossProjectInvoiceItem[],
): Promise<void> {
  const refs = findPackageReferencesInQuotes(pkg, quotes, invoices);
  if (refs.totalCount > 0) {
    const parts: string[] = [];
    if (refs.quoteRefs.length > 0) {
      parts.push(`${refs.quoteRefs.length} quotation(s) (${refs.quoteRefs.slice(0, 3).join(', ')})`);
    }
    if (refs.invoiceRefs.length > 0) {
      parts.push(`${refs.invoiceRefs.length} invoice(s) (${refs.invoiceRefs.slice(0, 3).join(', ')})`);
    }
    throw new Error(
      `Cannot permanently delete "${pkg.name}" because it is referenced by ${parts.join(' and ')}. Archive it instead to protect historical records.`,
    );
  }

  try {
    await deleteDoc(doc(db, 'pricingPackages', pkg.id));
    await logAudit(
      'delete_pricing_package',
      'pricingPackage',
      pkg.id,
      `Deleted unused pricing package "${pkg.name}".`,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pricingPackages/${pkg.id}`);
  }
}
