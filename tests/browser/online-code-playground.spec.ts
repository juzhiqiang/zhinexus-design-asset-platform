import { expect, test, type Page } from '@playwright/test';
import { officialFixture, releaseFixture } from '../gallery/echarts-compatibility-fixtures.js';

const origin = process.env.GALLERY_TEST_ORIGIN ?? 'http://127.0.0.1:5173';
const bearer = 'test-playground-session';
const domainHostReact = 'r-release-react.preview.example.test';
const ipHost = '127.0.0.1:5443';

const INITIAL_REACT_SOURCE = [
  `import { LineChart } from '@company/charts-react/line';`,
  ``,
  `export default function App() {`,
  `  const label: string = 'React-V1-Initial';`,
  `  return <LineChart title={label} />;`,
  `}`,
].join('\n');

const INITIAL_VUE_SOURCE = [
  `<template>`,
  `  <div class="vue-demo"><LineChart :title="label" /></div>`,
  `</template>`,
  `<script setup lang="ts">`,
  `import { ref } from 'vue';`,
  `import { LineChart } from '@company/charts-vue/line';`,
  `const label = ref<string>('Vue-V1-Initial');`,
  `</script>`,
  `<style scoped>`,
  `.vue-demo { border: 2px solid rgb(130, 214, 187); padding: 8px; }`,
  `</style>`,
].join('\n');

function playgroundDescriptor(framework: 'react' | 'vue', packageVersion: string, packageSha256: string) {
  const isReact = framework === 'react';
  const pkg = isReact ? '@company/charts-react' : '@company/charts-vue';
  return {
    schemaVersion: 1,
    language: isReact ? 'tsx' : 'vue',
    fileName: isReact ? 'App.tsx' : 'App.vue',
    source: {
      path: `playground/${framework}/source.txt`,
      sha256: 'a'.repeat(64),
      bytes: isReact ? INITIAL_REACT_SOURCE.length : INITIAL_VUE_SOURCE.length,
    },
    runnerEntry: `runner/${framework}/index.html`,
    runnerFiles: [
      {
        path: `runner/${framework}/index.html`,
        sha256: 'b'.repeat(64),
        bytes: 1024,
      },
      { path: `runner/${framework}/closure.json`, sha256: 'd'.repeat(64), bytes: 128 },
    ],
    packageName: pkg,
    packageVersion,
    packageSha256,
    dependencyClosureDigest: 'd'.repeat(64),
    exportPath: './line',
    exportName: 'LineChart',
    allowedImports: isReact
      ? ['react', '@company/charts-react', '@company/charts-react/line']
      : ['vue', '@company/charts-vue', '@company/charts-vue/line'],
  };
}

function buildTestRunnerHtml(framework: 'react' | 'vue', options: { delayFirstRunMs?: number } = {}): string {
  const delayMs = options.delayFirstRunMs ?? 0;
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Sandbox Runner</title>
  <style id="pg-dynamic-style"></style>
</head>
<body>
  <div id="root" data-testid="runner-root">RUNNER_BOOTSTRAPPED</div>
  <script type="module">
    const framework = ${JSON.stringify(framework)};
    const delayFirstRunMs = ${JSON.stringify(delayMs)};
    let port = null;
    let connected = false;
    let runCount = 0;
    let latestRequestId = null;
    let lastBlobUrls = [];

    function revokeOldBlobs() {
      for (const u of lastBlobUrls) URL.revokeObjectURL(u);
      lastBlobUrls = [];
    }

    function makeBlobUrl(code) {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      lastBlobUrls.push(url);
      return url;
    }

    async function executeProgram(requestId, program) {
      const thisRun = ++runCount;
      document.getElementById('root').dataset.runCount = String(thisRun);
      latestRequestId = requestId;
      if (delayFirstRunMs > 0 && thisRun === 1) {
        await new Promise((r) => setTimeout(r, delayFirstRunMs));
      }
      if (latestRequestId !== requestId) {
        // Still post stale run-succeeded so parent state machine proves stale requestId rejection.
        port.postMessage({ type: 'run-succeeded', requestId });
        return;
      }
      revokeOldBlobs();
      const styleEl = document.getElementById('pg-dynamic-style');
      styleEl.textContent = Array.isArray(program.styles) ? program.styles.join('\\n') : '';

      const stubUrl = framework === 'react'
        ? makeBlobUrl(\`
            export function createElement(tag, props, ...children) {
              if (typeof tag === 'function') return tag({ ...(props || {}), children });
              return { tag, props: props || {}, children };
            }
            export const Fragment = ({ children }) => ({ tag: 'div', props: {}, children });
            export function LineChart(props) {
              return { tag: 'div', props: { 'data-chart': 'react-line' }, children: [String(props?.title ?? 'LineChart')] };
            }
          \`)
        : makeBlobUrl(\`
            export function defineComponent(c) { return c; }
            export function ref(v) { return { value: v }; }
            export function openBlock() {}
            export function createElementBlock(tag, props, children) { return { tag, props: props || {}, children }; }
            export function createElementVNode(tag, props, children) { return { tag, props: props || {}, children }; }
            export function createTextVNode(text) { return String(text ?? ''); }
            export function toDisplayString(v) { return String(v ?? ''); }
            export const Fragment = 'div';
            export function createBlock(comp, props) { return typeof comp === 'function' ? comp(props || {}) : { tag: 'div', props: props || {}, children: [String(props?.title ?? '')] }; }
            export function createVNode(comp, props, children) {
              if (typeof comp === 'function') return comp(props || {});
              return { tag: comp, props: props || {}, children };
            }
            export function resolveComponent(name) { return name === 'LineChart' ? LineChart : 'div'; }
            export function unref(v) { return v && typeof v === 'object' && 'value' in v ? v.value : v; }
            export function normalizeClass(v) { return typeof v === 'string' ? v : ''; }
            export function withCtx(fn) { return fn; }
            export function LineChart(props) {
              return { tag: 'div', props: { 'data-chart': 'vue-line' }, children: [String(unref(props?.title) ?? 'LineChart')] };
            }
          \`);

      const entryMod = program.modules.find((m) => m.id === program.entry);
      if (!entryMod) throw new Error('Missing entry module');
      const rewritten = entryMod.code
        .replace(/from\\s+['"]react['"]/g, 'from ' + JSON.stringify(stubUrl))
        .replace(/from\\s+['"]vue['"]/g, 'from ' + JSON.stringify(stubUrl))
        .replace(/from\\s+['"]@company\\/charts-react(?:\\/line)?['"]/g, 'from ' + JSON.stringify(stubUrl))
        .replace(/from\\s+['"]@company\\/charts-vue(?:\\/line)?['"]/g, 'from ' + JSON.stringify(stubUrl));

      const modUrl = makeBlobUrl(rewritten);
      const loaded = await import(modUrl);
      const comp = loaded.default;
      const root = document.getElementById('root');

      function renderTree(node, scopeId) {
        if (node == null || typeof node === 'boolean') return '';
        if (typeof node === 'string' || typeof node === 'number') return String(node);
        if (Array.isArray(node)) return node.map((n) => renderTree(n, scopeId)).join('');
        const tag = typeof node.tag === 'string' ? node.tag : 'div';
        const attrs = [];
        if (scopeId) attrs.push(scopeId);
        if (node.props) {
          for (const [k, v] of Object.entries(node.props)) {
            if (k === 'class' || k === 'className') attrs.push('class="' + String(v) + '"');
            else if (k.startsWith('data-')) attrs.push(k + '="' + String(v) + '"');
          }
        }
        const inner = renderTree(node.children, scopeId);
        return '<' + tag + (attrs.length ? ' ' + attrs.join(' ') : '') + '>' + inner + '</' + tag + '>';
      }

      if (framework === 'react') {
        const tree = typeof comp === 'function' ? comp({}) : comp;
        root.innerHTML = renderTree(tree, '');
      } else {
        const setupState = typeof comp.setup === 'function' ? (comp.setup({}, { expose() {} }) || {}) : {};
        const ctx = new Proxy(setupState, {
          get(target, key) {
            const val = target[key];
            return val && typeof val === 'object' && 'value' in val ? val.value : val;
          },
        });
        const tree = typeof comp.render === 'function' ? comp.render(ctx, [], {}, setupState, {}, {}) : '';
        root.innerHTML = renderTree(tree, comp.__scopeId || '');
      }
      port.postMessage({ type: 'run-succeeded', requestId });
    }

    window.addEventListener('message', (event) => {
      if (connected || event.source !== window.parent) return;
      if (!event.data || event.data.type !== 'juz-connect' || typeof event.data.nonce !== 'string') return;
      if (!event.ports || event.ports.length !== 1) return;
      connected = true;
      port = event.ports[0];
      port.onmessage = async (msgEvent) => {
        const msg = msgEvent.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'run') {
          port.postMessage({ type: 'run-started', requestId: msg.requestId });
          try {
            await executeProgram(msg.requestId, msg.program);
          } catch (err) {
            port.postMessage({
              type: 'runtime-error',
              requestId: msg.requestId,
              message: err && err.message ? String(err.message) : String(err),
              stack: err && err.stack ? String(err.stack) : undefined,
            });
          }
        } else if (msg.type === 'reset') {
          document.getElementById('root').textContent = 'RUNNER_RESET';
        } else if (msg.type === 'dispose') {
          revokeOldBlobs();
        }
      };
      port.start();
      window.parent.postMessage({ type: 'juz-connect-ack', nonce: event.data.nonce }, '*');
      port.postMessage({ type: 'mounted' });
    });

    window.parent.postMessage({ type: 'juz-ready' }, '*');
  </script>
</body>
</html>`;
}

async function setupPlaygroundMocks(
  page: Page,
  options: {
    framework: 'react' | 'vue';
    isolation: 'domain' | 'ip-port';
    availability?: 'Ready' | 'DEPRECATED';
    reportSource?: 'local-automatic' | 'manual-upload';
    delayFirstRunMs?: number;
    beforeRunner?: () => Promise<void>;
  },
) {
  const { framework, isolation, availability = 'Ready', reportSource = 'local-automatic', delayFirstRunMs = 0 } = options;
  const base = releaseFixture(framework);
  const descriptor = playgroundDescriptor(framework, base.package.version, base.package.tarball.sha256);
  const release = {
    ...base,
    availability,
    reportSource,
    channel: reportSource === 'manual-upload' ? 'web' : 'cli',
    variant: {
      ...base.variant,
      codePlayground: descriptor,
    },
  };
  const host = isolation === 'domain' ? domainHostReact : ipHost;
  const grantUrl = `https://${host}/bootstrap?grant=${'g'.repeat(43)}`;

  await page.addInitScript((token) => {
    localStorage.setItem('zhinexus_gallery_auth', JSON.stringify({ token, subject: 'pg-tester', roles: ['read'], channel: 'web' }));
  }, bearer);

  await page.context().route('**/v1/auth/oidc/session', (route) =>
    route.fulfill({ status: 401, json: { code: 'UNAUTHENTICATED' } }),
  );
  await page.context().route('https://registry.npmjs.org/echarts/latest', (route) =>
    route.fulfill({ json: officialFixture() }),
  );
  await page.context().route('**/v1/me/components**', (route) =>
    route.fulfill({
      json: {
        items: [{
          componentId: 'line',
          variants: [{
            variantReleaseId: release.variantReleaseId,
            variantId: release.variant.variantId,
            framework,
            packageName: release.package.name,
            packageVersion: release.package.version,
          }],
        }],
        page: 1,
        pageSize: 100,
        total: 1,
      },
    }),
  );
  await page.context().route('**/v1/me/variant-releases/*/reports', (route) =>
    route.fulfill({ json: { variantReleaseId: release.variantReleaseId, reports: [] } }),
  );
  await page.context().route('**/v1/me/variant-releases/*/compatibility', (route) =>
    route.fulfill({ json: { variantReleaseId: release.variantReleaseId, items: [] } }),
  );
  await page.context().route('**/v1/variant-releases/*/artifacts**', (route) => {
    const url = route.request().url();
    const isSource = url.includes('playground%2F') || url.includes('playground/');
    return route.fulfill({
      body: isSource ? (framework === 'react' ? INITIAL_REACT_SOURCE : INITIAL_VUE_SOURCE) : '# Docs',
      contentType: 'text/plain; charset=utf-8',
    });
  });
  await page.context().route('**/v1/me/variant-releases/*/artifacts**', (route) => {
    const url = route.request().url();
    const isSource = url.includes('playground%2F') || url.includes('playground/');
    return route.fulfill({
      body: isSource ? (framework === 'react' ? INITIAL_REACT_SOURCE : INITIAL_VUE_SOURCE) : '# Docs',
      contentType: 'text/plain; charset=utf-8',
    });
  });
  await page.context().route('**/v1/variant-releases/*', (route) => {
    if (route.request().url().includes('/artifacts')) return route.fallback();
    return route.fulfill({ json: release });
  });
  await page.context().route('**/v1/me/variant-releases/*', (route) => {
    if (route.request().url().includes('/artifacts') || route.request().url().includes('/reports') || route.request().url().includes('/compatibility')) {
      return route.fallback();
    }
    return route.fulfill({ json: release });
  });
  await page.context().route('**/v1/preview-grants', (route) =>
    route.fulfill({
      json: {
        bootstrapUrl: grantUrl,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        mode: isolation,
      },
    }),
  );
  await page.context().route(`https://${host}/bootstrap?**`, async (route) => {
    await options.beforeRunner?.();
    return route.fulfill({
      body: buildTestRunnerHtml(framework, { delayFirstRunMs }),
      contentType: 'text/html; charset=utf-8',
    });
  });

  return { release, grantUrl };
}

async function replaceEditorContent(page: Page, nextCode: string) {
  const cmContent = page.locator('.cm-content');
  await cmContent.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(nextCode);
}

test('React TSX playground: detail entry, syntax highlight, error markers, compile failure preserves preview, and run updates preview', async ({ page }) => {
  await setupPlaygroundMocks(page, { framework: 'react', isolation: 'domain' });

  await page.goto(`${origin}/library/release-react`, { waitUntil: 'domcontentloaded' });
  const openBtn = page.getByTestId('open-online-playground-btn');
  await expect(openBtn).toBeVisible();

  const [pgPage] = await Promise.all([
    page.waitForEvent('popup'),
    openBtn.click(),
  ]);

  await pgPage.waitForURL(`${origin}/playground/release-react`);
  // Security: URL must never contain grant, token, or source
  expect(pgPage.url()).toBe(`${origin}/playground/release-react`);
  expect(pgPage.url()).not.toContain('grant=');
  expect(pgPage.url()).not.toContain(bearer);
  expect(await pgPage.evaluate(() => window.opener)).toBeNull();

  // Default TSX runs once automatically; subsequent edits still require Run.
  await expect(pgPage.getByTestId('playground-filename')).toHaveText('App.tsx');
  await expect(pgPage.getByTestId('playground-editor-host')).toHaveAttribute('data-language', 'tsx');
  await expect(pgPage.locator('.cm-content span').first()).toBeVisible();

  const iframe = pgPage.frameLocator('[data-testid="playground-preview-iframe"]');
  await expect(pgPage.getByTestId('playground-run-status')).toHaveText('已运行');
  await expect(iframe.locator('#root')).toContainText('React-V1-Initial');
  await expect(iframe.locator('#root')).toHaveAttribute('data-run-count', '1');

  // Introduce syntax error while editing -> diagnostics & red marker appear, preview stays UNCHANGED!
  const brokenCode = [
    `import { LineChart } from '@company/charts-react/line';`,
    `export default function App() {`,
    `  const broken = ;`,
    `  return <LineChart title="NeverRendered" />;`,
    `}`,
  ].join('\n');
  await replaceEditorContent(pgPage, brokenCode);
  await expect(pgPage.getByTestId('playground-diagnostics')).toContainText('App.tsx:3:');
  await expect(pgPage.locator('.cm-lintRange-error').first()).toBeVisible();
  await expect(iframe.locator('#root')).toContainText('React-V1-Initial');

  // Clicking Run on broken code fails compilation and STILL preserves previous successful preview
  await pgPage.getByTestId('playground-run-btn').click();
  await expect(pgPage.getByTestId('playground-run-status')).toContainText('编译失败');
  await expect(iframe.locator('#root')).toContainText('React-V1-Initial');

  // Fix code and click Run -> preview updates to V2
  const v2Code = INITIAL_REACT_SOURCE.replace('React-V1-Initial', 'React-V2-Updated');
  await replaceEditorContent(pgPage, v2Code);
  await expect(pgPage.getByTestId('playground-diag-summary')).toHaveText('无语法或模块错误');
  await expect(iframe.locator('#root')).toContainText('React-V1-Initial');
  await expect(iframe.locator('#root')).toHaveAttribute('data-run-count', '1');
  await pgPage.getByTestId('playground-run-btn').click();
  await expect(pgPage.getByTestId('playground-run-status')).toHaveText('已运行');
  await expect(iframe.locator('#root')).toContainText('React-V2-Updated');
  await expect(iframe.locator('#root')).toHaveAttribute('data-run-count', '2');
});

test('Vue SFC playground in IP-port opaque sandbox: highlights SFC, flags disallowed imports with original line, compiles and renders scoped style', async ({ page }) => {
  await setupPlaygroundMocks(page, { framework: 'vue', isolation: 'ip-port' });

  await page.goto(`${origin}/playground/release-vue`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('playground-filename')).toHaveText('App.vue');
  await expect(page.getByTestId('playground-editor-host')).toHaveAttribute('data-language', 'vue');

  const iframeEl = page.getByTestId('playground-preview-iframe');
  await expect(iframeEl).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(iframeEl).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(page.getByTestId('playground-run-status')).toHaveText('已运行');
  const frame = page.frameLocator('[data-testid="playground-preview-iframe"]');
  await expect(frame.locator('#root')).toContainText('Vue-V1-Initial');
  await expect(frame.locator('#root')).toHaveAttribute('data-run-count', '1');

  // Inject disallowed bare import in <script setup>
  const illegalVue = INITIAL_VUE_SOURCE.replace(
    `import { ref } from 'vue';`,
    `import { ref } from 'vue';\nimport evil from 'not-allowed-pkg';`,
  );
  await replaceEditorContent(page, illegalVue);
  await expect(page.getByTestId('playground-diagnostics')).toContainText('not-allowed-pkg');
  await expect(page.getByTestId('playground-diagnostics')).toContainText('App.vue:6:');
  await expect(frame.locator('#root')).toContainText('Vue-V1-Initial');
  await expect(frame.locator('#root')).toHaveAttribute('data-run-count', '1');

  // Reset restores frozen initial Vue SFC
  await page.getByTestId('playground-reset-btn').click();
  await expect(page.getByTestId('playground-diag-summary')).toHaveText('无语法或模块错误');
  await expect(frame.locator('#root')).toHaveText('RUNNER_RESET');
  await expect(frame.locator('#root')).toHaveAttribute('data-run-count', '1');

  // Run compiles Vue SFC + scoped CSS in real Worker and mounts into opaque sandbox iframe
  await page.getByTestId('playground-run-btn').click();
  await expect(page.getByTestId('playground-run-status')).toHaveText('已运行');
  await expect(frame.locator('#root')).toContainText('Vue-V1-Initial');
  await expect(frame.locator('#root')).toHaveAttribute('data-run-count', '2');
  await expect(frame.locator('.vue-demo')).toHaveCSS('border-top-color', 'rgb(130, 214, 187)');
});

test('handles sanitized runtime error, rapid stale runs, copy button, responsive mobile layout, and DEPRECATED downgrade', async ({ page }) => {
  await setupPlaygroundMocks(page, { framework: 'react', isolation: 'domain', delayFirstRunMs: 400 });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });

  await page.goto(`${origin}/playground/release-react`, { waitUntil: 'domcontentloaded' });
  // Initial automatic run is delayed; a newer manual run must win.
  const frame = page.frameLocator('[data-testid="playground-preview-iframe"]');
  await expect(frame.locator('#root')).toHaveAttribute('data-run-count', '1');
  const fastV2 = INITIAL_REACT_SOURCE.replace('React-V1-Initial', 'Fast-Run-Winner');
  await replaceEditorContent(page, fastV2);
  await page.getByTestId('playground-run-btn').click();
  await expect(frame.locator('#root')).toContainText('Fast-Run-Winner');
  await page.waitForTimeout(550);
  await expect(frame.locator('#root')).toContainText('Fast-Run-Winner');

  // Copy outputs full real-package single-file source without any Playground bridge code
  await page.getByTestId('playground-copy-btn').click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("from '@company/charts-react/line'");
  expect(copied).toContain('Fast-Run-Winner');
  expect(copied).not.toContain('juz-connect');

  // Runtime error is sanitized (Bearer token scrubbed) and displayed in alert banner
  const throwingCode = [
    `import { LineChart } from '@company/charts-react/line';`,
    `export default function App() {`,
    `  throw new Error('Crash with Bearer eyJhbGciOiJIUzI1NiJ9.secretpayload.sig');`,
    `  return <LineChart />;`,
    `}`,
  ].join('\n');
  await replaceEditorContent(page, throwingCode);
  await page.getByTestId('playground-run-btn').click();
  const errBanner = page.getByTestId('playground-runtime-error');
  await expect(errBanner).toBeVisible();
  await expect(errBanner).toContainText('Crash with Bearer [REDACTED]');
  await expect(errBanner).not.toContainText('secretpayload');

  // Responsive mobile layout stacks editor pane above preview pane
  await page.setViewportSize({ width: 390, height: 844 });
  const editorBox = await page.locator('.pg-pane--editor').boundingBox();
  const previewBox = await page.locator('.pg-pane--preview').boundingBox();
  expect(editorBox).not.toBeNull();
  expect(previewBox).not.toBeNull();
  expect(previewBox!.y).toBeGreaterThan(editorBox!.y + 100);
});

for (const manuallyRunBeforeReady of [false, true]) {
  test(`delayed sandbox keeps draft edits manual (run before ready: ${manuallyRunBeforeReady})`, async ({ page }) => {
    let releaseRunner!: () => void;
    const runnerGate = new Promise<void>((resolve) => { releaseRunner = resolve; });
    await setupPlaygroundMocks(page, { framework: 'react', isolation: 'domain', beforeRunner: () => runnerGate });
    try {
      await page.goto(`${origin}/playground/release-react`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('playground-editor-host')).toBeVisible();
      const draft = INITIAL_REACT_SOURCE.replace('React-V1-Initial', 'Edited-Before-Ready');
      await replaceEditorContent(page, draft);
      await expect(page.getByTestId('playground-dirty-indicator')).toContainText('草稿未运行');
      if (manuallyRunBeforeReady) await page.getByTestId('playground-run-btn').click();
      releaseRunner();

      const root = page.frameLocator('[data-testid="playground-preview-iframe"]').locator('#root');
      await expect(page.getByTestId('playground-run-status')).toHaveText('已运行');
      await expect(root).toContainText(manuallyRunBeforeReady ? 'Edited-Before-Ready' : 'React-V1-Initial');
      await expect(root).toHaveAttribute('data-run-count', '1');
      if (!manuallyRunBeforeReady) {
        await expect(page.getByTestId('playground-dirty-indicator')).toContainText('草稿未运行');
        await page.getByTestId('playground-run-btn').click();
        await expect(root).toContainText('Edited-Before-Ready');
        await expect(root).toHaveAttribute('data-run-count', '2');
      }
    } finally {
      releaseRunner();
    }
  });
}

for (const framework of ['react', 'vue'] as const) {
  test(`${framework} default run preserves errors in a draft edited before sandbox readiness`, async ({ page }) => {
    let releaseRunner!: () => void;
    const runnerGate = new Promise<void>((resolve) => { releaseRunner = resolve; });
    await setupPlaygroundMocks(page, {
      framework, isolation: framework === 'react' ? 'domain' : 'ip-port', beforeRunner: () => runnerGate,
    });
    try {
      await page.goto(`${origin}/playground/release-${framework}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('playground-editor-host')).toBeVisible();
      const broken = framework === 'react'
        ? `${INITIAL_REACT_SOURCE}\nconst broken = ;`
        : INITIAL_VUE_SOURCE.replace('</script>', 'const broken = ;\n</script>');
      await replaceEditorContent(page, broken);
      await expect(page.getByTestId('playground-diag-summary')).toContainText('1 个错误');
      releaseRunner();

      await expect(page.getByTestId('playground-run-status')).toHaveText('已运行');
      const root = page.frameLocator('[data-testid="playground-preview-iframe"]').locator('#root');
      await expect(root).toContainText(framework === 'react' ? 'React-V1-Initial' : 'Vue-V1-Initial');
      await expect(root).toHaveAttribute('data-run-count', '1');
      await expect(page.getByTestId('playground-diag-summary')).toContainText('1 个错误');
      await expect(page.locator('.cm-lintRange-error')).toBeVisible();
      await expect(page.getByTestId('playground-dirty-indicator')).toContainText('草稿未运行');
    } finally {
      releaseRunner();
    }
  });
}

test('downgrades DEPRECATED and manual-upload variants without showing online playground entry', async ({ page }) => {
  await setupPlaygroundMocks(page, {
    framework: 'react',
    isolation: 'domain',
    availability: 'DEPRECATED',
  });

  await page.goto(`${origin}/library/release-react`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('library-detail')).toBeVisible();
  await expect(page.getByTestId('open-online-playground-btn')).toHaveCount(0);

  await page.goto(`${origin}/playground/release-react`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('playground-unsupported')).toBeVisible();

  await page.context().unrouteAll({ behavior: 'ignoreErrors' });
  await setupPlaygroundMocks(page, {
    framework: 'react',
    isolation: 'domain',
    availability: 'Ready',
    reportSource: 'manual-upload',
  });

  await page.goto(`${origin}/library/release-react`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('library-detail')).toBeVisible();
  await expect(page.getByTestId('open-online-playground-btn')).toHaveCount(0);

  await page.goto(`${origin}/playground/release-react`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('playground-unsupported')).toBeVisible();
});
