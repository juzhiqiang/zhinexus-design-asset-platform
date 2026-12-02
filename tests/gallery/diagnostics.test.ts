import { describe, expect, it } from 'vitest';
import {
  analyzeAndCompileSource,
  sortAndLimitDiagnostics,
} from '../../apps/gallery/app/playground/diagnostics';
import type { DiagnosticV1 } from '../../apps/gallery/app/playground/playground-contracts';

const reactAllowed = ['react', '@company/charts-react', '@company/charts-react/line'];
const vueAllowed = ['vue', '@company/charts-vue', '@company/charts-vue/line'];

describe('diagnostics sorting and capping', () => {
  it('sorts diagnostics deterministically by file, line, column, severity, code and caps at 100', () => {
    const items: DiagnosticV1[] = [
      { severity: 'warning', code: 'W2', message: 'warn', fileName: 'App.tsx', start: { line: 2, column: 1 }, end: { line: 2, column: 2 }, source: 'compile' },
      { severity: 'error', code: 'E1', message: 'err-b', fileName: 'App.tsx', start: { line: 2, column: 1 }, end: { line: 2, column: 2 }, source: 'syntax' },
      { severity: 'error', code: 'E0', message: 'err-a', fileName: 'App.tsx', start: { line: 1, column: 5 }, end: { line: 1, column: 9 }, source: 'syntax' },
    ];
    const sorted = sortAndLimitDiagnostics(items);
    expect(sorted.map((d) => d.code)).toEqual(['E0', 'E1', 'W2']);

    const many = Array.from({ length: 140 }, (_, i) => ({
      severity: 'error' as const,
      code: `E${String(i).padStart(3, '0')}`,
      message: `err ${i}`,
      fileName: 'App.tsx',
      start: { line: i + 1, column: 1 },
      end: { line: i + 1, column: 2 },
      source: 'syntax' as const,
    }));
    expect(sortAndLimitDiagnostics(many)).toHaveLength(100);
  });
});

describe('React TSX diagnosis and compilation', () => {
  it('reports exact 1-based line and column for syntax errors', async () => {
    const source = [
      `import { LineChart } from '@company/charts-react/line';`,
      `export default function App() {`,
      `  const broken = ;`,
      `  return <LineChart />;`,
      `}`,
    ].join('\n');

    const res = await analyzeAndCompileSource({
      type: 'diagnose',
      requestId: 'd-1',
      language: 'tsx',
      fileName: 'App.tsx',
      source,
      allowedImports: reactAllowed,
    });
    expect(res.type).toBe('diagnose-result');
    expect(res.diagnostics.length).toBeGreaterThan(0);
    const syntaxErr = res.diagnostics[0]!;
    expect(syntaxErr.source).toBe('syntax');
    expect(syntaxErr.start.line).toBe(3);
    expect(syntaxErr.start.column).toBeGreaterThanOrEqual(1);
  });

  it('rejects disallowed bare imports, relative imports, URLs, dynamic import, eval, and new Function', async () => {
    const source = [
      `import { LineChart } from '@company/charts-react/line';`,
      `import nope from 'some-package';`,
      `import rel from './local';`,
      `import remote from 'https://cdn.example.com/lib.js';`,
      `export default function App() {`,
      `  const p = import('lodash');`,
      `  const a = eval('1+1');`,
      `  const fn = new Function('return 1');`,
      `  return <LineChart data={[nope, rel, remote, p, a, fn]} />;`,
      `}`,
    ].join('\n');

    const res = await analyzeAndCompileSource({
      type: 'diagnose',
      requestId: 'd-2',
      language: 'tsx',
      fileName: 'App.tsx',
      source,
      allowedImports: reactAllowed,
    });
    expect(res.diagnostics.some((d) => d.message.includes('Module "some-package" is not allowed'))).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'PG_RELATIVE_IMPORT')).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'PG_URL_IMPORT')).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'PG_DYNAMIC_IMPORT')).toBe(true);
    expect(res.diagnostics.filter((d) => d.code === 'PG_FORBIDDEN_API').length).toBeGreaterThanOrEqual(2);
  });

  it('requires a default export and compiles valid TSX into module-graph-v1', async () => {
    const noDefault = await analyzeAndCompileSource({
      type: 'compile',
      requestId: 'c-no-default',
      language: 'tsx',
      fileName: 'App.tsx',
      source: `export function NamedOnly() { return <div />; }`,
      allowedImports: reactAllowed,
    });
    expect(noDefault.type).toBe('compile-error');
    expect(noDefault.diagnostics.some((d) => d.code === 'PG_MISSING_DEFAULT_EXPORT')).toBe(true);

    const valid = await analyzeAndCompileSource({
      type: 'compile',
      requestId: 'c-ok',
      language: 'tsx',
      fileName: 'App.tsx',
      source: [
        `import { LineChart } from '@company/charts-react/line';`,
        `export default function App() {`,
        `  const title: string = '销量趋势';`,
        `  return <LineChart title={title} />;`,
        `}`,
      ].join('\n'),
      allowedImports: reactAllowed,
    });
    expect(valid.type).toBe('compile-succeeded');
    if (valid.type === 'compile-succeeded') {
      expect(valid.program.format).toBe('module-graph-v1');
      expect(valid.program.entry).toBe('App.tsx');
      expect(valid.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(valid.program.modules[0]!.code).toContain('@company/charts-react/line');
      expect(valid.program.modules[0]!.code).not.toContain(': string');
    }
  });
});

describe('Vue SFC diagnosis and compilation', () => {
  it('maps template and script syntax errors back to original App.vue coordinates', async () => {
    const badTemplate = [
      `<template>`,
      `  <div>`,
      `    <span>unclosed`,
      `  </div>`,
      `</template>`,
      `<script setup lang="ts">`,
      `const label: string = 'ok';`,
      `</script>`,
    ].join('\n');

    const res = await analyzeAndCompileSource({
      type: 'diagnose',
      requestId: 'v-bad-tpl',
      language: 'vue',
      fileName: 'App.vue',
      source: badTemplate,
      allowedImports: vueAllowed,
    });
    expect(res.diagnostics.length).toBeGreaterThan(0);
    expect(res.diagnostics[0]!.fileName).toBe('App.vue');
    expect(res.diagnostics[0]!.start.line).toBeGreaterThanOrEqual(1);

    const badScript = [
      `<template><div>{{ title }}</div></template>`,
      `<script setup lang="ts">`,
      `import illegal from 'not-allowed-pkg';`,
      `const title: string = illegal;`,
      `</script>`,
    ].join('\n');
    const resScript = await analyzeAndCompileSource({
      type: 'diagnose',
      requestId: 'v-bad-script',
      language: 'vue',
      fileName: 'App.vue',
      source: badScript,
      allowedImports: vueAllowed,
    });
    const modErr = resScript.diagnostics.find((d) => d.source === 'module');
    expect(modErr).toBeDefined();
    expect(modErr!.start.line).toBe(3);
  });

  it('compiles valid Vue SFC with script setup TypeScript and scoped style into module-graph-v1', async () => {
    const source = [
      `<template>`,
      `  <div class="demo-box"><LineChart :title="heading" /></div>`,
      `</template>`,
      `<script setup lang="ts">`,
      `import { ref } from 'vue';`,
      `import { LineChart } from '@company/charts-vue/line';`,
      `const heading = ref<string>('季度趋势');`,
      `</script>`,
      `<style scoped>`,
      `.demo-box { padding: 12px; }`,
      `</style>`,
    ].join('\n');

    const res = await analyzeAndCompileSource({
      type: 'compile',
      requestId: 'v-ok',
      language: 'vue',
      fileName: 'App.vue',
      source,
      allowedImports: vueAllowed,
    });
    expect(res.type).toBe('compile-succeeded');
    if (res.type === 'compile-succeeded') {
      expect(res.program.format).toBe('module-graph-v1');
      expect(res.program.entry).toBe('App.vue');
      expect(res.program.modules[0]!.code).toContain('@company/charts-vue/line');
      expect(res.program.styles?.length).toBe(1);
      expect(res.program.styles![0]).toContain('.demo-box');
    }
  });
});
