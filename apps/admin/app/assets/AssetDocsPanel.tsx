'use client';

import type { ApiMessages, ComponentApiV1 } from '@company/contracts';

type VariantDetail = ApiMessages['variantReleaseResponse'];

export function AssetDocsPanel({
  detail,
  componentApi,
  docsText,
}: {
  detail: VariantDetail;
  componentApi: ComponentApiV1 | null;
  docsText: string | null;
}) {
  return (
    <div className="zn-stack">
      <div className="zn-stack-sm">
        <h3 className="zn-field-label">快速安装与 ESM 导入</h3>
        <pre className="zn-code-block">
          {`pnpm add ${detail.package.name}@${detail.package.version}\nimport { ${detail.variant.exportName} } from '${
            detail.variant.exportPath === '.'
              ? detail.package.name
              : `${detail.package.name}/${detail.variant.exportPath.replace(/^\.\//, '')}`
          }';`}
        </pre>
      </div>

      <div className="zn-stack-sm">
        <h3 className="zn-field-label">组件 API 参数与事件契约（{detail.variant.api.path}）</h3>
        {componentApi ? (
          <div className="zn-stack-sm">
            <span className="zn-hint">
              属性（{componentApi.props.length}）· 事件（{componentApi.events.length}）
              {componentApi.styleExport ? ` · 样式导出 ${componentApi.styleExport}` : ''}
            </span>
            {componentApi.props.length > 0 && (
              <div className="zn-table-scroll" role="region" aria-label="组件 API 属性表" tabIndex={0}>
                <table className="zn-table">
                  <thead>
                    <tr>
                      <th>属性名</th>
                      <th>类型</th>
                      <th>必填</th>
                      <th>Schema / 编辑器提示</th>
                    </tr>
                  </thead>
                  <tbody>
                    {componentApi.props.map((prop) => (
                      <tr key={prop.name}>
                        <td className="zn-table-cell-mono zn-table-cell-strong">{prop.name}</td>
                        <td className="zn-table-cell-mono">{prop.type}</td>
                        <td>{prop.required ? '是' : '否'}</td>
                        <td className="zn-table-cell-mono">
                          {prop.schema ? JSON.stringify(prop.schema) : prop.editor ? JSON.stringify(prop.editor) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {componentApi.events.length > 0 && (
              <div className="zn-checks">
                {componentApi.events.map((ev) => (
                  <div className="zn-check" key={ev.name}>
                    <span className="zn-check-label">
                      事件 <code>{ev.name}</code>
                    </span>
                    <span className="zn-hint">
                      载荷：<code>{ev.payload}</code>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="zn-hint">未能读取或解析组件 API 描述文件。</p>
        )}
      </div>

      <div className="zn-stack-sm">
        <h3 className="zn-field-label">组件文档（{detail.variant.docs.path}）</h3>
        {docsText ? (
          <pre className="zn-code-block">{docsText}</pre>
        ) : (
          <p className="zn-hint">暂无可显示的文档正文。</p>
        )}
      </div>
    </div>
  );
}
