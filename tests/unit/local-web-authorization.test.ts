import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { CompanyOidc } from '../../apps/api/dist/access/oidc.js';

const verifier = 'v'.repeat(43), browser = 'b'.repeat(43), state = 's'.repeat(43);
const config = { issuer: 'https://api.example.com/identity', webClientId: 'web', webRedirectUri: 'https://api.example.com/v1/auth/oidc/callback' };
const form = { client_id: 'web', redirect_uri: config.webRedirectUri, state, nonce: 'n'.repeat(43), code_challenge: createHash('sha256').update(verifier).digest('base64url') };
function setup(target = 'gallery', found = true) {
  const query = vi.fn(async (_sql: string, _values: unknown[]) => ({ rows: found ? [{ web_target: target, verifier, nonce: form.nonce }] : [] }));
  const instance = new CompanyOidc({ query } as never, { options: { initialOidc: config, outbound: [] }, current: async () => ({ generation: '0' }), galleryOrigin: 'https://gallery.example.com', adminOrigin: 'https://admin.example.com' } as never, {} as never, undefined, undefined, { authorizationEndpoint: config.issuer + '/authorize', loginUrl: 'https://admin.example.com/login' });
  return { instance, query };
}
it.each(['gallery', 'admin'])('binds %s login to its persisted attempt and exact origin', async target => {
  const { instance, query } = setup(target);
  expect(await instance.localWebLoginOrigin(form, `__Host-oidc=${browser}`, `https://${target}.example.com`)).toBe(`https://${target}.example.com`);
  expect(query.mock.calls[0]?.[0]).toContain('consumed_at IS NULL');
  expect(query.mock.calls[0]?.[0]).toContain('expires_at>clock_timestamp()');
});
it.each([
  [{ ...form, nonce: 'x'.repeat(43) }, `__Host-oidc=${browser}`, 'https://gallery.example.com'],
  [{ ...form, code_challenge: 'x'.repeat(43) }, `__Host-oidc=${browser}`, 'https://gallery.example.com'],
  [{ ...form, client_id: 'cli' }, `__Host-oidc=${browser}`, 'https://gallery.example.com'],
  [{ ...form, redirect_uri: 'https://evil.example.com/callback' }, `__Host-oidc=${browser}`, 'https://gallery.example.com'],
  [form, '', 'https://gallery.example.com'],
  [form, `__Host-oidc=${browser}; __Host-oidc=${browser}`, 'https://gallery.example.com'],
  [form, `__Host-oidc=${browser}`, 'https://evil.example.com'],
  [form, `__Host-oidc=${browser}`, 'https://admin.example.com'],
  [form, `__Host-oidc=${browser}`, undefined],
] as const)('rejects unbound authorization before credential checks (%#)', async (body, cookie, origin) => {
  await expect(setup().instance.localWebLoginOrigin(body, cookie, origin)).rejects.toMatchObject({ code: 'INVALID_SCHEMA' });
});
it('rejects expired, consumed or foreign-browser attempts', async () => {
  await expect(setup('gallery', false).instance.localWebLoginOrigin(form, `__Host-oidc=${browser}`, 'https://gallery.example.com')).rejects.toMatchObject({ code: 'INVALID_SCHEMA' });
});
