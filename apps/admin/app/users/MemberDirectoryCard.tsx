'use client';

import type { ManagedAccountSummary } from '@company/contracts';
import { CREDENTIAL_LABELS, SYNC_LABELS } from '../lib/managed-accounts-client';
import { ZnIcon } from '../lib/design/icons';
import { initialsOf, ROLE_META } from './users-helpers';

export function MemberDirectoryCard({
  accounts,
  selectedId,
  queryInput,
  statusFilter,
  page,
  totalPages,
  totalAccounts,
  loading,
  mutating,
  detailLoading,
  onQueryChange,
  onStatusFilterChange,
  onSelectAccount,
  onOpenCreateDialog,
  onPageChange,
}: {
  accounts: ManagedAccountSummary[];
  selectedId: string | null;
  queryInput: string;
  statusFilter: 'all' | 'enabled' | 'disabled';
  page: number;
  totalPages: number;
  totalAccounts: number;
  loading: boolean;
  mutating: boolean;
  detailLoading: boolean;
  onQueryChange: (value: string) => void;
  onStatusFilterChange: (value: 'all' | 'enabled' | 'disabled') => void;
  onSelectAccount: (id: string) => void;
  onOpenCreateDialog: () => void;
  onPageChange: (nextPage: number) => void;
}) {
  return (
    <section className="zn-card" aria-label="成员身份目录">
      <div className="zn-member-head">
        <div>
          <h2 className="zn-card-title">成员列表</h2>
          <p className="zn-card-subtitle">点击任意成员即可在右侧配置角色、授权与安全策略</p>
        </div>
        <div className="zn-member-toolbar">
          <span className="zn-quick-search zn-member-search">
            <ZnIcon name="search" size={14} color="currentColor" className="zn-quick-search-icon" />
            <input
              className="zn-quick-search-input"
              type="search"
              value={queryInput}
              placeholder="搜索用户名或显示名"
              aria-label="搜索用户名或显示名"
              onChange={(e) => onQueryChange(e.target.value)}
            />
          </span>
          <div className="zn-tabs" role="group" aria-label="账号状态筛选">
            {([['all', '全部'], ['enabled', '启用'], ['disabled', '停用']] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className="zn-tab"
                aria-pressed={statusFilter === val}
                onClick={() => onStatusFilterChange(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {accounts.length > 0 ? (
        <div className="zn-member-list">
          {accounts.map((account) => {
            const active = selectedId === account.id;
            return (
              <button
                key={account.id}
                type="button"
                className="zn-member-row"
                data-selected={active ? 'true' : undefined}
                disabled={mutating || detailLoading}
                onClick={() => onSelectAccount(account.id)}
              >
                <div className="zn-member-identity">
                  <span className="zn-member-avatar" aria-hidden="true">
                    {initialsOf(account.displayName || account.username)}
                  </span>
                  <div className="zn-member-names">
                    <div className="zn-row" style={{ gap: 6 }}>
                      <span className="zn-member-display">{account.displayName}</span>
                      {account.administrator ? <span className="zn-badge zn-badge-accent">超级管理员</span> : null}
                      {!account.administrator && account.delegatedAdmin ? <span className="zn-badge zn-badge-accent">下级管理员</span> : null}
                      {!account.administrator && !account.delegatedAdmin && account.canManageCategories ? <span className="zn-badge">分类管理</span> : null}
                    </div>
                    <span className="zn-member-username">@{account.username}</span>
                  </div>
                </div>

                <div className="zn-member-roles">
                  {account.roles.map((role) => (
                    <span key={role} className="zn-role-pill">
                      {ROLE_META[role]?.label ?? role}
                    </span>
                  ))}
                </div>

                <div className="zn-member-meta">
                  <span className={`zn-badge ${account.enabled ? 'zn-badge-success' : 'zn-badge-danger'}`}>
                    <span className="zn-badge-dot" />
                    {account.enabled ? '启用' : '停用'}
                  </span>
                  {account.credentialState !== 'set' ? (
                    <span className="zn-badge zn-badge-warning">{CREDENTIAL_LABELS[account.credentialState]}</span>
                  ) : account.syncState !== 'synced' ? (
                    <span className="zn-badge zn-badge-warning">{SYNC_LABELS[account.syncState]}</span>
                  ) : null}
                  <ZnIcon name="chevron-right" size={15} color="var(--ap-text-tertiary)" />
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="zn-empty-state">
          <p className="zn-card-subtitle">{loading ? '正在加载成员目录…' : '暂无符合条件的成员账号'}</p>
          {!loading ? (
            <button type="button" className="zn-btn zn-btn-primary" onClick={onOpenCreateDialog}>
              <ZnIcon name="plus" size={14} color="currentColor" />
              新建第一位成员
            </button>
          ) : null}
        </div>
      )}

      <nav className="zn-pagination" aria-label="成员列表分页">
        <span className="zn-hint">
          共 {Math.max(totalAccounts, accounts.length)} 名成员 · 第 {page} / {totalPages} 页
        </span>
        <div className="zn-row" style={{ gap: 8 }}>
          <button
            type="button"
            className="zn-btn"
            disabled={loading || page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
          >
            上一页
          </button>
          <button
            type="button"
            className="zn-btn"
            disabled={loading || page >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          >
            下一页
          </button>
        </div>
      </nav>
    </section>
  );
}
