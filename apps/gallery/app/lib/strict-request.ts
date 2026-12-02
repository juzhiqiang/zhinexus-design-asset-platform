export type PendingRequestSlot<T> = {
  key: string;
  controller: AbortController;
  promise: Promise<T>;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
};

/**
 * React 19 StrictMode (next dev) synchronously runs mount -> cleanup -> remount on the
 * same component fiber while preserving refs. Aborting immediately in cleanup causes
 * spurious net::ERR_ABORTED failures and duplicate non-idempotent POST /v1/preview-grants.
 * Deferring the abort by one macrotask lets StrictMode's synchronous remount reuse the
 * in-flight request, while real unmounts or key changes still abort cleanly.
 */
export function runStrictModeSafeEffect<T>(
  slotRef: { current: PendingRequestSlot<T> | null },
  key: string,
  start: (signal: AbortSignal) => Promise<T>,
  onResolve: (value: T) => void,
  onReject?: (error: unknown) => void,
  onController?: (controller: AbortController) => void,
): () => void {
  let cancelled = false;
  let active = slotRef.current;

  if (active && active.key === key && !active.controller.signal.aborted) {
    if (active.cleanupTimer !== null) {
      clearTimeout(active.cleanupTimer);
      active.cleanupTimer = null;
    }
  } else {
    if (active) {
      if (active.cleanupTimer !== null) {
        clearTimeout(active.cleanupTimer);
      }
      active.controller.abort();
      slotRef.current = null;
    }
    const controller = new AbortController();
    const promise = start(controller.signal);
    const entry: PendingRequestSlot<T> = { key, controller, promise, cleanupTimer: null };
    slotRef.current = entry;
    void promise.then(
      () => {
        if (slotRef.current === entry) slotRef.current = null;
      },
      () => {
        if (slotRef.current === entry) slotRef.current = null;
      },
    );
    active = entry;
  }

  onController?.(active.controller);

  active.promise.then(
    (value) => {
      if (!cancelled) onResolve(value);
    },
    (error) => {
      if (!cancelled) onReject?.(error);
    },
  );

  const bound = active;
  return () => {
    cancelled = true;
    if (bound.cleanupTimer !== null) clearTimeout(bound.cleanupTimer);
    bound.cleanupTimer = setTimeout(() => {
      bound.cleanupTimer = null;
      bound.controller.abort();
      if (slotRef.current === bound) slotRef.current = null;
    }, 0);
  };
}
