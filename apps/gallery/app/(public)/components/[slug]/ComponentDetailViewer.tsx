'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CopyButton } from '../../../_site/CopyButton';
import { StatusList } from '../../../_site/StatusList';
import type { ComponentCatalogItem, ComponentVariantMeta } from '../../../lib/types';
import { ComponentPreview } from './ComponentPreview';
import { EchartsCompatibility } from './EchartsCompatibility';

export function ComponentDetailViewer({
  component,
}: {
  component: ComponentCatalogItem;
}) {
  const [selectedFramework, setSelectedFramework] = useState<'vue' | 'react'>(
    component.variants[0]?.framework ?? 'vue',
  );
  const [previewRevision, setPreviewRevision] = useState(0);

  const activeVariant: ComponentVariantMeta =
    component.variants.find((v) => v.framework === selectedFramework) ||
    component.variants[0] ||
    component.defaultVariant;

  const frameworkShort = activeVariant.framework === 'vue' ? 'Vue' : 'React';
  const hasApi = activeVariant.props.length > 0 || activeVariant.events.length > 0;
  const packageLabel = `${activeVariant.packageName}@${activeVariant.packageVersion}`;

  return (
    <div>
      <div className="detail-topbar">
        <Link href="/components" className="back-link">
          <span aria-hidden="true">←</span>
          <span>公开组件</span>
        </Link>
      </div>

      <header>
        <div className="detail-title-row">
          <h1>{component.chineseName}</h1>

          <div className="segmented-control" role="tablist" aria-label="组件框架实现切换">
            {component.variants.map((variant) => (
              <button
                key={variant.variantReleaseId}
                type="button"
                role="tab"
                aria-selected={activeVariant.variantReleaseId === variant.variantReleaseId}
                className="segmented-btn"
                onClick={() => setSelectedFramework(variant.framework)}
              >
                <span>{variant.frameworkName}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="detail-meta-row">
          <span className="detail-pkg-id">{packageLabel}</span>
          <span className="detail-scope-meta">公开组件 · {component.category} · {component.name}</span>
        </div>
      </header>

      {activeVariant.reportSource === 'manual-upload' && (
        <div className="manual-upload-notice" role="note">
          <span aria-hidden="true">⚠</span>
          <span>
            <strong>来源提示：</strong>该版本为网页手动上传（manual-upload），未附带本地 Playwright 自动化验证签名，建议在本地环境安装验证后再用于生产。
          </span>
        </div>
      )}

      <div className="detail-hero-grid">
        <ComponentPreview
          key={`${component.id}:${activeVariant.variantReleaseId}:${previewRevision}`}
          componentId={component.id}
          componentName={component.name}
          variant={activeVariant}
          refresh={() => setPreviewRevision((revision) => revision + 1)}
          access="public"
        />

        <aside className="install-sidebar" aria-label="快速接入信息">
          <h2 className="detail-section-title">接入 {frameworkShort} 项目</h2>
          <div className="command-box">
            <code>{activeVariant.installCommand}</code>
          </div>
          <CopyButton text={activeVariant.installCommand} label="复制安装命令" variant="primary" />

          <div className="deps-block">
            <h3>项目依赖</h3>
            <ul className="deps-list">
              {activeVariant.frameworkVersion && (
                <li>{frameworkShort} {activeVariant.frameworkVersion}</li>
              )}
              {activeVariant.echartsVersion && (
                <li>ECharts {activeVariant.echartsVersion}</li>
              )}
              {!activeVariant.frameworkVersion && !activeVariant.echartsVersion && (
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
      </nav>

      <div className="detail-usage-grid">
        <section id="usage" className="detail-import-panel" aria-label="快速引入代码">
          <div className="detail-import-head">
            <h2 className="detail-section-title">导入组件</h2>
            <CopyButton text={activeVariant.importCode} label="复制导入代码" variant="subtle" />
          </div>
          <div className="command-box command-box--import">
            <code>{activeVariant.importCode}</code>
          </div>
          <p className="detail-note">{component.description}</p>
        </section>

        <StatusList
          availability={activeVariant.availability}
          reportSource={activeVariant.reportSource}
          baselineStatus={activeVariant.baselineStatus}
          indexStatus={activeVariant.indexStatus}
          packageLabel={packageLabel}
        />
      </div>

      <div className="detail-sections-stack">
        {activeVariant.props.length > 0 && (
          <section id="api" className="spec-table-container" aria-label="API 属性规范">
            <div className="spec-table-header">
              <h2 id="props-spec-heading">Props 属性规范</h2>
            </div>

            <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="props-spec-heading">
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
                  {activeVariant.props.map((prop) => (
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

        {activeVariant.events.length > 0 && (
          <section id={activeVariant.props.length === 0 ? 'api' : undefined} className="spec-table-container" aria-label="事件规范">
            <div className="spec-table-header">
              <h2 id="events-spec-heading">Events 事件规范</h2>
            </div>

            <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="events-spec-heading">
              <table className="spec-table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '25%' }}>事件名称</th>
                    <th scope="col" style={{ width: '30%' }}>载荷类型 (Payload)</th>
                    <th scope="col" style={{ width: '45%' }}>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {activeVariant.events.map((evt) => (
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

        <EchartsCompatibility componentId={component.id} framework={activeVariant.framework} />
      </div>
    </div>
  );
}
