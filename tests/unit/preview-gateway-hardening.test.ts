import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { PreviewStorage } from '../../apps/preview-gateway/dist/storage.js';
import { PreviewRuntime } from '../../apps/preview-gateway/dist/auth.js';
import { PreviewDenied } from '../../apps/preview-gateway/dist/path-policy.js';

const storageConfig = {
  endpoint: 'http://127.0.0.1:9000/',
  region: 'us-east-1',
  bucket: 'preview-assets',
  accessKeyId: 'test-key',
  secretAccessKey: 'test-secret',
};

const previewConfig = {
  platformOrigin: 'https://gallery.platform.test',
  apiOrigin: 'https://api.platform.test',
  previewOrigin: 'https://preview.assets.test',
};

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

describe('PreviewStorage streaming, abort and memory budget hardening', () => {
  it('verifies incremental SHA-256 across chunks and rejects tampered bytes', async () => {
    const payload = Buffer.from('<script>console.log("ok")</script>');
    let destroyed = false;
    const fakeClient = {
      send: vi.fn(async () => {
        const stream = Readable.from([payload.subarray(0, 10), payload.subarray(10)]);
        const origDestroy = stream.destroy.bind(stream);
        stream.destroy = ((err?: Error) => { destroyed = true; return origDestroy(err); }) as typeof stream.destroy;
        return { ContentLength: payload.length, Body: stream };
      }),
      destroy: vi.fn(),
    };

    const storage = new PreviewStorage(storageConfig, { client: fakeClient as never });
    const bytes = await storage.read('releases/job/preview/index.html', { bytes: payload.length, sha256: sha256(payload) });
    expect(bytes.equals(payload)).toBe(true);
    expect(destroyed).toBe(true);

    await expect(
      storage.read('releases/job/preview/index.html', { bytes: payload.length, sha256: '0'.repeat(64) }),
    ).rejects.toBeInstanceOf(PreviewDenied);
  });

  it('aborts S3 read immediately when caller signal aborts and releases in-flight byte budget', async () => {
    const chunk1 = Buffer.from('0123456789');
    let releaseSecondChunk!: () => void;
    let streamDestroyed = false;

    const fakeClient = {
      send: vi.fn(async (_cmd: unknown, opts?: { abortSignal?: AbortSignal }) => {
        if (opts?.abortSignal?.aborted) throw new Error('aborted');
        const stream = new Readable({
          read() {},
        });
        const origDestroy = stream.destroy.bind(stream);
        stream.destroy = ((err?: Error) => {
          streamDestroyed = true;
          return origDestroy(err);
        }) as typeof stream.destroy;
        stream.push(chunk1);
        void new Promise<void>(resolve => { releaseSecondChunk = resolve; }).then(() => {
          if (!stream.destroyed) {
            stream.push(chunk1);
            stream.push(null);
          }
        });
        return { ContentLength: 20, Body: stream };
      }),
      destroy: vi.fn(),
    };

    const storage = new PreviewStorage(storageConfig, { client: fakeClient as never, maxInFlightBytes: 25 });
    const controller = new AbortController();
    const expected = { bytes: 20, sha256: sha256(Buffer.concat([chunk1, chunk1])) };

    const firstRead = storage.read('releases/job/preview/a.js', expected, controller.signal);
    // Allow first read to enter S3 stream and hold 20 bytes of the 25-byte budget.
    await new Promise(resolve => setTimeout(resolve, 20));
    await expect(storage.read('releases/job/preview/b.js', expected)).rejects.toThrow();

    // Abort caller signal: S3 stream must be destroyed and budget released.
    controller.abort();
    await expect(firstRead).rejects.toThrow();
    expect(streamDestroyed).toBe(true);

    // Budget should now be available again for a fresh read.
    const thirdRead = storage.read('releases/job/preview/c.js', expected);
    await new Promise(resolve => setTimeout(resolve, 20));
    releaseSecondChunk();
    const result = await thirdRead;
    expect(result.length).toBe(20);
  });
});

describe('PreviewRuntime hot-path query consolidation and write-lock elimination', () => {
  it('skips UPDATE access_active when gateway_generation already matches generation', async () => {
    const queries: string[] = [];
    let gatewayGeneration: string | null = null;
    const pool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM access_active')) {
          return {
            rows: [
              { section: 'oidc', generation: '2', gateway_generation: null, config: null },
              { section: 'preview', generation: '5', gateway_generation: gatewayGeneration, config: null },
            ],
            rowCount: 2,
          };
        }
        if (sql.startsWith('UPDATE access_active')) {
          gatewayGeneration = '5';
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
      end: vi.fn(async () => {}),
    };

    const runtime = new PreviewRuntime({ preview: previewConfig }, { pool: pool as never });
    await runtime.currentConfig();
    expect(queries.filter(q => q.startsWith('UPDATE access_active'))).toHaveLength(1);

    queries.length = 0;
    await runtime.currentConfig();
    expect(queries.filter(q => q.startsWith('UPDATE access_active'))).toHaveLength(0);
  });

  it('consolidates session, managed account, and active generation checks in resource() without steady-state UPDATEs', async () => {
    const id = '12345678-1234-4234-8234-123456789abc';
    const host = `r-${id}.preview.assets.test`;
    const payload = Buffer.from('<p>ok</p>');
    const digest = sha256(payload);
    const queries: string[] = [];
    let receivedSignal: AbortSignal | undefined;

    const pool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM preview_sessions')) {
          return {
            rowCount: 1,
            rows: [{
              variant_release_id: id,
              subject: 'oidc:alice',
              origin: `https://${host}`,
              expires_at: new Date(Date.now() + 60_000),
              metadata: {
                examples: [{ previewEntry: 'preview/line/index.html', previewFiles: [{ path: 'preview/line/index.html', bytes: payload.length, sha256: digest }] }],
              },
              job_id: 'job-1',
              preview_generation: '3',
              oidc_generation: '1',
              account_version: '4',
              account_enabled: true,
              account_current_version: '4',
              active_preview_generation: '3',
              active_gateway_generation: '3',
              active_preview_config: null,
              active_oidc_generation: '1',
            }],
          };
        }
        if (sql.includes('FROM release_artifacts')) {
          return {
            rowCount: 1,
            rows: [{ object_key: 'releases/job-1/preview/line/index.html', bytes: payload.length, sha256: digest }],
          };
        }
        return { rowCount: 0, rows: [] };
      }),
      end: vi.fn(async () => {}),
    };

    const storage = {
      read: vi.fn(async (_key: string, _expected: { bytes: number; sha256: string }, signal?: AbortSignal) => {
        receivedSignal = signal;
        return payload;
      }),
      close: vi.fn(),
    };

    const runtime = new PreviewRuntime({ preview: previewConfig }, { pool: pool as never, storage: storage as never });
    const controller = new AbortController();
    const res = await runtime.resource('preview/line/index.html', 'a'.repeat(43), host, controller.signal);

    expect(res.bytes.equals(payload)).toBe(true);
    expect(res.mime).toBe('text/html; charset=utf-8');
    expect(receivedSignal).toBe(controller.signal);
    // Steady state: 1 pre-read consolidated check + 1 release_artifacts lookup + 1 post-read consolidated check = 3 queries, 0 UPDATEs.
    expect(queries).toHaveLength(3);
    expect(queries.some(q => q.startsWith('UPDATE access_active'))).toBe(false);
    expect(queries.some(q => q.includes('FROM managed_accounts WHERE'))).toBe(false);
  });
});
