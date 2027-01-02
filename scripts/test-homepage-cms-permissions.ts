import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ADMIN_DEFAULT_PERMISSIONS_BY_ROLE,
  ADMIN_PERMISSION_MODULES,
  ALL_ADMIN_MODULE_KEYS,
  evaluateAdminModuleAccess,
  getEffectiveMemberPermissions,
  isEffectiveSuperAdmin,
  type AdminMemberRecord,
} from '../src/types/models';
import { buildAdminReadAccess } from '../src/lib/adminAccess';
import { isPermanentOwnerAccount } from '../src/lib/firebase';
import {
  diffHomepageSections,
  HOMEPAGE_SYNCED_SETTINGS_KEYS,
  normalizeHomepageConfig,
} from '../src/lib/homepageRepository';
import { DEFAULT_HOMEPAGE_CONFIG } from '../src/data/defaults';
import { resolveAdminAccessFromToken } from '../server/firebase-auth.mjs';

const ROOT = process.cwd();
const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');

let passed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    console.error(`FAIL: ${name}`, err);
  }
}

// Lightweight evaluator matching firestore.rules helper semantics for offline verification
function evalRulesHomepageAndSettings(ctx: {
  signedIn: boolean;
  emailVerified: boolean;
  uid: string;
  email: string;
  adminDoc?: { active?: boolean; role?: string; permissions?: string[] } | null;
}) {
  const ownerEmails = [
    'bonfacenyakundi222@gmail.com',
    'info@geniusdigital.co.ke',
    'geniusdigitalke1@gmail.com',
  ];
  const isVerified = ctx.signedIn && ctx.emailVerified;
  const isOwner = isVerified && ownerEmails.includes(ctx.email.toLowerCase());
  const hasActiveAdmin = isVerified && Boolean(ctx.adminDoc) && ctx.adminDoc?.active !== false;
  const isSuper =
    isOwner ||
    (hasActiveAdmin && ['super_admin', 'owner'].includes(String(ctx.adminDoc?.role || '')));
  const hasAnyModule = (keys: string[]) =>
    isOwner ||
    isSuper ||
    (hasActiveAdmin &&
      Array.isArray(ctx.adminDoc?.permissions) &&
      ctx.adminDoc!.permissions.some((p) => keys.includes(p)));

  const canSyncSettings = (changedKeys: string[]) =>
    isOwner ||
    hasAnyModule(['settings']) ||
    (hasAnyModule(['homepage', 'starter']) &&
      changedKeys.every((k) =>
        [...HOMEPAGE_SYNCED_SETTINGS_KEYS, 'updatedAt'].includes(k),
      ));

  return {
    getPublished: true,
    getDraft: hasAnyModule(['homepage', 'starter']),
    listConfigs: hasAnyModule(['homepage', 'starter']),
    writeDraft: hasAnyModule(['homepage', 'starter']),
    writePublished: hasAnyModule(['homepage', 'starter']),
    deletePublished: hasAnyModule(['homepage', 'starter']),
    deleteDraft: false,
    createRevision: hasAnyModule(['homepage', 'starter']),
    updateOrDeleteRevision: false,
    canSyncHomepageSettings: canSyncSettings(['heroHeadline', 'homeSections', 'updatedAt']),
    canEditGlobalSettings: canSyncSettings(['businessName', 'taxRatePct', 'updatedAt']),
  };
}

async function main() {
  await test('1. All 21 modules exist and canonical Homepage CMS key is "homepage"', () => {
    assert.equal(ADMIN_PERMISSION_MODULES.length, 21);
    assert.ok(ALL_ADMIN_MODULE_KEYS.includes('homepage'));
    assert.equal(
      ADMIN_PERMISSION_MODULES.find((m) => m.key === 'homepage')?.label,
      'Homepage CMS',
    );
  });

  await test('2. Verified permanent owner gets all 21 modules automatically (even with no admin doc or empty permissions)', async () => {
    const ownerEmailMixedCase = 'BonfaceNyakundi222@GMAIL.COM';
    const isOwner = isPermanentOwnerAccount({
      uid: 'owner-uid-1',
      email: ownerEmailMixedCase,
      emailVerified: true,
    });
    assert.equal(isOwner, true);
    assert.equal(
      isEffectiveSuperAdmin({
        emailVerified: true,
        isOwnerEmail: isOwner,
        member: null,
      }),
      true,
    );

    // Every single one of the 21 modules allowed without manual checkboxes
    for (const key of ALL_ADMIN_MODULE_KEYS) {
      assert.equal(
        evaluateAdminModuleAccess({
          emailVerified: true,
          isOwnerEmail: isOwner,
          member: { active: true, role: 'staff', permissions: [] },
          moduleKey: key,
        }),
        true,
        `Owner must automatically have access to module "${key}"`,
      );
    }

    const readAccess = buildAdminReadAccess({
      uid: 'owner-uid-1',
      email: ownerEmailMixedCase,
      emailVerified: true,
      member: null,
    });
    assert.equal(readAccess.isOwner, true);
    assert.equal(readAccess.isSuperAdmin, true);
    assert.equal(readAccess.permissions.length, 21);
    assert.equal(readAccess.canReadSettings, true);
    assert.equal(readAccess.canReadAuditLogs, true);
    assert.equal(readAccess.canListAdmins, true);
    assert.equal(readAccess.hasAnyModule(['homepage']), true);

    const serverAccess = await resolveAdminAccessFromToken(
      'fake-token',
      { uid: 'owner-uid-1', email: ownerEmailMixedCase, emailVerified: true },
      { requiredModules: ['homepage'] },
    );
    assert.equal(serverAccess.allowed, true);
    assert.equal(serverAccess.isOwner, true);
    assert.equal(serverAccess.permissions.length, 21);
  });

  await test('3. Unverified owner session is strictly blocked', () => {
    assert.equal(
      isPermanentOwnerAccount({
        uid: 'owner-uid-1',
        email: 'bonfacenyakundi222@gmail.com',
        emailVerified: false,
      }),
      false,
    );
    assert.equal(
      evaluateAdminModuleAccess({
        emailVerified: false,
        isOwnerEmail: true,
        member: null,
        moduleKey: 'homepage',
      }),
      false,
    );
  });

  await test('4. Restricted administrators strictly follow assigned permissions', async () => {
    const blogOnly: AdminMemberRecord = {
      id: 'blog-1',
      uid: 'blog-1',
      email: 'blog@example.co.ke',
      displayName: 'Blog Only Editor',
      role: 'editor',
      permissions: ['blog'],
      active: true,
    };
    assert.equal(
      evaluateAdminModuleAccess({ emailVerified: true, isOwnerEmail: false, member: blogOnly, moduleKey: 'blog' }),
      true,
    );
    assert.equal(
      evaluateAdminModuleAccess({ emailVerified: true, isOwnerEmail: false, member: blogOnly, moduleKey: 'homepage' }),
      false,
    );
    assert.equal(
      evaluateAdminModuleAccess({ emailVerified: true, isOwnerEmail: false, member: blogOnly, moduleKey: 'settings' }),
      false,
    );

    const blogReadAccess = buildAdminReadAccess({
      uid: blogOnly.uid,
      email: blogOnly.email,
      emailVerified: true,
      member: blogOnly,
    });
    assert.equal(blogReadAccess.hasAnyModule(['homepage', 'starter']), false);
    assert.equal(blogReadAccess.canReadSettings, false);
    assert.equal(blogReadAccess.canReadAuditLogs, false);
    assert.equal(blogReadAccess.canListAdmins, false);

    // Server-side API check blocks restricted editor from homepage
    const serverDenied = await resolveAdminAccessFromToken(
      'fake-token',
      { uid: blogOnly.uid, email: blogOnly.email, emailVerified: true },
      {
        requiredModules: ['homepage'],
        fetchFn: async () => ({
          ok: true,
          json: async () => ({
            fields: {
              active: { booleanValue: true },
              role: { stringValue: 'editor' },
              permissions: { arrayValue: { values: [{ stringValue: 'blog' }] } },
            },
          }),
        }),
      },
    );
    assert.equal(serverDenied.allowed, false);

    // Default role templates are least-privilege
    assert.ok(!ADMIN_DEFAULT_PERMISSIONS_BY_ROLE.staff.includes('homepage'));
    assert.ok(!ADMIN_DEFAULT_PERMISSIONS_BY_ROLE.staff.includes('settings'));
    assert.ok(!ADMIN_DEFAULT_PERMISSIONS_BY_ROLE.editor.includes('settings'));
    assert.ok(!ADMIN_DEFAULT_PERMISSIONS_BY_ROLE.admin.includes('settings'));
    assert.ok(ADMIN_DEFAULT_PERMISSIONS_BY_ROLE.content_manager.includes('homepage'));
    assert.ok(getEffectiveMemberPermissions({ role: 'super_admin', permissions: [] }).length === 21);

    // Homepage-only editor allowed homepage, denied settings & auditLogs
    const homeEditor: AdminMemberRecord = {
      id: 'home-1',
      uid: 'home-1',
      email: 'home@example.co.ke',
      displayName: 'Homepage Editor',
      role: 'editor',
      permissions: ['homepage'],
      active: true,
    };
    const homeReadAccess = buildAdminReadAccess({
      uid: homeEditor.uid,
      email: homeEditor.email,
      emailVerified: true,
      member: homeEditor,
    });
    assert.equal(homeReadAccess.hasAnyModule(['homepage', 'starter']), true);
    assert.equal(homeReadAccess.canReadSettings, true);
    assert.equal(homeReadAccess.canReadAuditLogs, false);
    assert.equal(homeReadAccess.canListAdmins, false);
  });

  await test('5. Firestore rules structure enforces RBAC, draft isolation, and safe unpublish', () => {
    assert.ok(
      rules.includes("get(adminDocPath()).data.permissions.hasAny(moduleKeys)"),
      'hasAnyModule must check permissions.hasAny(moduleKeys)',
    );
    assert.ok(
      rules.includes('function canManageSettings()') &&
        rules.includes("hasAnyModule(['settings'])"),
      'canManageSettings must require settings permission',
    );
    assert.ok(
      rules.includes('function canSyncHomepageSettings(changedKeys)'),
      'canSyncHomepageSettings helper must scope homepage/starter updates',
    );
    assert.ok(
      rules.includes("allow delete: if configId == 'published' && hasAnyModule(['homepage', 'starter']);"),
      'Only homepageConfigs/published may be deleted for unpublish',
    );
    assert.ok(
      rules.includes("data.status in ['draft', 'published', 'restored', 'unpublished']"),
      'isValidHomepageRevision must allow unpublished status',
    );
    assert.ok(
      rules.includes("allow get: if configId == 'published' || (configId == 'draft' && hasAnyModule(['homepage', 'starter']));"),
      'Drafts must stay strictly private',
    );
    assert.ok(
      rules.includes("match /{document=**} {\n      allow read, write: if false;\n    }"),
      'Default deny safety net must stay intact',
    );
    assert.ok(!/allow\s+(read|write)\s*:\s*if\s+true\s*;/.test(rules), 'No catch-all allow true rules');

    // Verify every key in HOMEPAGE_SYNCED_SETTINGS_KEYS is in canSyncHomepageSettings()
    const syncBlockMatch = rules.match(/function canSyncHomepageSettings\(changedKeys\) \{[\s\S]*?\n    \}/);
    assert.ok(syncBlockMatch, 'canSyncHomepageSettings block not found');
    const syncBlock = syncBlockMatch[0];
    for (const key of HOMEPAGE_SYNCED_SETTINGS_KEYS) {
      assert.ok(syncBlock.includes(`'${key}'`), `Key "${key}" missing from canSyncHomepageSettings()`);
    }
    assert.ok(syncBlock.includes("'updatedAt'"), 'updatedAt missing from canSyncHomepageSettings()');

    // Simulate policy matrix
    const ownerOps = evalRulesHomepageAndSettings({
      signedIn: true,
      emailVerified: true,
      uid: 'owner-1',
      email: 'bonfacenyakundi222@gmail.com',
      adminDoc: null,
    });
    assert.equal(ownerOps.writeDraft, true);
    assert.equal(ownerOps.writePublished, true);
    assert.equal(ownerOps.deletePublished, true);
    assert.equal(ownerOps.deleteDraft, false);
    assert.equal(ownerOps.createRevision, true);
    assert.equal(ownerOps.canEditGlobalSettings, true);

    const restrictedHomeOps = evalRulesHomepageAndSettings({
      signedIn: true,
      emailVerified: true,
      uid: 'home-1',
      email: 'home@example.co.ke',
      adminDoc: { active: true, role: 'editor', permissions: ['homepage'] },
    });
    assert.equal(restrictedHomeOps.writeDraft, true);
    assert.equal(restrictedHomeOps.writePublished, true);
    assert.equal(restrictedHomeOps.deletePublished, true);
    assert.equal(restrictedHomeOps.canSyncHomepageSettings, true);
    assert.equal(restrictedHomeOps.canEditGlobalSettings, false);

    const restrictedBlogOps = evalRulesHomepageAndSettings({
      signedIn: true,
      emailVerified: true,
      uid: 'blog-1',
      email: 'blog@example.co.ke',
      adminDoc: { active: true, role: 'editor', permissions: ['blog'] },
    });
    assert.equal(restrictedBlogOps.getDraft, false);
    assert.equal(restrictedBlogOps.writeDraft, false);
    assert.equal(restrictedBlogOps.writePublished, false);
    assert.equal(restrictedBlogOps.deletePublished, false);
    assert.equal(restrictedBlogOps.createRevision, false);
    assert.equal(restrictedBlogOps.canSyncHomepageSettings, false);

    const publicOps = evalRulesHomepageAndSettings({
      signedIn: false,
      emailVerified: false,
      uid: '',
      email: '',
    });
    assert.equal(publicOps.getPublished, true);
    assert.equal(publicOps.getDraft, false);
    assert.equal(publicOps.writePublished, false);
    assert.equal(publicOps.deletePublished, false);
  });

  await test('6. Draft/publish/reorder/visibility/restore diff and public filtering behavior', () => {
    const base = normalizeHomepageConfig(DEFAULT_HOMEPAGE_CONFIG);
    const reordered = [...base.sections].map((s) =>
      s.type === 'services'
        ? { ...s, enabled: false, status: 'unpublished' as const, order: s.order + 1 }
        : s.type === 'portfolio'
          ? { ...s, order: s.order - 1 }
          : s,
    );
    const draft = normalizeHomepageConfig({
      ...base,
      status: 'draft',
      hero: { ...base.hero, headline: 'Updated Draft Headline' },
      sections: reordered,
    });
    const diff = diffHomepageSections(base, draft);
    assert.ok(diff.includes('Hero Section'));
    assert.ok(diff.includes('Section Order & Visibility'));

    // Public visibility filter only shows enabled + published sections
    const baseVisible = base.sections.filter((s) => s.enabled && s.status === 'published');
    const draftVisible = draft.sections.filter((s) => s.enabled && s.status === 'published');
    assert.ok(baseVisible.some((s) => s.type === 'services'));
    assert.ok(draftVisible.every((s) => s.status === 'published' && s.enabled));
    assert.ok(!draftVisible.some((s) => s.type === 'services'));
    assert.equal(draftVisible.length, baseVisible.length - 1);
  });

  if (failures.length > 0) {
    console.error(`\nFAILED ${failures.length} test(s):`);
    for (const f of failures) console.error(' -', f);
    process.exit(1);
  }
  console.log(`\nALL ${passed} HOMEPAGE CMS & PERMISSIONS TESTS PASSED`);
}

void main();
