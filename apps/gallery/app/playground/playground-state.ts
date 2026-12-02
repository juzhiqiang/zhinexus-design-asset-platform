import type { PreviewGrant } from '../lib/preview-validation';
import { PLAYGROUND_LIMITS, type DiagnosticV1 } from './playground-contracts';

export type PlaygroundRunStatus = 'idle' | 'running' | 'ready' | 'error' | 'runtime-error';

export type PlaygroundEventLog = {
  name: string;
  payload: unknown;
  time: string;
};

export type PlaygroundState = {
  initialSource: string;
  draftSource: string;
  lastRunSource: string | null;
  pendingRunSource: string | null;
  lastRunRequestId: string | null;
  diagnostics: DiagnosticV1[];
  runStatus: PlaygroundRunStatus;
  activeRequestId: string | null;
  activeDiagnosticRequestId: string | null;
  runtimeError: { message: string; stack?: string } | null;
  previewGrant: PreviewGrant | null;
  frameMounted: boolean;
  hasRunSucceededOnce: boolean;
  events: PlaygroundEventLog[];
};

export type PlaygroundAction =
  | { type: 'SOURCE_CHANGED'; source: string }
  | { type: 'DIAGNOSTICS_REQUESTED'; requestId: string }
  | { type: 'DIAGNOSTICS_RECEIVED'; requestId: string; diagnostics: DiagnosticV1[] }
  | { type: 'RUN_STARTED'; requestId: string; source?: string }
  | { type: 'RUN_COMPILE_FAILED'; requestId: string; diagnostics: DiagnosticV1[] }
  | { type: 'RUN_SUCCEEDED'; requestId: string; diagnostics?: DiagnosticV1[] }
  | { type: 'RUNTIME_ERROR_RECEIVED'; requestId: string; message: string; stack?: string }
  | { type: 'FRAME_MOUNTED' }
  | { type: 'PREVIEW_GRANT_UPDATED'; grant: PreviewGrant | null }
  | { type: 'EVENT_RECEIVED'; event: PlaygroundEventLog }
  | { type: 'RESET_SOURCE' };

export function createInitialPlaygroundState(
  initialSource: string,
  previewGrant: PreviewGrant | null = null,
): PlaygroundState {
  return {
    initialSource,
    draftSource: initialSource,
    lastRunSource: null,
    pendingRunSource: null,
    lastRunRequestId: null,
    diagnostics: [],
    runStatus: 'idle',
    activeRequestId: null,
    activeDiagnosticRequestId: null,
    runtimeError: null,
    previewGrant,
    frameMounted: false,
    hasRunSucceededOnce: false,
    events: [],
  };
}

export function reducePlaygroundState(
  state: PlaygroundState,
  action: PlaygroundAction,
): PlaygroundState {
  switch (action.type) {
    case 'SOURCE_CHANGED':
      // Editing updates draftSource ONLY; lastRunSource and mounted preview never change until Run succeeds.
      return {
        ...state,
        draftSource: action.source,
      };

    case 'DIAGNOSTICS_REQUESTED':
      return {
        ...state,
        activeDiagnosticRequestId: action.requestId,
      };

    case 'DIAGNOSTICS_RECEIVED':
      if (state.activeDiagnosticRequestId !== action.requestId) {
        return state;
      }
      return {
        ...state,
        diagnostics: action.diagnostics.slice(0, PLAYGROUND_LIMITS.maxDiagnostics),
      };

    case 'RUN_STARTED':
      return {
        ...state,
        activeRequestId: action.requestId,
        pendingRunSource: action.source ?? state.draftSource,
        runStatus: 'running',
        runtimeError: null,
      };

    case 'RUN_COMPILE_FAILED':
      if (state.activeRequestId !== action.requestId) {
        return state;
      }
      // Compile failure preserves lastRunSource and previous successful preview state.
      return {
        ...state,
        runStatus: 'error',
        activeRequestId: null,
        pendingRunSource: null,
        diagnostics: action.diagnostics.slice(0, PLAYGROUND_LIMITS.maxDiagnostics),
      };

    case 'RUN_SUCCEEDED':
      if (state.activeRequestId !== action.requestId) {
        return state;
      }
      return {
        ...state,
        runStatus: 'ready',
        activeRequestId: null,
        lastRunRequestId: action.requestId,
        lastRunSource: state.pendingRunSource ?? state.draftSource,
        pendingRunSource: null,
        hasRunSucceededOnce: true,
        runtimeError: null,
        diagnostics: state.pendingRunSource !== state.draftSource
          ? state.diagnostics
          : (action.diagnostics ?? state.diagnostics.filter((item) => item.severity === 'warning')).slice(
            0,
            PLAYGROUND_LIMITS.maxDiagnostics,
          ),
      };

    case 'RUNTIME_ERROR_RECEIVED': {
      const expectedId = state.activeRequestId ?? state.lastRunRequestId;
      if (expectedId !== null && action.requestId !== expectedId) {
        return state;
      }
      return {
        ...state,
        runStatus: 'runtime-error',
        activeRequestId: state.activeRequestId === action.requestId ? null : state.activeRequestId,
        pendingRunSource: state.activeRequestId === action.requestId ? null : state.pendingRunSource,
        runtimeError: {
          message: action.message,
          ...(action.stack ? { stack: action.stack } : {}),
        },
      };
    }

    case 'FRAME_MOUNTED':
      return {
        ...state,
        frameMounted: true,
      };

    case 'PREVIEW_GRANT_UPDATED': {
      const sameUrl = state.previewGrant?.url === action.grant?.url;
      return {
        ...state,
        previewGrant: action.grant,
        frameMounted: sameUrl ? state.frameMounted : false,
      };
    }

    case 'EVENT_RECEIVED': {
      const next = [...state.events, action.event];
      return {
        ...state,
        events: next.length > PLAYGROUND_LIMITS.maxEventLogs
          ? next.slice(next.length - PLAYGROUND_LIMITS.maxEventLogs)
          : next,
      };
    }

    case 'RESET_SOURCE':
      return {
        ...state,
        draftSource: state.initialSource,
        runtimeError: null,
      };

    default:
      return state;
  }
}
