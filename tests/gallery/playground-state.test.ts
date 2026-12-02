import { describe, expect, it } from 'vitest';
import { releaseFixture } from './echarts-compatibility-fixtures';
import {
  createInitialPlaygroundState,
  reducePlaygroundState,
} from '../../apps/gallery/app/playground/playground-state';
import {
  isEligibleForCodePlayground,
  isValidCodePlaygroundDescriptor,
  parseVariantReleaseWithPlayground,
  type CodePlaygroundV1,
  type DiagnosticV1,
} from '../../apps/gallery/app/playground/playground-contracts';

const sampleDiagnostic: DiagnosticV1 = {
  severity: 'error',
  code: 'PG_SYNTAX',
  message: 'Unexpected token',
  fileName: 'App.tsx',
  start: { line: 3, column: 12 },
  end: { line: 3, column: 18 },
  source: 'syntax',
};

const validDescriptor: CodePlaygroundV1 = {
  schemaVersion: 1,
  language: 'tsx',
  fileName: 'App.tsx',
  source: {
    path: 'playground/react/source.txt',
    sha256: 'a'.repeat(64),
    bytes: 256,
  },
  runnerEntry: 'runner/react/index.html',
  runnerFiles: [
    {
      path: 'runner/react/index.html',
      sha256: 'b'.repeat(64),
      bytes: 1024,
    },
    { path: 'runner/react/closure.json', sha256: 'd'.repeat(64), bytes: 128 },
  ],
  packageName: '@company/charts-react',
  packageVersion: '0.1.22',
  packageSha256: 'c'.repeat(64),
  dependencyClosureDigest: 'd'.repeat(64),
  exportPath: './line',
  exportName: 'LineChart',
  allowedImports: ['react', '@company/charts-react/line'],
};

describe('playground state machine', () => {
  it('editing draftSource does not change lastRunSource or clear mounted preview', () => {
    let state = createInitialPlaygroundState('export default function App() { return <div>v1</div>; }');
    state = reducePlaygroundState(state, { type: 'FRAME_MOUNTED' });
    state = reducePlaygroundState(state, { type: 'RUN_STARTED', requestId: 'req-1' });
    state = reducePlaygroundState(state, { type: 'RUN_SUCCEEDED', requestId: 'req-1' });
    expect(state.lastRunSource).toBe('export default function App() { return <div>v1</div>; }');
    expect(state.hasRunSucceededOnce).toBe(true);

    const edited = reducePlaygroundState(state, {
      type: 'SOURCE_CHANGED',
      source: 'export default function App() { return <div>v2-draft</div>; }',
    });
    expect(edited.draftSource).toBe('export default function App() { return <div>v2-draft</div>; }');
    expect(edited.lastRunSource).toBe('export default function App() { return <div>v1</div>; }');
    expect(edited.frameMounted).toBe(true);
    expect(edited.hasRunSucceededOnce).toBe(true);
  });

  it('compile failure preserves lastRunSource and previous successful preview state', () => {
    let state = createInitialPlaygroundState('const v1 = 1;');
    state = reducePlaygroundState(state, { type: 'RUN_STARTED', requestId: 'req-1' });
    state = reducePlaygroundState(state, { type: 'RUN_SUCCEEDED', requestId: 'req-1' });

    state = reducePlaygroundState(state, { type: 'SOURCE_CHANGED', source: 'const broken = ;' });
    state = reducePlaygroundState(state, { type: 'RUN_STARTED', requestId: 'req-2' });
    state = reducePlaygroundState(state, {
      type: 'RUN_COMPILE_FAILED',
      requestId: 'req-2',
      diagnostics: [sampleDiagnostic],
    });

    expect(state.runStatus).toBe('error');
    expect(state.lastRunSource).toBe('const v1 = 1;');
    expect(state.hasRunSucceededOnce).toBe(true);
    expect(state.diagnostics).toHaveLength(1);
    expect(state.activeRequestId).toBeNull();
  });

  it('updates lastRunSource only when the active RUN_SUCCEEDED arrives', () => {
    let state = createInitialPlaygroundState('v1');
    state = reducePlaygroundState(state, { type: 'SOURCE_CHANGED', source: 'v2' });
    state = reducePlaygroundState(state, { type: 'RUN_STARTED', requestId: 'req-2' });
    expect(state.lastRunSource).toBeNull();

    // Even if user edits to v3 while req-2 is in-flight, req-2 succeeding records v2
    state = reducePlaygroundState(state, { type: 'SOURCE_CHANGED', source: 'v3' });
    state = reducePlaygroundState(state, { type: 'RUN_SUCCEEDED', requestId: 'req-2' });
    expect(state.runStatus).toBe('ready');
    expect(state.lastRunSource).toBe('v2');
    expect(state.draftSource).toBe('v3');
  });

  it('preserves diagnostics for an unrun draft when the frozen default succeeds', () => {
    let state = createInitialPlaygroundState('const valid = 1;');
    state = reducePlaygroundState(state, { type: 'SOURCE_CHANGED', source: 'const broken = ;' });
    state = reducePlaygroundState(state, { type: 'DIAGNOSTICS_REQUESTED', requestId: 'diag-draft' });
    state = reducePlaygroundState(state, {
      type: 'DIAGNOSTICS_RECEIVED', requestId: 'diag-draft', diagnostics: [sampleDiagnostic],
    });
    state = reducePlaygroundState(state, {
      type: 'RUN_STARTED', requestId: 'run-default', source: state.initialSource,
    });
    state = reducePlaygroundState(state, { type: 'RUN_SUCCEEDED', requestId: 'run-default' });

    expect(state.lastRunSource).toBe('const valid = 1;');
    expect(state.draftSource).toBe('const broken = ;');
    expect(state.diagnostics).toEqual([sampleDiagnostic]);
    expect(state.runStatus).toBe('ready');
  });

  it('drops stale run and diagnostic responses with outdated requestId', () => {
    let state = createInitialPlaygroundState('v1');
    state = reducePlaygroundState(state, { type: 'DIAGNOSTICS_REQUESTED', requestId: 'diag-1' });
    state = reducePlaygroundState(state, { type: 'DIAGNOSTICS_REQUESTED', requestId: 'diag-2' });
    state = reducePlaygroundState(state, {
      type: 'DIAGNOSTICS_RECEIVED',
      requestId: 'diag-1',
      diagnostics: [sampleDiagnostic],
    });
    expect(state.diagnostics).toEqual([]);

    state = reducePlaygroundState(state, { type: 'RUN_STARTED', requestId: 'run-1' });
    state = reducePlaygroundState(state, { type: 'SOURCE_CHANGED', source: 'v2' });
    state = reducePlaygroundState(state, { type: 'RUN_STARTED', requestId: 'run-2' });

    // Outdated run-1 result must be ignored
    const afterStaleSuccess = reducePlaygroundState(state, { type: 'RUN_SUCCEEDED', requestId: 'run-1' });
    expect(afterStaleSuccess.runStatus).toBe('running');
    expect(afterStaleSuccess.activeRequestId).toBe('run-2');
    expect(afterStaleSuccess.lastRunSource).toBeNull();

    const afterStaleError = reducePlaygroundState(afterStaleSuccess, {
      type: 'RUN_COMPILE_FAILED',
      requestId: 'run-1',
      diagnostics: [sampleDiagnostic],
    });
    expect(afterStaleError.runStatus).toBe('running');
    expect(afterStaleError.diagnostics).toEqual([]);
  });

  it('resets draftSource back to frozen initialSource while preserving diagnostics clear', () => {
    let state = createInitialPlaygroundState('frozen-initial');
    state = reducePlaygroundState(state, { type: 'SOURCE_CHANGED', source: 'edited' });
    state = reducePlaygroundState(state, { type: 'RESET_SOURCE' });
    expect(state.draftSource).toBe('frozen-initial');
    expect(state.runtimeError).toBeNull();
  });

  it('records runtime error without discarding draftSource or existing diagnostics', () => {
    let state = createInitialPlaygroundState('v1');
    state = reducePlaygroundState(state, { type: 'DIAGNOSTICS_REQUESTED', requestId: 'd-1' });
    state = reducePlaygroundState(state, {
      type: 'DIAGNOSTICS_RECEIVED',
      requestId: 'd-1',
      diagnostics: [{ ...sampleDiagnostic, severity: 'warning' }],
    });
    state = reducePlaygroundState(state, { type: 'RUN_STARTED', requestId: 'run-1' });
    state = reducePlaygroundState(state, {
      type: 'RUNTIME_ERROR_RECEIVED',
      requestId: 'run-1',
      message: 'ReferenceError: x is not defined',
      stack: 'at App.tsx:4:5',
    });

    expect(state.runStatus).toBe('runtime-error');
    expect(state.runtimeError?.message).toBe('ReferenceError: x is not defined');
    expect(state.draftSource).toBe('v1');
    expect(state.diagnostics).toHaveLength(1);
  });
});

describe('codePlayground eligibility and descriptor validation', () => {
  it('preserves ordinary previews when only the optional playground metadata is malformed', () => {
    const release = releaseFixture('react');
    const raw = { ...release, variant: { ...release.variant, codePlayground: { fileName: 'Other.tsx' } } };
    expect(parseVariantReleaseWithPlayground(raw)).toEqual(release);
    expect(parseVariantReleaseWithPlayground({ ...raw, availability: 'unknown' })).toBeNull();
  });

  it('requires the frozen entry file name and matching closure inventory', () => {
    expect(isValidCodePlaygroundDescriptor({ ...validDescriptor, fileName: 'Other.tsx' })).toBe(false);
    expect(isValidCodePlaygroundDescriptor({ ...validDescriptor, runnerFiles: validDescriptor.runnerFiles.slice(0, 1) })).toBe(false);
  });

  it('accepts a valid Ready CLI descriptor and rejects DEPRECATED, manual-upload, or mismatched framework', () => {
    expect(isValidCodePlaygroundDescriptor(validDescriptor, {
      framework: 'react',
      packageName: '@company/charts-react',
      packageVersion: '0.1.22',
      exportPath: './line',
      exportName: 'LineChart',
    })).toBe(true);

    expect(isEligibleForCodePlayground({
      availability: 'Ready',
      reportSource: 'local-automatic',
      channel: 'cli',
      framework: 'react',
      packageName: '@company/charts-react',
      packageVersion: '0.1.22',
      exportPath: './line',
      exportName: 'LineChart',
      codePlayground: validDescriptor,
    })).toBe(true);

    expect(isEligibleForCodePlayground({
      availability: 'DEPRECATED',
      reportSource: 'local-automatic',
      channel: 'cli',
      framework: 'react',
      packageName: '@company/charts-react',
      packageVersion: '0.1.22',
      exportPath: './line',
      exportName: 'LineChart',
      codePlayground: validDescriptor,
    })).toBe(false);

    expect(isEligibleForCodePlayground({
      availability: 'Ready',
      reportSource: 'manual-upload',
      channel: 'web',
      framework: 'react',
      packageName: '@company/charts-react',
      packageVersion: '0.1.22',
      exportPath: './line',
      exportName: 'LineChart',
      codePlayground: validDescriptor,
    })).toBe(false);

    expect(isValidCodePlaygroundDescriptor(validDescriptor, {
      framework: 'vue',
      packageName: '@company/charts-react',
      packageVersion: '0.1.22',
      exportPath: './line',
      exportName: 'LineChart',
    })).toBe(false);

    expect(isValidCodePlaygroundDescriptor({
      ...validDescriptor,
      allowedImports: ['https://cdn.example.com/x.js'],
    })).toBe(false);
  });
});
