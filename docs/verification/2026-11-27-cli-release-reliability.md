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

## CLI、CA 与分发的 RED/GREEN

- CLI 上传 RED：新增最初 21 项中 19 项按预期失败、2 项单 PUT 边界通过；实现后扩为 26 项，全部通过。覆盖 11 MiB 的 5/5/1 MiB、ETag、原会话续签、403 有界恢复及恶意计划。
- CA RED：最初 7 项中 6 项失败；保存证书快照、共享严格 TLS 请求层后专项通过。根集成增加命令级用例，先复现登录成功后发布出现 UNABLE_TO_VERIFY_LEAF_SIGNATURE，再验证 publish/refresh/resume/status。
- 检查点 RED：2/2 按预期失败，部分写入破坏旧 JSON、损坏 JSON 静默当新会话。改为同目录排他临时文件、flush、rename 后通过；损坏或不可读时保留文件并失败关闭。
- 分发 RED：4 项中 3 项失败，复现改写 mtime、不同摘要覆盖及并发不同候选双成功；改为输出卷临时完整文件加 fs.link 排他创建后 4/4 通过。
- 独立只读审查发现 P1：CA 原生传输缺 Content-Length，真实 MinIO 返回 411。新增长度断言先失败，按已知 body 的真实字节数补充长度后通过；独立复核的无凭据探测从 411 变为正常鉴权阶段 403，专项 3 文件 39/39 通过。

## 根工作树集成验证

- `pnpm exec vitest run tests/unit/cli-ca-continuity.test.ts tests/unit/cli-upload-recovery.test.ts tests/unit/cli-session-durability.test.ts tests/unit/juz-distribution.test.ts`：4 文件 43/43 通过。初轮分发测试因新工作树未构建 CLI dist 而失败；补齐实际构建后重跑通过，未将缺产物失败算作行为 RED。
- `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/upload-refresh.test.ts tests/platform/cli-upload-refresh.test.ts tests/platform/uploads.test.ts tests/platform/storage.test.ts`：4 文件 9/9 通过，使用隔离的真实 PostgreSQL、MinIO 和 Verdaccio。新用例首轮材料缺必需 notes、末尾 SQL 列名笔误在验证期间修正。
- 新用例通过公共 `runCli publish` 入口恢复：11 MiB JavaScript 测试资产首片成功后中断，保存 ETag，重启 API，再把 URL 标为过期。第二轮保存 CA 强制原生请求层（HTTP MinIO，真实私有 HTTPS 在 TLS 专项验证），同会话续签并上传剩余材料，真实 worker 达到 READY。校验原幂等键、会话、multipart ID 与完整 SHA-256，数据库仅一个上传会话、一次续签审计。合成组件不是浏览器消费证据。
- 强制 `pnpm build`：11/11 tasks，0 cache；强制 `pnpm typecheck`：服务前置构建和 15/15 tasks，0 cache，根及 admin 测试类型检查通过。输出位于忽略的 `test-results/cli-reliability/`。

## 冻结候选与仓外真实发布恢复

- `node packages/component-cli/scripts/pack-juz.mjs --out D:/project/zhinexus-design-asset-platform/packages/component-cli/.release`：生成 juz-cli 0.1.6，599814 bytes。只冻结这一个交付候选，后续验收均使用同一文件。
- SHA-256：`7471f569c4fb684c84ca0a1beffc2c6495902576b91cf80945b057321c2439a4`。
- 设置 `JUZ_TEST_TARBALL` 为该候选后执行 `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/cli-upload-refresh.test.ts`：1/1 通过，16.07s。仓外 npm 安装后由独立进程运行实际 dist/bin.js，首轮第 2 片注入 503，次轮在新进程中读取原检查点及保存 CA，经 API 重启、同会话续签后真实 worker 达到 READY；冻结候选未再打包。
- 最初采用同进程导入安装包时，上传本身达到 READY，但 Windows 锁住已加载的 Rolldown .node 文件，测试清理返回 EPERM。改为独立 bin 进程后正常清理；另修正 Windows --import 参数为 file URL。单独清理最初遗留目录的命令被执行策略拒绝（仅返回 blocked by policy，未给更细原因），目录 `C:/Users/10208/AppData/Local/Temp/juz-real-multipart-OiYQXf` 保留，未换路线重试删除。
- 原 juz-cli 0.1.5 候选 593994 bytes，SHA-256 `41f996634e5affbf3d8521fac9c2d84e657d94059027e75695b3799dc33b77f2` 保持不变。早期记录中的其他 0.1.5 摘要为既有历史，不在本次重写。

- 同一个 `JUZ_TEST_TARBALL` 执行 `pnpm exec vitest run tests/integration/workbench-installed.test.ts --fsModuleCachePath <独立临时缓存>`：1/1 通过，22.93s。真实 Chromium 验证 create all、init source、dev Vue、package React、冻结只读 preview、login、publish interrupted/resume；此项 HTTP 平台为 mock，真实存储另由上项覆盖。`test-results/workbench/independent-cli.json` 记录 CLI 0.1.6、同一冻结 SHA-256、uploadCreates=1、originalKeyRetained=true。

## 完整回归的环境修正记录

- 首轮因新 worktree PATH 仅有 pnpm 脚本 shim，仓外 execFile 测试出现 spawn pnpm ENOENT，已停止该轮并保留 `test-pnpm-shim-interrupted.log`。
- 第二轮使用原工作区的 Node/原生 pnpm：T10 为 161 通过、7 跳过；Vitest 为 181 文件通过、6 文件失败，2796 测试通过、13 失败、2 跳过，耗时 759.51s。一个失败为遗漏的 refresh 契约 fixture 快照，另外 12 个依赖当前 worktree 内的精确 Node/工具链路径；另有提前失败引发的清理错误，未把此轮记为通过。
- 通过既有生成器补齐 `tests/fixtures/releases/g1/json/api-messages.json`；在忽略的 `.tools/` 下准备该 worktree 自身的 Node 26.13.0、npm 11.20.0、原生 pnpm 12.18.0，未新增任何 `.ps1`。重跑上述 6 个失败文件，118/118 通过，24.37s，日志 `environment-regression.log`。
- SDK 测试重建 dist 时并行追加根 tsc 曾遇暂态缺产物；停止并行检查后，顺序强制 `pnpm typecheck` 通过，服务前置 5/5、全图 15/15 tasks 均 0 cache，根及 admin 测试检查也通过，日志 `typecheck.log`。
- 测试补充提交 `65135754`，独立升版提交 `076aad66`（平台 0.2.16、CLI 0.1.6、API 0.1.12）已生成。整合当前 main 后的最终完整回归仍待执行，不据专项通过宣称全量通过。
- 本次不构成生产部署或公开 npm 发布验收。既有 Node DEP0190 警告尚在，不宣称零警告。

## 最终整合回归（2026-11-28）

- 用户明确授权本地合并 main 并清理本次开发分支，不包含 push、远程 tag、部署或 npm 发布。
- 主分支期间新增 `d6a90508` 与 `ab272972`，仅涉及设计规范、忽略规则与 README 重组。`e1f81b20` 将其整合到修复分支；唯一 README 冲突保留 main 的新结构，将恢复与 CA 说明放入 CLI 章节。两侧 `git cherry` 检查未发现重复补丁。
- 使用当前 worktree 自身 Node 26.13.0 / 原生 pnpm 12.18.0，设置 `TURBO_FORCE=true` 与本机 Playwright 路径，顺序运行 `pnpm test --reporter=verbose`：服务前置构建/类型检查 5/5 tasks 通过、0 cache；T10 为 161 通过、7 跳过、0 失败；Vitest 为 187/187 文件通过，2809 通过、2 跳过、0 失败，790.11s，命令退出码 0。
- 完整日志原为工作树忽略目录 `test-results/cli-reliability/test-final.log`，合并清理前连同前轮日志与冻结候选、仓外验收证据复制保留到主工作区 `test-results/cli-release-reliability-2026-11-28/`，不纳入 Git。
- 合并结果复用已验收的 CLI 0.1.6 冻结候选，不因文档整合重新打包；原架构文件与 0.1.5/0.1.6 候选摘要继续单独核对。

## 修复提交

- `b281e1a7`：原上传会话的对象与分片 URL 安全续签。
- `86692db4`：同版本 juz 分发候选不可覆盖。
- `49e433bf`：CLI 实际分片上传与同会话恢复。
- `909d7181`：私有 CA 在后续请求与令牌续签中持续生效。
- `b4034f52`：发布链路 CA 贯通、二进制长度与原子上传检查点。
- `65135754`：续签契约快照、冻结 CLI 独立进程验收。
- `076aad66`：独立升版至平台 0.2.16、CLI 0.1.6、API 0.1.12。
- `f45e1e23`：CLI 恢复说明、冻结候选验收与中间失败留痕。

## 合并后复核（2026-11-28）

- main 从 `ab272972` 快进到 `cc1ef542`，代码与完整回归时相同，后者仅追加计划和验证结果。主工作区同时由另一项任务使用 `chore/admin-function-layout-review`，本次在自身隔离 worktree 更新 main，保留该并行分支及其文件。
- main 上顺序强制执行 `pnpm build`：11/11 tasks 通过、0 cache；`pnpm typecheck`：服务前置 5/5、全图 15/15 tasks 通过、0 cache，根及 admin 测试类型检查通过。日志为保留证据目录下的 `post-merge-build.log`、`post-merge-typecheck.log`。
- `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 全部通过，文档既有历史提示不阻断；本次没有跳过 Git hooks 或执行远程推送。
- 再次实际计算 SHA-256：原架构文件仍为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`；CLI 0.1.6 仍为 `7471f569c4fb684c84ca0a1beffc2c6495902576b91cf80945b057321c2439a4`；旧 0.1.5 仍为 `41f996634e5affbf3d8521fac9c2d84e657d94059027e75695b3799dc33b77f2`。
- 清理仅限本次 `fix/cli-release-reliability` 分支和任务工作树；Windows 最初同进程验收遗留目录仍按前述策略拒绝记录保留，不把清理失败伪记为成功。
