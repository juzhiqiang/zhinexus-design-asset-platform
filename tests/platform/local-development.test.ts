import { expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { platformHarness } from './http-support.js';
import { validateManagedAccountAuditResponse } from '@company/contracts';

const credentials = { username: 'admin', password: 'ZhinexusAdmin!2026' };

it('preview activation survives a development restart while configured OIDC still blocks development bootstrap', async () => {
  const h = await platformHarness({ oidc: undefined, keyResolver: undefined, devAdmin: credentials });
  try {
    const preview = randomUUID();
    await h.db.query("INSERT INTO access_revisions(id,section,config) VALUES ($1,'preview','{}')", [preview]);
    await h.db.query("UPDATE access_active SET active_revision_id=$1 WHERE section='preview'", [preview]);
    await h.restart();
    expect((await h.request('/identity/login', credentials)).status).toBe(200);
    const oidc = randomUUID();
    await h.db.query("INSERT INTO access_revisions(id,section,config) VALUES ($1,'oidc','{}')", [oidc]);
    await h.db.query("UPDATE access_active SET active_revision_id=$1 WHERE section='oidc'", [oidc]);
    await expect(h.restart()).rejects.toThrow('UNAUTHENTICATED');
  } finally { await h.close(); }
});

it('local development uses persistent accounts for login, member management and access settings', async () => {
  const h = await platformHarness({ oidc: undefined, keyResolver: undefined, devAdmin: credentials });
  try {
    const login = async (body = credentials) => {
      const response = await h.request('/identity/login', body);
      expect(response.status, JSON.stringify(await response.clone().json())).toBe(200);
      return (await response.json()).access_token as string;
    };
    const token = await login();
    const members = await h.request('/v1/managed-accounts?page=1&pageSize=20', undefined, token, 'GET');
    expect(members.status).toBe(200);
    const directory = await members.json();
    expect(directory.items).toEqual(expect.arrayContaining([expect.objectContaining({ username: 'admin', administrator: true })]));
    const adminId = directory.items.find((account: { username: string }) => account.username === 'admin').id;
    expect((await h.db.query("SELECT target_id,data FROM audit_events WHERE subject='deployment:local-development'")).rows).toEqual([
      { target_id: adminId, data: { username: 'admin', result: 'passed', administrator: true } },
    ]);
    const audit = await h.request('/v1/managed-accounts/audit', undefined, token, 'GET');
    expect(audit.status).toBe(200);
    expect(validateManagedAccountAuditResponse(await audit.json()).ok).toBe(true);
    expect((await h.request('/v1/access-settings', undefined, token, 'GET')).status).toBe(200);

    await h.request('/identity/password', { username: 'admin', current_password: credentials.password, new_password: 'ChangedAdmin!2026' });
    await h.restart();
    expect((await h.request('/v1/managed-accounts', undefined, token, 'GET')).status).toBe(200);
    expect((await h.request('/identity/login', credentials)).status).toBe(401);
    const current = await login({ username: 'admin', password: 'ChangedAdmin!2026' });
    const created = await h.request('/v1/managed-accounts', { username: 'local.member', displayName: '本地成员', roles: ['reader'] }, current);
    expect(created.status).toBe(201);
    const member = await created.json();
    await h.platform().identityWorker!.tick();
    expect((await h.request(`/v1/managed-accounts/${member.id}/password`, { expectedRevision: '0', password: 'TemporaryMember!2026' }, current)).status).toBe(200);
    const memberLogin = await h.request('/identity/login', { username: 'local.member', password: 'TemporaryMember!2026', new_password: 'ChangedMember!2026' });
    expect(memberLogin.status).toBe(200);
    const memberToken = (await memberLogin.json()).access_token;
    const memberSession = await h.request('/v1/auth/oidc/session', undefined, memberToken, 'GET');
    expect(memberSession.status).toBe(200);
    expect(await memberSession.json()).toMatchObject({ username: 'local.member', displayName: '本地成员', roles: ['reader'] });
    const detail = await (await h.request(`/v1/managed-accounts/${member.id}`, undefined, current, 'GET')).json();
    expect((await h.request(`/v1/managed-accounts/${member.id}/disable`, { expectedRevision: detail.desiredRevision }, current)).status).toBe(200);
    expect((await h.request('/v1/auth/oidc/session', undefined, memberToken, 'GET')).status).toBe(403);
    await h.restart();
    expect((await h.request('/identity/login', { username: 'local.member', password: 'ChangedMember!2026' })).status).toBe(403);
  } finally { await h.close(); }
});

it.each(['admin', 'gallery'] as const)('local %s OIDC completes PKCE with a real HTTP session and CSRF checks', async target => {
  const h = await platformHarness({ oidc: undefined, keyResolver: undefined, devAdmin: credentials });
  try {
    const start = await fetch(h.origin() + '/v1/auth/oidc/start?target=' + target, { redirect: 'manual' });
    expect(start.status).toBe(303);
    const url = new URL(start.headers.get('location')!);
    const loginOrigin = target === 'admin' ? 'http://127.0.0.1:5177' : 'http://127.0.0.1:5173';
    expect(url.origin + url.pathname).toBe(loginOrigin + '/login');
    const cookie = start.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^zhinexus-dev-oidc=/);
    expect(cookie).not.toContain('Secure');
    const formHeaders = { 'Content-Type': 'application/x-www-form-urlencoded', cookie: cookie.split(';')[0]!, Origin: loginOrigin };
    const formBody = { ...Object.fromEntries(url.searchParams), ...credentials };
    for (const [headers, body] of [
      [{ ...formHeaders, cookie: '' }, formBody],
      [{ ...formHeaders, cookie: 'zhinexus-dev-oidc=' + 'x'.repeat(43) }, formBody],
      [{ ...formHeaders, Origin: 'https://evil.example.com' }, formBody],
      [formHeaders, { ...formBody, nonce: 'x'.repeat(43) }],
      [formHeaders, { ...formBody, nonce: '' }],
      [formHeaders, { ...formBody, code_challenge: 'x'.repeat(43) }],
    ] as const) {
      const invalid = await fetch(h.origin() + '/identity/authorize', { method: 'POST', redirect: 'manual', headers, body: new URLSearchParams(body) });
      expect(invalid.status).toBe(400);
    }
    expect((await h.db.query('SELECT count(*) FROM local_authorization_codes')).rows[0]?.count).toBe('0');
    const rejected = await fetch(h.origin() + '/identity/authorize', { method: 'POST', redirect: 'manual', headers: { ...formHeaders, Accept: 'text/html' }, body: new URLSearchParams({ ...Object.fromEntries(url.searchParams), username: 'admin', password: 'wrong-password' }) });
    expect(rejected.status).toBe(303);
    const retry = new URL(rejected.headers.get('location')!);
    expect(retry.origin + retry.pathname).toBe(loginOrigin + '/login');
    expect(retry.searchParams.get('reason')).toBe('credentials');
    expect(retry.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:3000/v1/auth/oidc/callback');
    const authorization = await fetch(h.origin() + '/identity/authorize', { method: 'POST', redirect: 'manual', headers: formHeaders, body: new URLSearchParams({ ...Object.fromEntries(url.searchParams), ...credentials }) });
    expect(authorization.status).toBe(303);
    const callback = new URL(authorization.headers.get('location')!);
    const response = await fetch(h.origin() + callback.pathname + callback.search, { redirect: 'manual', headers: { cookie: cookie.split(';')[0]! } });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(target === 'admin' ? 'http://127.0.0.1:5177/upload' : 'http://127.0.0.1:5173/library');
    const session = response.headers.get('set-cookie')!;
    expect(session).toMatch(/^zhinexus-dev-platform=/);
    expect(session).toContain('HttpOnly');
    expect(session).toContain('SameSite=Lax');
    expect(Number(/Max-Age=(\d+)/.exec(session)?.[1])).toBeGreaterThan(7100);
    expect(Number(/Max-Age=(\d+)/.exec(session)?.[1])).toBeLessThanOrEqual(7200);
    const headers = { cookie: session.split(';')[0]! };
    const sessionInfo = await fetch(h.origin() + '/v1/auth/oidc/session', { headers });
    expect(sessionInfo.status).toBe(200);
    expect(await sessionInfo.json()).toMatchObject({ authenticated: true, username: 'admin', displayName: '本地管理员' });
    // Browser history can revisit the one-time callback after a successful login.
    const callbackPath = callback.pathname + callback.search;
    const replayHeaders = { cookie: cookie.split(';')[0]! + '; ' + session.split(';')[0]!, Accept: 'text/html' };
    const revisited = await fetch(h.origin() + callbackPath, { redirect: 'manual', headers: replayHeaders });
    expect(revisited.status).toBe(303);
    expect(revisited.headers.get('location')).toBe(loginOrigin + '/login?reason=invalid-request');
    expect(revisited.headers.get('set-cookie')).toBeNull();
    expect(revisited.headers.get('cache-control')).toBe('no-store');
    expect(revisited.headers.get('referrer-policy')).toBe('no-referrer');
    expect((await h.db.query('SELECT event,data FROM audit_events WHERE request_id=$1', [revisited.headers.get('x-request-id')])).rows).toContainEqual({ event: 'AUTH_DENIED', data: { code: 'UNAUTHENTICATED' } });
    expect((await h.db.query('SELECT count(*) FROM oidc_sessions')).rows[0]?.count).toBe('1');
    expect((await fetch(h.origin() + '/v1/auth/oidc/session', { headers })).status).toBe(200);
    const apiReplay = await fetch(h.origin() + callbackPath, { redirect: 'manual', headers: { ...replayHeaders, Accept: 'application/json' } });
    expect(apiReplay.status).toBe(401);
    expect(await apiReplay.json()).toMatchObject({ code: 'UNAUTHENTICATED' });
    // Missing/duplicate cookies and attacker-controlled return URLs cannot choose a redirect.
    for (const [suffix, browserCookie] of [
      ['', ''],
      ['', cookie.split(';')[0]! + '; ' + cookie.split(';')[0]!],
      ['&state=another&target=admin&redirect_uri=https://evil.example.com', ''],
    ]) {
      const invalid = await fetch(h.origin() + callbackPath + suffix, { redirect: 'manual', headers: { Accept: 'text/html', cookie: browserCookie! } });
      expect(invalid.status).toBe(303);
      expect(invalid.headers.get('location')).toBe('http://127.0.0.1:5173/login?reason=invalid-request');
      expect(invalid.headers.get('set-cookie')).toBeNull();
    }
    expect((await fetch(h.origin() + '/v1/auth/oidc/renew', { method: 'POST', headers: { ...headers, Origin: 'http://127.0.0.1:5177' } })).status).toBe(401);
    expect((await fetch(h.origin() + '/v1/auth/oidc/logout', { method: 'POST', headers })).status).toBe(403);
    expect((await fetch(h.origin() + '/v1/auth/oidc/logout', { method: 'POST', headers: { ...headers, Origin: 'http://127.0.0.1:5177' } })).status).toBe(200);
    expect((await fetch(h.origin() + '/v1/auth/oidc/session', { headers })).status).toBe(401);
    const loggedOutReplay = await fetch(h.origin() + callbackPath, { redirect: 'manual', headers: replayHeaders });
    expect(loggedOutReplay.status).toBe(303);
    expect(loggedOutReplay.headers.get('location')).toBe(loginOrigin + '/login?reason=invalid-request');
    expect((await h.db.query('SELECT count(*) FROM oidc_sessions')).rows[0]?.count).toBe('0');
    const replay = await fetch(h.origin() + '/identity/authorize', { method: 'POST', redirect: 'manual', headers: { ...formHeaders, Accept: 'text/html' }, body: new URLSearchParams(formBody) });
    expect(replay.headers.get('location')).toBe(loginOrigin + '/login?reason=invalid-request');
    const fresh = await fetch(h.origin() + '/v1/auth/oidc/start?target=' + target, { redirect: 'manual' });
    const freshCookie = fresh.headers.get('set-cookie')!.split(';')[0]!;
    const freshParams = new URL(fresh.headers.get('location')!).searchParams;
    const otherAttemptReplay = await fetch(h.origin() + callbackPath, { redirect: 'manual', headers: { Accept: 'text/html', cookie: freshCookie } });
    expect(otherAttemptReplay.status).toBe(303);
    expect(otherAttemptReplay.headers.get('set-cookie')).toBeNull();
    const recovered = await fetch(h.origin() + '/identity/authorize', { method: 'POST', redirect: 'manual', headers: { ...formHeaders, cookie: freshCookie, Accept: 'text/html' }, body: new URLSearchParams({ ...Object.fromEntries(freshParams), ...credentials }) });
    expect(recovered.status).toBe(303);
    const recoveredCallback = new URL(recovered.headers.get('location')!);
    const recoveredSession = await fetch(h.origin() + recoveredCallback.pathname + recoveredCallback.search, { redirect: 'manual', headers: { cookie: freshCookie, Accept: 'text/html' } });
    expect(recoveredSession.status).toBe(303);
    expect(recoveredSession.headers.get('location')).toBe(loginOrigin + (target === 'admin' ? '/upload' : '/library'));
    expect(recoveredSession.headers.get('set-cookie')).toMatch(/^zhinexus-dev-platform=/);
    const expiring = await fetch(h.origin() + '/v1/auth/oidc/start?target=' + target, { redirect: 'manual' });
    await h.db.query("UPDATE oidc_attempts SET expires_at=clock_timestamp()-interval '1 second'");
    const expired = await fetch(h.origin() + '/identity/authorize', { method: 'POST', redirect: 'manual', headers: { ...formHeaders, cookie: expiring.headers.get('set-cookie')!.split(';')[0]! }, body: new URLSearchParams({ ...Object.fromEntries(new URL(expiring.headers.get('location')!).searchParams), ...credentials }) });
    expect(expired.status).toBe(400);
    const expiredCallback = await fetch(h.origin() + '/v1/auth/oidc/callback?' + new URLSearchParams({ state: new URL(expiring.headers.get('location')!).searchParams.get('state')!, code: 'expired' }), {
      redirect: 'manual', headers: { Accept: 'text/html', cookie: expiring.headers.get('set-cookie')!.split(';')[0]! },
    });
    expect(expiredCallback.status).toBe(303);
    expect(expiredCallback.headers.get('location')).toBe(loginOrigin + '/login?reason=invalid-request');
  } finally { await h.close(); }
});
