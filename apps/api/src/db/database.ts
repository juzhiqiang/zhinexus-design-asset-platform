import { Pool, type PoolClient, type QueryResultRow } from 'pg';

export type AdvisoryLockResult<T> = { acquired: true; value: T } | { acquired: false };

export class Database {
  readonly pool: Pool;
  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString, max: 8, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10_000,
      query_timeout: 15_000, statement_timeout: 15_000 });
    this.pool.on('error', () => { /* Per-request callers receive a sanitized infrastructure error. */ });
  }
  query<T extends QueryResultRow = QueryResultRow>(sql: string, values: unknown[] = []) { return this.pool.query<T>(sql, values); }
  async transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const value = await operation(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  }
  /** Acquires a non-blocking PostgreSQL session advisory lock on a dedicated client, never holding a transaction across network I/O. */
  async withAdvisoryLock<T>(key: string, operation: () => Promise<T>): Promise<AdvisoryLockResult<T>> {
    const client = await this.pool.connect();
    let locked = false;
    let damaged = false;
    try {
      locked = Boolean((await client.query<{ locked: boolean }>(
        'SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',
        [key],
      )).rows[0]?.locked);
      if (!locked) return { acquired: false };
      return { acquired: true, value: await operation() };
    } finally {
      if (locked) {
        await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [key]).catch(() => { damaged = true; });
      }
      client.release(damaged);
    }
  }
  close(): Promise<void> { return this.pool.end(); }
}
