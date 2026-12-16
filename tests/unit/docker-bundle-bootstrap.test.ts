import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

type BootstrapModule = {
  resolveRegistryOrigin(rawOrigin: unknown): string;
  ensureRegistryToken(
    env?: Record<string, string | undefined>,
    opts?: { maxAttempts?: number; retryDelayMs?: number },
  ): Promise<void>;
};

const bootstrapUrl = new URL('../../infra/docker-bundle/bootstrap.mjs', import.meta.url).href;
const { ensureRegistryToken, resolveRegistryOrigin } = await import(bootstrapUrl) as BootstrapModule;

async function startMockRegistry(handler: (req: IncomingMessage, res: ServerResponse, body: string) => void) {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => handler(req, res, Buffer.concat(chunks).toString('utf8')));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('docker-bundle external Verdaccio bootstrap', () => {
  it('validates and normalizes external registry origin without subpath', () => {
    expect(resolveRegistryOrigin('http://192.168.10.20:4873/')).toBe('http://192.168.10.20:4873');
    expect(resolveRegistryOrigin('https://npm.company.local')).toBe('https://npm.company.local');
    expect(() => resolveRegistryOrigin('')).toThrow();
    expect(() => resolveRegistryOrigin('http://192.168.10.20:4873/npm')).toThrow();
    expect(() => resolveRegistryOrigin('ftp://192.168.10.20:4873')).toThrow();
  });

  it('verifies direct REGISTRY_TOKEN against external Verdaccio and writes token file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zhinexus-bootstrap-'));
    tempDirs.push(dir);
    const tokenFile = join(dir, 'registry-token');
    let whoamiAuth = '';

    const registry = await startMockRegistry((req, res) => {
      if (req.method === 'GET' && req.url === '/-/ping') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      if (req.method === 'GET' && req.url === '/-/whoami') {
        whoamiAuth = req.headers.authorization ?? '';
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ username: 'existing-publisher' }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    try {
      await ensureRegistryToken({
        PLATFORM_REGISTRY_ORIGIN: registry.origin,
        PLATFORM_REGISTRY_TOKEN: 'ext-token-12345',
        PLATFORM_REGISTRY_TOKEN_FILE: tokenFile,
      }, { maxAttempts: 2, retryDelayMs: 10 });

      expect(whoamiAuth).toBe('Bearer ext-token-12345');
      expect(readFileSync(tokenFile, 'utf8')).toBe('ext-token-12345');
    } finally {
      await registry.close();
    }
  });

  it('rejects unrecognized or unauthorized direct REGISTRY_TOKEN', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zhinexus-bootstrap-'));
    tempDirs.push(dir);
    const tokenFile = join(dir, 'registry-token');

    const registry = await startMockRegistry((req, res) => {
      if (req.method === 'GET' && req.url === '/-/ping') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      if (req.method === 'GET' && req.url === '/-/whoami') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      res.writeHead(404);
      res.end();
    });

    try {
      await expect(ensureRegistryToken({
        PLATFORM_REGISTRY_ORIGIN: registry.origin,
        PLATFORM_REGISTRY_TOKEN: 'bad-token',
        PLATFORM_REGISTRY_TOKEN_FILE: tokenFile,
      }, { maxAttempts: 1, retryDelayMs: 10 })).rejects.toThrow(/REGISTRY_TOKEN/);
    } finally {
      await registry.close();
    }
  });

  it('exchanges REGISTRY_USERNAME and REGISTRY_PASSWORD when REGISTRY_TOKEN is empty', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zhinexus-bootstrap-'));
    tempDirs.push(dir);
    const tokenFile = join(dir, 'registry-token');
    let loginPath = '';
    let loginBody = '';

    const registry = await startMockRegistry((req, res, body) => {
      if (req.method === 'GET' && req.url === '/-/ping') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      if (req.method === 'PUT' && req.url?.startsWith('/-/user/org.couchdb.user:')) {
        loginPath = req.url;
        loginBody = body;
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, token: 'exchanged-token-999' }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    try {
      await ensureRegistryToken({
        PLATFORM_REGISTRY_ORIGIN: registry.origin,
        PLATFORM_REGISTRY_TOKEN: '',
        VERDACCIO_PUBLISHER_USERNAME: 'ci-bot',
        VERDACCIO_PUBLISHER_PASSWORD: 'secret-password',
        PLATFORM_REGISTRY_TOKEN_FILE: tokenFile,
      }, { maxAttempts: 2, retryDelayMs: 10 });

      expect(loginPath).toBe('/-/user/org.couchdb.user:ci-bot');
      expect(JSON.parse(loginBody)).toMatchObject({ name: 'ci-bot', password: 'secret-password' });
      expect(readFileSync(tokenFile, 'utf8')).toBe('exchanged-token-999');
    } finally {
      await registry.close();
    }
  });

  it('fails fast when neither token nor username/password is configured', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zhinexus-bootstrap-'));
    tempDirs.push(dir);
    await expect(ensureRegistryToken({
      PLATFORM_REGISTRY_ORIGIN: 'http://192.168.10.20:4873',
      PLATFORM_REGISTRY_TOKEN_FILE: join(dir, 'registry-token'),
    }, { maxAttempts: 1, retryDelayMs: 10 })).rejects.toThrow(/REGISTRY_TOKEN/);
  });
});
