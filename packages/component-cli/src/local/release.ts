import { operationTimeout,operationSignal } from '../project/lifecycle.js';
import {setTimeout as delay} from 'node:timers/promises';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { manifestDigest } from '../contracts/digests.js';
import type { ReleaseManifestV1 } from '../contracts/release-manifest.js';
import { validateApiMessage, type ApiMessages } from '../contracts/api.js';
import { UPLOAD_LIMITS } from '../contracts/index.js';
import { validateReleaseBundle } from '../contracts/bundle.js';
import { loadReleaseBundle } from './manifest.js';
import { platformAuthorization,platformFetch,resolvePlatformApiUrl,resolvePlatformToken } from './credentials.js';

export type ReleaseSession = {
  manifestDigest: string;
  idempotencyKey: string;
  uploadSessionId?: string;
  jobId?: string;
  state?: string;
  uploadPlan?: ApiMessages['createUploadResponse'];
  uploadedFiles?: string[];
  uploadedParts?: ApiMessages['completeUploadRequest']['parts'];
  uploadComplete?: boolean;
  updatedAt: string;
};

export type ReleaseCommandOptions = {
  bundleDir?: string;
  apiUrl?: string;
  token?: string;
  idempotencyKey?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  onProgress?: (msg: string) => void;
};

export type ReleaseCommandResult = {
  ok: boolean;
  jobId?: string;
  state?: string;
  stage?: string;
  error?: string;
  session: ReleaseSession;
};

export type StatusCommandOptions = {
  jobId?: string;
  bundleDir?: string;
  apiUrl?: string;
  token?: string;
};

export type StatusCommandResult = {
  ok: boolean;
  status?: ApiMessages['releaseJobResponse'];
  error?: string;
};

const SESSION_FILE = '.release-session.json';
type UploadPlan = ApiMessages['createUploadResponse'];

function assertUploadPlan(plan: UploadPlan, manifest: ReleaseManifestV1, previous?: UploadPlan): void {
  const expected = new Map(manifest.files.map(file => [file.path, file]));
  if (expected.size !== manifest.files.length || plan.files.length !== expected.size ||
      new Set(plan.files.map(file => file.path)).size !== expected.size ||
      previous && plan.uploadSessionId !== previous.uploadSessionId) throw new Error('UPLOAD_PLAN_INVALID');
  for (const file of plan.files) {
    const ref = expected.get(file.path);
    if (!ref || !!file.multipart !== (ref.bytes > UPLOAD_LIMITS.multipartThreshold)) throw new Error('UPLOAD_PLAN_INVALID');
    const multipart = file.multipart;
    if (multipart && (multipart.partSize !== UPLOAD_LIMITS.partBytes ||
        multipart.parts.length !== Math.ceil(ref.bytes / multipart.partSize) ||
        multipart.parts.some((part, index) => part.partNumber !== index + 1))) throw new Error('UPLOAD_PLAN_INVALID');
    for (const target of [file, ...(multipart?.parts ?? [])]) {
      try {
        const url = new URL(target.uploadUrl);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) throw new Error();
      } catch { throw new Error('UPLOAD_PLAN_INVALID'); }
    }
    if (previous) {
      const before = previous.files.find(item => item.path === file.path);
      if (!before || !!before.multipart !== !!multipart || multipart && (before.multipart!.uploadId !== multipart.uploadId ||
          before.multipart!.partSize !== multipart.partSize || before.multipart!.parts.length !== multipart.parts.length)) throw new Error('UPLOAD_PLAN_INVALID');
    }
  }
}

function uploadCheckpoints(session: ReleaseSession, plan: UploadPlan): ApiMessages['completeUploadRequest']['parts'] {
  const checked = validateApiMessage('completeUploadRequest', { parts: session.uploadedParts ?? [] });
  if (!checked.ok) throw new Error('UPLOAD_CHECKPOINT_INVALID');
  const seen = new Set<string>();
  for (const part of checked.value.parts) {
    const multipart = plan.files.find(file => file.path === part.path)?.multipart;
    const key = part.path + ':' + part.partNumber;
    if (!multipart?.parts.some(item => item.partNumber === part.partNumber) || !part.etag.trim() || seen.has(key)) throw new Error('UPLOAD_CHECKPOINT_INVALID');
    seen.add(key);
  }
  return checked.value.parts;
}

export async function loadReleaseSession(bundleDir: string): Promise<ReleaseSession | null> {
  const sessionPath = path.join(bundleDir, SESSION_FILE);
  try {
    const raw = await fs.promises.readFile(sessionPath, 'utf8');
    const session = JSON.parse(raw) as ReleaseSession;
    if (!session || typeof session.manifestDigest !== 'string' || typeof session.idempotencyKey !== 'string' || !session.idempotencyKey) throw new Error();
    return session;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error('RELEASE_SESSION_INVALID: 无法读取原发布检查点；已保留原文件，请勿删除后重新发布');
  }
}

export async function saveReleaseSession(
  bundleDir: string,
  session: ReleaseSession,
): Promise<void> {
  const sessionPath = path.join(bundleDir, SESSION_FILE);
  const temporary = sessionPath + '.' + crypto.randomUUID() + '.tmp';
  session.updatedAt = new Date().toISOString();
  try {
    await fs.promises.writeFile(temporary, JSON.stringify(session, null, 2) + '\n', { encoding: 'utf8', flag: 'wx', flush: true });
    await fs.promises.rename(temporary, sessionPath);
  } finally { await fs.promises.rm(temporary, { force: true }); }
}

async function readApiResponse<K extends keyof ApiMessages>(
  response: Response,
  name: K,
): Promise<ApiMessages[K]> {
  let input: unknown;
  try {
    input = await response.json();
  } catch {
    throw new Error(`INVALID_RESPONSE: ${name} [INVALID_SCHEMA] "": Expected a JSON response`);
  }
  const result = validateApiMessage(name, input);
  if (!result.ok) {
    const details = result.issues.map(issue => `[${issue.code}] ${JSON.stringify(issue.path)}: ${issue.message}`).join('; ');
    throw new Error(`INVALID_RESPONSE: ${name} ${details}`);
  }
  return result.value;
}

/**
 * 客户端真实发布闭环：
 * 1. 检查是否存在同摘要的本地发布会话（断点恢复）；
 * 2. 上传材料文件至平台存储并完成校验（POST /v1/uploads & complete）；
 * 3. 提交发布作业（POST /v1/releases，附带幂等键）；
 * 4. 轮询作业状态直至终态（READY / CONFLICT / REJECTED）。
 */
export async function executeReleaseCommand(
  options: ReleaseCommandOptions,
): Promise<ReleaseCommandResult> {
  const bundleDir = path.resolve(options.bundleDir ?? '.release-bundle');
  const log = options.onProgress ?? (() => {});

  if (!fs.existsSync(bundleDir)) {
    throw new Error(`BUNDLE_DIR_NOT_FOUND: 指定的 Bundle 目录不存在: ${bundleDir}`);
  }

  const { manifest, filesMap } = await loadReleaseBundle(bundleDir);
  // 上传前按冻结清单复核实际字节与 SHA-256；本地会话等清单外文件不上传，也不参与校验。
  const listed = new Map<string, Uint8Array>();
  for (const file of Array.isArray(manifest.files) ? manifest.files : []) {
    const bytes = filesMap.get(file.path);
    if (bytes) listed.set(file.path, bytes);
  }
  const verified = await validateReleaseBundle(manifest, listed);
  if (!verified.ok) {
    const detail = verified.issues.slice(0, 5).map(issue => `${issue.code} ${issue.path}`).join('; ');
    throw new Error(`BUNDLE_INVALID: 发布材料与冻结清单不一致，已停止上传，请重新执行 prepare-release (${detail})`);
  }
  const currentDigest = await manifestDigest(manifest);

  // 检测本地会话以实现断点恢复
  let session = await loadReleaseSession(bundleDir);
  if (session && session.manifestDigest === currentDigest) {
    log(`检测到已存在的同摘要发布会话，复用原幂等键 ${session.idempotencyKey}`);
  } else {
    session = {
      manifestDigest: currentDigest,
      idempotencyKey: options.idempotencyKey ?? `release-${crypto.randomUUID()}`,
      updatedAt: new Date().toISOString(),
    };
    await saveReleaseSession(bundleDir, session);
  }

  const apiUrl = (await resolvePlatformApiUrl(options.apiUrl) ?? 'http://127.0.0.1:3000').replace(
    /\/+$/,
    '',
  );
  const token = await resolvePlatformToken(apiUrl,options.token);

  if (!token) {
    throw new Error('AUTH_TOKEN_REQUIRED: 发布必须提供认证凭证 (--token 或 PLATFORM_TOKEN 环境变量)');
  }
  const authorization = platformAuthorization(apiUrl, token);

  const timeoutMs = options.timeoutMs ?? 120_000;
  const deadline = Date.now() + timeoutMs;

  if (session.uploadSessionId && !session.jobId && !session.uploadPlan && session.uploadComplete !== true) {
    log(`旧格式会话缺少本地完成标记，正在核验原上传会话 ${session.uploadSessionId}...`);
    let completeRes: Response;
    try {
      completeRes = await platformFetch(apiUrl, `${apiUrl}/v1/uploads/${session.uploadSessionId}/complete`, {
        method: 'POST',
        redirect: 'error', headers: {
          'content-type': 'application/json',
          authorization: await authorization(),
        },
        body: JSON.stringify({ parts: [] }),
        signal: operationTimeout(30_000),
      });
    } catch (error) {
      throw new Error(`UPLOAD_COMPLETION_UNPROVEN: 无法核验原上传会话；已保留原 uploadSessionId、幂等键与冻结材料 (${error instanceof Error ? error.message : String(error)})`);
    }
    if (!completeRes.ok) {
      const errBody = await completeRes.text();
      throw new Error(`UPLOAD_COMPLETION_UNPROVEN: 原上传会话未通过完成核验；已保留原 uploadSessionId、幂等键与冻结材料 (${completeRes.status}): ${errBody}`);
    }
    try {
      await readApiResponse(completeRes, 'completeUploadResponse');
    } catch (error) {
      throw new Error(`UPLOAD_COMPLETION_UNPROVEN: 原上传会话缺少有效完成证明；已保留原 uploadSessionId、幂等键与冻结材料 (${error instanceof Error ? error.message : String(error)})`);
    }
    session.uploadComplete = true;
    await saveReleaseSession(bundleDir, session);
  }

  // 1. 上传文件会话
  if (!session.uploadSessionId) {
    log('正在向平台创建上传会话 (POST /v1/uploads)...');
    const uploadReqRes = await platformFetch(apiUrl, `${apiUrl}/v1/uploads`, {
      method: 'POST',
      redirect: 'error', headers: {
        'content-type': 'application/json',
        authorization: await authorization(),
      },
      body: JSON.stringify({
        manifestDigest: currentDigest,
        files: manifest.files,
      }),
      signal: operationTimeout(30_000),
    });

    if (!uploadReqRes.ok) {
      const errBody = await uploadReqRes.text();
      throw new Error(`CREATE_UPLOAD_FAILED: 创建上传会话失败 (${uploadReqRes.status}): ${errBody}`);
    }

    const plan = await readApiResponse(uploadReqRes, 'createUploadResponse');
    session.uploadSessionId = plan.uploadSessionId;
    session.uploadPlan = plan;
    session.uploadedFiles = [];
    session.uploadedParts = [];
    session.uploadComplete = false;
    await saveReleaseSession(bundleDir, session);
  }
  if (session.uploadPlan && !session.uploadComplete) {
    const checked = validateApiMessage('createUploadResponse', session.uploadPlan);
    if (!checked.ok || checked.value.uploadSessionId !== session.uploadSessionId) throw new Error('UPLOAD_PLAN_INVALID');
    let plan = checked.value;
    assertUploadPlan(plan, manifest);
    session.uploadedParts = uploadCheckpoints(session, plan);
    const refresh = async () => {
      log('原上传授权已过期或被存储拒绝，正在为同一会话续签上传 URL...');
      let response: Response;
      try {
        response = await platformFetch(apiUrl, `${apiUrl}/v1/uploads/${session.uploadSessionId}/refresh`, {
          method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', authorization: await authorization() },
          body: JSON.stringify({ manifestDigest: currentDigest }), signal: operationTimeout(30_000),
        });
      } catch { throw new Error('UPLOAD_REFRESH_FAILED: 同会话续签失败；原会话、幂等键与冻结材料已保留'); }
      if (!response.ok) throw new Error(`UPLOAD_REFRESH_FAILED: 同会话续签被拒绝 (${response.status})；原会话、幂等键与冻结材料已保留`);
      const refreshed = await readApiResponse(response, 'createUploadResponse');
      assertUploadPlan(refreshed, manifest, plan);
      plan = refreshed;
      session.uploadPlan = refreshed;
      await saveReleaseSession(bundleDir, session);
    };
    const put = async (filePath: string, bytes: Uint8Array, partNumber?: number): Promise<Response> => {
      let refreshed = false;
      for (;;) {
        const file = plan.files.find(item => item.path === filePath)!;
        const target = partNumber === undefined ? file : file.multipart!.parts[partNumber - 1]!;
        if (Date.parse(target.expiresAt) <= Date.now()) {
          if (refreshed) throw new Error('UPLOAD_PLAN_EXPIRED: 续签后的上传授权仍已过期；原会话与冻结材料已保留');
          await refresh(); refreshed = true; continue;
        }
        // Renew platform access during long transfers, but never attach it to storage requests.
        await authorization();
        const response = await platformFetch(apiUrl, target.uploadUrl, {
          method: 'PUT', redirect: 'error', headers: { 'content-type': 'application/octet-stream' },
          body: Buffer.from(bytes), signal: operationTimeout(60_000),
        });
        if (response.status === 403 && !refreshed) {
          await response.body?.cancel();
          await refresh(); refreshed = true; continue;
        }
        if (!response.ok) throw new Error(`FILE_UPLOAD_FAILED: 文件上传失败 ${filePath} (${response.status})`);
        return response;
      }
    };
    log(`复用原上传计划，共有 ${plan.files.length} 个文件...`);
    for (const filePlan of plan.files) {
      const fileBytes = filesMap.get(filePlan.path);
      if (!fileBytes) {
        throw new Error(`BUNDLE_FILE_MISSING: Bundle 缺少待上传文件: ${filePlan.path}`);
      }

      if (fileBytes.byteLength !== manifest.files.find(file => file.path === filePlan.path)!.bytes) throw new Error('UPLOAD_PLAN_INVALID');
      if (filePlan.multipart) {
        for (const part of filePlan.multipart.parts) {
          if (session.uploadedParts.some(item => item.path === filePlan.path && item.partNumber === part.partNumber)) continue;
          const start = (part.partNumber - 1) * filePlan.multipart.partSize;
          const response = await put(filePlan.path, fileBytes.subarray(start, start + filePlan.multipart.partSize), part.partNumber);
          const etag = response.headers.get('etag');
          await response.body?.cancel();
          if (!etag?.trim()) throw new Error('UPLOAD_PART_ETAG_REQUIRED: 分片响应缺少 ETag；原会话与冻结材料已保留');
          session.uploadedParts.push({ path: filePlan.path, partNumber: part.partNumber, etag });
          await saveReleaseSession(bundleDir, session);
        }
      } else {
        if (session.uploadedFiles?.includes(filePlan.path)) continue;
        const response = await put(filePlan.path, fileBytes);
        await response.body?.cancel();
        session.uploadedFiles = [...(session.uploadedFiles ?? []), filePlan.path];
        await saveReleaseSession(bundleDir, session);
      }
    }

    log('所有文件传输完成，正在通知服务端执行字节与摘要核对 (POST /v1/uploads/:id/complete)...');
    const completeRes = await platformFetch(apiUrl, `${apiUrl}/v1/uploads/${session.uploadSessionId}/complete`, {
      method: 'POST',
      redirect: 'error', headers: {
        'content-type': 'application/json',
        authorization: await authorization(),
      },
      body: JSON.stringify({ parts: [...session.uploadedParts].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : a.partNumber - b.partNumber) }),
      signal: operationTimeout(30_000),
    });

    if (!completeRes.ok) {
      const errBody = await completeRes.text();
      throw new Error(`COMPLETE_UPLOAD_FAILED: 完成上传核验失败 (${completeRes.status}): ${errBody}`);
    }
    await readApiResponse(completeRes, 'completeUploadResponse');
    session.uploadComplete = true;
    delete session.uploadPlan;
    delete session.uploadedFiles;
    delete session.uploadedParts;
    await saveReleaseSession(bundleDir, session);
  } else {
    log(session.jobId ? `已有发布作业，保留原上传会话: ${session.uploadSessionId}` : `复用已完成的上传会话: ${session.uploadSessionId}`);
  }

  // 2. 提交发布作业
  if (!session.jobId) {
    log('正在向平台提交发布作业 (POST /v1/releases)...');
    const releaseRes = await platformFetch(apiUrl, `${apiUrl}/v1/releases`, {
      method: 'POST',
      redirect: 'error', headers: {
        'content-type': 'application/json',
        authorization: await authorization(),
        'idempotency-key': session.idempotencyKey,
      },
      body: JSON.stringify({
        uploadSessionId: session.uploadSessionId,
        manifest,
      }),
      signal: operationTimeout(30_000),
    });

    if (!releaseRes.ok && releaseRes.status !== 202) {
      const errBody = await releaseRes.text();
      throw new Error(`CREATE_RELEASE_FAILED: 提交发布作业失败 (${releaseRes.status}): ${errBody}`);
    }

    const relData = await readApiResponse(releaseRes, 'createReleaseResponse');
    session.jobId = relData.jobId;
    session.state = relData.state;
    await saveReleaseSession(bundleDir, session);
    log(`发布作业已创建: ${session.jobId} (初始状态: ${session.state})`);
  } else {
    log(`复用已存在的发布作业: ${session.jobId}`);
  }

  // 3. 轮询作业状态直至完成
  log('开始轮询发布作业状态...');
  while (Date.now() < deadline) {
    const statusRes = await platformFetch(apiUrl, `${apiUrl}/v1/releases/${session.jobId}`, {
      method: 'GET',
      redirect: 'error', headers: {
        authorization: await authorization(),
      },
      signal: operationTimeout(15_000),
    });

    if (!statusRes.ok) {
      const errBody = await statusRes.text();
      throw new Error(`QUERY_RELEASE_FAILED: 查询发布作业状态失败 (${statusRes.status}): ${errBody}`);
    }

    const statusData = await readApiResponse(statusRes, 'releaseJobResponse');
    session.state = statusData.state;
    await saveReleaseSession(bundleDir, session);

    log(`[${statusData.state}] 阶段: ${statusData.stage}, 重试次数: ${statusData.attempt}`);

    if (statusData.state === 'READY') {
      log('✔ 资产已发布成功并达到 Ready 状态！');
      return {
        ok: true,
        jobId: session.jobId,
        state: 'READY',
        stage: statusData.stage,
        session,
      };
    }

    if (statusData.state === 'CONFLICT' || statusData.state === 'REJECTED') {
      const errMessage =
        statusData.lastError?.details?.[0]?.message ??
        statusData.lastError?.message ??
        `发布失败终止于状态: ${statusData.state}`;
      log(`✖ 发布失败: ${errMessage}`);
      return {
        ok: false,
        jobId: session.jobId,
        state: statusData.state,
        stage: statusData.stage,
        error: errMessage,
        session,
      };
    }

    if (statusData.state === 'RETRY_WAIT') {
      log('作业等待重试，正在触发平台重试机制 (POST /v1/releases/:id/retry)...');
      await platformFetch(apiUrl, `${apiUrl}/v1/releases/${session.jobId}/retry`, {
        method: 'POST',
        redirect: 'error', headers: {
          'content-type': 'application/json',
          authorization: await authorization(),
        },
        body: JSON.stringify({}),
        signal: operationTimeout(15_000),
      }).catch(() => {});
    }

    const pollInterval = options.pollIntervalMs ?? statusData.pollAfterMs ?? 1000;
    await delay(Math.min(pollInterval, 3000),undefined,{signal:operationSignal()});
  }

  throw new Error(`RELEASE_TIMEOUT: 发布作业在 ${timeoutMs}ms 内未达到终态 (当前状态: ${session.state})`);
}

/**
 * 查询发布作业状态
 */
export async function executeStatusCommand(
  options: StatusCommandOptions,
): Promise<StatusCommandResult> {
  const bundleDir = path.resolve(options.bundleDir ?? '.release-bundle');
  let jobId = options.jobId;

  if (!jobId && fs.existsSync(bundleDir)) {
    const session = await loadReleaseSession(bundleDir);
    jobId = session?.jobId;
  }

  if (!jobId) {
    return {
      ok: false,
      error: '必须指定 --job-id 或在包含 .release-session.json 的 Bundle 目录下执行',
    };
  }

  const apiUrl = (await resolvePlatformApiUrl(options.apiUrl) ?? 'http://127.0.0.1:3000').replace(
    /\/+$/,
    '',
  );
  const token = await resolvePlatformToken(apiUrl,options.token);

  if (!token) {
    return {
      ok: false,
      error: '查询发布作业状态需要认证凭据 (--token 或 PLATFORM_TOKEN)',
    };
  }

  const authorization = platformAuthorization(apiUrl, token);
  const res = await platformFetch(apiUrl, `${apiUrl}/v1/releases/${jobId}`, {
    redirect: 'error', headers: {
      authorization: await authorization(),
    },
    signal: operationTimeout(15_000),
  });

  if (!res.ok) {
    const text = await res.text();
    return {
      ok: false,
      error: `查询失败 (${res.status}): ${text}`,
    };
  }

  try {
    const status = await readApiResponse(res, 'releaseJobResponse');
    return { ok: true, status };
  } catch (error: unknown) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * 恢复中断的发布作业
 */
export async function executeResumeCommand(
  options: ReleaseCommandOptions,
): Promise<ReleaseCommandResult> {
  return executeReleaseCommand(options);
}

