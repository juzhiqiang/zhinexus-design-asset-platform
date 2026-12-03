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
  await expect(alert).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(alert).toHaveCSS('border-top-style', 'solid');
  await expect(alert).not.toContainText('密码不正确');
  await expect(page.getByRole('link', { name: '重新登录', exact: true })).toBeVisible();
});
