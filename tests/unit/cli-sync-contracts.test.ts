import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const script = path.resolve('packages/component-cli/scripts/sync-contracts.mjs');
const listed = [...readFileSync(script, 'utf8').matchAll(/^\s+'([\w-]+\.ts)',$/gm)].map(match => match[1]!);
let root: string | undefined;
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined; });

function layout(sources: string[], staleTargets: string[] = []) {
  root = mkdtempSync(path.join(tmpdir(), 'sync-contracts-'));
  const scripts = path.join(root, 'packages/component-cli/scripts');
  const source = path.join(root, 'packages/contracts/src');
  const target = path.join(root, 'packages/component-cli/src/contracts');
  for (const dir of [scripts, source, target]) mkdirSync(dir, { recursive: true });
  copyFileSync(script, path.join(scripts, 'sync-contracts.mjs'));
  for (const file of sources) writeFileSync(path.join(source, file), `export const name = '${file}';\n`);
  for (const file of staleTargets) writeFileSync(path.join(target, file), 'stale\n');
  const run = spawnSync(process.execPath, [path.join(scripts, 'sync-contracts.mjs')], { encoding: 'utf8' });
  return { run, target };
}

describe('component-cli contract sync', () => {
  it('fails instead of silently skipping a listed contract that no longer exists', () => {
    const { run } = layout(listed.filter(file => file !== 'schema.ts'));
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('schema.ts');
  });

  it('removes stale copies that are no longer synced', () => {
    const { run, target } = layout(listed, ['renamed-old.ts']);
    expect(run.status).toBe(0);
    expect(existsSync(path.join(target, 'renamed-old.ts'))).toBe(false);
    expect(readFileSync(path.join(target, 'schema.ts'), 'utf8')).toContain('schema.ts');
  });
});
