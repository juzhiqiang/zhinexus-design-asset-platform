import { expect, it } from 'vitest';
import { createWebSessionClient, isValidOidcSessionPayload } from '@company/contracts/session';

it('preserves optional account names in verified cookie sessions', async () => {
  const profile = { authenticated: true, subject: 'account-id', roles: ['reader'], username: 'alice', displayName: '张三' };
  const client = createWebSessionClient({ apiOrigin: 'https://api.example.test', target: 'gallery', storageKey: 'test', fetchFn: async () => new Response(JSON.stringify(profile)) });
  expect(await client.loadCompanySession()).toMatchObject({ subject: 'account-id', username: 'alice', displayName: '张三', token: '__session__' });
});

it('accepts legacy sessions and rejects malformed optional profile fields', () => {
  const session = { authenticated: true, subject: 'alice', roles: ['reader'] };
  expect(isValidOidcSessionPayload(session)).toBe(true);
  expect(isValidOidcSessionPayload({ ...session, username: 123 })).toBe(false);
  expect(isValidOidcSessionPayload({ ...session, displayName: {} })).toBe(false);
});

it('refreshes account names for a verified stored Bearer without replacing its credential', async () => {
  const stored = new Map<string, string>();
  const profile = { authenticated: true, subject: 'managed:account-id', roles: ['reader'], username: 'alice', displayName: '张三' };
  const client = createWebSessionClient({
    apiOrigin: 'https://api.example.test', target: 'gallery', storageKey: 'test',
    storage: () => ({ getItem: key => stored.get(key) ?? null, setItem: (key, value) => { stored.set(key, value); }, removeItem: key => { stored.delete(key); } }),
    fetchFn: async () => new Response(JSON.stringify(profile)),
  });
  const token = `header.${Buffer.from(JSON.stringify({ sub: 'account-id', roles: ['reader'] })).toString('base64url')}.sig`;
  client.saveSession(token);
  expect(await client.loadCompanySession()).toMatchObject({ username: 'alice', displayName: '张三', token });
  expect(client.getStoredSession()?.displayName).toBe('张三');
  profile.displayName = '张小三';
  await client.loadCompanySession();
  expect(client.getStoredSession()?.displayName).toBe('张小三');
});
