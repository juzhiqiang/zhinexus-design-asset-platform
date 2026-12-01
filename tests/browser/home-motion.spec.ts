import { expect, test } from '@playwright/test';

const origin = process.env.GALLERY_TEST_ORIGIN ?? 'http://127.0.0.1:5173';

test('homepage background drifts quietly behind content and pauses when inactive', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin);
  const backgrounds = page.locator('.home-ambient');
  await expect(backgrounds).toHaveCount(2);
  const ambient = backgrounds.first();
  await expect(ambient).toHaveAttribute('aria-hidden', 'true');
  await expect(ambient).toHaveCSS('pointer-events', 'none');
  await expect(ambient).toHaveCSS('z-index', '-1');
  const sample = () => ambient.evaluate(el => {
    const style = getComputedStyle(el, '::before');
    return { transform: style.transform, opacity: Number(style.opacity), state: style.animationPlayState };
  });
  await expect.poll(async () => (await sample()).state).toBe('running');
  const start = await sample();
  await expect.poll(async () => (await sample()).transform).not.toBe(start.transform);
  const frames = await ambient.evaluate(el => {
    const animation = el.getAnimations({ subtree: true })[0];
    if (!animation?.effect) throw new Error('Expected a background animation');
    const duration = Number(animation.effect.getTiming().duration);
    const currentTime = animation.currentTime;
    const samples = [0, duration / 2, duration].map(time => {
      animation.currentTime = time;
      const style = getComputedStyle(el, '::before');
      return { transform: style.transform, opacity: Number(style.opacity) };
    });
    animation.currentTime = currentTime;
    return { duration, samples };
  });
  expect(frames.duration).toBeGreaterThanOrEqual(24_000);
  expect(frames.samples[0]?.transform).not.toBe(frames.samples[1]?.transform);
  expect(frames.samples[0]?.transform).toBe(frames.samples[2]?.transform);
  expect(Math.max(...frames.samples.map(frame => frame.opacity))).toBeLessThanOrEqual(.22);
  await page.locator('.home-framework').evaluate(el => {
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: 'instant' });
  });
  await expect.poll(async () => (await sample()).state).toBe('paused');
  const pausedTime = await ambient.evaluate(el => el.getAnimations({ subtree: true })[0]?.currentTime);
  expect(typeof pausedTime).toBe('number');
  await page.waitForTimeout(100);
  expect(await ambient.evaluate(el => el.getAnimations({ subtree: true })[0]?.currentTime)).toBe(pausedTime);
  const lower = backgrounds.last();
  await expect(lower).toHaveAttribute('data-home-active', '');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => lower.evaluate(el => getComputedStyle(el, '::before').animationPlayState)).toBe('paused');
  await page.evaluate(() => {
    delete (document as unknown as { hidden?: boolean }).hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => lower.evaluate(el => getComputedStyle(el, '::before').animationPlayState)).toBe('running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const background of await backgrounds.all()) {
    expect(await background.evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('none');
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect((await ambient.boundingBox())?.height).toBeLessThanOrEqual(900);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(ambient).toHaveCSS('display', 'none');
});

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
