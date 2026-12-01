import { describe, expect, it } from 'vitest';
import { ReleaseTags } from '../../apps/api/dist/releases/tags.js';

const name = '@company/charts-core';

/** In-memory release_tags row plus a registry whose dist-tag read is the slow network window. */
function harness() {
  const state = { generation: 2, applied: 1, version: '1.0.0' };
  let tag = '0.9.0';
  let reads = 0;
  const promoted: string[] = [];
  const sql = {
    async query(text: string, params: unknown[] = []) {
      if (text.includes('pg_try_advisory_lock')) return { rows: [{ locked: true }], rowCount: 1 };
      if (text.includes('pg_advisory_unlock')) return { rows: [], rowCount: 1 };
      if (text.includes('SELECT t.generation')) {
        return { rows: [{ generation: state.generation, applied_generation: state.applied, metadata: { name, version: state.version } }], rowCount: 1 };
      }
      if (text.includes('SET applied_generation')) {
        if (params[1] !== state.generation) return { rows: [], rowCount: 0 };
        state.applied = state.generation; return { rows: [{ name }], rowCount: 1 };
      }
      if (/SELECT 1 FROM release_tags/.test(text)) {
        const current = params[1] === state.generation; return { rows: current ? [{}] : [], rowCount: current ? 1 : 0 };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = {
    pool: { connect: async () => sql },
    query: async () => ({ rows: [{ name }], rowCount: 1 }),
  };
  const registry = {
    async latest() {
      // A newer version becomes Ready (generation bump) while the first registry read is in flight.
      if (reads++ === 0) Object.assign(state, { generation: 3, version: '2.0.0' });
      return tag;
    },
    async promote(ref: { version: string }) { promoted.push(ref.version); tag = ref.version; },
  };
  return { tags: new ReleaseTags(db as never, registry as never), promoted, state, latest: () => tag };
}

describe('release tag reconciliation fencing', () => {
  it('never writes latest for a generation that was superseded before the registry write', async () => {
    const h = harness();
    expect(await h.tags.runOnce()).toBe(true);
    expect(h.promoted).toEqual(['2.0.0']);
    expect(h.latest()).toBe('2.0.0');
    expect(h.state.applied).toBe(3);
  });
});
