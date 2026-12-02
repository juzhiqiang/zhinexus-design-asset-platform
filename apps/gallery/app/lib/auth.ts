import {
  createWebSessionClient,
  parseTokenPayload,
  type UserSession,
} from '@company/contracts/session';

export { parseTokenPayload, type UserSession };

const client = createWebSessionClient({
  apiOrigin: process.env.NEXT_PUBLIC_PLATFORM_API_URL || 'http://127.0.0.1:3000',
  storageKey: 'zhinexus_gallery_auth',
  target: 'gallery',
  storage: () => (typeof window === 'undefined' || typeof localStorage === 'undefined' ? null : localStorage),
  fetchFn: (...args) => globalThis.fetch(...args),
});

export const platformApiOrigin = client.apiOrigin;
export const companyLoginUrl = client.companyLoginUrl;

/** Share a check across the shell and page so they cannot cancel each other's login. */
const sessionListeners = new Set<() => void>();
function notifySessionChange() {
  for (const listener of sessionListeners) listener();
}
export function subscribeToSession(listener: () => void) {
  sessionListeners.add(listener);
  return () => { sessionListeners.delete(listener); };
}
export async function loadCompanySession(): Promise<UserSession | null> {
  const session = await client.loadCompanySession();
  notifySessionChange();
  return session;
}
export const getStoredSession = (): UserSession | null => client.getStoredSession();
export function saveSession(token: string): UserSession | null {
  const session = client.saveSession(token);
  notifySessionChange();
  return session;
}
export function clearSession(): void {
  client.clearSession();
  notifySessionChange();
}
export const getAuthHeaders = (session?: Pick<UserSession, 'token'> | null): Record<string, string> =>
  client.getAuthHeaders(session);
export const getAuthCredentials = (session?: Pick<UserSession, 'token'> | null): RequestCredentials =>
  client.getAuthCredentials(session);
