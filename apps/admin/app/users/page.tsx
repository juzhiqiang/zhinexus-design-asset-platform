'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createManagedAccount,
  listManagedAccounts,
  managedAccountAudit,
  ManagedAccountApiError,
  mutateManagedAccount,
  readManagedAccount,
  type ManagedAccountDraft,
} from '../lib/managed-accounts-client';
import { TabList, TabPanel } from '../lib/design/tabs';
import { ZnIcon } from '../lib/design/icons';
import { ServiceUnavailableState } from '../lib/design/ServiceUnavailableState';
import { getStoredSession, loadCompanySession, platformApiOrigin } from '../lib/auth';
import { readPublishingOptions } from '../lib/categories-client';
import type {
  ManagedAccountComponentGrant,
  ManagedAccountDetail,
  ManagedAccountRole,
  ManagedAccountSummary,
} from '@company/contracts';
import { buildChangeSummary, emptyDraft, sameGrants, type AuditEntry } from './users-helpers';
import { MemberDirectoryCard } from './MemberDirectoryCard';
import { MemberInspectorCard } from './MemberInspectorCard';
import { CreateMemberDialog, MemberAuditCard, UnsavedChangesDialog } from './MemberDialogs';

export default function ManagedAccountsConsole() {
  const [viewTab, setViewTab] = useState<'directory' | 'audit'>('directory');
  const [accounts, setAccounts] = useState<ManagedAccountSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<ManagedAccountDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'profile' | 'permissions' | 'security'>('profile');

  // 右侧编辑缓冲状态（先改后保存，避免每次点选角色都发请求）
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editRoles, setEditRoles] = useState<ManagedAccountRole[]>([]);
  const [editComponents, setEditComponents] = useState<ManagedAccountComponentGrant[]>([]);
  const [editPackages, setEditPackages] = useState<string[]>([]);

  // 密码与安全操作状态
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);

  // 搜索防抖、状态筛选与服务端分页
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [totalAccounts, setTotalAccounts] = useState(0);

  // 列表 / 操作状态
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // 审计日志
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // 新建成员原生 <dialog>
  const createDialogRef = useRef<HTMLDialogElement | null>(null);
  const [draft, setDraft] = useState<ManagedAccountDraft>(emptyDraft);
  const [createError, setCreateError] = useState<string | null>(null);
  const [knownComponents, setKnownComponents] = useState<string[]>([]);
  const [knownPackages, setKnownPackages] = useState<string[]>([]);

  const [pendingChange, setPendingChange] = useState<{ run: () => void | Promise<void> } | null>(null);
  const dirtyDialogRef = useRef<HTMLDialogElement | null>(null);
  const leavingRef = useRef(false);
  const accessDeniedRef = useRef(false);
  const accessEpochRef = useRef(0);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [editDelegatedAdmin, setEditDelegatedAdmin] = useState(false);
  const [editCanManageCategories, setEditCanManageCategories] = useState(false);

  const handleFailure = useCallback((failure: unknown, fallback: string) => {
    const status = failure instanceof ManagedAccountApiError ? failure.status : undefined;
    if (status === 401 || status === 403) {
      accessDeniedRef.current = true;
      accessEpochRef.current += 1;
      setAccounts([]);
      setTotalAccounts(0);
      setSelectedId(null);
      setSelectedDetail(null);
      setEditDisplayName('');
      setEditRoles([]);
      setEditDelegatedAdmin(false);
      setEditCanManageCategories(false);
      setEditComponents([]);
      setEditPackages([]);
      setPassword('');
      setShowPassword(false);
      setConfirmDisable(false);
      setAudit([]);
      setKnownComponents([]);
      setKnownPackages([]);
      setDraft(emptyDraft);
      setCreateError(null);
      setNotice(null);
      setQueryInput('');
      setDebouncedQuery('');
      setPage(1);
      setViewTab('directory');
      setInspectorTab('profile');
      setPendingChange(null);
      dirtyDialogRef.current?.close();
      createDialogRef.current?.close();
    }
    setError({ status, message: failure instanceof Error ? failure.message : fallback });
  }, []);

  useEffect(() => {
    let active = true;
    const stored = getStoredSession();
    if (stored?.administrator !== undefined) setIsSuperAdmin(Boolean(stored.administrator));
    void loadCompanySession().then((session) => {
      if (active && session) setIsSuperAdmin(Boolean(session.administrator));
    });
    const session = stored;
    if (!session) return () => { active = false; };
    const controller = new AbortController();
    const epoch = accessEpochRef.current;
    void readPublishingOptions({ apiUrl: platformApiOrigin, token: session.token, signal: controller.signal })
      .then((opts) => {
        if (accessDeniedRef.current || epoch !== accessEpochRef.current) return;
        setKnownComponents(opts.components.map((c) => c.componentId));
        setKnownPackages(opts.packages);
      })
      .catch(() => { });
    return () => { active = false; controller.abort(); };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(queryInput.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [queryInput]);

  const hydrateEditor = useCallback((detail: ManagedAccountDetail) => {
    setSelectedDetail(detail);
    setEditDisplayName(detail.displayName);
    setEditRoles([...detail.roles]);
    setEditDelegatedAdmin(Boolean(detail.delegatedAdmin));
    setEditCanManageCategories(Boolean(detail.canManageCategories));
    setEditComponents(detail.componentGrants.map((g) => ({ ...g })));
    setEditPackages([...detail.packageGrants]);
    setConfirmDisable(false);
    setPassword('');
  }, []);

  const selectAccount = useCallback(
    async (id: string) => {
      if (accessDeniedRef.current) return;
      const epoch = accessEpochRef.current;
      setDetailLoading(true);
      setNotice(null);
      setConfirmDisable(false);
      try {
        const detail = await readManagedAccount(id);
        if (accessDeniedRef.current || epoch !== accessEpochRef.current) return;
        setSelectedId(id);
        hydrateEditor(detail);
      } catch (failure) {
        handleFailure(failure, '读取成员详情失败。');
      } finally {
        setDetailLoading(false);
      }
    },
    [hydrateEditor, handleFailure],
  );

  const reload = useCallback(async (retry = false) => {
    if (accessDeniedRef.current && !retry) return;
    const epoch = accessEpochRef.current;
    setLoading(true);
    setError(null);
    try {
      const list = await listManagedAccounts({
        ...(debouncedQuery ? { query: debouncedQuery } : {}),
        ...(statusFilter === 'all' ? {} : { enabled: statusFilter === 'enabled' }),
        page,
        pageSize,
      });
      if (epoch !== accessEpochRef.current) return;
      accessDeniedRef.current = false;
      setAccounts(list.items);
      setTotalAccounts(list.total);
    } catch (failure) {
      handleFailure(failure, '读取成员列表失败。');
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, statusFilter, page, pageSize, handleFailure]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const loadAudit = useCallback(async () => {
    if (accessDeniedRef.current) return;
    const epoch = accessEpochRef.current;
    setAuditLoading(true);
    try {
      const value = await managedAccountAudit();
      if (accessDeniedRef.current || epoch !== accessEpochRef.current) return;
      setAudit(value.items);
    } catch (failure) {
      handleFailure(failure, '读取操作记录失败。');
    } finally {
      setAuditLoading(false);
    }
  }, [handleFailure]);

  useEffect(() => {
    if (viewTab === 'audit') {
      void loadAudit();
    }
  }, [viewTab, loadAudit]);

  const totalPages = Math.max(1, Math.ceil(totalAccounts / pageSize));

  const metrics = useMemo(() => {
    const enabled = accounts.filter((item) => item.enabled).length;
    const passwordPending = accounts.filter((item) => item.credentialState === 'unset').length;
    const latest = accounts.reduce<string | null>((best, item) => (!best || item.updatedAt > best ? item.updatedAt : best), null);
    return {
      total: Math.max(totalAccounts, accounts.length),
      enabled,
      enabledRatio: accounts.length ? Math.round((enabled / accounts.length) * 100) : 0,
      passwordPending,
      latestTime: latest ? new Date(latest).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—',
      latestDate: latest ? new Date(latest).toLocaleDateString('zh-CN') : '本页暂无更新',
    };
  }, [accounts, totalAccounts]);

  const isDirty = useMemo(() => {
    if (!selectedDetail) return false;
    if (editDisplayName.trim() !== selectedDetail.displayName) return true;
    if (editRoles.length !== selectedDetail.roles.length || !editRoles.every((r) => selectedDetail.roles.includes(r))) return true;
    if (editDelegatedAdmin !== Boolean(selectedDetail.delegatedAdmin)) return true;
    if (editCanManageCategories !== Boolean(selectedDetail.canManageCategories)) return true;
    if (!sameGrants(editComponents, selectedDetail.componentGrants)) return true;
    if (editPackages.length !== selectedDetail.packageGrants.length || !editPackages.every((p, i) => p === selectedDetail.packageGrants[i])) return true;
    return false;
  }, [selectedDetail, editDisplayName, editRoles, editDelegatedAdmin, editCanManageCategories, editComponents, editPackages]);

  const runMutation = async (operation: () => Promise<ManagedAccountDetail>, message: string) => {
    if (accessDeniedRef.current) return null;
    const epoch = accessEpochRef.current;
    setMutating(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await operation();
      if (accessDeniedRef.current || epoch !== accessEpochRef.current) return null;
      hydrateEditor(updated);
      setAccounts((prev) =>
        prev.some((item) => item.id === updated.id)
          ? prev.map((item) => (item.id === updated.id ? updated : item))
          : [updated, ...prev],
      );
      setNotice(message);
      return updated;
    } catch (failure) {
      handleFailure(failure, '操作失败，请刷新后重试。');
      return null;
    } finally {
      setMutating(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!selectedDetail || !editDisplayName.trim() || editRoles.length === 0) return null;
    return runMutation(
      () =>
        mutateManagedAccount(selectedDetail.id, 'update', {
          expectedRevision: selectedDetail.desiredRevision,
          displayName: editDisplayName.trim(),
          roles: editRoles,
          ...(isSuperAdmin ? { delegatedAdmin: editDelegatedAdmin } : {}),
          canManageCategories: editCanManageCategories,
          componentGrants: editComponents,
          packageGrants: editPackages,
        }),
      '成员资料与权限已保存。',
    );
  };

  const showCreateDialog = () => {
    setDraft(emptyDraft);
    setCreateError(null);
    createDialogRef.current?.showModal();
  };

  const changeSummary = useMemo(
    () => buildChangeSummary(selectedDetail, editDisplayName, editRoles, editComponents, editPackages, editDelegatedAdmin, editCanManageCategories),
    [selectedDetail, editDisplayName, editRoles, editComponents, editPackages, editDelegatedAdmin, editCanManageCategories],
  );

  const requestChange = (run: () => void | Promise<void>) => {
    if (accessDeniedRef.current || mutating || detailLoading) return;
    if (isDirty) setPendingChange({ run });
    else return run();
  };
  const openCreateDialog = () => requestChange(showCreateDialog);
  const cancelChange = () => { dirtyDialogRef.current?.close(); setPendingChange(null); };
  const continueChange = async (save: boolean) => {
    if (accessDeniedRef.current || !pendingChange || mutating) return;
    if (save && !await handleSavePermissions()) return;
    if (!save && selectedDetail) hydrateEditor(selectedDetail);
    const run = pendingChange.run;
    setPendingChange(null);
    dirtyDialogRef.current?.close();
    await run();
  };

  useEffect(() => {
    if (pendingChange && !dirtyDialogRef.current?.open) dirtyDialogRef.current?.showModal();
  }, [pendingChange]);

  useEffect(() => {
    if (!isDirty) return;
    leavingRef.current = false;
    const beforeUnload = (event: BeforeUnloadEvent) => { if (leavingRef.current) return; event.preventDefault(); event.returnValue = ''; };
    const onLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(target instanceof HTMLAnchorElement) || target.download || (target.target && target.target !== '_self')) return;
      const url = new URL(target.href, window.location.href);
      if (url.origin !== window.location.origin || url.href === window.location.href || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      requestChange(() => { leavingRef.current = true; window.location.assign(url.href); });
    };
    const onNavigation = (event: Event) => {
      const navigation = event as CustomEvent<{ proceed: () => void | Promise<void> }>;
      if (event.defaultPrevented || typeof navigation.detail?.proceed !== 'function') return;
      event.preventDefault();
      requestChange(async () => { leavingRef.current = true; await navigation.detail.proceed(); });
    };
    window.addEventListener('zhinexus:before-admin-navigation', onNavigation);
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', onLink, true);
    return () => {
      window.removeEventListener('zhinexus:before-admin-navigation', onNavigation);
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', onLink, true);
    };
  }, [isDirty, mutating, detailLoading]);

  const closeCreateDialog = () => {
    createDialogRef.current?.close();
  };

  const handleCreateSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (accessDeniedRef.current) return;
    const epoch = accessEpochRef.current;
    if (!draft.username.trim() || !draft.displayName.trim() || draft.roles.length === 0) {
      setCreateError('请填写用户名、显示名，并至少选择一个业务角色。');
      return;
    }
    setMutating(true);
    setCreateError(null);
    try {
      const created = await createManagedAccount({
        ...draft,
        username: draft.username.trim(),
        displayName: draft.displayName.trim(),
        ...(isSuperAdmin ? {} : { delegatedAdmin: false }),
      });
      if (accessDeniedRef.current || epoch !== accessEpochRef.current) return;
      closeCreateDialog();
      setSelectedId(created.id);
      hydrateEditor(created);
      setInspectorTab('security');
      setNotice(`成员 ${created.username} 已创建，请立即为其设置临时密码。`);
      await reload();
    } catch (failure) {
      if (failure instanceof ManagedAccountApiError && (failure.status === 401 || failure.status === 403)) handleFailure(failure, '创建账号失败。');
      else setCreateError(failure instanceof Error ? failure.message : '创建账号失败，请检查填写内容。');
    } finally {
      setMutating(false);
    }
  };

  return (
    <main>
      <div className="zn-page-header access-heading">
        <div className="zn-header-copy">
          <p className="eyebrow">05 / IDENTITY LEDGER</p>
          <h1>成员与权限</h1>
          <p className="lead">统一管理成员角色、组件与包级授权、临时密码及会话安全，所有变更自动写入审计轨迹。</p>
        </div>
        <div className="zn-header-actions">
          <button type="button" className="zn-btn" disabled={loading || mutating} onClick={() => void reload(true)}>
            <ZnIcon name="refresh-cw" size={14} color="currentColor" />
            刷新列表
          </button>
          <button type="button" className="zn-btn zn-btn-primary" disabled={mutating || error?.status === 401 || error?.status === 403} onClick={openCreateDialog}>
            <ZnIcon name="plus" size={15} color="currentColor" />
            新建成员
          </button>
        </div>
      </div>

      {error?.status === 401 || error?.status === 403 || (!selectedDetail && error?.status === 503) ? (
        <ServiceUnavailableState status={error.status} title={error.status === 401 ? '登录已失效' : undefined} message={error.message} onRetry={() => void reload(true)} />
      ) : (
        <>
          {error ? <p className="access-error" role="alert">{error.message}</p> : null}
          {notice ? <p className="access-message" role="status">{notice}</p> : null}

          <div className="zn-metrics">
            <div className="zn-metric">
              <span className="zn-metric-copy">
                <span className="zn-metric-label">成员账号</span>
                <span className="zn-metric-value">{metrics.total}</span>
                <span className="zn-hint">当前筛选结果总数</span>
              </span>
            </div>
            <div className="zn-metric">
              <span className="zn-metric-copy">
                <span className="zn-metric-label">本页已启用</span>
                <span className="zn-metric-value">{metrics.enabled}</span>
                <span className="zn-hint">本页占比 {metrics.enabledRatio}%</span>
              </span>
            </div>
            <div className="zn-metric">
              <span className="zn-metric-copy">
                <span className="zn-metric-label">本页待设置密码</span>
                <span className="zn-metric-value">{metrics.passwordPending}</span>
                <span className="zn-hint">{metrics.passwordPending > 0 ? '需设置临时密码激活' : '本页全部已设置'}</span>
              </span>
            </div>
            <div className="zn-metric">
              <span className="zn-metric-copy">
                <span className="zn-metric-label">本页最近更新</span>
                <span className="zn-metric-value">{metrics.latestTime}</span>
                <span className="zn-hint">{metrics.latestDate}</span>
              </span>
            </div>
          </div>

          <TabList
            id="members-view"
            label="成员管理视图"
            value={viewTab}
            onChange={(value) => requestChange(() => setViewTab(value))}
            tabs={[{ value: 'directory', label: '成员目录' }, { value: 'audit', label: '操作审计' }]}
          />
          <TabPanel id="members-view" value={viewTab} active>
            {viewTab === 'directory' ? (
              <div className="zn-users-workspace zn-settings-workspace">
                <MemberDirectoryCard
                  accounts={accounts}
                  selectedId={selectedId}
                  queryInput={queryInput}
                  statusFilter={statusFilter}
                  page={page}
                  totalPages={totalPages}
                  totalAccounts={totalAccounts}
                  loading={loading}
                  mutating={mutating}
                  detailLoading={detailLoading}
                  onQueryChange={setQueryInput}
                  onStatusFilterChange={(val) => {
                    setStatusFilter(val);
                    setPage(1);
                  }}
                  onSelectAccount={(id) => requestChange(() => selectAccount(id))}
                  onOpenCreateDialog={openCreateDialog}
                  onPageChange={setPage}
                />

                <MemberInspectorCard
                  selectedId={selectedId}
                  selectedDetail={selectedDetail}
                  detailLoading={detailLoading}
                  isSuperAdmin={isSuperAdmin}
                  inspectorTab={inspectorTab}
                  onInspectorTabChange={(value) => (value === 'security' ? requestChange(() => setInspectorTab(value)) : setInspectorTab(value))}
                  editDisplayName={editDisplayName}
                  editRoles={editRoles}
                  editDelegatedAdmin={editDelegatedAdmin}
                  editCanManageCategories={editCanManageCategories}
                  editComponents={editComponents}
                  editPackages={editPackages}
                  knownComponents={knownComponents}
                  knownPackages={knownPackages}
                  password={password}
                  showPassword={showPassword}
                  confirmDisable={confirmDisable}
                  mutating={mutating}
                  isDirty={isDirty}
                  changeSummary={changeSummary}
                  onEditDisplayNameChange={setEditDisplayName}
                  onEditRolesChange={setEditRoles}
                  onEditDelegatedAdminChange={setEditDelegatedAdmin}
                  onEditCanManageCategoriesChange={setEditCanManageCategories}
                  onEditComponentsChange={setEditComponents}
                  onEditPackagesChange={setEditPackages}
                  onPasswordChange={setPassword}
                  onShowPasswordChange={setShowPassword}
                  onConfirmDisableChange={setConfirmDisable}
                  onResetEditor={hydrateEditor}
                  onSavePermissions={handleSavePermissions}
                  onRunMutation={runMutation}
                />
              </div>
            ) : (
              <MemberAuditCard audit={audit} auditLoading={auditLoading} onReload={() => void loadAudit()} />
            )}
          </TabPanel>
        </>
      )}

      {pendingChange ? (
        <UnsavedChangesDialog
          dialogRef={dirtyDialogRef}
          changeSummary={changeSummary}
          errorMessage={error?.message}
          mutating={mutating}
          canSave={Boolean(editDisplayName.trim() && editRoles.length > 0)}
          onCancel={cancelChange}
          onContinue={continueChange}
        />
      ) : null}

      <CreateMemberDialog
        dialogRef={createDialogRef}
        draft={draft}
        isSuperAdmin={isSuperAdmin}
        createError={createError}
        knownComponents={knownComponents}
        knownPackages={knownPackages}
        mutating={mutating}
        onDraftChange={setDraft}
        onClose={closeCreateDialog}
        onSubmit={handleCreateSubmit}
      />
    </main>
  );
}
