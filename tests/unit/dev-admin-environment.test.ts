import { describe, expect, it, vi } from 'vitest';
import { devAdminFromEnvironment } from '../../apps/api/dist/identity/local/dev-admin.js';

describe('local dev administrator environment', () => {
  it('has no built-in default password and warns instead of enabling login', () => {
    const warn = vi.fn();
    expect(devAdminFromEnvironment({}, {}, warn)).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('PLATFORM_DEV_ADMIN_PASSWORD'));
  });
  it('uses the explicitly configured password and default username', () => {
    expect(devAdminFromEnvironment({ PLATFORM_DEV_ADMIN_PASSWORD: 'local-only-secret' }, {}, vi.fn()))
      .toEqual({ username: 'admin', password: 'local-only-secret' });
    expect(devAdminFromEnvironment({ PLATFORM_DEV_ADMIN_USERNAME: 'dev', PLATFORM_DEV_ADMIN_PASSWORD: 'local-only-secret' }, {}, vi.fn()))
      .toEqual({ username: 'dev', password: 'local-only-secret' });
  });
  it('stays off silently in production, when disabled, or when real identity is configured', () => {
    const warn = vi.fn();
    expect(devAdminFromEnvironment({ NODE_ENV: 'production', PLATFORM_DEV_ADMIN_PASSWORD: 'x' }, {}, warn)).toBeUndefined();
    expect(devAdminFromEnvironment({ PLATFORM_DEV_ADMIN: 'false', PLATFORM_DEV_ADMIN_PASSWORD: 'x' }, {}, warn)).toBeUndefined();
    expect(devAdminFromEnvironment({ PLATFORM_DEV_ADMIN_PASSWORD: 'x' }, { oidc: {} as never }, warn)).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });
});
