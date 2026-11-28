# 后台两项修复合入 main 验证

日期：2026-11-29（Asia/Shanghai）。用户明确要求将[前两项修复](2026-11-29-admin-release-blockers.md)合并回本地 `main`。本记录补充原始修复验收，不改写历史记录。

## 分支与版本收口

开始时 `main` 为 `4c30258d`，修复分支为 `fix/admin-release-blockers@415bdb3c`。`git cherry main fix/admin-release-blockers` 确认五个提交均未合入，两个工作区的已跟踪文件均干净。

完整回归期间，main 新增 `952d5885` 后台视觉整改与 `eecf042e` 升版至 `0.2.18`。合并前的工作区检查发现这一变化后立即停止首次合并，没有覆盖正在提交的文件。随后保留两个新提交，将本次修复分支 rebase 到该 main；仅处理 CHANGELOG 升版冲突，将本次根版本调整为 `0.2.19`，API 保持本次修复的 `0.1.13`，管理端保留视觉整改的 `0.0.15`。

原分支通过 `chore/admin-release-blockers-before-main-merge@415bdb3c` 保留。`git range-diff` 确认三个修复与原验证记录的补丁一致，升版提交仅调整根版本及 CHANGELOG 节号。再次执行 `git cherry` 确认无重复补丁后，`git merge --ff-only fix/admin-release-blockers` 将 main 从 `eecf042e` 快进至 `791ae63d`；`git diff --exit-code HEAD fix/admin-release-blockers` 通过。

| 原提交 | 合入提交 | 目的 |
|---|---|---|
| `0a9b5724` | `d51a29c7` | 恢复成员审计时间查询与管理员初始化兼容 |
| `b39f8c4e` | `8df62bbd` | 拒绝缺少网页登录依赖的生产配置 |
| `c4bfd35b` | `9c3e78c5` | 补齐历史审计归属与首次登录依赖校验 |
| `c44b135f` | `710ad249` | 升级根版本至 0.2.19，API 至 0.1.13 |
| `415bdb3c` | `791ae63d` | 保留原始修复与回归记录 |

## 实际验证

命令进程使用本机已有 Node `26.13.0`、全局 pnpm `12.18.0`；仅调整进程 PATH，未新增 PowerShell 脚本或更改依赖与锁文件。

| 阶段 | 实际命令 | 结果 |
|---|---|---|
| rebase 前修复分支 `415bdb3c` | `pnpm test`（`TURBO_FORCE=true`） | exit 0；T10 161 通过、7 项既有跳过；Vitest 196 文件、2893 项通过、2 项既有跳过，Vitest 耗时 835.06 秒；本轮整套命令一次通过 |
| 合并后 main `791ae63d` | `pnpm build`（`TURBO_FORCE=true`） | exit 0，11/11 任务执行、0 缓存 |
| 合并后 main `791ae63d` | `pnpm typecheck`（`TURBO_FORCE=true`） | exit 0，15/15 任务执行、0 缓存，根与后台测试类型检查通过 |
| 合并后 main `791ae63d` | `pnpm exec vitest run tests/admin tests/unit/production-preflight.test.ts tests/unit/deployment.test.ts tests/unit/access-options.test.ts tests/infra/self-managed-bootstrap.test.ts` | exit 0，17 文件、143/143 通过，无跳过 |
| 合并后 main `791ae63d` | `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/managed-accounts.test.ts tests/platform/local-development.test.ts` | exit 0，2 文件、11/11 通过，无跳过；使用独立随机 Docker 栈、真实迁移、数据库与 HTTP |
| 合并后及文档收口 | `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release`、`git diff --check` | 均 exit 0；根版本与 CHANGELOG 为 0.2.19，无重复升版声称，文档索引计数一致；既有历史链接仅报告 |

完整根测试是在原修复分支上执行；并发视觉整改合入后的 main 执行了上述构建、类型、后台与修复专项及真实服务回归，未声称合并后的 main 再执行过整套根测试或浏览器验收。日志保存在主工作区忽略目录 `.superpowers/sdd/admin-release-blockers-merge/`，其中 `pre-merge-full-test.log` 保留原修复分支的完整回归输出。

原始架构 SHA-256 仍为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。主工作区原有四张 `artifacts-gallery-*.png` 截图保持未跟踪状态，没有混入本次提交；保留修复工作区与原始日志。

本次仅本地合并，未推送、部署或创建标签。其余真实身份服务、目标网络、发布与运维验收仍按用户安排等待测试环境反馈，不以本地验证替代正式上线验收。
