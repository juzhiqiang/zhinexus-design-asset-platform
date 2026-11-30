'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { manifestDigest, type PublishingOptionsResponse, type ReleaseManifestV1, type VariantRef } from '@company/contracts';
import { getStoredSession, loadCompanySession, platformApiOrigin, type UserSession } from '../lib/auth';
import { CategoryApiError, readPublishingOptions } from '../lib/categories-client';
import {
  validateVariantScreenshots,
  createManualScreenshotRef,
  type ScreenshotValidationResult,
} from '../lib/uploads/screenshot-validation';
import {
  createEmptySevenComponentsDraft,
  validateUploadFiles,
  executeWebUploadWorkflow,
  computeBrowserSha256,
  fetchReleaseJob,
  parseAndValidateImportedManifest,
  attachLocalFile,
  submitReleaseJob,
  buildPublishingManifest,
} from '../lib/uploads/manifest-form';
import { UploadImportAndSelectionSteps } from './UploadImportAndSelectionSteps';
import { VariantScreenshotsStep } from './VariantScreenshotsStep';
import { UploadSubmitAndJobStatus } from './UploadSubmitAndJobStatus';

const LOCAL_STORAGE_WEB_RELEASE = 'zhinexus_web_release_session';
const LOCAL_STORAGE_PENDING_RELEASE = 'zhinexus_pending_release';
const LOCAL_STORAGE_ACTIVE_SESSION = 'zhinexus_active_session_id';

const EMPTY_WEB_MANIFEST: ReleaseManifestV1 = {
  schemaVersion: 1,
  channel: 'web',
  packages: [],
  variants: [],
  reports: [],
  files: [],
};

export default function WebUploadConsole() {
  const [session, setSession] = useState<UserSession | null>(() => getStoredSession());
  const [apiUrl, setApiUrl] = useState<string>(platformApiOrigin);

  // 默认空工作台：引导导入真实冻结产物清单与 tarball，演示草稿可手动一键加载
  const [manifest, setManifest] = useState<ReleaseManifestV1>(EMPTY_WEB_MANIFEST);
  const [filesMap, setFilesMap] = useState<Map<string, Uint8Array>>(() => new Map());
  const draftGeneration = useRef(0);
  const fileReads = useRef(new Map<string, object>());
  // 每条路径以最后一次用户操作为准；旧读取不能覆盖替换或撤销删除。
  const beginFileRead = (paths: string[]) => {
    const operation = {};
    const generation = draftGeneration.current;
    for (const path of paths) fileReads.current.set(path, operation);
    return (path: string) => generation === draftGeneration.current && fileReads.current.get(path) === operation;
  };
  const [variantFilter, setVariantFilter] = useState('all');
  const [locateTarget, setLocateTarget] = useState('');
  useEffect(() => {
    if (!locateTarget) return;
    const row = document.getElementById('variant-' + locateTarget);
    row?.scrollIntoView({ block: 'center' });
    row?.focus();
    setLocateTarget('');
  }, [locateTarget, variantFilter]);
  const locateVariant = (id: string) => { setVariantFilter('all'); setLocateTarget(id); };

  const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>([]);
  const [publishingOptions, setPublishingOptions] = useState<PublishingOptionsResponse | null>(null);
  const [optionsError, setOptionsError] = useState('');
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsRefresh, setOptionsRefresh] = useState(0);
  const optionsGeneration = useRef(0);
  const selection = useMemo(() => buildPublishingManifest(manifest, selectedVariantIds, publishingOptions?.categories ?? []), [manifest, selectedVariantIds, publishingOptions]);
  const validationManifest = selection.ok ? selection.value : manifest;

  const [validation, setValidation] = useState<ScreenshotValidationResult>({
    ok: false,
    missingVariantIds: [],
    issues: [],
  });
  const [fileIssues, setFileIssues] = useState<Array<{ code: string; path: string; message: string }>>([]);
  const [isValidatingFiles, setIsValidatingFiles] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobState, setJobState] = useState<any>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingResumeKey, setPendingResumeKey] = useState<string | null>(null);

  // 1. 初始化鉴权与断点恢复检测
  useEffect(() => {
    const s = getStoredSession();
    if (s) setSession(s);
    void loadCompanySession().then(value=>{if(value)setSession(value);});

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const queryApiUrl = params.get('apiUrl');
      if (queryApiUrl) {
        setApiUrl(queryApiUrl);
        localStorage.setItem('zhinexus_api_url', queryApiUrl);
      } else {
        const storedApiUrl = localStorage.getItem('zhinexus_api_url');
        if (storedApiUrl) setApiUrl(storedApiUrl);
      }

      try {
        const savedJob = localStorage.getItem(LOCAL_STORAGE_WEB_RELEASE);
        if (savedJob) {
          const parsed = JSON.parse(savedJob);
          if (parsed.jobId) {
            setActiveJobId(parsed.jobId);
          }
        }
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    const generation = ++optionsGeneration.current;
    setPublishingOptions(null); setOptionsError('');
    setOptionsLoading(false);
    if (!session) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && generation === optionsGeneration.current;
    setOptionsLoading(true);
    void readPublishingOptions({ apiUrl, token: session.token, signal: controller.signal }).then(value => {
      if (current()) setPublishingOptions(value);
    }).catch(failure => {
      if (current()) setOptionsError(failure instanceof Error ? failure.message : '读取发布选项失败。');
    }).finally(() => { if (current()) setOptionsLoading(false); });
    return () => { controller.abort(); optionsGeneration.current++; };
  }, [apiUrl, session, optionsRefresh]);

  // 1.1 动态断点恢复资格核验：当 session.subject 或 apiUrl 变更时严格 fail-closed 检查
  useEffect(() => {
    if (!session?.subject) {
      setPendingResumeKey(null);
      return;
    }

    const currentApi = (apiUrl || localStorage.getItem('zhinexus_api_url') || 'http://127.0.0.1:3000').trim();

    try {
      const savedPending = localStorage.getItem(LOCAL_STORAGE_PENDING_RELEASE);
      if (!savedPending) {
        setPendingResumeKey(null);
        return;
      }

      const parsed = JSON.parse(savedPending);
      const hasRequiredFields =
        Boolean(parsed.idempotencyKey) &&
        Boolean(parsed.uploadSessionId) &&
        Boolean(parsed.apiUrl) &&
        Boolean(parsed.subject) &&
        Boolean(parsed.manifestDigest) &&
        Boolean(parsed.manifest);

      if (!hasRequiredFields) {
        setPendingResumeKey(null);
        return;
      }

      const apiMatches = parsed.apiUrl.trim() === currentApi;
      const subjectMatches = parsed.subject === session.subject;

      if (!apiMatches || !subjectMatches) {
        setPendingResumeKey(null);
        return;
      }

      // 重算 pending.manifest 摘要防篡改
      let cancelled = false;
      manifestDigest(parsed.manifest)
        .then((computedDigest) => {
          if (!cancelled) {
            if (computedDigest === parsed.manifestDigest) {
              setPendingResumeKey(parsed.idempotencyKey);
            } else {
              setPendingResumeKey(null);
            }
          }
        })
        .catch(() => {
          if (!cancelled) setPendingResumeKey(null);
        });

      return () => {
        cancelled = true;
      };
    } catch {
      setPendingResumeKey(null);
    }
  }, [session?.subject, apiUrl]);

  // 2. 变体截图与文件完整性校验（含代际取消保护与校验中提交禁用）
  useEffect(() => {
    const res = validateVariantScreenshots(validationManifest.variants, validationManifest.packages);
    setValidation(res);

    let cancelled = false;
    setIsValidatingFiles(true);

    validateUploadFiles(validationManifest, filesMap)
      .then((fRes) => {
        if (!cancelled) {
          setFileIssues(fRes.issues);
          setIsValidatingFiles(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFileIssues([
            {
              code: 'CHECKSUM_FAILED',
              path: 'files',
              message: `文件校验异常: ${err.message || '未知错误'}`,
            },
          ]);
          setIsValidatingFiles(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [validationManifest, filesMap]);

  // 3. 发布作业轮询
  useEffect(() => {
    if (!activeJobId || !session?.token) return;

    let timer: any;
    let cancelled = false;

    async function poll() {
      try {
        const data = await fetchReleaseJob(apiUrl, session!.token, activeJobId!);
        if (!cancelled) {
          setJobState(data);
          if (data.state === 'READY' || data.state === 'CONFLICT' || data.state === 'REJECTED') {
            setStatusMessage(`发布状态机完成: ${data.state}`);
            return;
          }
          timer = setTimeout(poll, 600);
        }
      } catch (err: any) {
        if (!cancelled) {
          setStatusMessage(`轮询状态中: ${err.message}`);
          timer = setTimeout(poll, 1000);
        }
      }
    }

    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeJobId, session, apiUrl]);

  // 加载 7 组件 14 实现演示草稿（用于演练与回归验证）
  const handleLoadDemoDraft = () => {
    draftGeneration.current++;
    fileReads.current.clear();
    const demo = createEmptySevenComponentsDraft('0.0.6');
    setManifest(demo.manifest);
    setFilesMap(demo.filesMap);
    setSelectedVariantIds(demo.manifest.variants.map((variant) => variant.variantId));
    setStatusMessage('已加载 7 组件 14 实现演示草稿，请为每个实现关联有效展示截图。');
  };

  // 单个变体上传真实展示截图
  const handleFileChange = async (variantId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const shotPath = `screenshots/${variantId}-default.png`;
    const currentRead = beginFileRead([shotPath]);

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const fileSha = await computeBrowserSha256(bytes);
    if (!currentRead(shotPath)) return;

    setFilesMap(current => new Map([...current, [shotPath, bytes]]));
    setManifest(current => ({
      ...current,
      variants: current.variants.map((v) => {
        if (v.variantId === variantId) {
          const pkgTarball = current.packages.find((p) => p.name === v.packageName)?.tarball;
          const example = v.examples[0]!;
          return {
            ...v,
            screenshots: [
              createManualScreenshotRef({
                id: `shot-${variantId}-default`,
                variantId: v.variantId,
                framework: v.framework,
                packageVersion: v.packageVersion,
                packageSha256: pkgTarball?.sha256 || '00',
                exampleId: example.id,
                state: example.requiredStates[0],
                imagePath: shotPath,
                imageSha256: fileSha,
                imageBytes: bytes.byteLength,
                width: example.width,
                height: example.height,
              }),
            ],
          };
        }
        return v;
      }),
      files: [
        ...current.files.filter((f) => f.path !== shotPath),
        { path: shotPath, sha256: fileSha, bytes: bytes.byteLength },
      ],
    }));
    setStatusMessage(`已为实现 ${variantId} 上传有效展示截图 (${bytes.byteLength} 字节)`);
  };

  // 批量关联本地展示截图（从所选多个文件中自动按 variantId 匹配）
  const handleBatchScreenshots = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const matches = Array.from(files, file => {
      const cleanName = file.name.replace(/\.(png|jpe?g)$/i, '').replace(/-default$/, '');
      return { file, variant: manifest.variants.find(v => cleanName === v.variantId || file.name.includes(v.variantId)) };
    }).filter((entry): entry is { file: File; variant: VariantRef } => Boolean(entry.variant));
    const currentRead = beginFileRead(matches.map(({ variant }) => `screenshots/${variant.variantId}-default.png`));
    const nextMap = new Map<string, Uint8Array>();
    const screenshots = new Map<string, VariantRef['screenshots']>();
    const newFilesMap = new Map<string, ReleaseManifestV1['files'][number]>();

    for (const { file, variant: v } of matches) {
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const fileSha = await computeBrowserSha256(bytes);
      const pkgTarball = manifest.packages.find((p) => p.name === v.packageName)?.tarball;
      const example = v.examples[0]!;
      const shotPath = `screenshots/${v.variantId}-default.png`;
      nextMap.set(shotPath, bytes);

      const shotRef = createManualScreenshotRef({
        id: `shot-${v.variantId}-default`,
        variantId: v.variantId,
        framework: v.framework,
        packageVersion: v.packageVersion,
        packageSha256: pkgTarball?.sha256 || '00',
        exampleId: example.id,
        state: example.requiredStates[0],
        imagePath: shotPath,
        imageSha256: fileSha,
        imageBytes: bytes.byteLength,
        width: example.width,
        height: example.height,
      });

      screenshots.set(v.variantId, [shotRef]);
      newFilesMap.set(shotPath, { path: shotPath, sha256: fileSha, bytes: bytes.byteLength });
    }

    for (const path of nextMap.keys()) {
      if (!currentRead(path)) { nextMap.delete(path); newFilesMap.delete(path); }
    }
    for (const [id, shots] of screenshots) if (!currentRead(shots[0]!.image.path)) screenshots.delete(id);
    const matchedCount = screenshots.size;
    if (!matchedCount) return;
    setFilesMap(current => new Map([...current, ...nextMap]));
    setManifest(current => ({
      ...current,
      variants: current.variants.map(v => screenshots.has(v.variantId) ? { ...v, screenshots: screenshots.get(v.variantId)! } : v),
      files: [...new Map([...current.files.map(f => [f.path, f] as const), ...newFilesMap]).values()],
    }));
    setStatusMessage(`成功批量关联 ${matchedCount} 张有效展示截图并计算摘要`);
  };

  // 删除某变体的截图（真实用户操作）
  const handleRemoveScreenshot = (variantId: string) => {
    const shotPath = `screenshots/${variantId}-default.png`;
    beginFileRead([shotPath]);
    setFilesMap(current => {
      const next = new Map(current);
      next.delete(shotPath);
      return next;
    });

    const updatedVariants = manifest.variants.map((v) => {
      if (v.variantId === variantId) {
        return { ...v, screenshots: [] };
      }
      return v;
    });

    const updatedFiles = manifest.files.filter((f) => f.path !== shotPath);
    setManifest({
      ...manifest,
      variants: updatedVariants,
      files: updatedFiles,
    });
    setStatusMessage(`已移除实现 ${variantId} 的展示截图`);
  };

  // 导入外部 Manifest JSON 文件
  const handleImportManifest = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = parseAndValidateImportedManifest(text);
      if (res.ok && res.manifest) {
        draftGeneration.current++;
        fileReads.current.clear();
        setManifest(res.manifest);
        setSelectedVariantIds(res.manifest.variants.map(variant => variant.variantId));
        setStatusMessage(`成功导入外部 Manifest 清单 (${res.manifest.variants.length} 实现，${res.manifest.files.length} 文件)`);
      } else {
        setStatusMessage(`导入 Manifest 失败: ${res.error}`);
      }
    } catch (err: any) {
      setStatusMessage(`读取 Manifest 文件异常: ${err.message}`);
    }
  };

  // 导入本地预构建产物文件或目录（按实际路径映射，保持清单期望摘要不变，错字节由核验阻断）
  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    let importedCount = 0;
    const nextMap = new Map<string, Uint8Array>();
    const imports = Array.from(files, file => {
      const normalizedPath = ((file as any).webkitRelativePath || file.name).replace(/\\/g, '/') as string;
      const slashIndex = normalizedPath.indexOf('/');
      const cleanPath = slashIndex !== -1 ? normalizedPath.slice(slashIndex + 1) : normalizedPath;
      const aliases = manifest.files.filter(mf => mf.path === normalizedPath || mf.path === cleanPath
        || normalizedPath.endsWith('/' + mf.path) || (file.name.endsWith('.tgz') && mf.path.endsWith('/' + file.name))).map(mf => mf.path);
      return { file, normalizedPath, aliases };
    });
    const currentRead = beginFileRead(imports.flatMap(({ normalizedPath, aliases }) => [normalizedPath, ...aliases]));

    // 1. 将选择的文件保存到映射（支持相对路径与直接文件名，自动关联到 manifest.files）
    for (const { file, normalizedPath, aliases } of imports) {
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);

      await attachLocalFile(nextMap, normalizedPath, bytes);

      // 路径匹配规则并关联到 manifest.files，但严禁改写 manifest 中期望的 bytes 与 sha256！
      for (const path of aliases) nextMap.set(path, bytes);
      importedCount++;
    }

    for (const path of nextMap.keys()) if (!currentRead(path)) nextMap.delete(path);
    if (!nextMap.size) return;
    setFilesMap(current => new Map([...current, ...nextMap]));
    // 核心安全约束：保持 manifest 原始期望值不变，由 validateUploadFiles 对真实字节进行尺寸与 SHA-256 核验与阻断
    setStatusMessage(`成功导入 ${importedCount} 个本地预构建产物文件并完成路径映射`);
  };

  // 恢复未完成的发布请求：直接重放原持久化的 manifest、uploadSessionId 与 idempotencyKey，绝不依赖可能为空的页面草稿状态
  const handleResumePendingRelease = async () => {
    if (!session?.token) return;
    const pendingReleaseStr = localStorage.getItem(LOCAL_STORAGE_PENDING_RELEASE);
    if (!pendingReleaseStr) {
      setStatusMessage('未找到可恢复的发布请求记录');
      setPendingResumeKey(null);
      return;
    }
    let pending: any;
    try {
      pending = JSON.parse(pendingReleaseStr);
    } catch {
      setStatusMessage('恢复记录损坏，无法解析');
      return;
    }

    const hasRequiredFields =
      Boolean(pending.uploadSessionId) &&
      Boolean(pending.idempotencyKey) &&
      Boolean(pending.manifest) &&
      Boolean(pending.manifestDigest) &&
      Boolean(pending.apiUrl) &&
      Boolean(pending.subject);

    if (!hasRequiredFields) {
      setStatusMessage('恢复记录不完整，缺少必须的绑定字段，拒绝恢复重放');
      return;
    }

    const targetApiUrl = apiUrl.trim() || 'http://127.0.0.1:3000';
    if (pending.apiUrl.trim() !== targetApiUrl) {
      setStatusMessage(`恢复记录绑定的 API 地址 (${pending.apiUrl}) 与当前环境 (${targetApiUrl}) 不一致，禁止恢复重放`);
      return;
    }
    if (pending.subject !== session?.subject) {
      setStatusMessage(`恢复记录绑定的用户 (${pending.subject}) 与当前登录用户 (${session?.subject}) 不一致，禁止恢复重放`);
      return;
    }

    // 重算摘要防篡改
    const computedDigest = await manifestDigest(pending.manifest);
    if (computedDigest !== pending.manifestDigest) {
      setStatusMessage('恢复记录中的 Manifest 内容与期望摘要不一致（清单已被篡改），拒绝恢复重放');
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(`正在使用原幂等键 (${pending.idempotencyKey}) 恢复提交发布作业...`);

    try {
      const releaseRes = await submitReleaseJob(
        targetApiUrl,
        session.token,
        pending.uploadSessionId,
        pending.manifest,
        pending.idempotencyKey,
      );

      setActiveJobId(releaseRes.jobId);
      localStorage.setItem(
        LOCAL_STORAGE_WEB_RELEASE,
        JSON.stringify({
          jobId: releaseRes.jobId,
          uploadSessionId: pending.uploadSessionId,
          idempotencyKey: pending.idempotencyKey,
          state: releaseRes.state,
          timestamp: Date.now(),
        }),
      );
      // 成功恢复后彻底清理 pending、active 会话与草稿
      localStorage.removeItem(LOCAL_STORAGE_PENDING_RELEASE);
      localStorage.removeItem(LOCAL_STORAGE_ACTIVE_SESSION);
      localStorage.removeItem('zhinexus_active_session_plan');
      localStorage.removeItem('zhinexus_upload_draft');
      setPendingResumeKey(null);
      setStatusMessage(`恢复提交成功，作业已创建 (${releaseRes.jobId})，正在持续轮询状态机...`);
    } catch (err: any) {
      setStatusMessage(`恢复发布失败: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // 提交发布流程：严格按照时序持久化并调用实际接口，绝不吞错
  const handleSubmitRelease = async () => {
    if (!session?.token || !session?.subject) return;

    setIsSubmitting(true);
    setStatusMessage('正在执行提交前最终快照完整性核验...');

    try {
      // Freeze selections from the current draft and recheck explicit categories against the real API.
      let categories = publishingOptions?.categories ?? [];
      if (manifest.variants.some(variant => selectedVariantIds.includes(variant.variantId) && variant.category !== undefined)) {
        const generation = optionsGeneration.current;
        let latestOptions: PublishingOptionsResponse;
        try {
          latestOptions = await readPublishingOptions({ apiUrl, token: session.token });
        } catch (failure) {
          if (generation !== optionsGeneration.current) return;
          if (failure instanceof CategoryApiError && [401, 403].includes(failure.status)) {
            optionsGeneration.current++;
            setPublishingOptions(null); setOptionsError(failure.message); setOptionsLoading(false);
          }
          throw failure;
        }
        if (generation !== optionsGeneration.current) return;
        setPublishingOptions(latestOptions);
        categories = latestOptions.categories;
      }
      const finalSelection = buildPublishingManifest(manifest, selectedVariantIds, categories);
      if (!finalSelection.ok) {
        setStatusMessage(`发布选择未通过: ${finalSelection.issues.map(issue => issue.message).join('；')}`);
        return;
      }
      const finalManifest = finalSelection.value;
      // 核心门禁：即使 UI 状态未显示异常，也必须对当前 manifest 与 filesMap 快照同步重跑真实校验
      const finalScreenshotRes = validateVariantScreenshots(finalManifest.variants, finalManifest.packages);
      if (!finalScreenshotRes.ok) {
        setValidation(finalScreenshotRes);
        setStatusMessage('提交前变体截图核验未通过，阻断发布');
        return;
      }

      const finalFileRes = await validateUploadFiles(finalManifest, filesMap);
      if (!finalFileRes.ok || finalFileRes.issues.length > 0) {
        setFileIssues(finalFileRes.issues);
        setStatusMessage(
          `提交前文件核验失败: 存在 ${finalFileRes.issues.length} 处哈希或尺寸异常 (${finalFileRes.issues[0]?.message})，阻断发布`,
        );
        return;
      }

      if (finalManifest.variants.length === 0 || finalManifest.files.length === 0) {
        setStatusMessage('发布清单变体或产物文件列表不能为空，阻断发布');
        return;
      }

      setStatusMessage('正在初始化真实文件上传流水线...');
      setUploadProgress(10);

      const targetApiUrl = apiUrl.trim() || 'http://127.0.0.1:3000';
      const result = await executeWebUploadWorkflow({
        apiUrl: targetApiUrl,
        token: session.token,
        manifest: finalManifest,
        filesMap,
        subject: session.subject,
        onProgress: (step, percent) => {
          setStatusMessage(step);
          setUploadProgress(percent);
        },
      });

      setActiveJobId(result.jobId);
      setPendingResumeKey(null);
      setStatusMessage(`任务已成功创建 (${result.jobId})，正在持续轮询状态机...`);
    } catch (err: any) {
      // 核心要求：上传或核验失败必须停止并报错，严禁吞错继续
      setStatusMessage(`发布失败: ${err?.message || String(err)}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const checksPassed =
    selection.ok &&
    validation.ok &&
    fileIssues.length === 0 &&
    manifest.variants.length > 0 &&
    manifest.files.length > 0 &&
    !isValidatingFiles;
  const canSubmit = checksPassed && !isSubmitting;

  const variantPaths = (variant: VariantRef) => {
    const pkg = manifest.packages.find(item => item.name === variant.packageName && item.version === variant.packageVersion);
    return [pkg?.tarball.path, variant.api.path, variant.docs.path, ...variant.screenshots.map(shot => shot.image.path), ...variant.examples.flatMap(example => example.previewFiles.map(file => file.path))];
  };
  const variantHasError = (variant: VariantRef) => {
    return validation.issues.some(issue => issue.variantId === variant.variantId)
      || fileIssues.some(issue => variantPaths(variant).includes(issue.path))
      || (!selection.ok && selection.issues.some(issue => issue.message.includes(variant.variantId) || issue.message.includes(variant.componentId)));
  };
  const visibleVariants = manifest.variants.filter(variant => variantFilter === 'missing' ? !variant.screenshots.length : variantFilter === 'error' ? variantHasError(variant) : true);

  return (
    <main>
      <div className="zn-page-header access-heading">
        <div className="zn-header-copy">
          <h1>上传发布</h1>
          <p className="lead">导入本地冻结产物清单与双框架截图，校验通过后创建不可变发布任务。</p>
        </div>
      </div>

      <UploadImportAndSelectionSteps
        session={session}
        apiUrl={apiUrl}
        manifest={manifest}
        selectedVariantIds={selectedVariantIds}
        publishingOptions={publishingOptions}
        optionsError={optionsError}
        optionsLoading={optionsLoading}
        selection={selection}
        isSubmitting={isSubmitting}
        pendingResumeKey={pendingResumeKey}
        onImportManifest={handleImportManifest}
        onImportFiles={handleImportFiles}
        onLoadDemoDraft={handleLoadDemoDraft}
        onSelectVariantIds={setSelectedVariantIds}
        onRefreshOptions={() => setOptionsRefresh((value) => value + 1)}
        onResumePendingRelease={() => void handleResumePendingRelease()}
        onDiscardPendingRelease={() => {
          localStorage.removeItem(LOCAL_STORAGE_PENDING_RELEASE);
          localStorage.removeItem(LOCAL_STORAGE_ACTIVE_SESSION);
          setPendingResumeKey(null);
        }}
      />

      <VariantScreenshotsStep
        manifest={manifest}
        validationManifest={validationManifest}
        visibleVariants={visibleVariants}
        selectedVariantIds={selectedVariantIds}
        publishingOptions={publishingOptions}
        optionsLoading={optionsLoading}
        validation={validation}
        fileIssues={fileIssues}
        isValidatingFiles={isValidatingFiles}
        checksPassed={checksPassed}
        variantFilter={variantFilter}
        isSubmitting={isSubmitting}
        variantPaths={variantPaths}
        onVariantFilterChange={setVariantFilter}
        onBatchScreenshots={handleBatchScreenshots}
        onLocateVariant={locateVariant}
        onToggleVariantPackage={(packageName, checked) => {
          const packageIds = manifest.variants.filter((variant) => variant.packageName === packageName).map((variant) => variant.variantId);
          setSelectedVariantIds((current) => (checked ? [...new Set([...current, ...packageIds])] : current.filter((id) => !packageIds.includes(id))));
        }}
        onComponentCategoryChange={(componentId, category) => {
          setManifest((current) => ({
            ...current,
            variants: current.variants.map((variant) => {
              if (variant.componentId !== componentId) return variant;
              const updated = { ...variant };
              if (category) updated.category = category;
              else delete updated.category;
              return updated;
            }),
          }));
        }}
        onRemoveScreenshot={handleRemoveScreenshot}
        onUploadScreenshot={handleFileChange}
      />

      <UploadSubmitAndJobStatus
        manifest={manifest}
        validationManifest={validationManifest}
        filesCount={filesMap.size}
        selection={selection}
        isValidatingFiles={isValidatingFiles}
        checksPassed={checksPassed}
        canSubmit={canSubmit}
        isSubmitting={isSubmitting}
        uploadProgress={uploadProgress}
        statusMessage={statusMessage}
        activeJobId={activeJobId}
        jobState={jobState}
        onSubmitRelease={() => void handleSubmitRelease()}
      />
    </main>
  );
}
