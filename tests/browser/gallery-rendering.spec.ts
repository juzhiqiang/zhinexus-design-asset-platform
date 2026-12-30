import { expect, test } from '@playwright/test';

const galleryOrigin = process.env.GALLERY_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const adminOrigin = process.env.ADMIN_TEST_ORIGIN ?? 'http://127.0.0.1:5177';

test('gallery navigation reflects a company session with user info and clears it on logout', async ({ page }) => {
  let signedIn = true;
  await page.route('**/v1/auth/oidc/session', route => route.fulfill(signedIn
    ? { json: { authenticated: true, subject: 'managed:opaque-id', username: 'gallery-reader', displayName: '画廊用户', roles: ['reader'] } }
    : { status: 401, json: { code: 'UNAUTHENTICATED' } }));
  await page.route('**/v1/me/components**', route => route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20 } }));
  await page.route('**/v1/auth/oidc/logout', route => {
    signedIn = false;
    return route.fulfill({ status: 204 });
  });
  await page.goto(`${galleryOrigin}/components`);
  const trigger = page.getByTestId('header-user-trigger');
  await expect(trigger).toBeVisible();
  await expect(page.getByTestId('header-user-name')).toHaveText('画廊用户');
  await expect(page.locator('header').getByRole('link', { name: '登录', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('header-user-name')).toHaveText('画廊用户');

  await trigger.click();
  const panel = page.getByTestId('header-account-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('header-account-subject')).toHaveText('画廊用户');
  await expect(panel).toContainText('gallery-reader');
  await expect(page.getByTestId('header-account-role')).toHaveText('reader');
  await panel.getByRole('link', { name: '公司组件' }).click();
  await expect(page).toHaveURL(/\/library$/);

  await page.locator('main').getByRole('button', { name: '退出登录' }).click();
  const signin = page.locator('header').getByRole('link', { name: '登录', exact: true });
  await expect(signin).toHaveText('登录');
  await expect(trigger).toHaveCount(0);
  await page.reload();
  await expect(signin).toHaveText('登录');
});

test('header login navigates directly through the gallery OIDC entry', async ({ page }) => {
  await page.route('**/v1/auth/oidc/session', route => route.fulfill({ status: 401, json: {} }));
  await page.route('**/v1/auth/oidc/start?target=gallery', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>公司账号登录</h1>' }));
  await page.goto(`${galleryOrigin}/components`);
  await page.locator('header').getByRole('link', { name: '登录', exact: true }).click();
  await expect(page).toHaveURL(/\/v1\/auth\/oidc\/start\?target=gallery$/);
  await expect(page.getByRole('heading', { name: '公司账号登录' })).toBeVisible();
});

test('public gallery content and metadata are present in the initial HTML without fake preset fallback or admin nav', async ({ page }) => {
  const response = await page.goto(`${galleryOrigin}/components`);
  expect(response).not.toBeNull();
  expect(response!.status()).toBe(200);
  const html = await response!.text();

  expect(html).toContain('Zhinexus 组件资产平台');
  const catalog = await page.request.get(`${process.env.NEXT_PUBLIC_PLATFORM_API_URL ?? 'http://127.0.0.1:3000'}/v1/components`)
    .catch(() => null);
  const published = catalog?.ok() ? (await catalog.json()).items.find((item: { variants: unknown[] }) => item.variants.length > 0) : undefined;
  if (published) {
    const detailPath = `/components/${published.componentId}`;
    expect(html).toContain(`href="${detailPath}"`);
    expect((await page.request.get(`${galleryOrigin}${detailPath}`)).status()).toBe(200);
  } else {
    expect(html).toMatch(/暂无公开组件|公开目录暂时不可用/);
  }
  expect(html).not.toContain('浏览官方预置资产规范');
  expect(html).not.toMatch(/href="\/(?:upload|access-settings|users)(?:[/?#"])/);
  await expect(page).toHaveTitle(/组件目录.*Zhinexus/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Vue.*React/);
  await expect(page.getByRole('button', { name: /浏览官方预置资产规范/ })).toHaveCount(0);
  await expect(page.locator('header a[href="/upload"]')).toHaveCount(0);
});

test('old admin routes return 404 on gallery and sitemap excludes /upload and /library', async ({ request }) => {
  for (const path of ['/upload', '/match', '/users', '/access-settings', '/jobs/job-1']) {
    const res = await request.get(`${galleryOrigin}${path}`);
    expect(res.status(), `gallery ${path} should be 404`).toBe(404);
  }

  const sitemap = await request.get(`${galleryOrigin}/sitemap.xml`);
  const sitemapXml = await sitemap.text();
  expect(sitemap.status()).toBe(200);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (siteUrl) {
    expect(sitemapXml).toContain(new URL('/components', siteUrl).toString());
    expect(sitemapXml).toContain(new URL('/', siteUrl).toString());
  } else {
    expect(sitemapXml).not.toContain('<loc>');
  }
  expect(sitemapXml).not.toContain('/upload');
  expect(sitemapXml).not.toContain('/library');
});

test('public component detail paths return 404 until real public catalog API publishes them (no static bypass)', async ({ request }) => {
  for (const slug of ['not-published', 'line', 'bar', 'pie', 'scatter']) {
    const response = await request.get(`${galleryOrigin}/components/${slug}`);
    expect(response.status(), `/components/${slug} should be 404 without public API`).toBe(404);
  }
});

test('admin root redirects through assets to login and marks all pages noindex', async ({ page }) => {
  await page.route('**/v1/auth/oidc/session', route => route.fulfill({ status:401, json: { code:'UNAUTHENTICATED' } }));
  const response = await page.goto(`${adminOrigin}/`);
  expect(response).not.toBeNull();
  await expect(page).toHaveURL(/\/login\?next=%2Fassets$/);
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  await expect(page.getByRole('heading', {name:'管理员登录'})).toBeVisible();
});

test('homepage leads to the public catalog, guide and authorized library', async ({ page }) => {
  await page.goto(`${galleryOrigin}/`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('变成创作的起点。');
  await page.getByRole('link', { name: '探索组件画廊' }).click();
  await expect(page).toHaveURL(`${galleryOrigin}/components`);

  await page.goto(`${galleryOrigin}/`);
  await page.getByRole('link', { name: '查看指南', exact: true }).click();
  await expect(page).toHaveURL(`${galleryOrigin}/guide`);
  await expect(page.getByRole('heading', { name: '使用指南', exact: true })).toBeVisible();
  const toc = page.getByRole('navigation', { name: '本页内容' });
  for (const [name, id] of [['精确接入', 'install'], ['源码接入', 'source'], ['提交组件', 'submit'], ['查找与预览', 'discover']]) {
    await toc.getByRole('link', { name }).click();
    await expect(page).toHaveURL(`${galleryOrigin}/guide#${id}`);
    await expect(page.getByRole('heading', { name, exact: true })).toBeInViewport();
  }
  await expect(page.getByText('pnpm add @company/charts-vue@0.0.12')).toBeVisible();
  await expect(page.getByText('pnpm add @company/charts-react@0.0.12')).toBeVisible();
  const source = page.locator('#source');
  await expect(source).toContainText('juz add --list --framework vue');
  await expect(source).toContainText('juz add line bar --framework vue --apply');
  await expect(source).toContainText('juz add --all --framework react --apply');

  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '首页' }).click();
  await page.getByRole('link', { name: '进入公司组件' }).click();
  await expect(page).toHaveURL(`${galleryOrigin}/library`);
  await expect(page.getByRole('heading', { name: '登录后查看公司组件' })).toBeVisible();
});

test('both original homepage charts fit on desktop and stack on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${galleryOrigin}/`);
  const trend = page.getByRole('img', { name: /冰蓝色趋势曲线/ });
  const structure = page.getByRole('img', { name: /紫蓝色立体柱/ });
  await expect(trend).toBeInViewport({ ratio: 1 });
  await expect(structure).toBeInViewport({ ratio: 1 });
  const wideTrend = (await trend.boundingBox())!;
  const wideStructure = (await structure.boundingBox())!;
  expect(wideTrend.x + wideTrend.width).toBeLessThan(wideStructure.x);
  expect(wideTrend.y).toBe(wideStructure.y);

  await page.setViewportSize({ width: 390, height: 844 });
  const narrowTrend = (await trend.boundingBox())!;
  const narrowStructure = (await structure.boundingBox())!;
  expect(narrowTrend.y + narrowTrend.height).toBeLessThan(narrowStructure.y);
  expect(narrowTrend.x).toBe(narrowStructure.x);
  for (const url of ['/', '/guide#source']) {
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto(`${galleryOrigin}${url}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
});

test('homepage motion loads the metal ring without a pause control and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`${galleryOrigin}/`);
  const ring = page.locator('.home-hero-ring');
  const title = page.locator('.home-title-accent');
  const orbit = page.locator('.home-orbit-runner').first();
  const field = page.locator('.home-hero-field');
  await expect(page.getByRole('checkbox', { name: '暂停首页动效' })).toHaveCount(0);
  await expect(ring).toBeVisible({ timeout: 2500 });
  await expect.poll(() => ring.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  for (const part of [ring, title, orbit, field]) {
    await expect(part).not.toHaveCSS('animation-name', 'none');
    await expect(part).toHaveCSS('animation-play-state', 'running');
  }

  const orbitStart = await orbit.evaluate(node => getComputedStyle(node).transform);
  await expect.poll(() => orbit.evaluate(node => getComputedStyle(node).transform)).not.toBe(orbitStart);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const part of [ring, title, orbit, field]) {
    await expect(part).toBeVisible();
    await expect(part).toHaveCSS('animation-name', 'none');
  }
});

test('homepage plays decorative entrances once as the visitor reaches them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    document.addEventListener('animationstart', ({ animationName }) => {
      const counts = document.documentElement.dataset;
      const key = animationName.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      counts[key] = String(Number(counts[key] ?? 0) + 1);
    });
  });
  await page.goto(`${galleryOrigin}/`);
  const counts = page.locator('html');
  await expect(counts).toHaveAttribute('data-home-chart-sweep', '2');
  await expect(counts).toHaveAttribute('data-home-trend-current', '1');
  await expect(counts).toHaveAttribute('data-home-structure-prism', '8');
  await expect(counts).not.toHaveAttribute('data-home-badge-enter');

  const framework = page.getByRole('region', { name: '一种资产，两套原生实现' });
  await framework.locator('.home-framework-pair').scrollIntoViewIfNeeded();
  await expect(counts).toHaveAttribute('data-home-badge-enter', '2');
  await expect(counts).toHaveAttribute('data-home-core-energize', '1');
  await expect(counts).toHaveAttribute('data-home-circuit-send', '2');

  await page.locator('.home-catalog-scene').scrollIntoViewIfNeeded();
  await expect(counts).toHaveAttribute('data-home-catalog-unfold', '1');

  const stack = page.locator('.home-company-art');
  await stack.scrollIntoViewIfNeeded();
  const plate = stack.locator('use').first();
  await expect(counts).toHaveAttribute('data-home-plate-enter', '3');

  const workflow = page.getByRole('region', { name: '从发现到本地验证' });
  await workflow.getByRole('list').scrollIntoViewIfNeeded();
  await expect(counts).toHaveAttribute('data-home-track-enter', '4');
  await expect(counts).toHaveAttribute('data-home-track-signal', '4');
  await framework.locator('.home-framework-pair').scrollIntoViewIfNeeded();
  await expect.poll(() => framework.locator('.home-framework-badge').evaluateAll(badges => (
    badges.flatMap(badge => badge.getAnimations()).length
  ))).toBe(0);
  await expect(counts).toHaveAttribute('data-home-badge-enter', '2');
  await expect(counts).toHaveAttribute('data-home-core-energize', '1');
  await expect(counts).toHaveAttribute('data-home-catalog-unfold', '1');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(plate).toHaveCSS('animation-name', 'none');
  await expect(framework.getByRole('heading', { name: 'Vue 3' })).toBeVisible();
  await expect(page.locator('[data-home-revealed]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const chartGlass = page.locator('.home-chart-glass').first();
  expect(await chartGlass.evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('none');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('animation-name', 'none');
});

test('homepage framework examples switch with pointer and keyboard and keep the product scenes readable', async ({ page }) => {
  await page.goto(`${galleryOrigin}/`);
  const tabs = page.getByRole('tablist', { name: '框架接入示例' });
  const vue = tabs.getByRole('tab', { name: 'Vue 3' });
  const react = tabs.getByRole('tab', { name: 'React 19' });
  await expect(vue).toHaveAttribute('aria-selected', 'true');
  const panel = page.getByRole('tabpanel');
  await expect(panel).toContainText('pnpm add @company/charts-vue@0.0.12');
  await react.click();
  await expect(react).toHaveAttribute('aria-selected', 'true');
  await expect(panel).toContainText('pnpm add @company/charts-react@0.0.12');
  await expect(panel).toContainText('@company/charts-react/line');
  await react.press('ArrowLeft');
  await expect(vue).toBeFocused();
  await expect(vue).toHaveAttribute('aria-selected', 'true');
  await vue.press('End');
  await expect(react).toBeFocused();
  await react.press('Home');
  await expect(vue).toBeFocused();

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.getByRole('heading', { name: '先看见，再决定。' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '检查信息，各有依据。' })).toBeVisible();
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const scene of ['.home-core-chip', '.home-demo-curve', '.home-catalog-scene']) {
    await expect(page.locator(scene).first()).toHaveCSS('animation-name', 'none');
  }
});


test('mobile decor follows each workflow step without requiring motion to read it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`${galleryOrigin}/`);
  const first = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: '发现资产' }) });
  const last = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: '本地验证' }) });
  await first.evaluate(step => step.scrollIntoView({ block: 'end' }));
  await expect(first.locator('.home-step-node')).not.toHaveCSS('animation-name', 'none');
  await expect(last.locator('.home-step-node')).toHaveCSS('animation-name', 'none');
  await last.scrollIntoViewIfNeeded();
  await expect(last.locator('.home-step-node')).not.toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(last.locator('.home-step-node')).toHaveCSS('animation-name', 'none');
  await expect(last.getByRole('heading', { name: '本地验证' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('homepage supports flowing ambient gradient, starfield particles, 3D ring parallax, and card scroll reveals', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`${galleryOrigin}/`);

  // 1. Flowing ambient background layers
  const ambient = page.locator('.home-stage > .home-ambient');
  const ambientAnimations = await ambient.evaluate((el) => [
    getComputedStyle(el, '::before').animationName,
    getComputedStyle(el, '::after').animationName,
  ]);
  expect(ambientAnimations).toEqual(['home-ambient-flow-a', 'home-ambient-flow-b']);

  // 2. Floating starfield & data-stream particles
  const particle = page.locator('.home-particle').first();
  const stream = page.locator('.home-stream').first();
  await expect(particle).toHaveCSS('animation-name', 'home-particle-drift');
  await expect(particle).toHaveCSS('animation-play-state', 'running');
  await expect(stream).toHaveCSS('animation-name', 'home-stream-rise');

  // 3. Hero ring 3D mouse parallax
  const lead = page.locator('.home-lead');
  const tilt = page.locator('.home-ring-tilt');
  const box = (await lead.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.2);
  await expect.poll(() => tilt.evaluate((el) => (el as HTMLElement).style.transform)).toContain('rotateY(');
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height + 80);
  await expect.poll(() => tilt.evaluate((el) => (el as HTMLElement).style.transform)).toBe('');

  // 4. Card & chart scroll reveal stays visible after reveal and reduced-motion toggle
  const capabilityCard = page.locator('.home-capability').first();
  await capabilityCard.scrollIntoViewIfNeeded();
  await expect(capabilityCard).toHaveAttribute('data-home-revealed', '');
  await expect(capabilityCard).toHaveCSS('opacity', '1');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(particle).toHaveCSS('animation-name', 'none');
  await expect(capabilityCard).toHaveCSS('opacity', '1');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(capabilityCard).toHaveCSS('opacity', '1');
});
