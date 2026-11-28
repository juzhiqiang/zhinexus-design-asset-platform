import { expect, test, type Page } from '@playwright/test';
import type { ComponentApiV1 } from '@company/contracts';

const releaseId = '11111111-1111-4111-8111-111111111111';
const account = { id: '22222222-2222-4222-8222-222222222222', username: 'alice', displayName: '爱丽', roles: ['reader'], enabled: true, credentialState: 'set', syncState: 'synced', administrator: false, accountVersion: '1', desiredRevision: '1', accessEpoch: '1', createdAt: '2026-11-28T00:00:00.000Z', updatedAt: '2026-11-28T00:00:00.000Z', componentGrants: [], packageGrants: [] };
const variant = { variantReleaseId: releaseId, variantId: 'line-vue', framework: 'vue', packageName: '@company/charts-vue', packageVersion: '0.1.0' };
const detail = { variantReleaseId: releaseId, availability: 'Ready', reportSource: 'manual-upload', baselineStatus: 'pending', indexStatus: 'pending', isPublic: false, package: { name: variant.packageName, version: variant.packageVersion, tarball: { path: 'package.tgz', sha256: 'a'.repeat(64), bytes: 1024 }, dependencies: {}, peerDependencies: { vue: '3.5.45' } }, variant: { ...variant, componentId: 'line', category: 'charts', exportName: 'LineChart', exportPath: './line', api: { path: 'api.json' }, docs: { path: 'docs.md' }, examples: [], compatibility: [], screenshots: [] } };
const componentApi: ComponentApiV1 = { schemaVersion: 1, componentId: 'line', framework: 'vue', exportName: 'LineChart', exportPath: './line', props: [{ name: 'data', type: 'Array<LineDatum>', required: true }], events: [], notes: [] };

async function fixtures(page: Page) {
  await page.route('**/healthz', route => route.fulfill({ json: { status: 'ok' } }));
  await page.route('**/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const json = (value: unknown, status = 200) => route.fulfill({ status, json: value });
    if (path.endsWith('/auth/oidc/session')) return json({ authenticated: true, administrator: true, subject: 'layout-reviewer', roles: ['reader', 'publisher', 'maintainer'] });
    if (path === '/v1/access-settings') return json({ sections: { oidc: { generation: '0', history: [] }, preview: { generation: '0', history: [] } }, audit: [] });
    if (path === '/v1/publishing/options') return json({ categories: [{ id: 'charts', name: '图表', enabled: true, revision: '0' }], components: [], packages: [] });
    if (path === '/v1/managed-accounts') {
      const { componentGrants, packageGrants, ...summary } = account;
      return json({ items: [summary], page: 1, pageSize: 20, total: 1 });
    }
    if (path === '/v1/managed-accounts/' + account.id) return json(account);
    if (path.endsWith('/update')) return json({ code: 'INFRA_UNAVAILABLE' }, 503);
    if (path === '/v1/categories' && route.request().method() === 'POST') return json({ code: 'INFRA_UNAVAILABLE' }, 503);
    if (path === '/v1/categories') return json({ items: [{ id: 'charts', name: '图表', enabled: true, revision: '0' }] });
    if (path === '/v1/me/components') return json({ items: [{ componentId: 'line', variants: [variant] }], page: 1, pageSize: 20, total: 1 });
    if (path === '/v1/me/variant-releases/' + releaseId) return json(detail);
    if (path.endsWith('/artifacts')) return new URL(route.request().url()).searchParams.get('path') === 'api.json'
      ? json(componentApi) : route.fulfill({ contentType: 'text/plain', body: '# LineChart' });
    if (path.endsWith('/reports')) return json({ reports: [] });
    if (path.endsWith('/compatibility')) return json({ items: [] });
    if (path === '/v1/releases/layout-job') return json({ state: 'READY', stage: 'READY', attempt: 1, missingArtifacts: [], baselineCandidates: [] });
    return json({ items: [] });
  });
}

for (const width of [1440, 1280, 983, 390]) {
  test('后台主要页面在 ' + width + 'px 可导航且不产生整页横向滚动', async ({ page }) => {
    await fixtures(page);
    await page.setViewportSize({ width, height: 900 });
    for (const [path, heading] of [['/assets', '资产管理'], ['/assets/' + releaseId, 'line'], ['/upload', '上传发布'], ['/jobs', '发布任务'], ['/jobs/layout-job', '发布任务详情'], ['/categories', '组件分类'], ['/users', '成员与权限'], ['/access-settings', '接入与配置'], ['/match', '组件匹配']]) {
      await page.goto(path!);
      await expect(page.getByRole('heading', { name: heading!, exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: '账户选项' })).toBeVisible();
      const search = page.getByRole('searchbox', { name: '搜索资产或任务' });
      await expect(search).toBeVisible();
      expect((await search.boundingBox())!.width).toBeGreaterThan(110);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), path).toBe(true);
      if (width < 1024) {
        await page.getByRole('button', { name: '导航', exact: true }).click();
        await expect(page.getByRole('navigation', { name: '控制台导航' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: '导航', exact: true })).toBeFocused();
      }
      if ((width === 1440 || width === 390) && (path === '/assets' || path === '/users')) await page.screenshot({ path: 'test-results/admin-layout-' + width + '-' + path.slice(1) + '.png', fullPage: true });
    }
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: '管理员登录' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}

test('成员未保存保护覆盖失败保存、取消与顶栏搜索离开', async ({ page }) => {
  await fixtures(page);
  await page.goto('/users');
  await page.getByRole('button').filter({ hasText: '@alice' }).click();
  const member = page.getByRole('region', { name: '成员详情' });
  await member.getByLabel('显示名', { exact: true }).fill('待保存草稿');
  await page.getByRole('button', { name: '新建成员', exact: true }).click();
  const guard = page.getByRole('dialog', { name: '有未保存的更改' });
  await expect(guard).toContainText('爱丽 → 待保存草稿');
  await guard.getByRole('button', { name: '保存并继续' }).click();
  await expect(guard.getByRole('alert')).toBeVisible();
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: '取消', exact: true }).click();
  await expect(member.getByLabel('显示名', { exact: true })).toHaveValue('待保存草稿');
  await page.getByRole('searchbox', { name: '搜索资产或任务' }).fill('line');
  await page.getByRole('button', { name: '执行搜索' }).click();
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: '放弃更改并继续' }).click();
  await expect(page).toHaveURL(/assets[?]q=line$/);
});

test('分类保存失败保留输入，Escape 关闭并恢复入口焦点', async ({ page }) => {
  await fixtures(page);
  await page.goto('/categories');
  const trigger = page.getByRole('button', { name: '新建分类', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '新建分类' });
  await dialog.getByLabel('分类 ID').fill('draft');
  await dialog.getByLabel('分类名称').fill('我的分类');
  await dialog.getByRole('button', { name: '保存分类' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('分类名称')).toHaveValue('我的分类');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('资产筛选链接、历史兼容与标签键盘操作保持上下文', async ({ page }) => {
  await fixtures(page);
  const list = '/assets?q=line&framework=vue&category=charts&view=variants';
  await page.goto(list);
  await page.getByRole('link', { name: 'Vue 3 · line-vue' }).click();
  const tab = page.getByRole('tab', { name: '概览', exact: true });
  await tab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: '预览与截图' })).toBeFocused();
  await expect(page.getByRole('tab', { name: '预览与截图' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: '验证记录' })).toBeFocused();
  await page.getByRole('tab', { name: '文档与 API' }).click();
  const properties = page.getByRole('region', { name: '组件 API 属性表' });
  await page.setViewportSize({ width: 390, height: 900 });
  await properties.focus();
  await expect(properties).toBeFocused();
  expect(await properties.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => properties.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp('/assets[?]q=line&framework=vue&category=charts&view=variants$'));
  await page.goto(list + '&releaseId=' + releaseId);
  await expect(page).toHaveURL(new RegExp('/assets/' + releaseId + '[?]'));
  await expect(page.getByRole('heading', { name: 'line', exact: true })).toBeVisible();
});

test('企业登录经固定上传回调后恢复资产详情与返回筛选', async ({ page }) => {
  await fixtures(page);
  let authenticated = false;
  await page.route('**/v1/auth/oidc/session', route => route.fulfill(authenticated
    ? { json: { authenticated: true, subject: 'operator', roles: ['reader'] } }
    : { status: 401, json: { code: 'UNAUTHENTICATED' } }));
  await page.route('**/v1/auth/oidc/start?target=admin', route => {
    authenticated = true;
    return route.fulfill({ status: 302, headers: { location: 'http://127.0.0.1:5177/upload' } });
  });
  const target = '/assets/' + releaseId + '?returnTo=' + encodeURIComponent('/assets?q=line&framework=vue');
  await page.goto('/login?next=' + encodeURIComponent(target));
  await page.getByRole('link', { name: '企业统一登录', exact: true }).click();
  await expect(page).toHaveURL('http://127.0.0.1:5177' + target);
  await expect(page.getByRole('heading', { name: 'line', exact: true })).toBeVisible();
});

test('1440px 屏幕 200% 缩放等效 720 CSS 像素宽度时可搜索、导航与访问账户', async ({ page }) => {
  await fixtures(page);
  await page.setViewportSize({ width: 720, height: 500 });
  await page.goto('/assets');
  await page.getByRole('button', { name: '导航', exact: true }).click();
  await expect(page.getByRole('navigation', { name: '控制台导航' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('searchbox', { name: '搜索资产或任务' }).fill('line');
  await page.getByRole('button', { name: '账户选项' }).click();
  await expect(page.getByRole('button', { name: '修改密码', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
