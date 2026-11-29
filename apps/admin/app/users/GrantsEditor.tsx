'use client';

import { useState } from 'react';
import type { ManagedAccountComponentGrant } from '@company/contracts';

/** 结构化组件与包授权编辑器（支持只读 / 发布 / 维护三档权限及已知候选补全） */
export function GrantsEditor({
  componentGrants,
  packageGrants,
  knownComponents = [],
  knownPackages = [],
  disabled,
  onChangeComponents,
  onChangePackages,
}: {
  componentGrants: ManagedAccountComponentGrant[];
  packageGrants: string[];
  knownComponents?: string[];
  knownPackages?: string[];
  disabled?: boolean;
  onChangeComponents: (next: ManagedAccountComponentGrant[]) => void;
  onChangePackages: (next: string[]) => void;
}) {
  const [newCompId, setNewCompId] = useState('');
  const [newCompRead, setNewCompRead] = useState(true);
  const [newCompPublish, setNewCompPublish] = useState(false);
  const [newCompMaintain, setNewCompMaintain] = useState(false);
  const [newPkg, setNewPkg] = useState('');

  const addComponent = () => {
    const id = newCompId.trim();
    if (!id || !(newCompRead || newCompPublish || newCompMaintain)) return;
    const nextGrant: ManagedAccountComponentGrant = {
      componentId: id,
      ...(newCompRead ? { canRead: true } : {}),
      canPublish: newCompPublish,
      canMaintain: newCompMaintain,
    };
    const existing = componentGrants.find((g) => g.componentId === id);
    if (existing) {
      onChangeComponents(componentGrants.map((g) => (g.componentId === id ? nextGrant : g)));
    } else {
      onChangeComponents([...componentGrants, nextGrant]);
    }
    setNewCompId('');
  };

  const addPackage = () => {
    const name = newPkg.trim();
    if (!name || packageGrants.includes(name)) return;
    onChangePackages([...packageGrants, name]);
    setNewPkg('');
  };

  return (
    <div className="zn-stack-sm" style={{ gap: 16 }}>
      <div className="zn-field">
        <span className="zn-field-label">组件授权（{componentGrants.length}）</span>
        {componentGrants.length > 0 ? (
          <div className="zn-grant-list">
            {componentGrants.map((grant) => (
              <div className="zn-grant-row" key={grant.componentId}>
                <span className="zn-table-cell-mono zn-table-cell-strong">{grant.componentId}</span>
                <div className="zn-row" style={{ gap: 6 }}>
                  <label className="zn-grant-check">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={Boolean(grant.canRead)}
                      onChange={(e) => {
                        const nextRead = e.target.checked;
                        if (!(nextRead || grant.canPublish || grant.canMaintain)) return;
                        onChangeComponents(
                          componentGrants.map((g) =>
                            g.componentId === grant.componentId
                              ? { componentId: g.componentId, ...(nextRead ? { canRead: true } : {}), canPublish: g.canPublish, canMaintain: g.canMaintain }
                              : g,
                          ),
                        );
                      }}
                    />
                    读取
                  </label>
                  <label className="zn-grant-check">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={grant.canPublish}
                      onChange={(e) => {
                        const nextPub = e.target.checked;
                        if (!(Boolean(grant.canRead) || nextPub || grant.canMaintain)) return;
                        onChangeComponents(
                          componentGrants.map((g) => (g.componentId === grant.componentId ? { ...g, canPublish: nextPub } : g)),
                        );
                      }}
                    />
                    发布
                  </label>
                  <label className="zn-grant-check">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={grant.canMaintain}
                      onChange={(e) => {
                        const nextMaint = e.target.checked;
                        if (!(Boolean(grant.canRead) || grant.canPublish || nextMaint)) return;
                        onChangeComponents(
                          componentGrants.map((g) => (g.componentId === grant.componentId ? { ...g, canMaintain: nextMaint } : g)),
                        );
                      }}
                    />
                    维护
                  </label>
                  <button
                    type="button"
                    className="zn-icon-btn"
                    aria-label={`移除组件 ${grant.componentId}`}
                    disabled={disabled}
                    onClick={() => onChangeComponents(componentGrants.filter((g) => g.componentId !== grant.componentId))}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="zn-hint">尚未分配组件级发布或维护权限。</p>
        )}
        <div className="zn-grant-add">
          <input
            className="zn-input zn-input-mono"
            style={{ minHeight: 34 }}
            list="zn-known-components"
            value={newCompId}
            disabled={disabled}
            placeholder="输入或选择组件 ID，如 line"
            aria-label="新增组件授权 ID"
            onChange={(e) => setNewCompId(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addComponent();
              }
            }}
          />
          <datalist id="zn-known-components">
            {knownComponents.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
          <label className="zn-grant-check">
            <input type="checkbox" disabled={disabled} checked={newCompRead} onChange={(e) => setNewCompRead(e.target.checked)} />
            读取
          </label>
          <label className="zn-grant-check">
            <input type="checkbox" disabled={disabled} checked={newCompPublish} onChange={(e) => setNewCompPublish(e.target.checked)} />
            发布
          </label>
          <label className="zn-grant-check">
            <input type="checkbox" disabled={disabled} checked={newCompMaintain} onChange={(e) => setNewCompMaintain(e.target.checked)} />
            维护
          </label>
          <button type="button" className="zn-btn" disabled={disabled || !newCompId.trim() || !(newCompRead || newCompPublish || newCompMaintain)} onClick={addComponent}>
            添加
          </button>
        </div>
      </div>

      <div className="zn-field">
        <span className="zn-field-label">NPM 包授权（{packageGrants.length}）</span>
        {packageGrants.length > 0 ? (
          <div className="zn-chip-list">
            {packageGrants.map((pkg) => (
              <span className="zn-chip" key={pkg}>
                <code>{pkg}</code>
                <button
                  type="button"
                  className="zn-chip-remove"
                  aria-label={`移除包 ${pkg}`}
                  disabled={disabled}
                  onClick={() => onChangePackages(packageGrants.filter((p) => p !== pkg))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="zn-hint">尚未分配 npm 包发布权限。</p>
        )}
        <div className="zn-grant-add">
          <input
            className="zn-input zn-input-mono"
            style={{ minHeight: 34 }}
            list="zn-known-packages"
            value={newPkg}
            disabled={disabled}
            placeholder="输入或选择包名，如 @company/charts-vue"
            aria-label="新增包授权名称"
            onChange={(e) => setNewPkg(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addPackage();
              }
            }}
          />
          <datalist id="zn-known-packages">
            {knownPackages.map((pkg) => (
              <option key={pkg} value={pkg} />
            ))}
          </datalist>
          <button type="button" className="zn-btn" disabled={disabled || !newPkg.trim()} onClick={addPackage}>
            添加包
          </button>
        </div>
      </div>
    </div>
  );
}
