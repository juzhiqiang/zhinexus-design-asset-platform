import { expect, test, type APIRequestContext } from '@playwright/test';

const apiOrigin = 'http://127.0.0.1:3183';

async function setApiState(request: APIRequestContext, catalog: 'ready' | 'empty' | 'error', artifact: 'success' | 'error' = 'error', componentId = 'line') {
  const response = await request.get(apiOrigin + '/__test/state?' + new URLSearchParams({ catalog, artifact, componentId }));
  expect(response.ok()).toBe(true);
}

test('source command selects the viewed release and is hidden for implementations without source', async ({ page, request, context }) => {
  await setApiState(request, 'ready', 'success');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/components/line');
  const copy = page.getByRole('button', { name: '复制源码接入命令' });
  await expect(copy).toBeVisible();
  await copy.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('juz add --release af1dbc72-4927-43b2-a243-4676bd99c309 --framework vue');
  await page.getByRole('tab', { name: /React/ }).click();
  await expect(copy).toHaveCount(0);
  await page.getByRole('tab', { name: /Vue/ }).click();
  await page.getByRole('link', { name: '源码接入指南' }).click();
  await expect(page).toHaveURL(/\/guide#source$/);
});

for (const width of [390, 1440]) {
  test(`public cards open details from padding, description, and thumbnail at ${width}px`, async ({ page, request }) => {
    await setApiState(request, 'ready', 'success');
    await page.setViewportSize({ width, height: 900 });
    for (const target of ['padding', '.card-desc', '.card-thumbnail-frame']) {
      await page.goto('/components');
      const card = page.locator('.component-card');
      const position = await card.evaluate((element, selector) => {
        if (selector === 'padding') return { x: 8, y: 8 };
        const rect = element.getBoundingClientRect();
        const targetRect = element.querySelector(selector)!.getBoundingClientRect();
        return { x: targetRect.left - rect.left + targetRect.width / 2, y: targetRect.top - rect.top + targetRect.height / 2 };
      }, target);
      await card.click({ position });
      await expect(page).toHaveURL(/\/components\/line$/);
      await expect(page.getByRole('heading', { level: 1 })).toContainText('折线图');
    }
  });
}

test('public card links support new tabs and visible keyboard focus', async ({ page, request }, testInfo) => {
  await setApiState(request, 'ready', 'success');
  await page.goto('/components');
  const [detailTab] = await Promise.all([
    page.context().waitForEvent('page'),
    page.locator('.component-card').click({ position: { x: 8, y: 8 }, modifiers: ['ControlOrMeta'] }),
  ]);
  await expect(detailTab).toHaveURL(/\/components\/line$/);
  await expect(page).toHaveURL(/\/components$/);
  await detailTab.close();

  await page.locator('.card-arrow').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('.card-title a')).toBeFocused();
  const focusRing = await page.locator('.card-title a').evaluate((link) => {
    const ring = getComputedStyle(link, '::after');
    return { visible: link.matches(':focus-visible'), outline: ring.outlineStyle, width: ring.outlineWidth };
  });
  expect(focusRing).toEqual({ visible: true, outline: 'solid', width: '2px' });
  await page.screenshot({ path: testInfo.outputPath('catalog-card-focus.png'), fullPage: true });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/components\/line$/);
});

test('public cards open details without JavaScript', async ({ browser, request }) => {
  await setApiState(request, 'ready', 'success');
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:5183/components');
    await page.locator('.component-card').click({ position: { x: 8, y: 8 } });
    await expect(page).toHaveURL(/\/components\/line$/);
  } finally {
    await context.close();
  }
});

test('home and public catalog content fit narrow and desktop viewports', async ({ page, request }, testInfo) => {
  await setApiState(request, 'ready');

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const homeLayout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      shell: (() => {
        const element = document.querySelector('.home-shell')!;
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      })(),
      footerLinks: [...document.querySelectorAll('.home-footer__links > *')].map((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      }),
      copy: [...document.querySelectorAll('.home-shell h1, .home-shell h2, .home-shell h3, .home-shell p')].flatMap((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return [...range.getClientRects()].map((rect) => ({
          label: element.className, left: rect.left, right: rect.right,
        }));
      }),
      windowNotes: [...document.querySelectorAll('.home-window__note, .home-window__legend, .home-window__focus')].flatMap((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const frame = element.closest('.home-window')!.getBoundingClientRect();
        return [...range.getClientRects()].map((rect) => ({ label: element.textContent, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, frame: { left: frame.left, right: frame.right, top: frame.top, bottom: frame.bottom } }));
      }),
    }));

    expect(homeLayout.document, 'home document overflowed at ' + width + 'px').toBeLessThanOrEqual(width);
    expect(homeLayout.shell.left, 'home shell left edge at ' + width + 'px').toBeGreaterThanOrEqual(0);
    expect(homeLayout.shell.right, 'home shell right edge at ' + width + 'px').toBeLessThanOrEqual(width);
    for (const link of homeLayout.footerLinks) {
      expect(link.left, 'home footer link starts outside ' + width + 'px').toBeGreaterThanOrEqual(0);
      expect(link.right, 'home footer link ends outside ' + width + 'px').toBeLessThanOrEqual(width);
    }
    for (const text of homeLayout.copy) {
      expect.soft(text.left, text.label + ' starts outside ' + width + 'px').toBeGreaterThanOrEqual(0);
      expect.soft(text.right, text.label + ' is clipped at ' + width + 'px').toBeLessThanOrEqual(width);
    }
    for (const note of homeLayout.windowNotes) {
      expect.soft(note.left, note.label + ' starts outside its image at ' + width + 'px').toBeGreaterThanOrEqual(note.frame.left);
      expect.soft(note.right, note.label + ' exceeds its image at ' + width + 'px').toBeLessThanOrEqual(note.frame.right);
      expect.soft(note.top, note.label + ' starts above its image at ' + width + 'px').toBeGreaterThanOrEqual(note.frame.top);
      expect.soft(note.bottom, note.label + ' exceeds image height at ' + width + 'px').toBeLessThanOrEqual(note.frame.bottom);
    }
    await page.screenshot({ path: testInfo.outputPath('home-' + width + '.png'), fullPage: true });

    await page.goto('/components');
    const catalogLayout = await page.locator('.component-card').evaluate((card) => {
      const cardRect = card.getBoundingClientRect();
      const gridRect = card.parentElement!.getBoundingClientRect();
      const children = [...card.querySelectorAll('.card-thumbnail-frame, .card-header, .card-desc, .card-tags, .card-footer')]
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, right: rect.right };
        });
      return {
        document: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        grid: { left: gridRect.left, right: gridRect.right },
        card: { left: cardRect.left, right: cardRect.right },
        children,
      };
    });

    expect(catalogLayout.document, 'catalog document overflowed at ' + width + 'px').toBeLessThanOrEqual(width);
    expect(catalogLayout.card.left, 'card starts outside grid at ' + width + 'px').toBeGreaterThanOrEqual(catalogLayout.grid.left);
    expect(catalogLayout.card.right, 'card exceeds grid at ' + width + 'px').toBeLessThanOrEqual(catalogLayout.grid.right);
    for (const child of catalogLayout.children) {
      expect(child.left, 'card content starts outside card at ' + width + 'px').toBeGreaterThanOrEqual(catalogLayout.card.left);
      expect(child.right, 'card content exceeds card at ' + width + 'px').toBeLessThanOrEqual(catalogLayout.card.right);
    }
    await page.screenshot({ path: testInfo.outputPath('catalog-' + width + '.png'), fullPage: true });
  }
});

test('long public component identifiers wrap inside narrow cards', async ({ page, request }) => {
  await setApiState(request, 'ready', 'success', 'a'.repeat(100));
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/components');
    const layout = await page.locator('.component-card').evaluate((card) => {
      const rect = card.getBoundingClientRect();
      const lines = [...card.querySelectorAll('h2, .card-subtitle, .card-desc, .card-version, .card-link')].flatMap((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return [...range.getClientRects()].map((line) => ({ label: element.className, left: line.left, right: line.right }));
      });
      return { left: rect.left, right: rect.right, lines };
    });
    for (const line of layout.lines) {
      expect.soft(line.left, line.label + ' starts outside its card at ' + width + 'px').toBeGreaterThanOrEqual(layout.left);
      expect.soft(line.right, line.label + ' exceeds its card at ' + width + 'px').toBeLessThanOrEqual(layout.right);
    }
  }
});

test('empty catalog, unavailable API, and unmatched search have separate states', async ({ page, request }) => {
  await setApiState(request, 'empty');
  await page.goto('/components');
  await expect(page.getByRole('heading', { name: '暂无公开组件' })).toBeVisible();
  await expect(page.getByRole('button', { name: '重试加载目录' })).toHaveCount(0);

  await setApiState(request, 'error');
  await page.goto('/components');
  await expect(page.getByRole('heading', { name: '公开目录暂时不可用' })).toBeVisible();
  await expect(page.getByRole('button', { name: '重试加载目录' })).toBeVisible();

  await setApiState(request, 'ready');
  await page.goto('/components');
  await page.getByRole('searchbox', { name: '搜索组件' }).fill('no-matching-component');
  await expect(page.getByRole('heading', { name: '没有找到匹配的组件' })).toBeVisible();
  await page.getByRole('button', { name: '清除搜索与筛选' }).click();
  await expect(page.locator('.component-card')).toHaveCount(1);
});

test('directory retry reloads the API and restores published assets', async ({ page, request }) => {
  await setApiState(request, 'error');
  await page.goto('/components');
  await expect(page.getByRole('heading', { name: '公开目录暂时不可用' })).toBeVisible();

  await setApiState(request, 'ready');
  await page.getByRole('button', { name: '重试加载目录' }).click();
  await expect(page.locator('.component-card')).toHaveCount(1);
});

test('failed thumbnails retry until recovery and framework changes reset image state', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setApiState(request, 'ready', 'error');
  await page.goto('/components');
  await page.locator('.card-thumbnail-frame').scrollIntoViewIfNeeded();
  await expect.poll(async () => {
    const attempts = await (await request.get(apiOrigin + '/__test/artifact-attempts')).json() as Record<string, number>;
    return attempts['af1dbc72-4927-43b2-a243-4676bd99c309'] ?? 0;
  }).toBeGreaterThanOrEqual(1);
  await expect(page.getByRole('status').filter({ hasText: '预览图暂时无法加载' })).toBeVisible();
  const reservedHeight = await page.locator('.card-thumbnail-frame').evaluate((frame) => frame.getBoundingClientRect().height);
  await page.screenshot({ path: testInfo.outputPath('thumbnail-failed.png'), fullPage: true });
  await page.getByRole('button', { name: '重试预览图' }).click();
  await expect(page).toHaveURL(/\/components$/);
  await expect.poll(async () => {
    const attempts = await (await request.get(apiOrigin + '/__test/artifact-attempts')).json() as Record<string, number>;
    return attempts['af1dbc72-4927-43b2-a243-4676bd99c309'] ?? 0;
  }).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('status').filter({ hasText: '预览图暂时无法加载' })).toBeVisible();

  await setApiState(request, 'ready', 'success');
  await page.getByRole('button', { name: '重试预览图' }).click();
  await expect(page.locator('.card-thumbnail')).toHaveAttribute('src', /af1dbc72-4927-43b2-a243-4676bd99c309/);
  await expect.poll(() => page.locator('.card-thumbnail').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('.card-thumbnail-fallback')).toHaveCount(0);
  const recoveredHeight = await page.locator('.card-thumbnail-frame').evaluate((frame) => frame.getBoundingClientRect().height);
  expect(recoveredHeight, 'retry preserves the reserved thumbnail height').toBeCloseTo(reservedHeight, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('thumbnail-recovered.png'), fullPage: true });

  await setApiState(request, 'ready', 'error');
  await page.getByRole('tab', { name: 'React 19' }).click();
  await expect(page.getByRole('status').filter({ hasText: '预览图暂时无法加载' })).toBeVisible();
  await setApiState(request, 'ready', 'success');
  await page.getByRole('button', { name: '重试预览图' }).click();
  await expect(page.locator('.card-thumbnail')).toHaveAttribute('src', /release-react/);
  await expect.poll(() => page.locator('.card-thumbnail').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('.card-thumbnail-fallback')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Vue 3' }).click();
  await expect(page.locator('.card-thumbnail')).toHaveAttribute('src', /af1dbc72-4927-43b2-a243-4676bd99c309/);
  await expect.poll(() => page.locator('.card-thumbnail').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
});

test('thumbnail errors before hydration still show the retry action', async ({ page, request }) => {
  await setApiState(request, 'ready', 'error');
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
  await page.route('**/_next/static/**/*.js', async (route) => {
    await scriptsReady;
    await route.continue();
  });

  try {
    await page.goto('/components', { waitUntil: 'commit' });
    await page.locator('.card-thumbnail-frame').scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('.card-thumbnail').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 0)).toBe(true);
    releaseScripts();
    await expect(page.getByRole('button', { name: '重试预览图' })).toBeVisible();
  } finally {
    releaseScripts();
  }
});
