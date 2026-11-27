# CLI 发布可靠性修复计划

> 按 TDD 执行；上传、CA 和分发候选在各自 worktree 实施，公共契约由主任务收口。

**目标：** 修复上线审查确认的分片上传、上传 URL 过期恢复、私有 CA 连续信任和同版本候选覆盖四项缺陷。

**设计：** 大文件按服务端计划切片，逐片保存 ETag，完成时提交精确分片清单。新增认证的 `POST /v1/uploads/:id/refresh`，请求 `{ manifestDigest }`，响应复用 `createUploadResponse`；只为原会话的对象键和 multipart ID 续签，不创建替代会话。CA 随精确 API origin 的登录保存，后续请求继续校验证书；分发候选用排他创建保留冻结字节。

**约束：** 服务端不运行组件；冻结材料、发布幂等键不变；HTTP 仍允许；不覆盖历史候选、不发布 npm、不推送；分支合并与清理遵循用户后续明确授权；原始架构文档保持字节不变。

## 验收关注

- 分片缺 ETag、顺序错误或布局变化必须拒绝，成功分片中断后不重复上传。
- URL 在命令中途到期或返回过期 403 时有界续签，授权失败不另建上传会话。
- refresh 必须重新核对 owner/client/channel、当前身份、摘要、OPEN 状态与原 session TTL。
- CA 持续生效但错误 CA、主机名、重定向和跨 origin 凭据泄漏继续拒绝。
- 重复或并发打包不得替换不同摘要的同名候选，旧文件保持原字节。

## 执行步骤

- [x] 上传契约/API：新增 refresh 请求契约与 fixture；契约 35 测试、真实 HTTP/MinIO 8 测试通过；补充客户端/停用身份断言后再跑 2 测试通过。
- [x] CLI 上传：26 项上传恢复用例；补充原子检查点与损坏失败关闭；真实 CLI/三存储 11 MiB 中断、重启、续签及 READY 验证通过。
- [x] 私有 CA：证书快照、旧凭据兼容及续签锁；命令级 publish/refresh/resume/status、二进制长度、TLS 主机名与跨源凭据边界通过。
- [x] 分发候选：冲突/并发 RED 后使用输出卷完整临时文件及 fs.link 排他创建；同摘要复用，4/4 回归通过。
- [ ] 集成与独立审查：收口共享接口，运行相关窄测试、真实 HTTP/MinIO、workspace/docs/release、强制 build/typecheck 和完整 test。
- [ ] 升版与交付：独立版本提交（CLI PATCH、API PATCH、根 PATCH）；新版 CLI 只冻结一次，在仓外安装验证同一 SHA-256，新增独立验证记录。

## 执行记录

- 基线为 `e8d61cc0`（根 0.2.15、CLI 0.1.5、API 0.1.11），主工作区用户文件不纳入本次修改。
- refresh 仅允许未过原 TTL 的 OPEN 会话；COMPLETE/VERIFYING/REJECTED 均拒绝，不延长保留期限。既有 COMPLETE 丢响应恢复继续通过 complete 幂等核验。
- 2026-11-28 用户明确授权合并回主分支并清理开发分支；先整合主分支新增的 README 与设计规范提交，完成剩余完整回归后本地合并，不包含远程推送或 npm 发布。
