import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it } from 'vitest';
import { installSources, type SourceSelection } from '../../packages/component-cli/src/local/source-install.js';

let root: string | undefined;
const project = async (dependencies = {}) => {
  root = await fs.mkdtemp(join(tmpdir(), 'zhinexus-source-'));
  await fs.writeFile(join(root, 'package.json'), JSON.stringify({ dependencies }));
  return root;
};
afterEach(async () => { if (root) await fs.rm(root, { recursive: true, force: true }); root = undefined; });
const selection = (id: string, content = 'export const Card = () => null;', dependencies: Record<string, string> = { react: '19.3.1' }): SourceSelection => ({
  componentId: id, version: '1.0.0', framework: 'react', dependencies, bundle: {
    schemaVersion: 1, variantId: id + '-react', packageSha256: 'a'.repeat(64), entry: 'src/Card.tsx', files: [{ path: 'src/Card.tsx', content }],
  },
});
const dir = 'src/components/zhinexus';
const card = (id: string) => dir + '/' + id + '/react/src/Card.tsx';

it('previews without creating directories, writes only new files, and skips identical files', async () => {
  const root = await project();
  const selected = [selection('card'), selection('badge')];
  const plan = await installSources(root, dir, selected, false);
  expect(plan.missingDependencies).toEqual({ react: '19.3.1' });
  expect(plan.files.map(file => file.path)).toEqual([card('card'), card('badge')]);
  await expect(fs.stat(join(root, 'src'))).rejects.toMatchObject({ code: 'ENOENT' });
  await installSources(root, dir, selected, true);
  const next = await installSources(root, dir, selected, true);
  expect(next.files.map(file => file.action)).toEqual(['skip', 'skip']);
});
it('preflights the entire batch and preserves local edits', async () => {
  const root = await project({ react: '^19.0.0' });
  await installSources(root, dir, [selection('card', 'local')], true);
  await expect(installSources(root, dir, [selection('badge'), selection('card')], true)).rejects.toThrow('SOURCE_PATH_CONFLICT');
  expect(await fs.readFile(join(root, card('card')), 'utf8')).toBe('local');
  await expect(fs.stat(join(root, card('badge')))).rejects.toMatchObject({ code: 'ENOENT' });
});
it('rejects an incompatible dependency and case-folded directory collisions', async () => {
  const root = await project({ react: '^18.0.0' });
  await expect(installSources(root, dir, [selection('card')], true)).rejects.toThrow('SOURCE_DEPENDENCY_CONFLICT');
  await fs.mkdir(join(root, 'SRC'));
  await expect(installSources(root, dir, [selection('card', 'x', {})], true)).rejects.toThrow('SOURCE_PATH_CONFLICT');
});
it('rejects project symlinks, paths outside the project and Windows device names', async () => {
  const root = await project();
  await fs.mkdir(join(root, 'real'));
  await fs.symlink(join(root, 'real'), join(root, 'src'), 'junction');
  for (const dest of [dir, '../outside', 'src/CON']) {
    await expect(installSources(root, dest, [selection('card')], true)).rejects.toThrow();
  }
});
