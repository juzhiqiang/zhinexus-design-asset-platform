import { describe, expect, it } from 'vitest';
import { consumeAdminLoginReturn, rememberAdminLoginReturn, safeAdminReturn } from '../../apps/admin/app/lib/login-return.js';

function storage() {
  const entries = new Map<string, string>();
  return { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); }, removeItem: (key: string) => { entries.delete(key); } };
}
describe('admin login return', () => {
  it('preserves detail and filters for one callback only', () => {
    const saved = storage();
    const target = '/assets/line-vue?returnTo=%2Fassets%3Fq%3Dline%26framework%3Dvue';
    rememberAdminLoginReturn(target, saved, 100);
    expect(consumeAdminLoginReturn(saved, 101)).toBe(target);
    expect(consumeAdminLoginReturn(saved, 102)).toBeNull();
  });
  it.each(['https://evil.test', '//evil.test', '/\\evil.test', '/login?next=/assets', '/unknown', '/%0aevil'])('rejects invalid or external return %s', value => {
    expect(safeAdminReturn(value)).toBe('/assets');
  });
  it('expires abandoned login state and rejects future timestamps', () => {
    const saved = storage();
    rememberAdminLoginReturn('/users', saved, 100);
    expect(consumeAdminLoginReturn(saved, 600_101)).toBeNull();
    rememberAdminLoginReturn('/users', saved, 100);
    expect(consumeAdminLoginReturn(saved, 99)).toBeNull();
  });
  it('tolerates unavailable tab storage', () => {
    const denied = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
    expect(() => rememberAdminLoginReturn('/users', denied)).not.toThrow();
    expect(consumeAdminLoginReturn(denied)).toBeNull();
  });
});
