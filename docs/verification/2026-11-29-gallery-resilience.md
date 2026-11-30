# 2026-11-29 画廊浏览韧性修复验证

## 范围与基线

本轮从 `c5dc4f9b` 继续 `fix/gallery-resilience` 上未完成的公开画廊修复。原 worktree 在本轮依赖检查期间由宿主归档清理；已从归档快照 `bdf223c6` 恢复全部相关源码、计划和测试到独立 worktree，沿用原分支。主工作区保持原样，不把恢复快照当作已验收提交。自动生成的 `next-env.d.ts` 不计入交付。

验证期间 `origin/main` 推进到 `5c8a1cd2`，包含公开画廊会话键隔离、管理端测试归位与 CLI 生成契约同步等并行修改。本轮没有自动合并这些提交；以下结果仅对应上述独立分支基线及本轮修复，后续集成仍需核对目标分支并回归。

2026-11-30 收口核对发现，本地 `main` 又以 `a8067a96` 使用了整体版本 0.2.20（并行服务性能与调度加固），画廊仍为 0.1.5。因此本轮整体版本选择 0.2.21，画廊选择 0.1.6，避免再次声称 0.2.20；不把该并行提交或其验收结果并入本轮基线。

不改公共契约、发布状态、权限、预览沙箱或已发布组件产物；不增加依赖。平台整体和画廊按兼容修复单独递增 PATCH，SDK、CLI、API 和网关不升版。

## 根因与修复

- 首页 gutter、页脚、目录网格与卡片内容存在窄屏越界；修复局部 flex/grid 布局、换行和图窗定位。图窗原来混用 482 / 772 宽坐标且纵坐标不缩放；现在按各自基准比例定位，注记以容器单位缩放并限制字号范围。320px 下换行后的共享核心居中，文字不再被 section 裁掉。
- 未知组件的描述含真实组件标识；合法长标识可撑出卡片但被外层裁剪掩盖。描述补充断词，并用 100 字母合法标识的真实文字 Range 验证。
- API 故障和真实空目录原来都折叠为空数组；增加画廊内部加载状态，分别显示服务故障、空目录和无匹配，支持重试目录或清除筛选。原有只需数组的调用保持兼容。
- 图片失败时显示占位和重试，框架切换按精确实现重置图片状态。初版虽然创建图片 ref 却未绑定到图片，导致 React 接管前发生的图片错误丢失；补上绑定，并检查已经失败的图片。
- 失败与恢复截图对比进一步发现成功图片会按自身比例撑高外框：390px 视口下从 150px 变为 300px。先补高度稳定断言并确认 RED，再让图片绝对填充已有 2:1 预留框，继续使用 `object-fit: contain` 保留完整图片；不增加尺寸测量脚本或硬编码图片高度。
- 专项浏览器套件使用本机 HTTP fixture 与生产 Next 构建，固定构建期 API / site origin，自行管理 3183 / 5183，不复用或停止 5173–5177 上已有服务。根浏览器配置排除专项文件，旧 SSR 文案断言同步到新的空/故障状态。

## 实际验证

系统 pnpm 为 12.18.0。系统 Node 24.6.0 的首次冻结安装被锁定依赖引擎规则拒绝（要求 Node 24.15.0 或以上对应范围）；切换到仓库已有的 Node 26.13.0 后，`pnpm install --frozen-lockfile` 通过，锁文件未改变。没有关闭 engineStrict 或回退依赖。

首次全仓回归还暴露 Windows 子进程路径限制：CLI 解析器在恢复 worktree 中返回裸 `pnpm`，`execFile('pnpm', ['--version'])` 实测返回 `spawn pnpm ENOENT`；PowerShell 的全局 pnpm 入口本身正常。将仓库已有的同版本原生 pnpm 目录加到当前进程 PATH 尾部后，解析器命中 `pnpm.exe`，相同探针退出成功并输出 12.18.0；`Get-Command pnpm` 仍命中系统全局入口。该调整仅用于本轮验证进程，没有新增脚本或更换依赖。

2026-11-30 的完整回归进一步确认：归档恢复不会还原被忽略的固定运行时目录。15 项 T16 / T17 检查要求当前 worktree 的 `.tools` 绝对路径，实际进程却从主仓库运行，因此定位断言失败或出现 `ENOENT`。为恢复验证前提，仅在当前 worktree 的忽略目录中，为已有 Node 26.13.0 与 pnpm 12.18.0 创建目录连接；未复制、修改主仓库运行时，也未新增 PowerShell 脚本。随后 `process.execPath` 实测为当前 worktree 的 Node 路径，pnpm 版本仍为 12.18.0，日常 `pnpm` 命令仍通过系统全局入口执行。

| 命令 / 检查 | 实际结果 |
| --- | --- |
| 初次专项浏览器回归 | 3 通过、1 失败；图片 503 后未显示提示 |
| 受控延迟 hydration 的图片用例 RED | 1 失败、1 通过；图片已 complete 且 naturalWidth 为 0，恢复脚本后仍无重试入口 |
| 内部布局及长标识 RED | 2 失败；图窗标注与共享核心裁切，长说明右边界约 847 / 859px |
| 图片恢复高度稳定 RED | 1 失败，退出 1；预留高度期望 150px，恢复后实际 300px |
| `pnpm exec playwright test --config tests/gallery-resilience.playwright.config.ts --reporter=line` | 最终 6 项通过，退出 0，耗时 1.0 分钟；包含 320 / 390 / 768 / 1440px、真实文字边界、图片反复失败后恢复且保持高度、框架切换及水合前失败 |
| `pnpm exec vitest run tests/gallery` | 15 文件、229 项通过 |
| `pnpm --filter @company/gallery typecheck` | 退出 0 |
| `pnpm build`（`TURBO_FORCE=true`） | 最后一次图片高度修复后于 2026-11-30 复跑：11 / 11 成功、0 缓存，退出 0，耗时 17.903 秒 |
| `pnpm typecheck`（`TURBO_FORCE=true`） | 恢复固定工具链并还原生成文件漂移后再验：15 / 15 成功、0 缓存，包含根与后台测试类型检查，退出 0，Turbo 阶段耗时 3.461 秒 |
| 首次 `pnpm test` | T10 161 通过、7 跳过、0 失败；Vitest 已发现 CLI 独立安装用例失败后中止，不计作完整回归结果 |
| `pnpm exec vitest run tests/integration/project-publish.test.ts -t 'runs a separately packed and installed CLI bin' --reporter=verbose`（原 PATH） | 1 失败、21 按筛选跳过，退出 1；明确错误为 `spawn pnpm ENOENT`，启动参数为 `install --ignore-scripts` |
| 上述 CLI 用例（补齐进程 PATH） | 1 通过、21 按筛选跳过，退出 0，耗时 53.91 秒；未修改 CLI 源码 |
| 第二次 `pnpm test`（补齐进程 PATH，`TURBO_FORCE=true`） | T10 161 通过、7 跳过；Vitest 的 CLI 发布集成用例 1 失败（280.035 秒），尚无完整统计时会话被中断，不计作完整回归 |
| `pnpm exec vitest run tests/integration/cli-release.test.ts --reporter=verbose` | 环境切换后独立诊断 1 失败，退出 1；Docker Linux 引擎未运行，无法创建隔离服务，未进入发布验证 |
| 第三次 `pnpm test`（补齐进程 PATH，`TURBO_FORCE=true`） | 完整退出 1；T10 161 通过、7 跳过，Vitest 189 文件通过 / 7 文件失败，2878 项通过、16 失败、2 跳过，耗时 776.11 秒；15 项为上述工具链路径前提缺失，另 1 项安装用例运行 242.440 秒后清理时返回 `EBUSY` |
| 独立 `pnpm exec playwright install chromium` 下载探针 | 全新临时缓存中 24.986 秒完成 Chromium、Headless Shell、FFmpeg 与 Winldd 安装及宿主检查，退出 0；不修改下载地址、代理或测试超时，不替代 CLI 安装用例 |
| 工具链恢复后复跑上述 7 个失败文件（Vitest `--reporter=verbose`） | 7 文件、117 项全部通过，退出 0，耗时 207.57 秒；包含原始浏览器安装用例，未调整代理、下载地址、缓存隔离或测试超时 |
| 恢复环境后的最终 `pnpm test`（`TURBO_FORCE=true`） | 完整退出 0；Vitest 196 文件全部通过，2894 项通过、2 跳过，耗时 520.44 秒；T10 161 通过、7 跳过、0 失败，耗时 16.345 秒 |
| `pnpm verify:workspace` | 11 个成员校验通过，退出 0 |
| `pnpm verify:docs` | 现行 64 篇、操作性 24 篇及目录篇数检查通过，退出 0；历史链接提示不阻断 |
| `pnpm verify:release` | 升版前整体 0.2.19、4 个公开包与未推送升版唯一性检查通过，退出 0；升版后另行复检 |
| `git diff --check` | 通过 |

最终浏览器截图位于本机忽略目录 `test-results/`，已人工检查 `home-320.png`、`home-768.png`、`home-1440.png`、`catalog-320.png`、`thumbnail-failed.png` 与 `thumbnail-recovered.png`。图片成功 fixture 是可解码的 1px PNG，仅用于验证加载恢复，不代表真实图表视觉基线。截图、trace 与临时日志不提交。

只读审查提出的图窗坐标、320px 共享核心文字和合法长组件标识裁切共 3 项问题，均以失败断言复现并修复；复查无新增阻断问题。本轮保留既有视觉风格，没有扩展为页面重设计。构建和测试中的现有颜色环境、Node localStorage / shell 以及示例大 chunk 警告按实际日志保留，未放宽检查。

缩略图高度修复另经只读复查，以独立 Chromium `setContent` 对照同一真实 CSS 下的失败、缺图、方形、竖图和横图：320 / 390 / 768 / 1440px 各状态高度一致，说明文字位置稳定、图片处于父框内；390px 均为 150px。该复查不替代上述真实生产页面专项测试。

2026-11-30 已完成本轮源码修复、专项浏览器检查与完整全仓回归。前述失败和中断记录保留，不以单项下载探针或筛选复跑替代最后一次完整成功结果。版本变更及升版后的门禁结果由独立版本提交补充。

## 验收边界

故障注入通过本机目录 API fixture，使用真实生产页面和本机 Playwright Chromium，证明浏览反馈与恢复行为。未将该 fixture 解释为真实三存储发布、生产 OIDC / DNS / TLS、G2 或冻结 tarball 消费验收。未运行会占用 5173–5177 的完整 `pnpm test:browser`。无生产发布、远程推送或分支合并。

原始架构文件最终复核 SHA-256 为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`，与基线一致。

## 2026-11-30 main 集成补充验证

本节追加用户明确授权合并回 `main` 后的集成结果，不改写上述独立分支验证历史。修复提交为 `c18ea7d26b8b126eb2648709a31a2b02c2315e35`，目标 `main` 已提交基线为 `845565fab9fe274fdc1fc5f002a993ec29811de7`。合并前 `git cherry main fix/gallery-resilience` 仅列出该修复为新增补丁，没有发现重复修复；在独立工作区合入目标基线时无冲突，相对目标仍为原有 17 个修复、测试及文档文件。

主工作区原有 `apps/admin/next-env.d.ts`、`apps/gallery/next-env.d.ts`、`apps/api/package.json`、`apps/api/src/app.ts` 四个未提交文件未纳入本轮验证或提交；合并时保留，并逐一核对内容摘要。以下命令均在独立工作区、本机 Node 26.13.0 与系统全局 pnpm 12.18.0 下执行；构建及类型检查设置 `TURBO_FORCE=true`。

| 命令 / 检查 | 实际结果 |
| --- | --- |
| `pnpm install --frozen-lockfile` | 退出 0，锁文件未变 |
| `pnpm verify:workspace` | 11 个成员与依赖边界通过，退出 0 |
| `pnpm verify:docs` | 64 篇现行文档、24 篇操作性文档及目录篇数通过，退出 0 |
| `pnpm verify:release`（集成基线） | 根 0.2.20 与 CHANGELOG 一致，退出 0；本轮升版另行补充 |
| `pnpm build` | 11 / 11 成功、0 缓存，退出 0，耗时 10.838 秒 |
| `pnpm typecheck` | 首次 15 / 15 成功、0 缓存，退出 0；还原本轮构建生成的两个 next-env.d.ts 漂移后再次通过，15 / 15、0 缓存，Turbo 阶段 3.510 秒 |
| `pnpm test` | 完整退出 0；T10 161 通过、7 跳过、0 失败，耗时 17.492 秒；Vitest 200 文件全部通过，2911 项通过、2 跳过，耗时 517.57 秒 |
| `pnpm exec playwright test --config tests/gallery-resilience.playwright.config.ts --reporter=line` | 6 项全部通过，退出 0，耗时 10.8 秒；包含图片反复失败后恢复及水合前失败 |
| `git diff --check` / `git diff --cached --check` | 通过 |

原始架构 SHA-256 仍为上述基线值。本次只补充本地集成回归，仍未运行完整 `pnpm test:browser`，不声明生产部署、OIDC / DNS / TLS、G2 或真实冻结产物视觉验收；没有远程推送或创建 tag。

## 2026-11-30 版本收尾

集成回归与记录已提交为 `69f730af848216a0ecd8423dfa076bf8c6a75980`。在该源码基线上，整体版本由 0.2.20 升至 0.2.21，画廊由 0.1.5 升至 0.1.6，追加 CHANGELOG 修复摘要；其余成员版本及锁文件不变。本节与版本元数据独立提交，不混入源码改动。

升版后实际执行 `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 及 `git diff --check`，均退出 0。工作区仍为 11 个成员；文档仍为 64 篇现行、24 篇操作性文档；根 0.2.21 与 CHANGELOG 首节一致，升版声明和未推送区间唯一性检查通过。源码回归沿用上一节本次集成后完整成功结果。
