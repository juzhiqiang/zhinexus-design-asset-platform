'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { TabList, TabPanel } from '../lib/design/tabs';
import { assetDetailHref } from './asset-navigation';
import type {
  ApiMessages,
  CheckReportV1,
  ComponentApiV1,
  ComponentReleaseHistoryItem,
} from '@company/contracts';
import {
  acceptVisualBaseline,
  AssetApiError,
  deprecateVariantRelease,
  getVariantCompatibility,
  getVariantComponentApi,
  getVariantDocsText,
  getVariantReleaseDetail,
  getVariantReports,
  getVariantScreenshotBlobUrl,
  parseProbeEvidenceInput,
  requestAdminPreviewGrant,
  submitVariantCompatibility,
  type CompatibilityItem,
} from '../lib/assets-client';
import {
  CategoryApiError,
  readComponentReleaseHistory,
  updateComponentVisibility,
} from '../lib/categories-client';
import { getStoredSession, platformApiOrigin, notifySessionExpired, SESSION_EXPIRED_EVENT } from '../lib/auth';
import { AssetOverviewPanel } from './AssetOverviewPanel';
import { AssetPreviewPanel } from './AssetPreviewPanel';
import { AssetDocsPanel } from './AssetDocsPanel';
import { AssetReportsPanel } from './AssetReportsPanel';

type VariantDetail = ApiMessages['variantReleaseResponse'];
type InspectorTab = 'overview' | 'preview' | 'docs' | 'reports';

const REPORT_SOURCE_LABEL: Record<VariantDetail['reportSource'], string> = {
  'local-automatic': '本地自动校验 (local-automatic)',
  'manual-upload': '网页手动上传 (manual-upload)',
  none: '无检查报告',
};

const BASELINE_LABEL: Record<VariantDetail['baselineStatus'], string> = {
  accepted: '已确认基线',
  unconfirmed: '待确认',
  incompatible: '不兼容',
};

const INDEX_LABEL: Record<VariantDetail['indexStatus'], string> = {
  indexed: '已索引',
  pending: '待索引',
  failed: '索引失败',
};

export default function AssetDetail({ releaseId, returnTo }: { releaseId: string; returnTo: string }) {
  const router = useRouter();
  const requestRef = useRef(0);
  const previewRequestRef = useRef(0);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [detail, setDetail] = useState<VariantDetail | null>(null);
  const [compat, setCompat] = useState<CompatibilityItem[]>([]);
  const [reports, setReports] = useState<CheckReportV1[]>([]);
  const [docsText, setDocsText] = useState<string | null>(null);
  const [componentApi, setComponentApi] = useState<ComponentApiV1 | null>(null);
  const [historyItems, setHistoryItems] = useState<ComponentReleaseHistoryItem[]>([]);
  const [shotUrls, setShotUrls] = useState<Record<string, string>>({});
  const shotUrlsRef = useRef<string[]>([]);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('overview');
  const [detailLoading, setDetailLoading] = useState(true);

  // 沙箱在线预览状态
  const [previewGrant, setPreviewGrant] = useState<{ url: string; isolation: 'domain' | 'ip-port' } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // 运维写操作状态
  const [deprecateReason, setDeprecateReason] = useState('');
  const [baselineShotId, setBaselineShotId] = useState('');
  const [baselineOpen, setBaselineOpen] = useState(false);
  const [baselineReason, setBaselineReason] = useState('');
  const [visibilityReason, setVisibilityReason] = useState('');
  const [probeJsonText, setProbeJsonText] = useState('');
  const [probeReason, setProbeReason] = useState('');
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const revokeShotUrls = useCallback(() => {
    for (const u of shotUrlsRef.current) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // ignore
      }
    }
    shotUrlsRef.current = [];
    setShotUrls({});
  }, []);

  useEffect(() => () => revokeShotUrls(), [revokeShotUrls]);

  const clearPrivateData = useCallback(() => {
    requestRef.current++;
    previewRequestRef.current++;
    setDetail(null);
    setCompat([]);
    setReports([]);
    setDocsText(null);
    setComponentApi(null);
    setHistoryItems([]);
    setDetailLoading(false);
    setMutating(false);
    setBaselineOpen(false);
    setBaselineShotId('');
    setBaselineReason('');
    setVisibilityReason('');
    setDeprecateReason('');
    setProbeJsonText('');
    setProbeReason('');
    setPreviewLoading(false);
    setPreviewGrant(null);
    setPreviewError(null);
    setActionNotice(null);
    setActionError(null);
    revokeShotUrls();
  }, [revokeShotUrls]);

  const handleAccessError = useCallback((error: unknown, scope: 'read' | 'write') => {
    if (!(error instanceof AssetApiError || error instanceof CategoryApiError)) return false;
    if (error.status === 401) {
      clearPrivateData();
      setSessionExpired(true);
      notifySessionExpired();
      return true;
    }
    if (error.status === 403 && scope === 'read') {
      clearPrivateData();
      setActionError('当前账号已无权读取该资产，请返回列表。');
      return true;
    }
    return false;
  }, [clearPrivateData]);

  const loadDetail = useCallback(
    async (releaseId: string, preserveNotice = false) => {
      const request = ++requestRef.current;
      previewRequestRef.current++;
      setPreviewLoading(false);
      setDetail(null);
      setCompat([]);
      setReports([]);
      setDocsText(null);
      setComponentApi(null);
      setHistoryItems([]);
      setDetailLoading(true);
      setPreviewGrant(null);
      setPreviewError(null);
      revokeShotUrls();
      if (!preserveNotice) setActionNotice(null);
      setActionError(null);
      const optionalRead = <T,>(promise: Promise<T>, fallback: T): Promise<T> => promise.catch((err: unknown) => {
        if (request === requestRef.current && handleAccessError(err, 'read')) throw err;
        return fallback;
      });
      try {
        const [rel, comp, rep] = await Promise.all([
          getVariantReleaseDetail(releaseId),
          optionalRead(getVariantCompatibility(releaseId), { variantReleaseId: releaseId, items: [] }),
          optionalRead(getVariantReports(releaseId), [] as CheckReportV1[]),
        ]);
        if (request !== requestRef.current) return;
        setDetail(rel);
        setCompat(comp.items);
        setReports(rep);
        const firstAuto = rel.variant.screenshots.find((s) => s.source === 'local-automatic');
        setBaselineShotId(firstAuto?.id ?? '');

        const session = getStoredSession();
        const [docs, apiSpec, history] = await Promise.all([
          rel.variant.docs?.path ? optionalRead(getVariantDocsText(releaseId, rel.variant.docs.path), null) : Promise.resolve(null),
          rel.variant.api?.path ? optionalRead(getVariantComponentApi(releaseId, rel.variant.api.path), null) : Promise.resolve(null),
          session
            ? optionalRead(readComponentReleaseHistory({ apiUrl: platformApiOrigin, token: session.token }, rel.variant.componentId)
                .then((h) => h.items), [] as ComponentReleaseHistoryItem[])
            : Promise.resolve([] as ComponentReleaseHistoryItem[]),
        ]);
        if (request !== requestRef.current) return;
        setDocsText(docs);
        setComponentApi(apiSpec);
        setHistoryItems(history);
      } catch (err) {
        if (request !== requestRef.current || handleAccessError(err, 'read')) return;
        setDetail(null);
        setCompat([]);
        setReports([]);
        setDocsText(null);
        setComponentApi(null);
        setHistoryItems([]);
        setActionError(err instanceof Error ? err.message : '读取版本详情失败。');
      } finally {
        if (request === requestRef.current) setDetailLoading(false);
      }
    },
    [revokeShotUrls, handleAccessError],
  );

  // 切换到「预览与截图」分区时按需加载受保护截图 Blob
  useEffect(() => {
    if ((inspectorTab !== 'preview' && !baselineOpen) || !detail) return;
    const shots = detail.variant.screenshots ?? [];
    if (!shots.length) return;
    const controller = new AbortController();
    const request = requestRef.current;
    let active = true;
    void Promise.all(
      shots.map(async (shot) => {
        if (!shot.image?.path) return null;
        try {
          const url = await getVariantScreenshotBlobUrl(detail.variantReleaseId, shot.image.path, controller.signal);
          return [shot.id, url] as const;
        } catch (err) {
          if (active && request === requestRef.current) handleAccessError(err, 'read');
          return null;
        }
      }),
    ).then((pairs) => {
      if (!active || request !== requestRef.current) {
        for (const pair of pairs) if (pair) URL.revokeObjectURL(pair[1]);
        return;
      }
      const next: Record<string, string> = {};
      for (const pair of pairs) {
        if (pair) {
          next[pair[0]] = pair[1];
          shotUrlsRef.current.push(pair[1]);
        }
      }
      setShotUrls(next);
    });
    return () => {
      active = false;
      controller.abort();
      revokeShotUrls();
    };
  }, [inspectorTab, baselineOpen, detail, revokeShotUrls, handleAccessError]);

  useEffect(() => {
    void loadDetail(releaseId);
    return () => { requestRef.current++; previewRequestRef.current++; };
  }, [releaseId, loadDetail]);

  useEffect(() => {
    const clear = () => {
      clearPrivateData();
      setSessionExpired(true);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, clear);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, clear);
  }, [clearPrivateData]);

  const autoShots = detail?.variant.screenshots.filter((s) => s.source === 'local-automatic') ?? [];
  const selectedBaselineShot = autoShots.find((s) => s.id === baselineShotId) ?? autoShots[0];
  const existingBaselineHead = useMemo(() => {
    if (!detail?.baselineHeads?.length || !selectedBaselineShot) return undefined;
    return detail.baselineHeads.find(
      (h) => h.exampleId === selectedBaselineShot.exampleId && h.environmentKey === selectedBaselineShot.environmentKey,
    );
  }, [detail?.baselineHeads, selectedBaselineShot]);

  const handleRequestPreview = async () => {
    if (!detail) return;
    const request = ++previewRequestRef.current;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const grant = await requestAdminPreviewGrant(detail.variantReleaseId);
      if (request === previewRequestRef.current) setPreviewGrant(grant);
    } catch (err) {
      if (request !== previewRequestRef.current || handleAccessError(err, 'read')) return;
      setPreviewGrant(null);
      setPreviewError(err instanceof Error ? err.message : '申请短期预览授权失败。');
    } finally {
      if (request === previewRequestRef.current) setPreviewLoading(false);
    }
  };

  const handleCopySha = async () => {
    if (!detail) return;
    try {
      await navigator.clipboard.writeText(detail.package.tarball.sha256);
      setCopiedDigest(true);
      setTimeout(() => setCopiedDigest(false), 1800);
    } catch {
      setActionNotice(`完整 SHA-256：${detail.package.tarball.sha256}`);
    }
  };

  const handleVisibilityToggle = async (event: React.FormEvent) => {
    event.preventDefault();
    const session = getStoredSession();
    if (!detail || !session || !visibilityReason.trim()) return;
    const nextPublic = !detail.isPublic;
    const request = requestRef.current;
    setMutating(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await updateComponentVisibility(
        { apiUrl: platformApiOrigin, token: session.token },
        detail.variant.componentId,
        { isPublic: nextPublic, reason: visibilityReason.trim() },
      );
      if (request !== requestRef.current) return;
      setVisibilityReason('');
      setActionNotice(nextPublic ? '组件已设为公开（画廊公开目录可见）。' : '组件已收回为内部私有（仅受授权账号可读）。');
      await loadDetail(detail.variantReleaseId, true);
    } catch (err) {
      if (request !== requestRef.current || handleAccessError(err, 'write')) return;
      setActionError(err instanceof Error ? err.message : '切换组件可见性失败。');
    } finally {
      setMutating(false);
    }
  };

  const handleDeprecate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail || !deprecateReason.trim()) return;
    const request = requestRef.current;
    setMutating(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await deprecateVariantRelease(detail.variantReleaseId, deprecateReason);
      if (request !== requestRef.current) return;
      setDeprecateReason('');
      setActionNotice('该版本已标记为废弃（DEPRECATED），已发布产物保持不可变。');
      await loadDetail(detail.variantReleaseId, true);
    } catch (err) {
      if (request !== requestRef.current || handleAccessError(err, 'write')) return;
      setActionError(err instanceof Error ? err.message : '废弃版本失败。');
    } finally {
      setMutating(false);
    }
  };

  const handleBaseline = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail || !selectedBaselineShot || !baselineReason.trim()) return;
    const request = requestRef.current;
    setMutating(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await acceptVisualBaseline({
        variantId: detail.variant.variantId,
        exampleId: selectedBaselineShot.exampleId,
        environmentKey: selectedBaselineShot.environmentKey,
        screenshotId: selectedBaselineShot.id,
        reason: baselineReason.trim(),
        ...(existingBaselineHead ? { expectedRevision: existingBaselineHead.revisionId } : {}),
      });
      if (request !== requestRef.current) return;
      setBaselineReason('');
      setActionNotice(
        existingBaselineHead
          ? `视觉基线已更新至新修订 ${res.revisionId}。`
          : `视觉基线已确认（修订 ${res.revisionId}）。`,
      );
      await loadDetail(detail.variantReleaseId, true);
    } catch (err) {
      if (request !== requestRef.current || handleAccessError(err, 'write')) return;
      setActionError(err instanceof Error ? err.message : '确认视觉基线失败。');
    } finally {
      setMutating(false);
    }
  };

  const handleProbeFileImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setProbeJsonText(text);
  };

  const handleSubmitCompatibility = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail || !probeJsonText.trim() || !probeReason.trim()) return;
    const parsed = parseProbeEvidenceInput(probeJsonText);
    if (!parsed.ok) {
      setActionError(parsed.message);
      return;
    }
    const request = requestRef.current;
    setMutating(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const created = await submitVariantCompatibility(detail.variantReleaseId, {
        packageSha256: detail.package.tarball.sha256,
        reason: probeReason.trim(),
        candidate: parsed.candidate,
        evidence: parsed.evidence,
      });
      if (request !== requestRef.current) return;
      setProbeJsonText('');
      setProbeReason('');
      setActionNotice(`ECharts ${created.echartsVersion} 兼容实测证据已验收登记（${created.compatibilityId}）。`);
      await loadDetail(detail.variantReleaseId, true);
    } catch (err) {
      if (request !== requestRef.current || handleAccessError(err, 'write')) return;
      setActionError(err instanceof Error ? err.message : '登记兼容实测证据失败。');
    } finally {
      setMutating(false);
    }
  };

  const categoryText = detail?.variant.category ?? 'uncategorized';

  return (
    <main className="zn-stack">
      <div className="zn-page-header">
        <div className="zn-header-copy">
          <Link href={returnTo}>资产管理 / 返回列表</Link>
          <h1>资产详情</h1>
          <p className="lead">查看当前组件实现与版本材料，并按作用范围执行维护。</p>
        </div>
      </div>
            <section className="zn-card-raised" aria-label="版本详情与维护">
              {sessionExpired ? (
                <p role="alert">会话已失效，请重新登录。</p>
              ) : detailLoading && !detail ? (
                <p className="access-hint">正在读取版本详情…</p>
              ) : !detail ? (
                <p className="access-error" role="alert">{actionError || '无法读取该版本详情。'}</p>
              ) : (
                <div className="zn-stack">
                  <div className="zn-card-head" style={{ marginBottom: 0 }}>
                    <div>
                      <div className="zn-row" style={{ gap: 8 }}>
                        <h2 className="zn-card-title">{detail.variant.componentId}</h2>
                        {detail.isPublic !== undefined && (
                          <span className={`zn-badge ${detail.isPublic ? 'zn-badge-success' : 'zn-badge-warning'}`}>
                            <span className="zn-badge-dot" />
                            {detail.isPublic ? '画廊公开' : '内部私有'}
                          </span>
                        )}
                      </div>
                      <p className="zn-card-subtitle">
                        {detail.variant.framework.toUpperCase()} · {detail.variant.variantId} · {detail.package.name}@{detail.package.version}
                      </p>
                    </div>
                    <span className={`zn-badge ${detail.availability === 'Ready' ? 'zn-badge-success' : 'zn-badge-danger'}`}>
                      <span className="zn-badge-dot" />
                      {detail.availability}
                    </span>
                  </div>

                  {historyItems.length > 0 && (
                    <label className="zn-field">
                      <span className="zn-hint">切换历史 / 已废弃版本（共 {historyItems.length} 条记录）</span>
                      <select
                        className="zn-input zn-input-mono"
                        value={detail.variantReleaseId}
                        aria-label="切换组件实现版本"
                        onChange={(e) => router.push(assetDetailHref(e.target.value, returnTo))}
                      >
                        {historyItems.map((h) => (
                          <option key={h.variantReleaseId} value={h.variantReleaseId}>
                            [{h.framework.toUpperCase()}] {h.packageName}@{h.packageVersion} — {h.availability}
                            {h.deprecatedReason ? `（${h.deprecatedReason}）` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {actionError ? <p className="access-error" role="alert">{actionError}</p> : null}
                  {actionNotice ? <p className="access-message" role="status">{actionNotice}</p> : null}

                  <div className="zn-detail-kv" aria-label="当前实现的独立可信度状态">
                        <div className="zn-detail-kv-item">
                          <span className="zn-detail-kv-label">可用状态（包与预览可达）</span>
                          <span className="zn-detail-kv-value">
                            {detail.availability}
                            {detail.deprecatedReason ? `（原因：${detail.deprecatedReason}）` : ''}
                          </span>
                        </div>
                        <div className="zn-detail-kv-item">
                          <span className="zn-detail-kv-label">检查报告来源</span>
                          <span className="zn-detail-kv-value">{REPORT_SOURCE_LABEL[detail.reportSource]}</span>
                        </div>
                        <div className="zn-detail-kv-item">
                          <span className="zn-detail-kv-label">视觉基线确认</span>
                          <span className="zn-detail-kv-value">{BASELINE_LABEL[detail.baselineStatus]}</span>
                        </div>
                        <div className="zn-detail-kv-item">
                          <span className="zn-detail-kv-label">检索索引状态</span>
                          <span className="zn-detail-kv-value">{INDEX_LABEL[detail.indexStatus]}</span>
                        </div>
                  </div>

                  <TabList id="asset" label="资产详情分区" value={inspectorTab} onChange={setInspectorTab} tabs={[
                    { value: 'overview', label: '概览' },
                    { value: 'preview', label: '预览与截图' },
                    { value: 'docs', label: '文档与 API' },
                    { value: 'reports', label: '验证记录' },
                  ]} />

                  {/* 面板 1：概览与运维 */}
                  <TabPanel id="asset" value="overview" active={inspectorTab === 'overview'}>
                    <AssetOverviewPanel
                      detail={detail}
                      categoryText={categoryText}
                      copiedDigest={copiedDigest}
                      visibilityReason={visibilityReason}
                      autoShots={autoShots}
                      selectedBaselineShot={selectedBaselineShot}
                      existingBaselineHead={existingBaselineHead}
                      shotUrls={shotUrls}
                      baselineShotId={baselineShotId}
                      baselineReason={baselineReason}
                      deprecateReason={deprecateReason}
                      mutating={mutating}
                      onCopySha={() => void handleCopySha()}
                      onVisibilityReasonChange={setVisibilityReason}
                      onVisibilityToggle={handleVisibilityToggle}
                      onBaselineOpenChange={setBaselineOpen}
                      onBaselineShotIdChange={setBaselineShotId}
                      onBaselineReasonChange={setBaselineReason}
                      onBaselineSubmit={handleBaseline}
                      onDeprecateReasonChange={setDeprecateReason}
                      onDeprecateSubmit={handleDeprecate}
                    />
                  </TabPanel>

                  {/* 面板 2：预览与截图 */}
                  <TabPanel id="asset" value="preview" active={inspectorTab === 'preview'}>
                    <AssetPreviewPanel
                      detail={detail}
                      previewGrant={previewGrant}
                      previewLoading={previewLoading}
                      previewError={previewError}
                      shotUrls={shotUrls}
                      onRequestPreview={() => void handleRequestPreview()}
                    />
                  </TabPanel>

                  {/* 面板 3：文档与契约 */}
                  <TabPanel id="asset" value="docs" active={inspectorTab === 'docs'}>
                    <AssetDocsPanel detail={detail} componentApi={componentApi} docsText={docsText} />
                  </TabPanel>

                  {/* 面板 4：报告与兼容 */}
                  <TabPanel id="asset" value="reports" active={inspectorTab === 'reports'}>
                    <AssetReportsPanel
                      detail={detail}
                      reports={reports}
                      compat={compat}
                      probeJsonText={probeJsonText}
                      probeReason={probeReason}
                      mutating={mutating}
                      onProbeFileImport={handleProbeFileImport}
                      onProbeJsonTextChange={setProbeJsonText}
                      onProbeReasonChange={setProbeReason}
                      onSubmitCompatibility={handleSubmitCompatibility}
                    />
                  </TabPanel>
                </div>
              )}
            </section>
    </main>
  );
}
