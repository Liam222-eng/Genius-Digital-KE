import type { PageRoute } from '../types/models';

export const CANONICAL_SITE_ORIGIN = 'https://www.geniusdigital.co.ke';

const STATIC_PUBLIC_ROUTES: ReadonlySet<PageRoute> = new Set<PageRoute>([
  'home',
  'about',
  'services',
  'portfolio',
  'pricing',
  'blog',
  'quote',
  'contact',
  'privacy',
]);

export interface ParsedLocation {
  route: PageRoute;
  portalToken: string;
  blogSlug: string;
  /** When a legacy hash URL (#/services, #/blog/foo, #/portal/tok) is detected, contains the clean replacement URL */
  legacyRedirectUrl: string | null;
}

/**
 * Converts a route (and optional dynamic blog slug or portal token) to its clean URL path.
 */
export function buildRoutePath(
  route: PageRoute,
  options?: { blogSlug?: string; portalToken?: string },
): string {
  switch (route) {
    case 'home':
      return '/';
    case 'admin':
      return '/admin';
    case 'admin-login':
      return '/admin/login';
    case 'portal':
      return options?.portalToken ? `/portal/${encodeURIComponent(options.portalToken)}` : '/portal';
    case 'blog':
      if (options?.blogSlug) {
        const cleanSlug = options.blogSlug.trim().replace(/^\/+|\/+$/g, '');
        return cleanSlug ? `/blog/${encodeURIComponent(cleanSlug)}` : '/blog';
      }
      return '/blog';
    case 'not-found':
      return '/';
    default:
      return `/${route}`;
  }
}

export function buildCanonicalUrl(
  route: PageRoute,
  options?: { blogSlug?: string },
): string | null {
  if (
    route === 'admin' ||
    route === 'admin-login' ||
    route === 'portal' ||
    route === 'not-found'
  ) {
    return null;
  }
  const path = buildRoutePath(route, options);
  return `${CANONICAL_SITE_ORIGIN}${path}`;
}

/**
 * Safely merges query params from window.location.search and any query string embedded inside a legacy hash URL.
 */
function mergeSearchParams(windowSearch: string, hashQuery: string): string {
  const params = new URLSearchParams(windowSearch || '');
  if (hashQuery) {
    const extra = new URLSearchParams(hashQuery);
    extra.forEach((value, key) => {
      if (!params.has(key)) params.set(key, value);
    });
  }
  const str = params.toString();
  return str ? `?${str}` : '';
}

function decodeSegmentSafe(raw: string): string {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

/**
 * Parses a clean pathname (e.g., '/services', '/blog/my-post', '/portal/<token>', '/admin/pricing').
 */
export function parsePathname(pathname: string): {
  route: PageRoute;
  portalToken: string;
  blogSlug: string;
} {
  const normalized = (pathname || '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  const lower = normalized.toLowerCase();

  if (lower === '/') {
    return { route: 'home', portalToken: '', blogSlug: '' };
  }

  // Independent Admin Portal routes
  if (lower === '/admin/login') {
    return { route: 'admin-login', portalToken: '', blogSlug: '' };
  }
  if (lower === '/admin' || lower.startsWith('/admin/')) {
    return { route: 'admin', portalToken: '', blogSlug: '' };
  }

  // Client Project Portal: /portal/:token
  const portalMatch = normalized.match(/^\/portal\/([^/]+)$/i);
  if (portalMatch) {
    return { route: 'portal', portalToken: decodeSegmentSafe(portalMatch[1]), blogSlug: '' };
  }

  // Blog article detail: /blog/:slug
  const blogMatch = normalized.match(/^\/blog\/([^/]+)$/i);
  if (blogMatch) {
    return { route: 'blog', portalToken: '', blogSlug: decodeSegmentSafe(blogMatch[1]) };
  }

  // Static top-level public routes
  const singleSegment = lower.replace(/^\/+/, '');
  if (!singleSegment.includes('/') && STATIC_PUBLIC_ROUTES.has(singleSegment as PageRoute)) {
    return { route: singleSegment as PageRoute, portalToken: '', blogSlug: '' };
  }

  return { route: 'not-found', portalToken: '', blogSlug: '' };
}

/**
 * Parses a legacy hash route (only hashes starting with '#/' or matching known route names)
 * and returns the clean target path if recognized. Non-route anchor fragments like '#faq' return null.
 */
export function parseLegacyHash(
  rawHash: string,
  windowSearch = '',
): { route: PageRoute; portalToken: string; blogSlug: string; cleanUrl: string } | null {
  if (!rawHash || rawHash === '#') return null;
  const startsWithHashSlash = rawHash.startsWith('#/');
  const stripped = rawHash.replace(/^#\/?/, '').trim();

  // Handle '#/' -> '/'
  if (startsWithHashSlash && stripped === '') {
    const mergedSearch = mergeSearchParams(windowSearch, '');
    return {
      route: 'home',
      portalToken: '',
      blogSlug: '',
      cleanUrl: `/${mergedSearch}`,
    };
  }

  const qIdx = stripped.indexOf('?');
  const pathPart = (qIdx >= 0 ? stripped.slice(0, qIdx) : stripped).replace(/\/+$/, '');
  const hashQuery = qIdx >= 0 ? stripped.slice(qIdx + 1) : '';
  const mergedSearch = mergeSearchParams(windowSearch, hashQuery);
  const candidatePath = `/${pathPart.replace(/^\/+/, '')}`;
  const parsed = parsePathname(candidatePath);

  if (parsed.route === 'not-found') {
    // Only treat unknown strings as legacy routes when explicitly prefixed with '#/'
    return null;
  }

  const cleanTargetPath =
    parsed.route === 'admin' && candidatePath.toLowerCase().startsWith('/admin/')
      ? candidatePath.toLowerCase()
      : buildRoutePath(parsed.route, {
          blogSlug: parsed.blogSlug,
          portalToken: parsed.portalToken,
        });

  // For bare '#about' (without slash), only rewrite when it matches a valid route
  if (!startsWithHashSlash && !STATIC_PUBLIC_ROUTES.has(parsed.route)) {
    return null;
  }

  return {
    ...parsed,
    cleanUrl: `${cleanTargetPath}${mergedSearch}`,
  };
}

/**
 * Resolves the active route from pathname + optional search + optional legacy hash.
 * Pure function so it can be unit-tested in Node without DOM globals.
 */
export function resolveLocation(
  pathname: string,
  search = '',
  hash = '',
): ParsedLocation {
  const legacy = parseLegacyHash(hash, search);
  if (legacy) {
    return {
      route: legacy.route,
      portalToken: legacy.portalToken,
      blogSlug: legacy.blogSlug,
      legacyRedirectUrl: legacy.cleanUrl,
    };
  }

  const parsed = parsePathname(pathname);
  return {
    ...parsed,
    legacyRedirectUrl: null,
  };
}

/**
 * Returns true when an anchor click should be intercepted for SPA navigation
 * (unmodified left click so Cmd/Ctrl+click, middle-click, and Shift+click still work naturally).
 */
export function isPlainLeftClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented?: boolean;
}): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
