'use client';

import type {
  ManagedAccountComponentGrant,
  ManagedAccountDetail,
  ManagedAccountRole,
} from '@company/contracts';
import {
  CREDENTIAL_LABELS,
  SYNC_LABELS,
  mutateManagedAccount,
  setManagedAccountPassword,
} from '../lib/managed-accounts-client';
import { TabList, TabPanel } from '../lib/design/tabs';
import { ZnIcon } from '../lib/design/icons';
import { GrantsEditor } from './GrantsEditor';
import {
  ALL_ROLES,
  ROLE_META,
  generateStrongPassword,
  initialsOf,
  toggleRoleSelection,
} from './users-helpers';

export function MemberInspectorCard({
  selectedId,
  selectedDetail,
  detailLoading,
  isSuperAdmin,
  inspectorTab,
  onInspectorTabChange,
  editDisplayName,
  editRoles,
  editDelegatedAdmin,
  editCanManageCategories,
  editComponents,
  editPackages,
  knownComponents,
  knownPackages,
  password,
  showPassword,
  confirmDisable,
  mutating,
  isDirty,
  changeSummary,
  onEditDisplayNameChange,
  onEditRolesChange,
  onEditDelegatedAdminChange,
  onEditCanManageCategoriesChange,
  onEditComponentsChange,
  onEditPackagesChange,
  onPasswordChange,
  onShowPasswordChange,
  onConfirmDisableChange,
  onResetEditor,
  onSavePermissions,
  onRunMutation,
}: {
  selectedId: string | null;
  selectedDetail: ManagedAccountDetail | null;
  detailLoading: boolean;
  isSuperAdmin: boolean;
  inspectorTab: 'profile' | 'permissions' | 'security';
  onInspectorTabChange: (tab: 'profile' | 'permissions' | 'security') => void;
  editDisplayName: string;
  editRoles: ManagedAccountRole[];
  editDelegatedAdmin: boolean;
  editCanManageCategories: boolean;
  editComponents: ManagedAccountComponentGrant[];
  editPackages: string[];
  knownComponents: string[];
  knownPackages: string[];
  password: string;
  showPassword: boolean;
  confirmDisable: boolean;
  mutating: boolean;
  isDirty: boolean;
  changeSummary: string[];
  onEditDisplayNameChange: (value: string) => void;
  onEditRolesChange: (updater: (prev: ManagedAccountRole[]) => ManagedAccountRole[]) => void;
  onEditDelegatedAdminChange: (value: boolean) => void;
  onEditCanManageCategoriesChange: (value: boolean) => void;
  onEditComponentsChange: (next: ManagedAccountComponentGrant[]) => void;
  onEditPackagesChange: (next: string[]) => void;
  onPasswordChange: (value: string) => void;
  onShowPasswordChange: (next: boolean) => void;
  onConfirmDisableChange: (next: boolean) => void;
  onResetEditor: (detail: ManagedAccountDetail) => void;
  onSavePermissions: () => Promise<ManagedAccountDetail | null>;
  onRunMutation: (operation: () => Promise<ManagedAccountDetail>, message: string) => Promise<ManagedAccountDetail | null>;
}) {
  const targetLocked = Boolean(selectedDetail?.administrator) || (Boolean(selectedDetail?.delegatedAdmin) && !isSuperAdmin);
  return (
    <section className="zn-card zn-inspector" aria-label="成员详情">
      {!selectedId ? (
        <div className="zn-empty-state">
          <ZnIcon name="users" size={28} color="var(--ap-text-tertiary)" />
          <h2 className="zn-card-title">选择一名成员</h2>
          <p className="zn-card-subtitle">在左侧列表中点击任意成员，即可查看并编辑其角色、组件授权、包授权与账号安全设置。</p>
        </div>
      ) : detailLoading ? (
        <div className="zn-empty-state">
          <p className="zn-card-subtitle">正在读取成员详情…</p>
        </div>
      ) : !selectedDetail ? (
        <div className="zn-empty-state">
          <p className="zn-card-subtitle">无法加载成员详情，请重新选择。</p>
        </div>
      ) : (
        <div className="zn-stack">
          <div className="zn-inspector-header">
            <span className="zn-member-avatar zn-member-avatar-lg" aria-hidden="true">
              {initialsOf(selectedDetail.displayName || selectedDetail.username)}
            </span>
            <div className="zn-inspector-title">
              <div className="zn-row" style={{ gap: 8 }}>
                <h2 className="zn-card-title">{selectedDetail.displayName}</h2>
                <span className={`zn-badge ${selectedDetail.enabled ? 'zn-badge-success' : 'zn-badge-danger'}`}>
                  <span className="zn-badge-dot" />
                  {selectedDetail.enabled ? '启用' : '停用'}
                </span>
              </div>
              <p className="zn-card-subtitle">
                <code>@{selectedDetail.username}</code> · {CREDENTIAL_LABELS[selectedDetail.credentialState]} · {SYNC_LABELS[selectedDetail.syncState]}
              </p>
            </div>
          </div>

          <TabList
            id="member-editor"
            label="成员配置分区"
            value={inspectorTab}
            onChange={onInspectorTabChange}
            tabs={[
              { value: 'profile', label: '基本资料' },
              { value: 'permissions', label: '角色与资产授权' },
              { value: 'security', label: '密码与安全' },
            ]}
          />
          <TabPanel id="member-editor" value={inspectorTab} active>
            {inspectorTab !== 'security' ? (
              <div className="zn-stack">
                {inspectorTab === 'profile' ? (
                  <>
                    <p className="zn-hint">
                      用户名：@{selectedDetail.username} · {selectedDetail.administrator ? '超级管理员（部署级，独占系统接入配置）' : selectedDetail.delegatedAdmin ? '下级管理员（可管理普通成员与组件分类）' : '普通成员'}
                    </p>
                    <label className="zn-field">
                      <span className="zn-field-label">显示名</span>
                      <input
                        className="zn-input"
                        value={editDisplayName}
                        disabled={mutating || targetLocked}
                        onChange={(e) => onEditDisplayNameChange(e.target.value)}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <p className="zn-hint">角色决定能做什么，组件与包授权决定能操作哪些资产；业务角色不等于全库授权。</p>
                    <div className="zn-field">
                      <span className="zn-field-label">业务角色（可多选）</span>
                      <div className="zn-role-cards">
                        {ALL_ROLES.map((role) => {
                          const active = editRoles.includes(role);
                          return (
                            <button
                              key={role}
                              type="button"
                              className="zn-role-card"
                              aria-pressed={active}
                              disabled={mutating || targetLocked}
                              onClick={() => onEditRolesChange((prev) => toggleRoleSelection(prev, role))}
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
                      <span className="zn-field-label">管理与分类授权（独立开关）</span>
                      <div className="zn-role-cards">
                        <button
                          type="button"
                          className="zn-role-card"
                          aria-pressed={editCanManageCategories || editDelegatedAdmin || selectedDetail.administrator}
                          disabled={mutating || targetLocked}
                          onClick={() => onEditCanManageCategoriesChange(!editCanManageCategories)}
                        >
                          <div className="zn-role-card-head">
                            <span className="zn-role-card-title">组件分类管理</span>
                            <span className="zn-role-card-check" aria-hidden="true">
                              {editCanManageCategories || editDelegatedAdmin || selectedDetail.administrator ? <ZnIcon name="check" size={12} color="#FFFFFF" /> : null}
                            </span>
                          </div>
                          <span className="zn-role-card-desc">允许进入「分类管理」新增、编辑与启停组件分类</span>
                        </button>
                        <button
                          type="button"
                          className="zn-role-card"
                          aria-pressed={editDelegatedAdmin}
                          disabled={mutating || !isSuperAdmin || selectedDetail.administrator}
                          onClick={() => onEditDelegatedAdminChange(!editDelegatedAdmin)}
                        >
                          <div className="zn-role-card-head">
                            <span className="zn-role-card-title">下级管理员</span>
                            <span className="zn-role-card-check" aria-hidden="true">
                              {editDelegatedAdmin ? <ZnIcon name="check" size={12} color="#FFFFFF" /> : null}
                            </span>
                          </div>
                          <span className="zn-role-card-desc">
                            {isSuperAdmin
                              ? '可管理普通成员与组件分类；不可修改系统接入配置及管理员账号'
                              : '仅超级管理员可授予或收回下级管理员权限'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <GrantsEditor
                      componentGrants={editComponents}
                      packageGrants={editPackages}
                      knownComponents={knownComponents}
                      knownPackages={knownPackages}
                      disabled={mutating || targetLocked}
                      onChangeComponents={onEditComponentsChange}
                      onChangePackages={onEditPackagesChange}
                    />
                  </>
                )}
              </div>
            ) : (
              <div className="zn-stack">
                {selectedDetail.administrator ? (
                  <p className="zn-notice" role="note">
                    <ZnIcon name="shield" size={16} color="currentColor" />
                    超级管理员账号受部署清单保护，无法在此修改、停用或重置口令。
                  </p>
                ) : targetLocked ? (
                  <p className="zn-notice" role="note">
                    <ZnIcon name="shield" size={16} color="currentColor" />
                    下级管理员账号仅可由超级管理员修改、停用或重置口令。
                  </p>
                ) : null}

                {selectedDetail.credentialState === 'uncertain' ? (
                  <p className="access-error" role="alert">
                    上次密码重置的远端结果不确定（待运维核实），平台已保持本地拒绝并锁定并发改密。请先核实身份服务状态后再执行受控恢复。
                  </p>
                ) : selectedDetail.syncState === 'failed' ? (
                  <p className="access-error" role="alert">
                    身份目录同步未完成（状态：同步失败），本地权限收紧已生效；请核查同名冲突或身份服务连通性。
                  </p>
                ) : null}

                <form
                  className="zn-security-box zn-stack-sm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (password.length < 14 || selectedDetail.credentialState === 'uncertain') return;
                    void onRunMutation(
                      () => setManagedAccountPassword(selectedDetail.id, selectedDetail.desiredRevision, password),
                      '临时密码已设置，成员下次登录需立即更换。',
                    );
                  }}
                >
                  <div className="zn-row zn-row-between">
                    <span className="zn-field-label">设置临时密码</span>
                    <button
                      type="button"
                      className="zn-link-btn"
                      disabled={mutating || targetLocked || selectedDetail.credentialState === 'uncertain'}
                      onClick={() => {
                        onPasswordChange(generateStrongPassword());
                        onShowPasswordChange(true);
                      }}
                    >
                      自动生成 16 位强密码
                    </button>
                  </div>
                  <div className="zn-row" style={{ gap: 8 }}>
                    <input
                      className="zn-input zn-input-mono"
                      style={{ flex: 1 }}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="至少 14 个字符"
                      value={password}
                      disabled={mutating || targetLocked || selectedDetail.credentialState === 'uncertain'}
                      onChange={(e) => onPasswordChange(e.target.value)}
                    />
                    <button
                      type="button"
                      className="zn-btn"
                      onClick={() => onShowPasswordChange(!showPassword)}
                    >
                      {showPassword ? '隐藏' : '显示'}
                    </button>
                  </div>
                  <div className="zn-row zn-row-between">
                    <span className="zn-hint">
                      当前长度：{password.length} / 14 字符 · 仅本次请求传输，不明文留存
                    </span>
                    <button
                      type="submit"
                      className="zn-btn zn-btn-primary"
                      disabled={mutating || targetLocked || selectedDetail.credentialState === 'uncertain' || password.length < 14}
                    >
                      设置临时密码
                    </button>
                  </div>
                </form>

                <div className="zn-security-box zn-stack-sm">
                  <span className="zn-field-label">会话与生命周期控制</span>
                  <div className="zn-row zn-row-between">
                    <div>
                      <div className="zn-check-label">强制重新登录</div>
                      <div className="zn-hint">立即作废该成员当前的 Web / CLI 会话与预览授权</div>
                    </div>
                    <button
                      type="button"
                      className="zn-btn"
                      disabled={mutating || targetLocked}
                      onClick={() =>
                        void onRunMutation(
                          () => mutateManagedAccount(selectedDetail.id, 'force-logout', { expectedRevision: selectedDetail.desiredRevision }),
                          '已强制该成员重新登录，原有会话已失效。',
                        )
                      }
                    >
                      强制下线
                    </button>
                  </div>

                  <div className="zn-row zn-row-between" style={{ paddingTop: 10, borderTop: '1px solid var(--ap-border)' }}>
                    <div>
                      <div className="zn-check-label">{selectedDetail.enabled ? '停用账号' : '恢复账号'}</div>
                      <div className="zn-hint">
                        {selectedDetail.enabled ? '停用后所有凭据立即失效，可随时恢复' : '恢复该成员的登录与已分配权限'}
                      </div>
                    </div>
                    {selectedDetail.enabled ? (
                      confirmDisable ? (
                        <div className="zn-row" style={{ gap: 6 }}>
                          <button type="button" className="zn-btn" disabled={mutating} onClick={() => onConfirmDisableChange(false)}>
                            取消
                          </button>
                          <button
                            type="button"
                            className="zn-btn zn-btn-danger"
                            disabled={mutating || targetLocked}
                            onClick={() =>
                              void onRunMutation(
                                () => mutateManagedAccount(selectedDetail.id, 'disable', { expectedRevision: selectedDetail.desiredRevision }),
                                '账号已停用，已有凭据立即失效。',
                              )
                            }
                          >
                            确认停用
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="zn-btn zn-btn-danger"
                          disabled={mutating || targetLocked}
                          onClick={() => onConfirmDisableChange(true)}
                        >
                          停用账号
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        className="zn-btn zn-btn-primary"
                        disabled={mutating || targetLocked}
                        onClick={() =>
                          void onRunMutation(
                            () => mutateManagedAccount(selectedDetail.id, 'enable', { expectedRevision: selectedDetail.desiredRevision }),
                            '账号恢复请求已提交。',
                          )
                        }
                      >
                        恢复账号
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </TabPanel>

          {isDirty ? (
            <section className="zn-change-summary" aria-label="保存前变更摘要">
              <h3 className="zn-field-label">待保存变更</h3>
              <ul>
                {changeSummary.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="zn-inspector-footer">
            <span className="zn-hint">{isDirty ? '有未保存的修改' : `修订 #${selectedDetail.desiredRevision}`}</span>
            <div className="zn-row" style={{ gap: 8 }}>
              {isDirty ? (
                <button
                  type="button"
                  className="zn-btn"
                  disabled={mutating}
                  onClick={() => onResetEditor(selectedDetail)}
                >
                  撤销
                </button>
              ) : null}
              <button
                type="button"
                className="zn-btn zn-btn-primary"
                disabled={mutating || targetLocked || !isDirty || !editDisplayName.trim()}
                onClick={() => void onSavePermissions()}
              >
                {mutating ? '正在保存…' : '保存更改'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
