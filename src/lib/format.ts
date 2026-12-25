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
): { subtotalKes: number; taxRatePct: number; taxAmountKes: number; totalKes: number } {
  const subtotalKes = items.reduce(
    (sum, item) => sum + Math.round(item.unitPriceKes) * Math.max(1, Math.round(item.quantity)),
    0,
  );
  const safeTaxPct = Math.max(0, Math.min(35, Number(taxRatePct) || 0));
  const taxAmountKes = Math.round((subtotalKes * safeTaxPct) / 100);
  return {
    subtotalKes,
    taxRatePct: safeTaxPct,
    taxAmountKes,
    totalKes: subtotalKes + taxAmountKes,
  };
}
