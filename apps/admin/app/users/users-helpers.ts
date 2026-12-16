import type {
  ManagedAccountComponentGrant,
  ManagedAccountDetail,
  ManagedAccountRole,
} from '@company/contracts';
import type { ManagedAccountDraft } from '../lib/managed-accounts-client';

export const ROLE_META: Record<ManagedAccountRole, { label: string; desc: string }> = {
  reader: { label: '只读成员', desc: '浏览与检索已授权组件与文档' },
  publisher: { label: '组件发布者', desc: '上传冻结产物并提交组件发布作业' },
  maintainer: { label: '资产维护者', desc: '确认视觉基线、废弃版本与维护作业' },
};

export const ALL_ROLES: readonly ManagedAccountRole[] = ['reader', 'publisher', 'maintainer'];

export const emptyDraft: ManagedAccountDraft = {
  username: '',
  displayName: '',
  roles: ['reader'],
  delegatedAdmin: false,
  canManageCategories: false,
  componentGrants: [],
  packageGrants: [],
};

export type AuditEntry = {
  at: string;
  actor: string;
  action: string;
  username: string;
  result: string;
};

export function initialsOf(name: string): string {
  const clean = name.trim();
  if (!clean) return 'ZN';
  if (/[\u4e00-\u9fa5]/.test(clean)) return clean.slice(-2);
  const parts = clean.split(/[-_.\s]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export function generateStrongPassword(length = 16): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]!).join('');
}

export function sameGrants(a: ManagedAccountComponentGrant[], b: ManagedAccountComponentGrant[]): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (g, i) =>
      g.componentId === b[i]!.componentId &&
      Boolean(g.canRead) === Boolean(b[i]!.canRead) &&
      g.canPublish === b[i]!.canPublish &&
      g.canMaintain === b[i]!.canMaintain,
  );
}

export function toggleRoleSelection(prev: ManagedAccountRole[], role: ManagedAccountRole): ManagedAccountRole[] {
  return prev.includes(role)
    ? prev.length > 1
      ? prev.filter((r) => r !== role)
      : prev
    : [...prev, role];
}

export function buildChangeSummary(
  detail: ManagedAccountDetail | null,
  editDisplayName: string,
  editRoles: ManagedAccountRole[],
  editComponents: ManagedAccountComponentGrant[],
  editPackages: string[],
  editDelegatedAdmin = Boolean(detail?.delegatedAdmin),
  editCanManageCategories = Boolean(detail?.canManageCategories),
): string[] {
  if (!detail) return [];
  const changes: string[] = [];
  if (editDisplayName.trim() !== detail.displayName) {
    changes.push('显示名：' + detail.displayName + ' → ' + editDisplayName.trim());
  }
  for (const role of ALL_ROLES) {
    if (editRoles.includes(role) !== detail.roles.includes(role)) {
      changes.push((editRoles.includes(role) ? '新增角色：' : '收回角色：') + ROLE_META[role].label);
    }
  }
  if (editDelegatedAdmin !== Boolean(detail.delegatedAdmin)) {
    changes.push(editDelegatedAdmin ? '授予管理权限：下级管理员' : '收回管理权限：下级管理员');
  }
  if (editCanManageCategories !== Boolean(detail.canManageCategories)) {
    changes.push(editCanManageCategories ? '授予权限：组件分类管理' : '收回权限：组件分类管理');
  }
  const grantText = (grant: ManagedAccountComponentGrant) =>
    [grant.canRead && '读取', grant.canPublish && '发布', grant.canMaintain && '维护'].filter(Boolean).join('、');
  for (const old of detail.componentGrants) {
    const next = editComponents.find((grant) => grant.componentId === old.componentId);
    if (!next) changes.push('收回组件授权：' + old.componentId + '（' + grantText(old) + '）');
    else if (grantText(old) !== grantText(next)) {
      changes.push('调整组件授权：' + old.componentId + '（' + grantText(old) + ' → ' + grantText(next) + '）');
    }
  }
  for (const next of editComponents) {
    if (!detail.componentGrants.some((grant) => grant.componentId === next.componentId)) {
      changes.push('新增组件授权：' + next.componentId + '（' + grantText(next) + '）');
    }
  }
  for (const name of detail.packageGrants) {
    if (!editPackages.includes(name)) changes.push('收回包授权：' + name);
  }
  for (const name of editPackages) {
    if (!detail.packageGrants.includes(name)) changes.push('新增包授权：' + name);
  }
  return changes;
}
