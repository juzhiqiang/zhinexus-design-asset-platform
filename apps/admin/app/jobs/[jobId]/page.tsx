'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { getAuthCredentials, getAuthHeaders, getStoredSession, loadCompanySession, notifySessionExpired, platformApiOrigin } from '../../lib/auth';
import { fetchReleaseJob } from '../../lib/uploads/manifest-form';
import { ZnIcon } from '../../lib/design/icons';
import { jobStateLabel, jobStageLabel } from '../job-labels';

/** 步骤器固定 7 步（tests/browser/manual-release.spec.ts 断言 `.pipeline-step` 为 7）。 */
const stages = [
  'PENDING',
  'FINALIZE_OBJECTS',
  'ENSURE_PACKAGES',
  'REGISTER_ASSETS',
  'CHECK_AVAILABILITY',
  'READY_TX',
  'READY',
];

const CHECKPOINT_ORDER = ['PENDING', 'FINALIZE_OBJECTS', 'ENSURE_PACKAGES', 'REGISTER_ASSETS', 'CHECK_AVAILABILITY', 'READY_TX', 'READY'];

/** 可达性检查清单：按当前推进点推导真实状态，不写死示例数据。 */
const AVAILABILITY_CHECKS: { key: string; label: string; stage: string }[] = [
  { key: 'objects', label: '冻结对象摘要', stage: 'FINALIZE_OBJECTS' },
  { key: 'packages', label: 'Verdaccio 包版本', stage: 'ENSURE_PACKAGES' },
  { key: 'preview', label: '静态预览入口', stage: 'CHECK_AVAILABILITY' },
  { key: 'database', label: 'PostgreSQL 事务', stage: 'READY_TX' },
];

export default function JobDetailPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = use(params);
  const [job, setJob] = useState<any>(null);
  const [error, setError] = useState<string>('');
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let token = getStoredSession()?.token;

    let timer: any;
    let cancelled = false;

    async function poll() {
      try {
        const data = await fetchReleaseJob(platformApiOrigin, token!, jobId);
        if (!cancelled) {
          setJob(data);
          if (data.state !== 'READY' && data.state !== 'CONFLICT' && data.state !== 'REJECTED') {
            timer = setTimeout(poll, 700);
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          if (typeof err?.message === 'string' && err.message.includes('(401)')) {
            notifySessionExpired();
            return;
          }
          setError(err.message);
          timer = setTimeout(poll, 1500);
        }
      }
    }

    if (token) {
      void poll();
    } else {
      void loadCompanySession().then((session) => {
        token = session?.token;
        if (cancelled) return;
        if (token) void poll();
        else setError('未登录或未找到凭证，请先登录控制台');
      });
    }

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [jobId]);

  const handleRetry = async () => {
    const session = getStoredSession();
    if (!session?.token) return;
    setRetrying(true);
    try {
      const res = await fetch(`${platformApiOrigin}/v1/releases/${jobId}/retry`, {
        credentials: getAuthCredentials(session),
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        method: 'POST',
        headers: getAuthHeaders(session),
      });
      if (!res.ok) {
        if (res.status === 401) {
          notifySessionExpired();
          return;
        }
        throw new Error(await res.text());
      }
      setJob((prev: any) => ({ ...prev, state: 'PENDING', stage: 'PENDING' }));
    } catch (err: any) {
      setError(`重试失败: ${err.message}`);
    } finally {
      setRetrying(false);
    }
  };

  const currentStageIndex = stages.indexOf(job?.stage ?? job?.state ?? 'PENDING');
  const isReady = job?.state === 'READY';
  const isStopped = job?.state === 'CONFLICT' || job?.state === 'REJECTED';
  const isPaused = job?.state === 'RETRY_WAIT';
  const currentLabel = isReady ? '发布结果：已就绪' : isStopped ? '发布结果：已终止' : isPaused ? '等待重试' : job ? '正在推进发布阶段' : '正在读取任务状态';

  const checkState = (stage: string): 'done' | 'current' | 'todo' | 'stopped' => {
    const target = CHECKPOINT_ORDER.indexOf(stage);
    const now = currentStageIndex < 0 ? 0 : currentStageIndex;
    if (isReady || target < now) return 'done';
    if (target === now) return isStopped ? 'stopped' : 'current';
    return 'todo';
  };

  return (
    <main>
      <nav className="breadcrumb" aria-label="面包屑">
        <Link href="/jobs">发布任务</Link>
        <span>/</span>
        <span>任务跟踪</span>
      </nav>

      <div className="zn-page-header access-heading">
        <div className="zn-header-copy">
          <h1>发布任务详情</h1>
          <p className="lead">跟踪不可变产物从对象冻结到可用性确认的完整流水线。任务编号：<span style={{ fontFamily: 'var(--zn-font-mono)', fontSize: 16 }}>{jobId}</span></p>
        </div>
        <div className="zn-header-actions">
          <button className="filter-btn" onClick={() => window.location.reload()}>
            <ZnIcon name="refresh-cw" size={15} color="var(--zn-muted)" />刷新状态
          </button>
        </div>
      </div>

      {error && <p className="access-error" role="alert">{error}</p>}

      {/* 阶段指示器 */}
      <section className="zn-card-raised zn-stack" aria-label="推进阶段">
        <div className="zn-card-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="zn-card-title">推进阶段</h2>
            <p className="zn-card-subtitle">{isReady || isStopped ? '已停止自动轮询' : '自动轮询'}</p>
          </div>
          <span className={`zn-badge ${isReady ? 'zn-badge-success' : isStopped ? 'zn-badge-danger' : 'zn-badge-warning'}`}>
            <span className="zn-badge-dot" />
            {job ? jobStateLabel(job.state) : '正在读取…'}
          </span>
        </div>
        <div className="zn-stepper">
          {stages.map((st, i) => {
            const state = isReady ? 'done' : i < currentStageIndex ? 'done' : i === currentStageIndex ? (isStopped || isPaused ? 'stopped' : 'current') : 'todo';
            return (
              <div key={st} className={`zn-step zn-step-${state} pipeline-step`} data-step={st}>
                <div className="zn-step-state">
                  <ZnIcon
                    name={state === 'stopped' ? 'triangle-alert' : state === 'todo' ? 'circle' : state === 'current' ? 'loader-circle' : 'check'}
                    size={14}
                    className="zn-step-icon"
                    color={state === 'done' ? 'var(--zn-success)' : state === 'current' ? 'var(--zn-accent)' : 'var(--zn-muted)'}
                  />
                  <span className="zn-step-status">{state === 'done' ? '已通过' : state === 'stopped' ? isPaused ? '等待重试' : '已终止' : state === 'current' ? '当前阶段' : '未到达'}</span>
                </div>
                <div className="zn-step-name">{jobStageLabel(st)}<br /><code>{st}</code></div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 状态看板 */}
      <div className="status-grid">
        <div className="status-card">
          <span className="label"><ZnIcon name="activity" size={14} color="var(--zn-muted)" />任务状态 (State)</span>
          <span className={`value ${job?.state === 'READY' ? 'ready' : ''}`}>{job ? jobStateLabel(job.state) : '正在读取…'}</span>
        </div>
        <div className="status-card">
          <span className="label"><ZnIcon name="git-commit-horizontal" size={14} color="var(--zn-muted)" />当前推进点 (Stage)</span>
          <span className="value">{job?.stage ?? 'INITIALIZING'}</span>
        </div>
        <div className="status-card">
          <span className="label"><ZnIcon name="rotate-ccw" size={14} color="var(--zn-muted)" />重试计数 (Attempt)</span>
          <span className="value">{job?.attempt ?? 0}</span>
        </div>
        <div className="status-card">
          <span className="label"><ZnIcon name="timer" size={14} color="var(--zn-muted)" />轮询建议间隔</span>
          <span className="value">{job?.pollAfterMs ?? 1000} ms</span>
        </div>
      </div>

      {/* 成功 / 可重试 / 终态失败处理 */}
      {job?.state === 'READY' && (
        <div className="access-message" role="status">
          <h3 style={{ margin: '0 0 8px', fontSize: '16px' }}>发布任务已成功到达 READY 状态</h3>
          <p style={{ margin: '0 0 16px', fontSize: '13px' }}>
            包与只读预览资源均可达。READY 不代表视觉基线已确认或兼容性检查已通过。
          </p>
          <div className="zn-row" style={{ gap: 10 }}>
            <Link href="/assets" className="filter-btn active" style={{ display: 'inline-block' }}>
              查看已发布资产 →
            </Link>
            <Link href="/upload" className="filter-btn" style={{ display: 'inline-block' }}>
              返回发布控制台 →
            </Link>
          </div>
          {Array.isArray(job?.baselineCandidates) && job.baselineCandidates.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <strong style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>
                自动截图基线候选（{job.baselineCandidates.length} 项，可在「资产管理」确认视觉基线）：
              </strong>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
                {job.baselineCandidates.map((cand: { screenshotId: string; variantId: string; exampleId: string; environmentKey: string }) => (
                  <li key={cand.screenshotId}>
                    <code>{cand.variantId}</code> · 示例 <code>{cand.exampleId}</code> · 环境 <code>{cand.environmentKey.slice(0, 12)}…</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {job?.state === 'RETRY_WAIT' && (
        <div className="access-error" role="alert">
          <h3 style={{ margin: '0 0 8px', fontSize: '16px' }}>发布任务等待重试: RETRY_WAIT</h3>
          <p style={{ margin: '0 0 16px', fontSize: '13px' }}>
            {job.lastError ? JSON.stringify(job.lastError) : '外部存储或注册表暂时不可达，可手动触发幂等恢复重试。'}
          </p>
          <button type="button" className="filter-btn active" disabled={retrying} onClick={handleRetry}>
            {retrying ? '重试中...' : '重试任务 (Retry Job)'}
          </button>
        </div>
      )}

      {(job?.state === 'CONFLICT' || job?.state === 'REJECTED') && (
        <div className="access-error" role="alert">
          <h3 style={{ margin: '0 0 8px', fontSize: '16px' }}>发布任务已终止: {job.state}</h3>
          <p style={{ margin: '0 0 6px', fontSize: '13px' }}>
            {job.lastError ? JSON.stringify(job.lastError) : '任务因不可变冲突或契约校验未通过而关闭，不可原地重试，请递增版本号或修正产物后重新发布。'}
          </p>
        </div>
      )}

      <div className="zn-grid-2">
        {/* 当前结果与阶段检查 */}
        <section className="zn-card-raised zn-stack" aria-label="当前操作">
          <div className="zn-card-head" style={{ marginBottom: 0 }}>
            <div className="zn-row" style={{ gap: 10 }}>
              <span className="zn-motif" style={{ position: 'static', width: 34, height: 34, opacity: 1, background: 'var(--zn-accent-soft)', borderRadius: 10, display: 'grid', placeItems: 'center' }}>
                <ZnIcon name="scan-line" size={16} color="var(--zn-accent)" />
              </span>
              <div>
                <h2 className="zn-card-title">{currentLabel}</h2>
                <p className="zn-card-subtitle">检查冻结文件、预览入口及已登记的 npm 包</p>
              </div>
            </div>
            <span className={`zn-badge ${isReady ? 'zn-badge-success' : isStopped ? 'zn-badge-danger' : 'zn-badge-warning'}`}>
              <span className="zn-badge-dot" />
              {isReady ? '已完成' : isStopped ? '已终止' : isPaused ? '等待重试' : '当前阶段'}
            </span>
          </div>

          <div className="zn-progress" role="progressbar" aria-label="发布阶段进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, Math.round(((currentStageIndex < 0 ? 0 : currentStageIndex) / (CHECKPOINT_ORDER.length - 1)) * 100)))}>
            <span className="zn-progress-value" style={{ width: `${Math.max(0, Math.min(100, Math.round(((currentStageIndex < 0 ? 0 : currentStageIndex) / (CHECKPOINT_ORDER.length - 1)) * 100)))}%` }} />
          </div>

          <div className="zn-checks">
            {AVAILABILITY_CHECKS.map(check => {
              const state = checkState(check.stage);
              return (
                <div className="zn-check" key={check.key}>
                  <span className="zn-check-group">
                    <ZnIcon
                      name={state === 'done' ? 'check' : state === 'current' ? 'loader-circle' : 'clock-3'}
                      size={15}
                      className="zn-check-icon"
                      color={state === 'done' ? 'var(--zn-success)' : state === 'current' ? 'var(--zn-accent)' : 'var(--zn-subtle)'}
                    />
                    <span className="zn-check-label">{check.label}</span>
                  </span>
                  <span className="zn-check-status" style={{ color: state === 'done' ? 'var(--zn-success)' : state === 'current' ? 'var(--zn-accent)' : 'var(--zn-muted)' }}>
                    {state === 'done' ? '阶段已通过' : state === 'stopped' ? '已终止' : state === 'current' ? isPaused ? '等待重试' : '当前阶段' : '未到达'}
                  </span>
                </div>
              );
            })}
            {!!job?.missingArtifacts?.length && (
              <div className="zn-check">
                <span className="zn-check-group">
                  <ZnIcon name="triangle-alert" size={15} className="zn-check-icon" color="var(--zn-danger)" />
                  <span className="zn-check-label">缺失产物</span>
                </span>
                <span className="zn-check-status" style={{ color: 'var(--zn-danger)' }}>{job.missingArtifacts.join('、')}</span>
              </div>
            )}
          </div>
        </section>

        {/* 阶段进度 */}
        <section className="zn-card-raised zn-stack" aria-label="阶段进度">
          <h2 className="zn-card-title" style={{ marginBottom: 0 }}>阶段进度</h2>
          <p className="match-hint">依据当前状态与推进点展示，不是事件日志，不包含逐步时间或历史重试记录。</p>
          <p>当前状态：{job ? jobStateLabel(job.state) : '正在读取…'} <code>{job?.state}</code></p>
          <p>当前推进点：{job?.stage ? jobStageLabel(job.stage) : '尚未读取'} <code>{job?.stage}</code></p>
        </section>
      </div>
    </main>
  );
}
