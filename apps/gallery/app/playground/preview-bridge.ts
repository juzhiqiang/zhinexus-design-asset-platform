import type { PreviewGrant } from '../lib/preview-validation';
import {
  validateFromFrameMessage,
  type CodePlaygroundFromFrameV1,
  type CodePlaygroundToFrameV1,
  type CompiledProgramV1,
} from './playground-contracts';

export type FrameWindowLike = {
  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
};

export type FrameLike = {
  readonly contentWindow: FrameWindowLike | null;
  addEventListener(type: 'load', listener: () => void): void;
  removeEventListener(type: 'load', listener: () => void): void;
};

export type MessageWindowLike = {
  addEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
};

export type MessageEventLike = {
  source: unknown;
  origin: string;
  data: unknown;
  ports?: readonly unknown[];
};

type BrowserOrigin = {
  opaque: boolean;
  isSameOrigin(other: unknown): boolean;
};

type GlobalWithOrigin = typeof globalThis & {
  Origin?: {
    new (): BrowserOrigin;
    from(value: unknown): BrowserOrigin;
  };
};

function extractBrowserOrigin(candidate: unknown): BrowserOrigin | null {
  const g = globalThis as GlobalWithOrigin;
  if (!g.Origin || typeof g.Origin.from !== 'function') return null;
  try {
    return g.Origin.from(candidate);
  } catch {
    if (candidate && typeof candidate === 'object' && 'origin' in candidate && typeof (candidate as { origin: unknown }).origin === 'string') {
      try {
        return g.Origin.from((candidate as { origin: string }).origin);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function isSameTupleOrigin(event: MessageEventLike, trustedHref: string): boolean {
  try {
    const g = globalThis as GlobalWithOrigin;
    if (g.Origin && typeof g.Origin.from === 'function') {
      const sender = extractBrowserOrigin(event);
      const trusted = g.Origin.from(trustedHref);
      if (!sender || sender.opaque || trusted.opaque) return false;
      return sender.isSameOrigin(trusted);
    }
    if (!event.origin || event.origin === 'null') return false;
    const senderUrl = new URL(event.origin);
    const trustedUrl = new URL(trustedHref);
    return senderUrl.origin !== 'null' && senderUrl.origin === trustedUrl.origin;
  } catch {
    return false;
  }
}

export type HandshakeVerifyOptions = {
  expectedWindow: unknown;
  grant: PreviewGrant;
  expectedNonce: string;
  alreadyConnected: boolean;
  pinnedOpaqueOrigin?: BrowserOrigin | null;
};

export type HandshakeVerifyResult =
  | { ok: true; kind: 'ready' | 'connect-ack'; opaqueOrigin?: BrowserOrigin | null }
  | { ok: false; reason: string };

/**
 * 严格校验来自预览 iframe 的握手消息：
 * - 始终要求 event.source === expectedWindow（当前 iframe WindowProxy）
 * - 严禁凭 event.origin === 'null' 单独放行
 * - domain 模式必须严格匹配 grant.url 的 tuple origin（支持 Origin API + URL 回退）
 * - ip-port 模式结合 WindowProxy、一次性 nonce、单端口约束及 Origin API 不透明源锁定
 */
export function verifyHandshakeEvent(
  event: MessageEventLike,
  options: HandshakeVerifyOptions,
): HandshakeVerifyResult {
  if (!options.expectedWindow || event.source !== options.expectedWindow) {
    return { ok: false, reason: 'unexpected-source' };
  }
  if (options.alreadyConnected) {
    return { ok: false, reason: 'already-connected' };
  }
  if (Array.isArray(event.ports) && event.ports.length > 0) {
    // Parent owns MessageChannel creation; handshake messages from iframe must never attach extra ports.
    return { ok: false, reason: 'unexpected-ports' };
  }
  if (!event.data || typeof event.data !== 'object' || Array.isArray(event.data)) {
    return { ok: false, reason: 'invalid-payload' };
  }

  const record = event.data as Record<string, unknown>;
  const type = record.type;
  if (type !== 'juz-ready' && type !== 'juz-connect-ack') {
    return { ok: false, reason: 'unexpected-type' };
  }

  let opaqueOrigin: BrowserOrigin | null = options.pinnedOpaqueOrigin ?? null;
  if (options.grant.isolation === 'domain') {
    if (!isSameTupleOrigin(event, options.grant.url)) {
      return { ok: false, reason: 'origin-mismatch' };
    }
  } else {
    // IP-port opaque sandbox mode: never trust event.origin === 'null' alone;
    // when browser Origin API is available, pin the actual underlying opaque origin.
    const extracted = extractBrowserOrigin(event);
    if (extracted) {
      if (opaqueOrigin && !extracted.isSameOrigin(opaqueOrigin)) {
        return { ok: false, reason: 'opaque-origin-mismatch' };
      }
      opaqueOrigin = extracted;
    } else if (event.origin !== 'null' && !isSameTupleOrigin(event, options.grant.url)) {
      return { ok: false, reason: 'origin-mismatch' };
    }
  }

  if (type === 'juz-connect-ack') {
    if (typeof record.nonce !== 'string' || record.nonce !== options.expectedNonce) {
      return { ok: false, reason: 'nonce-mismatch' };
    }
    return { ok: true, kind: 'connect-ack', opaqueOrigin };
  }

  // juz-ready signals the runner is listening for juz-connect (must not carry unexpected fields)
  if (Object.keys(record).some((k) => k !== 'type')) {
    return { ok: false, reason: 'extra-fields' };
  }
  return { ok: true, kind: 'ready', opaqueOrigin };
}

function generateConnectNonce(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
}

export type PreviewBridgeHandlers = {
  onMessage: (message: CodePlaygroundFromFrameV1) => void;
};

export type PreviewBridgeConnection = {
  readonly ready: Promise<MessagePort>;
  readonly nonce: string;
  getPort(): MessagePort | null;
  disconnect(): void;
};

export function connectPreviewFrame(
  frame: FrameLike,
  grant: PreviewGrant,
  handlers: PreviewBridgeHandlers,
  options: {
    hostWindow?: MessageWindowLike;
    nonceGenerator?: () => string;
  } = {},
): PreviewBridgeConnection {
  const hostWindow: MessageWindowLike = options.hostWindow ?? (window as unknown as MessageWindowLike);
  const nonce = (options.nonceGenerator ?? generateConnectNonce)();
  const targetOrigin = grant.isolation === 'domain' ? new URL(grant.url).origin : '*';

  let channel: MessageChannel | null = null;
  let portTransferred = false;
  let connected = false;
  let disposed = false;
  let pinnedOpaqueOrigin: BrowserOrigin | null = null;
  let resolveReady!: (port: MessagePort) => void;
  let rejectReady!: (err: Error) => void;

  const ready = new Promise<MessagePort>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  function sendConnectOnce() {
    if (disposed || portTransferred) return;
    const win = frame.contentWindow;
    if (!win) return;
    portTransferred = true;
    channel = new MessageChannel();
    const localPort = channel.port1;
    localPort.onmessage = (msgEvent) => {
      if (disposed) return;
      const validated = validateFromFrameMessage(msgEvent.data);
      if (!validated) return;
      if (!connected) {
        connected = true;
        resolveReady(localPort);
      }
      handlers.onMessage(validated);
    };
    localPort.start();
    win.postMessage({ type: 'juz-connect', nonce }, targetOrigin, [channel.port2]);
  }

  const onWindowMessage = (event: MessageEventLike) => {
    if (disposed) return;
    const verification = verifyHandshakeEvent(event, {
      expectedWindow: frame.contentWindow,
      grant,
      expectedNonce: nonce,
      alreadyConnected: connected,
      pinnedOpaqueOrigin,
    });
    if (!verification.ok) return;
    pinnedOpaqueOrigin = verification.opaqueOrigin ?? pinnedOpaqueOrigin;

    if (verification.kind === 'ready') {
      sendConnectOnce();
      return;
    }

    if (verification.kind === 'connect-ack' && portTransferred && channel) {
      connected = true;
      resolveReady(channel.port1);
    }
  };

  const onFrameLoad = () => {
    sendConnectOnce();
  };

  hostWindow.addEventListener('message', onWindowMessage);
  frame.addEventListener('load', onFrameLoad);

  return {
    ready,
    nonce,
    getPort() {
      return connected && channel ? channel.port1 : null;
    },
    disconnect() {
      if (disposed) return;
      disposed = true;
      hostWindow.removeEventListener('message', onWindowMessage);
      frame.removeEventListener('load', onFrameLoad);
      if (channel) {
        try {
          if (connected) {
            disposeProgram(channel.port1);
          }
        } catch {
          // Ignore closed port errors during teardown.
        }
        channel.port1.onmessage = null;
        channel.port1.close();
        channel = null;
      }
      if (!connected) {
        rejectReady(new Error('Preview bridge disconnected before handshake completed'));
      }
    },
  };
}

export function runProgram(
  port: MessagePort,
  request: { requestId: string; program: CompiledProgramV1; sourceSha256: string },
): void {
  const message: CodePlaygroundToFrameV1 = {
    type: 'run',
    requestId: request.requestId,
    program: request.program,
    sourceSha256: request.sourceSha256,
  };
  port.postMessage(message);
}

export function resetProgram(port: MessagePort): void {
  const message: CodePlaygroundToFrameV1 = { type: 'reset' };
  port.postMessage(message);
}

export function disposeProgram(port: MessagePort): void {
  const message: CodePlaygroundToFrameV1 = { type: 'dispose' };
  port.postMessage(message);
}
