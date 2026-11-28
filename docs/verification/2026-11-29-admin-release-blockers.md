# 后台两项上线缺陷修复验证

日期：2026-11-29（Asia/Shanghai）。用户确认只修复[上线差距检查](2026-11-28-admin-release-readiness.md)前两项；其余身份模式、目标网络、真实发布与运维验收留待测试环境反馈。实施见[修复计划](../plans/2026-11-29-admin-release-blockers.md)。

## 范围与实现

基线 `4c30258d`，独立分支 `fix/admin-release-blockers`。成员审计部分恢复遗漏提交 `03b1f8b7` 的相应代码与测试，未合并该历史分支及其升版。

- 成员审计按 `audit_events.created_at AS at` 返回时间；新管理员初始化记录使用实际账号 ID、用户名与结果。旧部署初始化记录只在用户名能唯一匹配且目标不是已有账号 ID 时解析。歧义或未匹配的用户名在 `LIMIT 200` 前排除，不伪造账号 UUID，保留全部原始审计数据。
- 现有公司 OIDC 生产模板将 `PLATFORM_ACCESS_ADMINISTRATORS`、`PLATFORM_ACCESS_OUTBOUND`、`PLATFORM_ACCESS_INITIAL_OIDC` 声明为必填。离线预检复用服务端接入配置与公共 OIDC 校验，拒绝空列表、非法 JSON、非法网络及未绑定 API 的回调。首次 issuer 需要对应管理员与精确出站主机/端口；带 `secretRef` 时检查 API 模板的显式必填注入与私有环境值，不把宿主设置误判为容器已配置。
- 不新增依赖、迁移、身份模式或前端交互；不改写历史验收。真实 OIDC 登录和撤权、网络与备份等仍需测试环境验证，预检仍保留 `productionAcceptance: false`。

## 测试先行证据

修复前在原基线强制执行 `pnpm build:services`（5/5，0 缓存）后，既有 4 文件 16 项预检与初始化测试通过；既有隔离服务测试 2 文件 7 项通过，证明原测试未覆盖问题。

新增/恢复测试后的 RED：

- `pnpm exec vitest run tests/unit/production-preflight.test.ts tests/infra/self-managed-bootstrap.test.ts`：exit 1，6 失败、12 通过。缺少配置仍得到 `passed`、非法 JSON 被放过、初始化目标误写为用户名，均按预期失败。
- `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/managed-accounts.test.ts tests/platform/local-development.test.ts`：exit 1，4 失败、6 通过；真实审计 HTTP 返回 503，初始化审计目标与数据不一致。采用独立随机 Docker 栈、数据库与存储桶，不采用或重置共享业务环境。

GREEN：

- 强制重新执行 `pnpm build:services`：exit 0，5/5 任务执行，0 缓存。
- `pnpm exec vitest run tests/unit/production-preflight.test.ts tests/unit/deployment.test.ts tests/unit/access-options.test.ts tests/infra/self-managed-bootstrap.test.ts`：exit 0，4 文件 21/21 通过。
- 同一平台测试命令复跑：exit 0，2 文件 10/10 通过。覆盖真实迁移、审计 HTTP 状态与响应契约、事件时间/排序/过滤、旧记录只读兼容、新初始化目标、401/403 权限门禁，以及既有账号安全测试。
- `TURBO_FORCE=true` 下初轮及最终修复升版后的 `pnpm build`：均 exit 0，11/11 任务执行，0 缓存。

独立只读审查发现旧审计歧义、配置关联及密钥注入三组边界。补充测试先出现预期 RED（预检 2 失败、12 通过；审计 1 失败、6 通过），修复后同一组 4 文件单测 23/23 通过、2 文件真实服务测试 11/11 通过。中间真实服务复跑暴露新增 UUID 样本缺少契约必填用户名，校正测试样本后重新完成全部 11 项；未放宽契约。审查再次确认三组反馈已关闭，无新增阻断项。

`TURBO_FORCE=true` 下初轮及最终修复后的 `pnpm typecheck` 均 exit 0，15/15 任务执行、0 缓存；审查修复后的 `pnpm exec tsc -p tsconfig.json --noEmit` 同样 exit 0。`pnpm verify:workspace`、`pnpm verify:docs`、升版前后 `pnpm verify:release` 均 exit 0，文档索引计数一致、升版提交无重复声称，既有历史链接仅报告。

完整 `pnpm test` 初轮 exit 1：T10 为 161 通过、7 项既有跳过；Vitest 为 191 文件通过、5 文件失败，2885 通过、8 失败、2 项既有跳过。失败均定位至独立工作区运行时路径：一项 `spawn pnpm ENOENT`；其余 T17 强制要求当前仓库 `.tools` 下的 Node 路径，目录 Junction 会被系统解析为原仓库路径。另有伴随失败的受控清理拒绝，未绕过所有权检查。

补齐工作区本地 Node 可执行副本、复用已有 npm 与 native pnpm 后，运行 `pnpm exec vitest run tests/integration/project-publish.test.ts tests/acceptance/t17-host/chain-failure.test.ts tests/acceptance/t17-host/chain.test.ts tests/acceptance/t17-host/runner.test.ts tests/acceptance/t17-matrix/product-executor.test.ts`：exit 0，5 文件 82/82 通过，无跳过，耗时 87.36 秒。未改测试断言或绕过门禁。本次根测试采用「全量首跑 + 所有失败文件复跑」覆盖，未宣称同一次完整 `pnpm test` 零失败。

日志保存在本工作区忽略目录 `.superpowers/sdd/admin-release-blockers/`，不包含真实生产凭证。

## 提交

- `0a9b5724`：恢复成员审计时间查询与管理员初始化兼容。
- `b39f8c4e`：拒绝缺少网页登录依赖的生产配置。
- `c4bfd35b`：补齐历史审计归属与首次登录依赖校验。
- `c44b135f`：独立升级平台至 `0.2.18`、API 至 `0.1.13`，同步 CHANGELOG；未变更其他成员版本。

本记录使用上海本地日期 2026-11-29；CHANGELOG 沿用现有 `verify:release` 的 UTC 日期口径，提交时 UTC 仍为 2026-11-28，未修改版本检查脚本或伪造检查时间。

## 环境与边界

系统全局 pnpm 为 `12.18.0`。新工作区首次离线安装在系统 Node `24.6.0` 下被既有 `@nestjs/schematics` engine 条件拒绝；仅在命令进程 PATH 前置本机已有 Node `26.13.0` 后，`pnpm install --offline --frozen-lockfile` 成功，未下载依赖、未改锁文件或兼容要求。后续构建与测试使用同一运行时。独立工作区没有复制原工作区忽略的工具链，首轮根测试中的外部安装 CLI 用例因 `spawn pnpm ENOENT` 失败；复用已有运行时并补充进程 PATH 后，该用例独立复跑通过。T17 则要求仓库本地 Node 可执行副本（不能用整个 Node 目录的 Junction 代替）；补齐后仅复跑失败文件，未修改 CLI、T17 或测试断言代码。

应用创建工作区已完成 Git 检出，但登记卡在忽略目录内的 `AGENTS.override.md` 扫描；终止本次扫描后登记失败。使用已检出的独立 Git 工作区及显式目录继续执行，主目录未改动，不以应用附件成功作为验证结论。

原架构 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。本次未部署、推送或合并，也未改变目标环境的已发布产物；测试使用隔离样本与临时打包，不将代码修复视为正式上线验收。
