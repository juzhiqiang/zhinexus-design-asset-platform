'use client';

import type { FormEvent } from 'react';
import type { ApiMessages } from '@company/contracts';

type VariantDetail = ApiMessages['variantReleaseResponse'];
type ScreenshotItem = VariantDetail['variant']['screenshots'][number];
type BaselineHeadItem = NonNullable<VariantDetail['baselineHeads']>[number];

export function AssetOverviewPanel({
  detail,
  categoryText,
  copiedDigest,
  visibilityReason,
  autoShots,
  selectedBaselineShot,
  existingBaselineHead,
  shotUrls,
  baselineShotId,
  baselineReason,
  deprecateReason,
  mutating,
  onCopySha,
  onVisibilityReasonChange,
  onVisibilityToggle,
  onBaselineOpenChange,
  onBaselineShotIdChange,
  onBaselineReasonChange,
  onBaselineSubmit,
  onDeprecateReasonChange,
  onDeprecateSubmit,
}: {
  detail: VariantDetail;
  categoryText: string;
  copiedDigest: boolean;
  visibilityReason: string;
  autoShots: ScreenshotItem[];
  selectedBaselineShot?: ScreenshotItem;
  existingBaselineHead?: BaselineHeadItem;
  shotUrls: Record<string, string>;
  baselineShotId: string;
  baselineReason: string;
  deprecateReason: string;
  mutating: boolean;
  onCopySha: () => void;
  onVisibilityReasonChange: (value: string) => void;
  onVisibilityToggle: (event: FormEvent) => void;
  onBaselineOpenChange: (open: boolean) => void;
  onBaselineShotIdChange: (value: string) => void;
  onBaselineReasonChange: (value: string) => void;
  onBaselineSubmit: (event: FormEvent) => void;
  onDeprecateReasonChange: (value: string) => void;
  onDeprecateSubmit: (event: FormEvent) => void;
}) {
  return (
    <div className="zn-stack">
      <div className="zn-detail-kv">
        <div className="zn-detail-kv-item">
          <span className="zn-detail-kv-label">导出名 / 分类</span>
          <span className="zn-detail-kv-value">{detail.variant.exportName} · {categoryText}</span>
        </div>
        <div className="zn-detail-kv-item">
          <span className="zn-detail-kv-label">Tarball SHA-256（{detail.package.tarball.bytes} 字节）</span>
          <span className="zn-detail-kv-value zn-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <code style={{ wordBreak: 'break-all', fontSize: 11 }}>{detail.package.tarball.sha256}</code>
            <button type="button" className="zn-btn" onClick={onCopySha}>
              {copiedDigest ? '已复制' : '复制摘要'}
            </button>
          </span>
        </div>
      </div>

      {detail.isPublic !== undefined && (
        <details className="zn-details-card zn-stack-sm">
          <summary>修改组件可见性</summary>
          <p className="zn-hint">作用范围：逻辑组件 · {detail.variant.componentId}</p>
          <form className="zn-stack-sm" onSubmit={onVisibilityToggle}>
            <h3 className="zn-field-label">
              组件可见性（当前：{detail.isPublic ? '公开画廊可见' : '内部私有，仅授权账号可读'}）
            </h3>
            <div className="zn-field-row">
              <label className="zn-field">
                <span className="zn-hint">变更审计理由</span>
                <input
                  className="zn-input"
                  value={visibilityReason}
                  placeholder={detail.isPublic ? '例如：收回内部评估' : '例如：已完成合规与视觉验收，对外公开'}
                  required
                  onChange={(e) => onVisibilityReasonChange(e.target.value)}
                />
              </label>
            </div>
            <button type="submit" className="filter-btn" disabled={mutating || !visibilityReason.trim()}>
              {detail.isPublic ? '收回为内部私有' : '设为公开画廊可见'}
            </button>
          </form>
        </details>
      )}

      {autoShots.length > 0 && (
        <details className="zn-details-card zn-stack-sm" onToggle={(event) => onBaselineOpenChange(event.currentTarget.open)}>
          <summary>确认或更新视觉基线</summary>
          <p className="zn-hint">作用范围：当前框架实现 · {detail.variant.variantId} · {detail.package.version}</p>
          <form className="zn-stack-sm" onSubmit={onBaselineSubmit}>
            {selectedBaselineShot && (
              <div className="zn-stack-sm">
                <p className="zn-hint">候选：{selectedBaselineShot.exampleId} / {selectedBaselineShot.environmentKey}</p>
                {shotUrls[selectedBaselineShot.id] ? (
                  <img className="zn-shot-img" src={shotUrls[selectedBaselineShot.id]} alt={selectedBaselineShot.exampleId + ' 视觉基线候选截图'} />
                ) : (
                  <p className="zn-hint">展开后读取受保护候选截图。</p>
                )}
              </div>
            )}
            <h3 className="zn-field-label">
              {existingBaselineHead
                ? `更新视觉基线（当前修订 ${existingBaselineHead.revisionId.slice(0, 8)}…）`
                : '确认视觉基线（仅限 local-automatic 截图）'}
            </h3>
            <div className="zn-field-row">
              <label className="zn-field">
                <span className="zn-hint">选择候选截图</span>
                <select className="zn-input" value={baselineShotId} onChange={(e) => onBaselineShotIdChange(e.target.value)}>
                  {autoShots.map((shot) => (
                    <option key={shot.id} value={shot.id}>
                      {shot.exampleId} / {shot.environmentKey} ({shot.id})
                    </option>
                  ))}
                </select>
              </label>
              <label className="zn-field">
                <span className="zn-hint">确认理由</span>
                <input
                  className="zn-input"
                  value={baselineReason}
                  placeholder="例如：首版基线确认通过 / 样式调整更新基线"
                  required
                  onChange={(e) => onBaselineReasonChange(e.target.value)}
                />
              </label>
            </div>
            <button type="submit" className="filter-btn" disabled={mutating || !baselineReason.trim()}>
              {existingBaselineHead ? '更新视觉基线' : '确认视觉基线'}
            </button>
          </form>
        </details>
      )}

      {detail.availability === 'Ready' && (
        <details className="zn-details-card zn-stack-sm">
          <summary>废弃当前版本</summary>
          <p className="zn-hint">作用范围：当前实现版本 · {detail.variant.variantId} · {detail.package.version}</p>
          <form className="zn-stack-sm" onSubmit={onDeprecateSubmit}>
            <h3 className="zn-field-label">废弃此版本（不可变，不删除历史包）</h3>
            <div className="zn-field-row">
              <label className="zn-field">
                <span className="zn-hint">废弃原因</span>
                <input
                  className="zn-input"
                  value={deprecateReason}
                  placeholder="例如：已被新版本替代"
                  required
                  onChange={(e) => onDeprecateReasonChange(e.target.value)}
                />
              </label>
            </div>
            <button type="submit" className="zn-btn zn-btn-danger" disabled={mutating || !deprecateReason.trim()}>
              废弃此版本
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
