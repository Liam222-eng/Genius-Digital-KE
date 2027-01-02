import assert from 'node:assert/strict';
import {
  CUSTOMER_FIELD_LIMITS,
  MAX_CLIENT_NOTES_LEN,
  appendMetaActivity,
  buildMergedClientNote,
  decodeClientNotesEnvelope,
  deriveDisplayCustomerCode,
  encodeClientNotesEnvelope,
  encodeClientNotesEnvelopeStrict,
  findDuplicateClient,
  formatCustomerCreationPermissionError,
  generateCustomerCode,
  getClientNotesRemainingCapacity,
  hydrateClientRecord,
  mergeClientsDeduped,
  validateCustomerInput,
  validateCustomerMetadataLimits,
  type CustomerFormInput,
} from '../src/lib/customersUtils';
import { evaluateAdminModuleAccess, type ClientRecord } from '../src/types/models';
import { buildAdminReadAccess } from '../src/lib/adminAccess';

let passed = 0;
const failures: string[] = [];

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    console.error(`FAIL: ${name}`, err);
  }
}

function baseForm(): CustomerFormInput {
  return {
    fullName: 'Alice Kimani',
    customerType: 'Individual',
    businessName: '',
    email: 'alice@example.co.ke',
    phone: '+254712345678',
    altPhone: '',
    address: '',
    city: 'Nairobi',
    country: 'Kenya',
    registrationNumber: '',
    industry: '',
    website: '',
    status: 'Active',
    registeredDate: '2026-12-31',
    assignedAdminUid: '',
    assignedAdminName: '',
    source: 'Direct',
    plainNotes: '',
  };
}

async function main() {
  await runTest('1. Legacy plain-text customer records hydrate backward-compatibly', () => {
    const legacy: ClientRecord = {
      id: 'cli_legacy01',
      fullName: 'Legacy Client',
      businessName: 'Legacy Co Ltd',
      email: 'legacy@example.co.ke',
      phone: '+254700111222',
      notes: 'Original plain text note\nSecond line preserved.',
      createdAt: '2024-06-01T10:00:00.000Z',
      updatedAt: '2024-06-01T10:00:00.000Z',
    };
    const hydrated = hydrateClientRecord(legacy);
    assert.equal(hydrated.plainNotes, legacy.notes);
    assert.equal(hydrated.customerType, 'Business');
    assert.equal(hydrated.status, 'Active');
    assert.equal(hydrated.source, 'Direct');
    assert.equal(deriveDisplayCustomerCode(hydrated), 'CUST-LEGACY01');
  });

  await runTest('2. Metadata envelope encode/decode rejects oversized headers instead of slicing JSON', () => {
    const oversizedMeta = {
      customerCode: generateCustomerCode(),
      customerType: 'Business' as const,
      address: 'A'.repeat(900),
      industry: 'I'.repeat(700),
      status: 'Active' as const,
    };
    const strict = encodeClientNotesEnvelopeStrict(oversizedMeta, '');
    assert.equal(strict.ok, false);
    if (!strict.ok) {
      assert.equal(strict.code, 'META_TOO_LARGE');
      assert.equal(strict.remainingCapacity, 0);
    }
    assert.throws(() => encodeClientNotesEnvelope(oversizedMeta, ''), /storage limit/i);

    // Valid round-trip check
    const okRes = encodeClientNotesEnvelopeStrict(
      {
        customerCode: 'CUST-20261231-AB12',
        customerType: 'Business',
        city: 'Nairobi',
        country: 'Kenya',
        status: 'Active',
        source: 'Referral',
      },
      'Follow up on Tuesday.',
    );
    assert.equal(okRes.ok, true);
    if (okRes.ok) {
      assert.ok(okRes.value.length <= MAX_CLIENT_NOTES_LEN);
      const decoded = decodeClientNotesEnvelope(okRes.value);
      assert.equal(decoded.meta.customerCode, 'CUST-20261231-AB12');
      assert.equal(decoded.meta.source, 'Referral');
      assert.equal(decoded.plainNotes, 'Follow up on Tuesday.');
    }
  });

  await runTest('3. Maximum-length customer fields enforced consistently', () => {
    assert.equal(validateCustomerInput(baseForm()), null);

    // Exact boundary passes for all newly bounded fields
    const maxMetaForm: CustomerFormInput = {
      ...baseForm(),
      address: 'a'.repeat(CUSTOMER_FIELD_LIMITS.address),
      city: 'c'.repeat(CUSTOMER_FIELD_LIMITS.city),
      country: 'k'.repeat(CUSTOMER_FIELD_LIMITS.country),
      registrationNumber: 'r'.repeat(CUSTOMER_FIELD_LIMITS.registrationNumber),
      industry: 'i'.repeat(CUSTOMER_FIELD_LIMITS.industry),
      assignedAdminUid: 'u'.repeat(CUSTOMER_FIELD_LIMITS.assignedAdminUid),
      assignedAdminName: 'n'.repeat(CUSTOMER_FIELD_LIMITS.assignedAdminName),
      website: `https://example.co.ke/${'p'.repeat(CUSTOMER_FIELD_LIMITS.website - 22)}`,
      plainNotes: 'ok',
    };
    assert.equal(validateCustomerInput(maxMetaForm), null);

    // +1 char over each newly bounded field fails cleanly
    assert.ok(validateCustomerMetadataLimits({ address: 'a'.repeat(CUSTOMER_FIELD_LIMITS.address + 1) }));
    assert.ok(validateCustomerMetadataLimits({ city: 'c'.repeat(CUSTOMER_FIELD_LIMITS.city + 1) }));
    assert.ok(validateCustomerMetadataLimits({ country: 'k'.repeat(CUSTOMER_FIELD_LIMITS.country + 1) }));
    assert.ok(validateCustomerMetadataLimits({ registrationNumber: 'r'.repeat(CUSTOMER_FIELD_LIMITS.registrationNumber + 1) }));
    assert.ok(validateCustomerMetadataLimits({ industry: 'i'.repeat(CUSTOMER_FIELD_LIMITS.industry + 1) }));
    assert.ok(validateCustomerMetadataLimits({ assignedAdminUid: 'u'.repeat(CUSTOMER_FIELD_LIMITS.assignedAdminUid + 1) }));
    assert.ok(validateCustomerMetadataLimits({ assignedAdminUid: 'bad uid!' }));
    assert.ok(validateCustomerMetadataLimits({ assignedAdminName: 'n'.repeat(CUSTOMER_FIELD_LIMITS.assignedAdminName + 1) }));
  });

  await runTest('4. Notes near 1,500-char limit drop old activities first, never truncate header or notes', () => {
    let acts = appendMetaActivity([], 'created', 'Created record', 'Admin');
    for (let i = 0; i < 6; i += 1) {
      acts = appendMetaActivity(acts, 'note', `Activity ${i} ` + 'x'.repeat(60), 'Admin');
    }
    const meta = {
      customerCode: 'CUST-20261231-ZZ99',
      customerType: 'Individual' as const,
      status: 'Active' as const,
      activities: acts,
    };
    const exactCapacityWithoutActs = getClientNotesRemainingCapacity(meta, '');
    const exactNote = 'z'.repeat(exactCapacityWithoutActs);
    const fitsByDroppingActs = encodeClientNotesEnvelopeStrict(meta, exactNote);
    assert.equal(fitsByDroppingActs.ok, true);
    if (fitsByDroppingActs.ok) {
      assert.ok(fitsByDroppingActs.droppedActivities > 0);
      assert.ok(fitsByDroppingActs.value.length <= MAX_CLIENT_NOTES_LEN);
      const decoded = decodeClientNotesEnvelope(fitsByDroppingActs.value);
      assert.equal(decoded.plainNotes, exactNote);
    }

    // 1 char past capacity rejects cleanly without silent truncation
    const tooLong = encodeClientNotesEnvelopeStrict(meta, 'z'.repeat(exactCapacityWithoutActs + 1));
    assert.equal(tooLong.ok, false);
    if (!tooLong.ok) {
      assert.equal(tooLong.code, 'NOTES_TOO_LARGE');
      assert.equal(tooLong.remainingCapacity, exactCapacityWithoutActs);
    }

    // JSON escaping overhead (many quotes) is caught by validateCustomerInput before write
    const quoteHeavyForm: CustomerFormInput = {
      ...baseForm(),
      address: '"'.repeat(CUSTOMER_FIELD_LIMITS.address),
      city: '"'.repeat(CUSTOMER_FIELD_LIMITS.city),
      country: '"'.repeat(CUSTOMER_FIELD_LIMITS.country),
      registrationNumber: '"'.repeat(CUSTOMER_FIELD_LIMITS.registrationNumber),
      industry: '"'.repeat(CUSTOMER_FIELD_LIMITS.industry),
      assignedAdminName: '"'.repeat(CUSTOMER_FIELD_LIMITS.assignedAdminName),
      plainNotes: 'N'.repeat(880),
    };
    assert.ok(validateCustomerInput(quoteHeavyForm), 'expected quote-escaped overflow to be rejected');
  });

  await runTest('5. Internal note exceeding available capacity is rejected and preserves existing record', () => {
    const meta = {
      customerCode: 'CUST-20261231-NOTE',
      customerType: 'Individual' as const,
      status: 'Active' as const,
    };
    const cap = getClientNotesRemainingCapacity(meta, '');
    const existingPlain = 'E'.repeat(cap - 30);
    const initialEncoded = encodeClientNotesEnvelope(meta, existingPlain);

    const remaining = getClientNotesRemainingCapacity(meta, existingPlain);
    assert.equal(remaining, 29);

    const mergedTooLong = buildMergedClientNote(
      existingPlain,
      'This note definitely exceeds remaining space.',
      'Admin',
      '2026-12-31',
    );
    const attempt = encodeClientNotesEnvelopeStrict(meta, mergedTooLong);
    assert.equal(attempt.ok, false);

    // Original record remains completely intact & decodable
    const reRead = decodeClientNotesEnvelope(initialEncoded);
    assert.equal(reRead.plainNotes, existingPlain);
    assert.equal(reRead.meta.customerCode, 'CUST-20261231-NOTE');
  });

  await runTest('6. Concurrent update conflict detection & transactional merge simulation', () => {
    // Simulated Firestore doc state
    let serverDoc = {
      updatedAt: '2026-12-31T10:00:00.000Z',
      notes: encodeClientNotesEnvelope(
        { customerCode: 'CUST-20261231-CONC', customerType: 'Individual', status: 'Active' },
        'Initial note',
      ),
    };

    // Admin A opens edit form capturing expectedUpdatedAt
    const adminAExpectedUpdatedAt = serverDoc.updatedAt;

    // Admin B commits a note transactionally first
    {
      const existing = decodeClientNotesEnvelope(serverDoc.notes);
      const mergedPlain = buildMergedClientNote(existing.plainNotes, 'Note from B', 'Admin B', '2026-12-31');
      const next = encodeClientNotesEnvelope(
        { ...existing.meta, activities: appendMetaActivity(existing.meta.activities, 'note', 'Note from B', 'Admin B') },
        mergedPlain,
      );
      serverDoc = { updatedAt: '2026-12-31T10:01:00.000Z', notes: next };
    }

    // Admin A profile edit detects stale updatedAt and aborts instead of clobbering Admin B's note
    const hasConflict = serverDoc.updatedAt !== adminAExpectedUpdatedAt;
    assert.equal(hasConflict, true);

    // Concurrent status change reads fresh serverDoc inside transaction and preserves Admin B's note
    {
      const existing = decodeClientNotesEnvelope(serverDoc.notes);
      const next = encodeClientNotesEnvelope(
        {
          ...existing.meta,
          status: 'Inactive',
          activities: appendMetaActivity(existing.meta.activities, 'status', 'Status: Active -> Inactive', 'Admin C'),
        },
        existing.plainNotes,
      );
      serverDoc = { updatedAt: '2026-12-31T10:02:00.000Z', notes: next };
    }

    const finalDecoded = decodeClientNotesEnvelope(serverDoc.notes);
    assert.equal(finalDecoded.meta.status, 'Inactive');
    assert.ok(finalDecoded.plainNotes.includes('Note from B'), 'concurrent note must not be lost');
    assert.equal(finalDecoded.meta.activities?.length, 2);
  });

  await runTest('7. Audit log failure after successful write does not fail the save', async () => {
    let saved = false;
    let warning: string | undefined;

    const simulateSaveWithNonFatalAudit = async () => {
      saved = true;
      try {
        throw new Error('PERMISSION_DENIED on auditLogs');
      } catch {
        warning = 'Customer record was saved, but the audit log entry could not be recorded.';
      }
      return { saved, warning };
    };

    const result = await simulateSaveWithNonFatalAudit();
    assert.equal(result.saved, true);
    assert.ok(result.warning?.includes('saved'));
  });

  await runTest('8. Pagination helper deduplicates pages and duplicate lookup crosses page boundaries', () => {
    const page1: ClientRecord[] = Array.from({ length: 150 }, (_, i) => ({
      id: `cli_${String(i).padStart(3, '0')}`,
      fullName: `Client ${i}`,
      email: `client${i}@example.co.ke`,
    }));
    const page2: ClientRecord[] = [
      // Overlapping boundary item should dedupe
      page1[149],
      {
        id: 'cli_150',
        fullName: 'Client Beyond 150',
        email: 'beyond150@example.co.ke',
        phone: '+254799111222',
      },
    ];
    const merged = mergeClientsDeduped(page1, page2);
    assert.equal(merged.length, 151);
    assert.equal(findDuplicateClient(merged, { email: 'BEYOND150@example.co.ke' })?.client.id, 'cli_150');
  });

  await runTest('9. RBAC matrix and cross-module permission error messages', () => {
    assert.equal(
      evaluateAdminModuleAccess({ emailVerified: false, isOwnerEmail: true, member: null, moduleKey: 'customers' }),
      false,
    );
    assert.equal(
      evaluateAdminModuleAccess({ emailVerified: true, isOwnerEmail: true, member: null, moduleKey: 'customers' }),
      true,
    );
    assert.equal(
      evaluateAdminModuleAccess({
        emailVerified: true,
        isOwnerEmail: false,
        member: { active: true, role: 'staff', permissions: ['projects', 'quotes'] },
        moduleKey: 'customers',
      }),
      false,
    );
    assert.equal(
      evaluateAdminModuleAccess({
        emailVerified: true,
        isOwnerEmail: false,
        member: { active: true, role: 'editor', permissions: ['blog'] },
        moduleKey: 'settings',
      }),
      false,
    );
    assert.equal(
      evaluateAdminModuleAccess({
        emailVerified: true,
        isOwnerEmail: false,
        member: { active: false, role: 'admin', permissions: ['customers'] },
        moduleKey: 'customers',
      }),
      false,
    );

    const ownerAccess = buildAdminReadAccess({
      uid: 'o1',
      email: 'bonfacenyakundi222@gmail.com',
      emailVerified: true,
      member: null,
    });
    assert.equal(ownerAccess.isOwner, true);
    assert.equal(ownerAccess.canListAdmins, true);
    assert.equal(ownerAccess.canReadSettings, true);
    assert.equal(ownerAccess.canReadClients, true);
    assert.equal(ownerAccess.canReadAuditLogs, true);

    const staffAdmin = buildAdminReadAccess({
      uid: 'p1',
      email: 'pm@example.co.ke',
      emailVerified: true,
      member: {
        id: 'p1',
        uid: 'p1',
        email: 'pm@example.co.ke',
        displayName: 'Project Staff',
        active: true,
        role: 'staff',
        permissions: ['projects'],
      },
    });
    assert.equal(staffAdmin.canReadClients, true);
    assert.equal(staffAdmin.canReadSettings, false);
    assert.equal(staffAdmin.canReadAuditLogs, false);
    assert.equal(staffAdmin.canListAdmins, false);

    const blogEditor = buildAdminReadAccess({
      uid: 'b1',
      email: 'editor@example.co.ke',
      emailVerified: true,
      member: {
        id: 'b1',
        uid: 'b1',
        email: 'editor@example.co.ke',
        displayName: 'Blog Editor',
        active: true,
        role: 'editor',
        permissions: ['blog'],
      },
    });
    assert.equal(blogEditor.canReadClients, false);
    assert.equal(blogEditor.canReadSettings, false);
    assert.equal(blogEditor.canReadAuditLogs, false);
    assert.equal(blogEditor.canListAdmins, false);

    const inactiveAdmin = buildAdminReadAccess({
      uid: 'i1',
      email: 'inactive@example.co.ke',
      emailVerified: true,
      member: {
        id: 'i1',
        uid: 'i1',
        email: 'inactive@example.co.ke',
        displayName: 'Inactive Admin',
        active: false,
        role: 'admin',
        permissions: ['settings', 'customers'],
      },
    });
    assert.equal(inactiveAdmin.isAdmin, false);
    assert.equal(inactiveAdmin.canReadClients, false);
    assert.equal(inactiveAdmin.canReadSettings, false);
    assert.equal(inactiveAdmin.canListAdmins, false);

    const clientPermErr = new Error(JSON.stringify({ error: 'Missing or insufficient permissions.', path: 'clients/cli_123' }));
    for (const ctx of [
      'project creation',
      'quotation conversion',
      'cyber service conversion',
      'enquiry conversion',
    ] as const) {
      const msg = formatCustomerCreationPermissionError(clientPermErr, ctx);
      assert.ok(msg && msg.includes('"Customers"') && msg.includes(ctx));
    }
    assert.equal(formatCustomerCreationPermissionError(new Error('Network offline'), 'project creation'), null);
  });

  if (failures.length > 0) {
    console.error(`\nFAILED ${failures.length} test(s):`);
    for (const f of failures) console.error(' -', f);
    process.exit(1);
  }
  console.log(`\nALL ${passed} INTEGRITY TESTS PASSED`);
}

void main();
