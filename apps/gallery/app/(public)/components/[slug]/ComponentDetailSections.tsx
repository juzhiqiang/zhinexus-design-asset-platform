'use client';

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { CopyButton } from '../../../_site/CopyButton';
import { StatusList } from '../../../_site/StatusList';
import type { ComponentVariantMeta } from '../../../lib/types';
import type { MeasuredCompatibility } from '../../../lib/echarts-compatibility';
import { EchartsCompatibility, type CompatibilityLoadState } from './EchartsCompatibility';

function subscribeToFragment(change: () => void) {
  window.addEventListener('hashchange', change);
  return () => window.removeEventListener('hashchange', change);
}

export function ComponentDetailSections({ componentId, variant, description, measured, reportsPanel, docsPanel }: {
  componentId: string;
  variant: ComponentVariantMeta;
  description: string;
  measured?: CompatibilityLoadState<MeasuredCompatibility>;
  reportsPanel?: ReactNode;
  docsPanel?: ReactNode;
}) {
  const fragment = useSyncExternalStore(subscribeToFragment, () => window.location.hash.slice(1), () => '');
  const tablist = useRef<HTMLDivElement>(null);
  // Company details mount after authorization, when native fragment scrolling may already have run.
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (target && tablist.current?.contains(target)) target.scrollIntoView({ block: 'nearest' });
  }, []);

  const code = variant.usageExample ?? variant.importCode;
  const sections = [
    { id: 'usage', label: '用法', content: (
      <section className="detail-import-panel" aria-label="组件用法">
        <div className="detail-import-head">
          <h2 className="detail-section-title">{variant.usageExample ? '用法示例' : '导入组件'}</h2>
          <CopyButton text={code} label={variant.usageExample ? '复制示例代码' : '复制导入代码'} variant="subtle" />
        </div>
        {variant.usageExample && <p className="detail-note">{variant.framework === 'react' ? 'Example.jsx' : 'Example.vue'}</p>}
        <pre className="command-box command-box--import"><code>{code}</code></pre>
        {variant.usageNote && <p className="detail-note">{variant.usageNote}</p>}
        {!variant.usageExample && <p className="detail-note">{description}</p>}
      </section>
    ) },
    { id: 'api', label: 'API', content: (variant.props.length > 0 || variant.events.length > 0 || Boolean(variant.apiNotes?.length)) && (
      <div className="detail-sections-stack">
        {variant.props.length > 0 && (
          <section className="spec-table-container" aria-label="API 属性规范">
            <div className="spec-table-header">
              <h2 id="props-spec-heading">Props 属性规范</h2>
            </div>

            <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="props-spec-heading">
              <table className="spec-table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '20%' }}>属性名</th>
                    <th scope="col" style={{ width: '20%' }}>类型 (Type)</th>
                    <th scope="col" style={{ width: '15%' }}>是否必填</th>
                    <th scope="col" style={{ width: '15%' }}>声明默认值</th>
                    <th scope="col" style={{ width: '30%' }}>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {variant.props.map((prop) => (
                    <tr key={prop.name}>
                      <td data-label="属性名"><span className="code-badge">{prop.name}</span></td>
                      <td data-label="类型 (Type)"><span className="code-badge code-badge--type">{prop.type}</span></td>
                      <td data-label="是否必填">
                        {prop.required ? <span className="badge-required">必填</span> : <span className="badge-optional">可选</span>}
                      </td>
                      <td data-label="声明默认值"><code>{prop.defaultValue ?? '—'}</code></td>
                      <td data-label="说明">{prop.description || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {variant.events.length > 0 && (
          <section className="spec-table-container" aria-label="事件规范">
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
                  {variant.events.map((evt) => (
                    <tr key={evt.name}>
                      <td data-label="事件名称"><span className="code-badge">{evt.name}</span></td>
                      <td data-label="载荷类型 (Payload)"><span className="code-badge code-badge--payload">{evt.payload}</span></td>
                      <td data-label="说明">{evt.description || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {variant.apiNotes && variant.apiNotes.length > 0 && <ul className="detail-note">{variant.apiNotes.map((note, i) => <li key={i}>{note}</li>)}</ul>}
      </div>
    ) },
    { id: 'compatibility', label: '依赖与兼容', content: <EchartsCompatibility componentId={componentId} variant={variant} measured={measured} /> },
    { id: 'verification', label: '验证信息', content: (
      <StatusList availability={variant.availability} reportSource={variant.reportSource} baselineStatus={variant.baselineStatus}
        indexStatus={variant.indexStatus} packageLabel={`${variant.packageName}@${variant.packageVersion}`} />
    ) },
    { id: 'reports', label: '检查报告', content: reportsPanel },
    { id: 'docs', label: '组件文档', content: docsPanel },
  ].filter(section => section.content);
  const selected = sections.some(section => section.id === fragment) ? fragment : 'usage';

  return <>
    <div ref={tablist} className="detail-section-nav" role="tablist" aria-label="详情章节">
      {sections.map(({ id, label }, index) => (
        <button key={id} id={id} type="button" role="tab" aria-controls={`panel-${id}`}
          aria-selected={id === selected} tabIndex={id === selected ? 0 : -1}
          onClick={() => { window.location.hash = id; }}
          onKeyDown={event => {
            const last = sections.length - 1;
            const next = { ArrowLeft: index === 0 ? last : index - 1, ArrowRight: index === last ? 0 : index + 1, Home: 0, End: last }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            const button = tablist.current?.children[next] as HTMLButtonElement;
            button.focus();
            button.click();
          }}>{label}</button>
      ))}
    </div>
    {sections.map(({ id, content }) => (
      <div key={id} id={`panel-${id}`} role="tabpanel" aria-labelledby={id} hidden={selected !== id} tabIndex={0}>{content}</div>
    ))}
  </>;
}
