/** Real transport/storage recovery; synthetic component bytes are not browser evidence. */
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getCACertificates } from 'node:tls';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { expect, it, vi } from 'vitest';
import { runCli as sourceCli } from '../../packages/component-cli/src/cli.js';
import { savePlatformCredential } from '../../packages/component-cli/src/local/credentials.js';
import { createValidBundle, packageBytes, replaceBundleArtifact } from '../fixtures/t05-artifacts.js';
import { platformHarness, grant } from './http-support.js';
import { realRegistry } from './t06-support.js';
import { ReleaseWorker } from '../../apps/api/dist/releases/worker.js';

it('resumes a real CLI 11 MiB upload after restart and URL expiry, including the saved CA transport', async () => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'juz-real-multipart-'));
  const h = await platformHarness();
  let intercept: ReturnType<typeof vi.spyOn> | undefined;
  let stopped = false, work: Promise<void> | undefined;
  try {
    let runCli = sourceCli;
    const installed = Boolean(process.env.JUZ_TEST_TARBALL);
    if (process.env.JUZ_TEST_TARBALL) {
      const archive = path.resolve(process.env.JUZ_TEST_TARBALL), prefix = path.join(root, 'installed');
      const npm = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
      await promisify(execFile)(process.execPath, [npm, 'install', '--prefix', prefix, '--ignore-scripts', '--no-audit', '--no-fund', archive], { windowsHide: true, timeout: 120_000 });
      const bin = path.join(prefix, 'node_modules/juz-cli/dist/bin.js'), fault = path.join(root, 'interrupt-upload.mjs');
      await fs.writeFile(fault, "const original = globalThis.fetch; let failed = false; globalThis.fetch = (input, init) => { if (process.env.JUZ_TEST_BREAK_PART === '1' && !failed && init?.method === 'PUT' && new URL(String(input)).searchParams.get('partNumber') === '2') { failed = true; return Promise.resolve(new Response('temporary outage', {status: 503})); } return original(input, init); };\n");
      let attempt = 0;
      // Separate processes release Windows native Vite bindings before removing the installation.
      runCli = async args => {
        try {
          const output = await promisify(execFile)(process.execPath, ['--import', pathToFileURL(fault).href, bin, ...args], { cwd: root, env: { ...process.env, JUZ_TEST_BREAK_PART: String(++attempt === 1 ? 1 : 0) }, windowsHide: true, timeout: 120_000, maxBuffer: 4 * 1024 ** 2 });
          return { exitCode: 0, stdout: output.stdout, stderr: output.stderr };
        } catch (error) {
          const result = error as { code?: number; stdout?: string; stderr?: string };
          return { exitCode: Number(result.code) || 1, stdout: result.stdout ?? '', stderr: result.stderr ?? String(error) };
        }
      };
    }
    const credentialFile = path.join(root, 'login.local');
    vi.stubEnv('ZHINEXUS_CREDENTIAL_FILE', credentialFile);
    for (const key of ['PLATFORM_API_URL', 'ZHINEXUS_API_URL', 'PLATFORM_TOKEN', 'PLATFORM_API_TOKEN', 'ZHINEXUS_API_TOKEN', 'ZHINEXUS_TOKEN']) vi.stubEnv(key, '');
    const fixture = await createValidBundle('cli');
    for (const [index, pkg] of fixture.manifest.packages.entries()) {
      const before = pkg.name; pkg.name = '@company/t06-cli-' + randomUUID() + '-' + index;
      for (const variant of fixture.manifest.variants) if (variant.packageName === before) variant.packageName = pkg.name;
      replaceBundleArtifact(fixture, pkg.tarball.path, await packageBytes(fixture, index));
    }
    for (const variant of fixture.manifest.variants) replaceBundleArtifact(fixture, variant.api.path, Buffer.from(JSON.stringify({ schemaVersion: 1, componentId: variant.componentId, framework: variant.framework, exportName: variant.exportName, exportPath: variant.exportPath, props: [], events: [], notes: ['Synthetic transport fixture'] })));
    const largePath = 'preview/line-vue/large.js', large = Buffer.from('/*' + 'x'.repeat(11 * 1024 ** 2 - 4) + '*/');
    const sha256 = createHash('sha256').update(large).digest('hex'), ref = { path: largePath, bytes: large.length, sha256 };
    fixture.files.set(largePath, large); fixture.manifest.files.push(ref); fixture.manifest.variants[0]!.examples[0]!.previewFiles.push(ref);
    const bundleDir = path.join(root, 'bundle'); await fs.mkdir(bundleDir);
    for (const [relative, bytes] of fixture.files) { await fs.mkdir(path.dirname(path.join(bundleDir, relative)), { recursive: true }); await fs.writeFile(path.join(bundleDir, relative), bytes); }
    await fs.writeFile(path.join(bundleDir, 'manifest.json'), JSON.stringify(fixture.manifest));
    await fs.mkdir(path.join(root, 'component'));
    await fs.writeFile(path.join(root, 'component/package.json'), JSON.stringify({ name: fixture.manifest.packages[0]!.name, version: '0.0.1' }));
    await fs.writeFile(path.join(root, 'component.config.json'), JSON.stringify({ schemaVersion: 1, packageDir: 'component', build: { program: process.execPath, args: ['--eval', 'throw new Error("Frozen recovery must not build")'] }, dev: {}, variants: fixture.manifest.variants.map(variant => ({ componentId: variant.componentId, framework: variant.framework, category: 'chart', exportName: variant.exportName, exportPath: variant.exportPath, api: variant.api.path, docs: variant.docs.path, consumer: { adapter: 'vite', templateDir: 'consumer', previewDir: 'dist', previewEntry: 'index.html' }, readiness: { selector: '#app', states: ['default'], width: 800, height: 600, renderer: 'canvas', theme: 'light' } })) }));
    await grant(h);
    for (const pkg of fixture.manifest.packages) await h.db.query("INSERT INTO package_permissions(subject,package_name) VALUES ('alice',$1)", [pkg.name]);
    const token = await h.token('alice', ['publisher'], 'cli', '2h');
    const registry = await realRegistry();
    const originalFetch = globalThis.fetch, transmitted: number[] = []; let fail = true;
    intercept = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      if (init?.method === 'PUT' && url.searchParams.has('partNumber')) {
        const part = Number(url.searchParams.get('partNumber'));
        expect(new Headers(init.headers).has('authorization')).toBe(false);
        if (fail && part === 2) { fail = false; return new Response('temporary outage', { status: 503 }); }
        transmitted.push(part);
      }
      return originalFetch(input, init);
    });
    const publish = () => runCli(['publish', '--bundle-dir', 'bundle', '--api-url', h.origin(), '--token', token], '0.1.6', { cwd: root });
    const interrupted = await publish();
    expect(interrupted.exitCode).toBe(1); expect(interrupted.stderr).toContain('FILE_UPLOAD_FAILED');
    const sessionPath = path.join(bundleDir, '.release-session.json'), before = JSON.parse(await fs.readFile(sessionPath, 'utf8'));
    expect(before.uploadedParts).toEqual([{ path: largePath, partNumber: 1, etag: expect.any(String) }]);
    if (!installed) expect(transmitted).toEqual([1]);
    const uploadId = before.uploadPlan.files.find((file: {path: string}) => file.path === largePath).multipart.uploadId;
    for (const file of before.uploadPlan.files) { file.expiresAt = '2020-01-01T00:00:00.000Z'; for (const part of file.multipart?.parts ?? []) part.expiresAt = file.expiresAt; }
    await fs.writeFile(sessionPath, JSON.stringify(before));
    intercept.mockRestore(); intercept = undefined;
    await h.restart();
    // HTTP MinIO still exercises the native saved-CA transport (including Content-Length).
    // Actual private HTTPS verification and hostname rejection live in cli-ca-continuity.test.ts.
    await savePlatformCredential(h.origin(), token, credentialFile, getCACertificates('default')[0]!);
    const worker = new ReleaseWorker(h.db, h.store, registry);
    work = (async () => { while (!stopped) { const jobs = await h.db.query('SELECT id FROM release_jobs'); if (jobs.rows[0]) { await worker.runOnce(jobs.rows[0].id); return; } await delay(50); } })();
    const resumed = await publish();
    expect(resumed.exitCode, resumed.stderr).toBe(0); expect(JSON.parse(resumed.stdout).state).toBe('READY');
    await work;
    const after = JSON.parse(await fs.readFile(sessionPath, 'utf8'));
    expect(after.uploadSessionId).toBe(before.uploadSessionId); expect(after.idempotencyKey).toBe(before.idempotencyKey); expect(after.manifestDigest).toBe(before.manifestDigest);
    expect((await h.db.query('SELECT count(*) FROM upload_sessions')).rows[0]!.count).toBe('1');
    expect((await h.db.query("SELECT count(*) FROM audit_events WHERE event='UPLOAD_URLS_REFRESHED'")).rows[0]!.count).toBe('1');
    const file = (await h.db.query('SELECT frozen_key,multipart_id FROM upload_files WHERE session_id=$1 AND path=$2', [after.uploadSessionId, largePath])).rows[0]!;
    expect(file.multipart_id).toBe(uploadId);
    expect(createHash('sha256').update(await h.store.read(file.frozen_key, large.length)).digest('hex')).toBe(sha256);
    expect(createHash('sha256').update(await fs.readFile(path.join(bundleDir, largePath))).digest('hex')).toBe(sha256);
  } finally { stopped = true; intercept?.mockRestore(); await work; vi.unstubAllEnvs(); await h.close(); await fs.rm(root, { recursive: true, force: true }); }
}, 180_000);
