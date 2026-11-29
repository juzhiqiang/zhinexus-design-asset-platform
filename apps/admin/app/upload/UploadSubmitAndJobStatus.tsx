'use client';

import Link from 'next/link';
import type { ReleaseManifestV1 } from '@company/contracts';
import type { PublishingManifestResult } from '../lib/uploads/manifest-form';
import { ZnIcon } from '../lib/design/icons';

export function UploadSubmitAndJobStatus({
  manifest,
  validationManifest,
  filesCount,
  selection,
  isValidatingFiles,
  checksPassed,
  canSubmit,
  isSubmitting,
  uploadProgress,
  statusMessage,
  activeJobId,
  jobState,
  onSubmitRelease,
}: {
  manifest: ReleaseManifestV1;
  validationManifest: ReleaseManifestV1;
  filesCount: number;
  selection: PublishingManifestResult;
  isValidatingFiles: boolean;
  checksPassed: boolean;
  canSubmit: boolean;
  isSubmitting: boolean;
  uploadProgress: number | null;
  statusMessage: string;
  activeJobId: string | null;
  jobState: { state?: string } | null;
  onSubmitRelease: () => void;
}) {
  return (
    <>
      <section className="zn-card zn-step-card" aria-label="最终检查并提交">
        <div className="zn-step-head">
          <span className="zn-step-badge" aria-hidden="true">4</span>
          <div className="zn-stack-sm" style={{ gap: 2 }}>
            <h2 className="zn-card-title">4. 最终检查并提交</h2>
            <p className="zn-card-subtitle">渠道: <code>web (manual-upload)</code> · 已装配文件: <strong>{filesCount}</strong> 项</p>
          </div>
        </div>
        {/* 发布前检查结论与提交操作区 */}
        <div
          className={manifest.variants.length === 0 ? 'zn-info-strip zn-row-between' : 'zn-notice zn-notice-block'}
          style={checksPassed ? { background: 'var(--zn-success-soft)', borderLeftColor: 'var(--zn-success)', color: 'var(--zn-success)' } : undefined}
        >
          <ZnIcon
            name={manifest.variants.length === 0 || isValidatingFiles ? 'info' : checksPassed ? 'circle-check-big' : 'triangle-alert'}
            size={17}
            color={manifest.variants.length === 0 ? 'var(--zn-accent)' : checksPassed ? 'var(--zn-success)' : 'var(--zn-warning)'}
            className="zn-notice-icon"
          />
          <div className="zn-stack-sm" style={{ gap: 2, flex: '1 1 auto' }}>
            <strong style={{ fontSize: 13 }}>
              {manifest.variants.length === 0
                ? '先导入发布清单'
                : isValidatingFiles
                  ? '正在检查发布产物…'
                  : checksPassed
                    ? '发布前检查已通过'
                    : '发布前检查未通过'}
            </strong>
            <span className="zn-hint">
              {manifest.variants.length === 0
                ? '请先导入冻结的 Manifest 清单与预构建产物文件。'
                : isValidatingFiles
                  ? '正在核对文件尺寸与 SHA-256，检查完成前不能提交。'
                  : checksPassed
                    ? `全部 ${validationManifest.variants.length} 个实现均已关联有效截图，可以创建不可变发布任务。`
                    : !selection.ok
                      ? selection.issues.map((issue) => issue.message).join('；')
                      : '仍有截图或文件检查未通过，请定位修正。'}
            </span>
          </div>
          <button
            type="button"
            className={canSubmit ? 'filter-btn active' : 'filter-btn'}
            style={{ padding: '10px 24px', fontSize: '14px', fontWeight: 600 }}
            disabled={!canSubmit}
            onClick={onSubmitRelease}
          >
            {isSubmitting ? '正在执行上传流水线...' : '确认并提交发布'}
          </button>
        </div>
      </section>

      {/* 进度条展示 */}
      {uploadProgress !== null && (
        <div className="zn-progress" role="progressbar" aria-label="冻结产物上传进度" aria-valuenow={uploadProgress} aria-valuemin={0} aria-valuemax={100}>
          <span className="zn-progress-value" style={{ width: `${uploadProgress}%` }} />
        </div>
      )}

      {/* 提示信息栏 */}
      {statusMessage && (
        <div id="upload-status-message" role="status" className="access-message">
          {statusMessage}
        </div>
      )}

      {/* 活跃作业轮询看板 */}
      {activeJobId && (
        <section className="spec-table-container" style={{ padding: '20px' }}>
          <div className="zn-row zn-row-between" style={{ marginBottom: '16px' }}>
            <h2 style={{ margin: 0, fontSize: '18px' }}>发布任务已创建</h2>
            <Link href={`/jobs/${activeJobId}`} className="filter-btn">
              查看任务 →
            </Link>
          </div>

          <p>任务编号：<code>{activeJobId}</code> · 状态：{jobState?.state || '正在读取…'}</p>
          {jobState?.state === 'READY' && (
            <div className="access-message" style={{ marginBottom: 12 }}>
              <strong>发布成功！</strong> 版本状态已原子写入 Ready。可前往组件画廊或通过注册表安装使用。
            </div>
          )}

          {jobState?.state === 'CONFLICT' && (
            <div className="access-error" style={{ marginBottom: 12 }}>
              <strong>版本冲突 (CONFLICT):</strong> 该包版本已发布过不同内容，不可变性保证禁止覆盖。
            </div>
          )}

          {jobState?.state === 'REJECTED' && (
            <div className="access-error" style={{ marginBottom: 12 }}>
              <strong>发布被拒绝 (REJECTED):</strong> 产物校验或依赖未通过平台合规检查。
            </div>
          )}
        </section>
      )}
    </>
  );
}
