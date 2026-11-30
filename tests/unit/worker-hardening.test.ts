import { describe, expect, it, vi } from 'vitest';
import { runWorkerLoop } from '../../apps/api/dist/releases/runner.js';
import { IdentityWorker } from '../../apps/api/dist/identity/worker.js';
import { Database } from '../../apps/api/dist/db/database.js';
import { environmentOptions, Platform } from '../../apps/api/dist/platform.js';

describe('ReleaseWorker loop drain, backoff, and immediate abort', () => {
  it('drains queued jobs and tags immediately without sleeping, and sleeps only when idle', async () => {
    const controller = new AbortController();
    const sleeps: number[] = [];
    const jobResults = [true, true, false, false];
    const tagResults = [false, false, true, false];
    let step = 0;

    const worker = {
      runOnce: vi.fn(async () => jobResults[step] ?? false),
      tags: { runOnce: vi.fn(async () => tagResults[step++] ?? false) },
      events: { emit: vi.fn() },
    };

    await runWorkerLoop(worker, {
      idleDelayMs: 500,
      signal: controller.signal,
      sleep: async (ms: number) => {
        sleeps.push(ms);
        controller.abort();
      },
    });

    // Steps 0, 1 (jobs) and 2 (tags) drained with zero sleep; step 3 idle triggered single sleep.
    expect(worker.runOnce).toHaveBeenCalledTimes(4);
    expect(worker.tags.runOnce).toHaveBeenCalledTimes(4);
    expect(sleeps).toEqual([500]);
  });

  it('backs off exponentially on consecutive failures and resets after recovery', async () => {
    const controller = new AbortController();
    const sleeps: number[] = [];
    let attempt = 0;

    const worker = {
      runOnce: vi.fn(async () => {
        attempt += 1;
        if (attempt <= 4) throw new Error('db down');
        return false;
      }),
      tags: { runOnce: vi.fn(async () => false) },
      events: { emit: vi.fn() },
    };

    await runWorkerLoop(worker, {
      idleDelayMs: 100,
      maxErrorDelayMs: 400,
      signal: controller.signal,
      sleep: async (ms: number) => {
        sleeps.push(ms);
        if (sleeps.length >= 5) controller.abort();
      },
    });

    expect(sleeps).toEqual([100, 200, 400, 400, 100]);
    expect(worker.events.emit).toHaveBeenCalledTimes(4);
  });

  it('throws in once mode when iteration fails', async () => {
    const worker = {
      runOnce: vi.fn(async () => { throw new Error('boom'); }),
      tags: { runOnce: vi.fn(async () => false) },
      events: { emit: vi.fn() },
    };

    await expect(runWorkerLoop(worker, { once: true })).rejects.toThrow('Worker iteration failed');
    expect(worker.events.emit).toHaveBeenCalledWith({ event: 'WORKER_UNAVAILABLE' });
  });
});

describe('Database.withAdvisoryLock session lock safety', () => {
  it('acquires and unlocks on the same dedicated client, skips when busy, and discards damaged connections', async () => {
    const db = Object.create(Database.prototype) as Database;

    const queries: string[] = [];
    const release = vi.fn();
    let lockResult = true;
    let failUnlock = false;

    const client = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('pg_try_advisory_lock')) return { rows: [{ locked: lockResult }], rowCount: 1 };
        if (sql.includes('pg_advisory_unlock') && failUnlock) throw new Error('connection lost');
        return { rows: [], rowCount: 0 };
      }),
      release,
    };
    (db as unknown as { pool: { connect: () => Promise<typeof client> } }).pool = {
      connect: vi.fn(async () => client),
    };

    // Case 1: acquired -> runs op -> unlocks -> releases healthy client
    const res1 = await db.withAdvisoryLock!('identity-worker:tick', async () => 'done');
    expect(res1).toEqual({ acquired: true, value: 'done' });
    expect(queries.filter(q => q.includes('pg_try_advisory_lock'))).toHaveLength(1);
    expect(queries.filter(q => q.includes('pg_advisory_unlock'))).toHaveLength(1);
    expect(release).toHaveBeenLastCalledWith(false);

    // Case 2: busy -> skips op and unlock
    lockResult = false;
    queries.length = 0;
    const op = vi.fn(async () => 'never');
    const res2 = await db.withAdvisoryLock!('identity-worker:tick', op);
    expect(res2).toEqual({ acquired: false });
    expect(op).not.toHaveBeenCalled();
    expect(queries.filter(q => q.includes('pg_advisory_unlock'))).toHaveLength(0);
    expect(release).toHaveBeenLastCalledWith(false);

    // Case 3: unlock fails -> marks client damaged
    lockResult = true;
    failUnlock = true;
    const res3 = await db.withAdvisoryLock!('identity-worker:tick', async () => 42);
    expect(res3).toEqual({ acquired: true, value: 42 });
    expect(release).toHaveBeenLastCalledWith(true);
  });
});

describe('IdentityWorker multi-replica lock and embedded toggle', () => {
  it('skips tick when distributed lock is held by another replica', async () => {
    const accounts = {
      releaseExpiredOperations: vi.fn(async () => {}),
      claimOperations: vi.fn(async () => [{ id: 'op-1' }]),
      processOperation: vi.fn(async () => {}),
    };

    let held = true;
    const worker = new IdentityWorker(accounts as never, {
      lock: async <T>(op: () => Promise<T>) => (held ? { acquired: false } : { acquired: true, value: await op() }),
    } as never);

    expect(await worker.tick()).toEqual({ processed: 0, failed: 0 });
    expect(accounts.releaseExpiredOperations).not.toHaveBeenCalled();
    expect(accounts.claimOperations).not.toHaveBeenCalled();

    held = false;
    expect(await worker.tick()).toEqual({ processed: 1, failed: 0 });
    expect(accounts.releaseExpiredOperations).toHaveBeenCalledTimes(1);
    expect(accounts.processOperation).toHaveBeenCalledTimes(1);
  });

  it('supports disabling embedded identity worker via PLATFORM_EMBEDDED_IDENTITY_WORKER', () => {
    const prev = process.env.PLATFORM_EMBEDDED_IDENTITY_WORKER;
    try {
      delete process.env.PLATFORM_EMBEDDED_IDENTITY_WORKER;
      expect(new Platform(environmentOptions()).embeddedIdentityWorker).toBe(true);

      process.env.PLATFORM_EMBEDDED_IDENTITY_WORKER = 'false';
      const opts = environmentOptions();
      expect(opts.embeddedIdentityWorker).toBe(false);
      expect(new Platform(opts).embeddedIdentityWorker).toBe(false);

      process.env.PLATFORM_EMBEDDED_IDENTITY_WORKER = '0';
      expect(environmentOptions().embeddedIdentityWorker).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.PLATFORM_EMBEDDED_IDENTITY_WORKER;
      else process.env.PLATFORM_EMBEDDED_IDENTITY_WORKER = prev;
    }
  });
});
