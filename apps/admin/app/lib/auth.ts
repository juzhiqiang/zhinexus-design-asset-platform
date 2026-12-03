import {
  createWebSessionClient,
  parseTokenPayload,
  type UserSession,
} from '@company/contracts/session';
import { getPublicApiOrigin } from './runtime-config';

export { parseTokenPayload, type UserSession };

export const SESSION_EXPIRED_EVENT = 'zhinexus:session-expired';

const client = createWebSessionClient({
  apiOrigin: getPublicApiOrigin(),
  storageKey: 'zhinexus_console_auth',
  target: 'admin',
  storage: () => (typeof window === 'undefined' || typeof localStorage === 'undefined' ? null : localStorage),
  fetchFn: (...args) => globalThis.fetch(...args),
});

export const platformApiOrigin = client.apiOrigin;
export const companyLoginUrl = client.companyLoginUrl;

/** Share a check across the shell and page so they cannot cancel each other's login. */
export const loadCompanySession = (): Promise<UserSession | null> => client.loadCompanySession();
export const getStoredSession = (): UserSession | null => client.getStoredSession();
export const saveSession = (token: string): UserSession | null => client.saveSession(token);
export const clearSession = (): void => client.clearSession();
export const getAuthHeaders = (session?: Pick<UserSession, 'token'> | null): Record<string, string> =>
  client.getAuthHeaders(session);
export const getAuthCredentials = (session?: Pick<UserSession, 'token'> | null): RequestCredentials =>
  client.getAuthCredentials(session);

export function notifySessionExpired(): void {
  if (typeof window === 'undefined') return;
  clearSession();
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
}

export function logoutAndRedirect(router: { replace(href: string): void }): void {
  clearSession();
  router.replace('/login');
}
