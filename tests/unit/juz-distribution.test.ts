import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, cp, mkdtemp, mkdir, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const execute = promisify(execFile);
const cliRoot = resolve('packages/component-cli');
const script = join(cliRoot, 'scripts/pack-juz.mjs');
type Distribution = { tarballName: string; tarballPath: string; sha256: string; bytes: number };

async function pack(outputDir: string, entrypoint = script): Promise<Distribution> {
  const result = await execute(process.execPath, [entrypoint, '--out', outputDir], { windowsHide: true, timeout: 60_000 });
  return JSON.parse(result.stdout);
}

async function withTemporaryDirectory(action: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'juz-distribution-test-'));
  try { await action(root); } finally { await rm(root, { recursive: true, force: true }); }
}

async function stageCli(root: string, name: string) {
  const fixture = join(root, name);
  await mkdir(fixture);
  await Promise.all(['dist', 'scripts', 'README.md', 'package.json'].map((entry) =>
    cp(join(cliRoot, entry), join(fixture, entry), { recursive: true }),
  ));
  return { script: join(fixture, 'scripts/pack-juz.mjs'), readme: join(fixture, 'README.md') };
}

it('reuses identical distribution bytes without rewriting the current or older version', async () => {
  await withTemporaryDirectory(async (root) => {
    const metadata = JSON.parse(await readFile(join(cliRoot, 'package.json'), 'utf8'));
    const old = join(root, 'juz-cli-0.0.1.tgz');
    await writeFile(old, 'keep-old-artifact');
    const first = await pack(root);
    const frozen = await readFile(first.tarballPath);
    await utimes(first.tarballPath, new Date('2000-01-01T00:00:00Z'), new Date('2000-01-01T00:00:00Z'));
    const frozenModifiedAt = (await stat(first.tarballPath)).mtimeMs;

    const repeated = await pack(root);

    expect(repeated.tarballName).toBe(`juz-cli-${metadata.version}.tgz`);
    expect(repeated.tarballPath).toBe(join(root, repeated.tarballName));
    expect(repeated.sha256).toBe(createHash('sha256').update(frozen).digest('hex'));
    expect(repeated.bytes).toBe(frozen.length);
    expect(await readFile(first.tarballPath)).toEqual(frozen);
    expect((await stat(first.tarballPath)).mtimeMs).toBe(frozenModifiedAt);
    expect(await readFile(old, 'utf8')).toBe('keep-old-artifact');
    expect((await readdir(root)).sort()).toEqual(['juz-cli-0.0.1.tgz', repeated.tarballName].sort());
  });
}, 120_000);

it('rejects changed distribution content at the same version and preserves the frozen bytes', async () => {
  await withTemporaryDirectory(async (root) => {
    const fixture = await stageCli(root, 'cli');
    const output = join(root, 'output');
    const first = await pack(output, fixture.script);
    const frozen = await readFile(first.tarballPath);
    const modifiedAt = (await stat(first.tarballPath)).mtimeMs;
    await appendFile(fixture.readme, '\nchanged-candidate-at-same-version\n');

    const attempt = await pack(output, fixture.script).then(() => null, (error: unknown) => error);

    expect(attempt).toMatchObject({ code: 1, stderr: expect.stringContaining('CONFLICT') });
    const stderr = (attempt as { stderr: string }).stderr;
    expect(stderr).toContain(first.sha256);
    expect(stderr).toContain(first.tarballPath);
    expect(stderr).toMatch(/candidate SHA-256 [0-9a-f]{64}/);
    expect(await readFile(first.tarballPath)).toEqual(frozen);
    expect((await stat(first.tarballPath)).mtimeMs).toBe(modifiedAt);
    expect(await readdir(output)).toEqual([first.tarballName]);
  });
}, 120_000);

it('allows concurrent identical candidates to reuse one complete distribution', async () => {
  await withTemporaryDirectory(async (root) => {
    const results = await Promise.all([pack(root), pack(root)]);
    const first = results[0]!;
    const frozen = await readFile(first.tarballPath);

    expect(results[1]).toEqual(first);
    expect(createHash('sha256').update(frozen).digest('hex')).toBe(first.sha256);
    expect(frozen.length).toBe(first.bytes);
    expect(await readdir(root)).toEqual([first.tarballName]);
  });
}, 120_000);

it('publishes only one of two concurrent different candidates at the same version', async () => {
  await withTemporaryDirectory(async (root) => {
    const first = await stageCli(root, 'first');
    const second = await stageCli(root, 'second');
    await appendFile(first.readme, '\ncandidate-a\n');
    await appendFile(second.readme, '\ncandidate-b\n');
    const output = join(root, 'output');

    const attempts = await Promise.allSettled([pack(output, first.script), pack(output, second.script)]);
    const successes = attempts.filter((attempt) => attempt.status === 'fulfilled');
    const failures = attempts.filter((attempt) => attempt.status === 'rejected');

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0]!.reason).toMatchObject({ code: 1, stderr: expect.stringContaining('CONFLICT') });
    const winner = successes[0]!.value;
    const frozen = await readFile(winner.tarballPath);
    expect(createHash('sha256').update(frozen).digest('hex')).toBe(winner.sha256);
    expect(frozen.length).toBe(winner.bytes);
    expect(await readdir(output)).toEqual([winner.tarballName]);
  });
}, 120_000);
