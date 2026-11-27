import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { loadReleaseSession, saveReleaseSession } from '../../packages/component-cli/src/local/release.js';

const roots: string[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const root of roots.splice(0)) await fs.promises.rm(root, { recursive: true, force: true }); });
it('preserves the previous upload checkpoint if saving the next checkpoint is interrupted', async () => {
  const root = await fs.promises.mkdtemp(join(tmpdir(), 'cli-checkpoint-')); roots.push(root);
  const session = { manifestDigest: 'a'.repeat(64), idempotencyKey: 'original', uploadSessionId: 'original-upload', uploadedParts: [{ path: 'asset.js', partNumber: 1, etag: 'first' }], updatedAt: '' };
  await saveReleaseSession(root, session);
  const original = await fs.promises.readFile(join(root, '.release-session.json'), 'utf8');
  const write = fs.promises.writeFile;
  vi.spyOn(fs.promises, 'writeFile').mockImplementation(async (file, _data, options) => { await write(file, '{', options); throw new Error('simulated interrupted write'); });
  await expect(saveReleaseSession(root, { ...session, uploadedParts: [...session.uploadedParts, { path: 'asset.js', partNumber: 2, etag: 'second' }] })).rejects.toThrow('simulated interrupted write');
  expect(await fs.promises.readFile(join(root, '.release-session.json'), 'utf8')).toBe(original);
  expect(await fs.promises.readdir(root)).toEqual(['.release-session.json']);
});
it('fails closed on an unreadable checkpoint instead of silently replacing the upload session', async () => {
  const root = await fs.promises.mkdtemp(join(tmpdir(), 'cli-checkpoint-')); roots.push(root);
  expect(await loadReleaseSession(root)).toBeNull();
  await fs.promises.writeFile(join(root, '.release-session.json'), '{');
  await expect(loadReleaseSession(root)).rejects.toThrow('RELEASE_SESSION_INVALID');
});
