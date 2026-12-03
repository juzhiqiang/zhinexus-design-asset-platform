import {
  createWebSessionClient,
  parseTokenPayload,
  type UserSession,
} from '@company/contracts/session';
import { getPublicApiOrigin } from './runtime-config';

export { parseTokenPayload, type UserSession };

const client = createWebSessionClient({
  apiOrigin: getPublicApiOrigin(),
  storageKey: 'zhinexus_gallery_auth',
  target: 'gallery',
  storage: () => (typeof window === 'undefined' || typeof localStorage === 'undefined' ? null : localStorage),
  fetchFn: (...args) => globalThis.fetch(...args),
});

export const platformApiOrigin = client.apiOrigin;
export const companyLoginUrl = client.companyLoginUrl;

/** Share a check across the shell and page so they cannot cancel each other's login. */
const sessionListeners = new Set<() => void>();
let cachedSnapshot: UserSession | null = null;
let cachedSnapshotKey = '';

function notifySessionChange() {
  for (const listener of sessionListeners) listener();
}

export function subscribeToSession(listener: () => void) {
  sessionListeners.add(listener);
  return () => { sessionListeners.delete(listener); };
}

export function getSessionSnapshot(): UserSession | null {
  const current = client.getStoredSession();
  const key = current
    ? JSON.stringify([current.token, current.subject, current.channel, current.roles, current.username, current.displayName])
    : '';
  if (key === cachedSnapshotKey) return cachedSnapshot;
  cachedSnapshotKey = key;
  cachedSnapshot = current;
  return cachedSnapshot;
}

export function syncStoredSession(): void {
  notifySessionChange();
}

export function formatUserDisplay(session: Pick<UserSession, 'subject' | 'roles' | 'username' | 'displayName'>): {
  displayName: string;
  initials: string;
  roleLabel: string;
} {
  const raw = (session.subject || '').trim().replace(/^oidc:/i, '').trim();
  const displayName = session.displayName?.trim() || session.username?.trim() || raw || '已登录用户';
  const parts = displayName.split(/[-_.@\s/]+/).filter(Boolean);
  const initials = parts.length >= 2
    ? `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
    : Array.from(displayName).slice(0, 2).join('').toUpperCase();
  const cleanRoles = session.roles.map((r) => r.trim()).filter(Boolean);
  return {
    displayName,
    initials: initials || 'ZN',
    roleLabel: cleanRoles.length > 0 ? cleanRoles.join(' · ') : '公司账号',
  };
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
  cachedSnapshot = null;
  cachedSnapshotKey = '';
  notifySessionChange();
}

export const getAuthHeaders = (session?: Pick<UserSession, 'token'> | null): Record<string, string> =>
  client.getAuthHeaders(session);
export const getAuthCredentials = (session?: Pick<UserSession, 'token'> | null): RequestCredentials =>
  client.getAuthCredentials(session);
