import assert from 'node:assert/strict';
import {
  classifyPaginationError,
  formatCompletenessCount,
  formatPartialMetricNote,
  isValidDocumentSnapshotCursor,
  mergeRecordsDeduped,
  paginateAllPages,
} from '../src/lib/paginationUtils';
import { computeCustomerMetrics, findDuplicateClient } from '../src/lib/customersUtils';
import type { ClientRecord, CrossProjectInvoiceItem, PortalProjectRecord } from '../src/types/models';

interface MockSnap<T extends { id: string; createdAt: string }> {
  id: string;
  data: T;
  exists: () => boolean;
}

/**
 * Simulates Firestore's built-in single-field descending ordering on `createdAt`
 * with implicit `__name__ DESC` tie-breaking when given a DocumentSnapshot cursor.
 */
function simulateFirestorePage<T extends { id: string; createdAt: string }>(
  dataset: T[],
  pageSize: number,
  cursor: MockSnap<T> | null,
): { items: T[]; hasMore: boolean; nextCursor: MockSnap<T> | null } {
  if (cursor !== null && !isValidDocumentSnapshotCursor(cursor)) {
    throw new Error('Invalid pagination cursor.');
  }

  const sorted = [...dataset].sort((a, b) => {
    const cmp = b.createdAt.localeCompare(a.createdAt);
    if (cmp !== 0) return cmp;
    return b.id.localeCompare(a.id); // implicit __name__ DESC tie-breaker
  });

  let startIdx = 0;
  if (cursor) {
    const found = sorted.findIndex(
      (doc) => doc.createdAt === cursor.data.createdAt && doc.id === cursor.id,
    );
    if (found < 0) {
      throw new Error('Cursor document no longer exists.');
    }
    startIdx = found + 1;
  }

  const slice = sorted.slice(startIdx, startIdx + pageSize + 1);
  const hasMore = slice.length > pageSize;
  const pageItems = hasMore ? slice.slice(0, pageSize) : slice;
  const last = pageItems[pageItems.length - 1];

  return {
    items: pageItems,
    hasMore,
    nextCursor:
      hasMore && last
        ? { id: last.id, data: last, exists: () => true }
        : null,
  };
}

function makeProject(index: number, createdAt?: string): PortalProjectRecord {
  const id = `prj-${String(index).padStart(5, '0')}`;
  const isCompleted = index % 4 === 0;
  const isOverdue = !isCompleted && index % 5 === 0;
  return {
    id,
    projectRef: `PRJ-${index}`,
    clientId: `cli-${String(index % 300).padStart(5, '0')}`,
    clientName: `Client ${index % 300}`,
    clientEmail: `client${index % 300}@example.test`,
    title: `Project ${index}`,
    serviceCategory: 'Software Development',
    description: 'Test project',
    expectedCompletionDate: isOverdue ? '2020-01-01' : '2099-12-31',
    progressPct: isCompleted ? 100 : 40,
    status: isCompleted ? 'Completed' : 'In Progress',
    currentSpaceHash: `hash-${index}`,
    linkStatus: 'active',
    createdAt: createdAt ?? new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
  };
}

function makeClient(index: number, createdAt?: string): ClientRecord {
  const id = `cli-${String(index).padStart(5, '0')}`;
  const isBusiness = index % 3 === 0;
  return {
    id,
    fullName: `Customer ${index}`,
    businessName: isBusiness ? `Company ${index}` : undefined,
    customerType: isBusiness ? 'Business' : 'Individual',
    status: index % 10 === 0 ? 'Inactive' : 'Active',
    email: `customer${index}@example.test`,
    phone: `+2547${String(10000000 + index).slice(0, 8)}`,
    registeredDate: new Date().toISOString().slice(0, 10),
    createdAt: createdAt ?? new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
  };
}

async function runTests() {
  // 1. More than 150 projects (342 projects across 3 pages of 150)
  {
    const projects = Array.from({ length: 342 }, (_, i) => makeProject(i + 1));
    const res = await paginateAllPages<
      PortalProjectRecord & { createdAt: string },
      MockSnap<PortalProjectRecord & { createdAt: string }>
    >({
      fetchPage: async (cursor) =>
        simulateFirestorePage(
          projects as Array<PortalProjectRecord & { createdAt: string }>,
          150,
          cursor,
        ),
      getCursorKey: (snap) => snap.id,
    });
    assert.equal(res.isComplete, true);
    assert.equal(res.forbidden, false);
    assert.equal(res.pagesLoaded, 3);
    assert.equal(res.items.length, 342);
    assert.equal(new Set(res.items.map((p) => p.id)).size, 342);
    console.log('PASS: 1. Retrieved 342 projects across 3 pages with zero duplicates');
  }

  // 2. More than 1,500 customers (1,735 customers across 12 pages of 150 — exceeds old 10-page cap)
  {
    const customers = Array.from({ length: 1735 }, (_, i) => makeClient(i + 1));
    const res = await paginateAllPages<
      ClientRecord & { createdAt: string },
      MockSnap<ClientRecord & { createdAt: string }>
    >({
      fetchPage: async (cursor) =>
        simulateFirestorePage(
          customers as Array<ClientRecord & { createdAt: string }>,
          150,
          cursor,
        ),
      getCursorKey: (snap) => snap.id,
    });
    assert.equal(res.isComplete, true);
    assert.equal(res.forbidden, false);
    assert.equal(res.pagesLoaded, 12);
    assert.equal(res.items.length, 1735);
    assert.equal(new Set(res.items.map((c) => c.id)).size, 1735);
    console.log('PASS: 2. Retrieved 1,735 customers across 12 pages (old 1,500 ceiling removed)');
  }

  // 3. Multiple records with identical createdAt timestamps spanning page boundaries
  {
    const sameTs = '2026-06-15T12:00:00.000Z';
    const tiedClients = Array.from({ length: 37 }, (_, i) => makeClient(i + 1, sameTs));
    const res = await paginateAllPages<
      ClientRecord & { createdAt: string },
      MockSnap<ClientRecord & { createdAt: string }>
    >({
      fetchPage: async (cursor) =>
        simulateFirestorePage(
          tiedClients as Array<ClientRecord & { createdAt: string }>,
          10,
          cursor,
        ),
      getCursorKey: (snap) => snap.id,
    });
    assert.equal(res.isComplete, true);
    assert.equal(res.pagesLoaded, 4);
    assert.equal(res.items.length, 37);
    assert.equal(new Set(res.items.map((c) => c.id)).size, 37);
    console.log('PASS: 3. Identical createdAt timestamps across 4 pages produce zero skips/duplicates');
  }

  // 4. Missing or invalid pagination cursors & stalled cursor protection
  {
    assert.equal(isValidDocumentSnapshotCursor(null), false);
    assert.equal(isValidDocumentSnapshotCursor(undefined), false);
    assert.equal(isValidDocumentSnapshotCursor({}), false);
    assert.equal(isValidDocumentSnapshotCursor({ id: '', exists: () => true }), false);
    assert.equal(isValidDocumentSnapshotCursor({ id: 'cli-1', exists: () => false }), false);
    assert.equal(isValidDocumentSnapshotCursor({ id: 'cli-1', exists: () => true }), true);

    assert.throws(
      () => simulateFirestorePage([], 10, { id: 'bad', data: makeClient(1), exists: () => false } as MockSnap<ClientRecord & { createdAt: string }>),
      /Invalid pagination cursor/,
    );

    const missingCursorRes = await paginateAllPages({
      fetchPage: async () => ({
        items: [makeClient(1)],
        hasMore: true,
        nextCursor: null,
      }),
      getCursorKey: (c: { id: string }) => c.id,
    });
    assert.equal(missingCursorRes.isComplete, false);
    assert.match(missingCursorRes.error || '', /cursor was missing/i);

    const repeatingCursorRes = await paginateAllPages({
      fetchPage: async () => ({
        items: [makeClient(1)],
        hasMore: true,
        nextCursor: { id: 'same-cursor' },
      }),
      getCursorKey: (c: { id: string }) => c.id,
    });
    assert.equal(repeatingCursorRes.isComplete, false);
    assert.match(repeatingCursorRes.error || '', /repeated/i);

    const emptyHasMoreRes = await paginateAllPages({
      fetchPage: async (_cursor, idx) => ({
        items: [],
        hasMore: true,
        nextCursor: { id: `cursor-${idx}` },
      }),
      getCursorKey: (c: { id: string }) => c.id,
    });
    assert.equal(emptyHasMoreRes.isComplete, false);
    assert.match(emptyHasMoreRes.error || '', /empty page/i);
    console.log('PASS: 4. Missing, invalid, empty, and repeating cursors stop safely with isComplete=false');
  }

  // 5. Permission-denied responses
  {
    const forbiddenRes = await paginateAllPages({
      fetchPage: async () => ({
        items: [],
        hasMore: false,
        nextCursor: null,
        forbidden: true,
      }),
      getCursorKey: (c: { id: string }) => c.id,
    });
    assert.equal(forbiddenRes.isComplete, false);
    assert.equal(forbiddenRes.forbidden, true);

    const thrownPermRes = await paginateAllPages({
      fetchPage: async () => {
        throw new Error('Missing or insufficient permissions.');
      },
      getCursorKey: (c: { id: string }) => c.id,
    });
    assert.equal(thrownPermRes.isComplete, false);
    assert.equal(thrownPermRes.forbidden, true);
    assert.equal(classifyPaginationError(new Error('Missing or insufficient permissions.')).isPermissionDenied, true);
    assert.equal(classifyPaginationError(new Error('The query requires an index.')).isMissingIndex, true);
    console.log('PASS: 5. Permission-denied responses mark forbidden=true and isComplete=false');
  }

  // 6. Network failure during later page (page 3 of 5)
  {
    const dataset = Array.from({ length: 70 }, (_, i) => makeClient(i + 1));
    const netFailRes = await paginateAllPages<
      ClientRecord & { createdAt: string },
      MockSnap<ClientRecord & { createdAt: string }>
    >({
      fetchPage: async (cursor, pageIndex) => {
        if (pageIndex === 2) {
          throw new Error('Client is offline / network unavailable');
        }
        return simulateFirestorePage(
          dataset as Array<ClientRecord & { createdAt: string }>,
          15,
          cursor,
        );
      },
      getCursorKey: (snap) => snap.id,
    });
    assert.equal(netFailRes.isComplete, false);
    assert.equal(netFailRes.forbidden, false);
    assert.equal(netFailRes.items.length, 30); // pages 1 and 2 collected, never flagged complete
    assert.match(netFailRes.error || '', /offline|network/i);
    console.log('PASS: 6. Network failure on page 3 preserves partial items with isComplete=false');
  }

  // 7. Duplicate customer prevention beyond page 1 & beyond 1,500 records
  {
    const customers = Array.from({ length: 1700 }, (_, i) => makeClient(i + 1));
    const fullScan = await paginateAllPages<
      ClientRecord & { createdAt: string },
      MockSnap<ClientRecord & { createdAt: string }>
    >({
      fetchPage: async (cursor) =>
        simulateFirestorePage(
          customers as Array<ClientRecord & { createdAt: string }>,
          150,
          cursor,
        ),
      getCursorKey: (snap) => snap.id,
    });
    assert.equal(fullScan.isComplete, true);
    const target = customers[1619]; // #1620
    const firstPageOnly = customers.slice(0, 150);
    assert.equal(findDuplicateClient(firstPageOnly, { email: target.email }), null);
    const foundFull = findDuplicateClient(fullScan.items, { email: target.email });
    assert.equal(foundFull?.client.id, target.id);
    const foundByPhone = findDuplicateClient(fullScan.items, { phone: target.phone });
    assert.equal(foundByPhone?.client.id, target.id);

    // Confirm dedupe merge helper protects against overlapping pages
    const merged = mergeRecordsDeduped(customers.slice(0, 160), customers.slice(140, 200));
    assert.equal(merged.length, 200);
    console.log('PASS: 7. Duplicate detection matches customer #1,620 by email and phone across all pages');
  }

  // 8. Dashboard metric accuracy across multiple pages & honest partial formatting
  {
    const clients = Array.from({ length: 320 }, (_, i) => makeClient(i + 1));
    const projects = Array.from({ length: 240 }, (_, i) => makeProject(i + 1));
    const invoices: CrossProjectInvoiceItem[] = [
      {
        projectId: projects[0].id,
        projectRef: projects[0].projectRef,
        projectTitle: projects[0].title,
        spaceHash: projects[0].currentSpaceHash,
        invoice: {
          id: 'inv-1',
          invoiceNumber: 'INV-1',
          projectName: projects[0].title,
          clientEmail: clients[0].email,
          lineItems: [],
          currency: 'KES',
          subtotalKes: 50000,
          taxRatePct: 0,
          taxAmountKes: 0,
          totalKes: 50000,
          amountPaidKes: 20000,
          balanceKes: 30000,
          issueDate: '2026-06-01',
          dueDate: '2026-06-30',
          paymentStatus: 'Partially Paid',
        },
      },
    ];

    const metrics = computeCustomerMetrics(clients, projects, invoices, []);
    assert.equal(metrics.total, 320);
    assert.equal(metrics.business, Math.floor(320 / 3)); // indices divisible by 3 (3,6,...,318) = 106
    assert.equal(metrics.individual, 320 - 106);
    assert.equal(metrics.active, 320 - 32); // every 10th is Inactive
    assert.ok(metrics.withOngoingProjects > 0);
    assert.equal(metrics.withOutstandingInvoices, 1);

    assert.equal(formatCompletenessCount(320, true), '320');
    assert.equal(formatCompletenessCount(150, false), '150+');
    assert.equal(
      formatPartialMetricNote('5 unpaid', false, 'first 60 of 240 projects'),
      '5 unpaid (first 60 of 240 projects)',
    );
    assert.equal(formatPartialMetricNote('5 unpaid', true), '5 unpaid');

    const activeProjects = projects.filter((p) => p.status !== 'Completed').length;
    const completedProjects = projects.filter((p) => p.status === 'Completed').length;
    assert.equal(completedProjects, 60);
    assert.equal(activeProjects, 180);
    console.log('PASS: 8. Dashboard metrics accurate across 320 clients & 240 projects; partial counts formatted honestly');
  }

  console.log('ALL 8 SCALABILITY & PAGINATION TESTS PASSED');
}

void runTests();
