import type { ApiMessages, ReleaseManifestV1 } from '@company/contracts';
import { manifestDigest, validateApiMessage } from '@company/contracts';

export type UploadSessionResponse = ApiMessages['createUploadResponse'];
export type UploadSessionFilePlan = UploadSessionResponse['files'][number];

async function readApiResponse<K extends keyof ApiMessages>(name: K, response: Response): Promise<ApiMessages[K]> {
  const input: unknown = await response.json();
  const result = validateApiMessage(name, input);
  if (!result.ok) {
    throw new Error(`INVALID_API_RESPONSE (${name}): ${result.issues.map((issue) => `${issue.code} ${issue.path}: ${issue.message}`).join('; ')}`);
  }
  return result.value;
}

/**
 * 创建上传会话 (POST /v1/uploads)
 */
export async function createUploadSession(
  apiUrl: string,
  token: string,
  manifest: ReleaseManifestV1,
): Promise<UploadSessionResponse> {
  const digest = await manifestDigest(manifest);
  const res = await fetch(`${apiUrl}/v1/uploads`, {
    credentials: token === '__session__' ? 'include' : 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      manifestDigest: digest,
      files: manifest.files,
    }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`创建上传会话失败 (${res.status}): ${errorText}`);
  }

  return readApiResponse('createUploadResponse', res);
}

/**
 * 直传单个文件至对象存储预签名 URL (PUT uploadUrl)
 */
export async function uploadFileBytes(
  uploadUrl: string,
  bytes: Uint8Array,
  onProgress?: (loaded: number, total: number) => void,
): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'content-length': String(bytes.length),
    },
    body: bytes as unknown as BodyInit,
  });

  if (!res.ok) {
    throw new Error(`文件上传失败 (${res.status})`);
  }

  if (onProgress) {
    onProgress(bytes.length, bytes.length);
  }
}

/**
 * 分片上传单个分块至对象存储预签名 URL 并获取 ETag
 */
export async function uploadPartBytes(
  uploadUrl: string,
  bytes: Uint8Array,
): Promise<{ etag: string }> {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'content-length': String(bytes.length),
    },
    body: bytes as unknown as BodyInit,
  });

  if (!res.ok) {
    throw new Error(`分片上传失败 (${res.status})`);
  }

  const etag = res.headers.get('etag');
  if (!etag?.trim()) throw new Error('UPLOAD_ETAG_REQUIRED: 存储未返回分片 ETag，无法完成上传核验');
  return { etag };
}

/**
 * 完成上传核验 (POST /v1/uploads/:id/complete)
 */
export async function completeUploadSession(
  apiUrl: string,
  token: string,
  sessionId: string,
  parts: Array<{ path: string; partNumber: number; etag: string }> = [],
): Promise<void> {
  const res = await fetch(`${apiUrl}/v1/uploads/${sessionId}/complete`, {
    credentials: token === '__session__' ? 'include' : 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ parts }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`确认上传完成失败 (${res.status}): ${errorText}`);
  }
  await readApiResponse('completeUploadResponse', res);
}

/**
 * 提交发布作业 (POST /v1/releases)
 */
export async function submitReleaseJob(
  apiUrl: string,
  token: string,
  sessionId: string,
  manifest: ReleaseManifestV1,
  idempotencyKey: string,
): Promise<ApiMessages['createReleaseResponse']> {
  const res = await fetch(`${apiUrl}/v1/releases`, {
    credentials: token === '__session__' ? 'include' : 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': idempotencyKey,
    },
    body: JSON.stringify({
      uploadSessionId: sessionId,
      manifest,
    }),
  });

  if (!res.ok && res.status !== 202) {
    const errorText = await res.text();
    throw new Error(`提交发布作业失败 (${res.status}): ${errorText}`);
  }

  return readApiResponse('createReleaseResponse', res);
}

/**
 * 查询发布作业状态 (GET /v1/releases/:jobId)
 */
export async function fetchReleaseJob(
  apiUrl: string,
  token: string,
  jobId: string,
): Promise<ApiMessages['releaseJobResponse']> {
  const res = await fetch(`${apiUrl}/v1/releases/${jobId}`, {
    credentials: token === '__session__' ? 'include' : 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    method: 'GET',
    headers: {
      authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`查询作业状态失败 (${res.status}): ${errorText}`);
  }

  return readApiResponse('releaseJobResponse', res);
}
