import { expect, test } from '@playwright/test';
import { catalogFixture, compatibilityFixture, officialFixture, releaseFixture } from '../gallery/echarts-compatibility-fixtures.js';

const origin = process.env.GALLERY_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const ipBootstrap = `https://127.0.0.1:5443/bootstrap?grant=${'b'.repeat(43)}`;

for (const width of [1440, 768, 560, 390, 320]) {
  test(`shared header keeps its geometry across client navigation and history at ${width}px`, async ({ page }) => {
    await page.route('**/v1/auth/oidc/session', (route) =>
      route.fulfill({ status: 401, json: { code: 'UNAUTHENTICATED' } }),
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/`);

    const geometry = () => page.getByRole('banner').evaluate((header) =>
      [header, header.querySelector('svg')!, ...header.querySelectorAll('a')].map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const { fontSize, fontWeight, lineHeight } = getComputedStyle(element);
        return { x, y, width, height, fontSize, fontWeight, lineHeight };
      }),
    );
    const initial = await geometry();

    for (const [label, path, current] of [
      ['组件画廊', '/components', '组件画廊'],
      ['使用指南', '/guide', '使用指南'],
      ['登录', '/library', '组件画廊'],
      ['组件画廊', '/components', '组件画廊'],
      ['首页', '/', '首页'],
    ]) {
      await page.getByRole('banner').getByRole('link', { name: label, exact: true }).click();
      await expect(page).toHaveURL(`${origin}${path}`);
      await expect(page.getByRole('banner')).toHaveCount(1);
      await expect(page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: current, exact: true }))
        .toHaveAttribute('aria-current', 'page');
      expect(await geometry(), `header changed on ${path} at ${width}px`).toEqual(initial);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }

    await page.goBack();
    await expect(page).toHaveURL(`${origin}/components`);
    expect(await geometry()).toEqual(initial);
    await page.goForward();
    await expect(page).toHaveURL(`${origin}/`);
    expect(await geometry()).toEqual(initial);
  });
}

test.describe('Gallery subpages graphite redesign', () => {
  test('header, scope tabs, unauthenticated company gate, and 404 match graphite design with zero overflow', async ({ page }) => {
    await page.route('**/v1/auth/oidc/session', (route) =>
      route.fulfill({ status: 401, json: { code: 'UNAUTHENTICATED' } }),
    );

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/components`);

    const nav = page.getByRole('navigation', { name: '主导航' });
    await expect(nav.getByRole('link', { name: '首页' })).toBeVisible();
    await expect(nav.getByRole('link', { name: '组件画廊' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: '使用指南' })).toBeVisible();
    await expect(page.getByRole('banner')).not.toContainText('我的资产库');
    await expect(page.locator('footer')).toContainText('© 2026 Zhinexus');
    await expect(page.locator('footer')).toContainText('图表与组件资产平台');

    const scopeNav = page.getByRole('navigation', { name: '画廊范围' });
    await expect(scopeNav.getByRole('link', { name: '公开组件' })).toHaveAttribute('aria-current', 'page');
    await scopeNav.getByRole('link', { name: '公司组件' }).click();

    await expect(page).toHaveURL(`${origin}/library`);
    await expect(page.getByRole('heading', { name: '组件画廊', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: '画廊范围' }).getByRole('link', { name: '公司组件' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: '登录后查看公司组件' })).toBeVisible();
    await expect(page.getByText('仅展示你有权限访问的内部组件。')).toBeVisible();
    await expect(page.getByRole('link', { name: '使用公司账号登录' })).toBeVisible();

    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/components', '/library', '/non-existent-gallery-page']) {
        await page.goto(`${origin}${path}`);
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scrollWidth, `${path} overflowed at ${width}px`).toBeLessThanOrEqual(width);
      }
    }
  });

  test('authenticated company detail renders two-column hero, install copy control, section tabs, and orthogonal statuses cleanly across viewports', async ({ page }) => {
    await page.route('**/v1/auth/oidc/session', (route) =>
      route.fulfill({ json: { authenticated: true, administrator: false, subject: 'alice', roles: ['reader'] } }),
    );
    await page.route('**/v1/me/components**', (route) => route.fulfill({ json: catalogFixture('vue') }));
    await page.route('**/v1/me/variant-releases/release-vue', (route) => route.fulfill({ json: releaseFixture('vue') }));
    await page.route('**/v1/me/variant-releases/release-vue/reports', (route) =>
      route.fulfill({ json: { variantReleaseId: 'release-vue', reports: [] } }),
    );
    await page.route('**/v1/me/variant-releases/release-vue/artifacts**', (route) =>
      new URL(route.request().url()).searchParams.get('path') === releaseFixture('vue').variant.api.path
        ? route.fulfill({ json: { schemaVersion: 1, componentId: 'line', framework: 'vue', exportName: 'LineChart', exportPath: './line', notes: [],
            props: [{ name: 'value', type: 'number', required: false, schema: { type: 'number', default: 0, description: '当前数值' } }],
            events: [{ name: 'change', payload: '{ value: number }' }] } })
        : route.fulfill({ body: '# LineChart Internal Docs', contentType: 'text/markdown' }),
    );
    await page.route('**/v1/me/variant-releases/release-vue/compatibility', (route) =>
      route.fulfill({ json: compatibilityFixture('vue') }),
    );
    await page.route('**/v1/preview-grants', (route) =>
      route.fulfill({ json: { bootstrapUrl: ipBootstrap, expiresAt: new Date(Date.now() + 300_000).toISOString(), mode: 'ip-port' } }),
    );
    await page.route('https://127.0.0.1:5443/bootstrap**', (route) =>
      route.fulfill({ body: 'Preview OK', contentType: 'text/html' }),
    );
    await page.route('https://registry.npmjs.org/echarts/latest', (route) => route.fulfill({ json: officialFixture() }));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/library`);
    await expect(page.getByRole('combobox', { name: '按分类筛选' })).toBeVisible();
    await expect(page.getByText('1 个组件')).toBeVisible();
    await page.getByRole('link', { name: /查看已授权详情与预览/ }).click();

    await expect(page.getByTestId('library-detail')).toBeVisible();
    await expect(page.getByRole('link', { name: /公司组件/ }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: '接入 Vue 项目' })).toBeVisible();
    await expect(page.getByRole('button', { name: '复制安装命令' })).toBeVisible();
    const tabs = page.getByRole('tablist', { name: '详情章节' });
    const panel = page.getByRole('tabpanel');
    await expect(tabs.getByRole('tab', { selected: true })).toHaveText('用法');
    await expect(panel).toHaveCount(1);
    await expect(panel.getByRole('heading', { name: '用法示例' })).toBeVisible();
    await expect(panel.locator('pre')).toContainText('<script setup>');
    await expect(panel.locator('pre')).toContainText('@change=');
    await tabs.getByRole('tab', { name: 'API', exact: true }).click();
    const prop = panel.getByRole('row').filter({ hasText: '当前数值' });
    await expect(prop.getByRole('cell', { name: '0', exact: true })).toBeVisible();
    await expect(panel.getByRole('row').filter({ hasText: 'change' })).toContainText('{ value: number }');
    await page.getByRole('link', { name: '查看依赖与兼容信息' }).click();
    await expect(tabs.getByRole('tab', { selected: true })).toHaveText('依赖与兼容');
    await expect(panel).toHaveAccessibleName('依赖与兼容');
    await expect(page.getByRole('heading', { name: '用法示例' })).toBeHidden();
    await tabs.getByRole('tab', { name: '依赖与兼容' }).press('ArrowRight');
    await expect(tabs.getByRole('tab', { name: '验证信息' })).toBeFocused();
    await expect(panel.getByRole('heading', { name: '验证信息' })).toBeVisible();
    await page.goBack();
    await expect(panel).toHaveAccessibleName('依赖与兼容');
    await page.reload();
    await expect(panel).toHaveAccessibleName('依赖与兼容');

    // Two-column hero on desktop: install sidebar is to the right of preview
    const previewBox = (await page.getByRole('region', { name: '组件沙箱隔离预览' }).boundingBox())!;
    const sidebarBox = (await page.getByRole('complementary', { name: '快速接入信息' }).boundingBox())!;
    expect(previewBox.x + previewBox.width).toBeLessThan(sidebarBox.x);

    // Responsive check on 390px and 320px: stacks vertically with zero horizontal overflow
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `/library/release-vue overflowed at ${width}px`).toBeLessThanOrEqual(width);
      for (const tab of ['API', '用法']) {
        await tabs.getByRole('tab', { name: tab, exact: true }).click();
        await expect(panel).toHaveAccessibleName(tab);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      const mobilePreview = (await page.getByRole('region', { name: '组件沙箱隔离预览' }).boundingBox())!;
      const mobileSidebar = (await page.getByRole('complementary', { name: '快速接入信息' }).boundingBox())!;
      expect(mobilePreview.y + mobilePreview.height).toBeLessThanOrEqual(mobileSidebar.y + 4);
    }
  });
});
