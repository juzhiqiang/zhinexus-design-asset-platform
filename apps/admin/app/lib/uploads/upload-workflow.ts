import type { ReleaseManifestV1 } from '@company/contracts';
import { manifestDigest } from '@company/contracts';
import { sanitizeWebManifest } from '#uploads/manifest-validation';
import {
  completeUploadSession,
  createUploadSession,
  submitReleaseJob,
  uploadFileBytes,
  uploadPartBytes,
  type UploadSessionFilePlan,
} from '#uploads/upload-api';

export type WebUploadWorkflowStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function createMemoryStorage(): WebUploadWorkflowStorage {
  const store = new Map<string, string>();
  return {
    getItem: (k) => (typeof window !== 'undefined' ? window.localStorage.getItem(k) : store.get(k) ?? null),
    setItem: (k, v) => {
      if (typeof window !== 'undefined') window.localStorage.setItem(k, v);
      else store.set(k, v);
    },
    removeItem: (k) => {
      if (typeof window !== 'undefined') window.localStorage.removeItem(k);
      else store.delete(k);
    },
  };
}

export type ExecuteWebUploadWorkflowOptions = {
  apiUrl: string;
  token: string;
  subject: string;
  manifest: ReleaseManifestV1;
  filesMap: Map<string, Uint8Array>;
  storage?: WebUploadWorkflowStorage;
  onProgress?: (step: string, percent: number) => void;
  api?: {
    createUploadSession: typeof createUploadSession;
    uploadFileBytes: typeof uploadFileBytes;
    uploadPartBytes?: typeof uploadPartBytes;
    completeUploadSession: typeof completeUploadSession;
    submitReleaseJob: typeof submitReleaseJob;
  };
};

/**
 * 严格执行网页发布全链路时序：
 * 1. 创建上传前持久化待上传清单与摘要；
 * 2. uploadSessionId 在服务返回后立即持久化；
 * 3. 逐文件/分片真实上传字节，失败立即停止抛错；
 * 4. complete 核验（含分片 parts），失败立即停止抛错；
 * 5. 首次 POST release 前持久化固定幂等键及完整原请求，重试严格复用该 key；
 * 6. 连通既有 API，获取有效作业状态。
 */
export async function executeWebUploadWorkflow(
  options: ExecuteWebUploadWorkflowOptions,
): Promise<{ ok: boolean; jobId: string; uploadSessionId: string }> {
  const storage =
    options.storage ??
    (typeof window !== 'undefined'
      ? {
          getItem: (k: string) => window.localStorage.getItem(k),
          setItem: (k: string, v: string) => window.localStorage.setItem(k, v),
          removeItem: (k: string) => window.localStorage.removeItem(k),
        }
      : createMemoryStorage());
  const api = options.api ?? {
    createUploadSession,
    uploadFileBytes,
    uploadPartBytes,
    completeUploadSession,
    submitReleaseJob,
  };
  const partUploader = api.uploadPartBytes ?? uploadPartBytes;
  const onProgress = options.onProgress ?? (() => {});

  const cleanManifest = sanitizeWebManifest(options.manifest);
  const digest = await manifestDigest(cleanManifest);

  const currentSubject = options.subject?.trim();
  if (!currentSubject) {
    throw new Error('SUBJECT_REQUIRED: 网页发布工作流必须提供有效的操作人 subject，严禁跨用户生成未授权恢复记录');
  }

  // 1. 创建上传会话前持久化草稿元数据
  storage.setItem(
    'zhinexus_upload_draft',
    JSON.stringify({
      manifestDigest: digest,
      filesCount: cleanManifest.files.length,
      timestamp: Date.now(),
    }),
  );

  // 核心安全前置检查：在任何上传或网络副作用前核验是否已有待恢复的 pending_release
  const pendingReleaseStr = storage.getItem('zhinexus_pending_release');
  const currentActiveSession = storage.getItem('zhinexus_active_session_id');

  if (pendingReleaseStr) {
    let parsed: any;
    try {
      parsed = JSON.parse(pendingReleaseStr);
    } catch (err: any) {
      if (currentActiveSession) {
        throw new Error(`INVALID_PENDING_RELEASE: 无法解析当前发布会话的持久化记录: ${err.message}`);
      }
    }

    if (parsed) {
      const isSameSession = Boolean(parsed.uploadSessionId && parsed.uploadSessionId === currentActiveSession);

      // 1. 校验 pending 记录自身的完整性与防篡改
      const hasAllFields =
        Boolean(parsed.uploadSessionId) &&
        Boolean(parsed.idempotencyKey) &&
        Boolean(parsed.apiUrl) &&
        Boolean(parsed.subject) &&
        Boolean(parsed.manifestDigest) &&
        Boolean(parsed.manifest);

      let isTampered = false;
      if (hasAllFields) {
        const computed = await manifestDigest(parsed.manifest);
        if (computed !== parsed.manifestDigest) {
          isTampered = true;
        }
      } else {
        isTampered = true;
      }

      // 规则：如果是同会话记录且自身损坏/被篡改，必须 fail-closed 抛错阻断
      if (isSameSession && isTampered) {
        throw new Error(
          `TAMPERED_PENDING_RELEASE: 当前会话 (${parsed.uploadSessionId}) 持久化的发布记录损坏或被篡改，严禁换键重新提交`,
        );
      }

      // 2. 比对是否与当前操作的三元组 (apiUrl, subject, digest) 完全匹配
      const isApiMatch = parsed.apiUrl && parsed.apiUrl.trim() === options.apiUrl.trim();
      const isSubjectMatch = parsed.subject && parsed.subject === currentSubject;
      const isDigestMatch = parsed.manifestDigest && parsed.manifestDigest === digest;

      if (!isTampered && isApiMatch && isSubjectMatch && isDigestMatch) {
        // 同三元组/摘要的有效 pending：说明产物上传与 complete 阶段已就绪，直接重放原 release，完全跳过 PUT / complete！
        onProgress('检测到未完成的发布提交记录，正在直接重放原幂等键提交...', 90);
        const releaseRes = await api.submitReleaseJob(
          options.apiUrl,
          options.token,
          parsed.uploadSessionId,
          parsed.manifest,
          parsed.idempotencyKey,
        );

        onProgress(`发布作业已创建 (${releaseRes.jobId})`, 100);

        storage.setItem(
          'zhinexus_web_release_session',
          JSON.stringify({
            jobId: releaseRes.jobId,
            uploadSessionId: parsed.uploadSessionId,
            idempotencyKey: parsed.idempotencyKey,
            state: releaseRes.state,
            timestamp: Date.now(),
          }),
        );

        storage.removeItem('zhinexus_upload_draft');
        storage.removeItem('zhinexus_pending_release');
        storage.removeItem('zhinexus_active_session_id');
        storage.removeItem('zhinexus_active_session_plan');

        return {
          ok: true,
          jobId: releaseRes.jobId,
          uploadSessionId: parsed.uploadSessionId,
        };
      }
    }
  }

  onProgress('正在创建不可变上传会话...', 10);

  // 检查是否已有活跃的会话可恢复（必须严格绑定 manifestDigest、apiUrl、subject）
  let uploadSessionId = storage.getItem('zhinexus_active_session_id') || '';
  let sessionFiles: Array<UploadSessionFilePlan> = [];

  const existingSessionData = storage.getItem('zhinexus_active_session_plan');

  if (uploadSessionId && existingSessionData) {
    try {
      const planRecord = JSON.parse(existingSessionData);
      const isDigestMatch = planRecord && planRecord.manifestDigest === digest;
      const isApiMatch = planRecord && planRecord.apiUrl && planRecord.apiUrl.trim() === options.apiUrl.trim();
      const isSubjectMatch = planRecord && planRecord.subject && planRecord.subject === currentSubject;
      const isSessionMatch = planRecord && planRecord.uploadSessionId === uploadSessionId;

      // 检查文件计划的 URL 是否已到期
      const now = Date.now();
      const isExpired =
        Array.isArray(planRecord.files) &&
        planRecord.files.some((f: UploadSessionFilePlan) => {
          if (!f.expiresAt) return false;
          return Date.parse(f.expiresAt) <= now;
        });

      // 此时无当前有效 pending，若预签名 URL 已到期，必须安全废弃并创建新 session，避免向过期 URL 发起 PUT
      if (
        isDigestMatch &&
        isApiMatch &&
        isSubjectMatch &&
        isSessionMatch &&
        Array.isArray(planRecord.files) &&
        planRecord.files.length > 0 &&
        !isExpired
      ) {
        sessionFiles = planRecord.files;
      } else {
        uploadSessionId = '';
        storage.removeItem('zhinexus_active_session_id');
        storage.removeItem('zhinexus_active_session_plan');
      }
    } catch {
      uploadSessionId = '';
      storage.removeItem('zhinexus_active_session_id');
      storage.removeItem('zhinexus_active_session_plan');
    }
  }

  if (!uploadSessionId || sessionFiles.length === 0) {
    const sessionRes = await api.createUploadSession(options.apiUrl, options.token, cleanManifest);
    uploadSessionId = sessionRes.uploadSessionId;
    sessionFiles = sessionRes.files;

    // 2. uploadSessionId 在服务返回后立即持久化，并绑定 manifestDigest、apiUrl 与 subject
    storage.setItem('zhinexus_active_session_id', uploadSessionId);
    storage.setItem(
      'zhinexus_active_session_plan',
      JSON.stringify({
        uploadSessionId,
        manifestDigest: digest,
        apiUrl: options.apiUrl.trim(),
        subject: currentSubject,
        files: sessionFiles,
        timestamp: Date.now(),
      }),
    );
  }

  onProgress('正在推送真实预构建产物与手动截图...', 20);

  // 3. 逐文件/分片真实字节上传（绝不吞错，收集分片 ETag）
  const uploadedParts: Array<{ path: string; partNumber: number; etag: string }> = [];
  const totalFiles = sessionFiles.length;
  for (let i = 0; i < totalFiles; i++) {
    const plan = sessionFiles[i]!;
    const bytes = options.filesMap.get(plan.path);
    if (!bytes) {
      throw new Error(`FILE_NOT_FOUND: 待上传文件未在内存映射中找到: ${plan.path}`);
    }

    if (plan.multipart && plan.multipart.parts && plan.multipart.parts.length > 0) {
      for (const part of plan.multipart.parts) {
        const offset = (part.partNumber - 1) * plan.multipart.partSize;
        const chunk = bytes.subarray(offset, offset + plan.multipart.partSize);
        const res = await partUploader(part.uploadUrl, chunk);
        uploadedParts.push({
          path: plan.path,
          partNumber: part.partNumber,
          etag: res.etag,
        });
      }
    } else if (plan.uploadUrl) {
      // 单文件直接上传
      await api.uploadFileBytes(plan.uploadUrl, bytes);
    } else {
      throw new Error(`INVALID_PLAN: 计划中缺少有效上传地址: ${plan.path}`);
    }

    onProgress(`已上传 ${i + 1}/${totalFiles}: ${plan.path}`, 20 + Math.floor(((i + 1) / totalFiles) * 50));
  }

  onProgress('正在核验上传产物存储摘要一致性...', 75);

  // 4. 完成核验（若失败立即终止抛错，携带已上传的分片 parts）
  await api.completeUploadSession(options.apiUrl, options.token, uploadSessionId, uploadedParts);
  onProgress('上传核验通过，正在准备发布提交...', 85);

  // 5. 首次 POST release 前持久化固定幂等键及完整原请求
  const idempotencyKey = `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  storage.setItem(
    'zhinexus_pending_release',
    JSON.stringify({
      idempotencyKey,
      uploadSessionId,
      apiUrl: options.apiUrl.trim(),
      subject: currentSubject,
      manifest: cleanManifest,
      manifestDigest: digest,
      timestamp: Date.now(),
    }),
  );

  onProgress('正在提交发布作业...', 90);

  // 6. 提交发布作业（重试时严格复用该 key）
  const releaseRes = await api.submitReleaseJob(
    options.apiUrl,
    options.token,
    uploadSessionId,
    cleanManifest,
    idempotencyKey,
  );

  onProgress(`发布作业已创建 (${releaseRes.jobId})`, 100);

  // 成功提交后更新最终持久化，并清理草稿、pending 与 active 会话（真正失败才保留供恢复）
  storage.setItem(
    'zhinexus_web_release_session',
    JSON.stringify({
      jobId: releaseRes.jobId,
      uploadSessionId,
      idempotencyKey,
      state: releaseRes.state,
      timestamp: Date.now(),
    }),
  );

  storage.removeItem('zhinexus_upload_draft');
  storage.removeItem('zhinexus_pending_release');
  storage.removeItem('zhinexus_active_session_id');
  storage.removeItem('zhinexus_active_session_plan');

  return {
    ok: true,
    jobId: releaseRes.jobId,
    uploadSessionId,
  };
}
