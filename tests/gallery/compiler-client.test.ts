import { describe, expect, it } from 'vitest';
import {
  createPlaygroundCompilerClient,
  type WorkerLike,
} from '../../apps/gallery/app/playground/compiler-client';
import { getEditorLanguageConfig } from '../../apps/gallery/app/playground/editor-config';
import type {
  CodePlaygroundWorkerRequestV1,
  CodePlaygroundWorkerResponseV1,
} from '../../apps/gallery/app/playground/playground-contracts';

class MockWorker implements WorkerLike {
  readonly posted: CodePlaygroundWorkerRequestV1[] = [];
  private listeners = new Set<(event: { data: unknown }) => void>();
  terminated = false;

  postMessage(message: unknown): void {
    this.posted.push(message as CodePlaygroundWorkerRequestV1);
  }

  addEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    if (type === 'message') this.listeners.add(listener);
  }

  removeEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    if (type === 'message') this.listeners.delete(listener);
  }

  terminate(): void {
    this.terminated = true;
    this.listeners.clear();
  }

  emit(response: CodePlaygroundWorkerResponseV1): void {
    for (const listener of this.listeners) {
      listener({ data: response });
    }
  }
}

describe('CodeMirror language configuration', () => {
  it('selects TypeScript + JSX for tsx and Vue SFC partitioning for vue', () => {
    const reactCfg = getEditorLanguageConfig('tsx');
    expect(reactCfg.mode).toBe('tsx');
    expect(reactCfg.typescript).toBe(true);
    expect(reactCfg.jsx).toBe(true);
    expect(reactCfg.extension).toBeDefined();

    const vueCfg = getEditorLanguageConfig('vue');
    expect(vueCfg.mode).toBe('vue');
    expect(vueCfg.extension).toBeDefined();
  });
});

describe('compiler client Worker orchestration', () => {
  it('always sends a fresh compile request and never reuses diagnose cache', async () => {
    const worker = new MockWorker();
    const client = createPlaygroundCompilerClient({ createWorker: () => worker });

    const diagPromise = client.diagnose({
      requestId: 'diag-1',
      language: 'tsx',
      fileName: 'App.tsx',
      source: 'export default function App() { return <div />; }',
      allowedImports: ['react'],
    });
    expect(worker.posted).toHaveLength(1);
    expect(worker.posted[0]!.type).toBe('diagnose');

    worker.emit({ type: 'diagnose-result', requestId: 'diag-1', diagnostics: [] });
    const diagRes = await diagPromise;
    expect(diagRes).toEqual({ requestId: 'diag-1', stale: false, diagnostics: [] });

    // Clicking Run with identical source MUST dispatch a real compile request
    const compilePromise = client.compile({
      requestId: 'run-1',
      language: 'tsx',
      fileName: 'App.tsx',
      source: 'export default function App() { return <div />; }',
      allowedImports: ['react'],
    });
    expect(worker.posted).toHaveLength(2);
    expect(worker.posted[1]!.type).toBe('compile');

    worker.emit({
      type: 'compile-succeeded',
      requestId: 'run-1',
      sourceSha256: 'a'.repeat(64),
      diagnostics: [],
      program: { format: 'module-graph-v1', entry: 'App.tsx', modules: [{ id: 'App.tsx', code: 'export default () => null;' }] },
    });
    const compileRes = await compilePromise;
    expect(compileRes.stale).toBe(false);
    expect(compileRes.ok).toBe(true);

    client.dispose();
    expect(worker.terminated).toBe(true);
  });

  it('marks outdated diagnose and compile responses as stale when superseded by newer requestId', async () => {
    const worker = new MockWorker();
    const client = createPlaygroundCompilerClient({ createWorker: () => worker });

    const first = client.compile({
      requestId: 'run-1',
      language: 'tsx',
      fileName: 'App.tsx',
      source: 'export default () => <div>1</div>;',
      allowedImports: ['react'],
    });
    const second = client.compile({
      requestId: 'run-2',
      language: 'tsx',
      fileName: 'App.tsx',
      source: 'export default () => <div>2</div>;',
      allowedImports: ['react'],
    });

    // Late arrival of run-1 MUST be flagged stale and never resolve run-2
    worker.emit({
      type: 'compile-succeeded',
      requestId: 'run-1',
      sourceSha256: '1'.repeat(64),
      diagnostics: [],
      program: { format: 'module-graph-v1', entry: 'App.tsx', modules: [{ id: 'App.tsx', code: 'export default 1;' }] },
    });
    const firstResult = await first;
    expect(firstResult.stale).toBe(true);

    worker.emit({
      type: 'compile-succeeded',
      requestId: 'run-2',
      sourceSha256: '2'.repeat(64),
      diagnostics: [],
      program: { format: 'module-graph-v1', entry: 'App.tsx', modules: [{ id: 'App.tsx', code: 'export default 2;' }] },
    });
    const secondResult = await second;
    expect(secondResult.stale).toBe(false);
    if (secondResult.ok) {
      expect(secondResult.sourceSha256).toBe('2'.repeat(64));
    }

    client.dispose();
  });
});
