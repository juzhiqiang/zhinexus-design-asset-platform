'use client';

import { useEffect, useRef, useState } from 'react';
import { ipPreviewMode, requestComponentPreview, requestPreviewGrant, type PreviewAccessMode, type PreviewGrant } from '../../../lib/preview-client';
import { runStrictModeSafeEffect, type PendingRequestSlot } from '../../../lib/strict-request';
import type { ComponentVariantMeta } from '../../../lib/types';

export function ComponentPreview({ componentId, componentName, variant, refresh, access = 'public' }: {
  componentId: string;
  componentName: string;
  variant: ComponentVariantMeta;
  refresh: () => void;
  access?: PreviewAccessMode;
}) {
  const { framework, variantId, variantReleaseId, frameworkName } = variant;
  const [grant, setGrant] = useState<PreviewGrant | null | undefined>(undefined);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const pendingRef = useRef<PendingRequestSlot<PreviewGrant | null> | null>(null);

  useEffect(() => {
    setGrant(undefined);
    setLoadedUrl(null);
    const requestKey = `${access}\0${componentId}\0${variantId}\0${variantReleaseId ?? ''}\0${framework}`;
    return runStrictModeSafeEffect(
      pendingRef,
      requestKey,
      (signal) => (
        variantReleaseId
          ? requestPreviewGrant(variantReleaseId, signal, { access })
          : requestComponentPreview(componentId, variantId, framework, signal, { access })
      ),
      (result) => setGrant(result),
      () => setGrant(null),
      (controller) => {
        request.current = controller;
      },
    );
  }, [componentId, variantId, variantReleaseId, framework, access]);

  const opaque = grant ? grant.isolation === 'ip-port' : ipPreviewMode;
  const sandbox = opaque ? 'allow-scripts' : 'allow-scripts allow-same-origin';
  const url = grant?.url ?? null;
  const loading = grant === undefined || (url !== null && loadedUrl !== url);

  const openInNewWindow = async () => {
    if (grant?.isolation !== 'domain' || !request.current) return;
    const { signal } = request.current;
    // Reserve the tab during the click, before awaiting a distinct one-use grant.
    const popup = window.open('about:blank', '_blank');
    if (!popup) return;
    popup.opener = null;
    const windowGrant = await requestPreviewGrant(grant.variantReleaseId, signal, { access });
    if (popup.closed) return;
    if (signal.aborted || windowGrant?.isolation !== 'domain' || new URL(windowGrant.url).origin !== new URL(grant.url).origin) {
      popup.close();
      return;
    }
    const link = popup.document.createElement('a');
    link.href = windowGrant.url;
    link.referrerPolicy = 'no-referrer';
    link.click();
  };

  return (
    <section className="preview-section" aria-label="组件沙箱隔离预览">
      <div className="preview-head">
        <h2 className="preview-title">组件效果</h2>
        <div className="preview-actions">
          <button type="button" className="preview-action-link" onClick={refresh} title="重新加载预览沙箱">
            刷新预览
          </button>
          {!opaque && grant && (
            <button
              type="button"
              className="preview-action-link"
              onClick={openInNewWindow}
              title="在独立窗口打开预览（第三方 Cookie 阻止时的降级方案）"
            >
              独立窗口 ↗
            </button>
          )}
        </div>
      </div>

      <div className="iframe-container" aria-busy={loading}>
        {url ? (
          <iframe
            key={url}
            src={url}
            className="preview-frame"
            data-loaded={!loading}
            inert={loading}
            onLoad={() => setLoadedUrl(url)}
            sandbox={sandbox}
            referrerPolicy="no-referrer"
            title={`${componentName} (${frameworkName}) 交互预览`}
          />
        ) : grant === null ? (
          <p role="status">
            {access === 'public'
                ? '暂时无法加载预览，请刷新重试。'
                : '暂时无法打开预览，请登录后刷新重试。'}
          </p>
        ) : null}
        {loading && (
          <div className="preview-loading">
            <progress className="preview-spinner" aria-label="正在加载组件预览" />
            <span>正在加载组件预览…</span>
          </div>
        )}
      </div>

      <div className="preview-caption">
        <span className="preview-caption__left">
          <span className="live-indicator" aria-hidden="true" />
          <span>{frameworkName} 沙箱预览</span>
          <span className="shield-badge">
            {opaque ? '沙箱安全隔离' : '独立域沙箱安全隔离'} (sandbox {sandbox})
          </span>
        </span>
        {grant && <span className="tag tag-ready tag-grant">已授权</span>}
      </div>
    </section>
  );
}
