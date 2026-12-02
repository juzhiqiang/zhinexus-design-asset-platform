import {
  validateWorkerResponse,
  type CodePlaygroundLanguage,
  type CodePlaygroundWorkerRequestV1,
  type CompiledProgramV1,
  type DiagnosticV1,
} from './playground-contracts';

export type WorkerLike = {
  postMessage(message: unknown): void;
  addEventListener(type: string, listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: string, listener: (event: { data: unknown }) => void): void;
  terminate(): void;
};

export type DiagnoseInput = {
  requestId: string;
  language: CodePlaygroundLanguage;
  fileName: string;
  source: string;
  allowedImports: string[];
};

export type DiagnoseOutput = {
  requestId: string;
  stale: boolean;
  diagnostics: DiagnosticV1[];
};

export type CompileOutput =
  | {
      ok: true;
      stale: boolean;
      requestId: string;
      program: CompiledProgramV1;
      sourceSha256: string;
      diagnostics: DiagnosticV1[];
    }
  | {
      ok: false;
      stale: boolean;
      requestId: string;
      diagnostics: DiagnosticV1[];
    };

export type PlaygroundCompilerClient = {
  diagnose(request: DiagnoseInput): Promise<DiagnoseOutput>;
  compile(request: DiagnoseInput): Promise<CompileOutput>;
  dispose(): void;
};

const DEFAULT_TIMEOUT_MS = 10_000;

function createBrowserWorker(): WorkerLike {
  return new Worker('/playground/compiler.worker.js') as unknown as WorkerLike;
}

export function createPlaygroundCompilerClient(options: {
  createWorker?: () => WorkerLike;
  timeoutMs?: number;
} = {}): PlaygroundCompilerClient {
  const createWorker = options.createWorker ?? createBrowserWorker;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let worker: WorkerLike | null = null;
  let disposed = false;
  let latestDiagnoseId: string | null = null;
  let latestCompileId: string | null = null;

  const pendingDiagnose = new Map<
    string,
    { resolve: (value: DiagnoseOutput) => void; timer: ReturnType<typeof setTimeout> }
  >();
  const pendingCompile = new Map<
    string,
    { resolve: (value: CompileOutput) => void; timer: ReturnType<typeof setTimeout>; fileName: string }
  >();

  const onMessage = (event: { data: unknown }) => {
    const msg = validateWorkerResponse(event.data);
    if (!msg) return;

    if (msg.type === 'diagnose-result') {
      const entry = pendingDiagnose.get(msg.requestId);
      if (!entry) return;
      clearTimeout(entry.timer);
      pendingDiagnose.delete(msg.requestId);
      entry.resolve({
        requestId: msg.requestId,
        stale: latestDiagnoseId !== msg.requestId,
        diagnostics: msg.diagnostics,
      });
      return;
    }

    const entry = pendingCompile.get(msg.requestId);
    if (!entry) return;
    clearTimeout(entry.timer);
    pendingCompile.delete(msg.requestId);
    const stale = latestCompileId !== msg.requestId;

    if (msg.type === 'compile-succeeded') {
      entry.resolve({
        ok: true,
        stale,
        requestId: msg.requestId,
        program: msg.program,
        sourceSha256: msg.sourceSha256,
        diagnostics: msg.diagnostics,
      });
    } else {
      entry.resolve({
        ok: false,
        stale,
        requestId: msg.requestId,
        diagnostics: msg.diagnostics,
      });
    }
  };

  function ensureWorker(): WorkerLike {
    if (!worker) {
      worker = createWorker();
      worker.addEventListener('message', onMessage);
    }
    return worker;
  }

  function resetHungWorker() {
    if (worker) {
      worker.removeEventListener('message', onMessage);
      worker.terminate();
      worker = null;
    }
  }

  return {
    diagnose(request: DiagnoseInput): Promise<DiagnoseOutput> {
      if (disposed) {
        return Promise.resolve({ requestId: request.requestId, stale: true, diagnostics: [] });
      }
      latestDiagnoseId = request.requestId;
      const activeWorker = ensureWorker();

      return new Promise<DiagnoseOutput>((resolve) => {
        const timer = setTimeout(() => {
          pendingDiagnose.delete(request.requestId);
          resetHungWorker();
          resolve({
            requestId: request.requestId,
            stale: latestDiagnoseId !== request.requestId,
            diagnostics: [
              {
                severity: 'error',
                code: 'PG_WORKER_TIMEOUT',
                message: '诊断超时，编译 Worker 已重置',
                fileName: request.fileName,
                start: { line: 1, column: 1 },
                end: { line: 1, column: 1 },
                source: 'compile',
              },
            ],
          });
        }, timeoutMs);

        pendingDiagnose.set(request.requestId, { resolve, timer });
        const payload: CodePlaygroundWorkerRequestV1 = {
          type: 'diagnose',
          requestId: request.requestId,
          language: request.language,
          fileName: request.fileName,
          source: request.source,
          allowedImports: request.allowedImports,
        };
        activeWorker.postMessage(payload);
      });
    },

    compile(request: DiagnoseInput): Promise<CompileOutput> {
      if (disposed) {
        return Promise.resolve({ ok: false, stale: true, requestId: request.requestId, diagnostics: [] });
      }
      // Run ALWAYS dispatches a fresh compile request to the Worker and never reuses diagnose cache.
      latestCompileId = request.requestId;
      const activeWorker = ensureWorker();

      return new Promise<CompileOutput>((resolve) => {
        const timer = setTimeout(() => {
          pendingCompile.delete(request.requestId);
          resetHungWorker();
          resolve({
            ok: false,
            stale: latestCompileId !== request.requestId,
            requestId: request.requestId,
            diagnostics: [
              {
                severity: 'error',
                code: 'PG_WORKER_TIMEOUT',
                message: '编译超时，编译 Worker 已重置',
                fileName: request.fileName,
                start: { line: 1, column: 1 },
                end: { line: 1, column: 1 },
                source: 'compile',
              },
            ],
          });
        }, timeoutMs);

        pendingCompile.set(request.requestId, { resolve, timer, fileName: request.fileName });
        const payload: CodePlaygroundWorkerRequestV1 = {
          type: 'compile',
          requestId: request.requestId,
          language: request.language,
          fileName: request.fileName,
          source: request.source,
          allowedImports: request.allowedImports,
        };
        activeWorker.postMessage(payload);
      });
    },

    dispose(): void {
      disposed = true;
      for (const [id, entry] of pendingDiagnose) {
        clearTimeout(entry.timer);
        entry.resolve({ requestId: id, stale: true, diagnostics: [] });
      }
      pendingDiagnose.clear();
      for (const [id, entry] of pendingCompile) {
        clearTimeout(entry.timer);
        entry.resolve({ ok: false, stale: true, requestId: id, diagnostics: [] });
      }
      pendingCompile.clear();
      resetHungWorker();
    },
  };
}
