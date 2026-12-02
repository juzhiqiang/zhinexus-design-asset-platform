'use client';

import { useEffect, useRef, useState } from 'react';
import type { ComponentVariantMeta } from '../../../lib/types';
import type { Framework } from '@company/contracts';
import { discoverOfficialEcharts, fetchMeasuredCompatibility, OFFICIAL_ECHARTS_SOURCE, type MeasuredCompatibility, type OfficialEchartsDiscovery } from '../../../lib/echarts-compatibility';
import { runStrictModeSafeEffect, type PendingRequestSlot } from '../../../lib/strict-request';

export type CompatibilityLoadState<T> = { status: 'loading' } | { status: 'error' } | { status: 'loaded'; value: T };

function OfficialDiscovery() {
  const [state, setState] = useState<CompatibilityLoadState<OfficialEchartsDiscovery>>({ status: 'loading' });
  const pendingRef = useRef<PendingRequestSlot<OfficialEchartsDiscovery> | null>(null);
  useEffect(() => (
    runStrictModeSafeEffect(
      pendingRef,
      'official-echarts',
      (signal) => discoverOfficialEcharts({ signal }),
      (value) => setState({ status: 'loaded', value }),
      () => setState({ status: 'error' }),
    )
  ), []);

  return (
    <section className="compatibility-source" aria-label="官方 ECharts 发现">
      <h4>官方 ECharts 发现</h4>
      {state.status === 'loading' && <p role="status">正在查询官方稳定版…</p>}
      {state.status === 'error' && <p role="status">官方源暂不可用或元数据无效，未获得发现结果。</p>}
      {state.status === 'loaded' && <>
        <p>官方最新稳定版：<strong>{state.value.version}</strong></p>
        <p className="compatibility-meta">查询时间：<time dateTime={state.value.checkedAt}>{state.value.checkedAt}</time></p>
      </>}
      <p className="compatibility-meta">来源：<a href={OFFICIAL_ECHARTS_SOURCE} target="_blank" rel="noopener noreferrer">npm 官方 ECharts 元数据 ↗</a></p>
      <p className="compatibility-note">发现结果不代表组件已兼容；实际支持以独立接收的实测记录为准。</p>
    </section>
  );
}

function MeasuredSupportView({ framework, state }: { framework: Framework; state: CompatibilityLoadState<MeasuredCompatibility> }) {
  const result = state.status === 'loaded' ? state.value : undefined;

  return (
    <section className="compatibility-source" aria-label="已接收实测支持">
      <h4>已接收实测支持 · {framework === 'vue' ? 'Vue' : 'React'}</h4>
      {state.status === 'loading' && <p role="status">正在读取实测记录…</p>}
      {state.status === 'error' && <p role="status">实测记录暂不可用，当前无法确认兼容性。</p>}
      {result?.kind === 'unpublished' && <p role="status">当前框架实现尚无公开发布，未验证兼容性。</p>}
      {result?.kind === 'published' && <>
        <p className="compatibility-package"><strong>{result.packageName}@{result.packageVersion}</strong></p>
        {result.records.length === 0 ? <p role="status">暂无已接收的实测兼容记录。</p> : <ul className="compatibility-records">
          {result.records.map((record) => <li key={record.compatibilityId}>
            <p><strong>ECharts {record.echartsVersion}</strong> · {record.framework === 'vue' ? 'Vue' : 'React'} {record.frameworkVersion}</p>
            <p className="compatibility-meta">记录 {record.compatibilityId} · <time dateTime={record.createdAt}>{record.createdAt}</time></p>
          </li>)}
        </ul>}
      </>}
    </section>
  );
}

function PublicMeasuredSupport({ componentId, framework, releaseId }: { componentId: string; framework: Framework; releaseId: string }) {
  const [state, setState] = useState<CompatibilityLoadState<MeasuredCompatibility>>({ status: 'loading' });
  const pendingRef = useRef<PendingRequestSlot<MeasuredCompatibility> | null>(null);
  useEffect(() => (
    runStrictModeSafeEffect(
      pendingRef,
      `${componentId}\0${framework}\0${releaseId}`,
      (signal) => fetchMeasuredCompatibility(componentId, framework, { signal }),
      (value) => setState(value.kind === 'published' && value.variantReleaseId === releaseId ? { status: 'loaded', value } : { status: 'error' }),
      () => setState({ status: 'error' }),
    )
  ), [componentId, framework, releaseId]);
  return <MeasuredSupportView framework={framework} state={state} />;
}

function DependencyList({ packages }: { packages: Record<string, string> }) {
  return <ul className="deps-list">{Object.entries(packages).map(([name, range]) => (
    <li key={name}><code>{name}</code> {range}</li>
  ))}</ul>;
}

export function DependencySidebar({ variant }: { variant: ComponentVariantMeta }) {
  const peers = variant.peerDependencies ?? {};
  return <div className="deps-block">
    <h3>项目依赖</h3>
    {Object.keys(peers).length > 0 && <DependencyList packages={peers} />}
    <a href="#compatibility" className="deps-link">查看依赖与兼容信息 <span aria-hidden="true">↗</span></a>
  </div>;
}

export function EchartsCompatibility({
  componentId, variant, measured,
}: {
  componentId: string;
  variant: ComponentVariantMeta;
  measured?: CompatibilityLoadState<MeasuredCompatibility>;
}) {
  const { framework, dependencies = {}, peerDependencies = {}, localReports } = variant;
  return (
    <section className="echarts-compatibility" aria-label="依赖与兼容">
      <h3>依赖与兼容</h3>
      <div className="compatibility-grid">
        <section className="compatibility-source" aria-label="包声明的依赖">
          <h4>包声明的依赖</h4>
          {Object.keys(dependencies).length > 0 && <><p>运行时依赖（dependencies）</p><DependencyList packages={dependencies} /></>}
          {Object.keys(peerDependencies).length > 0 && <><p>宿主依赖（peerDependencies）</p><DependencyList packages={peerDependencies} /></>}
          {!Object.keys(dependencies).length && !Object.keys(peerDependencies).length && <p>该版本未声明运行时或宿主依赖。</p>}
        </section>
        <section className="compatibility-source" aria-label="本地检查环境">
          <h4>本地检查环境</h4>
          {localReports === null ? <p>检查报告暂不可用。</p> : localReports?.length ? <ul className="compatibility-records">
            {localReports.map(report => <li key={report.id}>
              <strong>{framework === 'vue' ? 'Vue' : 'React'} {report.frameworkVersion}</strong>
              {report.reactDomVersion && ` · react-dom ${report.reactDomVersion}`}
              {report.echartsVersion && ` · ECharts ${report.echartsVersion}`}
              {report.status && ` · ${{ passed: '本地兼容检查通过', failed: '本地兼容检查失败', candidate: '候选组合' }[report.status]}`}
              <p className="compatibility-meta">报告 {report.id}</p>
            </li>)}
          </ul> : <p>暂无本地自动检查报告。</p>}
        </section>
        {(peerDependencies.echarts || dependencies.echarts) && <OfficialDiscovery />}
        {measured ? (
          <MeasuredSupportView framework={framework} state={measured} />
        ) : (
          <PublicMeasuredSupport key={variant.variantReleaseId} componentId={componentId} framework={framework} releaseId={variant.variantReleaseId} />
        )}
      </div>
    </section>
  );
}
