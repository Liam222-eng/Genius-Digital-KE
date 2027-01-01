export function formatKes(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `KES ${safe.toLocaleString('en-KE')}`;
}

export function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-KE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-KE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function makeReferenceId(prefix: 'GD' | 'ENQ' | 'CYB' | 'INV' | 'PRJ' | 'CS'): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      rand += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 4; i += 1) {
      rand += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `${prefix}-${yyyy}${mm}${dd}-${rand}`;
}

export function slugifyId(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || `item-${Date.now()}`;
}

export function isValidSafeUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export type SocialPlatform = 'tiktok' | 'facebook' | 'x' | 'linkedin' | 'instagram' | 'youtube' | 'whatsapp';

export const MAX_SOCIAL_URL_LEN = 500;

export function normalizeSocialUrl(
  platform: Exclude<SocialPlatform, 'whatsapp'>,
  raw?: string,
): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    if (!isValidSafeUrl(value) || value.length > MAX_SOCIAL_URL_LEN) return '';
    return value;
  }
  // Reject non-http schemes such as javascript:, data:, mailto:, ftp:
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '';
  const stripped = value.replace(/^@+/, '').replace(/^\/+|\/+$/g, '');
  if (!stripped) return '';
  if (
    /^((www|m|mobile|web|vm|vt)\.)?(tiktok\.com|facebook\.com|fb\.com|fb\.me|x\.com|twitter\.com|t\.co|linkedin\.com|lnkd\.in|instagram\.com|instagr\.am|youtube\.com|youtu\.be)\//i.test(
      stripped,
    )
  ) {
    const candidate = `https://${stripped}`;
    if (!isValidSafeUrl(candidate) || candidate.length > MAX_SOCIAL_URL_LEN) return '';
    return candidate;
  }
  // Reject arbitrary strings containing whitespace if not a full URL
  if (/\s/.test(stripped)) return '';
  const cleanPath = stripped.replace(/[^a-zA-Z0-9._\-/?=&%#]/g, '');
  if (!cleanPath) return '';
  let result = '';
  switch (platform) {
    case 'tiktok':
      result = `https://www.tiktok.com/@${cleanPath.split('/')[0]}`;
      break;
    case 'facebook':
      result = `https://www.facebook.com/${cleanPath}`;
      break;
    case 'x':
      result = `https://x.com/${cleanPath.split('/')[0]}`;
      break;
    case 'linkedin':
      result = cleanPath.includes('/')
        ? `https://www.linkedin.com/${cleanPath}`
        : `https://www.linkedin.com/in/${cleanPath}`;
      break;
    case 'instagram':
      result = `https://www.instagram.com/${cleanPath.split('/')[0]}`;
      break;
    case 'youtube':
      result = cleanPath.includes('/')
        ? `https://www.youtube.com/${cleanPath}`
        : `https://www.youtube.com/@${cleanPath}`;
      break;
  }
  return result.length <= MAX_SOCIAL_URL_LEN && isValidSafeUrl(result) ? result : '';
}

export function buildTelUrl(phone?: string): string {
  const raw = (phone || '').trim();
  if (!raw) return '';
  const digits = raw.replace(/[^\d+]/g, '');
  const numericOnly = digits.replace(/[^0-9]/g, '');
  return numericOnly.length >= 6 ? `tel:${digits}` : '';
}

export function buildWhatsAppUrl(digits: string, text: string): string {
  const cleanDigits = digits.replace(/[^0-9]/g, '');
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(text)}`;
}

export function buildMailtoUrl(email: string, subject = '', body = ''): string {
  const cleanEmail = email.trim();
  const params: string[] = [];
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body)}`);
  return params.length > 0 ? `mailto:${cleanEmail}?${params.join('&')}` : `mailto:${cleanEmail}`;
}

export const OFFICIAL_PUBLIC_EMAIL = 'info@geniusdigital.co.ke';
export const ADDITIONAL_PUBLIC_EMAIL = 'geniusdigitalcreatives@gmail.com';
export const OFFICIAL_FACEBOOK_URL = 'https://www.facebook.com/share/1EqP9trHjK/';

const DEPRECATED_PRIMARY_EMAILS = new Set([
  'geniusdigital@gmail.com',
  'geniusdigitalcreatives@gmail.com',
]);

export function resolveOfficialPublicEmail(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || DEPRECATED_PRIMARY_EMAILS.has(trimmed.toLowerCase())) {
    return OFFICIAL_PUBLIC_EMAIL;
  }
  return trimmed;
}

export function resolvePublicContactEmails(raw?: string | null): {
  primary: string;
  additional: string;
} {
  const trimmed = (raw || '').trim();
  const isValid = Boolean(trimmed && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed));
  const lower = trimmed.toLowerCase();
  const additional =
    isValid && lower !== OFFICIAL_PUBLIC_EMAIL.toLowerCase() && lower !== 'geniusdigital@gmail.com'
      ? trimmed
      : ADDITIONAL_PUBLIC_EMAIL;
  return {
    primary: OFFICIAL_PUBLIC_EMAIL,
    additional,
  };
}

export function computeQuoteTotals(
  items: Array<{ unitPriceKes: number; quantity: number }>,
  taxRatePct: number,
  discountKes = 0,
): {
  subtotalKes: number;
  discountKes: number;
  taxRatePct: number;
  taxAmountKes: number;
  totalKes: number;
} {
  const subtotalKes = items.reduce(
    (sum, item) => sum + Math.round(item.unitPriceKes) * Math.max(1, Math.round(item.quantity)),
    0,
  );
  const safeDiscountKes = Math.max(0, Math.min(subtotalKes, Math.round(Number(discountKes) || 0)));
  const taxableBase = Math.max(0, subtotalKes - safeDiscountKes);
  const safeTaxPct = Math.max(0, Math.min(35, Number(taxRatePct) || 0));
  const taxAmountKes = Math.round((taxableBase * safeTaxPct) / 100);
  return {
    subtotalKes,
    discountKes: safeDiscountKes,
    taxRatePct: safeTaxPct,
    taxAmountKes,
    totalKes: taxableBase + taxAmountKes,
  };
}

export function formatServicePriceLabel(
  service: {
    startingPriceKes: number;
    unitLabel?: string;
    quoteOnly?: boolean;
    pricingType?: string;
    showPricePublic?: boolean;
  },
  showPricingPublic = true,
): string {
  if (
    !showPricingPublic ||
    service.showPricePublic === false ||
    service.quoteOnly ||
    service.pricingType === 'Custom Quote'
  ) {
    return 'Custom Quote';
  }
  if (!service.startingPriceKes || service.startingPriceKes <= 0) {
    return 'Price on Request';
  }
  const amount = formatKes(service.startingPriceKes);
  switch (service.pricingType) {
    case 'Fixed Price':
      return amount;
    case 'Hourly':
      return `${amount} / hr`;
    case 'Monthly':
      return `${amount} / mo`;
    case 'Starting From':
      return `From ${amount}`;
    default:
      return service.unitLabel ? `${amount} ${service.unitLabel}` : `From ${amount}`;
  }
}

