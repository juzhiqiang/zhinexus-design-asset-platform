import { describe, expect, it, vi } from 'vitest';
import {
  connectPreviewFrame,
  disposeProgram,
  resetProgram,
  runProgram,
  verifyHandshakeEvent,
  type FrameLike,
  type MessageEventLike,
  type MessageWindowLike,
} from '../../apps/gallery/app/playground/preview-bridge';
import { sanitizeRuntimeError } from '../../apps/gallery/app/playground/runner-frame';
import type { PreviewGrant } from '../../apps/gallery/app/lib/preview-validation';
import type { CompiledProgramV1 } from '../../apps/gallery/app/playground/playground-contracts';

const domainGrant: PreviewGrant = {
  url: 'https://r-rel-1.preview.example.test/bootstrap?grant=' + 'a'.repeat(43),
  variantReleaseId: 'rel-1',
  isolation: 'domain',
};

const ipPortGrant: PreviewGrant = {
  url: 'https://127.0.0.1:5443/bootstrap?grant=' + 'b'.repeat(43),
  variantReleaseId: 'rel-1',
  isolation: 'ip-port',
};

const sampleProgram: CompiledProgramV1 = {
  format: 'module-graph-v1',
  entry: 'App.tsx',
  modules: [{ id: 'App.tsx', code: 'export default function App() { return null; }' }],
};

function createFakeHostWindow() {
  const listeners = new Set<(event: MessageEventLike) => void>();
  const host: MessageWindowLike = {
    addEventListener(type, listener) {
      if (type === 'message') listeners.add(listener);
    },
    removeEventListener(type, listener) {
      if (type === 'message') listeners.delete(listener);
    },
  };
  return {
    host,
    dispatch(event: MessageEventLike) {
      for (const listener of listeners) listener(event);
    },
  };
}

function createFakeIframe() {
  const posted: Array<{ data: unknown; targetOrigin: string; transfer: unknown[] }> = [];
  const loadListeners = new Set<() => void>();
  const contentWindow = {
    postMessage(data: unknown, targetOrigin: string, transfer: unknown[] = []) {
      posted.push({ data, targetOrigin, transfer });
    },
  };
  const frame: FrameLike = {
    contentWindow,
    addEventListener(type, listener) {
      if (type === 'load') loadListeners.add(listener);
    },
    removeEventListener(type, listener) {
      if (type === 'load') loadListeners.delete(listener);
    },
  };
  return {
    frame,
    contentWindow,
    posted,
    triggerLoad() {
      for (const fn of loadListeners) fn();
    },
  };
}

describe('preview handshake security verification', () => {
  const fakeWindow = { id: 'expected-iframe-win' };
  const otherWindow = { id: 'attacker-win' };

  it('rejects wrong event.source, wrong origin, wrong nonce, and opaque null origin in domain mode', () => {
    expect(
      verifyHandshakeEvent(
        { source: otherWindow, origin: 'https://r-rel-1.preview.example.test', data: { type: 'juz-connect-ack', nonce: 'n1' } },
        { expectedWindow: fakeWindow, grant: domainGrant, expectedNonce: 'n1', alreadyConnected: false },
      ).ok,
    ).toBe(false);

    expect(
      verifyHandshakeEvent(
        { source: fakeWindow, origin: 'https://evil.preview.example.test', data: { type: 'juz-connect-ack', nonce: 'n1' } },
        { expectedWindow: fakeWindow, grant: domainGrant, expectedNonce: 'n1', alreadyConnected: false },
      ).ok,
    ).toBe(false);

    expect(
      verifyHandshakeEvent(
        { source: fakeWindow, origin: 'null', data: { type: 'juz-connect-ack', nonce: 'n1' } },
        { expectedWindow: fakeWindow, grant: domainGrant, expectedNonce: 'n1', alreadyConnected: false },
      ).ok,
    ).toBe(false);

    expect(
      verifyHandshakeEvent(
        { source: fakeWindow, origin: 'https://r-rel-1.preview.example.test', data: { type: 'juz-connect-ack', nonce: 'wrong-nonce' } },
        { expectedWindow: fakeWindow, grant: domainGrant, expectedNonce: 'n1', alreadyConnected: false },
      ).ok,
    ).toBe(false);
  });

  it('in ip-port mode, never trusts opaque null origin alone; requires exact source, exact nonce, and single connection', () => {
    // Opaque null origin with wrong source -> rejected
    expect(
      verifyHandshakeEvent(
        { source: otherWindow, origin: 'null', data: { type: 'juz-connect-ack', nonce: 'n1' } },
        { expectedWindow: fakeWindow, grant: ipPortGrant, expectedNonce: 'n1', alreadyConnected: false },
      ).ok,
    ).toBe(false);

    // Opaque null origin with wrong nonce -> rejected
    expect(
      verifyHandshakeEvent(
        { source: fakeWindow, origin: 'null', data: { type: 'juz-connect-ack', nonce: 'other' } },
        { expectedWindow: fakeWindow, grant: ipPortGrant, expectedNonce: 'n1', alreadyConnected: false },
      ).ok,
    ).toBe(false);

    // Already connected -> second connection rejected
    expect(
      verifyHandshakeEvent(
        { source: fakeWindow, origin: 'null', data: { type: 'juz-connect-ack', nonce: 'n1' } },
        { expectedWindow: fakeWindow, grant: ipPortGrant, expectedNonce: 'n1', alreadyConnected: true },
      ).ok,
    ).toBe(false);

    // Second port attached -> rejected
    expect(
      verifyHandshakeEvent(
        { source: fakeWindow, origin: 'null', data: { type: 'juz-connect-ack', nonce: 'n1' }, ports: [{}, {}] },
        { expectedWindow: fakeWindow, grant: ipPortGrant, expectedNonce: 'n1', alreadyConnected: false },
      ).ok,
    ).toBe(false);

    // Exact source + exact nonce + first connection -> accepted
    expect(
      verifyHandshakeEvent(
        { source: fakeWindow, origin: 'null', data: { type: 'juz-connect-ack', nonce: 'n1' } },
        { expectedWindow: fakeWindow, grant: ipPortGrant, expectedNonce: 'n1', alreadyConnected: false },
      ).ok,
    ).toBe(true);
  });
});

describe('connectPreviewFrame MessageChannel lifecycle', () => {
  it('connects once with a single MessagePort, validates incoming messages, and sends run/reset/dispose', async () => {
    const { host, dispatch } = createFakeHostWindow();
    const { frame, contentWindow, posted, triggerLoad } = createFakeIframe();
    const received: unknown[] = [];

    const bridge = connectPreviewFrame(
      frame,
      domainGrant,
      {
        onMessage: (msg) => received.push(msg),
      },
      { hostWindow: host, nonceGenerator: () => 'nonce-xyz' },
    );

    triggerLoad();
    expect(posted).toHaveLength(1);
    expect(posted[0]!.targetOrigin).toBe('https://r-rel-1.preview.example.test');
    expect(posted[0]!.data).toEqual({ type: 'juz-connect', nonce: 'nonce-xyz' });
    expect(posted[0]!.transfer).toHaveLength(1);

    // Triggering load again must NOT transfer a second port for the same connection instance
    triggerLoad();
    expect(posted).toHaveLength(1);

    const runnerPort = posted[0]!.transfer[0] as MessagePort;
    const runnerReceived: unknown[] = [];
    runnerPort.onmessage = (e) => runnerReceived.push(e.data);
    runnerPort.start();

    // Runner confirms handshake
    dispatch({
      source: contentWindow,
      origin: 'https://r-rel-1.preview.example.test',
      data: { type: 'juz-connect-ack', nonce: 'nonce-xyz' },
    });

    const port = await bridge.ready;

    // Runner sends valid and invalid messages
    runnerPort.postMessage({ type: 'mounted' });
    runnerPort.postMessage({ type: 'unknown-evil-type', extra: 123 });
    runnerPort.postMessage({ type: 'run-succeeded', requestId: 'req-1' });
    runnerPort.postMessage({ type: 'run-succeeded', requestId: 'req-1', injectedField: true });

    await vi.waitFor(() => {
      expect(received).toEqual([
        { type: 'mounted' },
        { type: 'run-succeeded', requestId: 'req-1' },
      ]);
    });

    runProgram(port, { requestId: 'req-2', program: sampleProgram, sourceSha256: 'a'.repeat(64) });
    resetProgram(port);
    disposeProgram(port);

    await vi.waitFor(() => {
      expect(runnerReceived).toEqual([
        { type: 'run', requestId: 'req-2', program: sampleProgram, sourceSha256: 'a'.repeat(64) },
        { type: 'reset' },
        { type: 'dispose' },
      ]);
    });

    bridge.disconnect();
    runnerPort.close();
  });
});

describe('runtime error sanitization', () => {
  it('strips Bearer tokens, cookies, and grant tokens from runtime error messages and stacks', () => {
    const cleaned = sanitizeRuntimeError(
      'Failed with Bearer eyJhbGciOiJIUzI1NiJ9.secret.sig and ?grant=' + 'x'.repeat(43),
      'Error\n  at Authorization: Bearer supersecret\n  at Cookie: sid=12345',
    );
    expect(cleaned.message).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(cleaned.message).not.toContain('x'.repeat(43));
    expect(cleaned.stack).not.toContain('supersecret');
    expect(cleaned.stack).not.toContain('sid=12345');
  });
});
