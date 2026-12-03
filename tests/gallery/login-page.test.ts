import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import LoginPage from '../../apps/gallery/app/login/page';

const query = { client_id: 'web', redirect_uri: 'http://127.0.0.1:3000/v1/auth/oidc/callback', state: 's'.repeat(43), code_challenge: 'c'.repeat(43), nonce: 'n'.repeat(43) };
const html = async (values: Record<string, string | string[] | undefined>) => renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve(values) }));
it('renders an accessible password form for the API callback', async () => {
  const output = await html(query);
  expect(output).toContain('action="http://127.0.0.1:3000/identity/authorize"');
  expect(output).toContain('method="post"');
  expect(output).toContain('autoComplete="username"');
  expect(output).toContain('autoComplete="current-password"');
  expect(output).toContain('登录组件画廊');
  expect(output).not.toContain('管理员登录');
});
it('shows password errors and first-login replacement without echoing secrets', async () => {
  expect(await html({ ...query, reason: 'credentials', username: 'reader', password: 'do-not-echo' })).toContain('用户名或密码不正确');
  const output = await html({ ...query, reason: 'first-login', password: 'do-not-echo' });
  expect(output).toContain('autoComplete="new-password"');
  expect(output).not.toContain('do-not-echo');
});
it('places credential feedback inside the form after the password and before submit', async () => {
  const output = await html({ ...query, reason: 'credentials' });
  const form = output.slice(output.indexOf('<form'), output.indexOf('</form>'));
  expect(form).toContain('id="login-error"');
  expect(form.indexOf('id="login-error"')).toBeGreaterThan(form.indexOf('id="password"'));
  expect(form.indexOf('id="login-error"')).toBeLessThan(form.indexOf('<button'));
  expect(form).toContain('aria-invalid="true"');
});
it.each([
  { ...query, redirect_uri: 'https://evil.example.com/callback' },
  { ...query, redirect_uri: 'http://127.0.0.1:18923/callback', nonce: '' },
  { ...query, state: ['s'.repeat(43), 's'.repeat(43)] },
  { ...query, nonce: '' },
  { reason: 'invalid-request' },
])('rejects malformed or foreign login entries (%#)', async values => {
  const output = await html(values);
  expect(output).not.toContain('<form');
  expect(output).toContain('重新登录');
});
it('offers a fixed login start when opened directly', async () => {
  const output = await html({ next: 'https://evil.example.com' });
  expect(output).toContain('/v1/auth/oidc/start?target=gallery');
  expect(output).not.toContain('evil.example.com');
});
