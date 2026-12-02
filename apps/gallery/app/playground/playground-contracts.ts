import { validateApiMessage, validateCodePlayground, type ApiMessages, type CodePlaygroundV1, type Framework } from '@company/contracts';
export type { CodePlaygroundV1 } from '@company/contracts';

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
const REQUEST_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const ALLOWED_IMPORT_RE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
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
  const descriptor = validateCodePlayground(value);
  if (!descriptor.ok) return false;

  if (variantContext) {
    if (descriptor.value.language !== languageForFramework(variantContext.framework)) return false;
    if (descriptor.value.packageName !== variantContext.packageName) return false;
    if (descriptor.value.packageVersion !== variantContext.packageVersion) return false;
    if (variantContext.packageSha256 && descriptor.value.packageSha256 !== variantContext.packageSha256) return false;
    if (descriptor.value.exportPath !== variantContext.exportPath) return false;
    if (descriptor.value.exportName !== variantContext.exportName) return false;
  }

  return true;
}

export type VariantReleaseWithPlayground = ApiMessages['variantReleaseResponse'];

export function parseVariantReleaseWithPlayground(raw: unknown): VariantReleaseWithPlayground | null {
  const result = validateApiMessage('variantReleaseResponse', raw);
  if (result.ok) return result.value;
  if (!isRecord(raw) || !isRecord(raw.variant) || !('codePlayground' in raw.variant)) return null;
  const { codePlayground: _invalid, ...variant } = raw.variant;
  const ordinaryPreview = validateApiMessage('variantReleaseResponse', { ...raw, variant });
  return ordinaryPreview.ok ? ordinaryPreview.value : null;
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
