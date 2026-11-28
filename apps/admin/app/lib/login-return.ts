const KEY = 'zhinexus_admin_login_return';
const TTL_MS = 10 * 60_000;
type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function checkedTarget(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096 || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/u.test(value)) return null;
  try {
    const url = new URL(value, 'https://admin.invalid');
    if (url.origin !== 'https://admin.invalid' || !new RegExp('^/(?:assets(?:/[^/]+)?|jobs(?:/[^/]+)?|upload|categories|users|access-settings|match)/?$', 'u').test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch { return null; }
}

export function safeAdminReturn(value: unknown): string { return checkedTarget(value) ?? '/assets'; }

/** The API keeps its fixed admin callback; only this browser tab remembers its page. */
export function rememberAdminLoginReturn(target: string, storage?: TabStorage, now = Date.now()): void {
  try { (storage ?? sessionStorage).setItem(KEY, JSON.stringify({ target: safeAdminReturn(target), createdAt: now })); } catch { /* Tab storage may be disabled. */ }
}

export function consumeAdminLoginReturn(storage?: TabStorage, now = Date.now()): string | null {
  try {
    const tab = storage ?? sessionStorage;
    const raw = tab.getItem(KEY);
    tab.removeItem(KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('createdAt' in value) || typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) || now < value.createdAt || now - value.createdAt > TTL_MS || !('target' in value)) return null;
    return checkedTarget(value.target);
  } catch { return null; }
}
