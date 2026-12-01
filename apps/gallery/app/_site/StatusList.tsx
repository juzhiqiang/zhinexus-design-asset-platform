/**
 * 详情页独立验证状态面板：严格区分资源可达性、检查报告来源、视觉基线与检索索引，
 * 不合并为“全部通过”单一结论。
 */
export function StatusList({
  availability,
  reportSource,
  baselineStatus,
  indexStatus,
  packageLabel,
}: {
  availability?: string;
  reportSource?: string;
  baselineStatus?: string;
  indexStatus?: string;
  packageLabel: string;
}) {
  return (
    <section id="verification" className="detail-status-panel" aria-label="资产就绪与合规状态">
      <h2 className="detail-section-title">验证信息</h2>
      <dl className="status-grid">
        <div className="status-row">
          <dt className="status-label">可用状态</dt>
          <dd className={`status-value ${availability === 'Ready' ? 'is-ready' : ''}`}>
            {availability === 'Ready' && <span className="live-indicator" aria-hidden="true" />}
            <span>{availability ?? '未知'}</span>
          </dd>
        </div>

        <div className="status-row">
          <dt className="status-label">检查报告来源</dt>
          <dd className={`status-value ${reportSource === 'local-automatic' ? 'is-accent' : ''}`}>
            {reportSource ?? 'none'}
          </dd>
        </div>

        <div className="status-row">
          <dt className="status-label">视觉基线</dt>
          <dd className={`status-value ${baselineStatus === 'accepted' ? 'is-ready' : ''}`}>
            {baselineStatus ?? 'unconfirmed'}
          </dd>
        </div>

        <div className="status-row">
          <dt className="status-label">检索索引</dt>
          <dd className="status-value">{indexStatus ?? 'pending'}</dd>
        </div>

        <div className="status-row">
          <dt className="status-label">发布包版本</dt>
          <dd className="status-value status-value--mono">{packageLabel}</dd>
        </div>
      </dl>
    </section>
  );
}
