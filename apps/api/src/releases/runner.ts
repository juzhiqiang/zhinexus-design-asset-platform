import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Database } from '../db/database.js';
import { ArtifactStore } from '../storage/artifact-store.js';
import { environmentOptions } from '../platform.js';
import { RegistryClient } from './registry-client.js';
import { ReleaseWorker } from './worker.js';

export type WorkerLoopTarget = {
  runOnce(jobId?: string): Promise<boolean>;
  tags: { runOnce(): Promise<boolean> };
  events: { emit(event: { event: 'WORKER_UNAVAILABLE' }): void };
};

export type WorkerLoopOptions = {
  once?: boolean;
  jobId?: string;
  idleDelayMs?: number;
  maxErrorDelayMs?: number;
  signal?: AbortSignal;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

async function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return;
  try {
    await delay(ms, undefined, signal ? { signal } : undefined);
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) return;
    throw error;
  }
}

/**
 * Drains backlogged release jobs and tag reconciliations immediately without idle sleeps,
 * backs off exponentially on repeated infrastructure errors, and exits promptly on abort.
 */
export async function runWorkerLoop(worker: WorkerLoopTarget, options: WorkerLoopOptions = {}): Promise<void> {
  const once = options.once ?? false;
  const idleDelayMs = options.idleDelayMs ?? 1000;
  const maxErrorDelayMs = options.maxErrorDelayMs ?? 10_000;
  const signal = options.signal;
  const sleep = options.sleep ?? abortableSleep;
  let consecutiveErrors = 0;

  while (!signal?.aborted) {
    let worked = false;
    try {
      const workedJob = await worker.runOnce(options.jobId);
      const workedTag = await worker.tags.runOnce();
      worked = workedJob || workedTag;
      consecutiveErrors = 0;
    } catch {
      worker.events.emit({ event: 'WORKER_UNAVAILABLE' });
      if (once) throw new Error('Worker iteration failed');
      if (signal?.aborted) break;
      consecutiveErrors += 1;
      const backoffMs = Math.min(maxErrorDelayMs, idleDelayMs * 2 ** (consecutiveErrors - 1));
      await sleep(backoffMs, signal);
      continue;
    }
    if (once || signal?.aborted) break;
    if (!worked) await sleep(idleDelayMs, signal);
  }
}

export async function runWorker(once = false, jobId?: string): Promise<void> {
  const options = environmentOptions();
  const registryToken = process.env.PLATFORM_REGISTRY_TOKEN
    || (process.env.PLATFORM_REGISTRY_TOKEN_FILE ? readFileSync(process.env.PLATFORM_REGISTRY_TOKEN_FILE, 'utf8').trim() : '');
  if (!options.databaseUrl || !options.storage || !process.env.PLATFORM_REGISTRY_ORIGIN || !registryToken) throw new Error('Worker configuration is incomplete');
  const registry = new RegistryClient({ origin: process.env.PLATFORM_REGISTRY_ORIGIN, token: registryToken });
  const store = new ArtifactStore(options.storage); const db = new Database(options.databaseUrl);
  const worker = new ReleaseWorker(db, store, registry);
  const controller = new AbortController();
  const stop = () => { controller.abort(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
  try {
    // Migrations are an explicit deployment operation; never silently run DDL here.
    await runWorkerLoop(worker, { once, jobId, signal: controller.signal });
  } finally { process.off('SIGTERM', stop); process.off('SIGINT', stop); store.close(); await db.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runWorker(process.argv.includes('--once'), process.env.PLATFORM_WORKER_JOB_ID).catch(() => { console.error('Release worker failed; inspect configuration and persisted job status'); process.exitCode = 1; });
}
