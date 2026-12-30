import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../../packages/component-cli/src/cli.js';
import { validateReleaseBundle } from '../../packages/component-cli/src/contracts/bundle.js';
import { computeFileSha256 } from '../../packages/component-cli/src/local/digest.js';
import { executeReleaseCommand, loadReleaseSession } from '../../packages/component-cli/src/local/release.js';
import { makeFixture } from '../fixtures/releases/g1/factory.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { packPackage, resolvePnpmExecutable } from '../../packages/component-cli/src/local/pack.js';
const execute = promisify(execFile);

const roots: string[] = []; const servers: ReturnType<typeof createServer>[] = [];
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve())))); await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });
async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'project-publish-real-')); roots.push(root);
  await fs.cp(path.resolve('tests/consumers/project'), root, { recursive: true });
  await fs.mkdir(path.join(root, 'api')); await fs.mkdir(path.join(root, 'docs'));
  const variants = ['vue', 'react'].map(framework => ({ componentId: 'badge', framework, category: 'general', exportName: framework === 'vue' ? 'BadgeVue' : 'BadgeReact', exportPath: './' + framework, api: `api/${framework}.json`, docs: `docs/${framework}.md`, consumer: { templateDir: `consumers/${framework}`, adapter: 'vite', previewDir: 'dist', previewEntry: 'index.html' }, readiness: { selector: '#app', states: ['default'], width: 800, height: 400, renderer: 'canvas', theme: 'light' } }));
  for (const v of variants) {
    await fs.writeFile(path.join(root, v.api), JSON.stringify({ schemaVersion: 1, componentId: v.componentId, framework: v.framework, exportName: v.exportName, exportPath: v.exportPath, props: [], events: [], notes: ['Developer maintained generic component'] }));
    await fs.writeFile(path.join(root, v.docs), '# Developer maintained badge\n');
  }
  const config = { schemaVersion: 1, packageDir: 'component', build: { program: process.execPath, args: ['build.mjs'] }, dev: {}, variants };
  await fs.writeFile(path.join(root, 'component.config.json'), JSON.stringify(config));
  const uploaded = new Map<string, Buffer>(); let origin = ''; let categoriesEnabled = true; let uploadCreates = 0; let rejectUpload = false;
  const releaseKeys: string[] = [];
  const server = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/auth/oidc/session') res.end(JSON.stringify({ authenticated: true, subject: 'developer', roles: ['publisher'] }));
    else if (req.url === '/v1/publishing/options') res.end(JSON.stringify({ categories: categoriesEnabled ? [{ id: 'general', name: '通用', revision: '0', enabled: true }] : [], components: [{ componentId: 'badge', category: 'general' }], packages: ['@fixture/project-badge'] }));
    else if (req.url === '/v1/uploads') {
      const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const body = JSON.parse(Buffer.concat(chunks).toString()); uploadCreates++;
      if (rejectUpload) { res.writeHead(400).end('{}'); return; }
      res.end(JSON.stringify({ uploadSessionId: 'project-upload', files: body.files.map((file: { path: string }) => ({ path: file.path, uploadUrl: origin + '/objects/' + encodeURIComponent(file.path), expiresAt: new Date(Date.now() + 60_000).toISOString() })) }));
    } else if (req.method === 'PUT') {
      const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk)); uploaded.set(decodeURIComponent(req.url!.slice('/objects/'.length)), Buffer.concat(chunks)); res.end();
    } else if (req.url === '/v1/uploads/project-upload/complete') {
      const files = [...uploaded].map(([file, bytes]) => ({ path: file, sha256: '', bytes: bytes.length }));
      const { computeBufferSha256 } = await import('../../packages/component-cli/src/local/digest.js');
      for (const file of files) file.sha256 = computeBufferSha256(uploaded.get(file.path)!);
      res.end(JSON.stringify({ status: 'complete', verifiedFiles: files }));
    } else if (req.url === '/v1/releases') {
      for await (const _chunk of req) { /* consume the real request body */ }
      releaseKeys.push(String(req.headers['idempotency-key']));
      res.end(JSON.stringify({ jobId: 'project-job', state: 'VALIDATING' }));
    }
    else res.end(JSON.stringify({ state: 'READY', stage: 'READY', attempt: 0, missingArtifacts: [], pollAfterMs: 1 }));
  }); servers.push(server); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  return { root, config, origin, uploaded, releaseKeys, uploadCreates: () => uploadCreates, rejectUploads: (reject: boolean) => { rejectUpload = reject; }, disableCategory: () => { categoriesEnabled = false; } };
}
async function aliasFacadeEntry(root: string, includeOriginal: boolean) {
  await fs.writeFile(path.join(root, 'consumers/vue/substitute.mjs'), "import { h } from 'vue'; export const BadgeVue = { render() { return h('strong', 'Vue frozen badge'); } };\n");
  await fs.writeFile(path.join(root, 'consumers/vue/vite.config.js'), String.raw`import { fileURLToPath } from 'node:url';
export default {
  resolve: {
    "alias": [{
      "find": /^.*[\/]dist[\/]vue\.mjs$/,
      "replacement": fileURLToPath(new URL('./substitute.mjs', import.meta.url)).replace(/\\/g, '/')
    }]
  }
};
`);
  if (includeOriginal) await fs.appendFile(path.join(root, 'consumers/vue/main.js'), "\nimport * as unusedOriginal from '@fixture/project-badge/vue?original-probe'; console.log(unusedOriginal.BadgeVue);\n");
}
describe('project frozen consumer publication', () => {
  it.runIf(process.platform === 'win32')('installs juz-cli globally outside the workspace, packages locally and publishes with the saved account', async () => {
    const f = await fixture();
    const react = f.config.variants.find(variant => variant.framework === 'react')!;
    Object.assign(react, { sourceEntry: 'component/src/react.mjs', sourceFiles: ['src/react.mjs'] });
    await fs.writeFile(path.join(f.root, 'component.config.json'), JSON.stringify(f.config));
    const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'juz-installed-')); roots.push(temporary);
    const packedOutput = await execute(process.execPath, [path.resolve('packages/component-cli/scripts/pack-juz.mjs'), '--out', temporary], { timeout: 120_000, windowsHide: true });
    const packed = JSON.parse(packedOutput.stdout);
    expect(packed.packageName).toBe('juz-cli');
    const prefix = path.join(temporary, 'global');
    const npmCli = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
    await execute(process.execPath, [npmCli, 'install', '--global', '--prefix', prefix, '--ignore-scripts', '--no-audit', '--no-fund', packed.tarballPath], { timeout: 120_000, windowsHide: true });
    const installed = path.join(prefix, 'node_modules/juz-cli');
    const metadata = JSON.parse(await fs.readFile(path.join(installed, 'package.json'), 'utf8'));
    expect(metadata.name).toBe('juz-cli'); expect(metadata.dependencies['@company/component-cli']).toBeUndefined(); expect(metadata.dependencies['@company/contracts']).toBeUndefined();
    const env = { ...process.env, NODE_PATH: '', NODE_OPTIONS: '', PLATFORM_API_URL: '', ZHINEXUS_API_URL: '', PLATFORM_TOKEN: '', PLATFORM_API_TOKEN: '', ZHINEXUS_API_TOKEN: '', ZHINEXUS_TOKEN: '', ZHINEXUS_CREDENTIAL_FILE: path.join(temporary, 'login.local'), JUZ_TEST_SHIM: path.join(prefix, 'juz.ps1') };
    const options = { cwd: f.root, env, timeout: 180_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true };
    const shimVersion = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '& $env:JUZ_TEST_SHIM --version'], options);
    expect(shimVersion.stdout.trim()).toBe(metadata.version);
    const bin = path.join(installed, 'dist/bin.js');
    const cli = (args: string[], cwd = f.root) => execute(process.execPath, [bin, ...args], { ...options, cwd });
    const material = JSON.parse((await cli(['package'])).stdout);
    const reactSource = material.manifest.variants.find((variant: { framework: string }) => variant.framework === 'react').sourceBundle;
    expect(reactSource.path).toBe('sources/badge-react/bundle.json');
    expect(material.manifest.variants.find((variant: { framework: string }) => variant.framework === 'vue')).not.toHaveProperty('sourceBundle');
    expect(JSON.parse(await fs.readFile(path.join(material.bundleDir, reactSource.path), 'utf8'))).toEqual({
      schemaVersion: 1, variantId: 'badge-react', packageSha256: material.manifest.packages[0].tarball.sha256,
      entry: 'src/react.mjs', files: [{ path: 'src/react.mjs', content: await fs.readFile(path.join(f.root, 'component/src/react.mjs'), 'utf8') }],
    });
    expect(await fs.stat(material.archivePath).then(s => s.size)).toBeGreaterThan(0);
    expect(f.uploadCreates()).toBe(0);
    await cli(['login', '--api-url', f.origin, '--token', 'test-token']);
    expect(JSON.parse((await cli(['publish'])).stdout).state).toBe('READY');
    expect(JSON.parse((await cli(['publish'])).stdout).jobId).toBe('project-job');
    expect(f.uploadCreates()).toBe(1);
    expect(await fs.readFile(path.join(f.root, 'component/build-count'), 'utf8')).toBe('build\n');
    for (const ref of material.manifest.files) expect(f.uploaded.get(ref.path)).toEqual(await fs.readFile(path.join(material.bundleDir, ref.path)));
    const fresh = await fixture();
    await cli(['login', '--api-url', fresh.origin, '--token', 'test-token']);
    expect(JSON.parse((await cli(['publish'], fresh.root)).stdout).state).toBe('READY');
    expect(fresh.uploadCreates()).toBe(1);
    expect(await fs.readFile(path.join(fresh.root, 'component/build-count'), 'utf8')).toBe('build\n');
  }, 300_000);
  it('rejects partial implementation selection from a shared frozen package before consumer build, screenshots or upload', async () => {
    const { root, origin, uploadCreates } = await fixture(); const progress: string[] = [];
    const result = await runCli(['prepare-release', '--framework', 'react', '--bundle-dir', 'partial-bundle', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root, onProgress: message => progress.push(message) });
    expect(result.exitCode, result.stderr).toBe(1);
    expect(result.stderr).toContain('PACKAGE_IMPLEMENTATIONS_INCOMPLETE');
    expect(result.stderr).toContain('--framework all');
    expect(result.stderr).toContain('独立框架包');
    expect(progress.some(message => message.includes('静态预览与截图完成'))).toBe(false);
    expect(uploadCreates()).toBe(0);
    await expect(fs.stat(path.join(root, 'partial-bundle/screenshots'))).rejects.toThrow();
    await expect(fs.stat(path.join(root, 'partial-bundle/manifest.json'))).rejects.toThrow();
  }, 180_000);
  it.each(['--idempotency-key', '--key'])('honors %s on the first release of prepared materials and keeps the original session key on resume', async flag => {
    const { root, origin, rejectUploads, releaseKeys } = await fixture();
    const prepared = await runCli(['release', '--prepare-only', '--framework', 'all', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(prepared.exitCode, prepared.stderr).toBe(0);
    const { bundleDir } = JSON.parse(prepared.stdout);
    rejectUploads(true);
    const first = await runCli(['release', flag, 'review-explicit-key', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(first.exitCode).toBe(1);
    expect((await loadReleaseSession(bundleDir))?.idempotencyKey).toBe('review-explicit-key');
    rejectUploads(false);
    const resumed = await runCli(['release', flag, 'different-resume-key', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(resumed.exitCode, resumed.stderr).toBe(0);
    expect(releaseKeys).toEqual(['review-explicit-key']);
    expect((await loadReleaseSession(bundleDir))?.idempotencyKey).toBe('review-explicit-key');
    expect(await fs.readFile(path.join(root, 'component/build-count'), 'utf8')).toBe('build\n');
  }, 180_000);
  it('rejects a React preview declared as Vue even when the configured Vue API and export exist', async () => {
    const { root, origin } = await fixture();
    await fs.copyFile(path.join(root, 'consumers/react/main.js'), path.join(root, 'consumers/vue/main.js'));
    const result = await runCli(['prepare-release', '--framework', 'all', '--bundle-dir', 'rejected-bundle', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(result.exitCode, result.stderr).toBe(1);
    expect(result.stderr).toContain('PREVIEW_IMPLEMENTATION_UNUSED');
    await expect(fs.stat(path.join(root, 'rejected-bundle/manifest.json'))).rejects.toThrow();
    await expect(fs.stat(path.join(root, 'rejected-bundle/reports/badge-vue.json'))).rejects.toThrow();
  }, 180_000);
  it('rejects the actual quoted Vite alias resolving a frozen export to a consumer-external substitute', async () => {
    const { root, origin } = await fixture();
    const substitute = path.join(root, 'substitute.mjs').replace(/\\/g, '/');
    await fs.writeFile(substitute, "export const BadgeVue = { render() { return 'Vue frozen badge'; } };\n");
    await fs.writeFile(path.join(root, 'consumers/vue/vite.config.js'), `export default { resolve: { "alias": { "@fixture/project-badge/vue": ${JSON.stringify(substitute)} } } };\n`);
    const result = await runCli(['prepare-release', '--framework', 'all', '--bundle-dir', 'rejected-bundle', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(result.exitCode, result.stderr).toBe(1);
    expect(result.stderr).toContain('CONSUMER_SOURCE_LINK');
    await expect(fs.stat(path.join(root, 'rejected-bundle/manifest.json'))).rejects.toThrow();
    await expect(fs.stat(path.join(root, 'rejected-bundle/reports/badge-vue.json'))).rejects.toThrow();
  }, 180_000);
  it('rejects importing the selected export without rendering it even when developer readiness checks claim success', async () => {
    const { root, origin } = await fixture();
    await fs.writeFile(path.join(root, 'consumers/vue/main.js'), `import { BadgeVue } from '@fixture/project-badge/vue';\nconsole.log(BadgeVue); document.querySelector('#app').textContent = 'unrelated preview';\nwindow.__COMPONENT_EXAMPLE__ = { ready: Promise.resolve(), states: ['default'], async runState() {}, getChecks() { return [{ name: 'developer-render', status: 'passed' }]; } };\n`);
    const result = await runCli(['prepare-release', '--framework', 'all', '--bundle-dir', 'rejected-bundle', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(result.exitCode, result.stderr).toBe(1); expect(result.stderr).toContain('PREVIEW_IMPLEMENTATION_UNUSED');
    await expect(fs.stat(path.join(root, 'rejected-bundle/reports/badge-vue.json'))).rejects.toThrow();
  }, 180_000);
  it.each([
    ['vue', `import { BadgeVue } from '@fixture/project-badge/vue';
if (typeof BadgeVue === 'function') BadgeVue({});
else if (typeof BadgeVue.setup === 'function') BadgeVue.setup({}, { attrs: {}, slots: {}, emit() {}, expose() {} });
document.querySelector('#app').textContent = 'unrelated Vue preview';
window.__COMPONENT_EXAMPLE__ = { ready: Promise.resolve(), states: ['default'], async runState() {}, getChecks() { return [{ name: 'developer-render', status: 'passed' }]; } };
`],
    ['react', `import { BadgeReact } from '@fixture/project-badge/react';
try {
  if (typeof BadgeReact === 'function') BadgeReact({});
  else if (typeof BadgeReact.render === 'function') BadgeReact.render({}, null);
} catch {}
document.querySelector('#app').textContent = 'unrelated React preview';
window.__COMPONENT_EXAMPLE__ = { ready: Promise.resolve(), states: ['default'], async runState() {}, getChecks() { return [{ name: 'developer-render', status: 'passed' }]; } };
`],
  ])('rejects a manually invoked %s export that never enters the framework lifecycle', async (framework, source) => {
    const { root, origin } = await fixture();
    await fs.writeFile(path.join(root, `consumers/${framework}/main.js`), source);
    const result = await runCli(['prepare-release', '--framework', 'all', '--bundle-dir', 'rejected-bundle', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(result.exitCode, result.stderr).toBe(1);
    expect(result.stderr).toContain('PREVIEW_IMPLEMENTATION_UNUSED');
    await expect(fs.stat(path.join(root, `rejected-bundle/reports/badge-${framework}.json`))).rejects.toThrow();
    await expect(fs.stat(path.join(root, 'rejected-bundle/manifest.json'))).rejects.toThrow();
  }, 180_000);
  it.each([false, true])('rejects a second alias of the facade absolute installed entry even with an unrelated original-entry import (%s)', async includeOriginal => {
    const { root, origin } = await fixture();
    await aliasFacadeEntry(root, includeOriginal);
    const result = await runCli(['prepare-release', '--framework', 'all', '--bundle-dir', 'rejected-bundle', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(result.exitCode, result.stderr).toBe(1); expect(result.stderr).toContain('CONSUMER_SOURCE_LINK');
    await expect(fs.stat(path.join(root, 'rejected-bundle/manifest.json'))).rejects.toThrow();
    await expect(fs.stat(path.join(root, 'rejected-bundle/reports/badge-vue.json'))).rejects.toThrow();
  }, 180_000);
  it('preserves Vue setup expose and React memo forwardRef handles, props and events during actual rendering', async () => {
    const { root, origin } = await fixture();
    await fs.writeFile(path.join(root, 'component/src/vue.mjs'), `import { h } from 'vue';\nexport const BadgeVue = { props: ['label'], emits: ['selected'], setup(props, { emit, expose }) { expose({ ready: Promise.resolve() }); return () => h('button', { onClick: () => emit('selected', props.label) }, props.label); } };\n`);
    await fs.writeFile(path.join(root, 'consumers/vue/main.js'), `import { createApp, h, ref, nextTick } from 'vue'; import { BadgeVue } from '@fixture/project-badge/vue';\nconst instance = ref(); let selected; createApp({ render: () => h(BadgeVue, { ref: instance, label: 'Vue props', onSelected: value => { selected = value; } }) }).mount('#app');\nconst ready = nextTick().then(() => instance.value.ready); window.__COMPONENT_EXAMPLE__ = { ready, states: ['default'], async runState() { await ready; document.querySelector('button').click(); await nextTick(); }, getChecks() { return [{ name: 'vue-props-event-ref-ready', status: selected === 'Vue props' && document.querySelector('button').textContent === 'Vue props' ? 'passed' : 'failed' }]; } };\n`);
    await fs.writeFile(path.join(root, 'component/src/react.mjs'), `import { createElement, memo, forwardRef, useImperativeHandle } from 'react';\nexport const BadgeReact = memo(forwardRef(function Badge({ label, onSelected }, ref) { useImperativeHandle(ref, () => ({ ready: Promise.resolve() }), []); return createElement('button', { onClick: () => onSelected(label) }, label); }));\n`);
    await fs.writeFile(path.join(root, 'consumers/react/main.js'), `import { createElement, createRef } from 'react'; import { createRoot } from 'react-dom/client'; import { BadgeReact } from '@fixture/project-badge/react';\nconst instance = createRef(); let selected; createRoot(document.querySelector('#app')).render(createElement(BadgeReact, { ref: instance, label: 'React props', onSelected: value => { selected = value; } }));\nconst ready = (async () => { while (!instance.current) await new Promise(requestAnimationFrame); await instance.current.ready; })(); window.__COMPONENT_EXAMPLE__ = { ready, states: ['default'], async runState() { await ready; document.querySelector('button').click(); }, getChecks() { return [{ name: 'react-props-event-ref-ready', status: selected === 'React props' && document.querySelector('button').textContent === 'React props' ? 'passed' : 'failed' }]; } };\n`);
    const result = await runCli(['prepare-release', '--framework', 'all', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(result.exitCode, result.stderr).toBe(0);
    const material = JSON.parse(result.stdout);
    for (const variant of material.manifest.variants) {
      const report = JSON.parse(await fs.readFile(path.join(material.bundleDir, `reports/${variant.variantId}.json`), 'utf8'));
      expect(report.checks).toContainEqual({ name: 'frozen-export-render', status: 'passed' });
      expect(report.checks.every((check: { status: string }) => check.status === 'passed')).toBe(true);
    }
  }, 180_000);
  it('resumes the original upload plan after a real socket disconnect and sends every missing file before complete', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'project-publish-upload-')); roots.push(root);
    const fixture = makeFixture('cli');
    await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(fixture.manifest));
    for (const [relative, bytes] of fixture.files) { await fs.mkdir(path.dirname(path.join(root, relative)), { recursive: true }); await fs.writeFile(path.join(root, relative), bytes); }
    const uploaded = new Map<string, Buffer>(); let disconnected = false; let creates = 0; let complete = false; let origin = '';
    const server = createServer(async (req, res) => {
      if (req.method === 'PUT') {
        const relative = decodeURIComponent(req.url!.slice('/objects/'.length));
        if (!disconnected && uploaded.size === 1) { disconnected = true; req.socket.destroy(); return; }
        const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk)); uploaded.set(relative, Buffer.concat(chunks)); res.end(); return;
      }
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/uploads') { creates++; res.end(JSON.stringify({ uploadSessionId: 'original-upload', files: fixture.manifest.files.map(file => ({ path: file.path, uploadUrl: origin + '/objects/' + encodeURIComponent(file.path), expiresAt: new Date(Date.now() + 60_000).toISOString() })) })); }
      else if (req.url === '/v1/uploads/original-upload/complete') {
        complete = uploaded.size === fixture.files.size;
        if (!complete) { res.writeHead(400).end('{}'); return; }
        res.end(JSON.stringify({ status: 'complete', verifiedFiles: fixture.manifest.files }));
      } else if (req.url === '/v1/releases') {
        if (!complete) { res.writeHead(400).end('{}'); return; }
        res.end(JSON.stringify({ jobId: 'recovered-job', state: 'VALIDATING' }));
      } else res.end(JSON.stringify({ state: 'READY', stage: 'READY', attempt: 0, missingArtifacts: [], pollAfterMs: 1 }));
    }); servers.push(server); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
    const options = { bundleDir: root, apiUrl: origin, token: 'test-token', timeoutMs: 3000, pollIntervalMs: 1 };
    await expect(executeReleaseCommand(options)).rejects.toThrow();
    const before = await loadReleaseSession(root); expect(before?.uploadSessionId).toBe('original-upload');
    const result = await executeReleaseCommand(options);
    expect(result.ok).toBe(true); expect(result.session.idempotencyKey).toBe(before?.idempotencyKey); expect(creates).toBe(1); expect(complete).toBe(true);
    for (const [relative, bytes] of fixture.files) expect(uploaded.get(relative)).toEqual(Buffer.from(bytes));
  });
  it('fails closed for a legacy upload session without completion proof and preserves the frozen release identity', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'project-publish-legacy-upload-')); roots.push(root);
    const fixture = makeFixture('cli');
    await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(fixture.manifest));
    for (const [relative, bytes] of fixture.files) { await fs.mkdir(path.dirname(path.join(root, relative)), { recursive: true }); await fs.writeFile(path.join(root, relative), bytes); }
    const { saveReleaseSession } = await import('../../packages/component-cli/src/local/release.js');
    const { manifestDigest } = await import('../../packages/component-cli/src/contracts/digests.js');
    const digest = await manifestDigest(fixture.manifest);
    const originalBytes = new Map([...fixture.files].map(([relative, bytes]) => [relative, Buffer.from(bytes)]));
    const requests: string[] = [];
    const server = createServer((req, res) => {
      requests.push(`${req.method} ${req.url}`);
      res.setHeader('content-type', 'application/json');
      if (req.method === 'POST' && req.url === '/v1/uploads/legacy-original-upload/complete') res.writeHead(409).end(JSON.stringify({ code: 'UPLOAD_INCOMPLETE' }));
      else res.writeHead(500).end('{}');
    });
    servers.push(server); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
    await saveReleaseSession(root, { manifestDigest: digest, idempotencyKey: 'legacy-original-key', uploadSessionId: 'legacy-original-upload', updatedAt: '' });

    await expect(executeReleaseCommand({ bundleDir: root, apiUrl: origin, token: 'test-token' })).rejects.toThrow('UPLOAD_COMPLETION_UNPROVEN');

    expect(requests).toEqual(['POST /v1/uploads/legacy-original-upload/complete']);
    expect(await loadReleaseSession(root)).toMatchObject({ manifestDigest: digest, idempotencyKey: 'legacy-original-key', uploadSessionId: 'legacy-original-upload' });
    for (const [relative, bytes] of originalBytes) expect(await fs.readFile(path.join(root, relative))).toEqual(bytes);
  });
  it('proves completion on the original legacy upload session before submitting the release', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'project-publish-legacy-complete-')); roots.push(root);
    const fixture = makeFixture('cli');
    await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(fixture.manifest));
    for (const [relative, bytes] of fixture.files) { await fs.mkdir(path.dirname(path.join(root, relative)), { recursive: true }); await fs.writeFile(path.join(root, relative), bytes); }
    const { saveReleaseSession } = await import('../../packages/component-cli/src/local/release.js');
    const { manifestDigest } = await import('../../packages/component-cli/src/contracts/digests.js');
    const digest = await manifestDigest(fixture.manifest);
    const requests: string[] = [];
    let releaseUploadSessionId = '';
    let releaseKey = '';
    const server = createServer(async (req, res) => {
      requests.push(`${req.method} ${req.url}`);
      res.setHeader('content-type', 'application/json');
      if (req.method === 'POST' && req.url === '/v1/uploads/legacy-original-upload/complete') {
        for await (const _chunk of req) { /* consume request body */ }
        res.end(JSON.stringify({ status: 'complete', verifiedFiles: fixture.manifest.files }));
      } else if (req.method === 'POST' && req.url === '/v1/releases') {
        const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
        releaseUploadSessionId = JSON.parse(Buffer.concat(chunks).toString()).uploadSessionId;
        releaseKey = String(req.headers['idempotency-key']);
        res.end(JSON.stringify({ jobId: 'legacy-recovered-job', state: 'VALIDATING' }));
      } else if (req.method === 'GET' && req.url === '/v1/releases/legacy-recovered-job') {
        res.end(JSON.stringify({ state: 'READY', stage: 'READY', attempt: 0, missingArtifacts: [], pollAfterMs: 1 }));
      } else res.writeHead(500).end('{}');
    });
    servers.push(server); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
    await saveReleaseSession(root, { manifestDigest: digest, idempotencyKey: 'legacy-original-key', uploadSessionId: 'legacy-original-upload', updatedAt: '' });

    const result = await executeReleaseCommand({ bundleDir: root, apiUrl: origin, token: 'test-token', pollIntervalMs: 1 });

    expect(result.ok).toBe(true);
    expect(requests).toEqual([
      'POST /v1/uploads/legacy-original-upload/complete',
      'POST /v1/releases',
      'GET /v1/releases/legacy-recovered-job',
    ]);
    expect(releaseUploadSessionId).toBe('legacy-original-upload');
    expect(releaseKey).toBe('legacy-original-key');
    expect(await loadReleaseSession(root)).toMatchObject({ manifestDigest: digest, idempotencyKey: 'legacy-original-key', uploadSessionId: 'legacy-original-upload', uploadComplete: true, jobId: 'legacy-recovered-job' });
  });
  it('continues polling an existing release job from a legacy session without requiring upload proof', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'project-publish-legacy-job-')); roots.push(root);
    const fixture = makeFixture('cli');
    await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(fixture.manifest));
    for (const [relative, bytes] of fixture.files) { await fs.mkdir(path.dirname(path.join(root, relative)), { recursive: true }); await fs.writeFile(path.join(root, relative), bytes); }
    const { saveReleaseSession } = await import('../../packages/component-cli/src/local/release.js');
    const { manifestDigest } = await import('../../packages/component-cli/src/contracts/digests.js');
    const requests: string[] = [];
    const server = createServer((req, res) => {
      requests.push(`${req.method} ${req.url}`);
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET' && req.url === '/v1/releases/legacy-job') res.end(JSON.stringify({ state: 'READY', stage: 'READY', attempt: 0, missingArtifacts: [], pollAfterMs: 1 }));
      else res.writeHead(500).end('{}');
    });
    servers.push(server); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
    await saveReleaseSession(root, { manifestDigest: await manifestDigest(fixture.manifest), idempotencyKey: 'legacy-job-key', uploadSessionId: 'legacy-upload', jobId: 'legacy-job', state: 'VALIDATING', updatedAt: '' });

    const result = await executeReleaseCommand({ bundleDir: root, apiUrl: origin, token: 'test-token', pollIntervalMs: 1 });

    expect(result.ok).toBe(true);
    expect(result.jobId).toBe('legacy-job');
    expect(requests).toEqual(['GET /v1/releases/legacy-job']);
  });
  it('records the installed chart dependency combination for each tested framework', async () => {
    const { root, origin } = await fixture();
    const pkgPath = path.join(root, 'component/package.json');
    const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8'));
    pkg.dependencies = { echarts: '6.1.0' };
    await fs.writeFile(pkgPath, JSON.stringify(pkg));
    for (const framework of ['vue', 'react']) {
      const source = path.join(root, `component/src/${framework}.mjs`);
      const code = await fs.readFile(source, 'utf8');
      await fs.writeFile(source, "import { version } from 'echarts/core';\n" + code.replace("'badge' }", "'badge', 'data-echarts': version }"));
      const entry = path.join(root, `consumers/${framework}/main.js`);
      await fs.writeFile(entry, (await fs.readFile(entry, 'utf8')).replace("status: document.querySelector", "status: document.querySelector('[data-echarts]')?.dataset.echarts === '6.1.0' && document.querySelector"));
    }
    const result = await runCli(['prepare-release', '--framework', 'all', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(result.exitCode, result.stderr).toBe(0);
    const { manifest, bundleDir } = JSON.parse(result.stdout);
    for (const variant of manifest.variants) {
      const report = JSON.parse(await fs.readFile(path.join(bundleDir, `reports/${variant.variantId}.json`), 'utf8'));
      expect(variant.compatibility).toEqual([{
        framework: variant.framework, frameworkVersion: variant.framework === 'react' ? '19.3.1' : '3.5.45',
        ...(variant.framework === 'react' ? { reactDomVersion: '19.3.1' } : {}), echartsVersion: '6.1.0',
        status: 'passed', reportId: report.id, verifiedAt: report.createdAt,
      }]);
      expect(report.environment.echartsVersion).toBe('6.1.0');
      expect(report.packageSha256).toBe(manifest.packages[0].tarball.sha256);
    }
  }, 180_000);
  it('builds and packs once, installs that tarball outside the project and captures both static framework previews with honest reports', async () => {
    const { root, origin, uploaded, uploadCreates, disableCategory } = await fixture(); const progress: string[] = [];
    const result = await runCli(['prepare-release', '--framework', 'all', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root, onProgress: message => progress.push(message) });
    expect(result.exitCode, result.stderr).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.manifest.variants).toHaveLength(2); expect(output.manifest.packages).toHaveLength(1);
    expect(await fs.readFile(path.join(root, 'component/build-count'), 'utf8')).toBe('build\n');
    const files = new Map<string, Uint8Array>();
    for (const file of output.manifest.files) files.set(file.path, await fs.readFile(path.join(output.bundleDir, file.path)));
    const checked = await validateReleaseBundle(output.manifest, files); expect(checked.ok, JSON.stringify(checked)).toBe(true);
    const pkg = output.manifest.packages[0];
    expect(await computeFileSha256(path.join(output.bundleDir, pkg.tarball.path))).toBe(pkg.tarball.sha256);
    for (const variant of output.manifest.variants) {
      expect(variant.category).toBe('general'); expect(variant.compatibility).toEqual([]);
      expect(variant.screenshots).toHaveLength(1); expect(variant.screenshots[0].framework).toBe(variant.framework);
      expect(variant.screenshots[0].packageSha256).toBe(pkg.tarball.sha256);
      const report = JSON.parse(Buffer.from(files.get(`reports/${variant.variantId}.json`)!).toString());
      expect(report.environment.echartsVersion).toBeUndefined();
      expect(report.environment.frameworkVersion).toBe(variant.framework === 'vue' ? '3.5.45' : '19.3.1');
      expect(report.environment.browserRevision).toMatch(/^@[a-f0-9]+$/i);
      expect(report.checks.every((check: { status: string }) => check.status === 'passed')).toBe(true);
      expect(Buffer.from(files.get(variant.examples[0].previewEntry)! ).toString()).toContain('assets/');
      expect(Buffer.from(files.get(variant.screenshots[0].image.path)!).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    }
    expect(progress.some(message => message.includes('--ignore-scripts'))).toBe(true);
    expect(progress.some(message => message.includes('tarball'))).toBe(true);
    disableCategory();
    const release = await runCli(['release', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(release.exitCode, release.stderr).toBe(0); expect(JSON.parse(release.stdout).state).toBe('READY');
    const again = await runCli(['release', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(again.exitCode, again.stderr).toBe(0); expect(JSON.parse(again.stdout).jobId).toBe('project-job');
    expect(uploadCreates()).toBe(1); expect(await fs.readFile(path.join(root, 'component/build-count'), 'utf8')).toBe('build\n');
    expect(uploaded.get(pkg.tarball.path)).toEqual(files.get(pkg.tarball.path));
    const configPath = path.join(root, 'component.config.json'); const originalConfig = await fs.readFile(configPath, 'utf8');
    const modifiedConfig = JSON.parse(originalConfig); modifiedConfig.variants[0].readiness.width = 900; await fs.writeFile(configPath, JSON.stringify(modifiedConfig));
    const changedConfig = await runCli(['release', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(changedConfig.exitCode).toBe(1); expect(changedConfig.stderr).toContain('CONFIG_CHANGED');
    await fs.writeFile(configPath, originalConfig);
    await fs.appendFile(path.join(output.bundleDir, pkg.tarball.path), 'tamper');
    const tampered = await runCli(['release', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root });
    expect(tampered.exitCode).toBe(1); expect(tampered.stderr).toContain('DIGEST_MISMATCH'); expect(uploadCreates()).toBe(1);
  }, 180_000);
  it('rejects workspace/source-link consumer dependencies before package build', async () => {
    const { root, origin } = await fixture();
    const consumerPath = path.join(root, 'consumers/vue/package.json');
    const pkg = JSON.parse(await fs.readFile(consumerPath, 'utf8')); pkg.dependencies.vue = 'workspace:*'; await fs.writeFile(consumerPath, JSON.stringify(pkg));
    const result = await runCli(['prepare-release', '--project', root, '--framework', 'all', '--api-url', origin, '--token', 'test-token'], '0.0.27');
    expect(result.exitCode).toBe(1); expect(result.stderr).toContain('CONSUMER_SOURCE_LINK');
    await expect(fs.stat(path.join(root, 'component/build-count'))).rejects.toThrow();
  });
  it('runs a separately packed and installed CLI bin outside the workspace through doctor, preparation and release', async () => {
    const { root, origin, uploaded, uploadCreates } = await fixture();
    const cliRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'project-publish-cli-installed-')); roots.push(cliRoot);
    const packed = await packPackage({ packageDir: path.resolve('packages/component-cli'), outputDir: path.join(cliRoot, 'freeze') });
    const installRoot = path.join(cliRoot, 'installed'); await fs.mkdir(installRoot);
    await fs.writeFile(path.join(installRoot, 'package.json'), JSON.stringify({ name: 'independent-cli-install', version: '1.0.0', private: true, type: 'module', dependencies: { '@company/component-cli': 'file:' + packed.tarballPath.replace(/\\/g, '/') } }));
    await execute(resolvePnpmExecutable(), ['install', '--ignore-scripts'], { cwd: installRoot, timeout: 120_000, windowsHide: true, env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' } });
    const installedRoot = await fs.realpath(path.join(installRoot, 'node_modules/@company/component-cli'));
    expect(path.relative(installRoot, installedRoot).startsWith('..')).toBe(false);
    const installedPkg = JSON.parse(await fs.readFile(path.join(installedRoot, 'package.json'), 'utf8'));
    expect(installedPkg.dependencies['@company/contracts']).toBeUndefined();
    const bin = path.join(installedRoot, 'dist/bin.js');
    const options = { cwd: root, timeout: 180_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true, env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' } };
    const configPath = path.join(root, 'component.config.json'); const originalConfig = await fs.readFile(configPath, 'utf8'); await fs.rm(configPath);
    const initialized = await execute(process.execPath, [bin, 'init', '--package', 'component', '--component', 'badge', '--export', 'BadgeVue', '--framework', 'vue', '--category', 'general'], options);
    expect(JSON.parse(initialized.stdout).configPath).toBe(configPath);
    const starter = await fs.readFile(configPath, 'utf8');
    await expect(execute(process.execPath, [bin, 'init', '--package', 'component', '--component', 'badge', '--export', 'BadgeVue', '--framework', 'vue', '--category', 'general'], options)).rejects.toMatchObject({ code: 1 });
    expect(await fs.readFile(configPath, 'utf8')).toBe(starter);
    const configured = JSON.parse(originalConfig); configured.dev.react = { program: process.execPath, args: ['-e', "require('fs').writeFileSync('dev-count','dev')"] }; await fs.writeFile(configPath, JSON.stringify(configured));
    const developed = await execute(process.execPath, [bin, 'dev', '--script', '--framework', 'react'], options); expect(JSON.parse(developed.stdout).developed).toBe(true); expect(await fs.readFile(path.join(root, 'component/dev-count'), 'utf8')).toBe('dev');
    const doctor = await execute(process.execPath, [bin, 'doctor', '--framework', 'all', '--api-url', origin, '--token', 'test-token'], options);
    expect(JSON.parse(doctor.stdout).ok).toBe(true);
    const prepared = await execute(process.execPath, [bin, 'prepare-release', '--framework', 'all', '--api-url', origin, '--token', 'test-token'], options);
    const material = JSON.parse(prepared.stdout);
    expect(material.manifest.variants).toHaveLength(2); expect(prepared.stderr).toContain('--ignore-scripts'); expect(prepared.stderr).toContain('静态预览与截图完成');
    const release = await execute(process.execPath, [bin, 'release', '--api-url', origin, '--token', 'test-token'], options);
    expect(JSON.parse(release.stdout).state).toBe('READY'); expect(release.stderr).toContain('复用原上传计划');
    const resume = await execute(process.execPath, [bin, 'release', '--api-url', origin, '--token', 'test-token'], options);
    expect(JSON.parse(resume.stdout).jobId).toBe('project-job'); expect(uploadCreates()).toBe(1);
    expect(await fs.readFile(path.join(root, 'component/build-count'), 'utf8')).toBe('build\n');
    expect(await computeFileSha256(packed.tarballPath)).toBe(packed.sha256);
    const packageRef = material.manifest.packages[0];
    expect(await computeFileSha256(path.join(material.bundleDir, packageRef.tarball.path))).toBe(packageRef.tarball.sha256);
    expect(uploaded.get(packageRef.tarball.path)).toEqual(await fs.readFile(path.join(material.bundleDir, packageRef.tarball.path)));
    const rejected = await fixture(); await aliasFacadeEntry(rejected.root, true);
    await expect(execute(process.execPath, [bin, 'prepare-release', '--framework', 'all', '--bundle-dir', 'rejected-bundle', '--api-url', rejected.origin, '--token', 'test-token'], { ...options, cwd: rejected.root })).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('CONSUMER_SOURCE_LINK') });
    await expect(fs.stat(path.join(rejected.root, 'rejected-bundle/reports/badge-vue.json'))).rejects.toThrow();
    const evidence = { evidence: 'INDEPENDENT_CLI_REAL_INSTALL', cliVersion: installedPkg.version, cliTarballSha256: packed.sha256, cliTarballPath: packed.tarballPath, installedRoot, commands: ['init', 'dev', 'doctor', 'prepare-release', 'release', 'release (resume)', 'prepare-release (absolute entry alias rejected)'], componentTarballSha256: packageRef.tarball.sha256, frameworkVariants: material.manifest.variants.map((variant: { framework: string }) => variant.framework), buildCount: 1, uploadCreates: uploadCreates(), state: JSON.parse(release.stdout).state, retainedArtifacts: '' };
    if (process.env.PROJECT_CLI_EVIDENCE) {
      const retained = path.join(path.dirname(process.env.PROJECT_CLI_EVIDENCE), 'task-2-artifacts');
      await fs.mkdir(path.join(retained, 'cli'), { recursive: true }); await fs.copyFile(packed.tarballPath, path.join(retained, 'cli', packed.tarballName));
      for (const ref of material.manifest.files) { const target = path.join(retained, 'component-bundle', ref.path); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.copyFile(path.join(material.bundleDir, ref.path), target); }
      await fs.writeFile(path.join(retained, 'component-bundle', 'manifest.json'), JSON.stringify(material.manifest, null, 2) + '\n');
      evidence.retainedArtifacts = retained;
      await fs.writeFile(path.join(path.dirname(process.env.PROJECT_CLI_EVIDENCE), 'task-2-provenance-build.log'), prepared.stderr);
      await fs.writeFile(process.env.PROJECT_CLI_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n');
    }
  }, 240_000);
  it('fails closed when renewal of an expired original upload URL is refused and retains frozen bytes', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'project-publish-expired-')); roots.push(root);
    const fixture = makeFixture('cli');
    await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(fixture.manifest));
    for (const [relative, bytes] of fixture.files) { await fs.mkdir(path.dirname(path.join(root, relative)), { recursive: true }); await fs.writeFile(path.join(root, relative), bytes); }
    const { saveReleaseSession } = await import('../../packages/component-cli/src/local/release.js');
    const { manifestDigest } = await import('../../packages/component-cli/src/contracts/digests.js');
    let puts = 0; const requests: string[] = [];
    const server = createServer((req, res) => { if (req.method === 'PUT') puts++; requests.push(`${req.method} ${req.url}`); res.writeHead(403).end('expired'); }); servers.push(server); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
    const uploadPlan = { uploadSessionId: 'expired-original', files: fixture.manifest.files.map(file => ({ path: file.path, uploadUrl: origin + '/objects/' + encodeURIComponent(file.path), expiresAt: '2026-11-23T00:00:00.000Z' })) };
    await saveReleaseSession(root, { manifestDigest: await manifestDigest(fixture.manifest), idempotencyKey: 'original-expired-key', uploadSessionId: 'expired-original', uploadPlan, uploadedFiles: [], uploadComplete: false, updatedAt: '' });
    await expect(executeReleaseCommand({ bundleDir: root, apiUrl: origin, token: 'test-token' })).rejects.toThrow('UPLOAD_REFRESH_FAILED');
    expect(requests).toEqual(['POST /v1/uploads/expired-original/refresh']);
    expect(puts).toBe(0); expect((await loadReleaseSession(root))?.idempotencyKey).toBe('original-expired-key');
    for (const [relative, bytes] of fixture.files) expect(await fs.readFile(path.join(root, relative))).toEqual(Buffer.from(bytes));
  });
  it('rejects source aliases and missing named exports rather than capturing a substitute implementation', async () => {
    const { root, config, origin } = await fixture();
    await fs.writeFile(path.join(root, 'consumers/vue/vite.config.js'), "export default { resolve: { alias: { '@fixture/project-badge/vue': '../../../component/src/vue.mjs' } } };");
    const args = ['prepare-release', '--project', root, '--framework', 'all', '--api-url', origin, '--token', 'test-token'];
    const linked = await runCli(args, '0.0.27'); expect(linked.exitCode).toBe(1); expect(linked.stderr).toContain('CONSUMER_SOURCE_LINK');
    await fs.rm(path.join(root, 'consumers/vue/vite.config.js'));
    config.variants[0]!.exportName = 'MissingVueExport';
    const apiPath = path.join(root, 'api/vue.json'); const api = JSON.parse(await fs.readFile(apiPath, 'utf8')); api.exportName = 'MissingVueExport'; await fs.writeFile(apiPath, JSON.stringify(api));
    await fs.writeFile(path.join(root, 'component.config.json'), JSON.stringify(config));
    const missing = await runCli(args, '0.0.27'); expect(missing.exitCode).toBe(1); expect(missing.stderr).toContain('EXPORT_MISSING');
  }, 180_000);
  it('prepares a new package version in a new bundle and preserves the previously frozen materials', async () => {
    const { root, origin } = await fixture();
    const args = ['prepare-release', '--framework', 'all', '--api-url', origin, '--token', 'test-token'];
    const first = await runCli(args, '0.0.27', { cwd: root }); expect(first.exitCode, first.stderr).toBe(0);
    const previous = JSON.parse(first.stdout); const previousPackage = previous.manifest.packages[0];
    const pkgPath = path.join(root, 'component/package.json'); const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8')); pkg.version = '0.1.1'; await fs.writeFile(pkgPath, JSON.stringify(pkg));
    const next = await runCli(['release', '--prepare-only', '--framework', 'all', '--api-url', origin, '--token', 'test-token'], '0.0.27', { cwd: root }); expect(next.exitCode, next.stderr).toBe(0);
    const nextMaterial = JSON.parse(next.stdout); expect(nextMaterial.bundleDir).not.toBe(previous.bundleDir); expect(nextMaterial.manifest.packages[0].version).toBe('0.1.1');
    expect(await computeFileSha256(path.join(previous.bundleDir, previousPackage.tarball.path))).toBe(previousPackage.tarball.sha256);
    expect(await fs.readFile(path.join(root, 'component/build-count'), 'utf8')).toBe('build\nbuild\n');
    const pointer = JSON.parse(await fs.readFile(path.join(root, '.component-release.json'), 'utf8')); expect(pointer.packageVersion).toBe('0.1.1');
  }, 180_000);
});
