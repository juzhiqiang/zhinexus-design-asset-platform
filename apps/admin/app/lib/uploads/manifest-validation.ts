import type {
  ArtifactRef,
  ComponentCategory,
  ReleaseManifestV1,
  VariantRef,
} from '@company/contracts';
import { UPLOAD_LIMITS, validateManifest } from '@company/contracts';

/**
 * 在浏览器端通过 Web Crypto 计算字节数组的 SHA-256 哈希
 */
export async function computeBrowserSha256(bytes: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 将用户导入的 Manifest 强制转换为合规的网页手动提交格式 (channel: 'web')
 * 1. channel 强制为 'web'；
 * 2. 所有关联截图强制转换为 source: 'manual-upload' 与 environmentKey: 'unknown-manual'；
 * 3. 移除自动报告及仅限 CLI 的源码、调试材料，将兼容性结果置为 candidate；
 * 4. 汇总所有必须上传的文件清单 files。
 */
export function sanitizeWebManifest(input: ReleaseManifestV1): ReleaseManifestV1 {
  const sanitizedVariants: VariantRef[] = input.variants.map(({ sourceBundle: _source, codePlayground: _playground, ...variant }) => {
    const manualScreenshots = variant.screenshots.map((shot) => {
      const copy = {
        ...shot,
        source: 'manual-upload' as const,
        environmentKey: 'unknown-manual',
      };
      delete (copy as { reportId?: string }).reportId;
      return copy;
    });

    // 网页手动提交不声称 passed
    const compatibility = variant.compatibility.map((c) => {
      const copy = {
        ...c,
        status: 'candidate' as const,
      };
      delete (copy as { reportId?: string }).reportId;
      return copy;
    });

    return {
      ...variant,
      screenshots: manualScreenshots,
      compatibility,
    };
  });

  // 整理 files 清单
  const fileSet = new Map<string, ArtifactRef>();
  for (const pkg of input.packages) {
    fileSet.set(pkg.tarball.path, pkg.tarball);
  }
  for (const v of sanitizedVariants) {
    fileSet.set(v.api.path, v.api);
    fileSet.set(v.docs.path, v.docs);
    for (const ex of v.examples) {
      for (const pf of ex.previewFiles) {
        fileSet.set(pf.path, pf);
      }
    }
    for (const shot of v.screenshots) {
      fileSet.set(shot.image.path, shot.image);
    }
  }

  const files = [...fileSet.values()].sort((a, b) => a.path.localeCompare(b.path));

  return {
    schemaVersion: 1,
    channel: 'web',
    packages: input.packages,
    variants: sanitizedVariants,
    reports: [], // 手动提交无自动检测报告
    files,
  };
}

/** Select existing implementations; their framework, package and artifact identities remain frozen. */
export type PublishingManifestResult =
  | { ok: true; value: ReleaseManifestV1 }
  | { ok: false; issues: Array<{ code: string; path: string; message: string }> };

export function buildPublishingManifest(
  input: ReleaseManifestV1,
  selectedVariantIds: readonly string[],
  categories: readonly ComponentCategory[],
): PublishingManifestResult {
  const issues: Array<{ code: string; path: string; message: string }> = [];
  const ids = new Set(selectedVariantIds);
  if (!ids.size) issues.push({ code: 'VARIANT_REQUIRED', path: '/variants', message: '请至少选择一个实际存在的框架实现。' });
  for (const id of ids) {
    if (!input.variants.some((variant) => variant.variantId === id)) {
      issues.push({ code: 'REFERENCE_NOT_FOUND', path: '/variants', message: `清单中不存在实现 ${id}，请导入对应框架的真实产物。` });
    }
  }
  const variants = input.variants.filter((variant) => ids.has(variant.variantId));
  const packages = new Set(variants.map((variant) => variant.packageName));
  // Keep candidate dependencies (for example charts-core) without repacking any tarball.
  for (const name of packages) {
    const pkg = input.packages.find((item) => item.name === name);
    for (const dependency of Object.keys(pkg?.dependencies ?? {})) {
      if (input.packages.some((item) => item.name === dependency)) packages.add(dependency);
    }
  }
  for (const variant of input.variants) {
    if (packages.has(variant.packageName) && !ids.has(variant.variantId)) {
      issues.push({ code: 'PACKAGE_IMPLEMENTATIONS_REQUIRED', path: '/variants', message: `冻结包 ${variant.packageName} 还包含 ${variant.variantId}，必须同时选择该包全部实现。` });
    }
  }
  const componentCategories = new Map<string, string>();
  for (const variant of variants) {
    if (variant.category === undefined) continue; // Older category-absent bundles remain valid.
    const category = categories.find((item) => item.id === variant.category);
    if (!category) {
      issues.push({ code: 'REFERENCE_NOT_FOUND', path: `/variants/${variant.variantId}/category`, message: `${variant.componentId} 的分类 ${variant.category} 未知或已停用，请刷新并重新选择启用分类。` });
    } else if (!category.enabled) {
      issues.push({ code: 'CATEGORY_DISABLED', path: `/variants/${variant.variantId}/category`, message: `${variant.componentId} 的分类 ${category.name} 已停用，请重新选择。` });
    }
    const previous = componentCategories.get(variant.componentId);
    if (previous !== undefined && previous !== variant.category) {
      issues.push({ code: 'CATEGORY_CONFLICT', path: `/variants/${variant.variantId}/category`, message: `${variant.componentId} 的不同框架实现必须选择同一分类。` });
    }
    componentCategories.set(variant.componentId, variant.category);
  }
  if (issues.length) return { ok: false, issues };

  return { ok: true, value: sanitizeWebManifest({ ...input, variants, packages: input.packages.filter((pkg) => packages.has(pkg.name)) }) };
}

/**
 * 解析并校验导入的外部 Manifest JSON 内容
 */
export function parseAndValidateImportedManifest(jsonContent: string): {
  ok: boolean;
  manifest?: ReleaseManifestV1;
  error?: string;
} {
  try {
    const raw = JSON.parse(jsonContent);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'Manifest 内容必须为 JSON 对象' };
    }

    // 1. 显式核对原 schemaVersion / channel / 基础结构，严禁静默把未知 schema 降级为 1
    if (raw.schemaVersion !== 1) {
      return {
        ok: false,
        error: `不支持的 Manifest schemaVersion: ${raw.schemaVersion}，当前仅支持 schemaVersion: 1`,
      };
    }

    if (raw.channel !== 'web' && raw.channel !== 'cli') {
      return {
        ok: false,
        error: `不支持的发布渠道 channel: ${raw.channel}，仅支持 web 或 cli`,
      };
    }

    if (!Array.isArray(raw.packages) || raw.packages.length === 0) {
      return {
        ok: false,
        error: 'Manifest packages 列表必须为非空数组',
      };
    }

    if (!Array.isArray(raw.variants) || raw.variants.length === 0) {
      return {
        ok: false,
        error: 'Manifest variants 变体列表不能为空，网页发布必须包含至少一个变体实现',
      };
    }

    // 2. 首遍对 raw 调用公开 validateManifest 拦截原结构问题（如 reports: null、files: [null] 等）
    // 过滤掉因为未提供 context.reports 而导致的合法 CLI 检查报告依赖 (REPORT_REQUIRED / COMPATIBILITY_EVIDENCE_REQUIRED)
    const rawValidation = validateManifest(raw as any);
    if (!rawValidation.ok) {
      const structuralIssues = rawValidation.issues.filter(
        (issue) =>
          issue.code !== 'REPORT_REQUIRED' &&
          issue.code !== 'COMPATIBILITY_EVIDENCE_REQUIRED',
      );
      if (structuralIssues.length > 0) {
        return {
          ok: false,
          error: `Manifest 原始结构校验失败: ${structuralIssues.map((i) => `${i.path}: ${i.message}`).join('; ')}`,
        };
      }
    }

    // 3. 转换为合规的网页清单格式
    const clean = sanitizeWebManifest(raw);

    // 4. 第二遍调用 contracts 运行时公开 validateManifest 校验最终 web 清单
    const validResult = validateManifest(clean);
    if (!validResult.ok) {
      const issueDetails = validResult.issues.map((i) => `${i.path}: ${i.message}`).join('; ');
      return {
        ok: false,
        error: `Manifest 网页清单校验失败: ${issueDetails}`,
      };
    }

    return { ok: true, manifest: clean };
  } catch (err: any) {
    return { ok: false, error: err.message || 'Manifest JSON 解析失败' };
  }
}

/**
 * 导入并关联本地产物文件至内存映射，自动计算其 Web Crypto SHA-256
 */
export async function attachLocalFile(
  filesMap: Map<string, Uint8Array>,
  path: string,
  fileBytes: Uint8Array,
): Promise<{
  path: string;
  bytes: number;
  sha256: string;
}> {
  const sha256 = await computeBrowserSha256(fileBytes);
  filesMap.set(path, fileBytes);
  return {
    path,
    bytes: fileBytes.byteLength,
    sha256,
  };
}

export type FileValidationIssue = {
  code: 'FILE_MISSING' | 'SIZE_MISMATCH' | 'DIGEST_MISMATCH' | 'SIZE_LIMIT_EXCEEDED';
  path: string;
  message: string;
};

export type FileValidationResult = {
  ok: boolean;
  issues: FileValidationIssue[];
};

/**
 * 校验待上传真实文件：核对路径存在性、长度 byteLength、SHA-256 哈希一致性及共享大小上限
 */
export async function validateUploadFiles(
  manifest: ReleaseManifestV1,
  filesMap: Map<string, Uint8Array>,
): Promise<FileValidationResult> {
  const issues: FileValidationIssue[] = [];

  if (manifest.files.length > UPLOAD_LIMITS.maxFiles) {
    issues.push({
      code: 'SIZE_LIMIT_EXCEEDED',
      path: '/files',
      message: `总文件数超过上限: 当前 ${manifest.files.length}, 最大限制 ${UPLOAD_LIMITS.maxFiles}`,
    });
  }

  let totalBytes = 0;

  for (const f of manifest.files) {
    totalBytes += f.bytes;
    const bytes = filesMap.get(f.path);
    if (!bytes) {
      issues.push({
        code: 'FILE_MISSING',
        path: f.path,
        message: `清单声明的文件缺失: ${f.path}`,
      });
      continue;
    }

    if (bytes.byteLength !== f.bytes) {
      issues.push({
        code: 'SIZE_MISMATCH',
        path: f.path,
        message: `文件长度不一致 (${f.path}): 声明 ${f.bytes} 字节, 实际 ${bytes.byteLength} 字节`,
      });
      continue;
    }

    // 检查单文件大小上限
    const isImage = /\.(png|jpe?g)$/i.test(f.path);
    const isTarball = f.path.endsWith('.tgz') || f.path.endsWith('.tar.gz');
    if (isImage && f.bytes > UPLOAD_LIMITS.imageBytes) {
      issues.push({
        code: 'SIZE_LIMIT_EXCEEDED',
        path: f.path,
        message: `图片文件大小超限 (${f.path}): 实际 ${f.bytes} 字节, 最大限制 ${UPLOAD_LIMITS.imageBytes} 字节 (10MB)`,
      });
    } else if (isTarball && f.bytes > UPLOAD_LIMITS.tarballBytes) {
      issues.push({
        code: 'SIZE_LIMIT_EXCEEDED',
        path: f.path,
        message: `Tarball 产物包大小超限 (${f.path}): 实际 ${f.bytes} 字节, 最大限制 ${UPLOAD_LIMITS.tarballBytes} 字节 (50MB)`,
      });
    }

    const actualSha = await computeBrowserSha256(bytes);
    if (actualSha !== f.sha256) {
      issues.push({
        code: 'DIGEST_MISMATCH',
        path: f.path,
        message: `文件哈希不一致 (${f.path}): 声明 ${f.sha256}, 实际 ${actualSha}`,
      });
    }
  }

  if (totalBytes > UPLOAD_LIMITS.totalBytes) {
    issues.push({
      code: 'SIZE_LIMIT_EXCEEDED',
      path: '/files',
      message: `总产物大小超限: 当前 ${totalBytes} 字节, 最大限制 ${UPLOAD_LIMITS.totalBytes} 字节 (500MB)`,
    });
  }

  return {
    ok: issues.length === 0,
    issues,
  };
}
