export type UserSession = {
  token: string;
  subject: string;
  username?: string;
  displayName?: string;
  administrator?: boolean;
  delegatedAdmin?: boolean;
  canManageCategories?: boolean;
  roles: string[];
  channel: 'cli' | 'web';
};

export type TokenPayload = {
  sub: string;
  roles: string[];
  azp?: string;
  client_id?: string;
  exp?: number;
};

export type SessionStorageAdapter = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type WebSessionClientOptions = {
  apiOrigin: string;
  storageKey: string;
  target: 'gallery' | 'admin';
  storage?: () => SessionStorageAdapter | null;
  fetchFn?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
};

export type WebSessionClient = {
  readonly apiOrigin: string;
  readonly companyLoginUrl: string;
  loadCompanySession(): Promise<UserSession | null>;
  getStoredSession(): UserSession | null;
  saveSession(token: string): UserSession | null;
  clearSession(): void;
  getAuthHeaders(session?: Pick<UserSession, 'token'> | null): Record<string, string>;
  getAuthCredentials(session?: Pick<UserSession, 'token'> | null): RequestCredentials;
};

/**
 * Decodes JWT payload claims on the client for display and expiry cleanup only.
 * Authoritative verification always happens server-side.
 */
export function parseTokenPayload(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64Url = parts[1]!;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const jsonPayload = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    );
    return JSON.parse(jsonPayload) as TokenPayload;
  } catch {
    return null;
  }
}

export function isValidOidcSessionPayload(
  value: unknown,
): value is {
  authenticated: true;
  subject: string;
  roles: string[];
  username?: string;
  displayName?: string;
  administrator?: boolean;
  delegatedAdmin?: boolean;
  canManageCategories?: boolean;
} {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    record.authenticated === true &&
    typeof record.subject === 'string' &&
    (record.username === undefined || typeof record.username === 'string') &&
    (record.displayName === undefined || typeof record.displayName === 'string') &&
    (record.administrator === undefined || typeof record.administrator === 'boolean') &&
    (record.delegatedAdmin === undefined || typeof record.delegatedAdmin === 'boolean') &&
    (record.canManageCategories === undefined || typeof record.canManageCategories === 'boolean') &&
    Array.isArray(record.roles) &&
    record.roles.every((role) => typeof role === 'string')
  );
}

/**
 * Environment-agnostic OIDC + Bearer session coordinator shared by public gallery and internal admin.
 */
export function createWebSessionClient(options: WebSessionClientOptions): WebSessionClient {
  const apiOrigin = options.apiOrigin.replace(/\/$/, '');
  const companyLoginUrl = `${apiOrigin}/v1/auth/oidc/start?target=${options.target}`;
  const getStorage = options.storage ?? (() => null);
  const runFetch: typeof fetch = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
  const now = options.now ?? (() => Date.now());
  const timeoutMs = options.timeoutMs ?? 5000;

  let companySession: UserSession | null = null;
  let authGeneration = 0;
  let logoutInFlight: Promise<void> | null = null;
  let activeSessionAbort: AbortController | null = null;
  let sessionRequest: { generation: number; promise: Promise<UserSession | null> } | null = null;

  function getStoredSession(): UserSession | null {
    const storage = getStorage();
    if (!storage) return null;
    if (logoutInFlight) return null;
    if (companySession) return companySession;
    try {
      const raw = storage.getItem(options.storageKey);
      if (!raw) return null;
      const session = JSON.parse(raw) as UserSession;
      if (!session.token) return null;
      if (session.token !== '__session__') {
        const payload = parseTokenPayload(session.token);
        if (payload && typeof payload.exp === 'number' && payload.exp * 1000 <= now()) {
          storage.removeItem(options.storageKey);
          return null;
        }
      }
      return session;
    } catch {
      return null;
    }
  }

  function readStoredBearer(): UserSession | null {
    const stored = getStoredSession();
    return stored && stored.token !== '__session__' ? stored : null;
  }

  async function readCompanySession(): Promise<UserSession | null> {
    if (logoutInFlight) return null;
    const gen = authGeneration;
    activeSessionAbort?.abort();
    const controller = new AbortController();
    activeSessionAbort = controller;
    const storedBearer = readStoredBearer();
    try {
      const response = await runFetch(`${apiOrigin}/v1/auth/oidc/session`, {
        credentials: storedBearer ? 'omit' : 'include',
        ...(storedBearer ? { headers: { authorization: `Bearer ${storedBearer.token}` } } : {}),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]),
      });
      if (gen !== authGeneration || logoutInFlight || controller.signal.aborted) return null;
      if (!response.ok) {
        companySession = null;
        return getStoredSession();
      }
      const value: unknown = await response.json();
      if (gen !== authGeneration || logoutInFlight || controller.signal.aborted) return null;
      if (!isValidOidcSessionPayload(value)) {
        companySession = null;
        return getStoredSession();
      }
      const profile = {
        ...(value.username !== undefined ? { username: value.username } : {}),
        ...(value.displayName !== undefined ? { displayName: value.displayName } : {}),
        ...(value.administrator !== undefined ? { administrator: value.administrator } : {}),
        ...(value.delegatedAdmin !== undefined ? { delegatedAdmin: value.delegatedAdmin } : {}),
        ...(value.canManageCategories !== undefined ? { canManageCategories: value.canManageCategories } : {}),
      };
      if (storedBearer) {
        const refreshed: UserSession = {
          token: storedBearer.token,
          subject: value.subject,
          roles: value.roles,
          channel: storedBearer.channel,
          ...profile,
        };
        const storage = getStorage();
        if (storage) {
          try {
            storage.setItem(options.storageKey, JSON.stringify(refreshed));
          } catch {
            // ignore storage quota failures
          }
        }
        companySession = null;
        return refreshed;
      }
      companySession = {
        token: '__session__', subject: value.subject, roles: value.roles, channel: 'web',
        ...profile,
      };
      return companySession;
    } catch {
      if (gen !== authGeneration || logoutInFlight || controller.signal.aborted) return null;
      companySession = null;
      return getStoredSession();
    } finally {
      if (activeSessionAbort === controller) {
        activeSessionAbort = null;
      }
    }
  }

  function loadCompanySession(): Promise<UserSession | null> {
    if (logoutInFlight) return Promise.resolve(null);
    if (sessionRequest?.generation === authGeneration) return sessionRequest.promise;
    const promise = readCompanySession();
    sessionRequest = { generation: authGeneration, promise };
    void promise.finally(() => {
      if (sessionRequest?.promise === promise) sessionRequest = null;
    });
    return promise;
  }

  function saveSession(token: string): UserSession | null {
    const storage = getStorage();
    if (!storage) return null;
    const payload = parseTokenPayload(token);
    if (!payload || !payload.sub) return null;
    authGeneration += 1;
    activeSessionAbort?.abort();
    activeSessionAbort = null;
    const clientId = payload.azp ?? payload.client_id ?? 'web';
    const session: UserSession = {
      token,
      subject: payload.sub,
      roles: Array.isArray(payload.roles) ? payload.roles : [],
      channel: clientId === 'cli' ? 'cli' : 'web',
    };
    storage.setItem(options.storageKey, JSON.stringify(session));
    companySession = null;
    return session;
  }

  function clearSession(): void {
    const storage = getStorage();
    if (!storage) return;
    authGeneration += 1;
    activeSessionAbort?.abort();
    activeSessionAbort = null;
    storage.removeItem(options.storageKey);
    companySession = null;
    const logoutPromise = runFetch(`${apiOrigin}/v1/auth/oidc/logout`, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
    })
      .catch(() => {})
      .then(() => undefined)
      .finally(() => {
        if (logoutInFlight === logoutPromise) {
          logoutInFlight = null;
        }
      });
    logoutInFlight = logoutPromise;
  }

  function getAuthHeaders(session: Pick<UserSession, 'token'> | null | undefined = getStoredSession()): Record<string, string> {
    const token = session?.token;
    if (!token || token === '__session__') return {};
    return { authorization: `Bearer ${token}` };
  }

  function getAuthCredentials(session: Pick<UserSession, 'token'> | null | undefined = getStoredSession()): RequestCredentials {
    const token = session?.token;
    return !token || token === '__session__' ? 'include' : 'omit';
  }

  return {
    apiOrigin,
    companyLoginUrl,
    loadCompanySession,
    getStoredSession,
    saveSession,
    clearSession,
    getAuthHeaders,
    getAuthCredentials,
  };
}
