'use client';

import type { ChangeEvent, FormEvent } from 'react';
import type { ApiMessages, CheckReportV1 } from '@company/contracts';
import type { CompatibilityItem } from '../lib/assets-client';
import { ZnIcon } from '../lib/design/icons';

type VariantDetail = ApiMessages['variantReleaseResponse'];

export function AssetReportsPanel({
  detail,
  reports,
  compat,
  probeJsonText,
  probeReason,
  mutating,
  onProbeFileImport,
  onProbeJsonTextChange,
  onProbeReasonChange,
  onSubmitCompatibility,
}: {
  detail: VariantDetail;
  reports: CheckReportV1[];
  compat: CompatibilityItem[];
  probeJsonText: string;
  probeReason: string;
  mutating: boolean;
  onProbeFileImport: (event: ChangeEvent<HTMLInputElement>) => void;
  onProbeJsonTextChange: (value: string) => void;
  onProbeReasonChange: (value: string) => void;
  onSubmitCompatibility: (event: FormEvent) => void;
}) {
  return (
    <div className="zn-stack">
      <div className="zn-stack-sm">
        <h3 className="zn-field-label">本地自动检查报告（{reports.length}）</h3>
        {reports.length > 0 ? (
          <div className="zn-checks">
            {reports.map((rep) => (
              <div className="zn-check" key={rep.id}>
                <span className="zn-check-group">
                  <ZnIcon name="circle-check-big" size={14} color="var(--zn-success)" />
                  <span className="zn-check-label">
                    <code>{rep.id}</code> · 示例 <code>{rep.exampleId}</code> · {rep.environment.renderer} / {rep.environment.theme}
                  </span>
                </span>
                <span className="zn-hint">
                  基线：{rep.baselineResult} · 检查项 {rep.checks.filter((c) => c.status === 'passed').length}/{rep.checks.length} 通过
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="zn-hint">当前版本无本地自动检查报告（如网页手动上传渠道）。</p>
        )}
      </div>

      <div>
        <h3 className="zn-field-label" style={{ marginBottom: 8 }}>已验收 ECharts 兼容实测记录（{compat.length}）</h3>
        {compat.length ? (
          <div className="zn-checks">
            {compat.map((item) => (
              <div className="zn-check" key={item.compatibilityId}>
                <span className="zn-check-group">
                  <ZnIcon name="shield-check" size={14} color="var(--zn-success)" />
                  <span className="zn-check-label">
                    {item.framework} {item.frameworkVersion} · ECharts {item.echartsVersion}
                  </span>
                </span>
                <span className="zn-check-status" style={{ color: 'var(--zn-success)' }}>{item.status}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="zn-hint">暂无额外登记的 ECharts 兼容实测证据。</p>
        )}
      </div>

      {detail.availability === 'Ready' && (
        <details className="zn-details-card zn-stack-sm">
          <summary>登记兼容实测证据</summary>
          <p className="zn-hint">作用范围：当前实现版本 · {detail.variant.variantId} · {detail.package.version}</p>
          <form className="zn-stack-sm" onSubmit={onSubmitCompatibility}>
            <div className="zn-row zn-row-between">
              <h3 className="zn-field-label">登记 ECharts 兼容实测证据（a-t10-sdk-probe）</h3>
              <label className="zn-btn" style={{ cursor: 'pointer' }}>
                导入探测 JSON
                <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={onProbeFileImport} />
              </label>
            </div>
            <label className="zn-field">
              <span className="zn-hint">探测证据 JSON 内容（服务端将严格核验包摘要、双框架消费者与环境键，不执行代码）</span>
              <textarea
                className="zn-input zn-input-mono"
                rows={4}
                value={probeJsonText}
                placeholder='粘贴 {"schemaVersion":1,"kind":"a-t10-sdk-probe",...}'
                onChange={(e) => onProbeJsonTextChange(e.target.value)}
              />
            </label>
            <label className="zn-field">
              <span className="zn-hint">验收说明</span>
              <input
                className="zn-input"
                value={probeReason}
                placeholder="例如：本地双框架 ECharts 6.1.0 实测通过"
                required
                onChange={(e) => onProbeReasonChange(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="filter-btn active"
              disabled={mutating || !probeJsonText.trim() || !probeReason.trim()}
            >
              提交兼容实测证据
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
