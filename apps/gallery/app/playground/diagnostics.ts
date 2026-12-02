import { parse as parseBabel } from '@babel/parser';
import {
  compileScript,
  compileStyle,
  compileTemplate,
  parse as parseSfc,
} from '@vue/compiler-sfc';
import { transform as transformSucrase } from 'sucrase';
import {
  PLAYGROUND_LIMITS,
  type CodePlaygroundWorkerRequestV1,
  type CodePlaygroundWorkerResponseV1,
  type CompiledProgramV1,
  type DiagnosticPosition,
  type DiagnosticV1,
} from './playground-contracts';

const URL_SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const FORBIDDEN_GLOBALS = new Set(['eval', 'Function', 'Worker', 'SharedWorker']);

function clampPos(line: number | undefined, column: number | undefined): DiagnosticPosition {
  return {
    line: Math.max(1, Number.isFinite(line) ? Math.floor(line!) : 1),
    column: Math.max(1, Number.isFinite(column) ? Math.floor(column!) : 1),
  };
}

function makeDiagnostic(input: {
  severity?: 'error' | 'warning';
  code: string;
  message: string;
  fileName: string;
  start: DiagnosticPosition;
  end?: DiagnosticPosition;
  source: DiagnosticV1['source'];
}): DiagnosticV1 {
  const start = clampPos(input.start.line, input.start.column);
  const rawEnd = input.end ? clampPos(input.end.line, input.end.column) : start;
  const end =
    rawEnd.line < start.line || (rawEnd.line === start.line && rawEnd.column < start.column)
      ? start
      : rawEnd;
  return {
    severity: input.severity ?? 'error',
    code: input.code,
    message: input.message.slice(0, PLAYGROUND_LIMITS.maxMessageLength),
    fileName: input.fileName,
    start,
    end,
    source: input.source,
  };
}

export function sortAndLimitDiagnostics(
  diagnostics: readonly DiagnosticV1[],
  limit = PLAYGROUND_LIMITS.maxDiagnostics,
): DiagnosticV1[] {
  const severityRank = (sev: DiagnosticV1['severity']) => (sev === 'error' ? 0 : 1);
  return [...diagnostics]
    .sort((a, b) => {
      if (a.fileName !== b.fileName) return a.fileName.localeCompare(b.fileName);
      if (a.start.line !== b.start.line) return a.start.line - b.start.line;
      if (a.start.column !== b.start.column) return a.start.column - b.start.column;
      const sevDiff = severityRank(a.severity) - severityRank(b.severity);
      if (sevDiff !== 0) return sevDiff;
      if (a.code !== b.code) return a.code.localeCompare(b.code);
      return a.message.localeCompare(b.message);
    })
    .slice(0, limit);
}

async function computeSha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Pure-JS SHA-256 fallback for environments without SubtleCrypto
  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (v: number, n: number) => (v >>> n) | (v << (32 - n));
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + s1 + ch + k[i]! + w[i]!) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0; h[1] = (h[1]! + b) >>> 0; h[2] = (h[2]! + c) >>> 0; h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0; h[5] = (h[5]! + f) >>> 0; h[6] = (h[6]! + g) >>> 0; h[7] = (h[7]! + hh) >>> 0;
  }
  return h.map((v) => v.toString(16).padStart(8, '0')).join('');
}

type BabelNode = {
  type?: string;
  loc?: {
    start?: { line: number; column: number };
    end?: { line: number; column: number };
  } | null;
  [key: string]: unknown;
};

function nodeSpan(node: BabelNode | undefined, lineOffset: number): { start: DiagnosticPosition; end: DiagnosticPosition } {
  const start = clampPos((node?.loc?.start?.line ?? 1) + lineOffset, (node?.loc?.start?.column ?? 0) + 1);
  const end = clampPos((node?.loc?.end?.line ?? node?.loc?.start?.line ?? 1) + lineOffset, (node?.loc?.end?.column ?? node?.loc?.start?.column ?? 0) + 1);
  return { start, end };
}

function validateImportSpecifier(
  specifier: string,
  allowedSet: Set<string>,
  fileName: string,
  span: { start: DiagnosticPosition; end: DiagnosticPosition },
): DiagnosticV1 | null {
  if (specifier.startsWith('./') || specifier.startsWith('../') || specifier === '.' || specifier === '..' || specifier.startsWith('/')) {
    return makeDiagnostic({
      code: 'PG_RELATIVE_IMPORT',
      message: `Relative or absolute path import "${specifier}" is not allowed in online playground`,
      fileName,
      start: span.start,
      end: span.end,
      source: 'module',
    });
  }
  if (URL_SCHEME_RE.test(specifier)) {
    return makeDiagnostic({
      code: 'PG_URL_IMPORT',
      message: `URL import "${specifier}" is not allowed in online playground`,
      fileName,
      start: span.start,
      end: span.end,
      source: 'module',
    });
  }
  if (!allowedSet.has(specifier)) {
    return makeDiagnostic({
      code: 'PG_DISALLOWED_IMPORT',
      message: `Module "${specifier}" is not allowed in online playground`,
      fileName,
      start: span.start,
      end: span.end,
      source: 'module',
    });
  }
  return null;
}

function walkAst(root: unknown, visit: (node: BabelNode) => void): void {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (Array.isArray(current)) {
      for (let i = current.length - 1; i >= 0; i--) stack.push(current[i]);
      continue;
    }
    const node = current as BabelNode;
    if (typeof node.type === 'string') {
      visit(node);
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'tokens' || key === 'comments') continue;
      const child = node[key];
      if (child && typeof child === 'object') {
        stack.push(child);
      }
    }
  }
}

function inspectScriptBlock(input: {
  code: string;
  fileName: string;
  lineOffset: number;
  jsx: boolean;
  allowedSet: Set<string>;
  requireDefaultExport: boolean;
}): { diagnostics: DiagnosticV1[]; hasDefaultExport: boolean } {
  const diagnostics: DiagnosticV1[] = [];
  let ast: BabelNode | null = null;
  let hasDefaultExport = false;

  try {
    const parsed = parseBabel(input.code, {
      sourceType: 'module',
      errorRecovery: true,
      plugins: input.jsx ? ['typescript', 'jsx'] : ['typescript'],
    });
    ast = parsed.program as unknown as BabelNode;
    const parseErrors = (parsed as unknown as { errors?: Array<{ message: string; loc?: { line: number; column: number } }> }).errors;
    if (Array.isArray(parseErrors)) {
      for (const err of parseErrors) {
        const line = (err.loc?.line ?? 1) + input.lineOffset;
        const col = (err.loc?.column ?? 0) + 1;
        diagnostics.push(
          makeDiagnostic({
            code: 'PG_SYNTAX',
            message: err.message,
            fileName: input.fileName,
            start: { line, column: col },
            end: { line, column: col + 1 },
            source: 'syntax',
          }),
        );
      }
    }
  } catch (err) {
    const syntaxErr = err as { message?: string; loc?: { line?: number; column?: number } };
    const line = (syntaxErr.loc?.line ?? 1) + input.lineOffset;
    const col = (syntaxErr.loc?.column ?? 0) + 1;
    diagnostics.push(
      makeDiagnostic({
        code: 'PG_SYNTAX',
        message: syntaxErr.message ?? 'Syntax error',
        fileName: input.fileName,
        start: { line, column: col },
        end: { line, column: col + 1 },
        source: 'syntax',
      }),
    );
    return { diagnostics, hasDefaultExport: false };
  }

  walkAst(ast, (node) => {
    if (node.type === 'ExportDefaultDeclaration') {
      hasDefaultExport = true;
    } else if (node.type === 'ExportNamedDeclaration') {
      const specifiers = node.specifiers as BabelNode[] | undefined;
      if (Array.isArray(specifiers)) {
        for (const spec of specifiers) {
          const exported = spec.exported as { name?: string; value?: string } | undefined;
          if (exported?.name === 'default' || exported?.value === 'default') {
            hasDefaultExport = true;
          }
        }
      }
    }

    if (
      (node.type === 'ImportDeclaration' || node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration')
      && node.source
      && typeof (node.source as { value?: unknown }).value === 'string'
    ) {
      // Type-only imports are erased at compile time; still enforce allowlist so users do not reference disallowed packages
      const sourceNode = node.source as BabelNode & { value: string };
      const diag = validateImportSpecifier(
        sourceNode.value,
        input.allowedSet,
        input.fileName,
        nodeSpan(sourceNode, input.lineOffset),
      );
      if (diag) diagnostics.push(diag);
    }

    if (node.type === 'ImportExpression') {
      const span = nodeSpan(node, input.lineOffset);
      diagnostics.push(
        makeDiagnostic({
          code: 'PG_DYNAMIC_IMPORT',
          message: 'Dynamic import() is not allowed in online playground',
          fileName: input.fileName,
          start: span.start,
          end: span.end,
          source: 'module',
        }),
      );
    }

    if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const callee = node.callee as BabelNode | undefined;
      if (callee?.type === 'Import') {
        const span = nodeSpan(node, input.lineOffset);
        diagnostics.push(
          makeDiagnostic({
            code: 'PG_DYNAMIC_IMPORT',
            message: 'Dynamic import() is not allowed in online playground',
            fileName: input.fileName,
            start: span.start,
            end: span.end,
            source: 'module',
          }),
        );
      } else if (callee?.type === 'Identifier' && typeof callee.name === 'string' && FORBIDDEN_GLOBALS.has(callee.name)) {
        const span = nodeSpan(node, input.lineOffset);
        diagnostics.push(
          makeDiagnostic({
            code: 'PG_FORBIDDEN_API',
            message: `${callee.name}() is not allowed in online playground`,
            fileName: input.fileName,
            start: span.start,
            end: span.end,
            source: 'module',
          }),
        );
      } else if (
        callee?.type === 'MemberExpression'
        && callee.property
        && typeof (callee.property as { name?: unknown }).name === 'string'
        && FORBIDDEN_GLOBALS.has((callee.property as { name: string }).name)
      ) {
        const propName = (callee.property as { name: string }).name;
        const span = nodeSpan(node, input.lineOffset);
        diagnostics.push(
          makeDiagnostic({
            code: 'PG_FORBIDDEN_API',
            message: `${propName} is not allowed in online playground`,
            fileName: input.fileName,
            start: span.start,
            end: span.end,
            source: 'module',
          }),
        );
      }
    }
  });

  if (input.requireDefaultExport && diagnostics.every((d) => d.source !== 'syntax') && !hasDefaultExport) {
    diagnostics.push(
      makeDiagnostic({
        code: 'PG_MISSING_DEFAULT_EXPORT',
        message: `${input.fileName} must provide a default export component (e.g. export default function App())`,
        fileName: input.fileName,
        start: { line: 1, column: 1 },
        end: { line: 1, column: 1 },
        source: 'compile',
      }),
    );
  }

  return { diagnostics, hasDefaultExport };
}

async function handleReactSource(
  request: CodePlaygroundWorkerRequestV1,
  allowedSet: Set<string>,
): Promise<CodePlaygroundWorkerResponseV1> {
  const { diagnostics } = inspectScriptBlock({
    code: request.source,
    fileName: request.fileName,
    lineOffset: 0,
    jsx: true,
    allowedSet,
    requireDefaultExport: true,
  });

  const sorted = sortAndLimitDiagnostics(diagnostics);
  if (request.type === 'diagnose') {
    return { type: 'diagnose-result', requestId: request.requestId, diagnostics: sorted };
  }
  if (sorted.some((d) => d.severity === 'error')) {
    return { type: 'compile-error', requestId: request.requestId, diagnostics: sorted };
  }

  try {
    const transformed = transformSucrase(request.source, {
      transforms: ['typescript', 'jsx'],
      jsxRuntime: 'classic',
      jsxPragma: '__ZhinexusReact.createElement',
      jsxFragmentPragma: '__ZhinexusReact.Fragment',
      production: true,
      filePath: request.fileName,
    });
    const usesJsxPragma = transformed.code.includes('__ZhinexusReact.');
    let code = transformed.code;
    if (usesJsxPragma) {
      if (!allowedSet.has('react')) {
        return {
          type: 'compile-error',
          requestId: request.requestId,
          diagnostics: [
            makeDiagnostic({
              code: 'PG_DISALLOWED_IMPORT',
              message: 'Module "react" is required for JSX but not in allowedImports',
              fileName: request.fileName,
              start: { line: 1, column: 1 },
              source: 'module',
            }),
          ],
        };
      }
      code = `import * as __ZhinexusReact from 'react';\n${code}`;
    }

    if (new TextEncoder().encode(code).byteLength > PLAYGROUND_LIMITS.maxCompiledBytes) {
      return {
        type: 'compile-error',
        requestId: request.requestId,
        diagnostics: [
          makeDiagnostic({
            code: 'PG_COMPILED_TOO_LARGE',
            message: 'Compiled output exceeds maximum allowed size',
            fileName: request.fileName,
            start: { line: 1, column: 1 },
            source: 'compile',
          }),
        ],
      };
    }

    const program: CompiledProgramV1 = {
      format: 'module-graph-v1',
      entry: request.fileName,
      modules: [{ id: request.fileName, code }],
    };
    const sourceSha256 = await computeSha256Hex(request.source);
    return {
      type: 'compile-succeeded',
      requestId: request.requestId,
      program,
      sourceSha256,
      diagnostics: sorted,
    };
  } catch (err) {
    const e = err as { message?: string; loc?: { line?: number; column?: number } };
    return {
      type: 'compile-error',
      requestId: request.requestId,
      diagnostics: [
        makeDiagnostic({
          code: 'PG_COMPILE',
          message: e.message ?? 'Failed to compile TSX',
          fileName: request.fileName,
          start: { line: e.loc?.line ?? 1, column: (e.loc?.column ?? 0) + 1 },
          source: 'compile',
        }),
      ],
    };
  }
}

async function handleVueSource(
  request: CodePlaygroundWorkerRequestV1,
  allowedSet: Set<string>,
): Promise<CodePlaygroundWorkerResponseV1> {
  const diagnostics: DiagnosticV1[] = [];
  const parsed = parseSfc(request.source, { filename: request.fileName });

  for (const err of parsed.errors) {
    const sfcErr = err as {
      message?: string;
      loc?: { start?: { line: number; column: number }; end?: { line: number; column: number } };
    };
    const start = clampPos(sfcErr.loc?.start?.line, sfcErr.loc?.start?.column);
    const end = sfcErr.loc?.end ? clampPos(sfcErr.loc.end.line, sfcErr.loc.end.column) : start;
    diagnostics.push(
      makeDiagnostic({
        code: 'PG_VUE_SFC_SYNTAX',
        message: sfcErr.message ?? 'Vue SFC syntax error',
        fileName: request.fileName,
        start,
        end,
        source: 'syntax',
      }),
    );
  }

  const { descriptor } = parsed;
  if (!descriptor.template && !descriptor.script && !descriptor.scriptSetup) {
    diagnostics.push(
      makeDiagnostic({
        code: 'PG_VUE_EMPTY_SFC',
        message: `${request.fileName} must contain at least a <template> or <script> block`,
        fileName: request.fileName,
        start: { line: 1, column: 1 },
        source: 'compile',
      }),
    );
  }

  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) continue;
    const blockCheck = inspectScriptBlock({
      code: block.content,
      fileName: request.fileName,
      lineOffset: Math.max(0, block.loc.start.line - 1),
      jsx: block.lang === 'tsx' || block.lang === 'jsx',
      allowedSet,
      requireDefaultExport: false,
    });
    diagnostics.push(...blockCheck.diagnostics);
  }

  const scopeHash = (await computeSha256Hex(`${request.fileName}:${request.source}`)).slice(0, 8);
  const scopeId = `data-v-${scopeHash}`;
  const hasScoped = descriptor.styles.some((s) => s.scoped);

  let compiledScriptContent = 'const __sfc__ = {};';
  let bindingMetadata: ReturnType<typeof compileScript>['bindings'];
  const hasSyntaxOrModuleError = diagnostics.some((d) => d.severity === 'error');

  if (!hasSyntaxOrModuleError && (descriptor.script || descriptor.scriptSetup)) {
    try {
      const compiledScript = compileScript(descriptor, {
        id: scopeHash,
        inlineTemplate: false,
      });
      bindingMetadata = compiledScript.bindings;
      let scriptCode = compiledScript.content;
      const isTs = descriptor.script?.lang === 'ts'
        || descriptor.script?.lang === 'tsx'
        || descriptor.scriptSetup?.lang === 'ts'
        || descriptor.scriptSetup?.lang === 'tsx';
      if (isTs) {
        scriptCode = transformSucrase(scriptCode, {
          transforms: ['typescript'],
          production: true,
          filePath: request.fileName,
        }).code;
      }
      if (/export\s+default\s+/.test(scriptCode)) {
        compiledScriptContent = scriptCode.replace(/export\s+default\s+/, 'const __sfc__ = ');
      } else {
        compiledScriptContent = `${scriptCode}\nconst __sfc__ = {};`;
      }
    } catch (err) {
      const e = err as { message?: string; loc?: { start?: { line: number; column: number } } };
      const fallbackLine = descriptor.scriptSetup?.loc.start.line ?? descriptor.script?.loc.start.line ?? 1;
      diagnostics.push(
        makeDiagnostic({
          code: 'PG_VUE_SCRIPT_COMPILE',
          message: e.message ?? 'Failed to compile Vue <script>',
          fileName: request.fileName,
          start: {
            line: e.loc?.start?.line ?? fallbackLine,
            column: e.loc?.start?.column ?? 1,
          },
          source: 'compile',
        }),
      );
    }
  }

  let compiledRenderCode = '';
  if (descriptor.template) {
    const tplLineOffset = Math.max(0, descriptor.template.loc.start.line - 1);
    const tplResult = compileTemplate({
      source: descriptor.template.content,
      filename: request.fileName,
      id: scopeHash,
      scoped: hasScoped,
      compilerOptions: {
        bindingMetadata,
        scopeId: hasScoped ? scopeId : undefined,
      },
    });
    for (const err of tplResult.errors) {
      if (typeof err === 'string') {
        diagnostics.push(
          makeDiagnostic({
            code: 'PG_VUE_TEMPLATE',
            message: err,
            fileName: request.fileName,
            start: { line: descriptor.template.loc.start.line, column: 1 },
            source: 'syntax',
          }),
        );
      } else {
        const start = err.loc?.start
          ? clampPos(tplLineOffset + err.loc.start.line, err.loc.start.column)
          : clampPos(descriptor.template.loc.start.line, 1);
        const end = err.loc?.end
          ? clampPos(tplLineOffset + err.loc.end.line, err.loc.end.column)
          : start;
        diagnostics.push(
          makeDiagnostic({
            code: 'PG_VUE_TEMPLATE',
            message: err.message,
            fileName: request.fileName,
            start,
            end,
            source: 'syntax',
          }),
        );
      }
    }
    compiledRenderCode = tplResult.code.replace(/export\s+function\s+render\b/, 'function __sfc_render');
  }

  const styles: string[] = [];
  if (request.type === 'compile' && !diagnostics.some((d) => d.severity === 'error')) {
    for (const style of descriptor.styles) {
      const styleRes = compileStyle({
        source: style.content,
        filename: request.fileName,
        id: scopeId,
        scoped: Boolean(style.scoped),
      });
      for (const err of styleRes.errors) {
        diagnostics.push(
          makeDiagnostic({
            code: 'PG_VUE_STYLE',
            message: err.message,
            fileName: request.fileName,
            start: { line: style.loc.start.line, column: 1 },
            source: 'compile',
          }),
        );
      }
      if (styleRes.code.trim()) {
        styles.push(styleRes.code);
      }
    }
  }

  const sorted = sortAndLimitDiagnostics(diagnostics);
  if (request.type === 'diagnose') {
    return { type: 'diagnose-result', requestId: request.requestId, diagnostics: sorted };
  }
  if (sorted.some((d) => d.severity === 'error')) {
    return { type: 'compile-error', requestId: request.requestId, diagnostics: sorted };
  }

  const finalCode = [
    compiledScriptContent,
    compiledRenderCode,
    descriptor.template ? '__sfc__.render = __sfc_render;' : '',
    hasScoped ? `__sfc__.__scopeId = ${JSON.stringify(scopeId)};` : '',
    'export default __sfc__;',
  ]
    .filter(Boolean)
    .join('\n');

  const totalBytes = new TextEncoder().encode(finalCode + styles.join('\n')).byteLength;
  if (totalBytes > PLAYGROUND_LIMITS.maxCompiledBytes) {
    return {
      type: 'compile-error',
      requestId: request.requestId,
      diagnostics: [
        makeDiagnostic({
          code: 'PG_COMPILED_TOO_LARGE',
          message: 'Compiled Vue SFC output exceeds maximum allowed size',
          fileName: request.fileName,
          start: { line: 1, column: 1 },
          source: 'compile',
        }),
      ],
    };
  }

  const program: CompiledProgramV1 = {
    format: 'module-graph-v1',
    entry: request.fileName,
    modules: [{ id: request.fileName, code: finalCode }],
    ...(styles.length > 0 ? { styles } : {}),
  };
  const sourceSha256 = await computeSha256Hex(request.source);
  return {
    type: 'compile-succeeded',
    requestId: request.requestId,
    program,
    sourceSha256,
    diagnostics: sorted,
  };
}

export async function analyzeAndCompileSource(
  request: CodePlaygroundWorkerRequestV1,
): Promise<CodePlaygroundWorkerResponseV1> {
  const sourceBytes = new TextEncoder().encode(request.source).byteLength;
  if (sourceBytes > PLAYGROUND_LIMITS.maxSourceBytes) {
    const diag = makeDiagnostic({
      code: 'PG_SOURCE_TOO_LARGE',
      message: `Source exceeds maximum allowed size (${PLAYGROUND_LIMITS.maxSourceBytes} bytes)`,
      fileName: request.fileName,
      start: { line: 1, column: 1 },
      source: 'compile',
    });
    return request.type === 'diagnose'
      ? { type: 'diagnose-result', requestId: request.requestId, diagnostics: [diag] }
      : { type: 'compile-error', requestId: request.requestId, diagnostics: [diag] };
  }

  const allowedSet = new Set(request.allowedImports);
  if (request.language === 'vue') {
    return handleVueSource(request, allowedSet);
  }
  return handleReactSource(request, allowedSet);
}
