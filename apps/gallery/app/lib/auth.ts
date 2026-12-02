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
export const loadCompanySession = (): Promise<UserSession | null> => client.loadCompanySession();
export const getStoredSession = (): UserSession | null => client.getStoredSession();
export const saveSession = (token: string): UserSession | null => client.saveSession(token);
export const clearSession = (): void => client.clearSession();
export const getAuthHeaders = (session?: Pick<UserSession, 'token'> | null): Record<string, string> =>
  client.getAuthHeaders(session);
export const getAuthCredentials = (session?: Pick<UserSession, 'token'> | null): RequestCredentials =>
  client.getAuthCredentials(session);
