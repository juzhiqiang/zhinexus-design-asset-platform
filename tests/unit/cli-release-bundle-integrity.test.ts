import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { executeReleaseCommand } from '../../packages/component-cli/src/local/release.js';
import { createValidBundle } from '../fixtures/t05-artifacts.js';

const roots: string[] = [];
const servers: ReturnType<typeof createServer>[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
  await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});

async function writeBundle() {
  const bundle = await createValidBundle('cli');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cli-release-integrity-')); roots.push(root);
  await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(bundle.manifest));
  for (const [relative, content] of bundle.files) {
    await fs.mkdir(path.dirname(path.join(root, relative)), { recursive: true });
    await fs.writeFile(path.join(root, relative), content);
  }
  return { root, bundle };
}

async function countingServer() {
  const requests: string[] = [];
  const server = createServer((req, res) => { requests.push(`${req.method} ${req.url}`); res.writeHead(500).end('{}'); });
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no address');
  return { origin: `http://127.0.0.1:${address.port}`, requests };
}

describe('component release verifies frozen bundle bytes before contacting the platform', () => {
  it('rejects a same-length file replaced after prepare, without any request', async () => {
    const { root, bundle } = await writeBundle();
    const shot = bundle.manifest.files.find(file => file.path.startsWith('screenshots/'))!;
    const original = await fs.readFile(path.join(root, shot.path));
    const tampered = Buffer.from(original);
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff;
    expect(tampered.byteLength).toBe(shot.bytes);
    await fs.writeFile(path.join(root, shot.path), tampered);

    const server = await countingServer();
    await expect(executeReleaseCommand({ bundleDir: root, apiUrl: server.origin, token: 'test-token', pollIntervalMs: 1 }))
      .rejects.toThrow(/BUNDLE_INVALID[\s\S]*DIGEST_MISMATCH/);
    expect(server.requests).toEqual([]);
  });

  it('rejects a deleted listed file, without any request', async () => {
    const { root, bundle } = await writeBundle();
    const shot = bundle.manifest.files.find(file => file.path.startsWith('screenshots/'))!;
    await fs.rm(path.join(root, shot.path));
    const server = await countingServer();
    await expect(executeReleaseCommand({ bundleDir: root, apiUrl: server.origin, token: 'test-token', pollIntervalMs: 1 }))
      .rejects.toThrow(/BUNDLE_INVALID[\s\S]*FILE_REQUIRED/);
    expect(server.requests).toEqual([]);
  });

  it('contacts the platform for an intact bundle, also when its own session file is present', async () => {
    const { root } = await writeBundle();
    const server = await countingServer();
    const run = () => executeReleaseCommand({ bundleDir: root, apiUrl: server.origin, token: 'test-token', pollIntervalMs: 1 });
    await expect(run()).rejects.toThrow(/CREATE_UPLOAD_FAILED/);
    await expect(fs.access(path.join(root, '.release-session.json'))).resolves.toBeUndefined();
    await expect(run()).rejects.toThrow(/CREATE_UPLOAD_FAILED/);
    expect(server.requests).toEqual(['POST /v1/uploads', 'POST /v1/uploads']);
  });
});
