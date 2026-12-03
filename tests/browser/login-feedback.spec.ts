import { expect, test } from '@playwright/test';

const admin = process.env.ADMIN_TEST_ORIGIN ?? 'http://127.0.0.1:5177';
const gallery = process.env.GALLERY_TEST_ORIGIN ?? 'http://127.0.0.1:5173';

test.beforeEach(async ({ page }) => {
  await page.route('**/v1/auth/oidc/session', route => route.fulfill({ json: { authenticated: false } }));
});

for (const [status, payload, message] of [
  [401, { code: 'UNAUTHENTICATED', message: 'UNAUTHENTICATED', details: [] }, '用户名或密码不正确，请重试。'],
  [401, { code: 'UNAUTHENTICATED', details: [{ path: 'username', message: 'internal-account-detail' }] }, '用户名或密码不正确，请重试。'],
  [403, { code: 'FORBIDDEN' }, '该账号已停用，请联系平台管理员。'],
  [503, { code: 'INFRA_UNAVAILABLE' }, '账号服务暂时不可用，请稍后重试或联系平台管理员。'],
  [500, { code: 'INTERNAL_ERROR', message: 'INTERNAL_ERROR' }, '登录失败，请稍后重试或联系平台管理员。'],
] as const) {
  test(`admin shows readable login feedback for ${status} ${'details' in payload ? JSON.stringify(payload.details) : ''}`, async ({ page }) => {
    await page.route('**/identity/login', route => route.fulfill({ status, json: payload }));
    await page.goto(admin + '/login');
    await page.getByLabel('用户名', { exact: true }).fill('feedback.reader');
    await page.getByLabel('密码', { exact: true }).fill('WrongPassword!2026');
    await page.getByRole('button', { name: '密码登录', exact: true }).click();
    const alert = page.locator('main').getByRole('alert');
    await expect(alert).toHaveText(message);
    await expect(alert).toBeFocused();
    await expect(page.getByLabel('用户名', { exact: true })).toHaveValue('feedback.reader');
    await expect(page.getByLabel('密码', { exact: true })).toHaveAttribute('aria-describedby', 'password-login-error');
    await expect(page.getByRole('button', { name: '密码登录', exact: true })).toBeEnabled();
  });
}

test('gallery shows a visible expired-login notice and restart link', async ({ page }) => {
  // Credential feedback is covered by the real HTTPS flow in acceptance/local-login.
  await page.goto(gallery + '/login?reason=invalid-request');
  const alert = page.locator('main').getByRole('alert');
  await expect(alert).toContainText('已过期');
  await expect(alert).toBeVisible();
  await expect(alert).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(alert).toHaveCSS('border-top-style', 'none');
  await expect(alert).toHaveCSS('font-size', '13px');
  await expect(alert).not.toContainText('密码不正确');
  await expect(page.getByRole('link', { name: '重新登录', exact: true })).toBeVisible();
});

const signedIn = { authenticated: true, subject: 'feedback.reader', roles: ['reader'], displayName: '测试成员' };

test('gallery redirects a verified session and replaces the login history entry', async ({ page }) => {
  await page.route('**/v1/auth/oidc/session', route => route.fulfill({ json: signedIn }));
  await page.route('**/v1/me/components**', route => route.fulfill({ json: { items: [], total: 0 } }));
  await page.goto(gallery + '/guide');
  await page.goto(gallery + '/login?reason=invalid-request&next=https://evil.example.com');
  await expect(page).toHaveURL(gallery + '/library');
  await page.goBack();
  await expect(page).toHaveURL(gallery + '/guide');
});

test('gallery rechecks the session when restored from browser history', async ({ page }) => {
  let authenticated = false;
  await page.route('**/v1/auth/oidc/session', route => route.fulfill({ json: authenticated ? signedIn : { authenticated: false } }));
  await page.route('**/v1/me/components**', route => route.fulfill({ json: { items: [], total: 0 } }));
  await page.goto(gallery + '/login');
  await expect(page.getByRole('link', { name: '开始登录', exact: true })).toBeVisible();
  authenticated = true;
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(page).toHaveURL(gallery + '/library');
});

for (const [status, payload] of [[200, { authenticated: false }], [401, { code: 'UNAUTHENTICATED' }], [503, { code: 'INFRA_UNAVAILABLE' }]] as const) {
  test(`gallery keeps the login entrance after a ${status} session rejection despite old local state`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zhinexus_gallery_auth', JSON.stringify({ token: '__session__', subject: 'old.reader', roles: ['reader'], channel: 'web' })));
    await page.route('**/v1/auth/oidc/session', route => route.fulfill({ status, json: payload }));
    await page.goto(gallery + '/login');
    await expect(page.getByRole('link', { name: '开始登录', exact: true })).toBeVisible();
    await expect(page).toHaveURL(gallery + '/login');
  });
}

test('gallery hides the form feedback until the session check completes', async ({ page }) => {
  let finishCheck!: () => void;
  const blocked = new Promise<void>(resolve => { finishCheck = resolve; });
  await page.route('**/v1/auth/oidc/session', async route => { await blocked; await route.fulfill({ json: { authenticated: false } }); });
  await page.goto(gallery + '/login?reason=invalid-request');
  try {
    await expect(page.getByRole('status')).toHaveText('正在确认登录状态…');
    await expect(page.locator('main').getByRole('alert')).toBeHidden();
  } finally {
    finishCheck();
  }
  await expect(page.locator('main').getByRole('alert')).toBeVisible();
});
