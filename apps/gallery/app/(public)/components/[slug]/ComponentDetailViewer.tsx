'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CopyButton } from '../../../_site/CopyButton';
import { ComponentDetailSections } from './ComponentDetailSections';
import type { ComponentCatalogItem, ComponentVariantMeta } from '../../../lib/types';
import { ComponentPreview } from './ComponentPreview';
import { DependencySidebar } from './EchartsCompatibility';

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

          <DependencySidebar variant={activeVariant} />
        </aside>
      </div>

      <ComponentDetailSections componentId={component.id} variant={activeVariant} description={component.description} />
    </div>
  );
}
