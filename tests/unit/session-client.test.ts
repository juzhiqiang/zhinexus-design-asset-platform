import { describe, expect, it, vi } from 'vitest';
import {
  createWebSessionClient,
  isValidOidcSessionPayload,
  parseTokenPayload,
  type SessionStorageAdapter,
} from '@company/contracts/session';

function makeToken(payload: Record<string, unknown>): string {
  const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  return `${b64({ alg: 'ES256', typ: 'JWT' })}.${b64(payload)}.sig`;
}

function memoryStorage(): SessionStorageAdapter & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v); },
    removeItem: (k) => { data.delete(k); },
  };
}

describe('@company/contracts/session shared web session client', () => {
  it('parses UTF-8 JWT payloads and validates OIDC session responses', () => {
    const token = makeToken({ sub: 'alice-张', roles: ['reader', 'publisher'], azp: 'cli', exp: 9999999999 });
    expect(parseTokenPayload(token)).toMatchObject({ sub: 'alice-张', roles: ['reader', 'publisher'], azp: 'cli' });
    expect(parseTokenPayload('not-a-jwt')).toBeNull();
    expect(isValidOidcSessionPayload({ authenticated: true, subject: 'alice', roles: ['reader'] })).toBe(true);
    expect(isValidOidcSessionPayload({ authenticated: false, subject: 'alice', roles: ['reader'] })).toBe(false);
    expect(isValidOidcSessionPayload({ authenticated: true, subject: 'alice', roles: [123] })).toBe(false);
  });

  it('isolates storage keys, drops expired JWT tokens, and deduplicates concurrent OIDC session checks', async () => {
    const storage = memoryStorage();
    let nowMs = 1_700_000_000_000;
    let resolveFetch!: (res: Response) => void;
    const fetchFn = vi.fn(() => new Promise<Response>((resolve) => { resolveFetch = resolve; }));

    const client = createWebSessionClient({
      apiOrigin: 'https://api.example.com/',
      storageKey: 'zhinexus_test_auth',
      target: 'gallery',
      storage: () => storage,
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => nowMs,
    });

    expect(client.apiOrigin).toBe('https://api.example.com');
    expect(client.companyLoginUrl).toBe('https://api.example.com/v1/auth/oidc/start?target=gallery');

    // Concurrent loadCompanySession calls share a single fetch
    const p1 = client.loadCompanySession();
    const p2 = client.loadCompanySession();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    resolveFetch(new Response(JSON.stringify({ authenticated: true, subject: 'oidc:alice', roles: ['reader'] }), { status: 200 }));
    const [s1, s2] = await Promise.all([p1, p2]);
    expect(s1).toEqual({ token: '__session__', subject: 'oidc:alice', roles: ['reader'], channel: 'web' });
    expect(s2).toEqual(s1);
    expect(client.getAuthHeaders(s1)).toEqual({});
    expect(client.getAuthCredentials(s1)).toBe('include');

    // Save a Bearer token and verify expiry enforcement
    const expSec = Math.floor(nowMs / 1000) + 60;
    const jwt = makeToken({ sub: 'bob', roles: ['maintainer'], exp: expSec });
    const saved = client.saveSession(jwt);
    expect(saved).toEqual({ token: jwt, subject: 'bob', roles: ['maintainer'], channel: 'web' });
    expect(client.getAuthHeaders(saved)).toEqual({ authorization: `Bearer ${jwt}` });
    expect(client.getAuthCredentials(saved)).toBe('omit');
    expect(client.getStoredSession()).toEqual(saved);

    // Advance past exp -> automatically evicted
    nowMs = expSec * 1000 + 1000;
    expect(client.getStoredSession()).toBeNull();
    expect(storage.data.has('zhinexus_test_auth')).toBe(false);
  });

  it('blocks session reads while logout is in flight and invalidates stale in-flight OIDC reads', async () => {
    const storage = memoryStorage();
    let resolveSession!: (res: Response) => void;
    let resolveLogout!: (res: Response) => void;
    const fetchFn = vi.fn((url: string) => {
      if (url.endsWith('/logout')) return new Promise<Response>((resolve) => { resolveLogout = resolve; });
      return new Promise<Response>((resolve) => { resolveSession = resolve; });
    });

    const client = createWebSessionClient({
      apiOrigin: 'https://api.example.com',
      storageKey: 'zhinexus_logout_test',
      target: 'admin',
      storage: () => storage,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const inflight = client.loadCompanySession();
    client.clearSession();
    expect(client.getStoredSession()).toBeNull();
    expect(await client.loadCompanySession()).toBeNull();

    // Even if the stale session response arrives later, it must be ignored
    resolveSession(new Response(JSON.stringify({ authenticated: true, subject: 'stale', roles: ['reader'] }), { status: 200 }));
    expect(await inflight).toBeNull();

    resolveLogout(new Response(null, { status: 204 }));
    await new Promise((r) => setTimeout(r, 10));
  });
});
