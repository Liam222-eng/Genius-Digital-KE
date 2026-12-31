export interface PageFetchResult<T extends { id: string }, C> {
  items: T[];
  hasMore: boolean;
  nextCursor: C | null;
  forbidden?: boolean;
}

export interface PaginateAllResult<T extends { id: string }> {
  items: T[];
  isComplete: boolean;
  pagesLoaded: number;
  forbidden: boolean;
  error?: string;
}

export interface PortalCompletenessState {
  clientsComplete: boolean;
  projectsComplete: boolean;
  invoicesComplete: boolean;
  paymentsComplete: boolean;
  filesComplete: boolean;
  messagesComplete: boolean;
  quotesComplete: boolean;
  enquiriesComplete: boolean;
  clientsError?: string;
  projectsError?: string;
  aggregatesProjectsScanned?: number;
  aggregatesProjectsTotal?: number;
  aggregatesTruncated?: boolean;
}

export const DEFAULT_COMPLETE_PORTAL_STATE: PortalCompletenessState = {
  clientsComplete: true,
  projectsComplete: true,
  invoicesComplete: true,
  paymentsComplete: true,
  filesComplete: true,
  messagesComplete: true,
  quotesComplete: true,
  enquiriesComplete: true,
};

/**
 * Merges paginated records while preserving insertion order and deduplicating by document ID.
 */
export function mergeRecordsDeduped<T extends { id: string }>(
  existing: T[],
  incoming: T[],
): T[] {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Validates that a pagination cursor looks like an existing Firestore DocumentSnapshot
 * before passing it to `startAfter(...)`. Prevents silent resets or SDK crashes on
 * null/malformed/non-existent cursors.
 */
export function isValidDocumentSnapshotCursor(
  cursor: unknown,
): cursor is { id: string; exists: () => boolean } {
  if (!cursor || typeof cursor !== 'object') return false;
  const candidate = cursor as { id?: unknown; exists?: unknown };
  if (typeof candidate.id !== 'string' || candidate.id.trim().length === 0) return false;
  if (typeof candidate.exists !== 'function') return false;
  try {
    return candidate.exists() === true;
  } catch {
    return false;
  }
}

/**
 * Classifies common Firestore pagination failures cleanly without hiding cause details.
 */
export function classifyPaginationError(err: unknown): {
  isPermissionDenied: boolean;
  isMissingIndex: boolean;
  isNetworkError: boolean;
  message: string;
} {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : String(err);
  let detail = raw;
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        detail = parsed.error;
      }
    } catch {
      // keep raw message
    }
  }
  const lower = detail.toLowerCase();
  const isPermissionDenied =
    lower.includes('permission') || lower.includes('insufficient') || lower.includes('permission-denied');
  const isMissingIndex =
    lower.includes('requires an index') || lower.includes('failed-precondition');
  const isNetworkError =
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('unavailable') ||
    lower.includes('timeout') ||
    lower.includes('fetch');

  return {
    isPermissionDenied,
    isMissingIndex,
    isNetworkError,
    message: detail || 'Pagination request failed.',
  };
}

/**
 * Deterministically walks every cursor-based page until `hasMore === false`.
 * - No arbitrary low page cap (only guards against infinite/stalled cursor loops).
 * - Never reports a partial or failed scan as `isComplete: true`.
 */
export async function paginateAllPages<T extends { id: string }, C>(params: {
  fetchPage: (cursor: C | null, pageIndex: number) => Promise<PageFetchResult<T, C>>;
  getCursorKey: (cursor: C) => string;
  initialCursor?: C | null;
  safetyMaxPages?: number;
}): Promise<PaginateAllResult<T>> {
  const safetyMaxPages = params.safetyMaxPages ?? 2000;
  let collected: T[] = [];
  let cursor: C | null = params.initialCursor ?? null;
  let pagesLoaded = 0;
  const seenCursorKeys = new Set<string>();

  while (pagesLoaded < safetyMaxPages) {
    let page: PageFetchResult<T, C>;
    try {
      page = await params.fetchPage(cursor, pagesLoaded);
    } catch (err) {
      const classified = classifyPaginationError(err);
      return {
        items: collected,
        isComplete: false,
        pagesLoaded,
        forbidden: classified.isPermissionDenied,
        error: classified.message,
      };
    }

    pagesLoaded += 1;

    if (page.forbidden) {
      return {
        items: collected,
        isComplete: false,
        pagesLoaded,
        forbidden: true,
        error: 'Permission denied while reading records.',
      };
    }

    collected = mergeRecordsDeduped(collected, page.items);

    if (!page.hasMore) {
      return {
        items: collected,
        isComplete: true,
        pagesLoaded,
        forbidden: false,
      };
    }

    if (page.nextCursor === null || page.nextCursor === undefined) {
      return {
        items: collected,
        isComplete: false,
        pagesLoaded,
        forbidden: false,
        error: 'Pagination stopped because the next page cursor was missing.',
      };
    }

    const nextKey = params.getCursorKey(page.nextCursor);
    if (!nextKey || seenCursorKeys.has(nextKey)) {
      return {
        items: collected,
        isComplete: false,
        pagesLoaded,
        forbidden: false,
        error: 'Pagination stopped because the cursor repeated without advancing.',
      };
    }
    if (page.items.length === 0) {
      return {
        items: collected,
        isComplete: false,
        pagesLoaded,
        forbidden: false,
        error: 'Pagination stopped because an empty page reported additional records.',
      };
    }

    seenCursorKeys.add(nextKey);
    cursor = page.nextCursor;
  }

  return {
    items: collected,
    isComplete: false,
    pagesLoaded,
    forbidden: false,
    error: `Pagination safety cap reached after ${safetyMaxPages} pages.`,
  };
}

/**
 * Formats a count honestly: appends "+" when the underlying dataset is partial/incomplete.
 */
export function formatCompletenessCount(count: number, isComplete: boolean): string {
  return isComplete ? String(count) : `${count}+`;
}

/**
 * Builds an explicit metric suffix/subtitle warning when a statistic is based on a partial load.
 */
export function formatPartialMetricNote(
  baseText: string,
  isComplete: boolean,
  partialHint = 'partial loaded set',
): string {
  return isComplete ? baseText : `${baseText} (${partialHint})`;
}
