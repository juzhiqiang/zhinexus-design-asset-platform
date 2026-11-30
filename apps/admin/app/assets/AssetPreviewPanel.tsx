'use client';

import type { ApiMessages } from '@company/contracts';

type VariantDetail = ApiMessages['variantReleaseResponse'];

export function AssetPreviewPanel({
  detail,
  previewGrant,
  previewLoading,
  previewError,
  shotUrls,
  onRequestPreview,
}: {
  detail: VariantDetail;
  previewGrant: { url: string; isolation: 'domain' | 'ip-port' } | null;
  previewLoading: boolean;
  previewError: string | null;
  shotUrls: Record<string, string>;
  onRequestPreview: () => void;
}) {
  return (
    <div className="zn-stack">
      <div className="zn-stack-sm">
        <div className="zn-row zn-row-between">
          <div>
            <h3 className="zn-field-label">隔离沙箱在线预览</h3>
            <p className="zn-hint">通过短期 preview-grant 在独立源沙箱（仅 allow-scripts）内只读渲染，不共享管理端凭证。</p>
          </div>
          <button
            type="button"
            className="filter-btn active"
            disabled={previewLoading || detail.availability !== 'Ready'}
            onClick={onRequestPreview}
          >
            {previewLoading ? '正在申请授权…' : previewGrant ? '刷新预览授权' : '启动沙箱预览'}
          </button>
        </div>
        {previewError ? <p className="access-error" role="alert">{previewError}</p> : null}
        {previewGrant ? (
          <div>
            <p className="zn-hint" style={{ marginBottom: 6 }}>
              隔离模式：<code>{previewGrant.isolation}</code>
            </p>
            <iframe
              title={`${detail.variant.variantId} 隔离预览`}
              className="zn-preview-frame"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              src={previewGrant.url}
            />
          </div>
        ) : (
          <p className="zn-hint">
            {detail.availability === 'Ready'
              ? '点击「启动沙箱预览」按当前身份申请一次性短期预览票据。'
              : '已废弃版本不再签发新的在线预览授权。'}
          </p>
        )}
      </div>

      <div className="zn-stack-sm">
        <h3 className="zn-field-label">已归档展示截图（{detail.variant.screenshots.length}）</h3>
        {detail.variant.screenshots.length > 0 ? (
          <div className="zn-shot-grid">
            {detail.variant.screenshots.map((shot) => (
              <div className="zn-shot-card" key={shot.id}>
                {shotUrls[shot.id] ? (
                  <img
                    className="zn-shot-img"
                    src={shotUrls[shot.id]}
                    alt={`${shot.variantId} ${shot.exampleId}`}
                  />
                ) : (
                  <span className="zn-hint">正在读取受保护截图图像…</span>
                )}
                <div className="zn-hint">
                  <strong>{shot.exampleId}</strong> · <code>{shot.source}</code>
                </div>
                <div className="zn-hint">
                  <code>{shot.image.sha256.slice(0, 14)}…</code> · {shot.image.bytes} B
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="zn-hint">该实现暂无展示截图记录。</p>
        )}
      </div>
    </div>
  );
}
