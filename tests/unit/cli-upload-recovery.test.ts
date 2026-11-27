import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { createServer, type IncomingMessage } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { ApiMessages } from '../../packages/component-cli/src/contracts/api.js';
import { manifestDigest } from '../../packages/component-cli/src/contracts/digests.js';
import { executeReleaseCommand, loadReleaseSession, saveReleaseSession } from '../../packages/component-cli/src/local/release.js';
import { verifyReleaseBundle } from '../../packages/component-cli/src/local/manifest.js';
import { createValidBundle, replaceBundleArtifact } from '../fixtures/t05-artifacts.js';

type Plan = ApiMessages['createUploadResponse'];
const MiB = 1024 ** 2;
const roots: string[] = [];
const servers: ReturnType<typeof createServer>[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
  await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});
async function json(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString());
}
async function fixture(bytes = 11 * MiB) {
  const bundle = await createValidBundle('cli');
  const largePath = bundle.manifest.variants[0]!.examples[0]!.previewEntry;
  const largeBytes = Buffer.alloc(bytes, 'a');
  largeBytes.fill('b', 5 * MiB, Math.min(10 * MiB, bytes));
  if (bytes > 10 * MiB) largeBytes.fill('c', 10 * MiB);
  replaceBundleArtifact(bundle, largePath, largeBytes);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cli-upload-recovery-')); roots.push(root);
  await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(bundle.manifest));
  for (const [relative, content] of bundle.files) {
    await fs.mkdir(path.dirname(path.join(root, relative)), { recursive: true });
    await fs.writeFile(path.join(root, relative), content);
  }
  expect(await verifyReleaseBundle(root)).toMatchObject({ ok: true });
  const digest = await manifestDigest(bundle.manifest);
  let origin = '';
  const state = {
    creates: 0, refreshes: 0, completions: 0, failPart: 0, missingEtag: 0, forbidden: 0, refreshStatus: 200,
    mutatePlan: undefined as ((plan: Plan) => void) | undefined,
    mutateRefresh: undefined as ((plan: Plan) => void) | undefined,
  };
  const puts: { path: string; partNumber: number; bytes: Buffer; authorization?: string }[] = [];
  const refreshBodies: unknown[] = [];
  const completeBodies: unknown[] = [];
  const releaseBodies: { body: unknown; key?: string }[] = [];
  const plan = (generation = 'initial'): Plan => ({
    uploadSessionId: 'original-upload',
    files: bundle.manifest.files.map(file => {
      const uploadUrl = `${origin}/storage/${generation}/${encodeURIComponent(file.path)}`;
      const expiresAt = new Date(Date.now() + 60_000).toISOString();
      return { path: file.path, uploadUrl, expiresAt, ...(file.bytes > 10 * MiB ? { multipart: {
        uploadId: 'original-multipart', partSize: 5 * MiB,
        parts: [1, 2, 3].map(partNumber => ({ partNumber, uploadUrl: uploadUrl + '?partNumber=' + partNumber, expiresAt })),
      } } : {}) };
    }),
  });
  const server = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.method === 'POST' && req.url === '/v1/uploads') {
      await json(req); state.creates++; const initial = plan(); state.mutatePlan?.(initial); res.end(JSON.stringify(initial));
    } else if (req.method === 'POST' && req.url === '/v1/uploads/original-upload/refresh') {
      state.refreshes++; refreshBodies.push(await json(req));
      if (state.refreshStatus !== 200) { res.writeHead(state.refreshStatus).end('{}'); return; }
      const refreshed = plan('refreshed'); state.mutateRefresh?.(refreshed); res.end(JSON.stringify(refreshed));
    } else if (req.method === 'PUT' && req.url?.startsWith('/storage/')) {
      const url = new URL(req.url, origin); const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const partNumber = Number(url.searchParams.get('partNumber') ?? 0);
      puts.push({ path: decodeURIComponent(url.pathname.split('/').slice(3).join('/')), partNumber, bytes: Buffer.concat(chunks), authorization: req.headers.authorization });
      if (state.forbidden > 0) { state.forbidden--; res.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>'); return; }
      if (partNumber === state.failPart && partNumber > 0) { state.failPart = 0; res.writeHead(500).end('{}'); return; }
      if (partNumber && partNumber !== state.missingEtag) res.setHeader('etag', `"etag-${partNumber}"`);
      res.end('{}');
    } else if (req.method === 'POST' && req.url === '/v1/uploads/original-upload/complete') {
      state.completions++; completeBodies.push(await json(req));
      res.end(JSON.stringify({ status: 'complete', verifiedFiles: bundle.manifest.files }));
    } else if (req.method === 'POST' && req.url === '/v1/releases') {
      releaseBodies.push({ body: await json(req), key: req.headers['idempotency-key'] as string | undefined });
      res.end(JSON.stringify({ jobId: 'recovered-job', state: 'VALIDATING' }));
    } else if (req.method === 'GET' && req.url === '/v1/releases/recovered-job') {
      res.end(JSON.stringify({ state: 'READY', stage: 'READY', attempt: 0, missingArtifacts: [], pollAfterMs: 1 }));
    } else res.writeHead(500).end('{}');
  });
  servers.push(server); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  const run = () => executeReleaseCommand({ bundleDir: root, apiUrl: origin, token: 'test-token', pollIntervalMs: 1 });
  const saved = async (expired = false, uploadedFiles: string[] = []) => {
    const uploadPlan = plan();
    if (expired) for (const file of uploadPlan.files) {
      file.expiresAt = '2020-01-01T00:00:00.000Z';
      for (const part of file.multipart?.parts ?? []) part.expiresAt = file.expiresAt;
    }
    await saveReleaseSession(root, { manifestDigest: digest, idempotencyKey: 'original-key', uploadSessionId: 'original-upload', uploadPlan, uploadedFiles, uploadComplete: false, updatedAt: '' });
  };
  return { root, bundle, largePath, largeBytes, digest, state, puts, refreshBodies, completeBodies, releaseBodies, run, saved };
}

describe('CLI frozen upload recovery', () => {
  it('uploads an 11 MiB artifact as 5/5/1 MiB and completes with ordered ETags', async () => {
    const f = await fixture();
    expect((await f.run()).ok).toBe(true);
    const parts = f.puts.filter(put => put.path === f.largePath);
    expect(parts.map(part => [part.partNumber, part.bytes.length])).toEqual([[1, 5 * MiB], [2, 5 * MiB], [3, MiB]]);
    expect(Buffer.concat(parts.map(part => part.bytes))).toEqual(f.largeBytes);
    expect(f.puts.every(put => put.authorization === undefined)).toBe(true);
    expect(f.completeBodies).toEqual([{ parts: [1, 2, 3].map(partNumber => ({ path: f.largePath, partNumber, etag: `"etag-${partNumber}"` })) }]);
  });
  it.each([10 * MiB - 1, 10 * MiB])('keeps an artifact of %i bytes on a single PUT', async bytes => {
    const f = await fixture(bytes);
    expect((await f.run()).ok).toBe(true);
    expect(f.puts.filter(put => put.path === f.largePath).map(put => [put.partNumber, put.bytes.length])).toEqual([[0, bytes]]);
    expect(f.completeBodies).toEqual([{ parts: [] }]);
  });
  it('persists each successful part and resumes without retransmitting it', async () => {
    const f = await fixture(); f.state.failPart = 2;
    await expect(f.run()).rejects.toThrow('FILE_UPLOAD_FAILED');
    expect(await loadReleaseSession(f.root)).toMatchObject({ uploadSessionId: 'original-upload', uploadedParts: [{ path: f.largePath, partNumber: 1, etag: '"etag-1"' }] });
    expect((await f.run()).ok).toBe(true);
    expect(f.puts.filter(put => put.path === f.largePath).map(put => put.partNumber)).toEqual([1, 2, 2, 3]);
    expect(f.state.creates).toBe(1);
  });
  it('requires an ETag before recording a multipart checkpoint or completing', async () => {
    const f = await fixture(); f.state.missingEtag = 1;
    await expect(f.run()).rejects.toThrow('UPLOAD_PART_ETAG_REQUIRED');
    expect(f.state.completions).toBe(0);
    expect((await loadReleaseSession(f.root))?.uploadedParts ?? []).toEqual([]);
  });
  it.each(['empty-etag', 'foreign-path', 'duplicate-part', 'unknown-part'] as const)('rejects a saved %s checkpoint before storage upload', async change => {
    const f = await fixture(); await f.saved();
    const session = (await loadReleaseSession(f.root))!;
    session.uploadedParts = [{ path: f.largePath, partNumber: 1, etag: '"etag-1"' }];
    if (change === 'empty-etag') session.uploadedParts[0]!.etag = ' ';
    if (change === 'foreign-path') session.uploadedParts[0]!.path = 'preview/foreign/index.html';
    if (change === 'duplicate-part') session.uploadedParts.push({ ...session.uploadedParts[0]! });
    if (change === 'unknown-part') session.uploadedParts[0]!.partNumber = 4;
    await saveReleaseSession(f.root, session);
    await expect(f.run()).rejects.toThrow('UPLOAD_CHECKPOINT_INVALID');
    expect(f.puts).toHaveLength(0); expect(f.state.creates).toBe(0); expect(f.state.completions).toBe(0);
  });
  it('does not mistake legacy uploadedFiles for multipart completion proof', async () => {
    const f = await fixture(); await f.saved(false, [f.largePath]);
    expect((await f.run()).ok).toBe(true);
    expect(f.puts.filter(put => put.path === f.largePath).map(put => put.partNumber)).toEqual([1, 2, 3]);
    expect(f.state.creates).toBe(0);
  });
  it('renews expired URLs on the same session and retains the frozen digest and idempotency key', async () => {
    const f = await fixture(); await f.saved(true);
    expect((await f.run()).ok).toBe(true);
    expect(f.state.refreshes).toBe(1); expect(f.state.creates).toBe(0);
    expect(f.refreshBodies).toEqual([{ manifestDigest: f.digest }]);
    expect(f.releaseBodies[0]).toMatchObject({ key: 'original-key', body: { uploadSessionId: 'original-upload' } });
    expect(await loadReleaseSession(f.root)).toMatchObject({ manifestDigest: f.digest, idempotencyKey: 'original-key', uploadSessionId: 'original-upload' });
    for (const [relative, bytes] of f.bundle.files) expect(await fs.readFile(path.join(f.root, relative))).toEqual(Buffer.from(bytes));
  });
  it('checks per-part expiry during an upload and keeps already uploaded ETags across renewal', async () => {
    const f = await fixture();
    f.state.mutatePlan = plan => { plan.files.find(file => file.path === f.largePath)!.multipart!.parts[1]!.expiresAt = '2020-01-01T00:00:00.000Z'; };
    expect((await f.run()).ok).toBe(true);
    expect(f.state.refreshes).toBe(1);
    expect(f.puts.filter(put => put.path === f.largePath).map(put => put.partNumber)).toEqual([1, 2, 3]);
    expect(f.completeBodies).toEqual([{ parts: [1, 2, 3].map(partNumber => ({ path: f.largePath, partNumber, etag: `"etag-${partNumber}"` })) }]);
  });
  it('renews expired URLs after interruption while preserving successful part checkpoints', async () => {
    const f = await fixture(); f.state.failPart = 2;
    await expect(f.run()).rejects.toThrow('FILE_UPLOAD_FAILED');
    const session = (await loadReleaseSession(f.root))!;
    const key = session.idempotencyKey;
    for (const file of session.uploadPlan!.files) {
      file.expiresAt = '2020-01-01T00:00:00.000Z';
      for (const part of file.multipart?.parts ?? []) part.expiresAt = file.expiresAt;
    }
    await saveReleaseSession(f.root, session);
    expect((await f.run()).ok).toBe(true);
    expect(f.puts.filter(put => put.path === f.largePath).map(put => put.partNumber)).toEqual([1, 2, 2, 3]);
    expect(f.state.refreshes).toBe(1); expect(f.state.creates).toBe(1);
    expect(f.releaseBodies[0]).toMatchObject({ key, body: { uploadSessionId: 'original-upload' } });
  });
  it('retries a storage 403 once with renewed URLs and never sends platform credentials to storage', async () => {
    const f = await fixture(); f.state.forbidden = 1;
    expect((await f.run()).ok).toBe(true);
    expect(f.state.refreshes).toBe(1); expect(f.state.creates).toBe(1);
    expect(f.puts.every(put => put.authorization === undefined)).toBe(true);
  });
  it('bounds repeated storage 403 retries', async () => {
    const f = await fixture(); f.state.forbidden = 100;
    await expect(f.run()).rejects.toThrow('FILE_UPLOAD_FAILED');
    expect(f.state.refreshes).toBe(1); expect(f.puts).toHaveLength(2); expect(f.state.completions).toBe(0);
  });
  it.each(['session', 'uploadId', 'partSize', 'parts', 'path'] as const)('rejects renewed plans that change %s before storage upload', async change => {
    const f = await fixture(); await f.saved(true);
    const previousPlan = (await loadReleaseSession(f.root))!.uploadPlan;
    f.state.mutateRefresh = plan => {
      const file = plan.files.find(file => file.path === f.largePath)!;
      if (change === 'session') plan.uploadSessionId = 'replacement-upload';
      if (change === 'uploadId') file.multipart!.uploadId = 'replacement-multipart';
      if (change === 'partSize') file.multipart!.partSize = 6 * MiB;
      if (change === 'parts') file.multipart!.parts.pop();
      if (change === 'path') file.path = 'preview/foreign/index.html';
    };
    await expect(f.run()).rejects.toThrow('UPLOAD_PLAN_INVALID');
    expect(f.puts).toHaveLength(0); expect(f.state.creates).toBe(0);
    expect(await loadReleaseSession(f.root)).toMatchObject({ manifestDigest: f.digest, idempotencyKey: 'original-key', uploadSessionId: 'original-upload' });
    expect((await loadReleaseSession(f.root))!.uploadPlan).toEqual(previousPlan);
  });
  it.each(['missing-file', 'duplicate-file', 'part-number', 'part-count', 'part-size'] as const)('rejects an invalid initial plan with %s before uploading', async change => {
    const f = await fixture();
    f.state.mutatePlan = plan => {
      const file = plan.files.find(file => file.path === f.largePath)!;
      if (change === 'missing-file') plan.files.pop();
      if (change === 'duplicate-file') plan.files.push(plan.files[0]!);
      if (change === 'part-number') file.multipart!.parts[1]!.partNumber = 1;
      if (change === 'part-count') file.multipart!.parts.pop();
      if (change === 'part-size') file.multipart!.partSize = 6 * MiB;
    };
    await expect(f.run()).rejects.toThrow('UPLOAD_PLAN_INVALID');
    expect(f.puts).toHaveLength(0); expect(f.state.completions).toBe(0);
  });
  it('preserves the original session and frozen files when renewal is refused', async () => {
    const f = await fixture(); await f.saved(true); f.state.refreshStatus = 403;
    await expect(f.run()).rejects.toThrow('UPLOAD_REFRESH_FAILED');
    expect(f.state.creates).toBe(0); expect(f.puts).toHaveLength(0);
    expect(await loadReleaseSession(f.root)).toMatchObject({ manifestDigest: f.digest, idempotencyKey: 'original-key', uploadSessionId: 'original-upload', uploadComplete: false });
    expect(await fs.readFile(path.join(f.root, f.largePath))).toEqual(f.largeBytes);
  });
});
