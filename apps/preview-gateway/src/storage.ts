import { createHash } from 'node:crypto';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import type { StorageConfig } from './config.js';
import { PreviewDenied } from './path-policy.js';

const MAX_OBJECT_BYTES = 50 * 1024 ** 2;
const DEFAULT_MAX_INFLIGHT_BYTES = 128 * 1024 ** 2;
const DEFAULT_TIMEOUT_MS = 15_000;

export type PreviewStorageClient = Pick<S3Client, 'send' | 'destroy'>;
export type PreviewStorageOptions = {
  client?: PreviewStorageClient;
  maxInFlightBytes?: number;
  timeoutMs?: number;
};

/** Only GetObject is used: no upload, bucket creation, execution or presigned public URLs. */
export class PreviewStorage {
  private readonly client: PreviewStorageClient;
  private readonly maxInFlightBytes: number;
  private readonly timeoutMs: number;
  private inFlightBytes = 0;

  constructor(private readonly config: StorageConfig, options: PreviewStorageOptions = {}) {
    const endpoint = new URL(config.endpoint);
    const lanHttpAllowed = process.env.PLATFORM_LAN_HTTP_TRIAL === 'true'
      && (endpoint.hostname === 'minio' || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(endpoint.hostname));
    if (!['https:', 'http:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/' ||
      (endpoint.protocol === 'http:' && !['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname) && !lanHttpAllowed) ||
      !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(config.bucket) || !config.accessKeyId || !config.secretAccessKey || !config.region) throw new Error('Invalid preview storage');
    this.maxInFlightBytes = options.maxInFlightBytes ?? DEFAULT_MAX_INFLIGHT_BYTES;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.client = options.client ?? new S3Client({ endpoint: config.endpoint, region: config.region, forcePathStyle: true, maxAttempts: 2,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey }, responseChecksumValidation: 'WHEN_REQUIRED' });
  }

  async read(key: string, expected: { bytes: number; sha256: string }, callerSignal?: AbortSignal): Promise<Buffer> {
    if (!Number.isSafeInteger(expected.bytes) || expected.bytes < 0 || expected.bytes > MAX_OBJECT_BYTES) throw new PreviewDenied();
    if (callerSignal?.aborted) throw new Error('Preview read aborted');
    if (this.inFlightBytes + expected.bytes > this.maxInFlightBytes) throw new Error('Preview memory budget exceeded');
    this.inFlightBytes += expected.bytes;
    const timeoutSignal = AbortSignal.timeout(this.timeoutMs);
    const signal = callerSignal ? AbortSignal.any([timeoutSignal, callerSignal]) : timeoutSignal;
    try {
      const object = await this.client.send(new GetObjectCommand({ Bucket: this.config.bucket, Key: key }), { abortSignal: signal });
      const body = object.Body;
      if (!body || !('destroy' in body)) throw new PreviewDenied();
      const close = () => body.destroy();
      signal.addEventListener('abort', close, { once: true });
      try {
        if (signal.aborted || object.ContentLength !== expected.bytes) throw new PreviewDenied();
        const bytes = Buffer.allocUnsafe(expected.bytes);
        const hash = createHash('sha256');
        let offset = 0;
        for await (const rawChunk of body) {
          if (signal.aborted) throw new Error('Preview read aborted');
          const chunk = Buffer.isBuffer(rawChunk)
            ? rawChunk
            : rawChunk instanceof Uint8Array
              ? Buffer.from(rawChunk.buffer, rawChunk.byteOffset, rawChunk.byteLength)
              : Buffer.from(rawChunk);
          if (offset + chunk.length > expected.bytes) throw new PreviewDenied();
          chunk.copy(bytes, offset);
          hash.update(chunk);
          offset += chunk.length;
        }
        if (signal.aborted) throw new Error('Preview read aborted');
        if (offset !== expected.bytes || hash.digest('hex') !== expected.sha256) throw new PreviewDenied();
        return bytes;
      } finally {
        signal.removeEventListener('abort', close);
        close();
      }
    } finally {
      this.inFlightBytes -= expected.bytes;
    }
  }

  close(): void { this.client.destroy(); }
}
