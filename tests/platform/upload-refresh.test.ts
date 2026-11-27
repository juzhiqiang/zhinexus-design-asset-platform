import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { platformHarness } from './http-support.js';

const digest = 'a'.repeat(64);
const bytes = Buffer.from('same frozen upload');
const reference = (content: Buffer, path = 'docs/note.txt') => ({ path, bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') });

describe('same-session upload URL refresh over real HTTP and MinIO', () => {
  it('keeps the object, multipart ID, successful part and original TTL across restart', async () => {
    const h = await platformHarness();
    try {
      const token = await h.token();
      const large = Buffer.alloc(11 * 1024 ** 2, 71);
      const refs = [reference(bytes), reference(large, 'assets/data.bin')];
      const plan = await (await h.request('/v1/uploads', { manifestDigest: digest, files: refs }, token)).json();
      const file = plan.files.find((item: {path: string}) => item.path === 'assets/data.bin');
      const first = await fetch(file.multipart.parts[0].uploadUrl, { method: 'PUT', body: large.subarray(0, 5242880) });
      expect(first.status).toBe(200);
      const parts = [{ path: file.path, partNumber: 1, etag: first.headers.get('etag')! }];
      const before = (await h.db.query('SELECT expires_at FROM upload_sessions WHERE id=$1', [plan.uploadSessionId])).rows[0]!.expires_at;
      await h.restart();
      const refreshed = await h.request(`/v1/uploads/${plan.uploadSessionId}/refresh`, { manifestDigest: digest }, token);
      expect(refreshed.status).toBe(200);
      const next = await refreshed.json();
      expect(next.uploadSessionId).toBe(plan.uploadSessionId);
      const multipart = next.files.find((item: {path: string}) => item.path === file.path);
      expect(multipart.multipart.uploadId).toBe(file.multipart.uploadId);
      expect(multipart.multipart.partSize).toBe(5242880);
      expect(multipart.multipart.parts.map((part: {partNumber: number}) => part.partNumber)).toEqual([1, 2, 3]);
      expect(new URL(multipart.uploadUrl).pathname).toBe(new URL(file.uploadUrl).pathname);
      for (const part of multipart.multipart.parts.slice(1)) {
        const start = (part.partNumber - 1) * 5242880;
        const response = await fetch(part.uploadUrl, { method: 'PUT', body: large.subarray(start, start + 5242880) });
        expect(response.status).toBe(200);
        parts.push({ path: file.path, partNumber: part.partNumber, etag: response.headers.get('etag')! });
      }
      const single = next.files.find((item: {path: string}) => item.path === 'docs/note.txt');
      expect((await fetch(single.uploadUrl, { method: 'PUT', body: bytes })).status).toBe(200);
      expect((await h.request(`/v1/uploads/${plan.uploadSessionId}/complete`, { parts }, token)).status).toBe(200);
      const after = (await h.db.query('SELECT expires_at FROM upload_sessions WHERE id=$1', [plan.uploadSessionId])).rows[0]!.expires_at;
      expect(after).toEqual(before);
      expect((await h.db.query('SELECT count(*) FROM upload_sessions')).rows[0]!.count).toBe('1');
      const frozen = (await h.db.query('SELECT frozen_key FROM upload_files WHERE session_id=$1 AND path=$2', [plan.uploadSessionId, file.path])).rows[0]!.frozen_key;
      expect(createHash('sha256').update(await h.store.read(frozen, large.length)).digest('hex')).toBe(refs[1]!.sha256);
      expect((await h.db.query("SELECT count(*) FROM audit_events WHERE event='UPLOAD_URLS_REFRESHED'")).rows[0]!.count).toBe('1');
    } finally { await h.close(); }
  });
  it('fails closed for ownership, channel, revoked access, digest, TTL and non-OPEN sessions', async () => {
    const h = await platformHarness({ oidc: { issuer: 'https://issuer.t05.test', audience: 'platform-api', jwksUri: 'https://issuer.t05.test/jwks', webClientIds: ['web', 'other-web'], cliClientIds: ['cli'] } });
    try {
      const token = await h.token();
      const create = async () => (await (await h.request('/v1/uploads', { manifestDigest: digest, files: [reference(bytes)] }, token)).json()).uploadSessionId;
      const id = await create(), path = `/v1/uploads/${id}/refresh`;
      expect((await h.request(path, { manifestDigest: digest })).status).toBe(401);
      expect((await h.request(path, { manifestDigest: digest }, await h.token('reader', ['reader']))).status).toBe(403);
      expect((await h.request(path, { manifestDigest: digest }, await h.token('mallory'))).status).toBe(404);
      expect((await h.request(path, { manifestDigest: digest }, await h.token('alice', ['publisher'], 'cli'))).status).toBe(404);
      expect((await h.request(path, { manifestDigest: digest }, await h.token('alice', ['publisher'], 'other-web'))).status).toBe(404);
      expect((await h.request(path, { manifestDigest: 'b'.repeat(64) }, token)).status).toBe(409);
      expect((await h.request(path, { manifestDigest: digest, files: [] }, token)).status).toBe(400);
      await h.db.query("INSERT INTO subject_role_restrictions(subject,role) VALUES ('alice','publisher')");
      expect((await h.request(path, { manifestDigest: digest }, token)).status).toBe(403);
      await h.db.query("DELETE FROM subject_role_restrictions WHERE subject='alice'");
      await h.db.query("INSERT INTO disabled_subjects(subject) VALUES ('alice')");
      expect((await h.request(path, { manifestDigest: digest }, token)).status).toBe(403);
      await h.db.query("DELETE FROM disabled_subjects WHERE subject='alice'");
      for (const state of ['VERIFYING', 'REJECTED', 'COMPLETE']) {
        await h.db.query('UPDATE upload_sessions SET state=$2 WHERE id=$1', [id, state]);
        expect((await h.request(path, { manifestDigest: digest }, token)).status).toBe(409);
      }
      await h.db.query("UPDATE upload_sessions SET state='OPEN',expires_at=now()-interval '1 second' WHERE id=$1", [id]);
      expect((await h.request(path, { manifestDigest: digest }, token)).status).toBe(409);
      expect((await h.db.query("SELECT count(*) FROM audit_events WHERE event='UPLOAD_URLS_REFRESHED'")).rows[0]!.count).toBe('0');
    } finally { await h.close(); }
  });
});
