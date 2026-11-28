'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ApiMessages, ComponentCategory } from '@company/contracts';
import { AssetApiError, listMyComponents } from '../lib/assets-client';
import { listComponentCategories, readPublishingOptions } from '../lib/categories-client';
import { getStoredSession, platformApiOrigin, SESSION_EXPIRED_EVENT } from '../lib/auth';
import { ServiceUnavailableState } from '../lib/design/ServiceUnavailableState';
import { assetDetailHref, assetListHref, parseAssetListState, type AssetListState } from './asset-navigation';

type ComponentItem = ApiMessages['componentsResponse']['items'][number];

function AssetList() {
  const params = useSearchParams();
  const router = useRouter();
  const state = parseAssetListState(params);
  const { query, framework, category, page, view } = state;
  const returnTo = assetListHref(state);
  const legacyReleaseId = params.get('releaseId');
  const requestRef = useRef(0);
  const [items, setItems] = useState<ComponentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState<ComponentCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const update = (patch: Partial<AssetListState>) => router.push(assetListHref({ ...state, ...patch }));

  useEffect(() => {
    if (legacyReleaseId) router.replace(assetDetailHref(legacyReleaseId, returnTo));
    else if (params.get('page') !== null && params.get('page') !== String(page)) router.replace(returnTo);
  }, [legacyReleaseId, returnTo, page, params, router]);

  useEffect(() => {
    const session = getStoredSession();
    if (!session) return;
    const controller = new AbortController();
    const abortCategories = () => controller.abort();
    window.addEventListener(SESSION_EXPIRED_EVENT, abortCategories);
    const conn = { apiUrl: platformApiOrigin, token: session.token, signal: controller.signal };
    void readPublishingOptions(conn).then((opts) => { if (!controller.signal.aborted) setCategories(opts.categories); })
      .catch(() => listComponentCategories(conn).then((list) => {
        if (!controller.signal.aborted) setCategories(list.items.filter((c) => c.enabled));
      }).catch(() => {}));
    return () => { controller.abort(); window.removeEventListener(SESSION_EXPIRED_EVENT, abortCategories); };
  }, []);

  const loadList = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);
    setItems([]);
    try {
      const data = await listMyComponents({ query: query.trim() || undefined, framework: framework === 'all' ? undefined : framework, category: category || undefined, page, pageSize });
      if (request !== requestRef.current) return;
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      if (request !== requestRef.current) return;
      setItems([]);
      setTotal(0);
      setError({ status: err instanceof AssetApiError ? err.status : undefined, message: err instanceof Error ? err.message : '读取组件资产失败。' });
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [query, framework, category, page]);

  useEffect(() => {
    void loadList();
    return () => { requestRef.current++; };
  }, [loadList]);

  useEffect(() => {
    const clear = () => {
      requestRef.current++;
      setItems([]);
      setTotal(0);
      setCategories([]);
      setLoading(false);
      setError({ status: 401, message: '会话已失效，请重新登录。' });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, clear);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, clear);
  }, []);

  const variants = items.flatMap((item) => item.variants.map((variant) => ({ componentId: item.componentId, ...variant })));
  const implementationLink = (variant: ComponentItem['variants'][number]) => (
    <Link
      className={`zn-impl-chip ${variant.framework === 'vue' ? 'zn-impl-chip-vue' : 'zn-impl-chip-react'}`}
      href={assetDetailHref(variant.variantReleaseId, returnTo)}
    >
      {variant.framework === 'vue' ? 'Vue 3' : 'React 19'} · {variant.variantId}<span aria-hidden="true"> →</span>
    </Link>
  );

  return <main className="zn-stack">
    <div className="zn-page-header">
      <div className="zn-header-copy"><p className="eyebrow">01 / ASSET REGISTRY</p><h1>资产管理</h1><p className="lead">查看和维护已授权组件，分别进入 Vue / React 实现的版本、预览与验证材料。</p></div>
      <div className="zn-header-actions"><Link className="filter-btn active" href="/upload">上传新版本</Link><button className="filter-btn" type="button" disabled={loading} onClick={() => void loadList()}>刷新列表</button></div>
    </div>
    <section className="zn-card" aria-label="组件资产列表">
      <div className="zn-card-head"><div><h2 className="zn-card-title">已发布组件与实现</h2><p className="zn-card-subtitle">共 {total} 个逻辑组件 · 本页 Vue {variants.filter((v) => v.framework === 'vue').length} / React {variants.filter((v) => v.framework === 'react').length} 个实现</p></div></div>
      <div className="zn-toolbar">
        <div className="zn-toolbar-group">
          <input className="zn-input" style={{ width: 240, maxWidth: '100%' }} type="search" aria-label="搜索组件 ID 或导出名" placeholder="搜索组件 ID 或导出名" value={query} onChange={(e) => update({ query: e.target.value, page: 1 })} />
          <select className="zn-input" style={{ width: 136 }} aria-label="框架筛选" value={framework} onChange={(e) => update({ framework: e.target.value as AssetListState['framework'], page: 1 })}><option value="all">全部框架</option><option value="vue">Vue 3</option><option value="react">React 19</option></select>
          <select className="zn-input" style={{ width: 172 }} aria-label="分类筛选" value={category} onChange={(e) => update({ category: e.target.value, page: 1 })}><option value="">全部分类</option>{categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name} ({cat.id})</option>)}</select>
          <button type="button" className="filter-btn" onClick={() => update({ query: '', framework: 'all', category: '', page: 1 })}>清除筛选</button>
        </div>
        <div className="zn-toolbar-end">
          <label className="zn-inline-select">
            <span>视图</span>
            <select className="zn-input" style={{ width: 138 }} aria-label="资产列表视图" value={view} onChange={(e) => update({ view: e.target.value as AssetListState['view'] })}><option value="components">逻辑组件</option><option value="variants">实现明细</option></select>
          </label>
        </div>
      </div>
      {error ? <ServiceUnavailableState status={error.status} message={error.message} onRetry={() => void loadList()} /> : <>
        <div className="zn-table-scroll" role="region" aria-label="组件资产表格" tabIndex={0}>
          <table className="zn-table"><thead><tr><th scope="col">组件 ID</th><th scope="col">框架实现与详情</th><th scope="col">NPM 包与版本</th></tr></thead><tbody>
            {view === 'components' ? items.map((item) => <tr key={item.componentId}><th scope="row" className="zn-table-cell-mono">{item.componentId}</th><td><div className="zn-row" style={{ flexWrap: 'wrap', gap: 8 }}>{item.variants.map((variant) => <span key={variant.variantReleaseId}>{implementationLink(variant)}</span>)}</div></td><td><div className="zn-pkg-stack">{item.variants.map((variant) => <div key={variant.variantReleaseId} className="zn-pkg-line">{variant.framework.toUpperCase()} · {variant.packageName}@{variant.packageVersion}</div>)}</div></td></tr>) : variants.map((variant) => <tr key={variant.variantReleaseId}><th scope="row" className="zn-table-cell-mono">{variant.componentId}</th><td>{implementationLink(variant)}</td><td className="zn-table-cell-mono">{variant.packageName}@{variant.packageVersion}</td></tr>)}
            {!items.length && <tr><td colSpan={3}>{loading ? '正在读取组件资产…' : '当前筛选条件下暂无已发布组件。可前往「上传发布」提交首批组件包。'}</td></tr>}
          </tbody></table>
        </div>
        <nav className="zn-pagination" aria-label="资产列表分页"><span className="zn-hint">共 {total} 个逻辑组件 · 第 {page} / {totalPages} 页</span><div className="zn-row" style={{ gap: 8 }}><button type="button" className="zn-btn" disabled={loading || page <= 1} onClick={() => update({ page: page - 1 })}>上一页</button><button type="button" className="zn-btn" disabled={loading || page >= totalPages} onClick={() => update({ page: page + 1 })}>下一页</button></div></nav>
      </>}
    </section>
  </main>;
}

export default function AssetsPage() {
  return <Suspense fallback={<p>正在读取资产筛选…</p>}><AssetList /></Suspense>;
}
