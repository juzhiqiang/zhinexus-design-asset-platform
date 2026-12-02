import { validateApiMessage, type ApiMessages, type ArtifactRef, type Framework } from '@company/contracts';

/**
 * Wave 0 本地契约适配层（与 docs/superpowers/specs/2026-12-02-online-code-playground-design.md
 * §7、§8、§14 及 Task 1 契约完全对齐）。待成员 A 合并 `@company/contracts` 的
 * `code-playground.ts` 后，本文件可直接切换为从 `@company/contracts` 透传导出。
 */

export const PLAYGROUND_LIMITS = Object.freeze({
  maxSourceBytes: 128 * 1024,
  maxDiagnostics: 100,
  maxCompiledBytes: 512 * 1024,
  maxModules: 32,
  maxStyles: 16,
  maxEventLogs: 100,
  maxMessageLength: 4096,
  maxStackLength: 4096,
  maxRequestIdLength: 128,
});

export type CodePlaygroundLanguage = 'tsx' | 'vue';

export type CodePlaygroundV1 = {
  schemaVersion: 1;
  language: CodePlaygroundLanguage;
  fileName: string;
  source: ArtifactRef;
  runnerEntry: string;
  runnerFiles: ArtifactRef[];
  packageName: string;
  packageVersion: string;
  packageSha256: string;
  dependencyClosureDigest: string;
  exportPath: string;
  exportName: string;
  allowedImports: string[];
};

export type DiagnosticPosition = {
  line: number;
  column: number;
};

export type DiagnosticV1 = {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  fileName: string;
  start: DiagnosticPosition;
  end: DiagnosticPosition;
  source: 'syntax' | 'module' | 'compile' | 'runtime';
};

export type CompiledModuleV1 = {
  id: string;
  code: string;
};

export type CompiledProgramV1 = {
  format: 'module-graph-v1';
  entry: string;
  modules: CompiledModuleV1[];
  styles?: string[];
};

export type CodePlaygroundWorkerRequestV1 = {
  type: 'diagnose' | 'compile';
  requestId: string;
  language: CodePlaygroundLanguage;
  fileName: string;
  source: string;
  allowedImports: string[];
};

export type CodePlaygroundWorkerResponseV1 =
  | { type: 'diagnose-result'; requestId: string; diagnostics: DiagnosticV1[] }
  | { type: 'compile-succeeded'; requestId: string; program: CompiledProgramV1; sourceSha256: string; diagnostics: DiagnosticV1[] }
  | { type: 'compile-error'; requestId: string; diagnostics: DiagnosticV1[] };

export type CodePlaygroundToFrameV1 =
  | { type: 'run'; requestId: string; program: CompiledProgramV1; sourceSha256: string }
  | { type: 'reset' }
  | { type: 'dispose' };

export type CodePlaygroundFromFrameV1 =
  | { type: 'mounted' }
  | { type: 'diagnostics'; requestId: string; diagnostics: DiagnosticV1[] }
  | { type: 'run-started'; requestId: string }
  | { type: 'run-succeeded'; requestId: string }
  | { type: 'compile-error'; requestId: string; diagnostics: DiagnosticV1[] }
  | { type: 'runtime-error'; requestId: string; message: string; stack?: string }
  | { type: 'event'; name: string; payload: unknown; time: string };

const SHA256_RE = /^[a-f0-9]{64}$/;
const SAFE_RELATIVE_PATH_RE = /^[a-z0-9._/-]+$/;
const REQUEST_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const ALLOWED_IMPORT_RE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
}

function isSafeArtifactPath(value: unknown): value is string {
  return (
    typeof value === 'string'
    && value.length > 0
    && value.length <= 240
    && SAFE_RELATIVE_PATH_RE.test(value)
    && !value.startsWith('/')
    && !value.includes('..')
    && !value.includes('//')
  );
}

function isValidArtifactRef(value: unknown): value is ArtifactRef {
  if (!isRecord(value)) return false;
  return (
    isSafeArtifactPath(value.path)
    && typeof value.sha256 === 'string'
    && SHA256_RE.test(value.sha256)
    && typeof value.bytes === 'number'
    && Number.isInteger(value.bytes)
    && value.bytes >= 0
  );
}

export function isValidAllowedImport(specifier: unknown): specifier is string {
  if (typeof specifier !== 'string' || specifier.length === 0 || specifier.length > 180) return false;
  if (specifier.includes('*') || specifier.includes('://') || specifier.startsWith('.') || specifier.startsWith('/')) {
    return false;
  }
  return ALLOWED_IMPORT_RE.test(specifier);
}

export function isValidRequestId(value: unknown): value is string {
  return typeof value === 'string' && REQUEST_ID_RE.test(value);
}

export function languageForFramework(framework: Framework): CodePlaygroundLanguage {
  return framework === 'vue' ? 'vue' : 'tsx';
}

export function isValidCodePlaygroundDescriptor(
  value: unknown,
  variantContext?: {
    framework: Framework;
    packageName: string;
    packageVersion: string;
    packageSha256?: string;
    exportPath: string;
    exportName: string;
  },
): value is CodePlaygroundV1 {
  if (!isRecord(value)) return false;
  if (value.schemaVersion !== 1) return false;
  if (value.language !== 'tsx' && value.language !== 'vue') return false;
  if (typeof value.fileName !== 'string' || !/^[A-Za-z0-9._-]+\.(tsx|vue)$/.test(value.fileName)) return false;
  if (value.language === 'tsx' && !value.fileName.endsWith('.tsx')) return false;
  if (value.language === 'vue' && !value.fileName.endsWith('.vue')) return false;
  if (!isValidArtifactRef(value.source) || value.source.bytes > PLAYGROUND_LIMITS.maxSourceBytes) return false;
  if (!isSafeArtifactPath(value.runnerEntry)) return false;
  if (!Array.isArray(value.runnerFiles) || value.runnerFiles.length === 0) return false;
  if (!value.runnerFiles.every((item) => isValidArtifactRef(item))) return false;
  if (!value.runnerFiles.some((item) => item.path === value.runnerEntry)) return false;
  if (typeof value.packageName !== 'string' || value.packageName.length === 0) return false;
  if (typeof value.packageVersion !== 'string' || value.packageVersion.length === 0) return false;
  if (typeof value.packageSha256 !== 'string' || !SHA256_RE.test(value.packageSha256)) return false;
  if (typeof value.dependencyClosureDigest !== 'string' || !SHA256_RE.test(value.dependencyClosureDigest)) return false;
  if (typeof value.exportPath !== 'string' || value.exportPath.length === 0) return false;
  if (typeof value.exportName !== 'string' || value.exportName.length === 0) return false;
  if (!Array.isArray(value.allowedImports) || value.allowedImports.length === 0) return false;
  if (!value.allowedImports.every((spec) => isValidAllowedImport(spec))) return false;

  if (variantContext) {
    if (value.language !== languageForFramework(variantContext.framework)) return false;
    if (value.packageName !== variantContext.packageName) return false;
    if (value.packageVersion !== variantContext.packageVersion) return false;
    if (variantContext.packageSha256 && value.packageSha256 !== variantContext.packageSha256) return false;
    if (value.exportPath !== variantContext.exportPath) return false;
    if (value.exportName !== variantContext.exportName) return false;
  }

  return true;
}

export type VariantReleaseWithPlayground = ApiMessages['variantReleaseResponse'] & {
  channel?: 'cli' | 'web';
  variant: ApiMessages['variantReleaseResponse']['variant'] & {
    codePlayground?: CodePlaygroundV1;
  };
};

/**
 * 兼容 Wave 0（@company/contracts 尚未合并 codePlayground 字段前）与 Wave 2（合并后）：
 * 优先直接执行 `@company/contracts` 的 `validateApiMessage('variantReleaseResponse', raw)`；
 * 若当前 contracts 仍为旧 Schema 且仅因 `channel` / `variant.codePlayground` 触发 strict 拒绝，
 * 则剥离这两个字段校验主结构，同时对 `codePlayground` 独立执行严格校验，绝不放行其他未知字段。
 */
export function parseVariantReleaseWithPlayground(raw: unknown): VariantReleaseWithPlayground | null {
  const direct = validateApiMessage('variantReleaseResponse', raw);
  if (direct.ok) {
    const rawRec = raw as Record<string, unknown>;
    const rawVariant = rawRec.variant as Record<string, unknown>;
    const channel = rawRec.channel === 'cli' || rawRec.channel === 'web' ? rawRec.channel : undefined;
    const rawCp = rawVariant?.codePlayground;
    if (rawCp !== undefined && !isValidCodePlaygroundDescriptor(rawCp)) {
      return { ...direct.value, ...(channel ? { channel } : {}) };
    }
    return {
      ...direct.value,
      ...(channel ? { channel } : {}),
      variant: {
        ...direct.value.variant,
        ...(rawCp !== undefined ? { codePlayground: rawCp as CodePlaygroundV1 } : {}),
      },
    };
  }

  if (!isRecord(raw) || !isRecord(raw.variant)) return null;
  const hasChannel = 'channel' in raw;
  const hasCodePlayground = 'codePlayground' in raw.variant;
  if (!hasChannel && !hasCodePlayground) return null;

  const channel = raw.channel === 'cli' || raw.channel === 'web' ? raw.channel : undefined;
  if (hasChannel && !channel) return null;

  const { channel: _discardChannel, ...baseRest } = raw;
  const { codePlayground: rawCodePlayground, ...variantRest } = raw.variant;
  const baseCheck = validateApiMessage('variantReleaseResponse', {
    ...baseRest,
    variant: variantRest,
  });
  if (!baseCheck.ok) return null;

  const validCp = rawCodePlayground !== undefined && isValidCodePlaygroundDescriptor(rawCodePlayground)
    ? rawCodePlayground
    : undefined;

  return {
    ...baseCheck.value,
    ...(channel ? { channel } : {}),
    variant: {
      ...baseCheck.value.variant,
      ...(validCp ? { codePlayground: validCp } : {}),
    },
  };
}

export function isEligibleForCodePlayground(input: {
  availability?: 'Ready' | 'DEPRECATED';
  reportSource?: 'local-automatic' | 'manual-upload' | 'none';
  channel?: 'cli' | 'web';
  framework: Framework;
  packageName: string;
  packageVersion: string;
  packageSha256?: string;
  exportPath: string;
  exportName: string;
  codePlayground?: unknown;
}): input is typeof input & { codePlayground: CodePlaygroundV1 } {
  if (input.availability !== 'Ready') return false;
  if (input.reportSource === 'manual-upload') return false;
  if (input.channel && input.channel !== 'cli') return false;
  return isValidCodePlaygroundDescriptor(input.codePlayground, {
    framework: input.framework,
    packageName: input.packageName,
    packageVersion: input.packageVersion,
    packageSha256: input.packageSha256,
    exportPath: input.exportPath,
    exportName: input.exportName,
  });
}

function isValidPosition(value: unknown): value is DiagnosticPosition {
  if (!isRecord(value) || !hasOnlyKeys(value, ['line', 'column'])) return false;
  return (
    typeof value.line === 'number'
    && Number.isInteger(value.line)
    && value.line >= 1
    && typeof value.column === 'number'
    && Number.isInteger(value.column)
    && value.column >= 1
  );
}

export function validateDiagnostic(value: unknown): DiagnosticV1 | null {
  if (!isRecord(value)) return null;
  if (!hasOnlyKeys(value, ['severity', 'code', 'message', 'fileName', 'start', 'end', 'source'])) return null;
  if (value.severity !== 'error' && value.severity !== 'warning') return null;
  if (typeof value.code !== 'string' || value.code.length === 0 || value.code.length > 64) return null;
  if (typeof value.message !== 'string' || value.message.length === 0 || value.message.length > PLAYGROUND_LIMITS.maxMessageLength) return null;
  if (typeof value.fileName !== 'string' || value.fileName.length === 0 || value.fileName.length > 128) return null;
  if (!isValidPosition(value.start) || !isValidPosition(value.end)) return null;
  if (value.end.line < value.start.line || (value.end.line === value.start.line && value.end.column < value.start.column)) {
    return null;
  }
  if (value.source !== 'syntax' && value.source !== 'module' && value.source !== 'compile' && value.source !== 'runtime') {
    return null;
  }
  return {
    severity: value.severity,
    code: value.code,
    message: value.message,
    fileName: value.fileName,
    start: { line: value.start.line, column: value.start.column },
    end: { line: value.end.line, column: value.end.column },
    source: value.source,
  };
}

function validateDiagnosticList(value: unknown): DiagnosticV1[] | null {
  if (!Array.isArray(value) || value.length > PLAYGROUND_LIMITS.maxDiagnostics) return null;
  const out: DiagnosticV1[] = [];
  for (const item of value) {
    const valid = validateDiagnostic(item);
    if (!valid) return null;
    out.push(valid);
  }
  return out;
}

export function validateCompiledProgram(value: unknown): CompiledProgramV1 | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ['format', 'entry', 'modules', 'styles'])) return null;
  if (value.format !== 'module-graph-v1') return null;
  if (typeof value.entry !== 'string' || value.entry.length === 0 || value.entry.length > 128) return null;
  if (!Array.isArray(value.modules) || value.modules.length === 0 || value.modules.length > PLAYGROUND_LIMITS.maxModules) {
    return null;
  }
  let totalBytes = 0;
  const modules: CompiledModuleV1[] = [];
  for (const mod of value.modules) {
    if (!isRecord(mod) || !hasOnlyKeys(mod, ['id', 'code'])) return null;
    if (typeof mod.id !== 'string' || mod.id.length === 0 || typeof mod.code !== 'string') return null;
    totalBytes += mod.code.length;
    modules.push({ id: mod.id, code: mod.code });
  }
  if (!modules.some((mod) => mod.id === value.entry)) return null;

  let styles: string[] | undefined;
  if (value.styles !== undefined) {
    if (!Array.isArray(value.styles) || value.styles.length > PLAYGROUND_LIMITS.maxStyles) return null;
    styles = [];
    for (const css of value.styles) {
      if (typeof css !== 'string') return null;
      totalBytes += css.length;
      styles.push(css);
    }
  }
  if (totalBytes > PLAYGROUND_LIMITS.maxCompiledBytes) return null;

  return styles ? { format: 'module-graph-v1', entry: value.entry, modules, styles } : { format: 'module-graph-v1', entry: value.entry, modules };
}

export function validateFromFrameMessage(value: unknown): CodePlaygroundFromFrameV1 | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;
  switch (value.type) {
    case 'mounted':
      return hasOnlyKeys(value, ['type']) ? { type: 'mounted' } : null;
    case 'run-started':
      if (!hasOnlyKeys(value, ['type', 'requestId']) || !isValidRequestId(value.requestId)) return null;
      return { type: 'run-started', requestId: value.requestId };
    case 'run-succeeded':
      if (!hasOnlyKeys(value, ['type', 'requestId']) || !isValidRequestId(value.requestId)) return null;
      return { type: 'run-succeeded', requestId: value.requestId };
    case 'diagnostics': {
      if (!hasOnlyKeys(value, ['type', 'requestId', 'diagnostics']) || !isValidRequestId(value.requestId)) return null;
      const diagnostics = validateDiagnosticList(value.diagnostics);
      return diagnostics ? { type: 'diagnostics', requestId: value.requestId, diagnostics } : null;
    }
    case 'compile-error': {
      if (!hasOnlyKeys(value, ['type', 'requestId', 'diagnostics']) || !isValidRequestId(value.requestId)) return null;
      const diagnostics = validateDiagnosticList(value.diagnostics);
      return diagnostics ? { type: 'compile-error', requestId: value.requestId, diagnostics } : null;
    }
    case 'runtime-error': {
      if (!hasOnlyKeys(value, ['type', 'requestId', 'message', 'stack']) || !isValidRequestId(value.requestId)) return null;
      if (typeof value.message !== 'string' || value.message.length === 0 || value.message.length > PLAYGROUND_LIMITS.maxMessageLength) {
        return null;
      }
      if (value.stack !== undefined && (typeof value.stack !== 'string' || value.stack.length > PLAYGROUND_LIMITS.maxStackLength)) {
        return null;
      }
      return {
        type: 'runtime-error',
        requestId: value.requestId,
        message: value.message,
        ...(value.stack !== undefined ? { stack: value.stack } : {}),
      };
    }
    case 'event': {
      if (!hasOnlyKeys(value, ['type', 'name', 'payload', 'time'])) return null;
      if (typeof value.name !== 'string' || value.name.length === 0 || value.name.length > 128) return null;
      if (typeof value.time !== 'string' || value.time.length === 0 || value.time.length > 64) return null;
      return { type: 'event', name: value.name, payload: value.payload, time: value.time };
    }
    default:
      return null;
  }
}

export function validateWorkerResponse(value: unknown): CodePlaygroundWorkerResponseV1 | null {
  if (!isRecord(value) || typeof value.type !== 'string' || !isValidRequestId(value.requestId)) return null;
  switch (value.type) {
    case 'diagnose-result': {
      if (!hasOnlyKeys(value, ['type', 'requestId', 'diagnostics'])) return null;
      const diagnostics = validateDiagnosticList(value.diagnostics);
      return diagnostics ? { type: 'diagnose-result', requestId: value.requestId, diagnostics } : null;
    }
    case 'compile-succeeded': {
      if (!hasOnlyKeys(value, ['type', 'requestId', 'program', 'sourceSha256', 'diagnostics'])) return null;
      const program = validateCompiledProgram(value.program);
      const diagnostics = validateDiagnosticList(value.diagnostics);
      if (!program || !diagnostics || typeof value.sourceSha256 !== 'string' || !SHA256_RE.test(value.sourceSha256)) {
        return null;
      }
      return {
        type: 'compile-succeeded',
        requestId: value.requestId,
        program,
        sourceSha256: value.sourceSha256,
        diagnostics,
      };
    }
    case 'compile-error': {
      if (!hasOnlyKeys(value, ['type', 'requestId', 'diagnostics'])) return null;
      const diagnostics = validateDiagnosticList(value.diagnostics);
      return diagnostics ? { type: 'compile-error', requestId: value.requestId, diagnostics } : null;
    }
    default:
      return null;
  }
}
