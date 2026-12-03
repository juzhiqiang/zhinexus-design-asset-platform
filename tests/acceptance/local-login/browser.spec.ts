import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { connect } from 'node:net';
import type { Duplex } from 'node:stream';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect as browserExpect } from '@playwright/test';
import { expect, it } from 'vitest';
import { platformHarness } from '../../platform/http-support.js';
import { hashPassword } from '../../../apps/api/dist/identity/local/password.js';
import { managedPlatformSubject } from '../../../apps/api/dist/accounts/service.js';

const nginxImage = 'nginx@sha256:124b44bfc9ccd1f3cedf4b592d4d1e8bddb78b51ec2ed5056c52d3692baebc19';
const port = 19443, publicPort = 19444, nextPort = 19473;
const apiOrigin = `https://api.platform.test:${port}`, galleryOrigin = `https://gallery.platform.test:${port}`;
const adminOrigin = `https://admin.platform.test:${port}`, issuer = apiOrigin + '/identity';

it('logs into the production Gallery through real HTTPS Nginx, persists the name and logs out', async () => {
  // Build with NEXT_PUBLIC_PLATFORM_API_URL=https://api.platform.test:19443 before this isolated acceptance.
  const directory = await mkdtemp(join(tmpdir(), 'zh-local-login-'));
  const container = 'zh-local-login-' + randomUUID().slice(0, 8);
  const containers: string[] = [];
  let next: ChildProcess | undefined;
  let h: Awaited<ReturnType<typeof platformHarness>> | undefined;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let bridge: ReturnType<typeof createServer> | undefined, proxy: ReturnType<typeof createServer> | undefined;
  const tunnels = new Set<Duplex>();
  try {
    expect(existsSync('apps/gallery/dist/BUILD_ID'), 'Build the production Gallery first').toBe(true);
    const openssl = process.platform === 'win32' ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl';
    execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(directory, 'key.pem'), '-out', join(directory, 'cert.pem'), '-days', '1', '-subj', '/CN=local-login-test', '-addext', 'subjectAltName=DNS:*.platform.test,IP:127.0.0.1'], { stdio: 'ignore', windowsHide: true });
    const ca = await readFile(join(directory, 'cert.pem'), 'utf8');
    const config = { issuer, audience: 'platform-api', webClientId: 'web', cliClientId: 'cli', webRedirectUri: apiOrigin + '/v1/auth/oidc/callback', cliRedirectUri: 'http://127.0.0.1:23456/callback', roleClaim: 'roles', roleMapping: { reader: 'reader', publisher: 'publisher', maintainer: 'maintainer' } };
    h = await platformHarness({ galleryOrigin, adminOrigin, keyResolver: undefined,
      oidc: { issuer, audience: config.audience, jwksUri: issuer + '/jwks', webClientIds: ['web'], cliClientIds: ['cli'] },
      managedAccounts: { issuer, realm: 'local' }, localIdentity: { issuer, audience: config.audience, webClientId: 'web', cliClientId: 'cli', webRedirectUris: [config.webRedirectUri], cliRedirectUris: [config.cliRedirectUri] },
      access: { apiOrigin, ca, administrators: [{ issuer, subject: 'operator' }], outbound: [{ hostname: 'api.platform.test', port, networks: ['127.0.0.1/32'] }], initialOidc: config },
      accessLookup: async () => [{ address: '127.0.0.1', family: 4 }],
    });
    expect((await h.request('/identity/jwks', undefined, undefined, 'GET')).status).toBe(200);
    const accountId = randomUUID(), username = 'acceptance.reader';
    const temporaryPassword = 'AcceptanceTemp!2026', password = 'AcceptanceChanged!2026';
    await h.db.query('INSERT INTO managed_accounts(id,issuer,subject,platform_subject,username,display_name,roles,enabled,administrator) VALUES ($1,$2,$3,$4,$3,$5,$6,true,false)', [accountId, issuer, username, managedPlatformSubject(issuer, username), '预发布测试成员', ['reader']]);
    await h.db.query('INSERT INTO local_credentials(account_id,password_hash,must_change) VALUES ($1,$2,true)', [accountId, await hashPassword(temporaryPassword)]);

    bridge = createServer((request, response) => {
      const upstream = httpRequest(h!.origin() + request.url, { method: request.method, headers: request.headers }, reply => { response.writeHead(reply.statusCode!, reply.headers); reply.pipe(response); });
      upstream.on('error', () => { response.statusCode = 502; response.end(); }); request.pipe(upstream);
    });
    await new Promise<void>(done => bridge!.listen(0, '0.0.0.0', done));
    const bridgePort = (bridge.address() as { port: number }).port;
    next = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'start', '--hostname', '0.0.0.0', '--port', String(nextPort)], { cwd: resolve('apps/gallery'), env: { ...process.env, NODE_ENV: 'production', NEXT_PUBLIC_PLATFORM_API_URL: apiOrigin }, stdio: 'ignore', windowsHide: true });
    await expect.poll(async () => { try { return (await fetch(`http://127.0.0.1:${nextPort}/login`)).status; } catch { return 0; } }, { timeout: 20_000 }).toBe(200);
    const source = (await readFile('infra/gateway/gallery-public.conf', 'utf8'))
      .replaceAll('api.assets.example.com', 'api.platform.test').replaceAll('assets.example.com', 'gallery.platform.test')
      .replaceAll('127.0.0.1:5173', 'host.docker.internal:' + nextPort).replaceAll('127.0.0.1:3000', 'host.docker.internal:' + bridgePort)
      .replaceAll('/run/secrets/gallery-fullchain.pem', '/fixtures/cert.pem').replaceAll('/run/secrets/gallery-key.pem', '/fixtures/key.pem')
      .replaceAll('203.0.113.0/24 1;', '172.16.0.0/12 1;');
    for (const [name, listenPort, configSource] of [
      [container, port, source],
      [container + '-public', publicPort, source.replaceAll('172.16.0.0/12 1;', '203.0.113.0/24 1;')],
    ] as const) {
      await writeFile(join(directory, name + '.conf'), 'events {}\nhttp {\n' + configSource + '\n}\n');
      execFileSync('docker', ['run', '-d', '--name', name, '-p', `127.0.0.1:${listenPort}:443`, '--mount', `type=bind,source=${directory},target=/fixtures,readonly`, nginxImage, 'nginx', '-g', 'daemon off;', '-c', '/fixtures/' + name + '.conf'], { stdio: 'ignore', windowsHide: true });
      containers.push(name);
    }

    // Resolve only these test names; never edit hosts files or disable API certificate validation.
    proxy = createServer((_request, response) => { response.statusCode = 403; response.end(); });
    proxy.on('connect', (request, socket, head) => {
      if (!['gallery.platform.test', 'api.platform.test', 'admin.platform.test'].some(host => request.url === `${host}:${port}`)) { socket.destroy(); return; }
      // Browsers use the untrusted edge; the API's split DNS still reaches the trusted token edge.
      const upstream = connect(publicPort, '127.0.0.1', () => { socket.write('HTTP/1.1 200 Connection Established\r\n\r\n'); upstream.write(head); socket.pipe(upstream); upstream.pipe(socket); });
      tunnels.add(upstream); tunnels.add(socket);
      upstream.on('close', () => { tunnels.delete(upstream); socket.destroy(); });
      upstream.on('error', () => socket.destroy()); socket.on('error', () => upstream.destroy());
      socket.on('close', () => { tunnels.delete(socket); upstream.destroy(); });
    });
    await new Promise<void>(done => proxy!.listen(0, '127.0.0.1', done));
    browser = await chromium.launch();
    const context = await browser.newContext({ ignoreHTTPSErrors: true, proxy: { server: `http://127.0.0.1:${(proxy.address() as { port: number }).port}` } });
    const originalCredential = (await h.db.query('SELECT password_hash,must_change FROM local_credentials WHERE account_id=$1', [accountId])).rows;
    const cliAttempt = await context.request.post(apiOrigin + '/identity/authorize', { maxRedirects: 0,
      headers: { accept: 'application/json', origin: adminOrigin, 'x-platform-login-scope': 'internal', 'x-forwarded-for': '172.18.0.1' },
      form: { client_id: 'cli', redirect_uri: config.cliRedirectUri, state: 's'.repeat(43), code_challenge: 'c'.repeat(43), username, password: temporaryPassword, new_password: password },
    });
    expect(cliAttempt.status()).toBe(403);
    expect((await h.db.query('SELECT password_hash,must_change FROM local_credentials WHERE account_id=$1', [accountId])).rows).toEqual(originalCredential);
    expect((await h.db.query('SELECT count(*) FROM local_authorization_codes')).rows[0]?.count).toBe('0');
    await context.request.dispose();
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(galleryOrigin + '/library');
    await h.platform().companyOidc!.metadata(config);
    const started = page.waitForResponse(response => response.url() === apiOrigin + '/v1/auth/oidc/start?target=gallery');
    await page.locator('header').getByRole('link', { name: '登录', exact: true }).click();
    const startResponse = await started;
    expect(startResponse.status(), startResponse.status() === 303 ? '' : await startResponse.text()).toBe(303);
    await page.waitForURL(galleryOrigin + '/login?**');
    const loginPage = await page.reload();
    expect(loginPage!.headers()['cache-control']).toContain('no-store');
    expect(loginPage!.headers()['referrer-policy']).toBe('strict-origin');
    expect(loginPage!.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    await browserExpect(page.getByLabel('用户名', { exact: true })).toBeVisible();
    const oldLoginUrl = page.url();
    await mkdir('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/local-login-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/local-login-mobile.png', fullPage: true });
    await page.getByLabel('用户名', { exact: true }).fill(username);
    await page.getByLabel('密码', { exact: true }).fill('incorrect');
    const submitted = page.waitForRequest(request => request.url() === apiOrigin + '/identity/authorize');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    expect(await (await submitted).headerValue('origin')).toBe(galleryOrigin);
    const credentialError = page.locator('form').getByRole('alert');
    await browserExpect(credentialError).toHaveText('用户名或密码不正确，请重试。');
    await browserExpect(credentialError).toBeVisible();
    await browserExpect(credentialError).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await browserExpect(credentialError).toHaveCSS('border-top-style', 'none');
    await browserExpect(credentialError).toHaveCSS('font-size', '13px');
    await browserExpect(credentialError).toHaveCSS('color', 'rgb(255, 180, 185)');
    await browserExpect(page.getByLabel('用户名', { exact: true })).toHaveValue(username);
    await browserExpect(page.getByLabel('密码', { exact: true })).toHaveValue('');
    await page.screenshot({ path: 'test-results/local-login-inline-error.png', fullPage: true });
    expect(new URL(page.url()).origin).toBe(galleryOrigin);
    await page.getByLabel('密码', { exact: true }).fill(temporaryPassword);
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await browserExpect(page.locator('main').getByRole('alert')).toContainText('首次登录');
    await page.getByLabel('临时密码', { exact: true }).fill(temporaryPassword);
    await page.getByLabel('新密码', { exact: true }).fill(password);
    const callbackResult = page.waitForResponse(response => response.url().startsWith(apiOrigin + '/v1/auth/oidc/callback?'));
    await page.getByRole('button', { name: '设置密码并登录' }).click();
    const callbackResponse = await callbackResult;
    expect(callbackResponse.status(), callbackResponse.status() === 303 ? '' : await callbackResponse.text()).toBe(303);
    await page.waitForURL(galleryOrigin + '/library');
    await browserExpect(page.getByTestId('header-user-name')).toHaveText('预发布测试成员');
    await page.reload();
    await browserExpect(page.getByTestId('header-user-name')).toHaveText('预发布测试成员');
    expect((await context.cookies(apiOrigin)).find(cookie => cookie.name === '__Host-platform')).toMatchObject({ domain: 'api.platform.test', secure: true, httpOnly: true, path: '/' });
    expect((await context.cookies(galleryOrigin)).some(cookie => cookie.name === '__Host-platform')).toBe(false);
    // A valid session skips login when returning to a stale form or consumed callback.
    await page.goBack();
    await browserExpect(page).toHaveURL(galleryOrigin + '/library');
    await browserExpect(page.getByTestId('header-user-name')).toHaveText('预发布测试成员');
    await page.goto(oldLoginUrl);
    await browserExpect(page).toHaveURL(galleryOrigin + '/library');
    await page.goto(callbackResponse.url());
    await browserExpect(page).toHaveURL(galleryOrigin + '/library');
    await browserExpect(page.getByTestId('header-user-name')).toHaveText('预发布测试成员');
    await page.getByTestId('header-user-trigger').click();
    const [firstLogout] = await Promise.all([
      page.waitForResponse(response => response.url() === apiOrigin + '/v1/auth/oidc/logout'),
      page.getByTestId('header-account-panel').getByRole('button', { name: '退出登录' }).click(),
    ]);
    expect(firstLogout.status()).toBe(200);
    await browserExpect(page.getByTestId('library-unauthenticated')).toBeVisible();
    // Without a valid session the old form must still be rejected, then allow a fresh login.
    await page.goto(oldLoginUrl);
    await page.getByLabel('用户名', { exact: true }).fill(username);
    await page.getByLabel('密码', { exact: true }).fill(password);
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await page.waitForURL(galleryOrigin + '/login?reason=invalid-request');
    await browserExpect(page.locator('main').getByRole('alert')).toContainText('已过期');
    await browserExpect(page.locator('main').getByRole('alert')).not.toContainText('密码不正确');
    await page.getByRole('link', { name: '重新登录', exact: true }).click();
    await page.waitForURL(galleryOrigin + '/login?**');
    expect(new URL(page.url()).searchParams.get('state')).not.toBe(new URL(oldLoginUrl).searchParams.get('state'));
    await page.getByLabel('用户名', { exact: true }).fill(username);
    await page.getByLabel('密码', { exact: true }).fill(password);
    const repeatedCallback = page.waitForResponse(response => response.url().startsWith(apiOrigin + '/v1/auth/oidc/callback?'));
    await page.getByRole('button', { name: '登录', exact: true }).click();
    const repeatedResponse = await repeatedCallback;
    expect(repeatedResponse.status()).toBe(303);
    await page.waitForURL(galleryOrigin + '/library');
    await browserExpect(page.getByTestId('header-user-name')).toHaveText('预发布测试成员');
    // Revisiting the consumed callback must not display a raw UNAUTHENTICATED document.
    await page.goto(repeatedResponse.url());
    await browserExpect(page).toHaveURL(galleryOrigin + '/library');
    await browserExpect(page.getByTestId('header-user-name')).toHaveText('预发布测试成员');
    await page.getByTestId('header-user-trigger').click();
    const [logout] = await Promise.all([
      page.waitForResponse(response => response.url() === apiOrigin + '/v1/auth/oidc/logout'),
      page.getByTestId('header-account-panel').getByRole('button', { name: '退出登录' }).click(),
    ]);
    expect(logout.status()).toBe(200);
    await browserExpect(page.getByTestId('library-unauthenticated')).toBeVisible();
    await page.reload();
    await browserExpect(page.locator('header').getByRole('link', { name: '登录', exact: true })).toBeVisible();
    expect((await context.cookies(apiOrigin)).some(cookie => cookie.name === '__Host-platform')).toBe(false);
    await page.goto(galleryOrigin + '/login');
    await browserExpect(page.getByRole('link', { name: '开始登录', exact: true })).toBeVisible();
    await browserExpect(page).toHaveURL(galleryOrigin + '/login');
    expect(errors).toEqual([]);
    const log = containers.map(name => execFileSync('docker', ['exec', name, 'cat', '/var/log/nginx/api-access.log', '/var/log/nginx/gallery-access.log'], { encoding: 'utf8', windowsHide: true })).join('\n');
    expect(log).not.toMatch(/state=|code=|password=|AcceptanceTemp|AcceptanceChanged/);
  } finally {
    await browser?.close();
    for (const socket of tunnels) socket.destroy();
    if (proxy) await new Promise<void>(done => proxy!.close(() => done()));
    for (const name of containers) execFileSync('docker', ['rm', '--force', name], { stdio: 'ignore', windowsHide: true });
    if (next && next.exitCode === null) { const stopped = new Promise<void>(done => next!.once('exit', () => done())); next.kill(); await stopped; }
    if (bridge) { bridge.closeAllConnections(); await new Promise<void>(done => bridge!.close(() => done())); }
    await h?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
