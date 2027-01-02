import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadFirebaseConfig() {
  try {
    const raw = fs.readFileSync(path.join(ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return {
      projectId: 'hypnotic-task-0smzh',
      firestoreDatabaseId: 'ai-studio-fc43086d-5a12-43f1-9303-f4f25f6d5bcb',
    };
  }
}

const FIREBASE_CONFIG = loadFirebaseConfig();
export const FIREBASE_PROJECT_ID = FIREBASE_CONFIG.projectId;
export const FIRESTORE_DATABASE_ID = FIREBASE_CONFIG.firestoreDatabaseId || '(default)';
const EXPECTED_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const FIRESTORE_DOC_BASE = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  FIREBASE_PROJECT_ID,
)}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents`;

export const PERMANENT_OWNER_EMAILS = new Set([
  'bonfacenyakundi222@gmail.com',
  'info@geniusdigital.co.ke',
  'geniusdigitalke1@gmail.com',
]);

export const ALL_ADMIN_MODULE_KEYS = [
  'overview',
  'starter',
  'homepage',
  'services',
  'media',
  'portfolio',
  'pricing',
  'blog',
  'websiteInfo',
  'customers',
  'enquiries',
  'quotes',
  'projects',
  'links',
  'invoices',
  'payments',
  'cyberServices',
  'files',
  'messages',
  'analytics',
  'settings',
];

let jwksCache = { keysByKid: new Map(), expiresAt: 0 };

function base64UrlToBuffer(str) {
  const normalized = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function parseMaxAgeMs(cacheControlHeader) {
  const match = String(cacheControlHeader || '').match(/max-age=(\d+)/i);
  const seconds = match ? Math.max(60, Math.min(86_400, Number(match[1]))) : 3600;
  return seconds * 1000;
}

async function getGooglePublicKeys(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && jwksCache.expiresAt > now && jwksCache.keysByKid.size > 0) {
    return jwksCache.keysByKid;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(JWKS_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`JWKS fetch failed (${res.status})`);
    const body = await res.json();
    const map = new Map();
    for (const jwk of Array.isArray(body?.keys) ? body.keys : []) {
      if (jwk && typeof jwk.kid === 'string' && jwk.kty === 'RSA') {
        const keyObject = crypto.createPublicKey({ key: jwk, format: 'jwk' });
        map.set(jwk.kid, keyObject);
      }
    }
    if (map.size === 0) throw new Error('JWKS returned no RSA keys');
    jwksCache = {
      keysByKid: map,
      expiresAt: now + parseMaxAgeMs(res.headers.get('cache-control')),
    };
    return map;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies a Firebase Auth ID Token RS256 signature against Google's official JWKS.
 * Requires zero IAM permissions.
 */
export async function verifyFirebaseIdToken(idToken) {
  const raw = String(idToken || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3) return null;

  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlToBuffer(parts[0]).toString('utf8'));
    payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8'));
  } catch {
    return null;
  }

  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  if (!payload || typeof payload !== 'object') return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.iss !== EXPECTED_ISSUER) return null;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 128) {
    return null;
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  let keys = await getGooglePublicKeys(false);
  let pubKey = keys.get(header.kid);
  if (!pubKey) {
    keys = await getGooglePublicKeys(true);
    pubKey = keys.get(header.kid);
  }
  if (!pubKey) return null;

  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  const signature = base64UrlToBuffer(parts[2]);
  const valid = crypto.verify('RSA-SHA256', signingInput, pubKey, signature);
  if (!valid) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name.trim() : '',
  };
}

export function extractBearerToken(req) {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 20 ? token : null;
}

function readFirestoreString(field) {
  return typeof field?.stringValue === 'string' ? field.stringValue : '';
}

function readFirestoreBool(field) {
  return field?.booleanValue === true;
}

function readFirestoreStringArray(field) {
  const values = field?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  return values.map((v) => readFirestoreString(v)).filter(Boolean);
}

/**
 * Fetches and evaluates the caller's active /admins/{uid} record using their own
 * verified Firebase Auth ID token (never bypasses firestore.rules).
 * Matches firestore.rules: active defaults to true unless explicitly false,
 * and super admin roles are strictly 'super_admin' or 'owner'.
 */
export async function resolveAdminAccessFromToken(
  idToken,
  decodedUser,
  options = {},
) {
  if (!decodedUser || !decodedUser.uid || decodedUser.emailVerified !== true) {
    return { allowed: false, isAdmin: false, isOwner: false, isSuperAdmin: false, permissions: [], reason: 'Verified Google account required.' };
  }

  if (decodedUser.email && PERMANENT_OWNER_EMAILS.has(decodedUser.email.toLowerCase())) {
    return {
      allowed: true,
      isAdmin: true,
      isOwner: true,
      isSuperAdmin: true,
      role: 'owner',
      uid: decodedUser.uid,
      email: decodedUser.email,
      permissions: [...ALL_ADMIN_MODULE_KEYS],
    };
  }

  const requiredModules = Array.isArray(options.requiredModules) ? options.requiredModules : null;
  const fetchFn = typeof options.fetchFn === 'function' ? options.fetchFn : fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchFn(
      `${FIRESTORE_DOC_BASE}/admins/${encodeURIComponent(decodedUser.uid)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        signal: controller.signal,
      },
    );
    if (!res.ok) {
      return {
        allowed: false,
        isAdmin: false,
        isOwner: false,
        isSuperAdmin: false,
        permissions: [],
        reason: 'Active administrator record not found or unauthorized.',
      };
    }
    const doc = await res.json();
    const fields = doc?.fields || {};
    const active = fields.active?.booleanValue !== false;
    const role = readFirestoreString(fields.role).trim().toLowerCase();
    const permissions = readFirestoreStringArray(fields.permissions).map((p) => p.trim());

    if (!active) {
      return {
        allowed: false,
        isAdmin: false,
        isOwner: false,
        isSuperAdmin: false,
        permissions: [],
        reason: 'Administrator account is inactive.',
      };
    }

    const isSuper = role === 'super_admin' || role === 'owner';
    const effectivePermissions = isSuper ? [...ALL_ADMIN_MODULE_KEYS] : permissions;
    const moduleAllowed =
      isSuper ||
      !requiredModules ||
      requiredModules.length === 0 ||
      requiredModules.some((key) => effectivePermissions.includes(key));

    return {
      allowed: moduleAllowed,
      isAdmin: true,
      isOwner: false,
      isSuperAdmin: isSuper,
      role: isSuper ? 'super_admin' : role || 'admin',
      uid: decodedUser.uid,
      email: decodedUser.email,
      permissions: effectivePermissions,
      reason: moduleAllowed ? undefined : 'Your role does not have permission for this module.',
    };
  } catch {
    return {
      allowed: false,
      isAdmin: false,
      isOwner: false,
      isSuperAdmin: false,
      permissions: [],
      reason: 'Unable to verify administrator permissions.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks whether a verified Firebase Auth user is authorized to read analytics.
 * Matches firestore.rules: permanent verified owners OR active admins/{uid}
 * with super_admin/owner role or 'analytics'/'overview' permission.
 * Uses the caller's own Bearer ID token — never bypasses Firestore rules.
 */
export async function checkAdminAnalyticsAccess(idToken, decodedUser, options = {}) {
  const result = await resolveAdminAccessFromToken(idToken, decodedUser, {
    requiredModules: ['analytics', 'overview'],
    fetchFn: options.fetchFn,
  });
  if (result.allowed) {
    return {
      allowed: true,
      role: result.role,
      uid: result.uid,
      email: result.email,
      permissions: result.permissions,
    };
  }
  return {
    allowed: false,
    reason:
      result.isAdmin && !result.allowed
        ? 'Your role does not have Analytics or Overview permission.'
        : result.reason,
  };
}

/**
 * Verifies a Bearer Firebase ID token and confirms the caller is either one of
 * the permanent verified owners or an active /admins/{uid} member.
 * When `options.requiredModules` is provided, also enforces module-level RBAC.
 */
export async function isVerifiedAdminBearer(req, options = {}) {
  const token = extractBearerToken(req);
  if (!token) return false;
  try {
    const verifyFn =
      typeof options.verifyFn === 'function' ? options.verifyFn : verifyFirebaseIdToken;
    const user = await verifyFn(token);
    if (!user || user.emailVerified !== true) return false;
    const access = await resolveAdminAccessFromToken(token, user, {
      requiredModules: options.requiredModules,
      fetchFn: options.fetchFn,
    });
    return access.allowed;
  } catch {
    return false;
  }
}

