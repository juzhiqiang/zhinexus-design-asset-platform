'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import { companyLoginUrl } from '../lib/auth';
import { runStrictModeSafeEffect, type PendingRequestSlot } from '../lib/strict-request';
import { CodeEditor, type CodeEditorHandle } from './CodeEditor';
import { createPlaygroundCompilerClient, type PlaygroundCompilerClient } from './compiler-client';
import {
  loadPlaygroundAsset,
  type PlaygroundLoadedAsset,
  type PlaygroundLoadResult,
} from './playground-client';
import type { CodePlaygroundFromFrameV1 } from './playground-contracts';
import {
  createInitialPlaygroundState,
  reducePlaygroundState,
  type PlaygroundState,
} from './playground-state';
import {
  connectPreviewFrame,
  resetProgram,
  runProgram,
  type PreviewBridgeConnection,
} from './preview-bridge';
import { getRunnerSandboxAttribute, sanitizeRuntimeError } from './runner-frame';
import './playground.css';

function runStatusLabel(status: PlaygroundState['runStatus'], frameMounted: boolean): string {
  switch (status) {
    case 'running':
      return '运行中…';
    case 'ready':
      return '已运行';
    case 'error':
      return '编译失败（已保留上次预览）';
    case 'runtime-error':
      return '运行时异常';
    default:
      return frameMounted ? '已就绪 · 点击运行同步预览' : '等待预览沙箱就绪…';
  }
}

function PlaygroundWorkspace({ asset }: { asset: PlaygroundLoadedAsset }) {
  const [state, dispatch] = useReducer(
    reducePlaygroundState,
    asset,
    (loaded) => createInitialPlaygroundState(loaded.initialSource, loaded.previewGrant),
  );
  const [copyStatus, setCopyStatus] = useState<{ text: string; visible: boolean }>({ text: '', visible: false });
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAnnouncementRef = useRef('');
  const editorRef = useRef<CodeEditorHandle | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const compilerRef = useRef<PlaygroundCompilerClient | null>(null);
  const bridgeRef = useRef<PreviewBridgeConnection | null>(null);
  const seqRef = useRef(0);
  const activeRunIdRef = useRef<string | null>(null);
  const initialRunStartedRef = useRef(false);
  const draftSourceRef = useRef(state.draftSource);
  draftSourceRef.current = state.draftSource;

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  useEffect(() => {
    const client = createPlaygroundCompilerClient();
    compilerRef.current = client;
    return () => {
      client.dispose();
      compilerRef.current = null;
    };
  }, []);

  const handleFrameMessage = useCallback((message: CodePlaygroundFromFrameV1) => {
    switch (message.type) {
      case 'mounted':
        dispatch({ type: 'FRAME_MOUNTED' });
        break;
      case 'diagnostics':
        dispatch({ type: 'DIAGNOSTICS_RECEIVED', requestId: message.requestId, diagnostics: message.diagnostics });
        break;
      case 'run-started':
        break;
      case 'run-succeeded':
        dispatch({ type: 'RUN_SUCCEEDED', requestId: message.requestId });
        break;
      case 'compile-error':
        dispatch({ type: 'RUN_COMPILE_FAILED', requestId: message.requestId, diagnostics: message.diagnostics });
        break;
      case 'runtime-error': {
        const clean = sanitizeRuntimeError(message.message, message.stack);
        dispatch({
          type: 'RUNTIME_ERROR_RECEIVED',
          requestId: message.requestId,
          message: clean.message,
          stack: clean.stack,
        });
        break;
      }
      case 'event':
        dispatch({
          type: 'EVENT_RECEIVED',
          event: { name: message.name, payload: message.payload, time: message.time },
        });
        break;
    }
  }, []);

  useEffect(() => {
    const frame = iframeRef.current;
    const grant = state.previewGrant;
    if (!frame || !grant) return;

    const connection = connectPreviewFrame(frame, grant, {
      onMessage: handleFrameMessage,
    });
    // Suppress unhandled rejection when disconnecting before handshake completes
    void connection.ready.catch(() => undefined);
    bridgeRef.current = connection;

    return () => {
      connection.disconnect();
      if (bridgeRef.current === connection) {
        bridgeRef.current = null;
      }
    };
  }, [handleFrameMessage, state.previewGrant]);

  // Short debounced diagnosis on draft edits; NEVER mounts or updates preview iframe.
  useEffect(() => {
    const timer = setTimeout(() => {
      const client = compilerRef.current;
      if (!client) return;
      const requestId = `diag-${++seqRef.current}`;
      dispatch({ type: 'DIAGNOSTICS_REQUESTED', requestId });
      void client.diagnose({
        requestId,
        language: asset.descriptor.language,
        fileName: asset.descriptor.fileName,
        source: state.draftSource,
        allowedImports: asset.descriptor.allowedImports,
      }).then((res) => {
        if (!res.stale) {
          dispatch({ type: 'DIAGNOSTICS_RECEIVED', requestId: res.requestId, diagnostics: res.diagnostics });
        }
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [asset.descriptor.allowedImports, asset.descriptor.fileName, asset.descriptor.language, state.draftSource]);

  const runSource = useCallback((sourceToCompile: string) => {
    const client = compilerRef.current;
    if (!client) return;
    const requestId = `run-${++seqRef.current}`;
    activeRunIdRef.current = requestId;
    dispatch({ type: 'RUN_STARTED', requestId, source: sourceToCompile });

    void client.compile({
      requestId,
      language: asset.descriptor.language,
      fileName: asset.descriptor.fileName,
      source: sourceToCompile,
      allowedImports: asset.descriptor.allowedImports,
    }).then(async (res) => {
      if (res.stale || activeRunIdRef.current !== res.requestId) return;
      if (!res.ok) {
        dispatch({ type: 'RUN_COMPILE_FAILED', requestId: res.requestId, diagnostics: res.diagnostics });
        return;
      }

      const bridge = bridgeRef.current;
      if (!bridge) {
        dispatch({
          type: 'RUNTIME_ERROR_RECEIVED',
          requestId: res.requestId,
          message: '预览沙箱尚未连接，请确认预览授权后重试。',
        });
        return;
      }

      try {
        const port = bridge.getPort() ?? await bridge.ready;
        if (activeRunIdRef.current !== res.requestId) return;
        runProgram(port, {
          requestId: res.requestId,
          program: res.program,
          sourceSha256: res.sourceSha256,
        });
      } catch {
        if (activeRunIdRef.current !== res.requestId) return;
        dispatch({
          type: 'RUNTIME_ERROR_RECEIVED',
          requestId: res.requestId,
          message: '与预览沙箱建立通信失败，请刷新页面后重试。',
        });
      }
    });
  }, [asset.descriptor.allowedImports, asset.descriptor.fileName, asset.descriptor.language]);

  const handleRun = useCallback(() => {
    initialRunStartedRef.current = true;
    runSource(draftSourceRef.current);
  }, [runSource]);

  useEffect(() => {
    if (!state.frameMounted || initialRunStartedRef.current) return;
    initialRunStartedRef.current = true;
    // Loading-time edits stay in the draft until the user explicitly runs them.
    runSource(asset.initialSource);
  }, [asset.initialSource, runSource, state.frameMounted]);

  const announceCopy = useCallback((ok: boolean) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    let msg = ok ? '已复制完整代码' : '复制失败，请手动复制';
    if (msg === lastAnnouncementRef.current) msg += '\u00A0';
    lastAnnouncementRef.current = msg;
    setCopyStatus({ text: msg, visible: true });
    copyTimerRef.current = setTimeout(() => {
      setCopyStatus({ text: '', visible: false });
    }, 2200);
  }, []);

  const handleCopy = useCallback(async () => {
    // Copies only the user's single-file source with real @company/* imports, never Playground bridge code.
    try {
      await navigator.clipboard.writeText(state.draftSource);
      announceCopy(true);
    } catch {
      announceCopy(false);
    }
  }, [announceCopy, state.draftSource]);

  const handleReset = useCallback(() => {
    dispatch({ type: 'RESET_SOURCE' });
    const port = bridgeRef.current?.getPort();
    if (port) {
      resetProgram(port);
    }
  }, []);

  const isDirty = state.lastRunSource !== null
    ? state.draftSource !== state.lastRunSource
    : state.draftSource !== state.initialSource;

  const sandbox = getRunnerSandboxAttribute(state.previewGrant);
  const errorCount = state.diagnostics.filter((item) => item.severity === 'error').length;

  return (
    <div className="pg-shell" data-testid="playground-workspace">
      <header className="pg-topbar">
        <div className="pg-identity">
          <Link href="/components" className="pg-brand-link">
            <span aria-hidden="true">←</span>
            <span>组件画廊</span>
          </Link>
          <h1 className="pg-title">{asset.chineseName} · 在线调试</h1>
          <span className={`pg-badge ${asset.framework === 'react' ? 'pg-badge--react' : ''}`}>
            {asset.frameworkName}
          </span>
          <span className="pg-pkg">{asset.packageName}@{asset.packageVersion}</span>
        </div>

        <div className="pg-actions" role="toolbar" aria-label="在线调试操作">
          <button
            type="button"
            className="pg-btn"
            onClick={handleReset}
            data-testid="playground-reset-btn"
          >
            重置
          </button>

          <span className="pg-copy-wrap">
            <button
              type="button"
              className="pg-btn"
              onClick={() => void handleCopy()}
              data-testid="playground-copy-btn"
            >
              复制代码
            </button>
            <span className="pg-copy-tip" role="status" data-visible={copyStatus.visible}>
              {copyStatus.text}
            </span>
          </span>

          <button
            type="button"
            className="pg-btn pg-btn--primary"
            onClick={handleRun}
            data-testid="playground-run-btn"
          >
            {state.runStatus === 'running' ? '运行中…' : '运行'}
          </button>
        </div>
      </header>

      <main className="pg-workspace">
        <section className="pg-pane pg-pane--editor" aria-label="代码编辑区">
          <div className="pg-pane-head">
            <span className="pg-file-pill" data-testid="playground-filename">{asset.descriptor.fileName}</span>
            <span className="pg-dirty-tag" data-testid="playground-dirty-indicator">
              {isDirty ? '草稿未运行 · 点击“运行”更新预览' : '草稿与预览一致'}
            </span>
          </div>

          <CodeEditor
            ref={editorRef}
            value={state.draftSource}
            language={asset.descriptor.language}
            fileName={asset.descriptor.fileName}
            diagnostics={state.diagnostics}
            onChange={(next) => dispatch({ type: 'SOURCE_CHANGED', source: next })}
            onRunShortcut={handleRun}
          />

          <section className="pg-bottom-panel" aria-label="代码诊断列表" data-testid="playground-diagnostics">
            <div className="pg-panel-head">
              <span>诊断列表 ({state.diagnostics.length})</span>
              <span role="status" aria-live="polite" data-testid="playground-diag-summary">
                {errorCount > 0 ? `${errorCount} 个错误` : '无语法或模块错误'}
              </span>
            </div>
            <div className="pg-panel-body">
              {state.diagnostics.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--gallery-text-faint)' }}>输入代码时将实时检查语法与允许导入列表。</p>
              ) : (
                <ul className="pg-diag-list">
                  {state.diagnostics.map((diag, idx) => (
                    <li key={`${diag.code}-${diag.start.line}-${diag.start.column}-${idx}`}>
                      <button
                        type="button"
                        className="pg-diag-item"
                        onClick={() => editorRef.current?.focusLocation(diag.start.line, diag.start.column)}
                      >
                        <span className={`pg-diag-sev pg-diag-sev--${diag.severity}`}>
                          {diag.severity === 'error' ? '错误' : '警告'}
                        </span>
                        <span className="pg-diag-loc">
                          {diag.fileName}:{diag.start.line}:{diag.start.column}
                        </span>
                        <span className="pg-diag-msg">{diag.message}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </section>

        <section className="pg-pane pg-pane--preview" aria-label="隔离沙箱预览区">
          <div className="pg-pane-head">
            <span>沙箱预览（sandbox {sandbox}）</span>
            <span className="pg-status-pill" data-status={state.runStatus} role="status" data-testid="playground-run-status">
              {runStatusLabel(state.runStatus, state.frameMounted)}
            </span>
          </div>

          <div className="pg-preview-stage">
            {state.previewGrant ? (
              <iframe
                ref={iframeRef}
                key={state.previewGrant.url}
                src={state.previewGrant.url}
                className="pg-preview-iframe"
                sandbox={sandbox}
                referrerPolicy="no-referrer"
                title={`${asset.chineseName} (${asset.frameworkName}) 在线调试沙箱`}
                data-testid="playground-preview-iframe"
              />
            ) : (
              <div className="pg-preview-placeholder" role="status">
                暂时无法获取在线调试预览授权，请刷新页面或确认预览网关运行正常。
              </div>
            )}

            {state.runtimeError && (
              <div className="pg-runtime-banner" role="alert" data-testid="playground-runtime-error">
                <strong>运行时异常：</strong>
                <span>{state.runtimeError.message}</span>
                {state.runtimeError.stack && <pre>{state.runtimeError.stack}</pre>}
              </div>
            )}
          </div>

          <section className="pg-bottom-panel" aria-label="运行状态与事件日志" data-testid="playground-events">
            <div className="pg-panel-head">
              <span>运行状态与事件日志</span>
              <span data-testid="playground-last-run-badge">
                {state.hasRunSucceededOnce ? '已有成功运行快照' : '尚未运行'}
              </span>
            </div>
            <div className="pg-panel-body">
              {state.events.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--gallery-text-faint)' }}>组件交互事件与运行日志将显示在此处。</p>
              ) : (
                <ul className="pg-event-list">
                  {state.events.map((evt, idx) => (
                    <li key={`${evt.time}-${evt.name}-${idx}`} className="pg-event-row">
                      <span>{evt.time}</span>
                      <strong>{evt.name}</strong>
                      <span>{JSON.stringify(evt.payload)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </section>
      </main>
    </div>
  );
}

export function PlaygroundViewer({ variantReleaseId }: { variantReleaseId: string }) {
  const [result, setResult] = useState<PlaygroundLoadResult | null>(null);
  const [browserSupported, setBrowserSupported] = useState(true);
  const [reloadRevision, setReloadRevision] = useState(0);
  const pendingRef = useRef<PendingRequestSlot<PlaygroundLoadResult> | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && (typeof window.Worker === 'undefined' || typeof window.MessageChannel === 'undefined')) {
      setBrowserSupported(false);
      return;
    }
    setResult(null);
    return runStrictModeSafeEffect(
      pendingRef,
      `${variantReleaseId}\0${reloadRevision}`,
      (signal) => loadPlaygroundAsset(variantReleaseId, signal),
      (loaded) => setResult(loaded),
      () => setResult({ status: 'error', message: '加载在线调试失败，请重试。' }),
    );
  }, [variantReleaseId, reloadRevision]);

  if (!browserSupported) {
    return (
      <main className="pg-shell">
        <section className="pg-state-card" role="alert" data-testid="playground-browser-unsupported">
          <h1>当前浏览器不支持在线调试</h1>
          <p>在线调试依赖浏览器 Web Worker 与 MessageChannel 能力，不会退化为服务端执行。</p>
          <Link href="/components" className="pg-btn">返回组件画廊</Link>
        </section>
      </main>
    );
  }

  if (result === null) {
    return (
      <main className="pg-shell">
        <section className="pg-state-card" role="status" data-testid="playground-loading">
          <h1>正在校验授权并加载在线调试材料…</h1>
          <p>直接打开或刷新页面均会重新核验访问权限与冻结发布摘要。</p>
        </section>
      </main>
    );
  }

  if (result.status === 'unauthenticated') {
    return (
      <main className="pg-shell">
        <section className="pg-state-card" data-testid="playground-unauthenticated">
          <h1>登录后访问受保护组件的在线调试</h1>
          <p>该组件版本属于受保护资产，请使用公司账号登录后重试。</p>
          <a href={companyLoginUrl} className="pg-btn pg-btn--primary">使用公司账号登录</a>
        </section>
      </main>
    );
  }

  if (result.status === 'forbidden' || result.status === 'not_found') {
    return (
      <main className="pg-shell">
        <section className="pg-state-card" role="alert" data-testid={`playground-${result.status}`}>
          <h1>{result.status === 'forbidden' ? '无权访问该组件版本' : '未找到该组件版本'}</h1>
          <p>目标发布版本不存在、无读取权限或授权已撤销。</p>
          <Link href="/components" className="pg-btn">返回组件画廊</Link>
        </section>
      </main>
    );
  }

  if (result.status === 'unsupported') {
    return (
      <main className="pg-shell">
        <section className="pg-state-card" role="status" data-testid="playground-unsupported">
          <h1>当前版本暂不支持在线调试</h1>
          <p>{result.reason}</p>
          <Link href="/components" className="pg-btn">返回组件画廊</Link>
        </section>
      </main>
    );
  }

  if (result.status === 'error') {
    return (
      <main className="pg-shell">
        <section className="pg-state-card" role="alert" data-testid="playground-error">
          <h1>加载在线调试失败</h1>
          <p>{result.message}</p>
          <button type="button" className="pg-btn pg-btn--primary" onClick={() => setReloadRevision((rev) => rev + 1)}>
            重新加载
          </button>
        </section>
      </main>
    );
  }

  return <PlaygroundWorkspace asset={result.asset} />;
}
