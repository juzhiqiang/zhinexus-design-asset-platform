const STATE_LABELS: Record<string, string> = {
  ALL: '全部状态', UPLOADING: '上传中', VALIDATING: '校验中', PENDING: '等待发布',
  PUBLISHING: '发布中', RETRY_WAIT: '等待重试', READY: '已就绪', REJECTED: '已拒绝', CONFLICT: '版本冲突',
};
const STAGE_LABELS: Record<string, string> = {
  PENDING: '等待发布', FINALIZE_OBJECTS: '冻结对象', ENSURE_PACKAGES: '确认包版本',
  REGISTER_ASSETS: '登记资产', CHECK_AVAILABILITY: '检查可达性', READY_TX: '确认就绪事务', READY: '已就绪',
};
export const jobStateLabel = (state: string) => STATE_LABELS[state] ?? state;
export const jobStageLabel = (stage: string) => STAGE_LABELS[stage] ?? stage;
