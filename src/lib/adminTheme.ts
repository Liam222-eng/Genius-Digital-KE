export type AdminTheme = 'light' | 'dark';

const LAST_THEME_KEY = 'gd_admin_theme_last';
const USER_THEME_PREFIX = 'gd_admin_theme_user_';

function normalizeTheme(val: unknown): AdminTheme | null {
  if (val === 'light' || val === 'dark') return val;
  return null;
}

function getUserStorageKey(identity?: string | null): string | null {
  if (!identity) return null;
  const clean = identity.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, '_');
  if (!clean) return null;
  return `${USER_THEME_PREFIX}${clean}`;
}

export function readStoredAdminTheme(identity?: string | null): AdminTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const userKey = getUserStorageKey(identity);
    if (userKey) {
      const userTheme = normalizeTheme(window.localStorage.getItem(userKey));
      if (userTheme) return userTheme;
    }
    const lastTheme = normalizeTheme(window.localStorage.getItem(LAST_THEME_KEY));
    if (lastTheme) return lastTheme;
    const attrTheme = normalizeTheme(document.documentElement.getAttribute('data-admin-theme'));
    if (attrTheme) return attrTheme;
  } catch {
    // Non-fatal storage access error
  }
  return 'light';
}

export function persistAdminTheme(theme: AdminTheme, identity?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_THEME_KEY, theme);
    const userKey = getUserStorageKey(identity);
    if (userKey) {
      window.localStorage.setItem(userKey, theme);
    }
  } catch {
    // Non-fatal storage access error
  }
  applyAdminThemeToDocument(theme);
}

export function applyAdminThemeToDocument(theme: AdminTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-admin-theme', theme);
  if (window.location.pathname.startsWith('/admin')) {
    root.style.colorScheme = theme;
    root.style.backgroundColor = theme === 'dark' ? '#091929' : '#F4F7FA';
    if (document.body) {
      document.body.style.backgroundColor = theme === 'dark' ? '#091929' : '#F4F7FA';
    }
  }
}

export function clearAdminDocumentTheme(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.colorScheme = '';
  root.style.backgroundColor = '';
  if (document.body) {
    document.body.style.backgroundColor = '';
  }
}
