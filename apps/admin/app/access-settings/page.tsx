'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ACCESS_CHECKS,
  validateAccessConfig,
  type AccessAction,
  type AccessSection,
  type AccessSettingsView,
  type OidcAccessConfig,
  type PreviewAccessConfig,
} from '@company/contracts';
import { platformApiOrigin } from '../lib/auth';
import { accessSettings, AccessSettingsError, startCandidateWebLogin } from '../lib/access-settings-client';
import { TabList, TabPanel } from '../lib/design/tabs';
import { ZnIcon } from '../lib/design/icons';
import { COMMAND_MOTIFS, ZnCommandMotif } from '../lib/design/motifs';
import { ServiceUnavailableState } from '../lib/design/ServiceUnavailableState';

const emptyOidc: OidcAccessConfig = {
  issuer: '',
  audience: '',
  webClientId: '',
  cliClientId: '',
  webRedirectUri: '',
  cliRedirectUri: '',
  roleClaim: '',
  roleMapping: { reader: '', publisher: '', maintainer: '' },
};

const names: Record<string, string> = {
  discovery: '身份服务元数据',
  secret: '密钥引用',
  webLogin: '网页登录',
  cliLogin: 'CLI 登录',
  roles: '业务角色',
  revocation: '公司撤权',
  adminLogin: '管理员登录',
  dns: 'DNS 解析',
  tls: 'TLS 证书',
  routing: '入口路由',
  gateway: '网关与凭证过滤',
};

const statuses = { passed: '通过', failed: '未通过', pending: '待验证' };

const sectionMeta = {
  oidc: {
    eyebrow: '06 / ACCESS REGISTRY',
    title: '接入与配置',
    description: '管理公司 OIDC 登录与隔离预览入口。保存草稿，完成实际验证后再启用。',
    motif: COMMAND_MOTIFS[2]!,
    tabs: [
      ['oidc', '01  公司登录（OIDC）'],
      ['preview', '02  预览入口'],
    ] as const,
  },
  preview: {
    eyebrow: '06 / PREVIEW GATEWAY',
    title: '预览入口',
    description: '配置隔离预览地址与访问边界，验证凭证过滤和短期路径授权。',
    motif: COMMAND_MOTIFS[3]!,
    tabs: [
      ['oidc', '01  公司登录（OIDC）'],
      ['preview', '02  预览入口'],
    ] as const,
  },
} as const;

export default function AccessSettingsPage() {
  const [view, setView] = useState<AccessSettingsView | null>(null);
  const [section, setSection] = useState<AccessSection>('oidc');
  const [oidc, setOidc] = useState(emptyOidc);
  const [preview, setPreview] = useState<PreviewAccessConfig>({ mode: 'ip-port', previewOrigin: '' });
  const [dirtySections, setDirtySections] = useState({ oidc: false, preview: false });
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  const accessDeniedRef = useRef(false);
  const accessEpochRef = useRef(0);
  const handleFailure = (failure: unknown, fallback: string) => {
    const status = failure instanceof AccessSettingsError ? failure.status : undefined;
    if (status === 401 || status === 403) {
      accessDeniedRef.current = true;
      accessEpochRef.current += 1;
      setView(null);
      setOidc(emptyOidc);
      setPreview({ mode: 'ip-port', previewOrigin: '' });
      setDirtySections({ oidc: false, preview: false });
      setSection('oidc');
      setMessage('');
    }
    setError({ status, message: failure instanceof Error ? failure.message : fallback });
  };

  const dirty = dirtySections[section];
  const setDirty = (value: boolean) => setDirtySections((old) => ({ ...old, [section]: value }));

  const install = (next: AccessSettingsView, preserveOther = false) => {
    setView(next);
    if (!preserveOther || section === 'oidc') setOidc(next.sections.oidc.draft?.config ?? next.sections.oidc.active?.config ?? emptyOidc);
    if (!preserveOther || section === 'preview') setPreview(next.sections.preview.draft?.config ?? next.sections.preview.active?.config ?? { mode: 'ip-port', previewOrigin: '' });
    if (preserveOther) setDirty(false);
    else setDirtySections({ oidc: false, preview: false });
  };

  const reload = async () => {
    const epoch = accessEpochRef.current;
    setBusy(true);
    setError(null);
    try {
      const next = await accessSettings();
      if (epoch !== accessEpochRef.current) return;
      accessDeniedRef.current = false;
      install(next);
    } catch (e) {
      if (epoch === accessEpochRef.current) handleFailure(e, '接入服务暂时不可用。');
    } finally {
      if (epoch === accessEpochRef.current || accessDeniedRef.current) setBusy(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const mutate = async (action: AccessAction, revision?: string) => {
    if (!view || accessDeniedRef.current) return;
    const epoch = accessEpochRef.current;
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const state = view.sections[section];
      const config = section === 'oidc' ? oidc : preview;
      if (action === 'draft' && !validateAccessConfig(section, config).ok) {
        throw new Error('配置格式不正确，请检查 HTTPS 地址、客户端和回调。');
      }
      const next = await accessSettings(
        section,
        action,
        action === 'draft'
          ? { expectedGeneration: state.generation, expectedRevision: state.draft?.id ?? null, config }
          : { expectedGeneration: state.generation, revision: revision ?? state.draft?.id },
      );
      if (accessDeniedRef.current || epoch !== accessEpochRef.current) return;
      install(next, true);
      setMessage(
        action === 'draft'
          ? '草稿已保存，请运行检查。'
          : action === 'validate'
            ? '检查已完成，请查看各项结果。'
            : action === 'activate'
              ? '此版本已启用。'
              : '已恢复此前版本，并生成新的活动代数。',
      );
    } catch (e) {
      if (epoch === accessEpochRef.current) handleFailure(e, '操作失败。');
    } finally {
      if (epoch === accessEpochRef.current || accessDeniedRef.current) setBusy(false);
    }
  };

  const state = view?.sections[section];
  const draft = state?.draft;
  const required = section === 'oidc' ? ['discovery', 'secret', 'webLogin', 'cliLogin', 'roles', 'adminLogin'] : ['dns', 'tls', 'routing', 'gateway'];
  const canActivate = !!draft && !dirty && required.every((key) => draft.checks[key as keyof typeof draft.checks] === 'passed');

  const changeOidc = (key: keyof OidcAccessConfig, value: string) => {
    setOidc((old) => {
      const next = { ...old, [key]: value };
      if (key === 'secretRef' && !value) delete next.secretRef;
      return next;
    });
    setDirty(true);
  };

  const beginLogin = async (revision: string) => {
    if (accessDeniedRef.current) return;
    const epoch = accessEpochRef.current;
    setBusy(true);
    setError(null);
    try {
      const url = await startCandidateWebLogin(revision);
      if (accessDeniedRef.current || epoch !== accessEpochRef.current) return;
      window.location.assign(url);
    } catch (e) {
      if (epoch === accessEpochRef.current) handleFailure(e, '验证入口暂时不可用。');
      if (epoch === accessEpochRef.current || accessDeniedRef.current) setBusy(false);
    }
  };

  const meta = sectionMeta[section];
  const passedCount = ACCESS_CHECKS[section].filter((key) => draft?.checks[key as keyof typeof draft.checks] === 'passed').length;
  const oidcFields = [
    ['issuer', 'Issuer'],
    ['audience', 'Audience'],
    ['webClientId', 'Web Client ID'],
    ['cliClientId', 'CLI Client ID'],
    ['webRedirectUri', 'Web 回调地址'],
    ['cliRedirectUri', 'CLI 回调地址'],
    ['roleClaim', '角色 Claim'],
    ['secretRef', '密钥引用（可选）'],
  ] as const;

  return (
    <main>
      <div className="access-heading zn-page-header">
        <div className="zn-header-copy">
          <p className="eyebrow">{meta.eyebrow}</p>
          <h1>{meta.title}</h1>
          <p className="lead">{meta.description}</p>
        </div>
        <ZnCommandMotif motif={meta.motif} className="zn-motif" />
        <div className="zn-header-actions">
          <button type="button" className="filter-btn" disabled={busy} onClick={() => void reload()}>
            <ZnIcon name="refresh-cw" size={15} color="var(--zn-muted)" />
            刷新配置
          </button>
        </div>
      </div>

      {!view && error ? (
        <ServiceUnavailableState status={error.status} title={error.status === 401 ? '登录已失效' : undefined} message={error.message} onRetry={() => void reload()} />
      ) : !view ? (
        <section className="access-panel">
          <h2>正在读取接入配置…</h2>
          <p className="access-hint">请稍候，正在从平台管理 API 加载当前 OIDC 与预览网关配置。</p>
        </section>
      ) : (
        <>
          {error ? <p role="alert" className="access-error">{error.message}</p> : null}
          {message ? <p role="status" className="access-message">{message}</p> : null}

          <TabList id="access-section" label="接入配置分区" value={section} onChange={(next) => { if (!accessDeniedRef.current) setSection(next); }} tabs={meta.tabs.map(([value, label]) => ({ value, label }))} />
          <TabPanel id="access-section" value={section} active>
          <section className="access-panel access-effective" aria-label="当前生效来源">
            <h2>当前生效来源</h2>
            <strong>{state?.active ? '后台活动版本' : '部署配置'}</strong>
            <p>{state?.active?.id ?? '尚未启用后台版本；系统继续沿用部署配置。此处草稿不代表当前运行参数。'}</p>
            <p className="access-hint">活动代数：{state?.generation} · {state?.active?.checkedAt ? '活动版本最近检查：' + new Date(state.active.checkedAt).toLocaleString('zh-CN') : '当前来源无后台检查记录'}</p>
            {section === 'preview' ? <p>{state?.active ? state.gatewayGeneration === state.generation ? 'API 与网关已接受此版本。' : 'API 已启用，等待网关确认此版本。' : '网关沿用部署配置，后台未确认其活动版本。'}</p> : null}
          </section>
          <section className="access-panel access-workflow" aria-label="草稿发布步骤">
            <p className="zn-field-label">保存草稿 → 运行检查 / 实际登录验证 → 启用版本</p>
            <p id="access-next-step" role="status">{dirty ? '下一步：保存更改；未保存内容不能检查或启用。' : !draft ? '下一步：请先保存草稿。' : !canActivate ? '下一步：运行检查并完成以下待验证项。' : '下一步：检查已满足，可以启用此版本。'}</p>
            {draft && !canActivate && !dirty ? <p className="access-hint">启用阻断项：{required.filter((key) => draft.checks[key as keyof typeof draft.checks] !== 'passed').map((key) => names[key]).join('、')}。公司撤权证据仍按 G2 验收。</p> : null}
            <div className="access-actions">
              <button className={'filter-btn' + (dirty || !draft ? ' active' : '')} aria-describedby="access-next-step" type="submit" form="access-draft-form" disabled={busy}>保存草稿</button>
              <button className={'filter-btn' + (draft && !dirty && !canActivate ? ' active' : '')} aria-describedby="access-next-step" type="button" disabled={busy || !draft || dirty} onClick={() => void mutate('validate')}>运行检查</button>
              <button className={'filter-btn' + (canActivate ? ' active' : '')} aria-describedby="access-next-step" type="button" disabled={busy || !canActivate} onClick={() => void mutate('activate')}>启用此版本</button>
            </div>
          </section>
          <div className="access-columns zn-access-workspace">
            <section className="access-panel" aria-label="编辑配置草稿">
              <div className="access-title">
                <h2>{section === 'oidc' ? '公司登录草稿' : '预览入口草稿'}</h2>
                <span className="access-badge">活动代数 {state?.generation}</span>
              </div>
              <form id="access-draft-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void mutate('draft');
                }}
              >
                <fieldset disabled={busy} className="access-fields">
                  {section === 'preview' ? (
                    <fieldset className="access-field-group"><legend>预览地址与隔离方式</legend>
                      <label>
                        隔离方式
                        <select
                          value={preview.mode}
                          onChange={(e) => {
                            setPreview({ ...preview, mode: e.target.value as PreviewAccessConfig['mode'] });
                            setDirty(true);
                          }}
                        >
                          <option value="ip-port">同 IP 分 HTTPS 端口</option>
                          <option value="domain">独立预览域</option>
                        </select>
                      </label>
                      <label>
                        预览地址
                        <input
                          value={preview.previewOrigin}
                          placeholder="https://预览入口"
                          onChange={(e) => {
                            setPreview({ ...preview, previewOrigin: e.target.value });
                            setDirty(true);
                          }}
                        />
                      </label>
                      <p className="access-hint">独立域检查至少两个已发布实现的主机。IP 入口需要独立端口、可信 IP SAN 证书和凭证过滤。</p>
                    </fieldset>
                  ) : (
                    <>
                      {[
                        { label: '身份服务', keys: ['issuer', 'audience'] },
                        { label: '客户端与回调', keys: ['webClientId', 'cliClientId', 'webRedirectUri', 'cliRedirectUri'] },
                        { label: '角色映射', keys: ['roleClaim'] },
                        { label: '高级设置', keys: ['secretRef'] },
                      ].map((group) => <fieldset className="access-field-group" key={group.label}><legend>{group.label}</legend>
                      {oidcFields.filter(([key]) => group.keys.includes(key)).map(([key, label]) => (
                        <label key={key}>
                          {label}
                          <input
                            value={oidc[key] ?? ''}
                            placeholder={key === 'webRedirectUri' ? platformApiOrigin + '/v1/auth/oidc/callback' : undefined}
                            onChange={(e) => changeOidc(key, e.target.value)}
                          />
                        </label>
                      ))}
                      {group.label === '角色映射' ? (['reader', 'publisher', 'maintainer'] as const).map((role) => (
                        <label key={role}>
                          {role} 映射
                          <input
                            value={oidc.roleMapping[role]}
                            onChange={(e) => {
                              setOidc({ ...oidc, roleMapping: { ...oidc.roleMapping, [role]: e.target.value } });
                              setDirty(true);
                            }}
                          />
                        </label>
                      )) : null}
                      {group.label === '高级设置' ? <label>
                        附加 scope（空格分隔）
                        <input
                          value={oidc.scopes?.join(' ') ?? ''}
                          onChange={(e) => {
                            setOidc({ ...oidc, scopes: e.target.value.split(/\s+/).filter(Boolean) });
                            setDirty(true);
                          }}
                        />
                      </label> : null}
                      </fieldset>)}
                      <p className="access-hint">密钥仅填写部署引用。实际 Web、CLI 登录和角色检查通过后可以启用；公司撤权证据按 G2 验收。</p>
                    </>
                  )}
                </fieldset>
              </form>
              {section === 'oidc' && draft ? (
                <details open>
                  <summary>实际登录验证</summary>
                  <p>
                    <button type="button" className="filter-btn" disabled={busy || dirty} onClick={() => void beginLogin(draft.id)}>
                      验证候选网页登录
                    </button>
                  </p>
                  <p className="access-hint">在已设置管理员凭证环境的本机 CLI 中执行：</p>
                  <code className="access-command">component login --api-url {platformApiOrigin} --candidate {draft.id}</code>
                </details>
              ) : null}
              {state?.active ? (
                <details>
                  <summary>与当前版本比较</summary>
                  <div className="access-comparison">
                    <div>
                      <strong>当前版本</strong>
                      <pre>{JSON.stringify(state.active.config, null, 2)}</pre>
                    </div>
                    <div>
                      <strong>编辑内容</strong>
                      <pre>{JSON.stringify(section === 'oidc' ? oidc : preview, null, 2)}</pre>
                    </div>
                  </div>
                </details>
              ) : null}
            </section>

            <aside>
              <section className="access-panel">
                <h2>{section === 'oidc' ? '策略验证台' : '网关策略验证台'}</h2>
                <p className="access-hint">{draft?.checkedAt ? '最近检查：' + new Date(draft.checkedAt).toLocaleString('zh-CN') : '保存草稿后运行检查。'}</p>
                <p className="access-badge">
                  {String(passedCount).padStart(2, '0')} / {String(ACCESS_CHECKS[section].length).padStart(2, '0')} VERIFIED
                </p>
                <ul className="access-checks">
                  {ACCESS_CHECKS[section].map((key) => (
                    <li key={key} data-testid={'check-' + key}>
                      <span>{names[key]}</span>
                      <span className={'access-check ' + (draft?.checks[key] ?? 'pending')}>{statuses[draft?.checks[key] ?? 'pending']}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <details className="access-panel access-secondary">
                <summary>版本历史与恢复</summary>
                <p className="access-hint">
                  {section === 'oidc' ? '恢复前重新检查入口；公司登录恢复需先验证管理员登录。' : '恢复前重新检查预览入口与凭证过滤。'}
                </p>
                {state?.history
                  .filter((r) => r.activated && r.id !== state.active?.id)
                  .map((r) => (
                    <div className="access-history" key={r.id}>
                      <code>{r.id}</code>
                      <span className="zn-badge zn-badge-warning">
                        <span className="zn-badge-dot" />
                        需验证
                      </span>
                      <button type="button" className="filter-btn" disabled={busy} onClick={() => void mutate('rollback', r.id)}>
                        {section === 'oidc' ? '恢复此版本' : '恢复'}
                      </button>
                      {section === 'oidc' ? (
                        <>
                          <button type="button" className="filter-btn" disabled={busy} onClick={() => void beginLogin(r.id)}>
                            验证管理员登录
                          </button>
                          <p className="access-hint">
                            Web / CLI / 管理员：{statuses[r.checks.webLogin ?? 'pending']} / {statuses[r.checks.cliLogin ?? 'pending']} / {statuses[r.checks.adminLogin ?? 'pending']}
                          </p>
                          <code className="access-command">component login --api-url {platformApiOrigin} --candidate {r.id}</code>
                        </>
                      ) : null}
                    </div>
                  ))}
                {!state?.history.some((r) => r.activated && r.id !== state.active?.id) ? <p className="access-hint">暂无可恢复版本。</p> : null}
              </details>
            </aside>
          </div>

          <details className="access-panel access-secondary" aria-label="变更审计">
            <summary>近期变更审计</summary>
            <div className="access-title">
              <h2>变更审计台账</h2>
              <span className="access-badge">最近 {view.audit.length} 条</span>
            </div>
            {view.audit.length ? (
              <div className="access-audit" role="region" aria-label="近期配置变更记录" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>操作者</th>
                      <th>分区 / 操作</th>
                      <th>版本</th>
                      <th>结果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.audit.map((entry, i) => (
                      <tr key={i}>
                        <td>{new Date(entry.at).toLocaleString('zh-CN')}</td>
                        <td>{entry.actor}</td>
                        <td>{entry.section} / {entry.action}</td>
                        <td><code>{entry.revision}</code></td>
                        <td>{entry.result === 'failed' ? '未通过' : '已记录'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="access-hint">暂无变更记录。</p>
            )}
          </details>
          </TabPanel>
        </>
      )}
    </main>
  );
}
