import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { afterEach, expect, it } from 'vitest';
import { requirePlatformDatabaseUrlForMigration, resolveLocalPlatformDatabaseUrl, resolveLocalPlatformEnvironment } from '../../scripts/dev-environment.js';

const rootPackage = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
const temporaryDirectories: string[] = [];

function environmentRoot(contents: string) {
  const root = mkdtempSync(join(tmpdir(), 'zhinexus-local-env-'));
  temporaryDirectories.push(root);
  writeFileSync(join(root, '.env.local'), contents);
  return root;
}

it('restores local service configuration without requiring a separate shell script', () => {
  const root = environmentRoot('PLATFORM_S3_ENDPOINT=http://127.0.0.1:19010\nPLATFORM_S3_SECRET_KEY="local-test-secret"\nPLATFORM_REGISTRY_ORIGIN=http://127.0.0.1:14883\nNODE_OPTIONS=--inspect\n');
  expect(resolveLocalPlatformEnvironment(root, {})).toEqual({
    PLATFORM_S3_ENDPOINT: 'http://127.0.0.1:19010',
    PLATFORM_S3_SECRET_KEY: 'local-test-secret',
    PLATFORM_REGISTRY_ORIGIN: 'http://127.0.0.1:14883',
  });
});

it('preserves explicit configuration and never mixes local storage or registry secrets into it', () => {
  const root = environmentRoot('PLATFORM_S3_ENDPOINT=http://127.0.0.1:19010\nPLATFORM_S3_SECRET_KEY=local-test-secret\nPLATFORM_REGISTRY_TOKEN=local-test-token\nPLATFORM_DEV_PREVIEW=true\n');
  expect(resolveLocalPlatformEnvironment(root, {
    PLATFORM_S3_ENDPOINT: 'https://objects.example.com',
    PLATFORM_REGISTRY_ORIGIN: 'https://registry.example.com',
    PLATFORM_DEV_PREVIEW: 'false',
  }, { worker: true })).toEqual({});
});

it('does not read the local environment file in production and tolerates a missing file', () => {
  const root = environmentRoot('PLATFORM_S3_SECRET_KEY=local-test-secret');
  expect(resolveLocalPlatformEnvironment(root, { NODE_ENV: 'production' })).toEqual({});
  expect(resolveLocalPlatformEnvironment(join(root, 'absent'), {})).toEqual({});
});

it('loads a saved publishing token only for the independent worker', () => {
  const root = environmentRoot('PLATFORM_REGISTRY_ORIGIN=http://127.0.0.1:14883\nPLATFORM_REGISTRY_TOKEN=local-test-token\n');
  expect(resolveLocalPlatformEnvironment(root, {})).toEqual({
    PLATFORM_REGISTRY_ORIGIN: 'http://127.0.0.1:14883',
  });
  expect(resolveLocalPlatformEnvironment(root, {}, { worker: true })).toEqual({
    PLATFORM_REGISTRY_ORIGIN: 'http://127.0.0.1:14883',
    PLATFORM_REGISTRY_TOKEN: 'local-test-token',
  });
});

it('passes the saved service configuration through the actual dev entry point', () => {
  const root = environmentRoot('PLATFORM_DATABASE_URL=postgresql://configured\nPLATFORM_S3_ENDPOINT=http://127.0.0.1:19010\nPLATFORM_S3_SECRET_KEY=local-test-secret\nPLATFORM_REGISTRY_TOKEN=local-test-token\n');
  // Substitute only the pnpm child; exercise the real environment/bootstrap sequence.
  writeFileSync(join(root, 'exec'), 'console.log(JSON.stringify({ endpoint: process.env.PLATFORM_S3_ENDPOINT, secret: process.env.PLATFORM_S3_SECRET_KEY, token: process.env.PLATFORM_REGISTRY_TOKEN ?? null }));');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('PLATFORM_') && key.toLowerCase() !== 'npm_execpath'));
  const child = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), fileURLToPath(new URL('../../scripts/dev.ts', import.meta.url))], {
    cwd: root, env: { ...env, NODE_ENV: 'development', npm_execpath: process.execPath },
    encoding: 'utf8', timeout: 15_000, windowsHide: true,
  });
  expect(child.status, child.stderr).toBe(0);
  expect(child.stdout).toContain(JSON.stringify({ endpoint: 'http://127.0.0.1:19010', secret: 'local-test-secret', token: null }));
});
afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

it('uses local PostgreSQL credentials for development and URL-encodes the password', () => {
  const root = mkdtempSync(join(tmpdir(), 'zhinexus-dev-env-'));
  temporaryDirectories.push(root);
  const credentialsDirectory = join(root, '.tools', 'g2-local');
  mkdirSync(credentialsDirectory, { recursive: true });
  writeFileSync(join(credentialsDirectory, 'credentials.json'), JSON.stringify({ postgresPassword: 'p@ss:/word' }));

  expect(resolveLocalPlatformDatabaseUrl(root, {})).toBe('postgresql://zhinexus:p%40ss%3A%2Fword@127.0.0.1:15432/zhinexus');
});

it('preserves an explicitly supplied URL and never reads local credentials in production', () => {
  const root = mkdtempSync(join(tmpdir(), 'zhinexus-dev-env-'));
  temporaryDirectories.push(root);
  expect(resolveLocalPlatformDatabaseUrl(root, { PLATFORM_DATABASE_URL: 'postgresql://configured' }))
    .toBe('postgresql://configured');
  expect(resolveLocalPlatformDatabaseUrl(root, { NODE_ENV: 'production' })).toBeUndefined();
});

it('requires a database URL before starting migration in every environment', () => {
  expect(() => requirePlatformDatabaseUrlForMigration({ NODE_ENV: 'production' }))
    .toThrow('PLATFORM_DATABASE_URL is required before running migrations');
  expect(requirePlatformDatabaseUrlForMigration({ PLATFORM_DATABASE_URL: 'postgresql://configured' }))
    .toBe('postgresql://configured');
});

it('routes local development and explicit migration through the environment loader', () => {
  expect(rootPackage.scripts.dev).toBe('tsx scripts/dev.ts');
  expect(rootPackage.scripts['dev:infra-migrate']).toBe('tsx scripts/dev.ts migrate');
});
