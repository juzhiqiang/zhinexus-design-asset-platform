'use client';

import type { ChangeEvent } from 'react';
import type { PublishingOptionsResponse, ReleaseManifestV1, VariantRef } from '@company/contracts';
import type { ScreenshotValidationResult } from '../lib/uploads/screenshot-validation';
import { ZnIcon } from '../lib/design/icons';

export function VariantScreenshotsStep({
  manifest,
  validationManifest,
  visibleVariants,
  selectedVariantIds,
  publishingOptions,
  optionsLoading,
  validation,
  fileIssues,
  isValidatingFiles,
  checksPassed,
  variantFilter,
  isSubmitting,
  variantPaths,
  onVariantFilterChange,
  onBatchScreenshots,
  onLocateVariant,
  onToggleVariantPackage,
  onComponentCategoryChange,
  onRemoveScreenshot,
  onUploadScreenshot,
}: {
  manifest: ReleaseManifestV1;
  validationManifest: ReleaseManifestV1;
  visibleVariants: VariantRef[];
  selectedVariantIds: string[];
  publishingOptions: PublishingOptionsResponse | null;
  optionsLoading: boolean;
  validation: ScreenshotValidationResult;
  fileIssues: Array<{ code: string; path: string; message: string }>;
  isValidatingFiles: boolean;
  checksPassed: boolean;
  variantFilter: string;
  isSubmitting: boolean;
  variantPaths: (variant: VariantRef) => Array<string | undefined>;
  onVariantFilterChange: (value: string) => void;
  onBatchScreenshots: (e: ChangeEvent<HTMLInputElement>) => void;
  onLocateVariant: (variantId: string) => void;
  onToggleVariantPackage: (packageName: string, checked: boolean) => void;
  onComponentCategoryChange: (componentId: string, category: string) => void;
  onRemoveScreenshot: (variantId: string) => void;
  onUploadScreenshot: (variantId: string, e: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <section className="spec-table-container" aria-label="逐实现截图关联检查">
      <div style={{ padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div className="zn-step-head">
          <span className="zn-step-badge" aria-hidden="true">3</span>
          <div>
            <h2>3. 补齐逐实现截图 ({new Set(validationManifest.variants.map((variant) => variant.componentId)).size} 组件 {validationManifest.variants.length} 实现)</h2>
            <p className="zn-card-subtitle">
              每个待发布逻辑组件的每个框架实现（Vue / React）至少关联一张有效截图；文件大小与真实哈希严格匹配；来源强制固定为 manual-upload。
            </p>
          </div>
        </div>
        <span className={`tag ${checksPassed ? 'tag-ready' : 'tag'}`} style={{ fontSize: '12px' }}>
          {manifest.variants.length === 0
            ? '先导入发布清单'
            : isValidatingFiles
              ? '正在核对文件与截图…'
              : checksPassed
                ? `全部 ${validationManifest.variants.length} 实现就绪`
                : `未就绪: 缺图 ${validation.missingVariantIds.length} 项 / 异常 ${validation.issues.length + fileIssues.length} 项`}
        </span>
      </div>

      <div className="zn-row" style={{ padding: '14px 22px', gap: 12, flexWrap: 'wrap' }}>
        <label className="filter-btn active upload-file-control" style={{ cursor: 'pointer' }}>
          <ZnIcon name="plus" size={15} color="var(--zn-on-primary)" />选择截图
          <input
            aria-label="批量选择截图"
            id="import-screenshots-input"
            type="file"
            multiple
            {...({ webkitdirectory: '', directory: '' } as any)}
            accept="image/png,image/jpeg"
            className="upload-file-input"
            disabled={isSubmitting}
            onChange={onBatchScreenshots}
          />
        </label>
        <label className="zn-inline-select">
          <span>显示实现</span>
          <select className="zn-input" value={variantFilter} onChange={(event) => onVariantFilterChange(event.target.value)}>
            <option value="all">全部实现</option>
            <option value="missing">只看缺图</option>
            <option value="error">只看异常</option>
          </select>
        </label>
        <button
          type="button"
          className="filter-btn"
          disabled={!manifest.variants.some((v) => !v.screenshots.length)}
          onClick={() => {
            const first = manifest.variants.find((v) => !v.screenshots.length);
            if (first) onLocateVariant(first.variantId);
          }}
        >
          定位首个缺图
        </button>
      </div>

      {/* 缺图与错配报警区 (仅在已导入清单后展示，空工作台保持克制) */}
      {manifest.variants.length > 0 && (!validation.ok || fileIssues.length > 0) && (
        <div id="missing-screenshots-alert" className="blocker-alert">
          <strong>阻断发布：截图关联或产物文件检查未通过 (SCREENSHOT_REQUIRED / 框架错配 / 文件异常):</strong>
          <ul>
            {validation.issues.map((issue, idx) => (
              <li key={`v-${idx}`} style={{ marginBottom: '4px' }}>
                <strong>[{issue.code}]</strong> {issue.message}{' '}
                {manifest.variants.some((v) => v.variantId === issue.variantId) && (
                  <button type="button" className="filter-btn" onClick={() => onLocateVariant(issue.variantId)}>定位实现</button>
                )}
              </li>
            ))}
            {fileIssues.map((issue, idx) => (
              <li key={`f-${idx}`} style={{ marginBottom: '4px' }}>
                <strong>[{issue.code}]</strong> {issue.message}
                {manifest.variants
                  .filter((variant) => variantPaths(variant).includes(issue.path))
                  .map((variant) => (
                    <button key={variant.variantId} type="button" className="filter-btn" onClick={() => onLocateVariant(variant.variantId)}>
                      定位 {variant.variantId}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div role="region" aria-label="实现核对表" tabIndex={0} style={{ overflowX: 'auto' }}>
        <table className="spec-table">
          <thead>
            <tr>
              <th scope="col">逻辑组件</th>
              <th scope="col">分类</th>
              <th scope="col">框架实现</th>
              <th scope="col">关联包与版本</th>
              <th scope="col">截图状态与摘要</th>
              <th scope="col">操作与替换</th>
            </tr>
          </thead>
          <tbody>
            {manifest.variants.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--zn-muted)' }}>
                  尚未导入冻结发布清单。请使用「导入发布清单」与「导入产物目录」加载本地预构建产物。演示入口位于「技术信息与使用帮助 / 演练」。
                </td>
              </tr>
            )}
            {manifest.variants.length > 0 && visibleVariants.length === 0 && (
              <tr>
                <td colSpan={6}>当前筛选没有匹配的实现；筛选不会移除待发布实现。</td>
              </tr>
            )}
            {visibleVariants.map((v) => {
              const hasShot = v.screenshots && v.screenshots.length > 0;
              const shot = v.screenshots?.[0];
              return (
                <tr key={v.variantId} id={'variant-' + v.variantId} tabIndex={-1} className="variant-shot-card">
                  <td>
                    <label style={{ marginRight: '8px' }}>
                      <input
                        type="checkbox"
                        aria-label={`发布 ${v.variantId}`}
                        disabled={isSubmitting}
                        checked={selectedVariantIds.includes(v.variantId)}
                        onChange={(event) => onToggleVariantPackage(v.packageName, event.target.checked)}
                      />{' '}
                      发布
                    </label>
                    <strong>{v.componentId}</strong> ({v.exportName})
                  </td>
                  <td>
                    <select
                      aria-label={`${v.variantId} 分类`}
                      value={v.category ?? ''}
                      disabled={!publishingOptions || optionsLoading || isSubmitting}
                      style={{ maxWidth: 180 }}
                      onChange={(event) => onComponentCategoryChange(v.componentId, event.target.value)}
                    >
                      <option value="">未指定（旧清单兼容）</option>
                      {v.category && !publishingOptions?.categories.some((category) => category.id === v.category) && (
                        <option value={v.category} disabled>{v.category}（未知或已停用）</option>
                      )}
                      {publishingOptions?.categories.map((category) => (
                        <option key={category.id} value={category.id} disabled={!category.enabled}>
                          {category.name} · {category.id}{category.enabled ? '' : '（已停用）'}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <span className={`tag ${v.framework === 'vue' ? 'tag-framework-vue' : 'tag-framework-react'}`}>
                      {v.framework === 'vue' ? 'Vue 3' : 'React 19'}
                    </span>
                    <span style={{ marginLeft: '6px', fontSize: '12px', color: 'var(--zn-subtle)' }}>{v.variantId}</span>
                  </td>
                  <td>
                    <span className="code-badge">{v.packageName}@{v.packageVersion}</span>
                  </td>
                  <td>
                    {hasShot && shot ? (
                      <div>
                        <div style={{ color: 'var(--zn-success)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px' }}>
                          <ZnIcon name="check" size={13} color="var(--zn-success)" /> 已关联 ({shot.source})
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--zn-subtle)', marginTop: '2px', fontFamily: 'var(--zn-font-mono)' }}>
                          {shot.image.bytes} 字节 · {shot.image.sha256.slice(0, 8)}...
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--zn-danger)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <ZnIcon name="triangle-alert" size={13} color="var(--zn-danger)" /> 缺少有效展示截图
                      </span>
                    )}
                  </td>
                  <td>
                    {hasShot && shot ? (
                      <div className="zn-row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="filter-btn"
                          aria-label={'删除截图 ' + v.variantId}
                          data-remove-shot={v.variantId}
                          style={{ color: 'var(--zn-danger)' }}
                          onClick={() => onRemoveScreenshot(v.variantId)}
                        >
                          删除截图
                        </button>
                        <label className="filter-btn upload-file-control" style={{ cursor: 'pointer' }}>
                          替换截图
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            aria-label={'上传有效截图 ' + v.variantId}
                            data-upload-shot={v.variantId}
                            className="upload-file-input"
                            disabled={isSubmitting}
                            onChange={(e) => onUploadScreenshot(v.variantId, e)}
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="filter-btn active upload-file-control" style={{ cursor: 'pointer' }}>
                        上传有效截图
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          aria-label={'上传有效截图 ' + v.variantId}
                          data-upload-shot={v.variantId}
                          className="upload-file-input"
                          disabled={isSubmitting}
                          onChange={(e) => onUploadScreenshot(v.variantId, e)}
                        />
                      </label>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
