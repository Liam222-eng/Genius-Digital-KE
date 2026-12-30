import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreDb() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalAutoDetectLongPolling: true,
        },
        firebaseConfig.firestoreDatabaseId,
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}

export const db = createFirestoreDb();
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn('Could not enable Firebase local auth persistence:', err);
  });
}
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const OWNER_EMAIL = 'bonfacenyakundi222@gmail.com';
export const OWNER_EMAILS: readonly string[] = [
  OWNER_EMAIL,
  'info@geniusdigital.co.ke',
  'geniusdigitalke1@gmail.com',
];

/**
 * Optional permanent Firebase Auth UID pins for owner accounts.
 * Keep empty until the exact live Firebase Auth UID is confirmed from the signed-in session.
 * Never add guessed or placeholder UIDs.
 */
export const OWNER_UIDS: readonly string[] = [];

export function isPrimaryOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === OWNER_EMAIL;
}

export function isOwnerAccountEmail(email?: string | null): boolean {
  if (!email) return false;
  return OWNER_EMAILS.includes(email.trim().toLowerCase());
}

export function isOwnerAccountUid(uid?: string | null): boolean {
  if (!uid) return false;
  return OWNER_UIDS.includes(uid.trim());
}

export function isPermanentOwnerAccount(params: {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
}): boolean {
  if (!params.uid || !params.uid.trim()) return false;
  if (params.emailVerified !== true) return false;
  return isOwnerAccountUid(params.uid) || isOwnerAccountEmail(params.email);
}

export function isProtectedOwnerMember(member?: {
  id?: string | null;
  uid?: string | null;
  email?: string | null;
} | null): boolean {
  if (!member) return false;
  return (
    isOwnerAccountUid(member.id) ||
    isOwnerAccountUid(member.uid) ||
    isOwnerAccountEmail(member.email)
  );
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreErrorMessage(
  err: unknown,
  fallback = 'The operation could not be completed. Please try again.',
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;

  let parsedError = raw;
  let opPath = '';
  if (raw.trim().startsWith('{')) {
    try {
      const info = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (typeof info.error === 'string' && info.error.trim()) {
        parsedError = info.error;
      }
      if (typeof info.path === 'string' && info.path.trim()) {
        opPath = info.path;
      }
    } catch {
      // Keep raw string
    }
  }

  const lower = parsedError.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    const activeUser = auth.currentUser;
    const isVerifiedOwner = isPermanentOwnerAccount({
      uid: activeUser?.uid,
      email: activeUser?.email,
      emailVerified: activeUser?.emailVerified,
    });
    if (isVerifiedOwner) {
      return opPath
        ? `Firestore rejected "${opPath}" for verified owner ${activeUser?.email || ''}. Your local firestore.rules likely have not been deployed to project "${firebaseConfig.projectId}" (database "${firebaseConfig.firestoreDatabaseId}") yet. Run "firebase deploy --only firestore:rules" from an authorized Firebase CLI account and try again.`
        : `Firestore rejected this request for verified owner ${activeUser?.email || ''}. Your local firestore.rules likely have not been deployed to project "${firebaseConfig.projectId}" yet. Run "firebase deploy --only firestore:rules" and try again.`;
    }
    return opPath
      ? `Permission denied for "${opPath}". Ensure you are signed in with an active verified account that has permission for this action.`
      : 'Permission denied. Ensure you are signed in with an active verified account that has permission for this action.';
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
    return 'Unable to reach the database right now. Check your internet connection and try again.';
  }
  if (lower.includes('quota')) {
    return 'Database quota limit reached. Please try again later or check your Firebase quota.';
  }
  return parsedError;
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn(
        'Cloud Firestore could not be reached right away; retrying automatically with long-polling fallback.',
      );
    }
    return false;
  }
}

if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    void testConnection();
  }, 3000);
}
