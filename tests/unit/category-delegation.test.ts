import { describe, expect, it } from 'vitest';
import { CategoryService } from '../../apps/api/dist/categories/service.js';
import { ManagedAccountsService, managedPlatformSubject, type AccountRow } from '../../apps/api/dist/accounts/service.js';
import type { Principal } from '../../apps/api/dist/auth/oidc.js';

const issuer = 'https://identity.zhinexus.internal/identity';

const makeRow = (id: string, subject: string, username: string, overrides: Partial<AccountRow> = {}): AccountRow => ({
  id,
  issuer,
  subject,
  platform_subject: managedPlatformSubject(issuer, subject),
  username,
  display_name: username,
  roles: ['reader'],
  administrator: false,
  delegated_admin: false,
  can_manage_categories: false,
  enabled: true,
  awaiting_activation: false,
  credentials_set: true,
  credential_uncertain: false,
  sync_state: 'synced',
  remote_user_id: id,
  desired_revision: '1',
  access_epoch: '1',
  auth_time_floor: '1000',
  last_sync_error: null,
  created_at: new Date('2026-12-16T00:00:00.000Z'),
  updated_at: new Date('2026-12-16T00:00:00.000Z'),
  version: '1',
  ...overrides,
});

const principalOf = (row: AccountRow): Principal => ({
  issuer,
  identitySubject: row.subject,
  subject: row.platform_subject,
  clientId: 'zhinexus-web',
  channel: 'web',
  roles: row.roles,
  generation: '1',
});

function createAccountsHarness(initialRows: AccountRow[]) {
  const rows = initialRows.map((r) => ({ ...r }));
  const db = {
    query: async (sql: string, values: unknown[] = []) => {
      if (/FROM managed_accounts WHERE issuer=\$1 AND subject=\$2/u.test(sql)) {
        return { rows: rows.filter((r) => r.issuer === values[0] && r.subject === values[1]), rowCount: 1 };
      }
      if (/FROM managed_accounts WHERE id=\$1/u.test(sql)) {
        const found = rows.filter((r) => r.id === values[0]);
        return { rows: found, rowCount: found.length };
      }
      if (/SELECT count\(\*\) AS count FROM managed_accounts/u.test(sql)) {
        return { rows: [{ count: String(rows.length) }], rowCount: 1 };
      }
      if (/SELECT \* FROM managed_accounts.*ORDER BY username/u.test(sql)) {
        return { rows, rowCount: rows.length };
      }
      if (/INSERT INTO managed_accounts/u.test(sql)) {
        const inserted = makeRow(String(values[0]), String(values[2]), String(values[4]), {
          display_name: String(values[5]),
          roles: values[6] as AccountRow['roles'],
          delegated_admin: Boolean(values[7]),
          can_manage_categories: Boolean(values[8]),
          enabled: false,
          awaiting_activation: true,
          credentials_set: false,
          sync_state: 'pending',
          remote_user_id: null,
        });
        rows.push(inserted);
        return { rows: [inserted], rowCount: 1 };
      }
      if (/UPDATE managed_accounts SET\s+desired_revision/u.test(sql)) {
        const target = rows.find((r) => r.id === values[0])!;
        target.desired_revision = String(Number(target.desired_revision) + 1);
        target.version = String(Number(target.version) + 1);
        return { rows: [target], rowCount: 1 };
      }
      if (/UPDATE managed_accounts SET /u.test(sql)) {
        const target = rows.find((r) => r.id === values[0]);
        if (target) {
          const assignments = sql.slice(sql.indexOf('SET ') + 4, sql.indexOf(' WHERE')).split(',');
          assignments.forEach((assign, idx) => {
            const col = assign.split('=')[0]!.trim();
            (target as unknown as Record<string, unknown>)[col] = values[idx + 1];
          });
        }
        return { rows: target ? [target] : [], rowCount: target ? 1 : 0 };
      }
      return { rows: [], rowCount: 0 };
    },
    transaction: async (op: (sql: unknown) => Promise<unknown>) => op(db),
  };
  const access = {
    options: { administrators: [], outbound: [], apiOrigin: 'https://api.zhinexus.internal' },
    current: async () => ({ generation: '1' }),
  };
  const identity = {
    createAccount: async () => { throw new Error('unused'); },
    updateAccount: async () => { throw new Error('unused'); },
    setTemporaryPassword: async () => {},
    revokeSessions: async () => {},
    findByUsername: async () => undefined,
  };
  return {
    rows,
    service: new ManagedAccountsService(db as never, access as never, { issuer, realm: 'local' }, identity as never),
  };
}

function createCategoryHarness(initialRows: AccountRow[]) {
  const categories = [{ id: 'charts', name: '图表', enabled: true, revision: '1' }];
  const db = {
    query: async (sql: string, values: unknown[] = []) => {
      if (/SELECT generation FROM access_active/u.test(sql)) return { rows: [{ generation: '1' }], rowCount: 1 };
      if (/FROM disabled_subjects/u.test(sql)) return { rows: [], rowCount: 0 };
      if (/FROM managed_accounts WHERE issuer=\$1 AND subject=\$2/u.test(sql)) {
        const found = initialRows.filter((r) => r.issuer === values[0] && r.subject === values[1]);
        return { rows: found, rowCount: found.length };
      }
      if (/FROM component_categories/u.test(sql) && /SELECT id,name,enabled,revision/u.test(sql)) {
        return { rows: categories, rowCount: categories.length };
      }
      if (/INSERT INTO component_categories/u.test(sql)) {
        const created = { id: String(values[0]), name: String(values[1]), enabled: true, revision: '1' };
        categories.push(created);
        return { rows: [created], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    transaction: async (op: (sql: unknown) => Promise<unknown>) => op(db),
  };
  return new CategoryService(db as never, undefined, issuer);
}

describe('分级管理员与独立组件分类授权', () => {
  const superAdmin = makeRow('11111111-1111-4111-8111-111111111111', 'sub-super', 'admin', { administrator: true, roles: ['reader', 'publisher', 'maintainer'] });
  const subAdminA = makeRow('22222222-2222-4222-8222-222222222222', 'sub-admin-a', 'subadmin.a', { delegated_admin: true, roles: ['reader', 'maintainer'] });
  const subAdminB = makeRow('33333333-3333-4333-8333-333333333333', 'sub-admin-b', 'subadmin.b', { delegated_admin: true, roles: ['reader'] });
  const ordinary = makeRow('44444444-4444-4444-8444-444444444444', 'sub-member', 'member.one', { roles: ['reader', 'maintainer'], can_manage_categories: false });
  const catManager = makeRow('55555555-5555-4555-8555-555555555555', 'sub-catmgr', 'cat.manager', { roles: ['reader'], can_manage_categories: true });

  it('超级管理员可以授予/撤销下级管理员和组件分类管理权限', async () => {
    const { service } = createAccountsHarness([superAdmin, ordinary]);
    const created = await service.create(
      { username: 'team.lead', displayName: '团队负责人', roles: ['reader', 'publisher'], delegatedAdmin: true, canManageCategories: true },
      { principal: principalOf(superAdmin), requestId: 'req-1' },
    );
    expect(created.delegatedAdmin).toBe(true);
    expect(created.canManageCategories).toBe(true);

    const updated = await service.update(
      ordinary.id,
      { expectedRevision: '1', delegatedAdmin: true, canManageCategories: true },
      { principal: principalOf(superAdmin), requestId: 'req-2' },
    );
    expect(updated.delegatedAdmin).toBe(true);
    expect(updated.canManageCategories).toBe(true);
  });

  it('下级管理员可管理普通成员及授予其分类权限，但不能授予下级管理员或操作超管/其他下级管理员', async () => {
    const { service } = createAccountsHarness([superAdmin, subAdminA, subAdminB, ordinary]);
    const subCtx = { principal: principalOf(subAdminA), requestId: 'req-sub' };

    const list = await service.list({}, subCtx);
    expect(list.total).toBe(4);

    // 可以创建普通成员并授予分类管理权限
    const newMember = await service.create(
      { username: 'dev.bob', displayName: 'Bob', roles: ['publisher'], canManageCategories: true },
      subCtx,
    );
    expect(newMember.delegatedAdmin).toBe(false);
    expect(newMember.canManageCategories).toBe(true);

    // 可以修改普通成员并开启分类管理权限
    const updatedOrdinary = await service.update(
      ordinary.id,
      { expectedRevision: '1', canManageCategories: true },
      subCtx,
    );
    expect(updatedOrdinary.canManageCategories).toBe(true);

    // 禁止创建下级管理员
    await expect(service.create(
      { username: 'rogue.admin', displayName: 'Rogue', roles: ['reader'], delegatedAdmin: true },
      subCtx,
    )).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // 禁止通过 update 授予下级管理员
    await expect(service.update(
      ordinary.id,
      { expectedRevision: updatedOrdinary.desiredRevision, delegatedAdmin: true },
      subCtx,
    )).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // 禁止修改/停用/改密超级管理员或其他下级管理员（包括自己）
    await expect(service.update(superAdmin.id, { expectedRevision: '1', displayName: 'Hacked' }, subCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.update(subAdminB.id, { expectedRevision: '1', displayName: 'Hacked' }, subCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.disable(subAdminB.id, { expectedRevision: '1' }, subCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.disable(subAdminA.id, { expectedRevision: '1' }, subCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.setPassword(subAdminB.id, { expectedRevision: '1' }, 'StrongPass123456', subCtx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('普通成员无权访问成员管理', async () => {
    const { service } = createAccountsHarness([superAdmin, ordinary, catManager]);
    await expect(service.list({}, { principal: principalOf(ordinary), requestId: 'r' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.list({}, { principal: principalOf(catManager), requestId: 'r' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('组件分类管理对超管、下级管理员及持有独立分类开关的普通成员放行，拒绝未授权成员', async () => {
    const categoryService = createCategoryHarness([superAdmin, subAdminA, ordinary, catManager]);

    await expect(categoryService.list(true, { principal: principalOf(superAdmin), requestId: 'r1' })).resolves.toMatchObject({ items: [{ id: 'charts' }] });
    await expect(categoryService.list(true, { principal: principalOf(subAdminA), requestId: 'r2' })).resolves.toMatchObject({ items: [{ id: 'charts' }] });
    await expect(categoryService.list(true, { principal: principalOf(catManager), requestId: 'r3' })).resolves.toMatchObject({ items: [{ id: 'charts' }] });
    await expect(categoryService.create({ id: 'forms', name: '表单组件' }, { principal: principalOf(catManager), requestId: 'r4' })).resolves.toMatchObject({ id: 'forms', name: '表单组件' });

    // 未勾选独立分类开关的普通成员，即便有 maintainer 角色也拒绝
    await expect(categoryService.list(true, { principal: principalOf(ordinary), requestId: 'r5' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(categoryService.create({ id: 'cards', name: '卡片' }, { principal: principalOf(ordinary), requestId: 'r6' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
