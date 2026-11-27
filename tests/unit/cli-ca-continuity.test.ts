import { execFile, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type ServerOptions } from 'node:https';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { companyLogin } from '../../packages/component-cli/src/commands/login.js';
import * as credentials from '../../packages/component-cli/src/local/credentials.js';
import { publishingAccess } from '../../packages/component-cli/src/project/doctor.js';
import { fetchComponentMatch } from '../../packages/component-cli/src/integration/registry.js';
import { executeReleaseCommand, executeStatusCommand } from '../../packages/component-cli/src/local/release.js';
import { createValidBundle } from '../fixtures/t05-artifacts.js';

let certificates: string, caFile: string, caCertificate: string, otherCa: string, tls: ServerOptions;
const cleanup: (() => Promise<unknown>)[] = [];
const jwt = (seconds: number) => 'header.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds })).toString('base64url') + '.signature';
const execFileAsync = promisify(execFile);
beforeAll(async () => {
  certificates = await mkdtemp(join(tmpdir(), 'juz-ca-certificates-'));
  const openssl = process.platform === 'win32' && existsSync('C:/Program Files/Git/usr/bin/openssl.exe') ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl';
  const run = (args: string[]) => execFileSync(openssl, args, { cwd: certificates, stdio: 'ignore', windowsHide: true });
  for (const name of ['ca', 'other']) run(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', name + '.key', '-out', name + '.pem', '-days', '1', '-subj', '/CN=' + name, '-addext', 'basicConstraints=critical,CA:TRUE']);
  run(['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'server.key', '-out', 'server.csr', '-subj', '/CN=cli-private-tls']);
  await writeFile(join(certificates, 'extensions.cnf'), ['subjectAltName=IP:127.0.0.1', 'extendedKeyUsage=serverAuth', ''].join(String.fromCharCode(10)));
  run(['x509', '-req', '-in', 'server.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'server.pem', '-days', '1', '-extfile', 'extensions.cnf']);
  caFile = join(certificates, 'ca.pem'); caCertificate = await readFile(caFile, 'utf8'); otherCa = await readFile(join(certificates, 'other.pem'), 'utf8');
  tls = { key: await readFile(join(certificates, 'server.key')), cert: await readFile(join(certificates, 'server.pem')) };
}, 20_000);

it('refuses CA bundles containing a private key before any login request or credential write', async () => {
  const f = await fixture(), source = join(f.root, 'unsafe-ca.pem');
  await writeFile(source, caCertificate + await readFile(join(certificates, 'server.key'), 'utf8'));
  await expect(companyLogin({ apiOrigin: f.origin, token: f.token, caFile: source, credentialFile: f.file })).rejects.toThrow('CA_INVALID');
  expect(f.requests).toEqual([]);
  await expect(readFile(f.file)).rejects.toMatchObject({ code: 'ENOENT' });
});


it('aborts a private TLS request while waiting for the response without retrying', async () => {
  const f = await fixture();
  await companyLogin({ apiOrigin: f.origin, token: f.token, caFile, credentialFile: f.file });
  let reached!: () => void, resume!: () => void;
  const arrived = new Promise<void>(done => { reached = done; }), continued = new Promise<void>(done => { resume = done; });
  f.intercept(async path => { if (path === '/slow') { reached(); await continued; } return undefined; });
  const controller = new AbortController();
  const response = credentials.platformFetch(f.origin, f.origin + '/slow', { signal: controller.signal });
  const outcome = response.then(() => undefined, error => error as Error);
  try {
    await arrived; controller.abort();
    expect((await outcome)?.name).toBe('AbortError');
  } finally { resume(); }
  expect(f.requests.filter(request => request.path === '/slow')).toHaveLength(1);
});

it('continues to reject wrong-host and wrong-CA platform requests after a successful login', async () => {
  const f = await fixture();
  await companyLogin({ apiOrigin: f.origin, token: f.token, caFile, credentialFile: f.file });
  await expect(credentials.platformFetch(f.origin, f.origin.replace('127.0.0.1', 'localhost') + '/status')).rejects.toThrow();
  await credentials.savePlatformCredential(f.origin, f.token, f.file, otherCa);
  await expect(credentials.platformFetch(f.origin, f.origin + '/status')).rejects.toThrow();
  expect(f.requests.map(request => request.path)).toEqual(['/v1/auth/oidc/session']);
});

afterAll(async () => { await rm(certificates, { recursive: true, force: true }); });
afterEach(async () => { vi.unstubAllEnvs(); for (const action of cleanup.splice(0).reverse()) await action(); });

async function fixture(token = jwt(7200)) {
  const root = await mkdtemp(join(tmpdir(), 'juz-ca-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'session.local');
  vi.stubEnv('ZHINEXUS_CREDENTIAL_FILE', file);
  for (const key of ['PLATFORM_API_URL', 'ZHINEXUS_API_URL', 'ZHINEXUS_API_TOKEN', 'PLATFORM_TOKEN', 'PLATFORM_API_TOKEN', 'ZHINEXUS_TOKEN']) vi.stubEnv(key, '');
  const requests: { path: string; authorization?: string; cookie?: string; proxyAuthorization?: string; contentType?: string; contentLength?: string; body: Buffer; proof?: string }[] = [];
  let intercept: ((path: string) => Promise<{ status?: number; body?: unknown; location?: string } | undefined>) | undefined;
  const renewed = jwt(7200);
  const server = createServer(tls, async (request, response) => {
    const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.from(chunk));
    requests.push({ path: request.url!, authorization: request.headers.authorization, cookie: request.headers.cookie, proxyAuthorization: request.headers['proxy-authorization'], contentType: request.headers['content-type'], contentLength: request.headers['content-length'], body: Buffer.concat(chunks), proof: request.headers['x-upload-proof'] as string | undefined });
    const custom = await intercept?.(request.url!);
    response.statusCode = custom?.status ?? 200; response.setHeader('content-type', 'application/json');
    if (custom?.location) response.setHeader('location', custom.location);
    const bodies: Record<string, unknown> = {
      '/v1/auth/oidc/cli': { issuer: origin + '/identity', audience: 'platform', clientId: 'cli', redirectUri: 'http://127.0.0.1:54321/callback', authorizationEndpoint: origin + '/identity/authorize', tokenEndpoint: origin + '/identity/token', passwordLoginEndpoint: origin + '/identity/login', scopes: [], generation: '0' },
      '/identity/login': { access_token: token, token_type: 'Bearer' },
      '/v1/auth/oidc/session': { authenticated: true, subject: 'publisher', roles: ['publisher'] },
      '/v1/publishing/options': { categories: [], components: [], packages: [] },
      '/v1/auth/oidc/renew': { accessToken: renewed, expiresIn: 7200 },
    };
    response.end(JSON.stringify(custom?.body ?? bodies[request.url!] ?? { state: 'READY' }));
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  cleanup.push(async () => { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); });
  const origin = 'https://127.0.0.1:' + (server.address() as { port: number }).port;
  return { root, file, origin, token, renewed, requests, intercept: (callback: NonNullable<typeof intercept>) => { intercept = callback; } };
}

it('keeps a CA snapshot after password login and uses it for later publishing and platform reads', async () => {
  const f = await fixture(); const source = join(f.root, 'custom-ca.pem'); await writeFile(source, caCertificate);
  await companyLogin({ apiOrigin: f.origin, method: 'password', username: 'alice', password: 'private-test-password', caFile: source, credentialFile: f.file });
  await rm(source);
  expect(JSON.parse(await readFile(f.file, 'utf8'))).toEqual({ apiOrigin: f.origin, accessToken: f.token, caCertificate });
  expect(await readFile(f.file, 'utf8')).not.toMatch(/private-test-password|alice|PRIVATE KEY/);
  expect((await publishingAccess(f.origin)).identity.subject).toBe('publisher');
  expect(await (await credentials.platformFetch(f.origin, f.origin + '/status')).json()).toEqual({ state: 'READY' });
  const match = await fetchComponentMatch({ apiUrl: f.origin, registryUrl: f.origin }, { apiToken: f.token }, { componentId: 'line' });
  expect(match).toEqual({ ok: true, body: { state: 'READY' } });
});

it('trusts the platform CA for storage uploads without forwarding platform credentials', async () => {
  const api = await fixture(), storage = await fixture(); vi.stubEnv('ZHINEXUS_CREDENTIAL_FILE', api.file);
  await companyLogin({ apiOrigin: api.origin, token: api.token, caFile, credentialFile: api.file });
  const body = new Uint8Array([0, 1, 255]);
  const response = await credentials.platformFetch(api.origin, storage.origin + '/object?signature=upload', { method: 'PUT', body, headers: { authorization: 'Bearer ' + api.token, cookie: 'session=platform-cookie', 'proxy-authorization': 'Basic platform-secret', 'x-upload-proof': 'kept' } });
  expect(response.status).toBe(200); await response.arrayBuffer();
  expect(storage.requests).toHaveLength(1);
  expect(storage.requests[0]).toMatchObject({ path: '/object?signature=upload', authorization: undefined, cookie: undefined, proxyAuthorization: undefined, body: Buffer.from([0, 1, 255]), proof: 'kept' });
  const form = new FormData(); form.append('tarball', new Blob([body]), 'package.tgz'); form.append('manifest', 'frozen');
  await (await credentials.platformFetch(api.origin, storage.origin + '/multipart', { method: 'POST', body: form })).arrayBuffer();
  expect(storage.requests[1]?.contentType).toMatch(/^multipart\/form-data; boundary=/);
  expect(storage.requests[1]?.body.includes(Buffer.from([0, 1, 255]))).toBe(true);
  expect(storage.requests[1]?.body.toString()).toContain('filename="package.tgz"');
  expect(storage.requests[1]?.body.toString()).toContain('frozen');
  await expect(credentials.platformFetch(storage.origin, storage.origin + '/untrusted')).rejects.toThrow();
});

it('rejects untrusted CAs and wrong hostnames before sending login credentials', async () => {
  const f = await fixture();
  for (const options of [{}, { caFile: join(certificates, 'other.pem') }, { apiOrigin: f.origin.replace('127.0.0.1', 'localhost'), caFile }]) {
    await expect(companyLogin({ apiOrigin: f.origin, token: f.token, credentialFile: f.file, ...options })).rejects.toThrow();
  }
  expect(f.requests).toEqual([]);
  await expect(readFile(f.file)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('publishes, refreshes upload URLs, resumes and queries status over the saved private CA', async () => {
  const api = await fixture(), storage = await fixture(); vi.stubEnv('ZHINEXUS_CREDENTIAL_FILE', api.file);
  await companyLogin({ apiOrigin: api.origin, token: api.token, caFile, credentialFile: api.file });
  const bundle = await createValidBundle('cli'), root = join(api.root, 'bundle');
  await mkdir(root);
  await writeFile(join(root, 'manifest.json'), JSON.stringify(bundle.manifest));
  for (const [relative, content] of bundle.files) {
    await mkdir(dirname(join(root, relative)), { recursive: true });
    await writeFile(join(root, relative), content);
  }
  const plan = (expired: boolean) => ({ uploadSessionId: 'tls-upload', files: bundle.manifest.files.map(file => ({ path: file.path, uploadUrl: storage.origin + '/' + encodeURIComponent(file.path), expiresAt: new Date(Date.now() + (expired ? -60_000 : 60_000)).toISOString() })) });
  api.intercept(async path => {
    if (path === '/v1/uploads') return { body: plan(true) };
    if (path === '/v1/uploads/tls-upload/refresh') return { body: plan(false) };
    if (path === '/v1/uploads/tls-upload/complete') return { body: { status: 'complete', verifiedFiles: bundle.manifest.files } };
    if (path === '/v1/releases') return { body: { jobId: 'tls-job', state: 'VALIDATING' } };
    if (path === '/v1/releases/tls-job') return { body: { state: 'READY', stage: 'READY', attempt: 0, missingArtifacts: [], pollAfterMs: 1 } };
    return undefined;
  });
  const options = { bundleDir: root, apiUrl: api.origin, pollIntervalMs: 1 };
  expect(await executeReleaseCommand(options)).toMatchObject({ ok: true, state: 'READY' });
  expect(await executeReleaseCommand(options)).toMatchObject({ ok: true, jobId: 'tls-job' });
  expect(await executeStatusCommand(options)).toMatchObject({ ok: true, status: { state: 'READY' } });
  expect(api.requests.filter(request => request.path === '/v1/uploads')).toHaveLength(1);
  expect(api.requests.filter(request => request.path.endsWith('/refresh'))).toHaveLength(1);
  expect(api.requests.every(request => request.authorization === 'Bearer ' + api.token)).toBe(true);
  expect(storage.requests).toHaveLength(bundle.manifest.files.length);
  for (const request of storage.requests) {
    expect(request.authorization).toBeUndefined();
    expect(request.contentLength).toBe(String(request.body.length));
    expect(request.body).toEqual(Buffer.from(bundle.files.get(decodeURIComponent(request.path.slice(1)))!));
  }
});

it('never follows platform or storage redirects even when the caller requests follow', async () => {
  const api = await fixture(), destination = await fixture(); vi.stubEnv('ZHINEXUS_CREDENTIAL_FILE', api.file);
  await companyLogin({ apiOrigin: api.origin, token: api.token, caFile, credentialFile: api.file });
  api.intercept(async () => ({ status: 307, location: destination.origin + '/leak', body: {} }));
  for (const origin of [api.origin, destination.origin]) {
    if (origin === destination.origin) destination.intercept(async () => ({ status: 302, location: api.origin + '/leak' }));
    await expect(credentials.platformFetch(api.origin, origin + '/redirect', { redirect: 'follow', headers: { authorization: 'Bearer ' + api.token } })).rejects.toThrow(/redirect/i);
  }
  expect(api.requests.map(request => request.path)).toEqual(['/v1/auth/oidc/session', '/redirect']);
  expect(destination.requests.map(request => request.path)).toEqual(['/redirect']);
});

it('renews concurrently over private TLS and keeps its saved CA for the next operation', async () => {
  const f = await fixture(jwt(120));
  await companyLogin({ apiOrigin: f.origin, token: f.token, caFile, credentialFile: f.file });
  expect(await Promise.all([credentials.resolvePlatformToken(f.origin), credentials.resolvePlatformToken(f.origin), credentials.resolvePlatformToken(f.origin)])).toEqual([f.renewed, f.renewed, f.renewed]);
  expect(f.requests.filter(request => request.path === '/v1/auth/oidc/renew')).toHaveLength(1);
  expect(JSON.parse(await readFile(f.file, 'utf8'))).toEqual({ apiOrigin: f.origin, accessToken: f.renewed, caCertificate });
  expect((await publishingAccess(f.origin)).token).toBe(f.renewed);
});

it('does not overwrite a concurrent same-token login with a different CA during renewal', async () => {
  const f = await fixture(jwt(120));
  await companyLogin({ apiOrigin: f.origin, token: f.token, caFile, credentialFile: f.file });
  let reached!: () => void, resume!: () => void;
  const arrived = new Promise<void>(done => { reached = done; }), continued = new Promise<void>(done => { resume = done; });
  f.intercept(async path => { if (path === '/v1/auth/oidc/renew') { reached(); await continued; } return undefined; });
  const renewal = credentials.resolvePlatformToken(f.origin);
  try {
    await Promise.race([arrived, renewal.then(() => { throw new Error('Renewal missed the private TLS endpoint'); })]);
    await credentials.savePlatformCredential(f.origin, f.token, f.file, otherCa);
  } finally { resume(); }
  expect(await renewal).toBe(f.renewed);
  expect(JSON.parse(await readFile(f.file, 'utf8'))).toEqual({ apiOrigin: f.origin, accessToken: f.token, caCertificate: otherCa });
});

it('reuses a saved CA in a new process and retains Node default extra roots when adding another CA', async () => {
  const f = await fixture();
  await companyLogin({ apiOrigin: f.origin, token: f.token, caFile, credentialFile: f.file });
  const doctor = pathToFileURL(resolve('packages/component-cli/src/project/doctor.ts')).href;
  const script = 'const { publishingAccess } = await import(' + JSON.stringify(doctor) + '); console.log((await publishingAccess(' + JSON.stringify(f.origin) + ')).identity.subject);';
  const child = (extraCa = '') => execFileAsync(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', script], { cwd: process.cwd(), env: { ...process.env, ZHINEXUS_CREDENTIAL_FILE: f.file, NODE_EXTRA_CA_CERTS: extraCa }, windowsHide: true });
  expect((await child()).stdout.trim()).toBe('publisher');
  await credentials.savePlatformCredential(f.origin, f.token, f.file, otherCa);
  expect((await child(caFile)).stdout.trim()).toBe('publisher');
}, 20_000);
