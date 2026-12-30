import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sourceBundlePath } from '@company/contracts';
import { createValidBundle, packageBytes, replaceBundleArtifact } from '../fixtures/t05-artifacts.js';
import { digest } from '../fixtures/releases/g1/factory.js';
import { ReleaseWorker } from '../../apps/api/dist/releases/worker.js';
import { runCli } from '../../packages/component-cli/dist/cli.js';
import { grant, platformHarness, release, upload } from './http-support.js';
import { realRegistry } from './t06-support.js';

describe('source delivery via the real release worker and catalog', () => {
  let h: Awaited<ReturnType<typeof platformHarness>>;
  let project: string;
  let reader: string;
  let publisher: string;
  const get = (route: string, token?: string) => h.request(route, undefined, token, 'GET');
  const entry = 'src/components/zhinexus/line/vue/src/LineChart.vue';
  const vueSource = '<template><p>Editable line chart source</p></template>';

  beforeAll(async () => {
    project = await mkdtemp(join(tmpdir(), 'zhinexus-source-platform-'));
    await writeFile(join(project, 'package.json'), '{}');
    h = await platformHarness();
    const fixture = await createValidBundle('cli');
    const prefix = '@company/source-e2e-' + randomUUID();
    for (const [i, pkg] of fixture.manifest.packages.entries()) {
      const oldName = pkg.name;
      pkg.name = prefix + '-' + i;
      for (const variant of fixture.manifest.variants) if (variant.packageName === oldName) variant.packageName = pkg.name;
      replaceBundleArtifact(fixture, pkg.tarball.path, await packageBytes(fixture, i));
      await h.db.query("INSERT INTO package_permissions(subject,package_name) VALUES ('alice',$1)", [pkg.name]);
    }
    for (const variant of fixture.manifest.variants.filter(item => item.componentId === 'line')) {
      const pkg = fixture.manifest.packages.find(p => p.name === variant.packageName)!;
      const path = sourceBundlePath(variant.variantId);
      const sourceEntry = 'src/LineChart.' + (variant.framework === 'vue' ? 'vue' : 'tsx');
      const bytes = Buffer.from(JSON.stringify({ schemaVersion: 1, variantId: variant.variantId, packageSha256: pkg.tarball.sha256, entry: sourceEntry,
        files: [{ path: sourceEntry, content: variant.framework === 'vue' ? vueSource : 'export const LineChart = () => null;' }],
      }));
      variant.sourceBundle = { path, sha256: digest(bytes), bytes: bytes.length };
      fixture.manifest.files.push(variant.sourceBundle);
      fixture.files.set(path, bytes);
    }
    await grant(h);
    publisher = await h.token('alice', ['publisher'], 'cli', '30m');
    await h.db.query("INSERT INTO component_permissions(subject,component_id,can_read) VALUES ('bob','line',true)");
    reader = await h.token('bob', ['reader'], 'cli', '30m');
    const response = await release(h, await upload(h, fixture, publisher), publisher);
    expect(response.status).toBe(202);
    const { jobId } = await response.json();
    await new ReleaseWorker(h.db, h.store, await realRegistry()).runOnce(jobId);
  });
  afterAll(async () => { await h?.close(); if (project) await rm(project, { recursive: true, force: true }); });

  it('lists only authorized components and installs the selected or all downloadable Vue sources', async () => {
    const call = (args: string[]) => runCli(['add', ...args, '--api-url', h.origin(), '--framework', 'vue'], '0.0.0-test', { cwd: project });
    vi.stubEnv('ZHINEXUS_API_TOKEN', reader);
    try {
      const list = await call(['--list']);
      expect(list.stderr).toBe('');
      expect(JSON.parse(list.stdout).components).toEqual([{ componentId: 'line', version: '0.0.1', source: true }]);
      const denied = await call(['line', 'bar', '--apply']);
      expect(denied.stderr).toContain('SOURCE_NOT_AVAILABLE: bar');
      await expect(readFile(join(project, entry))).rejects.toMatchObject({ code: 'ENOENT' });
      const plan = await call(['line']);
      expect(plan.stderr).toBe('');
      expect(JSON.parse(plan.stdout).files).toEqual([{ path: entry, action: 'create' }]);
      const catalog = await (await get('/v1/me/components?framework=vue', reader)).json();
      const exact = await call(['--release', catalog.items[0].variants[0].variantReleaseId]);
      expect(exact.stderr).toBe('');
      expect(JSON.parse(exact.stdout)).toEqual(JSON.parse(plan.stdout));
      await expect(readFile(join(project, entry))).rejects.toMatchObject({ code: 'ENOENT' });
      const applied = await call(['--all', '--apply']);
      expect(applied.stderr).toBe('');
      expect(await readFile(join(project, entry), 'utf8')).toBe(vueSource);
      expect(JSON.parse((await call(['line', '--apply'])).stdout).files[0].action).toBe('skip');
      vi.stubEnv('ZHINEXUS_API_TOKEN', publisher);
      expect(JSON.parse((await call(['--all'])).stdout).skipped).toEqual(['bar']);
    } finally { vi.unstubAllEnvs(); }
  });

  it('keeps private bytes out of anonymous APIs and denies cross-variant paths and revoked access', async () => {
    const catalog = await (await get('/v1/me/components?framework=vue', reader)).json();
    const { variantReleaseId } = catalog.items[0].variants[0];
    const route = '/v1/me/variant-releases/' + variantReleaseId + '/artifacts?path=';
    const url = route + sourceBundlePath('line-vue');
    expect((await get(url.replace('/me/', '/'))).status).toBe(404);
    expect((await get(url)).status).toBe(401);
    const allowed = await get(url, reader);
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('cache-control')).toBe('no-store');
    expect(allowed.headers.get('content-disposition')).toContain('attachment');
    expect((await get(route + sourceBundlePath('line-react'), reader)).status).toBe(404);
    await h.db.query("DELETE FROM component_permissions WHERE subject='bob' AND component_id='line'");
    expect((await get(url, reader)).status).toBe(404);
  });
});
