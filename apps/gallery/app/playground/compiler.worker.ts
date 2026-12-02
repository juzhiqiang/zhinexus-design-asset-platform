import { analyzeAndCompileSource } from './diagnostics';
import {
  isValidAllowedImport,
  isValidRequestId,
  type CodePlaygroundWorkerRequestV1,
} from './playground-contracts';

function parseWorkerRequest(data: unknown): CodePlaygroundWorkerRequestV1 | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  if (record.type !== 'diagnose' && record.type !== 'compile') return null;
  if (!isValidRequestId(record.requestId)) return null;
  if (record.language !== 'tsx' && record.language !== 'vue') return null;
  if (typeof record.fileName !== 'string' || record.fileName.length === 0 || record.fileName.length > 128) return null;
  if (typeof record.source !== 'string') return null;
  if (!Array.isArray(record.allowedImports) || !record.allowedImports.every((spec) => isValidAllowedImport(spec))) {
    return null;
  }
  return {
    type: record.type,
    requestId: record.requestId,
    language: record.language,
    fileName: record.fileName,
    source: record.source,
    allowedImports: record.allowedImports,
  };
}

const workerScope = self as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  postMessage(message: unknown): void;
};

workerScope.addEventListener('message', (event) => {
  const request = parseWorkerRequest(event.data);
  if (!request) return;
  void analyzeAndCompileSource(request)
    .then((response) => {
      workerScope.postMessage(response);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Compiler worker failed';
      workerScope.postMessage({
        type: request.type === 'diagnose' ? 'diagnose-result' : 'compile-error',
        requestId: request.requestId,
        diagnostics: [
          {
            severity: 'error',
            code: 'PG_WORKER_ERROR',
            message,
            fileName: request.fileName,
            start: { line: 1, column: 1 },
            end: { line: 1, column: 1 },
            source: 'compile',
          },
        ],
      });
    });
});
