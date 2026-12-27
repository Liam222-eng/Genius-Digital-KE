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

export function makeReferenceId(prefix: 'GD' | 'ENQ' | 'CYB' | 'INV' | 'PRJ'): string {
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

export function normalizeSocialUrl(
  platform: Exclude<SocialPlatform, 'whatsapp'>,
  raw?: string,
): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    return isValidSafeUrl(value) ? value.slice(0, 240) : '';
  }
  // Reject non-http schemes such as javascript: or data:
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '';
  const stripped = value.replace(/^@+/, '').replace(/^\/+|\/+$/g, '');
  if (!stripped) return '';
  if (
    /^(www\.)?(tiktok\.com|facebook\.com|fb\.com|x\.com|twitter\.com|linkedin\.com|instagram\.com|youtube\.com|youtu\.be)\//i.test(
      stripped,
    )
  ) {
    const candidate = `https://${stripped}`;
    return isValidSafeUrl(candidate) ? candidate.slice(0, 240) : '';
  }
  const cleanPath = stripped.replace(/[^a-zA-Z0-9._\-/]/g, '');
  if (!cleanPath) return '';
  switch (platform) {
    case 'tiktok':
      return `https://www.tiktok.com/@${cleanPath.split('/')[0]}`.slice(0, 240);
    case 'facebook':
      return `https://www.facebook.com/${cleanPath}`.slice(0, 240);
    case 'x':
      return `https://x.com/${cleanPath.split('/')[0]}`.slice(0, 240);
    case 'linkedin':
      return cleanPath.includes('/')
        ? `https://www.linkedin.com/${cleanPath}`.slice(0, 240)
        : `https://www.linkedin.com/in/${cleanPath}`.slice(0, 240);
    case 'instagram':
      return `https://www.instagram.com/${cleanPath.split('/')[0]}`.slice(0, 240);
    case 'youtube':
      return cleanPath.includes('/')
        ? `https://www.youtube.com/${cleanPath}`.slice(0, 240)
        : `https://www.youtube.com/@${cleanPath}`.slice(0, 240);
  }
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

export function buildMailtoUrl(email: string, subject: string, body: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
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

