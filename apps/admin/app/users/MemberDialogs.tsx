'use client';

import type { FormEvent, RefObject } from 'react';
import { ACTION_LABELS, type ManagedAccountDraft } from '../lib/managed-accounts-client';
import { ZnIcon } from '../lib/design/icons';
import { GrantsEditor } from './GrantsEditor';
import { ALL_ROLES, ROLE_META, toggleRoleSelection, type AuditEntry } from './users-helpers';

export function MemberAuditCard({
  audit,
  auditLoading,
  onReload,
}: {
  audit: AuditEntry[];
  auditLoading: boolean;
  onReload: () => void;
}) {
  return (
    <section className="zn-card" aria-label="身份操作记录">
      <div className="zn-card-head">
        <div>
          <h2 className="zn-card-title">身份操作审计</h2>
          <p className="zn-card-subtitle">展示最近的成员创建、权限变更、密码重置与启停记录</p>
        </div>
        <button type="button" className="zn-btn" disabled={auditLoading} onClick={onReload}>
          <ZnIcon name="refresh-cw" size={14} color="currentColor" />
          刷新记录
        </button>
      </div>
      {audit.length > 0 ? (
        <div className="zn-checks">
          {audit.map((entry, index) => (
            <div className="zn-check" key={`${entry.at}-${index}`}>
              <span className="zn-check-group">
                <ZnIcon
                  name="circle-check-big"
                  size={15}
                  color={entry.result === 'failed' ? 'var(--ap-danger)' : 'var(--ap-success)'}
                  className="zn-check-icon"
                />
                <span className="zn-check-label">
                  {ACTION_LABELS[entry.action as keyof typeof ACTION_LABELS] ?? entry.action} · <code>@{entry.username}</code>
                </span>
                <span className="zn-hint">由 {entry.actor}</span>
              </span>
              <div className="zn-row" style={{ gap: 10 }}>
                <span className="zn-event-time">{new Date(entry.at).toLocaleString('zh-CN')}</span>
                <span className={`zn-badge ${entry.result === 'failed' ? 'zn-badge-danger' : 'zn-badge-success'}`}>
                  <span className="zn-badge-dot" />
                  {entry.result === 'failed' ? '失败' : '成功'}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="zn-hint">{auditLoading ? '正在读取操作记录…' : '暂无操作审计记录。'}</p>
      )}
    </section>
  );
}

export function UnsavedChangesDialog({
  dialogRef,
  changeSummary,
  errorMessage,
  mutating,
  canSave,
  onCancel,
  onContinue,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  changeSummary: string[];
  errorMessage?: string;
  mutating: boolean;
  canSave: boolean;
  onCancel: () => void;
  onContinue: (save: boolean) => void | Promise<void>;
}) {
  return (
    <dialog
      ref={dialogRef}
      className="zn-dialog"
      aria-labelledby="member-dirty-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!mutating) onCancel();
      }}
    >
      <div className="zn-stack">
        <h2 id="member-dirty-title" className="zn-card-title">有未保存的更改</h2>
        <p>保存或放弃当前成员的修改后继续，取消将留在当前编辑器。</p>
        <ul>
          {changeSummary.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
        {errorMessage ? <p className="access-error" role="alert">{errorMessage}</p> : null}
        <div className="zn-row">
          <button type="button" className="zn-btn" disabled={mutating} onClick={onCancel}>取消</button>
          <button type="button" className="zn-btn" disabled={mutating} onClick={() => onContinue(false)}>放弃更改并继续</button>
          <button type="button" className="zn-btn zn-btn-primary" disabled={mutating || !canSave} onClick={() => onContinue(true)}>保存并继续</button>
        </div>
      </div>
    </dialog>
  );
}

export function CreateMemberDialog({
  dialogRef,
  draft,
  isSuperAdmin,
  createError,
  knownComponents,
  knownPackages,
  mutating,
  onDraftChange,
  onClose,
  onSubmit,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  draft: ManagedAccountDraft;
  isSuperAdmin: boolean;
  createError: string | null;
  knownComponents: string[];
  knownPackages: string[];
  mutating: boolean;
  onDraftChange: (updater: ManagedAccountDraft | ((prev: ManagedAccountDraft) => ManagedAccountDraft)) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <dialog
      ref={dialogRef}
      className="zn-dialog"
      aria-labelledby="create-member-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="zn-dialog-head">
        <div>
          <h1 id="create-member-title" className="zn-card-title">新建成员账号</h1>
          <p className="zn-card-subtitle">用户名创建后不可更改，按 ASCII 小写规范化</p>
        </div>
        <button type="button" className="zn-icon-btn" aria-label="关闭对话框" onClick={onClose}>
          ×
        </button>
      </div>

      <form className="zn-stack" onSubmit={onSubmit}>
        {createError ? <p className="access-error" role="alert">{createError}</p> : null}

        <div className="zn-field-row">
          <label className="zn-field">
            <span className="zn-field-label">用户名</span>
            <input
              className="zn-input zn-input-mono"
              value={draft.username}
              autoComplete="off"
              autoFocus
              required
              placeholder="例如 zhang.san"
              onChange={(e) => onDraftChange({ ...draft, username: e.target.value })}
            />
          </label>
          <label className="zn-field">
            <span className="zn-field-label">显示名</span>
            <input
              className="zn-input"
              value={draft.displayName}
              required
              placeholder="例如 张三"
              onChange={(e) => onDraftChange({ ...draft, displayName: e.target.value })}
            />
          </label>
        </div>

        <div className="zn-field">
          <span className="zn-field-label">业务角色</span>
          <div className="zn-role-cards">
            {ALL_ROLES.map((role) => {
              const active = draft.roles.includes(role);
              return (
                <button
                  key={role}
                  type="button"
                  className="zn-role-card"
                  aria-pressed={active}
                  onClick={() =>
                    onDraftChange((prev) => ({
                      ...prev,
                      roles: toggleRoleSelection(prev.roles, role),
                    }))
                  }
                >
                  <div className="zn-role-card-head">
                    <span className="zn-role-card-title">{ROLE_META[role].label}</span>
                    <span className="zn-role-card-check" aria-hidden="true">
                      {active ? <ZnIcon name="check" size={12} color="#FFFFFF" /> : null}
                    </span>
                  </div>
                  <span className="zn-role-card-desc">{ROLE_META[role].desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="zn-field">
          <span className="zn-field-label">管理与分类授权</span>
          <div className="zn-role-cards">
            <button
              type="button"
              className="zn-role-card"
              aria-pressed={Boolean(draft.canManageCategories || draft.delegatedAdmin)}
              onClick={() =>
                onDraftChange((prev) => ({
                  ...prev,
                  canManageCategories: !prev.canManageCategories,
                }))
              }
            >
              <div className="zn-role-card-head">
                <span className="zn-role-card-title">组件分类管理</span>
                <span className="zn-role-card-check" aria-hidden="true">
                  {draft.canManageCategories || draft.delegatedAdmin ? <ZnIcon name="check" size={12} color="#FFFFFF" /> : null}
                </span>
              </div>
              <span className="zn-role-card-desc">允许新增、编辑与启停组件分类</span>
            </button>
            {isSuperAdmin ? (
              <button
                type="button"
                className="zn-role-card"
                aria-pressed={Boolean(draft.delegatedAdmin)}
                onClick={() =>
                  onDraftChange((prev) => ({
                    ...prev,
                    delegatedAdmin: !prev.delegatedAdmin,
                  }))
                }
              >
                <div className="zn-role-card-head">
                  <span className="zn-role-card-title">下级管理员</span>
                  <span className="zn-role-card-check" aria-hidden="true">
                    {draft.delegatedAdmin ? <ZnIcon name="check" size={12} color="#FFFFFF" /> : null}
                  </span>
                </div>
                <span className="zn-role-card-desc">可管理普通成员与组件分类（不可动系统接入配置与管理员）</span>
              </button>
            ) : null}
          </div>
        </div>

        <GrantsEditor
          componentGrants={draft.componentGrants}
          packageGrants={draft.packageGrants}
          knownComponents={knownComponents}
          knownPackages={knownPackages}
          disabled={mutating}
          onChangeComponents={(next) => onDraftChange((prev) => ({ ...prev, componentGrants: next }))}
          onChangePackages={(next) => onDraftChange((prev) => ({ ...prev, packageGrants: next }))}
        />

        <div className="zn-dialog-actions">
          <button type="button" className="zn-btn" disabled={mutating} onClick={onClose}>
            取消
          </button>
          <button type="submit" className="zn-btn zn-btn-primary" disabled={mutating}>
            {mutating ? '正在创建…' : '创建账号'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
