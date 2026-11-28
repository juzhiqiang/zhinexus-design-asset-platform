import { chromium, type Browser, type Page, type Route } from '@playwright/test';
import { build } from 'vite';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';

let server: Server;
let browser: Browser;
let origin: string;
const root = fileURLToPath(new URL('../..', import.meta.url));
const fixture = {
  variantReleaseId: 'line-vue-1', availability: 'Ready', reportSource: 'local-automatic', baselineStatus: 'accepted', indexStatus: 'pending', isPublic: false,
  package: { name: '@company/private-vue', version: '0.1.0', tarball: { sha256: 'a'.repeat(64), bytes: 1024 } },
  variant: { componentId: 'private-line', variantId: 'private-line-vue', framework: 'vue', category: 'charts', exportName: 'PrivateLine', exportPath: './line', api: { path: 'api.json' }, docs: { path: 'docs.md' }, screenshots: [{ id: 'shot-1', variantId: 'private-line-vue', exampleId: 'default', source: 'local-automatic', environmentKey: 'env', image: { path: 'line.png', sha256: 'b'.repeat(64), bytes: 20 } }] },
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

beforeAll(async () => {
  // Compile before browser assertions: no dev watcher, dependency optimizer or shared disk cache.
  const result = await build({ configFile: false, root, logLevel: 'error', oxc: { jsx: { runtime: 'automatic' } }, build: {
    write: false, minify: false, target: 'esnext',
    rollupOptions: { input: '/asset-test-entry.tsx', output: { codeSplitting: false } },
  }, plugins: [{
    name: 'asset-detail-browser-harness', enforce: 'pre',
    resolveId(id) {
      if (id === '/asset-test-entry.tsx') return '\0entry';
      if (id === 'next/navigation') return '\0navigation';
      if (id === 'next/link') return '\0link';
      if (id === '../lib/auth' || id === './auth') return '\0auth';
      return null;
    },
    load(id) {
      if (id === '\0entry') return "import { createElement } from 'react'; import { createRoot } from 'react-dom/client'; import AssetDetail from '/apps/admin/app/assets/asset-detail.tsx'; createRoot(document.getElementById('root')).render(createElement(AssetDetail, { releaseId: 'line-vue-1', returnTo: '/assets' }));";
      if (id === '\0navigation') return 'export const useRouter = () => ({ push() {}, replace() {} });';
      if (id === '\0link') return "import { createElement } from 'react'; export default function Link(props) { return createElement('a', props); }";
      if (id === '\0auth') return "export const SESSION_EXPIRED_EVENT = 'zhinexus:session-expired'; export const platformApiOrigin = window.location.origin; export const getStoredSession = () => window.__assetTest.expired ? null : ({ token: '__session__' }); export const getAuthHeaders = () => ({}); export const getAuthCredentials = () => 'include'; export const notifySessionExpired = () => { window.__assetTest.expired = true; window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT)); };";
      return null;
    },
  }] });
  const bundle = (Array.isArray(result) ? result[0] : result);
  if (!bundle || !('output' in bundle)) throw new Error('Missing browser bundle');
  const entry = bundle.output.find((output) => output.type === 'chunk' && output.isEntry);
  if (!entry || entry.type !== 'chunk') throw new Error('Missing browser entry');
  server = createServer((req, res) => {
    if (req.url === '/asset-test') {
      res.setHeader('content-type', 'text/html');
      res.end('<div id="root"></div><script type="module" src="/asset-test.js"></script>');
    } else if (req.url === '/asset-test.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end(entry.code);
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing harness port');
  origin = 'http://127.0.0.1:' + address.port;
  browser = await chromium.launch({ headless: true });
}, 30_000);

afterAll(async () => {
  await browser?.close();
  if (server?.listening) await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
});

async function mount(options: { visibilityStatus?: number; previewStatus?: number; screenshotStatus?: number; delayPreview?: Promise<void> } = {}) {
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  page.on('pageerror', (error) => { throw error; });
  let detailLoads = 0;
  await page.addInitScript(() => {
    const state = { expired: false, created: [] as string[], revoked: [] as string[] };
    (window as unknown as { __assetTest: typeof state }).__assetTest = state;
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const url = create(blob); state.created.push(url); return url; };
    URL.revokeObjectURL = (url) => { state.revoked.push(url); revoke(url); };
  });
  await page.route('**/v1/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const json = (value: unknown, status = 200) => route.fulfill({ status, json: value });
    if (url.pathname.endsWith('/visibility')) return json({ componentId: 'private-line', category: 'charts', isPublic: true }, options.visibilityStatus ?? 200);
    if (url.pathname === '/v1/preview-grants') {
      if (options.delayPreview) await options.delayPreview;
      return json({ bootstrapUrl: 'http://127.0.0.1:39879/bootstrap?grant=' + 'g'.repeat(43), expiresAt: new Date(Date.now() + 60_000).toISOString(), mode: 'ip-port' }, options.previewStatus ?? 200);
    }
    if (url.pathname.endsWith('/reports')) return json({ variantReleaseId: 'line-vue-1', reports: [] });
    if (url.pathname.endsWith('/compatibility')) return json({ variantReleaseId: 'line-vue-1', items: [] });
    if (url.pathname.endsWith('/releases')) return json({ componentId: 'private-line', items: [] });
    if (url.pathname.endsWith('/artifacts')) {
      if (url.searchParams.get('path') === 'docs.md') return route.fulfill({ body: 'PRIVATE DOCUMENT CONTENT' });
      if (url.searchParams.get('path') === 'api.json') return json({ schemaVersion: 1, props: [], events: [] });
      return route.fulfill({ status: options.screenshotStatus ?? 200, contentType: 'image/png', body: png });
    }
    detailLoads++;
    return json(fixture);
  });
  try {
    await page.goto(origin + '/asset-test');
    await page.getByRole('heading', { name: 'private-line', exact: true }).waitFor();
    await page.getByText('PRIVATE DOCUMENT CONTENT', { exact: true }).waitFor({ state: 'attached' });
    return { page, detailLoads: () => detailLoads };
  } catch (error) {
    await page.close();
    throw error;
  }
}

async function showPreview(page: Page) {
  await page.getByRole('tab', { name: '预览与截图' }).click();
  await page.getByRole('img', { name: 'private-line-vue default' }).waitFor();
  await page.getByRole('button', { name: '启动沙箱预览' }).click();
  await page.locator('iframe').waitFor();
}

async function visibilityForm(page: Page) {
  await page.getByRole('tab', { name: '概览', exact: true }).click();
  await page.locator('summary').filter({ hasText: '修改组件可见性' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: '设为公开画廊可见' }) });
  await form.getByRole('textbox').fill('审查通过');
  return form;
}

async function expectPrivateCleared(page: Page, expired: boolean) {
  await page.getByRole('alert').waitFor();
  await expect.poll(() => page.locator('pre').count()).toBe(0);
  expect(await page.locator('iframe, img').count()).toBe(0);
  expect(await page.getByRole('heading', { name: 'private-line', exact: true }).count()).toBe(0);
  const state = await page.evaluate(() => (window as unknown as { __assetTest: { expired: boolean; created: string[]; revoked: string[] } }).__assetTest);
  expect(state.expired).toBe(expired);
  expect(state.created.every((url) => state.revoked.includes(url))).toBe(true);
}

describe('asset detail effects and events', () => {
  it('clears all loaded private material and expires the session on visibility 401', async () => {
    const { page } = await mount({ visibilityStatus: 401 });
    try {
      await showPreview(page);
      const form = await visibilityForm(page);
      await page.locator('summary').filter({ hasText: '确认或更新视觉基线' }).click();
      await page.locator('img[src^="blob:"]').first().waitFor();
      await form.getByRole('button', { name: '设为公开画廊可见' }).click();
      await expectPrivateCleared(page, true);
    } finally { await page.close(); }
  }, 15_000);
  it('keeps the readable asset and input when a management write is forbidden', async () => {
    const { page } = await mount({ visibilityStatus: 403 });
    try {
      const form = await visibilityForm(page);
      await form.getByRole('button', { name: '设为公开画廊可见' }).click();
      await page.getByRole('alert').waitFor();
      expect(await page.getByRole('heading', { name: 'private-line', exact: true }).count()).toBe(1);
      expect(await form.getByRole('textbox').inputValue()).toBe('审查通过');
      expect(await page.evaluate(() => (window as unknown as { __assetTest: { expired: boolean } }).__assetTest.expired)).toBe(false);
    } finally { await page.close(); }
  }, 15_000);
  it('clears private material and Blob URLs on preview read denial without logging out', async () => {
    const options = { previewStatus: 200 };
    const { page } = await mount(options);
    try {
      await showPreview(page);
      options.previewStatus = 403;
      await page.getByRole('button', { name: '刷新预览授权' }).click();
      await expectPrivateCleared(page, false);
    } finally { await page.close(); }
  }, 15_000);
  it('clears private details when protected screenshot reading is denied', async () => {
    const { page } = await mount({ screenshotStatus: 403 });
    try {
      await page.getByRole('tab', { name: '预览与截图' }).click();
      await expectPrivateCleared(page, false);
    } finally { await page.close(); }
  }, 15_000);
  it('re-enables preview after maintenance invalidates a pending grant and ignores its late result', async () => {
    let finish!: () => void;
    const options = { delayPreview: new Promise<void>((resolve) => { finish = resolve; }) as Promise<void> | undefined };
    const { page, detailLoads } = await mount(options);
    try {
      await page.getByRole('tab', { name: '预览与截图' }).click();
      await page.getByRole('button', { name: '启动沙箱预览' }).click();
      await page.getByRole('button', { name: '正在申请授权…' }).waitFor();
      const form = await visibilityForm(page);
      await form.getByRole('button', { name: '设为公开画廊可见' }).click();
      await expect.poll(detailLoads).toBe(2);
      await page.getByRole('heading', { name: 'private-line', exact: true }).waitFor();
      await page.getByRole('tab', { name: '预览与截图' }).click();
      await expect.poll(() => page.getByRole('button', { name: '启动沙箱预览' }).isEnabled()).toBe(true);
      const oldResponse = page.waitForResponse((response) => response.url().endsWith('/v1/preview-grants'));
      finish();
      options.delayPreview = undefined;
      await oldResponse;
      expect(await page.locator('iframe').count()).toBe(0);
      await page.getByRole('button', { name: '启动沙箱预览' }).click();
      await page.locator('iframe').waitFor();
      expect(await page.locator('iframe').getAttribute('sandbox')).toBe('allow-scripts');
      expect(await page.locator('iframe').getAttribute('referrerpolicy')).toBe('no-referrer');
    } finally { finish(); await page.close(); }
  }, 15_000);
});
