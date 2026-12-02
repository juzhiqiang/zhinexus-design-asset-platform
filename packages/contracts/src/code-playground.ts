import type { ArtifactRef, Framework, Sha256, ValidationResult } from './release-manifest.js';
import { artifactPath, array, choice, hash, integer, object, text, timestamp, validateSchema, type Schema } from './schema.js';

export type CodePlaygroundLanguage = 'tsx' | 'vue';
export type DiagnosticSeverity = 'error' | 'warning';
export type DiagnosticSource = 'syntax' | 'module' | 'compile' | 'runtime';

export type CodePlaygroundV1 = {
  schemaVersion: 1;
  language: CodePlaygroundLanguage;
  fileName: 'App.tsx' | 'App.vue';
  source: ArtifactRef;
  runnerEntry: string;
  runnerFiles: ArtifactRef[];
  packageName: string;
  packageVersion: string;
  packageSha256: Sha256;
  dependencyClosureDigest: Sha256;
  exportPath: string;
  exportName: string;
  allowedImports: string[];
};

export type DiagnosticV1 = {
  severity: DiagnosticSeverity;
  code: string;
  message: string;
  fileName: string;
  start: { line: number; column: number };
  end: { line: number; column: number };
  source: DiagnosticSource;
};

export type CompiledProgramV1 = {
  format: 'module-graph-v1';
  entry: string;
  modules: { id: string; code: string }[];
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
  | { type: 'compile-succeeded'; requestId: string; program: CompiledProgramV1; sourceSha256: Sha256; diagnostics: DiagnosticV1[] }
  | { type: 'compile-error'; requestId: string; diagnostics: DiagnosticV1[] };

export type CodePlaygroundToFrameV1 =
  | { type: 'run'; requestId: string; program: CompiledProgramV1; sourceSha256: Sha256 }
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

export type CodePlaygroundMessageV1 =
  | CodePlaygroundWorkerRequestV1
  | CodePlaygroundWorkerResponseV1
  | CodePlaygroundToFrameV1
  | CodePlaygroundFromFrameV1;

export const PLAYGROUND_LIMITS = Object.freeze({ maxSourceBytes: 131072, maxDiagnostics: 100, maxCompiledBytes: 524288, maxModules: 32, maxStyles: 16, maxEventLogs: 100, maxMessageLength: 4096, maxStackLength: 4096, maxRequestIdLength: 128 });
const identifier: Schema = { ...text, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*$' };
const requestId: Schema = { ...text, maxLength: 128, pattern: '^[A-Za-z0-9._:-]+$' };
const fileName: Schema = { ...text, maxLength: 64, pattern: '^App\\.(?:tsx|vue)$' };
const moduleId: Schema = { ...text, maxLength: 256, pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*$' };
const sourceText: Schema = { type: 'string', maxLength: PLAYGROUND_LIMITS.maxSourceBytes };
const generatedCode: Schema = { ...text, maxLength: PLAYGROUND_LIMITS.maxCompiledBytes };
const diagnosticPosition = object({ line: integer(1), column: integer(1) });
const playgroundArtifactSchema = object({ path: artifactPath, sha256: hash, bytes: integer(0, 5 * 1024 * 1024) });
const allowedImport = { ...text, maxLength: 180, pattern: '^(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*(?:/[a-zA-Z0-9][a-zA-Z0-9._-]*)*$' };
const importList = { ...array(allowedImport, 1), maxItems: 128 };

export const diagnosticSchema = object({
  severity: choice('error', 'warning'), code: { ...identifier, maxLength: 128 }, message: { ...text, maxLength: 4096 },
  fileName: { ...fileName, maxLength: 128 }, start: diagnosticPosition, end: diagnosticPosition,
  source: choice('syntax', 'module', 'compile', 'runtime'),
});

export const codePlaygroundSchema = object({
  schemaVersion: { type: 'integer', const: 1 }, language: choice('tsx', 'vue'), fileName,
  source: playgroundArtifactSchema, runnerEntry: artifactPath, runnerFiles: { ...array(playgroundArtifactSchema, 1), maxItems: 128 },
  packageName: { ...text, maxLength: 256, pattern: '^(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*$' },
  packageVersion: { ...text, pattern: '^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$' },
  packageSha256: hash, dependencyClosureDigest: hash,
  exportPath: { ...text, maxLength: 256, pattern: '^\\.(?:/[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*)?$' },
  exportName: { ...text, maxLength: 128, pattern: '^[A-Za-z_$][A-Za-z0-9_$]*$' },
  allowedImports: importList,
});

export const compiledProgramSchema = object({
  format: { type: 'string', const: 'module-graph-v1' }, entry: moduleId,
  modules: { ...array(object({ id: moduleId, code: generatedCode }), 1), maxItems: PLAYGROUND_LIMITS.maxModules },
  styles: { ...array({ ...text, maxLength: 1024 * 1024 }), maxItems: PLAYGROUND_LIMITS.maxStyles },
}, ['styles']);

const diagnostics = { ...array(diagnosticSchema), maxItems: PLAYGROUND_LIMITS.maxDiagnostics };
const request = { requestId, language: choice('tsx','vue'), fileName, source: sourceText, allowedImports: importList };
const programFields = { requestId, program: compiledProgramSchema, sourceSha256: hash };
const messageSchemas = new Map<string, Schema>([
  ['diagnose', object({ type: choice('diagnose'), ...request })],
  ['compile', object({ type: choice('compile'), ...request })],
  ['diagnose-result', object({ type: choice('diagnose-result'), requestId, diagnostics })],
  ['compile-succeeded', object({ type: choice('compile-succeeded'), ...programFields, diagnostics })],
  ['compile-error', object({ type: choice('compile-error'), requestId, diagnostics })],
  ['run', object({ type: choice('run'), ...programFields })],
  ...['reset','dispose','mounted'].map((type): [string, Schema] => [type, object({ type: choice(type) })]),
  ['diagnostics', object({ type: choice('diagnostics'), requestId, diagnostics })],
  ...['run-started','run-succeeded'].map((type): [string, Schema] => [type, object({ type: choice(type), requestId })]),
  ['runtime-error', object({ type: choice('runtime-error'), requestId, message: { ...text, maxLength: 4096 }, stack: { ...text, maxLength: 4096 } }, ['stack'])],
  ['event', object({ type: choice('event'), name: identifier, payload: {}, time: timestamp })],
]);

function positionIsValid(start: { line: number; column: number }, end: { line: number; column: number }): boolean {
  return end.line > start.line || end.line === start.line && end.column >= start.column;
}

function diagnosticsValid(diagnostics: DiagnosticV1[]): boolean {
  return diagnostics.length <= 100 && diagnostics.every(item => positionIsValid(item.start, item.end));
}

export function validateDiagnostic(input: unknown): ValidationResult<DiagnosticV1> {
  const result = validateSchema<DiagnosticV1>(diagnosticSchema, input);
  if (!result.ok) return result;
  return positionIsValid(result.value.start, result.value.end) ? result : { ok: false, issues: [{ code: 'INVALID_SCHEMA', path: '/end', message: 'Diagnostic end must not precede start' }] };
}

export function validateCodePlayground(input: unknown): ValidationResult<CodePlaygroundV1> {
  const result = validateSchema<CodePlaygroundV1>(codePlaygroundSchema, input);
  if (!result.ok) return result;
  const value = result.value;
  const selected = value.packageName + value.exportPath.slice(1);
  if (!value.allowedImports.includes(selected) || new Set(value.allowedImports).size !== value.allowedImports.length) return invalid('/allowedImports', 'Expected unique imports including the frozen component');
  if (value.language === 'vue' && value.fileName !== 'App.vue' || value.language === 'tsx' && value.fileName !== 'App.tsx') {
    return { ok: false, issues: [{ code: 'INVALID_SCHEMA', path: '/fileName', message: 'File name must match playground language' }] };
  }
  if (!/^playground\/[a-z0-9._-]+\/source\.txt$/.test(value.source.path) || !value.source.bytes || value.source.bytes > PLAYGROUND_LIMITS.maxSourceBytes) return invalid('/source', 'Invalid source path or size');
  if (!/^runner\/[a-z0-9._-]+\/index\.html$/.test(value.runnerEntry)) return invalid('/runnerEntry', 'Invalid runner entry');
  const seen = new Set<string>();
  for (const [index, file] of value.runnerFiles.entries()) {
    if (!file.path.startsWith(value.runnerEntry.slice(0, -10)) || !/^[a-z0-9._/-]+$/.test(file.path)) return invalid('/runnerFiles', 'File outside runner directory');
    if (seen.has(file.path)) return { ok: false, issues: [{ code: 'DUPLICATE_ID', path: `/runnerFiles/${index}/path`, message: 'Runner file path is duplicated' }] };
    seen.add(file.path);
  }
  if (!value.runnerFiles.some(file => file.path === value.runnerEntry.replace(/index\.html$/, 'closure.json') && file.sha256 === value.dependencyClosureDigest)) return invalid('/dependencyClosureDigest', 'Digest must match the frozen dependency inventory');
  if (!seen.has(value.runnerEntry)) return { ok: false, issues: [{ code: 'REFERENCE_NOT_FOUND', path: '/runnerEntry', message: 'Runner entry must belong to runnerFiles' }] };
  return result;
}

export function validateCompiledProgram(input: unknown): ValidationResult<CompiledProgramV1> {
  const result = validateSchema<CompiledProgramV1>(compiledProgramSchema, input);
  if (!result.ok) return result;
  const size = [...result.value.modules.map(m => m.code), ...(result.value.styles ?? [])].reduce((n, s) => n + new TextEncoder().encode(s).length, 0);
  if (size > PLAYGROUND_LIMITS.maxCompiledBytes) return invalid('/modules', 'Compiled program exceeds byte budget');
  const ids = new Set<string>();
  for (const [index, module] of result.value.modules.entries()) {
    if (ids.has(module.id)) return { ok: false, issues: [{ code: 'DUPLICATE_ID', path: `/modules/${index}/id`, message: 'Module id is duplicated' }] };
    ids.add(module.id);
  }
  if (!ids.has(result.value.entry)) return { ok: false, issues: [{ code: 'REFERENCE_NOT_FOUND', path: '/entry', message: 'Compiled entry must belong to modules' }] };
  return result;
}

function invalid(path: string, message: string): { ok: false; issues: [{ code: 'INVALID_SCHEMA'; path: string; message: string }] } {
  return { ok: false, issues: [{ code: 'INVALID_SCHEMA', path, message }] };
}
export const playgroundDirections = {
  'worker-request': ['diagnose','compile'], 'worker-response': ['diagnose-result','compile-succeeded','compile-error'],
  'to-frame': ['run','reset','dispose'], 'from-frame': ['mounted','diagnostics','run-started','run-succeeded','compile-error','runtime-error','event'],
} as const;
export function validateCodePlaygroundMessage(input: unknown, direction?: keyof typeof playgroundDirections): ValidationResult<CodePlaygroundMessageV1> {
  const type = input && typeof input === 'object' && 'type' in input && input.type;
  const schema = typeof type === 'string' && messageSchemas.get(type);
  if (!schema || direction && !(playgroundDirections[direction] as readonly string[]).includes(type as string)) return invalid('/type', 'Unexpected playground message');
  const result = validateSchema<CodePlaygroundMessageV1>(schema, input);
  if (!result.ok) return result;
  const msg = result.value;
  if ('source' in msg && (new TextEncoder().encode(msg.source).length > PLAYGROUND_LIMITS.maxSourceBytes || msg.fileName !== (msg.language === 'vue' ? 'App.vue' : 'App.tsx'))) return invalid('/source', 'Invalid source or language binding');
  if ('program' in msg) { const program = validateCompiledProgram(msg.program); if (!program.ok) return program; }
  if ('diagnostics' in msg && !diagnosticsValid(msg.diagnostics)) return invalid('/diagnostics', 'Invalid diagnostic positions');
  return result;
}

export function frameworkLanguage(framework: Framework): CodePlaygroundLanguage {
  return framework === 'react' ? 'tsx' : 'vue';
}
