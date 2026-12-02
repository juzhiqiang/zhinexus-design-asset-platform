import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPreviewGrant } from '../../apps/gallery/app/lib/preview-client.js';
import { requestPublicPreviewGrant, validateGalleryPreviewGrant } from '../../apps/gallery/app/lib/preview-validation.js';
import { runStrictModeSafeEffect, type PendingRequestSlot } from '../../apps/gallery/app/lib/strict-request.js';

const releaseId = '12345678-1234-4234-8234-123456789abc';
const token = 'a'.repeat(43);
const future = new Date(Date.now() + 300_000).toISOString();

describe('gallery preview-client public anonymous access & origin validation', () => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      globalThis.window = originalWindow;
    }
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('requests a public preview grant without login, cookies, or Authorization header', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    (globalThis as { window?: unknown }).window = {
      location: {
        protocol: 'https:',
        hostname: 'gallery.example.com',
        port: '',
        origin: 'https://gallery.example.com',
      },
    };
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          bootstrapUrl: `https://r-${releaseId}.preview.assets.test/bootstrap?grant=${token}`,
          expiresAt: future,
          mode: 'domain',
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const grant = await requestPublicPreviewGrant(releaseId, new AbortController().signal, 'https://api.example.com');
    expect(grant).toEqual({
      url: `https://r-${releaseId}.preview.assets.test/bootstrap?grant=${token}`,
      variantReleaseId: releaseId,
      isolation: 'domain',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(/\/v1\/preview-grants$/);
    expect(calls[0]!.init?.credentials).toBe('omit');
    const headers = new Headers(calls[0]!.init?.headers);
    expect(headers.get('authorization')).toBeNull();
  });

  it('accepts local loopback HTTP preview only when gallery runs on local loopback HTTP, and rejects HTTP on HTTPS origins', () => {
    const localGrant = {
      bootstrapUrl: `http://127.0.0.1:3001/bootstrap?grant=${token}`,
      expiresAt: future,
      mode: 'ip-port' as const,
    };

    expect(
      validateGalleryPreviewGrant(
        localGrant,
        releaseId,
        { protocol: 'http:', hostname: '127.0.0.1', port: '5173', origin: 'http://127.0.0.1:5173' },
        'http://127.0.0.1:3000',
      ),
    ).toEqual({
      url: localGrant.bootstrapUrl,
      variantReleaseId: releaseId,
      isolation: 'ip-port',
    });

    expect(
      validateGalleryPreviewGrant(
        localGrant,
        releaseId,
        { protocol: 'http:', hostname: 'localhost', port: '5173', origin: 'http://localhost:5173' },
        'http://127.0.0.1:3000',
      ),
    ).toEqual({
      url: localGrant.bootstrapUrl,
      variantReleaseId: releaseId,
      isolation: 'ip-port',
    });

    // Reject HTTP when gallery is served over HTTPS
    expect(
      validateGalleryPreviewGrant(
        localGrant,
        releaseId,
        { protocol: 'https:', hostname: '127.0.0.1', port: '5173', origin: 'https://127.0.0.1:5173' },
        'https://127.0.0.1:3000',
      ),
    ).toBeNull();

    // Reject non-loopback HTTP IP or same port as gallery/API
    expect(
      validateGalleryPreviewGrant(
        { ...localGrant, bootstrapUrl: `http://127.0.0.2:3001/bootstrap?grant=${token}` },
        releaseId,
        { protocol: 'http:', hostname: '127.0.0.1', port: '5173', origin: 'http://127.0.0.1:5173' },
        'http://127.0.0.1:3000',
      ),
    ).toBeNull();
    expect(
      validateGalleryPreviewGrant(
        { ...localGrant, bootstrapUrl: `http://127.0.0.1:3000/bootstrap?grant=${token}` },
        releaseId,
        { protocol: 'http:', hostname: '127.0.0.1', port: '5173', origin: 'http://127.0.0.1:5173' },
        'http://127.0.0.1:3000',
      ),
    ).toBeNull();
  });
});

describe('gallery preview-client authenticated session headers', () => {
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;

  function installStorage(value: string) {
    const store = new Map<string, string>([['zhinexus_gallery_auth', value]]);
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, next: string) => { store.set(key, next); },
      removeItem: (key: string) => { store.delete(key); },
    };
    (globalThis as { window?: unknown }).window = {
      location: {
        protocol: 'http:',
        hostname: '127.0.0.1',
        port: '5173',
        origin: 'http://127.0.0.1:5173',
      },
    };
  }

  afterEach(() => {
    if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else globalThis.window = originalWindow;
    if (originalLocalStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else globalThis.localStorage = originalLocalStorage;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('uses cookie credentials without Bearer __session__ header for OIDC cookie sessions', async () => {
    installStorage(JSON.stringify({ token: '__session__', subject: 'dev-admin', roles: ['reader'], channel: 'web' }));
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      calls.push({ url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, init });
      return new Response(
        JSON.stringify({
          bootstrapUrl: `http://127.0.0.1:3001/bootstrap?grant=${token}`,
          expiresAt: future,
          mode: 'ip-port',
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const grant = await requestPreviewGrant(releaseId, new AbortController().signal, { access: 'authenticated' });
    expect(grant?.url).toBe(`http://127.0.0.1:3001/bootstrap?grant=${token}`);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.init?.credentials).toBe('include');
    const headers = new Headers(calls[0]!.init?.headers);
    expect(headers.get('authorization')).toBeNull();
  });

  it('sends Bearer authorization and omits cookies for token sessions', async () => {
    installStorage(JSON.stringify({ token: 'test-jwt-token', subject: 'gallery-reader', roles: ['reader'], channel: 'web' }));
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      calls.push({ url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, init });
      return new Response(
        JSON.stringify({
          bootstrapUrl: `http://127.0.0.1:3001/bootstrap?grant=${token}`,
          expiresAt: future,
          mode: 'ip-port',
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const grant = await requestPreviewGrant(releaseId, new AbortController().signal, { access: 'authenticated' });
    expect(grant?.url).toBe(`http://127.0.0.1:3001/bootstrap?grant=${token}`);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.init?.credentials).toBe('omit');
    const headers = new Headers(calls[0]!.init?.headers);
    expect(headers.get('authorization')).toBe('Bearer test-jwt-token');
  });
});

describe('runStrictModeSafeEffect', () => {
  it('reuses the in-flight request across synchronous StrictMode mount -> cleanup -> remount without aborting', async () => {
    const slotRef: { current: PendingRequestSlot<string> | null } = { current: null };
    let resolveFetch!: (value: string) => void;
    let capturedSignal!: AbortSignal;
    const start = vi.fn((signal: AbortSignal) => {
      capturedSignal = signal;
      return new Promise<string>((resolve) => { resolveFetch = resolve; });
    });
    const firstResolve = vi.fn();
    const secondResolve = vi.fn();

    const cleanup1 = runStrictModeSafeEffect(slotRef, 'public:release-1', start, firstResolve);
    cleanup1();
    const cleanup2 = runStrictModeSafeEffect(slotRef, 'public:release-1', start, secondResolve);

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(start).toHaveBeenCalledTimes(1);
    expect(capturedSignal.aborted).toBe(false);

    resolveFetch('grant-1');
    await Promise.resolve();
    await Promise.resolve();

    expect(firstResolve).not.toHaveBeenCalled();
    expect(secondResolve).toHaveBeenCalledWith('grant-1');

    cleanup2();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(capturedSignal.aborted).toBe(true);
  });

  it('aborts the superseded request when the key changes and suppresses stale responses', async () => {
    const slotRef: { current: PendingRequestSlot<string> | null } = { current: null };
    const resolvers: Array<(value: string) => void> = [];
    const signals: AbortSignal[] = [];
    const start = vi.fn((signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<string>((resolve) => { resolvers.push(resolve); });
    });
    const resolved: string[] = [];

    const cleanup1 = runStrictModeSafeEffect(slotRef, 'key-a', start, (value) => resolved.push(value));
    cleanup1();
    const cleanup2 = runStrictModeSafeEffect(slotRef, 'key-b', start, (value) => resolved.push(value));

    expect(start).toHaveBeenCalledTimes(2);
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);

    resolvers[1]!('value-b');
    resolvers[0]!('value-a');
    await Promise.resolve();
    await Promise.resolve();

    expect(resolved).toEqual(['value-b']);
    cleanup2();
  });
});
