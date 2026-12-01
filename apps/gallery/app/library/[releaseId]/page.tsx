'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { ApiMessages, PublicVariantSummary } from '@company/contracts';
import { CopyButton } from '../../_site/CopyButton';
import { StatusList } from '../../_site/StatusList';
import { clearSession, companyLoginUrl, loadCompanySession, type UserSession } from '../../lib/auth';
import { getDisplayEnhancement } from '../../lib/catalog';
import type { MeasuredCompatibility } from '../../lib/echarts-compatibility';
import {
  fetchMyComponents,
  fetchMyVariantArtifactText,
  fetchMyVariantCompatibility,
  fetchMyVariantRelease,
  fetchMyVariantReports,
  type LibraryResult,
} from '../../lib/library-client';
import type { ComponentVariantMeta } from '../../lib/types';
import { ComponentPreview } from '../../(public)/components/[slug]/ComponentPreview';
import { EchartsCompatibility, type CompatibilityLoadState } from '../../(public)/components/[slug]/EchartsCompatibility';

type DetailPayload = {
  release: ApiMessages['variantReleaseResponse'];
  reports: ApiMessages['variantReportsResponse']['reports'];
  docsText: string | null;
  siblings: PublicVariantSummary[];
  compatibility: CompatibilityLoadState<MeasuredCompatibility>;
};

type ViewState =
  | { kind: 'loading' }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'not_found' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: DetailPayload };

function firstDeniedStatus(
  results: Array<LibraryResult<unknown>>,
): 'unauthenticated' | 'forbidden' | 'not_found' | null {
  for (const res of results) {
    if (res.status === 'unauthenticated') return 'unauthenticated';
  }
  for (const res of results) {
    if (res.status === 'forbidden') return 'forbidden';
  }
  for (const res of results) {
    if (res.status === 'not_found') return 'not_found';
  }
  return null;
}

export default function LibraryReleaseDetailPage({
  params,
}: {
  params: Promise<{ releaseId: string }>;
}) {
  const { releaseId } = use(params);
  const [activeReleaseId, setActiveReleaseId] = useState(releaseId);
  const [session, setSession] = useState<UserSession | null>(null);
  const [view, setView] = useState<ViewState>({ kind: 'loading' });
  const [previewRevision, setPreviewRevision] = useState(0);

  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setActiveReleaseId(releaseId);
  }, [releaseId]);

  const clearPrivateData = useCallback((next: ViewState, clearAuth = false) => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    if (clearAuth) {
      setSession(null);
    }
    setView(next);
  }, []);

  const loadRelease = useCallback(async (targetReleaseId: string) => {
    const gen = ++generationRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // 重检或切换版本开始即刻清空旧 ready 数据与预览 iframe，防止切换账号/权限期间残留旧资产
    setView({ kind: 'loading' });

    const currentSession = await loadCompanySession();
    if (gen !== generationRef.current || controller.signal.aborted) return;

    if (!currentSession) {
      setSession(null);
      setView({ kind: 'unauthenticated' });
      return;
    }

    setSession(currentSession);
    const releaseResult = await fetchMyVariantRelease(targetReleaseId, currentSession, { signal: controller.signal });
    if (gen !== generationRef.current || controller.signal.aborted) return;

    if (releaseResult.status === 'unauthenticated') {
      clearSession();
      clearPrivateData({ kind: 'unauthenticated' }, true);
      return;
    }
    if (releaseResult.status === 'forbidden') {
      clearPrivateData({ kind: 'forbidden' });
      return;
    }
    if (releaseResult.status === 'not_found') {
      clearPrivateData({ kind: 'not_found' });
      return;
    }
    if (releaseResult.status !== 'ok') {
      clearPrivateData({ kind: 'error', message: releaseResult.message });
      return;
    }

    const release = releaseResult.data;
    const [reportsRes, docsRes, siblingsRes, compatRes] = await Promise.all([
      fetchMyVariantReports(targetReleaseId, currentSession, { signal: controller.signal }),
      fetchMyVariantArtifactText(targetReleaseId, release.variant.docs.path, currentSession, { signal: controller.signal }),
      fetchMyComponents(currentSession, { query: release.variant.componentId, signal: controller.signal }),
      fetchMyVariantCompatibility(targetReleaseId, release, currentSession, { signal: controller.signal }),
    ]);
    if (gen !== generationRef.current || controller.signal.aborted) return;

    // 真实 API 用 404 隐藏撤权；任意受保护子请求返回 401/403/404 必须立即清空详情、文档与 iframe
    const denied = firstDeniedStatus([reportsRes, docsRes, siblingsRes, compatRes]);
    if (denied === 'unauthenticated') {
      clearSession();
      clearPrivateData({ kind: 'unauthenticated' }, true);
      return;
    }
    if (denied === 'forbidden') {
      clearPrivateData({ kind: 'forbidden' });
      return;
    }
    if (denied === 'not_found') {
      clearPrivateData({ kind: 'not_found' });
      return;
    }

    const siblings = siblingsRes.status === 'ok'
      ? siblingsRes.data.items
          .filter((item) => item.componentId === release.variant.componentId)
          .flatMap((item) => item.variants)
      : [];

    const compatibility: CompatibilityLoadState<MeasuredCompatibility> = compatRes.status === 'ok'
      ? {
          status: 'loaded',
          value: {
            kind: 'published',
            variantReleaseId: release.variantReleaseId,
            packageName: release.package.name,
            packageVersion: release.package.version,
            records: compatRes.data.items,
          },
        }
      : { status: 'error' };

    setView({
      kind: 'ready',
      data: {
        release,
        reports: reportsRes.status === 'ok' ? reportsRes.data.reports : [],
        docsText: docsRes.status === 'ok' ? docsRes.data : null,
        siblings,
        compatibility,
      },
    });
  }, [clearPrivateData]);

  useEffect(() => {
    void loadRelease(activeReleaseId);
    const onFocus = () => {
      void loadRelease(activeReleaseId);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadRelease(activeReleaseId);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      generationRef.current += 1;
      abortRef.current?.abort();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeReleaseId, loadRelease]);

  const handleLogout = () => {
    clearSession();
    clearPrivateData({ kind: 'unauthenticated' }, true);
  };

  if (view.kind === 'loading') {
    return (
      <main>
        <section className="auth-gate-card" role="status" data-testid="library-detail-loading">
          <h2>正在校验授权并加载组件详情…</h2>
          <p>公司组件详情仅在客户端校验权限后读取。</p>
        </section>
      </main>
    );
  }

  if (view.kind === 'unauthenticated') {
    return (
      <main>
        <section className="auth-gate-card" data-testid="library-detail-unauthenticated">
          <h2>登录后查看公司组件详情</h2>
          <p>请先使用公司账号登录以访问受保护的组件详情与隔离预览。</p>
          <div className="empty-state-actions">
            <a href={companyLoginUrl} className="primary-btn">
              使用公司账号登录
            </a>
          </div>
        </section>
      </main>
    );
  }

  if (view.kind === 'forbidden') {
    return (
      <main>
        <section className="auth-gate-card" role="alert" data-testid="library-detail-forbidden">
          <h2>无权访问该组件版本</h2>
          <p>你没有此组件的读取权限，或权限已被撤销。页面数据与预览已清空。</p>
          <div className="empty-state-actions">
            <Link href="/library" className="ghost-btn">返回公司组件</Link>
          </div>
        </section>
      </main>
    );
  }

  if (view.kind === 'not_found') {
    return (
      <main>
        <section className="auth-gate-card" data-testid="library-detail-not-found">
          <h2>未找到该组件版本</h2>
          <p>目标发布版本不存在、无权限或已被撤销。页面数据与预览已清空。</p>
          <div className="empty-state-actions">
            <Link href="/library" className="ghost-btn">返回公司组件</Link>
          </div>
        </section>
      </main>
    );
  }

  if (view.kind === 'error') {
    return (
      <main>
        <section className="auth-gate-card" role="alert">
          <h2>加载失败</h2>
          <p>{view.message}</p>
          <div className="empty-state-actions">
            <button type="button" className="primary-btn" onClick={() => void loadRelease(activeReleaseId)}>
              重新加载
            </button>
          </div>
        </section>
      </main>
    );
  }

  const { release, reports, docsText, siblings, compatibility } = view.data;
  const display = getDisplayEnhancement(release.variant.componentId);
  const frameworkName = release.variant.framework === 'react' ? 'React 19' : 'Vue 3';
  const frameworkShort = release.variant.framework === 'react' ? 'React' : 'Vue';
  const cleanSubpath = release.variant.exportPath.replace(/^\.\//, '');
  const importSpecifier = cleanSubpath && cleanSubpath !== '.'
    ? `${release.package.name}/${cleanSubpath}`
    : release.package.name;
  const peerFrameworkVersion = release.variant.framework === 'vue'
    ? release.package.peerDependencies.vue
    : release.package.peerDependencies.react;
  const peerEchartsVersion = release.package.peerDependencies.echarts;
  const packageLabel = `${release.package.name}@${release.package.version}`;

  const variantMeta: ComponentVariantMeta = {
    variantReleaseId: release.variantReleaseId,
    variantId: release.variant.variantId,
    framework: release.variant.framework,
    frameworkName,
    ...(peerFrameworkVersion ? { frameworkVersion: peerFrameworkVersion } : {}),
    ...(peerEchartsVersion ? { echartsVersion: peerEchartsVersion } : {}),
    packageName: release.package.name,
    packageVersion: release.package.version,
    exportName: release.variant.exportName,
    exportPath: release.variant.exportPath,
    importCode: `import { ${release.variant.exportName} } from '${importSpecifier}';`,
    installCommand: `pnpm add ${release.package.name}@${release.package.version}`,
    availability: release.availability,
    reportSource: release.reportSource,
    baselineStatus: release.baselineStatus,
    indexStatus: release.indexStatus,
    props: display?.props ?? [],
    events: display?.events[release.variant.framework] ?? [],
  };

  const hasApi = variantMeta.props.length > 0 || variantMeta.events.length > 0;

  return (
    <main data-testid="library-detail">
      <div className="detail-topbar">
        <Link href="/library" className="back-link">
          <span aria-hidden="true">←</span>
          <span>公司组件</span>
        </Link>

        {session && (
          <div className="session-bar">
            <span className="tag" data-testid="library-subject">{session.subject}</span>
            <button type="button" className="subtle-btn" onClick={handleLogout}>
              退出登录
            </button>
          </div>
        )}
      </div>

      <header>
        <div className="detail-title-row">
          <h1>{display?.chineseName ?? release.variant.componentId}</h1>

          {siblings.length > 0 && (
            <div className="segmented-control" role="tablist" aria-label="组件框架实现切换">
              {siblings.map((sibling) => (
                <button
                  key={sibling.variantReleaseId}
                  type="button"
                  role="tab"
                  aria-selected={sibling.variantReleaseId === release.variantReleaseId}
                  className="segmented-btn"
                  onClick={() => setActiveReleaseId(sibling.variantReleaseId)}
                >
                  <span>{sibling.framework === 'react' ? 'React 19' : 'Vue 3'}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="detail-meta-row">
          <span className="detail-pkg-id">{packageLabel}</span>
          <span className="detail-scope-meta">
            公司组件 · {display?.category ?? '内部组件资产'} · {release.variant.exportName}
          </span>
        </div>
      </header>

      {release.reportSource === 'manual-upload' && (
        <div className="manual-upload-notice" role="note">
          <span aria-hidden="true">⚠</span>
          <span>
            <strong>来源提示：</strong>该版本为网页手动上传（manual-upload），未附带本地 Playwright 自动化验证签名，建议在本地环境安装验证后再用于生产。
          </span>
        </div>
      )}

      <div className="detail-hero-grid">
        <ComponentPreview
          key={`${release.variant.componentId}:${release.variantReleaseId}:${previewRevision}`}
          componentId={release.variant.componentId}
          componentName={release.variant.exportName}
          variant={variantMeta}
          refresh={() => setPreviewRevision((rev) => rev + 1)}
          access="authenticated"
        />

        <aside className="install-sidebar" aria-label="快速接入信息">
          <h2 className="detail-section-title">接入 {frameworkShort} 项目</h2>
          <div className="command-box">
            <code>{variantMeta.installCommand}</code>
          </div>
          <CopyButton text={variantMeta.installCommand} label="复制安装命令" variant="primary" />

          <div className="deps-block">
            <h3>项目依赖</h3>
            <ul className="deps-list">
              {peerFrameworkVersion && <li>{frameworkShort} {peerFrameworkVersion}</li>}
              {peerEchartsVersion && <li>ECharts {peerEchartsVersion}</li>}
              {!peerFrameworkVersion && !peerEchartsVersion && (
                <li>以包内 peerDependencies 声明为准</li>
              )}
            </ul>
            <a href="#compatibility" className="deps-link">
              查看依赖与兼容信息 <span aria-hidden="true">↗</span>
            </a>
          </div>
        </aside>
      </div>

      <nav className="detail-section-nav" aria-label="详情章节">
        <a href="#usage" className="is-primary-anchor">用法</a>
        {hasApi && <a href="#api">API</a>}
        <a href="#compatibility">依赖与兼容</a>
        <a href="#verification">验证信息</a>
        <a href="#reports">检查报告</a>
        {docsText && <a href="#docs">组件文档</a>}
      </nav>

      <div className="detail-usage-grid">
        <section id="usage" className="detail-import-panel" aria-label="快速引入代码">
          <div className="detail-import-head">
            <h2 className="detail-section-title">导入组件</h2>
            <CopyButton text={variantMeta.importCode} label="复制导入代码" variant="subtle" />
          </div>
          <div className="command-box command-box--import">
            <code>{variantMeta.importCode}</code>
          </div>
          <p className="detail-note">
            {display?.description ?? `已授权组件实现 ${release.variant.variantId}`}
          </p>
        </section>

        <StatusList
          availability={release.availability}
          reportSource={release.reportSource}
          baselineStatus={release.baselineStatus}
          indexStatus={release.indexStatus}
          packageLabel={packageLabel}
        />
      </div>

      <div className="detail-sections-stack">
        {variantMeta.props.length > 0 && (
          <section id="api" className="spec-table-container" aria-label="API 属性规范">
            <div className="spec-table-header">
              <h2 id="library-props-spec-heading">Props 属性规范</h2>
            </div>

            <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="library-props-spec-heading">
              <table className="spec-table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '20%' }}>属性名</th>
                    <th scope="col" style={{ width: '25%' }}>类型 (Type)</th>
                    <th scope="col" style={{ width: '15%' }}>是否必填</th>
                    <th scope="col" style={{ width: '40%' }}>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {variantMeta.props.map((prop) => (
                    <tr key={prop.name}>
                      <td data-label="属性名"><span className="code-badge">{prop.name}</span></td>
                      <td data-label="类型 (Type)"><span className="code-badge code-badge--type">{prop.type}</span></td>
                      <td data-label="是否必填">
                        {prop.required ? <span className="badge-required">必填</span> : <span className="badge-optional">可选</span>}
                      </td>
                      <td data-label="说明">{prop.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {variantMeta.events.length > 0 && (
          <section id={variantMeta.props.length === 0 ? 'api' : undefined} className="spec-table-container" aria-label="事件规范">
            <div className="spec-table-header">
              <h2 id="library-events-spec-heading">Events 事件规范</h2>
            </div>

            <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="library-events-spec-heading">
              <table className="spec-table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '25%' }}>事件名称</th>
                    <th scope="col" style={{ width: '30%' }}>载荷类型 (Payload)</th>
                    <th scope="col" style={{ width: '45%' }}>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {variantMeta.events.map((evt) => (
                    <tr key={evt.name}>
                      <td data-label="事件名称"><span className="code-badge">{evt.name}</span></td>
                      <td data-label="载荷类型 (Payload)"><span className="code-badge code-badge--payload">{evt.payload}</span></td>
                      <td data-label="说明">{evt.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <EchartsCompatibility
          componentId={release.variant.componentId}
          framework={release.variant.framework}
          measured={compatibility}
        />

        <section id="reports" className="spec-table-container" aria-label="检查报告">
          <div className="spec-table-header">
            <h2>检查报告 ({reports.length})</h2>
          </div>
          <div className="reports-body">
            {reports.length === 0 ? (
              <p>当前版本暂无关联检查报告。</p>
            ) : (
              <ul className="reports-list">
                {reports.map((report) => (
                  <li key={report.id}>
                    报告 {report.id} · 示例 {report.exampleId} · 基线结果 {report.baselineResult} · 生成时间：{report.createdAt}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {docsText && (
          <section id="docs" className="spec-table-container" aria-label="组件文档产物">
            <div className="spec-table-header">
              <h2>组件文档 ({release.variant.docs.path})</h2>
            </div>
            <pre className="docs-pre">
              {docsText}
            </pre>
          </section>
        )}
      </div>
    </main>
  );
}
