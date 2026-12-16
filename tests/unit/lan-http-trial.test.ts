import { afterEach, describe, expect, it } from 'vitest';
import { Platform } from '../../apps/api/dist/platform.js';
import { ArtifactStore } from '../../apps/api/dist/storage/artifact-store.js';
import { RegistryClient } from '../../apps/api/dist/releases/registry-client.js';
import { loginFailureUrl } from '../../apps/api/dist/identity/local/login-page.js';
import { PreviewRuntime } from '../../apps/preview-gateway/dist/auth.js';

const ORIGINAL_TRIAL = process.env.PLATFORM_LAN_HTTP_TRIAL;
const ORIGINAL_API_ORIGIN = process.env.PLATFORM_API_ORIGIN;
const ORIGINAL_PREVIEW_ORIGIN = process.env.PLATFORM_PREVIEW_ORIGIN;

afterEach(() => {
  if (ORIGINAL_TRIAL === undefined) delete process.env.PLATFORM_LAN_HTTP_TRIAL;
  else process.env.PLATFORM_LAN_HTTP_TRIAL = ORIGINAL_TRIAL;
  if (ORIGINAL_API_ORIGIN === undefined) delete process.env.PLATFORM_API_ORIGIN;
  else process.env.PLATFORM_API_ORIGIN = ORIGINAL_API_ORIGIN;
  if (ORIGINAL_PREVIEW_ORIGIN === undefined) delete process.env.PLATFORM_PREVIEW_ORIGIN;
  else process.env.PLATFORM_PREVIEW_ORIGIN = ORIGINAL_PREVIEW_ORIGIN;
});

describe('LAN HTTP trial opt-in mode', () => {
  it('stays closed by default when PLATFORM_LAN_HTTP_TRIAL is unset', () => {
    delete process.env.PLATFORM_LAN_HTTP_TRIAL;
    expect(() => new ArtifactStore({
      endpoint: 'http://minio:9000',
      bucket: 'zhinexus-artifacts',
      region: 'us-east-1',
      accessKeyId: 'user',
      secretAccessKey: 'pass',
    })).toThrow();
    expect(() => new RegistryClient({ origin: 'http://verdaccio:4873', token: 'token' })).toThrow();
    expect(() => new PreviewRuntime({
      preview: {
        mode: 'ip-port',
        platformOrigin: 'http://192.168.10.20:5173',
        apiOrigin: 'http://192.168.10.20:3000',
        previewOrigin: 'http://192.168.10.20:3001',
      },
    })).toThrow();
  });

  it('enables LAN IPv4 HTTP origins, separate public S3 presigning, and internal storage hosts when explicitly enabled', async () => {
    process.env.PLATFORM_LAN_HTTP_TRIAL = 'true';
    process.env.PLATFORM_API_ORIGIN = 'http://192.168.10.20:3000';
    process.env.PLATFORM_PREVIEW_ORIGIN = 'http://192.168.10.20:3001';

    const platform = new Platform({
      databaseUrl: 'postgresql://zhinexus:secret@postgres:5432/zhinexus',
      galleryOrigin: 'http://192.168.10.20:5173',
      adminOrigin: 'http://192.168.10.20:5177',
      devAdmin: { username: 'admin', password: 'TrialPassword!2026' },
    });
    expect(platform.galleryOrigin).toBe('http://192.168.10.20:5173');
    expect(platform.adminOrigin).toBe('http://192.168.10.20:5177');
    expect(platform.preview?.previewOrigin).toBe('http://192.168.10.20:3001');
    expect(platform.accounts?.selfManagedIssuer).toBe('http://192.168.10.20:3000/identity');
    await platform.db?.close();

    const store = new ArtifactStore({
      endpoint: 'http://minio:9000',
      publicEndpoint: 'http://192.168.10.20:19000',
      bucket: 'zhinexus-artifacts',
      region: 'us-east-1',
      accessKeyId: 'minioadmin',
      secretAccessKey: 'miniosecret123',
    });
    const plan = await store.refreshUpload('uploads/test/file.txt', 128, null);
    expect(plan.uploadUrl.startsWith('http://192.168.10.20:19000/zhinexus-artifacts/uploads/test/file.txt?')).toBe(true);
    store.close();

    expect(() => new RegistryClient({ origin: 'http://verdaccio:4873', token: 'token' })).not.toThrow();
    expect(() => new RegistryClient({ origin: 'http://192.168.10.20:4873', token: 'token' })).not.toThrow();
    expect(() => new RegistryClient({ origin: 'http://host.docker.internal:4873', token: 'token' })).toThrow();

    const runtime = new PreviewRuntime({
      preview: {
        mode: 'ip-port',
        platformOrigin: 'http://192.168.10.20:5173',
        apiOrigin: 'http://192.168.10.20:3000',
        previewOrigin: 'http://192.168.10.20:3001',
      },
    });
    expect(runtime.config?.previewOrigin).toBe('http://192.168.10.20:3001');

    const failUrl = loginFailureUrl('http://192.168.10.20:5173', {
      client_id: 'zhinexus-web',
      redirect_uri: 'http://192.168.10.20:3000/v1/auth/oidc/callback',
      state: 's'.repeat(43),
      code_challenge: 'c'.repeat(43),
      nonce: 'n'.repeat(43),
      username: 'admin',
    }, 'credentials', true);
    expect(new URL(failUrl).searchParams.get('redirect_uri')).toBe('http://192.168.10.20:3000/v1/auth/oidc/callback');
  });
});
