'use client';

import type { ChangeEvent } from 'react';
import type { PublishingOptionsResponse, ReleaseManifestV1 } from '@company/contracts';
import type { UserSession } from '../lib/auth';
import type { PublishingManifestResult } from '../lib/uploads/manifest-form';
import { ZnIcon } from '../lib/design/icons';

export function UploadImportAndSelectionSteps({
  session,
  apiUrl,
  manifest,
  selectedVariantIds,
  publishingOptions,
  optionsError,
  optionsLoading,
  selection,
  isSubmitting,
  pendingResumeKey,
  onImportManifest,
  onImportFiles,
  onLoadDemoDraft,
  onSelectVariantIds,
  onRefreshOptions,
  onResumePendingRelease,
  onDiscardPendingRelease,
}: {
  session: UserSession | null;
  apiUrl: string;
  manifest: ReleaseManifestV1;
  selectedVariantIds: string[];
  publishingOptions: PublishingOptionsResponse | null;
  optionsError: string;
  optionsLoading: boolean;
  selection: PublishingManifestResult;
  isSubmitting: boolean;
  pendingResumeKey: string | null;
  onImportManifest: (e: ChangeEvent<HTMLInputElement>) => void;
  onImportFiles: (e: ChangeEvent<HTMLInputElement>) => void;
  onLoadDemoDraft: () => void;
  onSelectVariantIds: (ids: string[]) => void;
  onRefreshOptions: () => void;
  onResumePendingRelease: () => void;
  onDiscardPendingRelease: () => void;
}) {
  const frameworkSelectValue =
    selectedVariantIds.length === manifest.variants.length
      ? 'all'
      : selectedVariantIds.length && manifest.variants.filter((variant) => selectedVariantIds.includes(variant.variantId)).every((variant) => variant.framework === 'vue')
        ? 'vue'
        : selectedVariantIds.length && manifest.variants.filter((variant) => selectedVariantIds.includes(variant.variantId)).every((variant) => variant.framework === 'react')
          ? 'react'
          : 'custom';

  return (
    <>
      {/* 导入外部 Manifest 与本地预构建产物操作栏 */}
      <div className="zn-card zn-row zn-row-between">
        <div className="zn-step-head">
          <span className="zn-step-badge" aria-hidden="true">1</span>
          <div className="zn-stack-sm" style={{ gap: 2 }}>
            <h2 className="zn-card-title">1. 导入冻结产物</h2>
            <p className="zn-card-subtitle">先导入发布清单，再选择同一份本地冻结产物目录；页面不会重新打包。</p>
          </div>
        </div>
        <div className="zn-row" style={{ marginLeft: 'auto' }}>
          <label className="filter-btn active upload-file-control" style={{ cursor: 'pointer' }}>
            <ZnIcon name="upload" size={15} color="var(--zn-on-primary)" />导入发布清单
            <input aria-label="导入发布清单" id="import-manifest-input" type="file" accept=".json,application/json" className="upload-file-input" disabled={isSubmitting} onChange={onImportManifest} />
          </label>
          <label className="filter-btn upload-file-control" style={{ cursor: 'pointer' }}>
            <ZnIcon name="package" size={15} color="var(--zn-muted)" />导入产物目录
            <input
              aria-label="导入产物目录"
              id="import-files-input"
              type="file"
              multiple
              {...({ webkitdirectory: '', directory: '' } as any)}
              className="upload-file-input"
              disabled={isSubmitting}
              onChange={onImportFiles}
            />
          </label>
        </div>
      </div>

      <details className="zn-details-card zn-details-subtle">
        <summary>技术信息与使用帮助 / 演练</summary>
        {session ? (
          <p className="lead">
            当前登录身份：<strong>{session.subject}</strong> · 权限: <code>{session.roles.join(', ') || '未配置'}</code> · 渠道: <code>{session.channel}</code> · API 服务: <code id="active-api-url">{apiUrl}</code>
          </p>
        ) : null}
        <p className="match-hint">演示草稿用于操作演练，不是可直接发布的真实冻结产物。</p>
        <button type="button" className="filter-btn" disabled={isSubmitting} onClick={onLoadDemoDraft}>加载 7 组件演示草稿</button>
        {manifest.packages.map((pkg) => (
          <p key={pkg.name} className="match-note">
            {pkg.name}@{pkg.version} · tarball SHA-256：<code>{pkg.tarball.sha256}</code>
          </p>
        ))}
      </details>

      <section className="catalog-toolbar zn-step-card" aria-label="发布实现与分类选择">
        <div className="zn-step-head">
          <span className="zn-step-badge" aria-hidden="true">2</span>
          <div className="zn-stack-sm" style={{ gap: 2 }}>
            <h2 className="zn-card-title">2. 核对实现与分类</h2>
            <p className="zn-card-subtitle">只选择当前清单中已有的实现；同一冻结包的全部实现一起选择，保留 tarball 与导出的完整对应关系。</p>
          </div>
        </div>
        <div className="zn-row" style={{ gap: 12 }}>
          <label className="zn-inline-select">
            <span>待发布框架</span>
            <select
              className="zn-input"
              style={{ width: 170, minHeight: 34 }}
              disabled={isSubmitting}
              value={frameworkSelectValue}
              onChange={(event) =>
                onSelectVariantIds(
                  manifest.variants
                    .filter((variant) => event.target.value === 'all' || variant.framework === event.target.value)
                    .map((variant) => variant.variantId),
                )
              }
            >
              <option value="all">全部现有实现</option>
              <option value="vue" disabled={!manifest.variants.some((variant) => variant.framework === 'vue')}>仅 Vue 3</option>
              <option value="react" disabled={!manifest.variants.some((variant) => variant.framework === 'react')}>仅 React 19</option>
              <option value="custom" disabled>逐实现选择</option>
            </select>
          </label>
          <button type="button" className="filter-btn" disabled={optionsLoading || isSubmitting} onClick={onRefreshOptions}>刷新发布选项</button>
          <span role="status" className="zn-hint">{optionsLoading ? '正在读取发布选项…' : `已选择 ${selectedVariantIds.length} / ${manifest.variants.length} 个实现`}</span>
        </div>
        {optionsError && manifest.variants.length > 0 && <p className="field-error" role="alert">{optionsError} 分类选择暂不可用；旧清单未指定分类时继续兼容。</p>}
        {publishingOptions && <p className="match-note">当前发布授权：组件 {publishingOptions.components.map((item) => item.componentId).join('、') || '无'} · 包 {publishingOptions.packages.join('、') || '无'}。最终权限由 API 校验。</p>}
        {publishingOptions?.components
          .filter((item) => !publishingOptions.categories.some((category) => category.id === item.category && category.enabled) && manifest.variants.some((variant) => variant.componentId === item.componentId))
          .map((item) => (
            <p key={item.componentId} className="field-error">{item.componentId} 当前分类 {item.category} 未知或已停用</p>
          ))}
        {manifest.variants.length > 0 && !selection.ok && (
          <div id="publishing-selection-alert" className="match-errors" role="alert">
            阻断发布：{selection.issues.map((issue) => issue.message).join('；')}
          </div>
        )}
      </section>

      {/* 断点恢复卡片（当检测到上次未完成的发布会话时展示） */}
      {pendingResumeKey && (
        <div id="resume-session-card" className="resume-card">
          <div>
            <strong>检测到未完成的发布请求</strong>
            <span style={{ marginLeft: '8px', fontFamily: 'var(--zn-font-mono)', fontSize: '12px', color: 'var(--zn-accent)' }}>
              {pendingResumeKey}
            </span>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--zn-muted)' }}>
              系统已持久化原幂等键及上传会话，若上次网络中断可直接点击恢复提交，绝不更换 key 重复占位。
            </p>
          </div>
          <div className="zn-row">
            <button type="button" className="filter-btn active" onClick={onResumePendingRelease} disabled={isSubmitting}>恢复提交</button>
            <button type="button" className="filter-btn" onClick={onDiscardPendingRelease}>放弃草稿</button>
          </div>
        </div>
      )}
    </>
  );
}
