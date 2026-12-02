import { validateApiMessage, type ApiMessages, type Framework } from '@company/contracts';
import { getAuthCredentials, getAuthHeaders, getStoredSession, loadCompanySession, type UserSession } from '../lib/auth';
import { getDisplayEnhancement } from '../lib/catalog';
import { validateGalleryPreviewGrant, type PreviewAccessMode, type PreviewGrant } from '../lib/preview-validation';
import {
  isEligibleForCodePlayground,
  type CodePlaygroundV1,
} from './playground-contracts';

const DEFAULT_API_ORIGIN = (process.env.NEXT_PUBLIC_PLATFORM_API_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');

export type PlaygroundLoadedAsset = {
  variantReleaseId: string;
  componentId: string;
  chineseName: string;
  framework: Framework;
  frameworkName: string;
  packageName: string;
  packageVersion: string;
  access: PreviewAccessMode;
  descriptor: CodePlaygroundV1;
  initialSource: string;
  previewGrant: PreviewGrant | null;
};

export type PlaygroundLoadResult =
  | { status: 'ready'; asset: PlaygroundLoadedAsset }
  | { status: 'unauthenticated' }
  | { status: 'forbidden' }
  | { status: 'not_found' }
  | { status: 'unsupported'; reason: string }
  | { status: 'error'; message: string };

/**
 * 详情页打开独立 Playground 页面：严格不把 grant、token、源码或摘要拼入 URL。
 */
export function buildPlaygroundPath(variantReleaseId: string): string {
  return `/playground/${encodeURIComponent(variantReleaseId)}`;
}

export function openPlaygroundWindow(variantReleaseId: string): Window | null {
  if (typeof window === 'undefined') return null;
  return window.open(buildPlaygroundPath(variantReleaseId), '_blank', 'noopener,noreferrer');
}

function readCodePlaygroundField(detail: unknown): { channel?: 'cli' | 'web'; codePlayground?: unknown } {
  if (!detail || typeof detail !== 'object') return {};
  const record = detail as Record<string, unknown>;
  const variant = record.variant && typeof record.variant === 'object'
    ? (record.variant as Record<string, unknown>)
    : undefined;
  const channel = record.channel === 'cli' || record.channel === 'web'
    ? record.channel
    : variant?.channel === 'cli' || variant?.channel === 'web'
      ? variant.channel
      : undefined;
  return {
    channel,
    codePlayground: variant?.codePlayground,
  };
}

async function fetchJson(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<{ status: number; json: unknown | null }> {
  const response = await fetcher(url, {
    ...init,
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  let json: unknown | null = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

async function fetchText(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<{ status: number; text: string | null }> {
  const response = await fetcher(url, {
    ...init,
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (!response.ok) return { status: response.status, text: null };
  return { status: response.status, text: await response.text() };
}

export async function requestPlaygroundPreviewGrant(
  variantReleaseId: string,
  signal: AbortSignal,
  options: {
    access: PreviewAccessMode;
    session?: UserSession | null;
    apiOrigin?: string;
    fetcher?: typeof fetch;
    galleryLocation?: { protocol: string; hostname: string; port: string; origin: string };
  },
): Promise<PreviewGrant | null> {
  const apiOrigin = (options.apiOrigin ?? DEFAULT_API_ORIGIN).replace(/\/$/, '');
  const fetcher = options.fetcher ?? fetch;
  const location = options.galleryLocation ?? window.location;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  let credentials: RequestCredentials = 'omit';

  if (options.access === 'authenticated') {
    const activeSession = options.session ?? getStoredSession() ?? await loadCompanySession();
    if (!activeSession) return null;
    Object.assign(headers, getAuthHeaders(activeSession));
    credentials = getAuthCredentials(activeSession);
  }

  try {
    const { status, json } = await fetchJson(
      `${apiOrigin}/v1/preview-grants`,
      {
        method: 'POST',
        headers,
        credentials,
        body: JSON.stringify({ variantReleaseId, entry: 'playground' }),
      },
      signal,
      fetcher,
    );
    if (status < 200 || status >= 300 || !json) return null;
    return validateGalleryPreviewGrant(json, variantReleaseId, location, apiOrigin);
  } catch {
    return null;
  }
}

export async function loadPlaygroundAsset(
  variantReleaseId: string,
  signal: AbortSignal,
  options: {
    apiOrigin?: string;
    fetcher?: typeof fetch;
    galleryLocation?: { protocol: string; hostname: string; port: string; origin: string };
  } = {},
): Promise<PlaygroundLoadResult> {
  const apiOrigin = (options.apiOrigin ?? DEFAULT_API_ORIGIN).replace(/\/$/, '');
  const fetcher = options.fetcher ?? fetch;
  const encodedId = encodeURIComponent(variantReleaseId);

  let access: PreviewAccessMode = 'public';
  let session: UserSession | null = null;
  let rawDetail: unknown = null;

  try {
    const pub = await fetchJson(
      `${apiOrigin}/v1/variant-releases/${encodedId}`,
      { method: 'GET', headers: { accept: 'application/json' }, credentials: 'omit' },
      signal,
      fetcher,
    );
    if (pub.status >= 200 && pub.status < 300 && pub.json) {
      rawDetail = pub.json;
      access = 'public';
    } else if (pub.status === 401 || pub.status === 403 || pub.status === 404) {
      session = getStoredSession() ?? await loadCompanySession();
      if (!session) {
        return pub.status === 404 ? { status: 'not_found' } : { status: 'unauthenticated' };
      }
      const priv = await fetchJson(
        `${apiOrigin}/v1/me/variant-releases/${encodedId}`,
        {
          method: 'GET',
          headers: { accept: 'application/json', ...getAuthHeaders(session) },
          credentials: getAuthCredentials(session),
        },
        signal,
        fetcher,
      );
      if (priv.status === 401) return { status: 'unauthenticated' };
      if (priv.status === 403) return { status: 'forbidden' };
      if (priv.status === 404) return { status: 'not_found' };
      if (priv.status < 200 || priv.status >= 300 || !priv.json) {
        return { status: 'error', message: `加载发布详情失败（HTTP ${priv.status}）。` };
      }
      rawDetail = priv.json;
      access = 'authenticated';
    } else {
      return { status: 'error', message: `加载发布详情失败（HTTP ${pub.status}）。` };
    }
  } catch {
    return { status: 'error', message: '无法连接到平台目录服务，请确认 API 服务可用后重试。' };
  }

  const parsed = validateApiMessage('variantReleaseResponse', rawDetail);
  if (!parsed.ok) {
    return { status: 'error', message: '发布详情数据结构未通过契约校验。' };
  }
  const detail: ApiMessages['variantReleaseResponse'] = parsed.value;
  const extra = readCodePlaygroundField(rawDetail);

  const candidate = {
    availability: detail.availability,
    reportSource: detail.reportSource,
    channel: extra.channel,
    framework: detail.variant.framework,
    packageName: detail.package.name,
    packageVersion: detail.package.version,
    packageSha256: detail.package.tarball.sha256,
    exportPath: detail.variant.exportPath,
    exportName: detail.variant.exportName,
    codePlayground: extra.codePlayground,
  };

  if (!isEligibleForCodePlayground(candidate)) {
    const reason = detail.availability !== 'Ready'
      ? '该版本已废弃或未就绪，请返回组件详情页使用普通预览。'
      : detail.reportSource === 'manual-upload' || extra.channel === 'web'
        ? '网页手动上传版本未附带冻结在线调试材料，请返回组件详情页使用普通预览。'
        : '该版本尚未包含合法的冻结在线调试材料，请返回组件详情页使用普通预览。';
    return { status: 'unsupported', reason };
  }

  const descriptor = candidate.codePlayground;
  const artifactBase = access === 'public'
    ? `${apiOrigin}/v1/variant-releases/${encodedId}/artifacts`
    : `${apiOrigin}/v1/me/variant-releases/${encodedId}/artifacts`;
  const artifactUrl = `${artifactBase}?${new URLSearchParams({ path: descriptor.source.path }).toString()}`;
  const artifactHeaders: Record<string, string> = access === 'authenticated' && session
    ? getAuthHeaders(session)
    : {};
  const artifactCredentials: RequestCredentials = access === 'authenticated' && session
    ? getAuthCredentials(session)
    : 'omit';

  let initialSource: string | null = null;
  try {
    const sourceRes = await fetchText(
      artifactUrl,
      { method: 'GET', headers: artifactHeaders, credentials: artifactCredentials },
      signal,
      fetcher,
    );
    if (sourceRes.status === 401) return { status: 'unauthenticated' };
    if (sourceRes.status === 403) return { status: 'forbidden' };
    if (sourceRes.status === 404) return { status: 'unsupported', reason: '未找到该版本的初始示例源码材料。' };
    initialSource = sourceRes.text;
  } catch {
    return { status: 'error', message: '读取初始示例代码失败，请稍后重试。' };
  }

  if (initialSource === null) {
    return { status: 'error', message: '读取初始示例代码失败。' };
  }

  const previewGrant = await requestPlaygroundPreviewGrant(variantReleaseId, signal, {
    access,
    session,
    apiOrigin,
    fetcher,
    galleryLocation: options.galleryLocation,
  });

  const display = getDisplayEnhancement(detail.variant.componentId);
  return {
    status: 'ready',
    asset: {
      variantReleaseId: detail.variantReleaseId,
      componentId: detail.variant.componentId,
      chineseName: display?.chineseName ?? detail.variant.componentId,
      framework: detail.variant.framework,
      frameworkName: detail.variant.framework === 'react' ? 'React 19' : 'Vue 3',
      packageName: detail.package.name,
      packageVersion: detail.package.version,
      access,
      descriptor,
      initialSource,
      previewGrant,
    },
  };
}
