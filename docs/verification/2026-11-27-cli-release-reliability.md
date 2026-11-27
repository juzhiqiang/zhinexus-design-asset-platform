# CLI 发布可靠性修复验证

## 范围与基线

- 2026-11-27，基线 `e8d61cc0`；Node 26.13.0 / pnpm 12.18.0 / Windows x64。
- 四项修复：multipart 真实切片和 ETag 检查点、同会话 URL 续签、私有 CA 连续信任、分发候选不可覆盖。
- 原用户组件及其冻结材料不参与重打包或重发；本次使用随机隔离的 PostgreSQL / MinIO / Verdaccio 测试设施，不接管已有容器。

## TDD 记录

- 契约 RED：`pnpm exec vitest run tests/contracts/upload-contract.test.ts`，1 失败 / 3 通过；合法 refresh 请求因未注册契约被拒。
- API RED：`pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/upload-refresh.test.ts`，2 失败；真实 HTTP refresh 路由返回 404。
- 契约 GREEN：`pnpm --filter @company/contracts schemas:generate`、强制 `pnpm build:services` 后，`pnpm exec vitest run tests/contracts/upload-contract.test.ts tests/contracts/api-schema.test.ts`，2 文件 / 35 测试通过。
- API 初轮 GREEN：`pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/upload-refresh.test.ts tests/platform/uploads.test.ts tests/platform/storage.test.ts`，3 文件 / 8 测试通过。完成原 multipart 第 1 片后重启 API、refresh 原 uploadId、上传剩余 2 片、冻结同一 SHA-256；TTL 未变化。

## 后续收口

- API 补充同渠道不同 client、已停用身份后，重跑 `tests/platform/upload-refresh.test.ts`，2/2 通过。`pnpm verify:workspace`、`pnpm verify:docs` 通过；原架构 SHA-256 为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`，与基线一致。

CLI、TLS、分发、全仓与仓外安装验证尚在执行，完成后在本记录追加实际命令、结果及冻结摘要；本记录当前不构成生产验收通过。
