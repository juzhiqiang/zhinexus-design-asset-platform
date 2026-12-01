import { expect, test } from '@playwright/test';

const origin = process.env.GALLERY_TEST_ORIGIN ?? 'http://127.0.0.1:5173';

test('homepage stages the hero and grows chart artwork without moving its layout', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    document.addEventListener('animationstart', event => {
      if (event.animationName === 'home-trend-grow' && (event.target as Element).matches('.home-trend-surface')) {
        (event.target as Element).getAnimations()[0]?.pause();
      }
    });
  });
  await page.goto(origin);
  const lead = page.locator('.home-lead');
  await expect(lead).toHaveAttribute('data-home-revealed', '');
  const heading = page.getByRole('heading', { level: 1 });
  const duration = await heading.evaluate(el => parseFloat(getComputedStyle(el).animationDuration));
  expect(duration).toBeGreaterThanOrEqual(.6);
  const surface = page.locator('.home-trend-surface');
  await expect(surface).toHaveCount(1);
  const frames = await surface.evaluate(el => {
    const animation = el.getAnimations()[0];
    if (!animation?.effect) throw new Error('Expected the trend reveal animation');
    animation.pause();
    animation.currentTime = 0;
    const start = getComputedStyle(el).clipPath;
    animation.currentTime = Number(animation.effect.getTiming().duration);
    return { start, end: getComputedStyle(el).clipPath };
  });
  expect(frames.start).not.toBe(frames.end);
  await expect(page.locator('.home-structure-column')).toHaveCount(8);
  await expect(page.locator('.home-trend-value')).toHaveText('74.8 趋势指数 · 示意');
});

test('homepage keeps scene light alive and pauses it offscreen, in background and for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin);
  const light = page.locator('.home-trend-live');
  await expect(light).toHaveCount(1);
  await expect(light).toHaveCSS('animation-play-state', 'running');
  const start = await light.evaluate(el => getComputedStyle(el).transform);
  await expect.poll(() => light.evaluate(el => getComputedStyle(el).transform)).not.toBe(start);
  const heading = page.getByRole('heading', { level: 1 });
  const header = page.locator('header');
  const headerSize = await header.boundingBox();
  await page.locator('.home-framework-pair').scrollIntoViewIfNeeded();
  await expect(light).toHaveCSS('animation-play-state', 'paused');
  // The computed state alone would miss a second animation still advancing.
  const pausedTime = await light.evaluate(el => el.getAnimations()[0]?.currentTime);
  expect(typeof pausedTime).toBe('number');
  await page.waitForTimeout(150);
  expect(await light.evaluate(el => el.getAnimations()[0]?.currentTime)).toBe(pausedTime);
  const flow = page.locator('.home-circuit-flow').first();
  await expect(flow).toHaveCSS('animation-play-state', 'running');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(flow).toHaveCSS('animation-play-state', 'paused');
  await page.evaluate(() => {
    delete (document as unknown as { hidden?: boolean }).hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(flow).toHaveCSS('animation-play-state', 'running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(flow).toHaveCSS('animation-name', 'none');
  await expect(light).toHaveCSS('animation-name', 'none');
  await expect(page.locator('[data-home-active]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(flow).toHaveCSS('animation-play-state', 'running');
  await heading.scrollIntoViewIfNeeded();
  await expect(light).toHaveCSS('animation-play-state', 'running');
  expect(await header.boundingBox()).toEqual(headerSize);
});

test('homepage decorative depth follows native scrolling and is static with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin);
  const plane = page.locator('.home-ring-plane');
  const start = await plane.evaluate(el => getComputedStyle(el).transform);
  await page.evaluate(() => window.scrollTo({ top: 380, behavior: 'instant' }));
  await expect.poll(() => plane.evaluate(el => getComputedStyle(el).transform)).not.toBe(start);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(plane).toHaveCSS('animation-name', 'none');
  await expect(plane).toHaveCSS('transform', 'none');
});

test('homepage remains readable on narrow screens with scripting disabled', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 760 } });
  const page = await context.newPage();
  await page.goto(origin);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.home-hero-ring')).toBeVisible();
  await expect(page.getByRole('link', { name: '探索组件画廊' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.locator('.home-trend-surface')).toHaveCSS('clip-path', 'none');
  await context.close();
});
