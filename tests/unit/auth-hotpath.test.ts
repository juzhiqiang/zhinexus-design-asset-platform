import { describe, expect, it, vi } from 'vitest';
import { requireCurrentIdentity, type RequestContext, type Sql } from '../../apps/api/dist/db/access.js';
import { Platform } from '../../apps/api/dist/platform.js';

const baseContext = (overrides: Partial<RequestContext['principal']> = {}): RequestContext => ({
  requestId: 'req-1',
  principal: {
    issuer: 'https://issuer.test',
    subject: 'oidc:alice',
    clientId: 'web',
    channel: 'web',
    roles: ['reader', 'publisher'],
    generation: '2',
    ...overrides,
  },
});

describe('requireCurrentIdentity single-query consolidation', () => {
  it('checks generation, disabled status, and role restrictions in a single SQL query', async () => {
    const queries: Array<{ sql: string; values?: unknown[] }> = [];
    const sql: Sql = {
      query: vi.fn(async (text: string, values?: unknown[]) => {
        queries.push({ sql: text, values });
        return {
          rows: [{ generation: '2', disabled: false, denied_roles: [] }],
          rowCount: 1,
        } as never;
      }),
    };

    await requireCurrentIdentity(sql, baseContext(), 'upload');
    expect(queries).toHaveLength(1);
    expect(queries[0]!.sql).toContain('FOR SHARE');
    expect(queries[0]!.sql).toContain('disabled_subjects');
    expect(queries[0]!.sql).toContain('subject_role_restrictions');
    expect(queries[0]!.values).toEqual(['oidc:alice']);
  });

  it('rejects stale generation (UNAUTHENTICATED), disabled subject (FORBIDDEN), and restricted roles (FORBIDDEN)', async () => {
    const makeSql = (rows: unknown[]): Sql => ({
      query: vi.fn(async () => ({ rows, rowCount: rows.length }) as never),
    });

    await expect(requireCurrentIdentity(makeSql([]), baseContext(), 'read'))
      .rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    await expect(requireCurrentIdentity(makeSql([{ generation: '3', disabled: false, denied_roles: [] }]), baseContext(), 'read'))
      .rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    await expect(requireCurrentIdentity(makeSql([{ generation: '2', disabled: true, denied_roles: [] }]), baseContext(), 'read'))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });

    await expect(requireCurrentIdentity(makeSql([{ generation: '2', disabled: false, denied_roles: ['publisher'] }]), baseContext(), 'upload'))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Still passes when another authorized role remains unrestricted.
    await expect(requireCurrentIdentity(makeSql([{ generation: '2', disabled: false, denied_roles: ['publisher'] }]), baseContext(), 'read'))
      .resolves.toBeUndefined();
  });

  it('Platform.run does not issue a duplicate disabled_subjects query before requireCurrentIdentity', async () => {
    const queries: string[] = [];
    const platform = new Platform({});
    const fakeDb = {
      query: vi.fn(async (text: string) => {
        queries.push(text);
        return { rows: [{ generation: '2', disabled: false, denied_roles: [] }], rowCount: 1 };
      }),
      close: vi.fn(async () => {}),
    };
    (platform as unknown as { db: typeof fakeDb }).db = fakeDb;
    platform.authenticate = vi.fn(async () => baseContext().principal);

    const result = await platform.run('Bearer tok', 'read', 'req-2', async () => 'ok');
    expect(result).toBe('ok');
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain('access_active');
  });
});
