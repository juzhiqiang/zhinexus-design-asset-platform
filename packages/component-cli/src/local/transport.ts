import { X509Certificate } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { getCACertificates } from 'node:tls';

const certificatePattern = /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g;
/** Persist certificates only; a CA file must never smuggle private keys into the credential file. */
export function validateCaCertificate(value: string): string {
  const certificates = value.match(certificatePattern);
  if (value.length > 256_000 || !certificates?.length || value.replace(certificatePattern, '').trim()) throw new Error('CA_INVALID');
  try { for (const certificate of certificates) new X509Certificate(certificate); }
  catch { throw new Error('CA_INVALID'); }
  return value;
}

/** Native transport preserves TLS verification and streams both multipart requests and responses. */
export async function fetchWithCa(url: string, init: RequestInit = {}, caCertificate?: string): Promise<Response> {
  const endpoint = new URL(url);
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('REQUEST_URL_INVALID');
  const request = new Request(endpoint, { ...init, redirect: init.redirect === 'manual' ? 'manual' : 'error', credentials: 'omit', duplex: 'half' } as RequestInit);
  const body = init.body;
  const length = typeof body === 'string' || body instanceof URLSearchParams ? Buffer.byteLength(String(body))
    : body instanceof ArrayBuffer || ArrayBuffer.isView(body) ? body.byteLength
    : body instanceof Blob ? body.size : undefined;
  // S3 requires a known length for signed binary PUTs; native http does not infer it.
  if (length !== undefined) request.headers.set('content-length', String(length));
  request.signal.throwIfAborted();
  const ca = caCertificate ? [...new Set([...getCACertificates('default'), ...getCACertificates('system'), validateCaCertificate(caCertificate)])] : undefined;
  return new Promise<Response>((resolve, reject) => {
    const outgoing = (endpoint.protocol === 'https:' ? httpsRequest : httpRequest)(endpoint, {
      method: request.method, headers: Object.fromEntries(request.headers), signal: request.signal,
      ...(endpoint.protocol === 'https:' ? { ca, rejectUnauthorized: true } : {}),
    }, incoming => {
      const status = incoming.statusCode ?? 500;
      if (status >= 300 && status < 400 && request.redirect !== 'manual') { incoming.destroy(); reject(new Error('REDIRECT_REJECTED')); return; }
      const headers = new Headers();
      for (let index = 0; index < incoming.rawHeaders.length; index += 2) headers.append(incoming.rawHeaders[index]!, incoming.rawHeaders[index + 1]!);
      resolve(new Response(request.method === 'HEAD' || [204, 205, 304].includes(status) ? null : Readable.toWeb(incoming) as ReadableStream<Uint8Array>, { status, statusText: incoming.statusMessage, headers }));
    });
    outgoing.on('error', reject);
    if (!request.body) { outgoing.end(); return; }
    const stream = Readable.fromWeb(request.body as import('node:stream/web').ReadableStream<Uint8Array>);
    stream.on('error', error => outgoing.destroy(error));
    outgoing.once('close', () => stream.destroy());
    stream.pipe(outgoing);
  });
}
