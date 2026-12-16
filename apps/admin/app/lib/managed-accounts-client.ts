import {
  validateManagedAccountAuditResponse,
  validateManagedAccountDetail,
  validateManagedAccountListResponse,
  type ManagedAccountAction,
  type ManagedAccountAuditResponse,
  type ManagedAccountComponentGrant,
  type ManagedAccountDetail,
  type ManagedAccountListResponse,
  type ManagedAccountRole,
} from '@company/contracts';
import { getAuthCredentials, getAuthHeaders, getStoredSession, notifySessionExpired, platformApiOrigin } from './auth';

export class ManagedAccountApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type ManagedAccountDraft = {
  username: string;
  displayName: string;
  roles: ManagedAccountRole[];
  delegatedAdmin?: boolean;
  canManageCategories?: boolean;
  componentGrants: ManagedAccountComponentGrant[];
  packageGrants: string[];
};

const base = platformApiOrigin + '/v1/managed-accounts';

async function send(path: string, method: 'GET' | 'POST', body?: unknown): Promise<unknown> {
  const session = getStoredSession();
  const response = await fetch(base + path, {
    method,
    credentials: getAuthCredentials(session),
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(25_000),
    headers: { 'content-type': 'application/json', ...getAuthHeaders(session) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    if (response.status === 401) notifySessionExpired();
    const message = response.status === 403
      ? '仅平台管理员或下级管理员可以管理成员账号；下级管理员仅可管理普通成员且不可授予下级管理员权限。'
      : response.status === 401
        ? '请使用平台账号登录。'
        : response.status === 409
          ? '账号版本已变化，或该操作的前置条件尚未满足，请刷新后重试。'
          : response.status === 400
            ? '填写内容不符合账号规则，请检查用户名、显示名、角色与授权。'
            : response.status === 503
              ? '成员账号服务暂时不可用，请检查 API 的身份服务配置与数据库连接。'
              : '账号服务暂时不可用，请稍后重试。';
    throw new ManagedAccountApiError(message, response.status);
  }
  return response.json();
}

export async function listManagedAccounts(query: { query?: string; enabled?: boolean; page?: number; pageSize?: number } = {}): Promise<ManagedAccountListResponse> {
  const search = new URLSearchParams();
  if (query.query) search.set('query', query.query);
  if (query.enabled !== undefined) search.set('enabled', String(query.enabled));
  if (query.page) search.set('page', String(query.page));
  if (query.pageSize) search.set('pageSize', String(query.pageSize));
  const raw = await send(search.toString() ? '?' + search.toString() : '', 'GET');
  if (
    raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    'items' in raw &&
    Array.isArray(raw.items) &&
    raw.items.length === 0 &&
    'page' in raw &&
    typeof raw.page === 'number' &&
    'pageSize' in raw &&
    typeof raw.pageSize === 'number' &&
    'total' in raw &&
    typeof raw.total === 'number' &&
    raw.total >= 0
  ) {
    return { items: [], page: raw.page, pageSize: raw.pageSize, total: raw.total };
  }
  const parsed = validateManagedAccountListResponse(raw);
  if (!parsed.ok) throw new Error('账号服务返回了无效的成员列表。');
  return parsed.value;
}

export async function changeOwnPassword(input: { username: string; currentPassword: string; newPassword: string }): Promise<void> {
  const response = await fetch(`${platformApiOrigin}/identity/password`, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      username: input.username.trim(),
      current_password: input.currentPassword,
      new_password: input.newPassword,
    }),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { details?: Array<{ message?: string }>; code?: string } | null;
    const detailMsg = payload?.details?.[0]?.message;
    const message = response.status === 401
      ? '用户名或当前密码不正确。'
      : response.status === 503 || payload?.code === 'INFRA_UNAVAILABLE'
        ? '当前未启用本地账号密码服务，请通过企业身份提供商修改口令。'
        : detailMsg || '修改密码失败，请确认新密码至少 12 个字符且不与原密码相同。';
    throw new ManagedAccountApiError(message, response.status);
  }
}

export async function readManagedAccount(id: string): Promise<ManagedAccountDetail> {
  const parsed = validateManagedAccountDetail(await send('/' + encodeURIComponent(id), 'GET'));
  if (!parsed.ok) throw new Error('账号服务返回了无效的账号详情。');
  return parsed.value;
}

export async function createManagedAccount(draft: ManagedAccountDraft): Promise<ManagedAccountDetail> {
  const parsed = validateManagedAccountDetail(await send('', 'POST', draft));
  if (!parsed.ok) throw new Error('账号服务返回了无效的账号详情。');
  return parsed.value;
}

export async function setManagedAccountPassword(id: string, expectedRevision: string, password: string): Promise<ManagedAccountDetail> {
  const parsed = validateManagedAccountDetail(await send('/' + encodeURIComponent(id) + '/password', 'POST', { expectedRevision, password }));
  if (!parsed.ok) throw new Error('账号服务返回了无效的账号详情。');
  return parsed.value;
}

export async function mutateManagedAccount(id: string, action: 'update' | 'disable' | 'enable' | 'force-logout', body: unknown): Promise<ManagedAccountDetail> {
  const parsed = validateManagedAccountDetail(await send('/' + encodeURIComponent(id) + '/' + action, 'POST', body));
  if (!parsed.ok) throw new Error('账号服务返回了无效的账号详情。');
  return parsed.value;
}

export async function managedAccountAudit(): Promise<ManagedAccountAuditResponse> {
  const parsed = validateManagedAccountAuditResponse(await send('/audit', 'GET'));
  if (!parsed.ok) throw new Error('账号服务返回了无效的操作记录。');
  return parsed.value;
}

export const CREDENTIAL_LABELS: Record<ManagedAccountDetail['credentialState'], string> = {
  unset: '待设置密码',
  set: '已设置密码',
  uncertain: '待运维核实',
};

export const SYNC_LABELS: Record<ManagedAccountDetail['syncState'], string> = {
  pending: '等待同步',
  syncing: '同步中',
  synced: '已同步',
  failed: '同步失败',
};

export const ACTION_LABELS: Record<ManagedAccountAction, string> = {
  create: '创建账号',
  'set-password': '设置临时密码',
  update: '修改账号',
  disable: '停用',
  enable: '恢复',
  'force-logout': '强制重新登录',
};
