# 验证汇编：后台治理、画廊韧性与设计验证

## 终态结论

本汇编合并 2026-11-26 至 2026-11-30 的 16 篇后台功能、画廊预览/韧性修复、主分支合入与画廊设计稿验证记录，原记录正文保持原貌。核心现状：

- **内网后台与上线阻断修复**：完成组件可见性/废弃/历史治理、后台功能与排版整改，以及成员审计时间字段与生产登录预检两项阻断修复并合入 main（0.2.17–0.2.19）。
- **画廊目录截图、运行环境与浏览韧性**：恢复本机预览存储配置，修复画廊窄屏裁切与目录图片故障恢复（0.2.21–0.2.22）。
- **画廊整站视觉设计稿**：完成 2026-11-30 石墨灰参考站点校准版与首页/使用指南静态设计预览验证；产品应用代码尚未按新提案改版。
- **外部 G2 仍未关闭**：真实公司 OIDC、生产独立预览域、生产镜像 digest、生产容量与两个真实业务项目试点仍待外部环境验收。

## 逐条合并记录

### 2026-11-26-admin-feature-completion.md

### 内网管理端功能闭环补齐验证记录

计划：`docs/plans/2026-11-26-admin-feature-completion.md`  
分支：`feat/admin-complete-features`（基于 `main` `17b3a114` 创建）  
日期：2026-11-27（Asia/Shanghai）

#### 1. 基线与核心约束核查

- **原始架构文档字节保护**：`component-platform-architecture.md` SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723` 不变。
- **工作区与依赖边界**：保持 11 个固定成员、零新增外部依赖；`@company/platform-api` 与 `@company/preview-gateway` 依赖闭包仅包含自身与 `@company/contracts`；服务端零构建、零组件代码执行、零无头浏览器启动。
- **公网与内网入口隔离**：新增管理接口 `POST /v1/publishing/components/:id/visibility` 与 `GET /v1/publishing/components/:id/releases` 挂载于既有内网门控前缀 `/v1/publishing/...`，经 `tests/infra/gallery-admin-ingress.test.ts` 静态审计与真实 Docker Nginx 双容器代理验证，公网非可信来源访问一律拒绝（`403`），内网可信来源正常放行。

#### 2. 实施内容与 TDD 轨迹

1. **阻塞门禁与既有交互缺陷修复**
   - 先运行 `tests/admin` 复现基线 6 项失败，并补充 `tests/unit/release-list.test.ts` 与 `tests/admin/console-render.test.ts` 的 RED 断言（5 项预期失败）。
   - 修复 `ReleaseService.list` 与 `/jobs` 状态过滤枚举对齐 `RELEASE_STATES`（替换错误的 `RUNNING` 为 `PUBLISHING` 等完整状态）；`/jobs/[jobId]` 仅在 `RETRY_WAIT` 渲染重试按钮，在 `READY` 展示 `baselineCandidates` 与跳转 `/assets` 入口；`/users` 接入服务端分页、空结果兼容、不确定密码状态（`uncertain`）锁定提示；`ZnShell` 顶栏快速搜索支持 UUID 直达 `/jobs/[jobId]` 与关键词跳转 `/assets?q=`，并新增原生 `<dialog>` 自助修改密码（`POST /identity/password`）；补齐 `globals.css` 缺失类名与模态滚动隔离，转 GREEN。
2. **核心权限与资产运维闭环**
   - 补充 `tests/contracts/{managed-accounts,categories,api-schema}.test.ts` 与 `tests/unit/admin-governance.test.ts` 的 6 项 RED 用例。
   - 新增向前迁移 `017_managed_account_read_grants.sql` 扩展 `managed_account_component_grants.can_read`，保持“先本地收紧撤权、远端确认后再扩展授权”顺序同步至 `component_permissions`；`CategoryService` 新增受管理员或 `maintainer + can_maintain` 保护的 `updateComponentVisibility`（写 `COMPONENT_VISIBILITY_UPDATED` 审计）与按 `catalog_can_read` 校验的 `componentReleaseHistory`；`CatalogService.detail` 仅在受认证 `/v1/me/...` 路径附加 `isPublic`、`deprecatedReason` 与 `baselineHeads`（公开匿名路径不泄漏内部修订）；重生成契约 JSON Schema 并同步 CLI 内联契约，转 GREEN。
3. **资产详情体验补齐（`/assets`）**
   - 新增 `tests/admin/assets-client.test.ts` 与 `/assets` 检查器渲染 RED 用例（3 项预期失败）。
   - 补齐分类过滤、列表分页、历史与 `DEPRECATED` 版本切换器、组件公开/私有可见性切换、自动携带 `expectedRevision` 的视觉基线二次更新、完整 Tarball SHA-256 复制、严格校验独立源 HTTPS 的 `<iframe sandbox="allow-scripts" referrerPolicy="no-referrer">` 在线预览、受保护截图 Blob 读取与自动释放、组件文档与结构化 `ComponentApiV1` 参数/事件表、`CheckReportV1` 检查报告明细以及 `a-t10-sdk-probe` ECharts 兼容实测证据导入提交，转 GREEN。

#### 3. 实际执行的验证命令与结果

固定使用 `.tools/node-v26.13.0-win-x64`（Node `v26.13.0`）与 `pnpm 12.18.0`，浏览器缓存指向系统已安装的 `C:/Users/10208/AppData/Local/ms-playwright`：

| 验证命令 | 结果 |
| --- | --- |
| `pnpm verify:workspace` | 通过（11 个成员、无循环依赖、安全服务闭包有效） |
| `pnpm --filter @company/contracts schemas:generate` | 通过（JSON Schema 与运行时契约零漂移） |
| `pnpm exec turbo run build --force` | 11/11 包全部真实构建通过（0 缓存命中） |
| `pnpm exec turbo run typecheck --force` 与 `pnpm typecheck` | 15/15 任务 + 根 `tsconfig.json` + `tests/admin/tsconfig.json` 零错误通过 |
| `pnpm test:t10` | 通过 |
| `pnpm exec vitest run tests/contracts tests/admin tests/unit tests/infra` | 87/87 文件通过，1224/1224 用例通过（含 Docker Nginx 真实双入口代理验证） |
| `pnpm exec vitest run tests/gallery tests/integration` | 55/55 文件通过，1049/1049 用例通过 |
| `pnpm exec vitest run tests/acceptance tests/evaluation` | 34/34 文件通过，414 通过、2 既有跳过（全仓共 176 个 Vitest 文件 2687 通过、0 失败） |
| `pnpm exec playwright test --config tests/browser/categories.config.ts` | 16/16 通过（9.7s，真实 `next start` 生产产物运行，覆盖可见性切换、基线 `expectedRevision` 更新、沙箱预览、`canRead` 只读授权、分类 CAS 与 401/403 会话清理） |

#### 4. 未覆盖边界与诚实说明

- 本机 `5173` 端口存在用户运行中的服务进程，按规则不擅自终止用户进程，因此未直接运行占用 `5173–5177` 五端口的根 `pnpm test:browser`，改为通过仓库专用的隔离端口配置 `tests/browser/categories.config.ts`（端口 `5278`）对 `@company/admin` 生产构建产物执行完整 Playwright 浏览器验证。
- 本轮未启动共享 PostgreSQL / MinIO / Verdaccio 基础设施栈运行 `pnpm test:platform`（迁移 `017_managed_account_read_grants.sql` 与服务 SQL 已通过契约测试、服务编译产物单测验证；真实数据库迁移与三存储端到端持久化仍需在连接 PostgreSQL 栈后按 `pnpm test:platform` 独立验收）。
- 正式生产环境 OIDC / TLS / VPN 网络边界仍按 G2 与上线门禁独立记账，不由本机测试替代。

### 2026-11-26-component-consumption-foundation.md

### 组件多场景消费基础验证记录

计划：docs/plans/2026-11-26-component-consumption-foundation.md。

#### 基线与执行记录

- 独立分支 feat/component-consumption-foundation，起点 db65ce3e（包含先前 CLI 修复）；本轮未在主工作区或先前修复分支写入。开工时 main 为 d7a7b3f0；收尾期间检测到其他后台任务将 main 推进到 2c5444ab，未合并、覆盖或回退这些提交。
- 原始架构基线 SHA-256：E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723。
- 系统 Node v24.6.0 / pnpm 12.18.0 首次 pnpm install --frozen-lockfile 被已锁定 Angular/Nest 工具的 engine 条件拒绝；不降级依赖，改用仓库固定 Node 26.13.0 的本地引导。
- 本记录只追加本轮真实结果，不覆盖先前 CLI 验证历史。

#### 任务状态

- 基线：固定 Node v26.13.0 下 pnpm install --frozen-lockfile 成功；contracts build 与既有两份单测 12/12 通过。
- Task 1：新测试先出现 4 项预期失败；补充类型冲突和 Unicode 长度用例另见 2 项 RED，再全部 GREEN。扩大契约回归发现旧匹配 Schema 的字段展开把新可选字段变为必填，已修正为显式可选。
- Task 1 验证：pnpm --filter @company/contracts typecheck、schemas:generate、CLI build 通过；pnpm exec vitest run tests/contracts tests/unit/component-api.test.ts tests/unit/workbench-project.test.ts 为 24 文件、589/589 通过。
- Ruling：default 只作为注解；组件按正常 Props 默认值执行，不隐式改写用户示例。Schema 属于有界、无引用的 JSON Schema 子集；生成材料注明结构校验与递归/跨字段运行时规则的区别。
- Task 2：4 项新单测 RED→GREEN。冻结候选页派生控件缺失经真实浏览器复现并补齐。新浏览器用例覆盖 React/Vue 独立数字颜色、API 单处新增枚举、嵌套值约束、保留有效画布、保存重载且 controls 仍为空。用例修正了等待异步校验的时序后，完整专用 Playwright 12/12 通过（58.7s），已检查截图。
- Task 2 验证：CLI typecheck 通过；pnpm exec vitest run tests/unit/component-consumption.test.ts tests/unit/workbench-project.test.ts tests/unit/workbench-server.test.ts tests/integration/workbench-templates.test.ts tests/integration/workbench-freeze.test.ts：5 文件、16/16 通过。消费者仍安装同一冻结 tarball，工作台保存未写入派生控件。
- 浏览器环境：主仓库 .tools/playwright 缺当前 headless-shell；实际使用系统 ms-playwright 中已安装的 Chromium 1254，不下载或降级依赖。
- Task 3：生成器 3 项新用例、精确查询 3 项用例、离线元数据一致性、无 ECharts 接入计划及无 ECharts 浏览器验证均观察到 RED 后转 GREEN。普通组件不虚构 CSS/就绪能力；query 的 ECharts 版本可选，真实依赖仍精确校验。补齐 query 双向字段核对，防止远端偷偷增加宿主版本。
- Task 3 验证：contracts schemas:generate、CLI build 通过；pnpm exec vitest run tests/contracts tests/unit/component-binding.test.ts tests/integration/component-query.test.ts tests/integration/match-plan.test.ts tests/integration/project-plan.test.ts tests/integration/project-apply.test.ts tests/integration/project-verify-browser-assertions.test.ts tests/acceptance/t16-a/t16-a-api-cases.test.ts：29 文件、782 通过、1 个既有跳过。无 ECharts 环境的真实 Chromium 验证 13/13 通过；不伪造视觉基线 PASS。
- Task 3 实际消费者：pnpm exec vitest run tests/integration/component-generated-consumer.test.ts 通过。分别构建真实 React/Vue 包、打包并安装到工作区外消费者，从安装后的 API 生成普通接入源码，分别以 tsc / vue-tsc 严格类型检查；不安装 ECharts 或 charts-core，不导入不存在的样式/类型。
- 能力边界：平台的已接受兼容记录仍以 ECharts 组合建模，本轮不迁移数据库或伪造普通组件兼容记录；非图表组件如实返回 COMPATIBILITY_UNVERIFIED，静态发现/描述/类型生成与可执行接入门槛分开。
- Task 4：实现与本地分发交付完成；全仓 test 门禁保留后台基线失败，不标为全绿。新增跨边界回归先观察到 8 项预期失败：4 个已知事件载荷类型冲突、保存示例的初始值/状态/dataProp、首次目录加载；无 playground 的自定义消费者兜底保持可读。
- 独立最终审查发现 2 项 Important、无 Critical/Minor：事件 payload 与结构化 Schema 可能冲突；首次读取保存示例未应用 API 值校验。两项均已复现，按同一轮 RED→GREEN 修复。
- 审查修复结果：事件基础类型/数组 Schema 复用属性一致性校验；配置了 playground 的文件在首次读取时执行 validateExample，覆盖目录、开发消费者及冻结消费者入口；未配置的自定义消费者不把兜底空对象作为真实参数验证。定向回归 5 文件 40/40 通过；扩大回归 36 文件 808 通过、1 个既有跳过（66.63s）。contracts schemas:generate、CLI typecheck/build 通过。
- 基线核对：在独立的 fix/juz-component-development（db65ce3e）工作区执行 pnpm exec vitest run tests/admin/console-render.test.ts，仍为 6 失败、1 通过；本分支没有改动后台源码和这份测试。失败包含过期页面文案/类名断言及缺少 Next App Router 测试上下文，不扩展本轮范围修复。
- 首次全仓测试使用 T17 默认的缺失 .tools/playwright 浏览器缓存，出现 14 项启动失败，并复现 6 项后台基线失败；已主动停止该轮以修正环境并在最终代码上重跑，不以该次部分输出作为最终计数。T17 重跑显式使用 T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH 指定系统已有 Chromium 1254 缓存。

#### 明确边界

- 不交付低代码页面 DSL、布局引擎、编辑器或远程数据源。
- 不声称仅凭标识即可获得权限、兼容性或执行授权。
- 生产 OIDC/TLS、真实业务试点和真实存储发布验收需要单独记录实际结果。

#### 最终分发材料与验证

版本独立提交 2d83a4b8：平台 0.2.5、CLI 0.1.2、管理 API 0.1.6。不变更依赖和锁文件；contracts 保持私有并内联到 CLI。

本轮固定 Node 26.13.0 / pnpm 12.18.0。浏览器使用系统已有的 Chromium 1254；专用 Playwright 输出使用单独临时目录，避免覆盖独立安装证据。

| 实际命令 | 结果 |
| --- | --- |
| pnpm verify:workspace | 通过，11 个成员与服务端依赖边界有效 |
| pnpm --filter @company/contracts schemas:generate | 通过，生成文件与当前契约一致 |
| pnpm --filter @company/component-cli typecheck | 通过 |
| pnpm --filter @company/component-cli build | 通过，分发探针清单 73 文件完整且无污染 |
| pnpm typecheck | 通过，含根测试类型检查 |
| pnpm exec turbo run typecheck --force | 15/15 通过，0 缓存命中 |
| pnpm exec turbo run build --force | 11/11 通过，0 缓存命中，12.882s |
| pnpm exec playwright test --config tests/workbench/playwright.config.ts --output .superpowers/sdd/2026-11-26-component-consumption-foundation/delivery-browser-results | 12/12 通过，1.2m；含真实双框架、HMR、尺寸、参数、保存、冻结与隔离 |
| pnpm exec vitest run tests/integration/workbench-installed.test.ts（JUZ_TEST_TARBALL 指向下述 tgz） | 1/1 通过，18.10s；工作区外真实安装该分发包，发布平台为 mock HTTP |
| pnpm test（显式系统浏览器缓存） | 退出 1；T10 为 161 通过、7 跳过；Vitest 为 171 文件通过、1 文件失败，2671 通过、6 失败、2 跳过（686.62s） |

分发命令：node packages/component-cli/scripts/pack-juz.mjs --out .release。

- 材料：.release/juz-cli-0.1.2.tgz（579438 字节）。
- CLI tarball SHA-256：1be0c64e9cf0af4f13dcc0180f642b53a81b5b0997808bbc2129959f90b1ede0。
- 独立安装证据：cliVersion=0.1.2、mockHttp=true、uploadCreates=1、originalKeyRetained=true。被验证组件 tarball SHA-256 为 5a03b94184ef73bdb1dfe152b325312aa4dd948435dd36b9187ecf72453d108d；开发、冻结预览、上传重试未改变其摘要。
- 实际覆盖命令：create all、init source、dev（按包名/包目录/配置路径选择 Vue）、package selected React、preview read-only、login token、publish interrupted、publish resume。安装测试使用 --ignore-scripts 及已有浏览器缓存，本轮不重复宣称 Chromium 首次自动下载验收。
- 未执行 Git push、npm publish、部署或主分支合并。

实际使用的 PowerShell 环境前置（工作目录为本功能分支根目录）：

~~~powershell
$env:PATH=(Join-Path (Get-Location) '.tools/node-v26.13.0-win-x64')+';'+$env:PATH
$env:PLAYWRIGHT_BROWSERS_PATH='C:/Users/10208/AppData/Local/ms-playwright'
$env:T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH=$env:PLAYWRIGHT_BROWSERS_PATH
$env:JUZ_TEST_TARBALL=(Resolve-Path .release/juz-cli-0.1.2.tgz).Path
~~~

审查扩大回归的实际命令（36 文件，808 通过、1 跳过）：

~~~powershell
pnpm exec vitest run tests/contracts tests/unit/component-input-boundaries.test.ts tests/unit/component-consumption.test.ts tests/unit/workbench-project.test.ts tests/unit/workbench-server.test.ts tests/unit/component-binding.test.ts tests/integration/component-query.test.ts tests/integration/match-plan.test.ts tests/integration/project-plan.test.ts tests/integration/project-apply.test.ts tests/integration/project-verify-browser-assertions.test.ts tests/acceptance/t16-a/t16-a-api-cases.test.ts tests/integration/workbench-templates.test.ts tests/integration/workbench-freeze.test.ts tests/integration/component-generated-consumer.test.ts
~~~

本轮未部署 API 0.1.6；本地 CLI 和 mock HTTP 验证不证明当前运行平台已经支持新描述或已完成真实存储发布验收。

全仓唯一失败文件为 tests/admin/console-render.test.ts，六项均与 db65ce3e 基线复现一致：已登录上传页、未登录上传页、接入设置页、成员页、匹配页及样式定义断言。没有未处理 worker 错误。T17 的 14 项浏览器缓存启动失败在正确环境的完整重跑中不再出现；不可把首次中断轮次当作通过结果。

#### 提交与实施取舍

- 566f77ca：确认三场景共享基础的范围与计划。
- a847e189：共享参数契约、受限 Schema 与值校验。
- f958c060：工作台与普通组件模板复用参数描述。
- 19b85e43：匹配/生成保留描述，支持普通组件的显式能力。
- 09ac14ba：事件类型与首次预览校验边界的 RED→GREEN 修复。
- 2d83a4b8：独立升级平台 0.2.5、CLI 0.1.2、API 0.1.6。
- 16c6bdf8：使用指南、最终 tgz 安装验证与测试夹具收口。

Rulings I made：

- default 只作注解，不隐式注入；递归无引用子集由共享运行时校验。代价：调用者须显式初始化值或使用组件自身默认值，不能只依靠外层生成 Schema。
- 无关后台六项基线失败不混入本轮修复，保留完整失败记录。代价：全仓 test 门禁仍未通过，不能据本轮结果批准集成或正式发布。

独立审查未列出需延期的 Minor。实现及分发包保留于 feat/component-consumption-foundation。结果持久化后的临时目录清理命令被自动策略拒绝（blocked by policy），因此保留 .superpowers/sdd/2026-11-26-component-consumption-foundation 中的本轮日志；未改用其他删除方式。以上实际命令、结果和摘要同时保留为已提交的可复核记录。

### 2026-11-27-gallery-published-preview.md

### 2026-11-27 已发布组件的目录截图与本地预览修复

#### 范围与根因

调查基线为 `39f5b5a2`，最初创建修复分支 `fix/gallery-published-preview`；收口时的并发分支变化见文末。用户已通过 CLI 发布 `juz-local-test-react@0.0.1`，本轮只修复公开目录卡片与本地预览联调，不重建、不重发、不修改其冻结材料或发布状态。

- 公开目录卡片未读取 `variant.screenshots`，也没有图片展示节点；实际发布的默认/空态 PNG 均可通过现有公开产物接口读取，状态 200，大小分别为 6824 / 6391 字节。
- 预览授权接口返回 201，但旧网关进程缺少后来新建的隔离 MinIO 配置，未初始化开发回环预览配置，最终返回 404 与 `frame-ancestors 'none'`，浏览器拒绝嵌入。`/healthz` 成功不代表资源链路正常。

#### 最小修复

公开目录复用真实发布详情及既有 `GET /v1/variant-releases/:releaseId/artifacts?path=...`。截图必须匹配组件、发布 ID、变体、框架、版本、包摘要和有效示例状态，优先默认状态。按框架筛选时展示对应实现的截图；详情缺失或归属不符只省略截图，不隐藏目录卡片。图片使用原始产物、延迟加载及无 Referer 策略，不公开 MinIO 桶、不增加契约字段或私有数据 SSR。

本地运行环境将与 API 相同的 `PLATFORM_S3_*` 变量传入重新启动的整套开发服务，连接既有隔离存储。没有新增 `.ps1`、修改网关安全策略或放宽生产 origin。worker、容器、凭证和原数据保留。

独立只读代码审查发现默认实现缺图时可能借用另一实现的截图、却保留默认版本标签；补充失败测试后将版本和可选可用状态统一取自当前展示的实现。审查者定向复核确认问题关闭，无其余阻断问题。预览验证参考 modern-web-guidance 的安全与 origin 校验指南，检查精确嵌入来源及不透明沙箱，不降低现有 CSP。

#### 实际验证

使用系统全局 pnpm 12.18.0，验证进程使用仓库已有 Node 26.13.0。完整测试设置真实的 `PLAYWRIGHT_BROWSERS_PATH` 与 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH`，构建与类型检查设置 `TURBO_FORCE=true`，未并行争抢 SDK dist。

| 命令 / 检查 | 实际结果 |
| --- | --- |
| 新增缩略图测试首次 RED | 1 失败、6 通过；失败为缩略图缺失 |
| 双框架截图与版本一致性补充 RED | 1 失败、7 通过；Vue 2.0.0 截图被错误标成默认 React 1.0.0 |
| `pnpm exec vitest run tests/gallery/catalog-thumbnails.test.ts tests/gallery/catalog.test.ts tests/gallery/preview-client.test.ts tests/unit/public-preview.test.ts` | 最终 4 文件、18 项通过 |
| `pnpm build` | 11 任务通过、0 缓存 |
| `pnpm typecheck` | 15 任务通过、0 缓存，根及后台测试类型检查通过；首次新测试直接导入 Next TSX 导致根 NodeNext 解析失败，改用运行时导入后重跑通过 |
| `pnpm verify:workspace` | 11 成员及服务端依赖边界通过 |
| `pnpm verify:docs` | 文档链接、篇数、工具链声明通过，既有历史留痕和根相对链接提示不阻断 |
| `pnpm verify:release` | 根 0.2.14 与 CHANGELOG 一致，版本提交命名与公开包检查通过 |
| 最终 `pnpm test` | 退出 0；T10 161 通过、7 既有跳过；Vitest 184 文件、2764 项通过、2 既有跳过，Vitest 耗时 655.94 秒 |

首轮完整测试为纳入独立审查发现的双框架版本标签缺陷而中断，不记为通过；修复后重新执行完整 `pnpm test` 并取得上述退出 0 结果。输出保留既有 Node 子进程 shell / localStorage 警告，未将其描述为无警告运行。原始输出保留于本机忽略目录 `test-results/gallery-published-preview-*.log`，不提交完整日志或任何凭证。

Playwright 使用独立浏览器上下文与真实本机 API / 网关，未 mock 发布数据：

- `/components` 的图片真实解码成功，尺寸为 800×400，指向管理 API 的公开产物端点；1280px 与 390px 宽度均无横向溢出。截图位于本机 `test-results/gallery-published-preview-catalog-{1280,390}.png`。
- `/components/juz-local-test` 成功渲染 `Hello juz`、`42` 与 `[12,24,36]`。页面重载及点击刷新预览均成功；两次请求序列均为 303 / 200 / 200，无控制台错误。
- iframe 保持 `sandbox=allow-scripts`，运行时 origin 为 `null`，资源位于独立回环端口 3001；没有同源回退或绕过授权。详情截图位于本机 `test-results/gallery-published-preview-detail.png`。
- 原始架构 SHA-256 仍为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

#### 未覆盖边界

本轮浏览器实测覆盖用户已发布的 React 组件与公开画廊；没有另发 Vue 业务组件，没有对生产 OIDC / DNS / TLS、完整 `pnpm test:browser` 或 G2 门槛作通过声明。私有资产路径和认证策略未修改。本轮未主动执行合并、未 push、未发 npm 包。

版本按兼容修复递增为根 0.2.14、画廊 0.1.4，独立提交版本与 CHANGELOG；API、网关和 CLI 不升版。

#### 提交与并发工作区收口

同一工作区的并发流程在本轮验证期间提交 CLI 工作台美化 `0e218b33`，随后切回 `main` 并快进该分支。本轮提交前未及时复查分支，以下两个提交实际位于 `main`，没有将其描述为本轮另行完成的合并，也不重置或重写并发历史：

- `b0308b20`：修复公开组件目录缺少发布截图，含回归测试与交付文档。
- `8e3ffd1c`：根升级至 0.2.14、画廊升级至 0.1.4，同步 CHANGELOG。

CLI 工作台文件未由本轮暂存或提交；本轮测试不替代该并发美化任务自身的验收。提交后版本守卫通过，工作区干净，开发服务保持原隔离存储配置运行；本轮没有推送远程。

### 2026-11-27-local-admin-runtime.md

### 本地管理端持久化运行链路返工验证

日期：2026-11-27（Asia/Shanghai）。本记录独立于此前验收记录，覆盖本次修复及全量回归发现的问题。

#### 复现与根因

原默认开发登录器可以签发临时凭据，但没有初始化持久化成员、接入配置及本地 OIDC，数据库健康时仍返回 503。新增真实编译服务测试最初得到成员接口 503、两个 OIDC 入口 503，均与预期 200/303 不符。

- `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/local-development.test.ts`：首次 RED 为 3 项失败，修复后原 3 项通过；新增预览启用后重启测试最初因 UNAUTHENTICATED 失败，修复后随完整平台套件通过。正式 OIDC 已激活仍拒绝开发默认身份。
- `pnpm exec vitest run tests/gallery/auth-split.test.ts`：两个并发调用最初只有后者得到会话，RED 为 2 项失败；共享请求后 6 项通过，注销及身份切换保护保留。
- 网页上传延迟实际 File.arrayBuffer 读取，先确认产物丢失、同路径旧截图覆盖、单张/批量删除被撤销三种顺序的 RED，再验证 GREEN。修复按路径登记最新操作，切换清单使旧读取失效，使用当前状态合并本次实际读取的文件。
- 全套浏览器初次暴露提示与选择器漂移、身份切换和窄屏问题；同步修正断言与真实行为，手动发布采用测试独占临时材料，真实发布继续消费已有冻结 SDK，不重新打包 SDK。
- CLI 真实新建项目发布曾被严格路径校验拒绝；将 API JSON 通配导出改为精确路径，服务端校验保持原有规则。

本地诊断日志保留在 Git 忽略目录 .tools/local-admin-runtime/（不提交运行时凭据或产物）。关键 RED 日志为 red-platform.log、red-session-race.log、red-preview-restart.log、red-upload-race.log、red-upload-overwrite.log、red-upload-order.log。

#### 实际验证

使用系统 pnpm 12.18.0、仓库已有 Node 26.13.0 执行，Windows Chromium 在本机运行。完整构建与类型检查设置 TURBO_FORCE=true，实际输出确认没有缓存命中。测试不进入 Turbo 缓存。

| 命令 | 实际结果 |
| --- | --- |
| pnpm verify:workspace | 11 个固定成员、依赖方向及公开/私有边界通过 |
| pnpm build | 最终版本构建 11/11 成功，0 缓存 |
| pnpm typecheck | 最终版本任务 15/15 成功，0 缓存；根及管理端测试 tsc 均退出 0 |
| pnpm test | 176 个 Vitest 文件通过；2,692 项通过，2 项因缺少 A10_FROZEN_BUNDLE 明确跳过；前置 T10 Node 套件 161 项通过、7 项跳过、0 失败 |
| pnpm test:platform | 隔离 PostgreSQL / MinIO / Verdaccio；47 个文件通过，166 项通过，3 项明确跳过，0 失败 |
| pnpm test:browser tests/browser/manual-release.spec.ts tests/browser/categories.spec.ts tests/browser/web-upload-real-e2e.spec.ts | 27 项通过，包括真实三存储 READY、故障阻断和丢失响应幂等恢复 |
| pnpm test:browser tests/browser/manual-release.spec.ts | 补充读取顺序修复后 13 项通过，含 4 项并发/撤销回归 |
| pnpm test:browser | 最终版本完整回归 342 项通过、0 失败；使用同一冻结 SDK 目录，未重打包 SDK |
| pnpm exec vitest run tests/unit/dev-admin-login.test.ts tests/unit/platform-resource-gating.test.ts tests/unit/admin-login-page.test.ts tests/admin/login-page.test.ts tests/gallery/auth-split.test.ts tests/unit/component-consumption.test.ts tests/unit/workbench-project.test.ts | 最终版本 7 个文件、63 项通过 |
| pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/local-development.test.ts tests/platform/workbench-publishing.test.ts | 最终版本 2 个文件、5 项通过，含本地持久化/两端 PKCE/预览重启及安装后 CLI 双框架真实发布 |
| pnpm dev；node tests/acceptance/local-admin-browser.mjs | 实际开发服务重启后，密码登录、后台 PKCE、画廊 PKCE 三条无请求拦截/模拟会话流程通过；成员与配置接口均 200，无 API 5xx |

最后一次完整构建/类型/结构检查日志分别为 build-release.log、typecheck-release.log、verify-final.log；完整普通套件为 full-test-final.log，完整平台套件为 platform-final.log；升版后的补充平台测试为 platform-release.log。

完整浏览器日志为 browser-release.log；真实开发浏览器日志为 acceptance-release.log。截图保存在忽略目录 test-results/local-admin-runtime/，包括 password-users.png、password-settings.png、admin-users.png、admin-settings.png。原先的 503 场景已经在当前开发服务通过。

独立只读审查覆盖身份与生产边界、撤权、截图示例关联、CLI 精确导出和异步读取操作次序。审查发现的两项 P2（旧读取覆盖新截图、删除被未完成读取撤销）已补 RED/GREEN 并复审关闭，未留待修阻断。

juz-cli 0.1.3 本次测试分发 tarball SHA-256 为 155f9567eee8837b16f940b0843433b609a8fc8a00f7946bd3c5d297536760b7。工作区外消费者安装该 CLI，创建并冻结 React/Vue 独立项目，在本机消费者运行截图；两个作业均 READY，恢复保留原幂等键，所有声明文件摘要逐项复核。React 包摘要为 aad66e3eb0dafe20d13ba075cb851ab835c029eb10f8b6da8e64c1f6f0278f6b，Vue 包摘要为 1c8effb303a76dd7abc5e3d734b941f9dbe135b9fae679c708a3123bb4faef0e。

根测试中 2 项冻结材料专项和平台套件中 3 项可选场景的跳过不作为通过证据：平台缺少 PHASE2_GALLERY_ORIGIN 的搜索/匹配画廊专项，以及缺少 A10_FROZEN_BUNDLE 的 HTTPS IP 分端口专项未执行。本次另行执行的真实网页发布验证不替代这些场景。

#### 验收边界与保留项

本次证明本地回环开发模式及隔离三存储链路，不代表生产 OIDC/TLS、独立预览域或真实业务试点验收。服务端没有新增组件构建、上传代码执行或截图浏览器。

原始架构文件 SHA-256 保持 E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723。保留用户已有 next-env 文件改动和另一个外部管理 worktree；只清理本次开发分支。本地合并已获授权，未获得推送授权。

### 2026-11-27-local-publishing-runtime.md

### 本地上传发布配置修复验证

日期：2026-11-27。工作区：Windows，分支 `fix/local-publishing-runtime`，基线 `a457f14f`，开始时无已有修改。验证使用仓库准备的 Node v26.13.0 与全局 pnpm 12.18.0。

#### 故障证据与本机处置

用户创建上传会话返回 503 `INFRA_UNAVAILABLE`。本机重新验证：账号登录 200，`POST /v1/uploads` 返回相同的 503；API 健康接口、MinIO ready 和 Verdaccio ping 均为 200。开发入口原来只注入数据库配置，未配置 S3，API 因此未初始化 UploadService；也未启动独立发布 worker。健康响应不代表上传能力就绪。

继续检查发现 `.tools/g2-local/credentials.json` 仅有数据库密码，缺少 MinIO 与 Verdaccio 原始凭证。旧容器的 MinIO secret 文件无法复制，Verdaccio 配置挂载指向已不存在的旧 worktree。未读出秘密值，未生成替代旧密码，未改写凭证文件、停止旧容器或删除数据卷。数据库只读检查时 `upload_sessions`、`release_jobs`、`package_releases` 均为 0。

首次本机诊断因缺少存储凭证退出。用户随后明确选择「新建一套隔离的本地 MinIO / Verdaccio，用于发布测试」。已创建 Compose 项目 `zhinexus-local-publish`，MinIO 绑定 `127.0.0.1:19010`，Verdaccio 绑定 `127.0.0.1:14883`，使用新的独立命名卷与随机凭证。镜像复用仓库已核对的固定 MinIO image ID 与 Verdaccio digest；未重建或改动旧 `zhinexus-g2` 容器、卷或凭证。原 PostgreSQL 保留并复用。

本机配置、Compose、秘密和启动辅助位于被忽略的 `.tools/local-publishing-runtime/`；新凭证与旧缺失身份完全分开。已重启本项目开发进程使 API 3000 接入新存储，并启动独立 worker；API、网关与 5173/5174/5175/5177 开发端口均恢复监听。Next 启动产生的两个 `next-env.d.ts` 路径变化已精确恢复，不纳入代码修改。

#### 实现范围

- 仅非生产、未显式设置任何 S3 变量且本地 MinIO 凭证齐全时加载本地对象存储，并初始化私有桶。只有数据库凭证时保留原开发能力并警告上传不可用；部分 MinIO 凭证拒绝启动。
- `pnpm dev:worker` 复用数据库和存储；注册表密码只发送到固定本地回环地址，拒绝重定向，发布 token 不保存、不打印、不传入 Turbo 前端任务。生产缺少注册表 origin 时拒绝启动，不能默认回环地址。
- 显式部署配置不混入本地存储身份；迁移仍须显式执行。未修改 API、CLI 发布协议或 contracts，也未改变预览隔离。

#### 验证结果

原始日志保留于本机忽略目录 `test-results/local-publishing-*.log`，不提交完整日志、账号凭证或 token。

| 命令 / 检查 | 实际结果 |
| --- | --- |
| 新增行为初次 RED | 7 失败、8 通过；随后独立确认生产 origin 与数据库单独开发的反例 RED |
| `pnpm exec vitest run tests/unit/dev-platform-storage.test.ts tests/unit/dev-platform-environment.test.ts` | 2 文件、20 测试通过；最终定向重跑与只读审查者重跑均通过 |
| `pnpm verify:workspace` | 11 个成员、依赖图与服务端边界通过 |
| `pnpm typecheck` | 命令通过，15 个 Turbo 任务中 14 个命中缓存；不把缓存写为新构建 |
| `pnpm exec tsc -p tsconfig.json --noEmit` | 最新实现再次实际检查通过 |
| `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/uploads.test.ts tests/platform/releases.test.ts` | 独立 Nest/PostgreSQL/MinIO 环境，2 文件、7 测试通过 |
| `pnpm test` 首轮 | T10 161 通过、7 既有跳过；Vitest 168 文件通过、12 文件失败，2688 测试通过、37 失败、2 跳过，退出 1 |
| 原失败 12 文件补跑，设置真实 `PLAYWRIGHT_BROWSERS_PATH` | 11 文件通过、1 文件失败，83 测试通过、14 失败；剩余 T17 浏览器用例另有独立缓存变量 |
| 同时设置两种浏览器缓存变量后补跑 T17 browser / product-executor | 2 文件、51 测试全部通过 |

首轮完整测试的执行环境误设 `PLAYWRIGHT_BROWSERS_PATH` 指向不存在的 `.tools/playwright`，失败输出包含缺失 `chromium_headless_shell-1254`；不得记为全绿。使用当前用户 `AppData/Local/ms-playwright` 后原失败组中的 11 个文件通过，剩余 T17 浏览器文件仍使用独立的 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH`。两者均设置后，T17 两文件 51 测试通过，未修改失败用例、源码或断言。未重复完整长耗时套件，不将定向补跑描述为 `pnpm test` 整体退出 0。

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $env:LOCALAPPDATA 'ms-playwright'
$env:T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH = $env:PLAYWRIGHT_BROWSERS_PATH
pnpm exec vitest run tests/acceptance/t17-matrix/browser.test.ts tests/acceptance/t17-matrix/product-executor.test.ts
```

只读代码审查未发现阻断级问题。原始架构文件 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

#### 当前本机真实上传与 worker 发布

通过真实 API `http://127.0.0.1:3000` 登录后，使用单独生成的 web/manual 诊断材料提交，不读取用户登录文件、不伪造自动检查报告。只为唯一诊断组件与 `@g2-probe/upload-probe-1795760885573-*` 包新增私有登记和精确权限，并写入运维审计；不修改已有业务组件或账号权限。材料使用合成 PNG 与无运行逻辑的示例包，明确不作为组件浏览器验收。

- 创建上传会话 **201**；14 个文件的预签名 PUT 均为 **200**；完成校验 **200**；创建发布作业 **202**。
- 作业 `70515712-957f-41e7-87ae-9252683d9752` 由独立 worker 真实经过五个发布阶段，最终 **READY**。
- 只读注册表账号成功下载两个 `0.0.1` 诊断包，SHA-256 与冻结上传材料一致，分别为 `21fa9070de5689f7ec9fda21ef8a2f92c76370a6f7fc56aa22270c24b13e9a56`、`47f41ec286371bac5d7be1a03c7aeb77d349876896be92cda6e1352f0c9edd28`。没有删除、覆盖或重发。
- 匿名对象访问 **403**，匿名注册表访问 **401**。
- 脱敏报告为本机 `test-results/local-publishing-live-probe.json`，完整诊断材料保留在 `.tools/local-publishing-runtime/runs/upload-probe-1795760885573/`。原旧三存储仍运行。

本轮已经保持开发服务及 worker 运行。后续若需重启，在仓库根的两个终端分别执行以下本机辅助（辅助文件及秘密不进入 Git，须保管原目录）：

```powershell
### 终端一：开发服务，显式接入本轮隔离存储
& ./.tools/local-publishing-runtime/start.ps1
### 终端二：独立发布 worker，只有此进程取得注册表发布 token
& ./.tools/local-publishing-runtime/start.ps1 -Worker
```

此时裸 `pnpm dev` 仍按共享 G2 约定查找原凭证；原存储身份缺失未被伪造恢复。本机辅助只设置本轮独立设施的显式环境变量，再调用 `pnpm dev` / `pnpm dev:worker`。Docker 重启后，可用本机 `compose.yaml` 的 `up -d` 启动同一隔离项目并保留其原卷与凭证。

#### 未覆盖边界

本轮实测使用 web/manual 诊断材料，未代替用户执行其真实 CLI 组件发布、浏览器验收或干净消费者安装；用户应从原组件项目重试 `juz publish`，复用其冻结材料。没有重新打包用户 tarball，没有改写其截图、报告、摘要或发布状态。生产 OIDC、目标预览域和完整浏览器套件不在本轮验收范围；没有执行 push、tag、合并或对外包发布。

#### 提交与版本

修复提交 `9a542863`。仅根开发启动工具有行为变化，平台根按兼容修复递增至 `0.2.11`，独立同步 CHANGELOG；CLI 仍为 `0.1.4`、API 仍为 `0.1.9`，没有重新打包或安装 CLI。完成后再次执行工作区检查、根 TypeScript、定向 20 项测试与差异检查；本机存储凭证、Compose 和启动辅助均保持 Git 忽略。

### 2026-11-27-main-merge.md

### CLI 登录与本地发布修复合入主分支验证

日期：2026-11-27。用户明确要求合并回主分支，仅执行本地合并，不执行 push、tag 或远程发布。

#### 合并范围与基线

- 合并前工作区干净，仅有一个普通工作区；`main` 位于 `959c1411`，是 `fix/local-publishing-runtime` 的祖先。
- 来源提交为 `5124550d1060541343f42e907988042d2ae3e828`，包含 CLI 三种登录方式与 HTTP 接入、本地上传存储与独立 worker 修复、对应升版和禁止擅自新增 PowerShell 脚本入口的规则。共 6 个提交，47 个文件。
- 执行 `git switch main`、`git merge --ff-only fix/local-publishing-runtime`，成功快进至上述来源提交，无冲突，无额外合并提交。未拉取远程变更。
- 合并前已测试的来源树与合并后的主分支树均为 `6cc532c5b853286e76ca1f344f4dc8f8a16286d9`。本记录单独以文档提交补充，不改写原有验证历史。

#### 实际验证结果

环境为 Windows、Node `v26.13.0`、全局 pnpm `12.18.0`。两个浏览器缓存变量 `PLAYWRIGHT_BROWSERS_PATH`、`T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH` 均指向当前用户的 `AppData/Local/ms-playwright`，未调整测试配置或断言。

| 阶段 | 命令 | 结果 |
| --- | --- | --- |
| 合并前完整回归 | `pnpm test` | 退出 0；T10：161 通过、7 跳过、0 失败；Vitest：180 文件通过，2725 测试通过、2 跳过、0 失败，Vitest 耗时 620.75 秒 |
| 工作区与依赖边界 | `pnpm verify:workspace` | 退出 0；11 个成员、无环依赖、公开包和服务端依赖边界通过 |
| 合并后类型检查 | `pnpm typecheck` | 退出 0；Turbo 类型检查阶段 15 个任务全部命中缓存，根和 admin 测试 TypeScript 检查由命令实际执行；不记为重新构建所有包 |
| 合并后定向回归 | 下方 Vitest 命令 | 退出 0；4 文件、31 测试通过 |
| 差异检查 | 合并前 `git diff --check main..HEAD` 及合并后 `git diff --check` | 均通过 |

合并前另实际执行 `git diff --check main..HEAD`，检查全部待合并差异。合并后定向命令为：

```text
pnpm exec vitest run tests/unit/cli-login-methods.test.ts tests/unit/cli-http-endpoints.test.ts tests/unit/dev-platform-storage.test.ts tests/unit/dev-platform-environment.test.ts
```

完整日志保存在忽略目录：`test-results/main-merge-test.log`、`test-results/main-merge-workspace.log`、`test-results/main-merge-typecheck.log`、`test-results/main-merge-focused.log`。日志不纳入提交。

原始架构文件 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。完整测试期间有 Node 弃用与实验性 API 警告，命令最终退出 0。

#### 验证边界

本次仅完成本地主分支集成，未再次运行独立 `pnpm test:browser`、完整 `test:platform` 或真实用户组件发布；此前真实上传与 worker 发布证据仍以 `2026-11-27-local-publishing-runtime.md` 为准。未重打包用户产物、覆盖已发布版本、修改本地存储凭证或停止现有开发服务。主分支保留全部来源提交；原 `feat/cli-login-methods` 分支保留。

### 2026-11-28-admin-layout.md

### 后台功能与排版整改验证

日期：2026-11-28。范围为用户确认的[整改计划](../plans/2026-11-28-admin-layout-implementation.md)第一、二批；第三批全局统计、统一审计与治理查询仍待定义口径及契约，未纳入本次实现。

#### 实现范围

- 公共导航按资产、发布、平台管理、工具分组；窄屏可展开，顶栏提供搜索与账户操作。统一标签键盘操作、具名表格滚动和布局密度。
- 资产列表全宽显示逻辑组件及框架入口，筛选进入 URL；独立实现详情包含概览、预览与截图、文档与 API、验证记录，并保留维护操作、历史版本和旧链接兼容。
- 成员按资料、权限、安全分区，提供变更摘要与保存／放弃／取消离开保护；权限失效清除私有缓存。接入配置按当前生效来源、草稿、检查、启用组织，历史与审计折叠。
- 上传按导入、实现核对、截图、提交排列，支持定位缺图；任务显示真实范围和终态；匹配一次只显示一种方式。分类使用原生对话框，登录以密码与企业统一登录为主。

不新增依赖、管理 API 或共享契约；不改变冻结产物、逐实现截图、修订、幂等、预览隔离与独立可信度状态的边界。

#### 验证记录

以下为 Windows 本机实际执行记录。完整原始日志保存在本机忽略目录 `.superpowers/sdd/2026-11-28-admin-layout-implementation/`，不作为可分发的冻结 SDK 或外部验收证据。

- `TURBO_FORCE=true` 环境下最终 `pnpm build`：exit 0，11/11 任务执行，0 缓存（`build-final-2.log`）。
- 同一环境下最终 `pnpm typecheck`：exit 0，15/15 Turbo 任务执行，根与后台测试类型检查通过（`typecheck-final.log`）。
- `pnpm exec vitest run tests/admin --reporter=json --outputFile=…/admin-final.json`：exit 0，120/120 通过，含资产真实 Chromium 交互、权限失效、成员草稿与登录目标校验。
- `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release`：升版前均 exit 0。首次 docs 检查因索引篇数未更新而失败，补齐本记录及索引后已通过。
- 版本文件更新后再次执行以上三个检查，均 exit 0；根 `0.2.16` 与 CHANGELOG 首节一致，11 个工作区成员及文档链接／索引检查通过（`workspace-version.log`、`docs-version.log`、`release-version.log`）。
- 首轮完整 `pnpm test:browser --reporter=json`：333 通过、4 跳过、13 失败。失败包含旧入口断言、测试夹具和搜索宽度；实际问题修复后重新运行相关验收。
- 最终 `pnpm test:browser --grep-invert '真实三存储全链路|真实后端上传异常阻断' --reporter=json`：exit 1，345 通过、2 跳过、2 失败（`browser-final.json`）。所有后台改动相关用例通过；该过滤只排除了两项既有外部跳过用例，仍实际执行并暴露另外两项缺材料的失败，未将其误记为通过。
- 两项 `web-upload-real-e2e.spec.ts` 失败于缺少显式冻结目录 `ZHINEXUS_SDK_BUNDLE_DIR`：逐实现删图阻断及丢失响应恢复均停在材料检查，尚未执行真实三存储发布。本轮不重打包权威产物，不对真实业务数据执行发布。
- 首次根 `pnpm test`：exit 1；T10 为 161 通过、7 跳过；Vitest 为 2776 通过、21 失败、2 跳过，并有两个 worker 异常退出。21 项失败位于 T17，原因是固定本地 Node 26.13.0 与浏览器目录要求未满足；`project-inspect` / `project-plan` 单独复跑仍出现 worker 退出，不能据此声称根测试全绿。使用仓库已有固定运行时和已安装 Chromium 的复跑结果另记下文。
- 最终完整 `pnpm test`：exit 0；T10 为 161 通过、7 跳过；Vitest 为 193/193 文件通过、2841 通过、2 跳过，无 worker 异常（`test-fixed-runtime.log`）。只在本次命令进程将现有 `.tools/node-v26.13.0-win-x64` 放到 PATH 前，并设置 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH` 为本机已安装的 `%LOCALAPPDATA%/ms-playwright`；继续使用系统全局 pnpm，未新增或修改脚本、测试配置及固定验收要求。该完整复跑消除了前一轮固定运行时不匹配和 worker 退出的证据缺口。

#### 交互与审查结果

- 1440 / 1280 / 983 / 390 CSS 像素宽度遍历资产、详情、上传、任务、分类、成员、接入、匹配和登录；搜索、账户、导航可见，无整页横向溢出。已人工检查 1440 / 390 的资产、成员截图。
- 浏览器验证成员未保存保护的失败保存、取消、放弃后搜索离开；分类失败保留输入和 Escape 焦点恢复；资产筛选前进后退、旧链接兼容、标签键盘切换与 390px 属性表键盘滚动。
- 企业登录经服务端固定 `/upload` 回调恢复详情与列表筛选；目标仅在本标签页短期保存、校验站内路由、一次性消费，不扩展 OIDC 任意重定向能力。
- 最终独立审查发现的接入失权残留、企业登录回跳、属性表键盘入口均已修复并限定复审通过。分任务审查与复审报告在上述本机忽略目录，未把受控响应测试写成生产验证。
- 原架构文件 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

#### 验证边界

浏览器通过本地构建页面与受控 HTTP 响应检查交互、权限错误和排版；不能作为生产 OIDC、PostgreSQL、Verdaccio、MinIO 或 G2 验收证据。缩放用例采用 1440px 屏幕 200% 缩放对应的 720 CSS 像素视口检查重排，不冒充浏览器工具栏缩放实测。

静态渲染测试保留少量按 hook 顺序注入状态的旧测试；接入配置权限清理另有真实客户端与 Response 的 hook harness 回归，资产交互及页面操作由 Chromium 和构建页面覆盖。原资产 Vite dev 测试夹具已改为预构建内存产物和只读 HTTP 服务，避免主目录开发 watcher 状态导致加载超时，相关 5 项交互已通过。

本轮使用独立工作区分工、逐任务审查与最终代码审查；公共样式与通用测试统一收口，集成前使用 `git cherry` 排除重复补丁，仅本地提交，不推送、不合并。

#### 本地提交记录

分支为 `feat/admin-function-layout`，本发布周期统一升版，业务提交与版本提交分开。

本周期根版本由 `0.2.15` 递增为 `0.2.16`，管理端由 `0.0.13` 递增为 `0.0.14`；SDK、CLI、API 和预览网关版本不变。版本提交仅包含两处 package 版本和 CHANGELOG，未修改锁文件。

| 提交 | 内容 |
| --- | --- |
| `12b3fdfc` | 确认整改范围、任务边界与验收步骤 |
| `caac79f1` | 共享标签页键盘交互 |
| `be406d15` | 分组导航、搜索、账户及响应式外壳 |
| `ccf1fd65` | 分类弹窗与登录入口整理 |
| `1f3c45a0` | 成员分区、草稿保护和配置阶段操作 |
| `845ff5b3` | 成员失权清理及待执行操作取消 |
| `eba15c25` | 上传、任务与匹配操作顺序 |
| `e99617e5` | 全宽资产列表和独立实现详情 |
| `ca373d39` | 资产失权清理和预览加载恢复 |
| `f906bf08` | 发布、匹配浏览器回归入口同步 |
| `6189084f` | 发布提交期间的检查辅助文案 |
| `de7c96dd` | 资产交互测试预构建，隔离开发服务状态 |
| `862ada0d` | 配置失权清理与迟到响应屏障 |
| `ec8d904a` | 企业登录页面和筛选上下文恢复 |
| `74f45af4` | 分类恢复、窄屏宽度与键盘浏览器验收收口 |

### 2026-11-28-admin-release-readiness.md

### 后台管理上线差距检查

检查日期：2026-11-28。默认目标为公司内网正式上线；公开画廊与独立预览按现有部署边界一并检查。本次只检查、记录，不修改业务代码、不部署、不发布组件。

#### 结论与检查基线

**当前不具备正式上线条件。** 后台第一、二批功能与排版整改已有实现和本地验证，但当前主线存在两项已复现的代码问题，身份接入、生产网络、真实发布与运维验收也未收口。页面可打开、版本号递增或局部测试通过均不能替代这些验收。

检查开始于 `feat/admin-function-layout@c3edfeb4`。过程中共享工作区被其他操作切换并合入主线，本记录最终代码结论以 `main@f4e7d2bd91b6aac38ca0c40d9a4995d09c965945` 为准：根版本 `0.2.17`、API `0.1.12`、后台 `0.0.14`。本次未切换分支、合并或覆盖现有修改。

此前成员服务修复提交 `03b1f8b7` 不是当前 HEAD 的祖先，且当前源码仍包含原错误查询。因此不能凭相同版本号或其他分支上的修复记录认定主线已修复；收口时还需核对提交与版本是否对应。

#### 正式上线前必须关闭

| 优先级 / 项目 | 当前证据与影响 | 通过条件 |
| --- | --- | --- |
| P1：成员审计查询错误 | `apps/api/src/accounts/service.ts` 的 `auditTrail` 查询 `audit_events.at`；真实数据库仅有 `created_at`，只读执行当前查询返回 PostgreSQL `42703`。成员审计接口会失败。当前初始化审计还以用户名填入目标字段，需同时核对账号 ID 的一致性。 | 将已存在的修复正确纳入发布候选，或以最小修改修复查询与目标 ID；先补失败回归，再用真实 PostgreSQL 验证成员列表、详情和审计，不再因该 SQL 返回服务不可用。 |
| P1：生产预检漏检网页登录依赖 | `infra/compose.production.yaml` 将 `PLATFORM_ACCESS_ADMINISTRATORS`、`PLATFORM_ACCESS_OUTBOUND`、`PLATFORM_ACCESS_INITIAL_OIDC` 设为可空；`scripts/production-preflight.ts` 的必填收集仅覆盖模板 `:?` 参数。按现有测试夹具补齐其要求的变量，预检可返回 `environment: passed`、退出码 0，但同组配置构造出的平台没有 `companyOidc`，真实登录控制器返回 `INFRA_UNAVAILABLE` / 503。 | 按选定身份模式校验启动与网页登录所需配置，缺少配置时明确失败；覆盖上述反例，并用目标环境验证登录、回调、会话与退出。脚本始终保留的 `productionAcceptance: false` 也不能被外部流水线忽略。 |
| P1：身份模式与成员功能未对齐 | 后台提供密码与企业登录；密码入口请求 `/identity/login`，无本地身份服务时返回 503。当前生产模板只注入公司 OIDC，未装配自管身份模式；平台成员服务依赖身份适配器。公司登录成功不等于自管账号可用。Keycloak 备选版本文件仍有待官方核验的空值。 | 明确正式环境使用公司 SSO、本地身份或 Keycloak，并让部署配置与页面入口、成员功能一致。若交付自管成员，需真实验证创建、初始密码、角色、组件及包权限、停用/恢复，以及旧 Web 会话、CLI token 和预览授权的撤销；采用机密客户端或私有 CA 时补齐对应 secret / CA 注入。 |
| P1：目标网络与接入未验收 | 本次 `pnpm infra:check-access` 的 OIDC、预览均为 `unconfigured`，`g2Ready: false`；生产入口仍需替换示例域名、证书和网段。 | 在真实内网/VPN、正式 DNS/TLS 与浏览器中验证后台入口限制、共享 API 主机名与回调、Cookie/CORS/CSRF、逐资产授权、原始端口不可绕过入口，以及预览隔离。内网 API 允许完整身份路由，不能用公网 API 的拒绝规则代替内网部署实测。 |
| P1：真实上传发布回归未闭环 | 上一轮后台浏览器记录最终为 345 通过、2 跳过、2 失败；两项真实上传用例因缺少显式冻结目录 `ZHINEXUS_SDK_BUNDLE_DIR` 停在材料检查，未执行真实三存储链路。本次环境也未提供该目录。 | 使用已冻结、可追溯的同一份 tarball 与摘要，在本地真实消费者完成 Vue / React 各实现截图，再验证上传、worker 推进至 READY、缺图/错框架/摘要错误拒绝、丢失响应后的同幂等键恢复、私有预览与消费者安装。保持已发布版本不可变，不为补验而覆盖或重新打包历史权威产物。 |
| P1：生产交付与运维证据不完整 | 生产模板为 API、worker、预览网关与三存储共六个服务，后台和画廊需独立交付；预检仍列出生产镜像、权限、告警、备份容量与真实试点待验收。`/healthz` 仅报告 bootstrap 存活，不检查依赖可用性。 | 提供不可变 Linux 镜像和正确 API 地址的前端产物，验证迁移、最小权限、重启恢复与回退；依赖探测、日志和告警实际送达；执行受保护的定时备份与隔离恢复，给出目标容量下的 RPO/RTO。全平台正式验收还需真实 Vue、React 业务项目试点。 |

代码入口包括 `apps/api/src/platform.ts`、`apps/api/src/accounts/service.ts`、`apps/api/src/identity/local/controller.ts`、`apps/api/src/access/auth-routes.ts`、`apps/api/src/access/oidc.ts`、`apps/admin/app/login/TokenLoginForm.tsx`、`infra/compose.production.yaml`、`scripts/production-preflight.ts`、`scripts/verify-deployment.ts`。初始化目标字段见 `apps/api/src/identity/local/dev-admin.ts` 与 `infra/scripts/self-managed.ts`。

#### 可以后续优化的功能

- 发布任务目前以最近 50 条和任务 ID 查询为主，后续补分页、时间和包名筛选；不应与发布状态正确性混为同一门槛。
- 全局统计、统一审计与治理查询是原整改计划第三批，尚未定义口径与契约，不属于第一、二批漏做。
- 现有成员审计最多 200 条；更长留存、筛选与导出需按公司审计要求确定范围。若公司制度将其列为强制要求，再纳入上线门槛。

以上增强项不代替已确认的 SQL、登录、授权和真实发布问题。

#### 本次实际验证

| 检查 | 结果与适用边界 |
| --- | --- |
| `$env:TURBO_FORCE='true'; pnpm build:services` | exit 0，5/5 任务执行、0 缓存；在工作区切换前执行，不能当作最终主线的全量新构建。 |
| `pnpm exec vitest run tests/admin tests/unit/production-preflight.test.ts tests/unit/deployment.test.ts tests/unit/service-staging.test.ts tests/infra/gallery-admin-ingress.test.ts` | 最终主线重新执行，exit 0，17 个测试文件、155/155 通过。已有测试未覆盖上表两项已复现的问题。 |
| `pnpm verify:workspace` | 最终主线 exit 0，11 个工作区成员与依赖边界通过。 |
| `pnpm verify:release` | 最终主线 exit 0，根版本与 CHANGELOG 一致；该检查不证明遗漏补丁已进入当前主线。 |
| `pnpm preflight:production --environment` | 模板通过；环境 `unconfigured`，缺少 28 个要求的变量，JSON `exitCode: 2`、`productionAcceptance: false`；pnpm 包装命令 exit 1。前置构建命中缓存，未当作新构建。 |
| `pnpm infra:check-access` | OIDC / 预览 `unconfigured`、`g2Ready: false`；子命令 exit 2，pnpm 包装命令 exit 1。 |
| 真实 PostgreSQL 只读查询 | 列检查得到 `created_at`；当前成员审计查询返回 `42703`，未写数据库。 |
| 预检与登录控制器反例 | 独立只读审查复现：合成配置使预检通过，但平台缺少 `access` / `companyOidc`，调用实际公司登录控制器返回 503。未连接外部身份服务或写业务数据。 |
| 本地 Chromium 抽查 | 切换前资产、分类、上传、任务、成员、接入与匹配页面及读取接口可达；切换后成员页出现 500、API 不可达及一次审计读取超时。本次未重启他人开发服务，不能认定当前主线运行健康。 |
| 原始架构 SHA-256 | 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。 |

本次没有重新运行根全量 `build` / `typecheck` / `test` / `test:browser`，也没有生产环境访问或发布授权材料。上一轮完整根测试与构建的结果保留在[后台整改验证](2026-11-28-admin-layout.md)，只证明其当时基线，不外推为当前候选或生产验收通过。

本记录及文档索引另经 `pnpm verify:docs` 检查，exit 0，索引篇数与链接校验通过；历史留痕与根相对链接提示不阻断。提交前同时检查完整暂存差异与行尾。

#### 建议处理顺序与试用范围

1. 固定发布候选提交，收回成员审计遗漏补丁，修复身份配置预检反例，明确正式身份模式并对齐生产配置与后台入口。
2. 配齐目标内网与预览入口，完成真实登录、成员权限、撤权及浏览器隔离验收；提供冻结材料，关闭真实上传与恢复用例。
3. 对同一候选执行规定的工程和浏览器检查，再补齐镜像、迁移、告警、备份恢复与业务试点证据，形成上线验收记录。

若先做内网小范围试用，可限制用户、资产与开放入口，并延后全平台业务试点；已知成员查询错误、实际登录、最小权限、真实发布与备份恢复仍需先通过。

参考：[上线验收指南](../guides/release-acceptance.md)、[基础设施门槛](gates-infra.md)、[画廊与后台部署](../guides/gallery-admin-deployment.md)、[自管账号](../guides/self-managed-accounts.md)。

### 2026-11-29-admin-release-blockers.md

### 后台两项上线缺陷修复验证

日期：2026-11-29（Asia/Shanghai）。用户确认只修复[上线差距检查](2026-11-28-admin-release-readiness.md)前两项；其余身份模式、目标网络、真实发布与运维验收留待测试环境反馈。实施见[修复计划](../plans/2026-11-29-admin-release-blockers.md)。

#### 范围与实现

基线 `4c30258d`，独立分支 `fix/admin-release-blockers`。成员审计部分恢复遗漏提交 `03b1f8b7` 的相应代码与测试，未合并该历史分支及其升版。

- 成员审计按 `audit_events.created_at AS at` 返回时间；新管理员初始化记录使用实际账号 ID、用户名与结果。旧部署初始化记录只在用户名能唯一匹配且目标不是已有账号 ID 时解析。歧义或未匹配的用户名在 `LIMIT 200` 前排除，不伪造账号 UUID，保留全部原始审计数据。
- 现有公司 OIDC 生产模板将 `PLATFORM_ACCESS_ADMINISTRATORS`、`PLATFORM_ACCESS_OUTBOUND`、`PLATFORM_ACCESS_INITIAL_OIDC` 声明为必填。离线预检复用服务端接入配置与公共 OIDC 校验，拒绝空列表、非法 JSON、非法网络及未绑定 API 的回调。首次 issuer 需要对应管理员与精确出站主机/端口；带 `secretRef` 时检查 API 模板的显式必填注入与私有环境值，不把宿主设置误判为容器已配置。
- 不新增依赖、迁移、身份模式或前端交互；不改写历史验收。真实 OIDC 登录和撤权、网络与备份等仍需测试环境验证，预检仍保留 `productionAcceptance: false`。

#### 测试先行证据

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

#### 提交

- `0a9b5724`：恢复成员审计时间查询与管理员初始化兼容。
- `b39f8c4e`：拒绝缺少网页登录依赖的生产配置。
- `c4bfd35b`：补齐历史审计归属与首次登录依赖校验。
- `c44b135f`：独立升级平台至 `0.2.18`、API 至 `0.1.13`，同步 CHANGELOG；未变更其他成员版本。

本记录使用上海本地日期 2026-11-29；CHANGELOG 沿用现有 `verify:release` 的 UTC 日期口径，提交时 UTC 仍为 2026-11-28，未修改版本检查脚本或伪造检查时间。

#### 环境与边界

系统全局 pnpm 为 `12.18.0`。新工作区首次离线安装在系统 Node `24.6.0` 下被既有 `@nestjs/schematics` engine 条件拒绝；仅在命令进程 PATH 前置本机已有 Node `26.13.0` 后，`pnpm install --offline --frozen-lockfile` 成功，未下载依赖、未改锁文件或兼容要求。后续构建与测试使用同一运行时。独立工作区没有复制原工作区忽略的工具链，首轮根测试中的外部安装 CLI 用例因 `spawn pnpm ENOENT` 失败；复用已有运行时并补充进程 PATH 后，该用例独立复跑通过。T17 则要求仓库本地 Node 可执行副本（不能用整个 Node 目录的 Junction 代替）；补齐后仅复跑失败文件，未修改 CLI、T17 或测试断言代码。

应用创建工作区已完成 Git 检出，但登记卡在忽略目录内的 `AGENTS.override.md` 扫描；终止本次扫描后登记失败。使用已检出的独立 Git 工作区及显式目录继续执行，主目录未改动，不以应用附件成功作为验证结论。

原架构 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。本次未部署、推送或合并，也未改变目标环境的已发布产物；测试使用隔离样本与临时打包，不将代码修复视为正式上线验收。

### 2026-11-29-admin-release-blockers-merge.md

### 后台两项修复合入 main 验证

日期：2026-11-29（Asia/Shanghai）。用户明确要求将[前两项修复](2026-11-29-admin-release-blockers.md)合并回本地 `main`。本记录补充原始修复验收，不改写历史记录。

#### 分支与版本收口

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

#### 实际验证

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

### 2026-11-29-gallery-resilience.md

### 2026-11-29 画廊浏览韧性修复验证

#### 范围与基线

本轮从 `c5dc4f9b` 继续 `fix/gallery-resilience` 上未完成的公开画廊修复。原 worktree 在本轮依赖检查期间由宿主归档清理；已从归档快照 `bdf223c6` 恢复全部相关源码、计划和测试到独立 worktree，沿用原分支。主工作区保持原样，不把恢复快照当作已验收提交。自动生成的 `next-env.d.ts` 不计入交付。

验证期间 `origin/main` 推进到 `5c8a1cd2`，包含公开画廊会话键隔离、管理端测试归位与 CLI 生成契约同步等并行修改。本轮没有自动合并这些提交；以下结果仅对应上述独立分支基线及本轮修复，后续集成仍需核对目标分支并回归。

2026-11-30 收口核对发现，本地 `main` 又以 `a8067a96` 使用了整体版本 0.2.20（并行服务性能与调度加固），画廊仍为 0.1.5。因此本轮整体版本选择 0.2.21，画廊选择 0.1.6，避免再次声称 0.2.20；不把该并行提交或其验收结果并入本轮基线。

不改公共契约、发布状态、权限、预览沙箱或已发布组件产物；不增加依赖。平台整体和画廊按兼容修复单独递增 PATCH，SDK、CLI、API 和网关不升版。

#### 根因与修复

- 首页 gutter、页脚、目录网格与卡片内容存在窄屏越界；修复局部 flex/grid 布局、换行和图窗定位。图窗原来混用 482 / 772 宽坐标且纵坐标不缩放；现在按各自基准比例定位，注记以容器单位缩放并限制字号范围。320px 下换行后的共享核心居中，文字不再被 section 裁掉。
- 未知组件的描述含真实组件标识；合法长标识可撑出卡片但被外层裁剪掩盖。描述补充断词，并用 100 字母合法标识的真实文字 Range 验证。
- API 故障和真实空目录原来都折叠为空数组；增加画廊内部加载状态，分别显示服务故障、空目录和无匹配，支持重试目录或清除筛选。原有只需数组的调用保持兼容。
- 图片失败时显示占位和重试，框架切换按精确实现重置图片状态。初版虽然创建图片 ref 却未绑定到图片，导致 React 接管前发生的图片错误丢失；补上绑定，并检查已经失败的图片。
- 失败与恢复截图对比进一步发现成功图片会按自身比例撑高外框：390px 视口下从 150px 变为 300px。先补高度稳定断言并确认 RED，再让图片绝对填充已有 2:1 预留框，继续使用 `object-fit: contain` 保留完整图片；不增加尺寸测量脚本或硬编码图片高度。
- 专项浏览器套件使用本机 HTTP fixture 与生产 Next 构建，固定构建期 API / site origin，自行管理 3183 / 5183，不复用或停止 5173–5177 上已有服务。根浏览器配置排除专项文件，旧 SSR 文案断言同步到新的空/故障状态。

#### 实际验证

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

#### 验收边界

故障注入通过本机目录 API fixture，使用真实生产页面和本机 Playwright Chromium，证明浏览反馈与恢复行为。未将该 fixture 解释为真实三存储发布、生产 OIDC / DNS / TLS、G2 或冻结 tarball 消费验收。未运行会占用 5173–5177 的完整 `pnpm test:browser`。无生产发布、远程推送或分支合并。

原始架构文件最终复核 SHA-256 为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`，与基线一致。

#### 2026-11-30 main 集成补充验证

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

#### 2026-11-30 版本收尾

集成回归与记录已提交为 `69f730af848216a0ecd8423dfa076bf8c6a75980`。在该源码基线上，整体版本由 0.2.20 升至 0.2.21，画廊由 0.1.5 升至 0.1.6，追加 CHANGELOG 修复摘要；其余成员版本及锁文件不变。本节与版本元数据独立提交，不混入源码改动。

升版后实际执行 `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 及 `git diff --check`，均退出 0。工作区仍为 11 个成员；文档仍为 64 篇现行、24 篇操作性文档；根 0.2.21 与 CHANGELOG 首节一致，升版声明和未推送区间唯一性检查通过。源码回归沿用上一节本次集成后完整成功结果。

### 2026-11-30-gallery-preview-runtime.md

### 2026-11-30 画廊已发布组件的预览运行环境修复

#### 基线与复现

基线提交 `0d06190a`，工作区起始干净，修复分支 `fix/gallery-preview-runtime`。使用真实已发布的 `juz-local-test-react@0.0.1`，不改变包、版本、Ready 状态及冻结资源。

- 公开目录与精确发布详情返回 200；默认/空态截图均返回 503 `INFRA_UNAVAILABLE`。
- 预览授权返回 201；网关返回 404，CSP 为 `frame-ancestors 'none'`，未初始化可用预览配置。
- 原发布所用的独立 MinIO（19010）与 Verdaccio（14883）容器在机器重启后停止；旧开发服务仅恢复 PostgreSQL，没有此前临时 shell 中的 S3 参数。`.tools/g2-local/credentials.json` 当前只有数据库凭证，不能代替另一套存储的身份。
- 恢复原容器后，直接读取两张截图及 HTML、JavaScript、playground JSON 共五个原对象，逐一确认大小与登记一致，SHA-256 全部匹配。没有修改或重新生成这些对象。

#### 修复范围

在现有 `scripts/dev-environment.ts` 中增加本机配置读取，`scripts/dev.ts` 在数据库与存储初始化之前调用：只在非生产环境读取根目录 `.env.local` 的 `PLATFORM_*` 变量；文件中的发布令牌 `PLATFORM_REGISTRY_TOKEN` 仅由独立 worker 加载，普通开发与迁移入口不加载。现有进程变量优先，任何显式 S3/注册表配置都会阻止补入文件中同组值，避免跨设施混用密钥。不加载 `NODE_OPTIONS` 等无关变量，不新增依赖、公共契约或 PowerShell 入口。

本机连接参数存入被 Git 忽略的 `.env.local`，启动原 MinIO/Verdaccio 容器，为这两个容器和当前本机 PostgreSQL 设置 `unless-stopped` 重启策略，使用普通 `pnpm dev` 重启原开发服务。配置、凭证与容器状态不进入提交。没有把对象桶公开或降低 CSP/iframe 授权要求。

#### 已执行验证

| 检查 | 结果 |
| --- | --- |
| 新配置恢复测试首次 RED | 新增 3 项因缺少配置读取函数失败，原有 4 项通过 |
| 环境/存储/Turbo 首轮定向回归 | 3 文件、25 项通过，包含真实开发入口子进程的配置传递 |
| 发布令牌隔离 RED → GREEN | 先确认 resolver 与真实开发入口子进程的两项断言因普通 dev 收到 fixture token 而失败；限制为 worker 加载后通过 |
| 最终定向回归 | 环境、存储、Turbo、公开预览、路径策略、网关加固、缩略图与预览客户端 8 文件、79 项通过 |
| `pnpm build`（`TURBO_FORCE=true`） | 11/11 任务通过，0 缓存；保留既有 chunk 大小提示 |
| `pnpm typecheck`（`TURBO_FORCE=true`） | 首次根类型检查发现 `parseEnv` 返回值类型不匹配，修正后通过；令牌隔离修复后再跑，15/15 任务及根/后台测试检查通过，0 缓存 |
| 最终 `pnpm test`（`TURBO_FORCE=true`） | T10 为 161 通过、7 跳过；Vitest 200 文件全部通过，2916 项通过、2 跳过，耗时 516.84 秒，进程退出码 0 |
| `pnpm test:browser tests/browser/gallery-preview-grants.spec.ts tests/browser/gallery-rendering.spec.ts` | 9/9 通过，覆盖不透明沙箱、授权失败、来源拒绝、独立窗口与公开路由边界 |
| 原发布浏览器实测（非 mock） | 目录图片解码为 800×400；详情显示 `Hello juz`、`42`、`[12,24,36]`；刷新预览、整页重载均成功 |
| 浏览器隔离与响应 | iframe 保持 `sandbox=allow-scripts`，运行时 origin 为 `null`；三轮请求均为 303/200/200，无 pageerror |
| 最终真实浏览器复核 | 类型检查与服务重编译后，再次确认目录图 800×400、原 React 组件正常渲染、沙箱 origin 为 `null` 且无 pageerror；已检查详情截图 |
| 最终普通入口重启 | 停止开发会话，确认 3000/3001/5173 端口释放，再用普通 `pnpm dev` 启动；两张原截图分别为 200/6824 字节、200/6391 字节，目录图片和不透明沙箱浏览器复核通过 |
| 代码审查 | 只读审查发现文件发布令牌被普通 dev 透传；补回归和最小修复后复核关闭，未发现其他重要问题 |
| 工作区、文档、版本守卫 | `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 通过；版本守卫本轮基线为 0.2.21，保留既有历史链接与无 Git tag 提示 |
| 差异与原始架构 | `git diff --check` 通过，架构原始文件 SHA-256 未变，`.env.local` 被 Git 忽略 |

本轮使用的验证命令如下；构建与类型检查设置 `TURBO_FORCE=true`，最终全量测试使用恢复后的 Node 26.13.0、全局 pnpm 12.18.0，并将 Playwright 路径指向本机已有 Chromium：

```text
pnpm exec vitest run tests/unit/dev-platform-environment.test.ts
pnpm exec vitest run tests/unit/dev-platform-environment.test.ts tests/unit/dev-platform-storage.test.ts tests/unit/turbo-dev-env.test.ts tests/unit/public-preview.test.ts tests/unit/preview-policy.test.ts tests/unit/preview-gateway-hardening.test.ts tests/gallery/catalog-thumbnails.test.ts tests/gallery/preview-client.test.ts
pnpm build
pnpm typecheck
pnpm test
pnpm test:browser tests/browser/gallery-preview-grants.spec.ts tests/browser/gallery-rendering.spec.ts
pnpm verify:workspace
pnpm verify:docs
pnpm verify:release
git diff --check
```

构建与首次检查实际使用系统 Node 24.6.0、pnpm 12.18.0。全量测试首轮暴露本机 `.tools/bin/pnpm.cmd` 指向的原 pnpm 程序缺失，25 文件失败、145 测试失败、2747 通过、2 跳过，另有 `project-inspect.test.ts` 与 `project-plan.test.ts` 两个 worker 异常退出；不记为通过。恢复本机已有 Node 26.13.0 zip 与 pnpm 12.18.0 tgz 中的原工具文件后，中间轮仅新增令牌隔离的两项 RED 失败，其余 199 文件通过。补齐隔离后最终全量通过，统计见表格；保留既有 shell 参数弃用与 Node localStorage 警告，不将跳过项视为通过。

原始输出与浏览器截图保留于本机忽略目录 `test-results/gallery-preview-runtime-*`，不提交完整日志或凭证。

#### 验收边界

本轮实际浏览器验证覆盖用户已发布的 React 原版本与本机公开画廊；没有另发 Vue 包，没有执行生产 DNS/TLS/OIDC 验收，不替代完整 G2、T11/T12 或已发布版本不可变性的全部线上检查。修改的是开发配置恢复，API、网关和画廊包代码及其版本不变；平台整体按兼容修复升 PATCH。

原始架构文件 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。

### 2026-11-30-gallery-gemini-design.md

### 画廊 Gemini 设计稿验证

日期：2026-11-30。范围：静态设计资产。用户指定 Gemini Frontend Design skill，随后确认优化画廊。

#### 交付

分支 `chore/gallery-gemini-design`，基线 `15671de8`，开工工作区干净。新增六张画板，共 583 个命名图层；原四张画板保留。设计说明、六张原生 PNG、六份静态 HTML、预览 CSS 与浏览器首屏/滚动截图位于 `docs/design/`。

六张画板分别为：首页、公开组件画廊、组件详情、公司组件登录态、手机组件画廊、手机组件详情。所有数据均为设计示意。未修改应用代码、契约、工作区配置或依赖，不触发版本升级。

#### 原生画板检查

通过 Pencil MCP `Get`、`TakeScreenshot`、`Export`、`save` 检查和保存。每张新画板字体均为 Geist / Noto Sans SC，排除品牌与页面主标题后，正文只有 14 / 16 / 18px；小于 13px 的文字为 0；未命名图层和 placeholder 为 0。

原画板完整子树（包括路径几何）在本轮修改前后使用相同序列化与 FNV-1a 32 位结构指纹检查：

| 旧画板 | 修改前 | 修改后 |
| --- | --- | --- |
| I0RAl | 46986ba7 | 46986ba7 |
| oBjp6 | 1adab62e | 1adab62e |
| BTiJR | ff6ccf1e | ff6ccf1e |
| VyIbV | b920ea47 | b920ea47 |

设计变量定义保持原样。此结构指纹用于变更核对，不是发布产物摘要。Pencil 的 `ctx.problems` 对若干自动布局节点报告与实际画面不符的偏移，故未将该诊断称为零问题；最终以原生截图与浏览器实测补充检查。

#### 浏览器实测

使用本机已有 Node 临时静态 HTTP 服务（仅监听 `127.0.0.1:5188`）与 Playwright，等待 `document.fonts.ready` 后截图。没有新增 PowerShell 脚本或产品服务入口。

导出器初始把带 padding 的边框容器写成 content-box，导致页眉/页脚超宽；另把 `fill_container` 固化成像素值。复现后仅在预览导出中校准 border-box，并按原画板父级方向恢复纵向 100% / 横向 flex 填充，未使用 overflow 隐藏问题。中文文档语言与静态页面标题同步修正。

| 页面 | 视口 | 内容宽度 / scrollWidth | 超出横向边界的节点 | 文字裁切 |
| --- | --- | --- | --- | --- |
| home.html | 1440×900 | 1425 / 1425 | 0 | 0 |
| catalog.html | 1440×900 | 1425 / 1425 | 0 | 0 |
| detail.html | 1440×900 | 1425 / 1425 | 0 | 0 |
| company.html | 1440×900 | 1440 / 1440 | 0 | 0 |
| mobile.html | 390×844 | 375 / 375 | 0 | 0 |
| mobile-detail.html | 390×844 | 375 / 375 | 0 | 0 |

内容宽度差值来自本机浏览器的 15px 纵向滚动条。两套字体实际加载成功。已查看桌面首屏、滚动到页尾的区域及手机首屏/长页截图，核对导航单行、图表对齐、文案和接入区可读性。

安装命令保留单一完整文本 `pnpm add @company/charts-vue@0.0.12`，由容器自然换行；随后对桌面与手机详情重新检查并更新截图，横向越界仍为 0。该命令及依赖版本用于展示，不作为真实安装验收证据。

现代布局指导使用 `modern-web-guidance` 的 `css-layout`，应用的约束为 “Do NOT use overflow: hidden to mask layout issues”；仅用于修正静态导出，未采用新运行时库。

#### 仓库检查与边界

- `node --version`：v24.6.0；`pnpm --version`：12.18.0。
- `Get-FileHash component-platform-architecture.md -Algorithm SHA256`：`e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`，与开工一致。
- `pnpm verify:docs`：退出码 0；65 篇现行文档无死链，24 篇操作性文档路径有效，索引篇数及 TypeScript 声明一致；既有 3 处历史留痕和 87 处根相对链接仅报告。
- `git diff --check -- README.md docs/README.md docs/design/gallery.md docs/plans/2026-11-30-gallery-information-architecture.md`：无空白错误。
- 对 HTML/CSS 检索 `transition: all`、`transition-all`、eyebrow/kicker 及禁止的长破折号：无匹配（rg 的无匹配退出码为 1）。
- 对新稿令牌计算文字对比度：辅助文字/预览底 8.04:1，主文字/背景 17.75:1，按钮文字/强调底 14.14:1。
- 最后统一选择控件圆角为 8px，重新导出六张 PNG、更新六份浏览器首屏与滚动截图；六页面横向越界及文字裁切仍为 0。PNG 文件头实测尺寸与设计说明一致。

本轮不执行产品 build/typecheck/test/test:browser，不验证真实搜索、登录、授权、在线沙箱、复制命令、状态切换、API 或双框架安装。静态 HTML 的链接和控件没有业务交互；手机稿是独立画板，不宣称桌面页面已经实现响应式。使用指南和公司集合仍属于信息架构提案；本轮没有新增对应业务路由或开放私有权限。G1/G2 及生产验收状态不变。

### 2026-11-30-gallery-gemini-glass.md

### 画廊 Gemini 玻璃视觉加强版验证

日期：2026-11-30。分支：`chore/gallery-gemini-design`，起点 `fe7c9552`。本记录独立补充[首版验证](2026-11-30-gallery-gemini-design.md)，不改写历史结果。

#### 范围与产物

用户要求遵循 Gemini Frontend Design，进一步加强视觉并允许磨砂玻璃。修改 `docs/design/gallery.pen` 内六张 Gemini 画板及对应说明；既有 00–03 不变。使用用户指定的 Gemini Frontend Design、Apple Design 材质规则和 Modern Web Guidance 的 visual-effects 指南。

新增[玻璃版预览目录](../design/previews/2026-11-30-gemini-glass/)：六份原生 PNG、六份静态 HTML、配套 CSS、十二张视口截图、两张偏好模式截图及[浏览器检查结果](../design/previews/2026-11-30-gemini-glass/browser-audit.json)。所有图表为可编辑矢量；无 AI 图片、外部照片或循环动效。

| 页面 | 画板 | 原生尺寸 | 节点数 |
| --- | --- | --- | --- |
| 首页 | kK4kf | 1440 × 1454 | 96 |
| 公开目录 | evcDH | 1440 × 1331 | 173 |
| 详情 | kOAkB | 1440 × 1289 | 91 |
| 公司登录态 | ul7kG | 1440 × 925 | 30 |
| 手机目录 | jB5sY | 390 × 2508 | 160 |
| 手机详情 | O2PVAp | 390 × 1365 | 53 |

#### 原生与业务边界检查

Pencil MCP `Get` 全树检查：六张画板共 603 个命名节点，未命名 0、未完成 placeholder 0、小于 13px 文字 0。正文 14 / 16 / 18px，品牌 24px，主标题单独采用 72 / 64 / 40px；字体仅 Geist 与 Noto Sans SC。已通过 `TakeScreenshot` 检查材质、构图和详情/手机布局。

既有四画板 `Get(includePathGeometry: true)` 序列化 FNV32 与首版基线相同：`I0RAl=46986ba7`、`oBjp6=1adab62e`、`BTiJR=ff6ccf1e`、`VyIbV=b920ea47`；变量仍为空。

Pencil 布局诊断仍返回 7 项：末列资产、柱图末柱与环形绘图区。原生截图和浏览器实际边界检查未见对应裁切，不能把此结果表述为 Pencil 诊断为零。导出器的 content-box、填充宽度及 border-image 圆角差异已在独立 CSS 中校准；预览根容器使用 visible，没有靠隐藏溢出掩盖布局。

公开/公司范围仍是信息架构提案；公司登录态不展示内部名称或数量。详情资源可达性、报告来源、视觉基线和索引仍独立表达未知/未载入。安装命令来自仓库声明，不代表注册表或真实兼容验证。

#### 浏览器视觉检查

本机 Playwright Chromium `158.0.8127.88`，静态服务 `127.0.0.1:5189`。桌面 1440×900、手机 390×844；Windows 滚动条使实际内容宽度分别为 1425、375。等待 `document.fonts.ready` 后逐页截图，并滚动到底部再次截图。

最终六页：横向溢出 0、文本 scrollWidth/scrollHeight 超界 0、最小文字 14px。已逐页查看首屏及滚动区域，确认导航单行、图表完整、下半页层次延续、手机安装命令与代码可读。实际页面高度依次为 1453 / 1330 / 1286 / 924 / 2507 / 1363px，与原生画板有字体及边框亚像素舍入差异，不声称逐像素一致。

检查中修正了中文渐变标题行框偏紧，原生与导出统一提高至 1.5 行高；亮色图表坐标与系列线加深。字体加载为 Geist / Noto Sans SC。当前玻璃版没有页面 JavaScript 错误；浏览器历史记录中旧 `5188/favicon.ico` 的 404 与本版无关，本版使用 data favicon。

使用 CDP `Emulation.setEmulatedMedia` 实测手机详情：

- `prefers-reduced-transparency: reduce` 匹配为 true，导航 backdrop-filter 为 none，亮色图表切为不透明 `rgb(181,217,226)`。
- `prefers-contrast: more` 匹配为 true，图表切为 `rgb(213,238,242)`，标题切为实色 `rgb(245,255,255)`。
- 无 backdrop-filter 的 CSS fallback 已提供；没有模拟旧版浏览器，不将其作为跨浏览器实测通过。

对比度按 sRGB 相对亮度计算，并纳入透明端点叠加：深色最亮参考底 `#183C50` 上辅助文字 `#B1C2D3` 为 6.40:1；冰蓝最暗端 `#98C2D9EB` 叠加 `#080F1F` 后，坐标 `#234554` 为 4.64:1。主线 `#064954`、对比虚线 `#2F4D61` 在该底上分别 4.55:1、4.04:1；再叠最深面积渐隐后为 3.60:1、3.19:1。坐标文字位于面积绘图区之外。此为关键配色检查，不是完整 WCAG 审计。

Modern Web Guidance 实际调用：
`pnpx modern-web-guidance@latest search 'backdrop filter frosted glass reduced transparency' --skill-version 2026_11_16-268fb9ea`，随后 `retrieve 'visual-effects'`。应用规则 “Use `in oklab` or `in oklch` to explicitly specify the interpolation color space”；CSS 渐变使用 oklab，避免透明中性色插值偏色。SVG 保留原生导出渐变。

#### 仓库检查

- `pnpm verify:docs`：通过；65 篇现行文档无死链、24 篇操作性文档路径有效，索引篇数与 TypeScript 声明一致；3 处历史留痕、87 处根相对链接为既有非阻断提示。
- `git diff --check`：通过，无空白错误；Git 对 `.pen` 的既有行尾归一化提示不作为源码变更处理。
- `git diff --cached --check`：退出码 0；已修正新预览 CSS 的 EOF 多余空行，暂存范围仅包含本轮设计与文档。

原始架构文档实测 SHA-256：
`e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`，与基线一致。

#### 未覆盖边界

HTML 控件是静态设计示意；未接入真实搜索、登录、权限、复制、预览授权或 API。不运行产品 build/typecheck/test/test:browser；未改变产品、契约、依赖、版本或 G1/G2 状态。无生产发布、推送或合并。第一版预览和首版验证记录保留。

### 2026-11-30-gallery-reference-redesign.md

### 画廊参考站点校准版设计验证

日期：2026-11-30。分支：`chore/gallery-gemini-design`，起点 `e210e352`。本记录补充[玻璃版验证](2026-11-30-gallery-gemini-glass.md)。

用户反馈上一版视觉不协调。本版延续 Gemini Frontend Design，参考 [Linear](https://linear.app/) 的深色层次、[Raycast Store](https://www.raycast.com/store) 的搜索入口、[shadcn Charts](https://ui.shadcn.com/charts/area) 的图表卡片和 [Tremor](https://www.tremor.so/) 的图表表现。六张画板统一石墨灰底、青绿色数据和细边界，首页在首屏提供搜索及组件预览，磨砂材质只留在导航。未使用参考站点的图像或代码。

#### 原生画板

Pencil MCP `Get` 实查六张画板，六页共 702 个命名节点，未命名、占位、布局裁切和小于 13px 的文字均为 0。两行目录卡片采用 411 / 410 / 411px 分配，校正居中图表的最大绘图宽度，消除了小数宽度引起的裁切报告。浏览器导出仍按实际可用宽度等比分列。

| 画板 | 尺寸 | 节点数 |
| --- | --- | --- |
| 首页 | 1440 × 1307 | 109 |
| 公开目录 | 1440 × 1235 | 211 |
| 组件详情 | 1440 × 1201 | 96 |
| 公司入口 | 1440 × 813 | 30 |
| 手机目录 | 390 × 2480 | 198 |
| 手机详情 | 390 × 1297 | 58 |

原始 00–03 四张画板的 FNV32 与历史基线一致：`I0RAl=46986ba7`、`oBjp6=1adab62e`、`BTiJR=ff6ccf1e`、`VyIbV=b920ea47`。正文保持 14 / 16 / 18px，字体为 Geist 和 Noto Sans SC，主标题为桌面 48px / 手机 32px。详情把资源可达性、报告来源、视觉基线、检索索引分开；公司登录提示不暴露私有资产名称或数量。

#### 浏览器预览

本机 Playwright Chromium `158.0.8127.88` 访问 `127.0.0.1:5190`，等待 `document.fonts.ready`，逐页在桌面 1440×900 与手机 390×844 截取首屏和底部。横向溢出、文字截断、页面脚本异常与本地资源 HTTP 错误均为 0，页面滚到底部时导航仍位于视口顶部。完整产物和数值见[预览目录](../design/previews/2026-11-30-gemini-graphite/)及[检查数据](../design/previews/2026-11-30-gemini-graphite/browser-audit.json)。

通过 Chromium CDP `Emulation.setEmulatedMedia` 检查三种系统偏好：减少透明度时导航改为不透明，高对比度时加强边缘，强制系统色下用实线／虚线区分折线系列，柱图和环形图改用系统颜色。选中的目录范围使用系统 `Highlight` 下划线，未选中项不显示下划线。关键色对的最低实测参考值为搜索边界 3.32:1、正文 17.51:1、辅助文字 7.07:1；不代表完整 WCAG 审计。

#### 仓库检查与范围

- `pnpm verify:docs` 通过：65 篇现行文档无死链，24 篇操作性文档路径有效，索引篇数与 TypeScript 声明一致。`git diff --check` 和 `git diff --cached --check` 均无空白错误。
- 原始架构文档 SHA-256 实测为 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`，与基线一致。
- 本次只交付设计稿和静态预览。未接入真实搜索、认证、权限、复制或预览 API，不涉及应用构建、组件发布、依赖、版本或线上环境验证。

### 2026-11-30-gallery-home-guide-design.md

### 画廊首页介绍与使用指南设计验证

日期：2026-11-30。起点 `bf6e4f48`。本记录单独补充[参考站点校准版验证](2026-11-30-gallery-reference-redesign.md)。

在既有石墨灰稿上升级首页 `kK4kf`，补充桌面指南 `ac9cy` 和手机指南 `eJOwk`。首页内容来自科技朋克画板及对应 `home-content.ts`，发布说明核对仓库发布指南与 CLI README；折线图子路径、包版本及依赖对照两个 SDK 的源码与清单。示例未连接注册表或执行安装。

- Pencil MCP `Get`：首页、桌面指南、手机指南的原生尺寸分别为 1440×1562、1440×1388、390×2145；合计 289 个命名节点，裁切、空占位及小于 14px 正文均为 0。原始 00–03 画板 FNV32 与历史基线一致。
- Playwright Chromium `158.0.8127.88`：访问本机静态 `home.html`、`guide.html`；桌面 1440×900、手机 390×844 与窄屏 320×740 均无横向溢出或文本截断。复核首页、桌面指南、手机指南的首屏与底部。首页合并重复分隔线后，用 Playwright Chromium `158.0.8127.18` 在上述三种视口重跑；均可从首页进入指南，跳转三个章节并回到组件目录，无横向溢出、文字截断、页面异常或本地 HTTP 错误。
- `pnpm verify:docs`、`git diff --check`、`git diff --cached --check` 通过。原始架构文档 SHA-256 为 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`，与基线一致。

[设计说明和预览](../design/gallery.md#2026-11-30-首页介绍与使用指南)为本次交付。未变更 Next.js 应用、接口、依赖及包版本；静态预览中的导航与章节链接不代表已上线 `/guide`，也未执行产品构建或业务端到端测试。

### 2026-12-01 正式首页与使用指南验证

基线 `1ddebf49`。[批准的首页原型](../design/gallery.md#2026-12-01-首页主视觉网页提案)已接入 Next.js `/` 与 `/guide`。

- RED：`pnpm exec vitest run tests/gallery/home-design.test.ts` 在旧实现中三项失败，分别缺少新版首屏图表区、指南入口与 sitemap 条目。GREEN：`pnpm exec vitest run tests/gallery`，7 文件、57 项通过。
- `pnpm build` 11 项通过；画廊实际重新构建，Next.js 将 `/` 和 `/guide` 标记为静态预渲染。`pnpm --filter @company/gallery typecheck` 通过。
- `pnpm test:browser gallery-rendering.spec.ts` 6 项通过。测试访问正式页面，覆盖首页进入目录、指南和授权资产库，指南三处锚点、双框架示例，以及两图桌面同屏、手机纵排和 320 像素宽度无横向溢出。
- 本机 Chromium 158.0.8127.18 检查 1440×900、1024×768、768×900、390×844、320×740；两页响应均为 200，均无横向溢出或脚本异常。已查看桌面和手机实际截图，并确认强制系统色下图窗有边界、键盘可聚焦导航。真实 OIDC、已发布资产与生产部署不在本次验收范围。
- `pnpm verify:docs`、`git diff --check` 通过。
- 原始架构文档 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。

### 2026-12-01 正式首页动效验证

基线 `000ec92a`。`pnpm test:browser gallery-rendering.spec.ts --grep 'homepage motion'` 在旧版本因找不到金属环按预期失败。实现后 `pnpm test:browser gallery-rendering.spec.ts` 7 项通过，包括真实图片解码、键盘暂停/恢复、减少动态效果时静止和原图表排版回归。`pnpm build` 11 项通过（画廊重新构建，`/` 仍预渲染），`pnpm --filter @company/gallery typecheck` 通过，`pnpm exec vitest run tests/gallery` 57 项通过。

本机 Chromium 158.0.8127.18 检查 1440、1024、820、768、390 和 320 像素宽度，无横向溢出或脚本异常。对照两帧确认金属环透视姿态产生变化，检查标题流光、强制色下的标题静态状态、桌面首屏两张图和手机下半页布局。实际 OIDC 与生产部署不在本次范围。原始架构文档 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。

### 首页图表之后的版式验证

基线 `aa96c3b6`。调整仅限首页两张图表之后。`pnpm build`、`pnpm --filter @company/gallery typecheck`、`pnpm exec vitest run tests/gallery`（57 项）、`pnpm test:browser gallery-rendering.spec.ts`（7 项）通过。用 Chromium 检查 1440、1024、768、390、320 像素宽的正式页面，确认标题未改、图标和文字不重叠、宽屏流程横排及窄屏流程纵排、无横向溢出和页面异常。从手机视口用键盘打开指南和资产库，未执行真实 OIDC 登录。


### 首页滚动动效验证

基线 `8fa6033c`。`pnpm test:browser gallery-rendering.spec.ts --grep 'decorative entrances'` 在旧版因没有图表扫光失败；中间版本在切换系统动效偏好后因重播已触发扫光失败。最终 `pnpm test:browser gallery-rendering.spec.ts` 9 项通过，覆盖桌面图窗、四个流程节点和分层资产插画的一次性触发，继续验证键盘暂停、系统减少动态及回滚不重播，并新增 390 像素逐节点入场检查。Chromium 禁用脚本时实查标题、两张原图和公司组件入口仍可见。用本机 Chromium 抽查四段动效起始、播放中和结束帧，无页面异常。

`pnpm build` 11 项通过（画廊实际重建且 `/` 保持预渲染），`pnpm --filter @company/gallery typecheck`、`pnpm exec vitest run tests/gallery`（57 项）、`pnpm verify:docs`、`pnpm verify:release` 和 `git diff --check` 通过。此验证仅覆盖 Chromium 及本机画廊，未执行真实 OIDC、部署或其他浏览器验收。原始架构文档未改。

### 首页光轨与图表亮流验证

基线 `99934101`。扩充后的 `pnpm test:browser gallery-rendering.spec.ts --grep 'homepage motion|decorative entrances'` 在旧版因缺少光轨元素、曲线亮流动画失败；实现后 `pnpm test:browser gallery-rendering.spec.ts` 9 项通过，包括双轨实际旋转、键盘暂停与恢复、减少动态时停止、首次图窗与八根柱体激活、四步流程光脉冲，以及既有不重播和手机逐步入场回归。

`pnpm build` 11 项通过（画廊实际重建，`/` 保持预渲染），`pnpm --filter @company/gallery typecheck` 与 `pnpm exec vitest run tests/gallery`（57 项）通过。本机 Chromium 检查 320、390、768、1024、1440 像素宽度，无横向溢出或页面异常；禁用脚本且启用减少动态时，标题与公司组件链接正常，光轨静止。抽查本机生成的四段动效共 76 帧及手机截图，原标题、曲线形状、柱体高低与示意数据未改。

本轮继续属于尚未发布的画廊 0.1.8 / 平台 0.2.24 同一首页设计周期，按发布规则合并升版，更新该节 CHANGELOG。未执行真实 OIDC、生产部署及其他浏览器验收。原始架构文档 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。

收口检查：`pnpm verify:docs`、`pnpm verify:release` 与 `git diff --check` 通过。

### 2026-12-01 首页下半页产品叙事升级验证

基线 `cf32374b`；本轮工作区同时包含并行客户端已完成的画廊目录、详情与公司组件页面提交 `2aae82b9`，本记录只描述首页改动及其回归结果。首页保留原标题、钛金属环和两张原始图表，图表后新增双框架共享核心光路、可切换 Vue / React 接入代码、目录预览示意、独立检查信息、精确版本场景、四步流程微型场景与团队资产星图；按用户要求删除首页暂停控件。

- RED：在旧实现上先运行首页设计测试，暂停控件与新版产品展示断言按预期失败。GREEN：完成 `HomeSections`、`FrameworkDemo`、`ProductArtwork` 及局部样式，框架标签支持鼠标和 ArrowLeft / ArrowRight / Home / End 键盘操作；无脚本时保留默认 Vue 示例和全部章节内容。
- `pnpm build`：11 个 workspace build 任务通过，画廊 `/`、`/guide`、`/sitemap.xml` 完成实际生产构建。由于共享 `.next` 目录曾被缓存专项构建以 `5183` 环境覆盖，最终在显式设置 `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:5173` 后重新构建并运行浏览器回归，避免放宽 sitemap 断言。
- `pnpm --filter @company/gallery typecheck`：通过；`pnpm exec vitest run tests/gallery`：8 个文件、62 项通过；`pnpm test:browser gallery-rendering.spec.ts`：10 项通过。浏览器回归覆盖入口跳转、旧后台路径 404、sitemap、双框架 tab 鼠标/键盘切换、钛环与光路实际运动、目录展开和流程入场、减少动态效果、320px 宽度以及手机逐节点装饰。
- 本机 Chromium 实测 320、390、768、1024、1440 像素宽度；确认页面无横向溢出、无 pageerror，禁用脚本仍可读，`prefers-reduced-motion: reduce` 下动效静止。抽样比较动效帧确认核心位移和右侧光信号实际变化，不依赖只添加 class。视觉产物保存在 `C:/Users/10208/.codex/visualizations/2026/11/30/01a22ca1-0ca2-79b2-8e10-f216782ec16d`，已查看桌面、手机和产品展区截图。
- `pnpm verify:docs`、`pnpm verify:release`、`pnpm verify:workspace` 与 `git diff --check` 收口通过；原始架构文档 SHA-256 仍为 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。本轮未执行真实 OIDC、生产部署或服务端组件构建；未修改契约、依赖和已发布版本，属于平台 `0.2.24` / 画廊 `0.1.8` 同一未发布设计周期。


### 2026-12-01 SiteHeader 切换路由尺寸修复

基线 37d8dd29，分支 fix/site-header-layout-stability。修复前实测：1440px 下首页 Logo 为 28px，目录为 26px，导航链接高度约 25.59px / 37.59px；390px 下顶栏高度为 102.390625px / 100.453125px，左右留白分别为 24px / 21.671875px。根因是 IntroFrame 与 SiteHeader 各自维护不同的导航结构和样式；未发现页面 CSS 覆盖 SiteHeader 的证据。

本次使首页、指南、公开目录和公司组件共用 SiteHeader，将其样式、响应式与系统偏好兜底移至 SiteHeader.module.css，显式固定导航字体继承口径，并删除原两套全局导航样式。首页／指南同步采用已有吸顶导航；指南目录与章节锚点预留相应空间。

- RED：新增 tests/browser/gallery-subpages.spec.ts 的 shared header 用例后，使用系统临时目录中的 Playwright 配置连接既有 5173 开发服务，执行 pnpm exec playwright test --config <系统临时配置> --grep "shared header.*390px"，在首页切至 /components 时按预期因几何差异失败。该临时配置不属于产品或新增脚本入口。
- GREEN：同一回归在 1440、768、560、390、320px 均通过；覆盖首页 → 目录 → 指南 → 公司组件 → 目录 → 首页及历史前进／后退，逐项比较顶栏、Logo、所有链接的实际坐标、尺寸与字体，并验证当前页高亮及无横向溢出。
- pnpm build：11 个任务通过；画廊、管理端及 CLI 实际重新构建，其余 8 项命中既有本地缓存，未将缓存结果作为本次顶栏的行为证据。
- pnpm --filter @company/gallery typecheck：独立执行通过。pnpm exec vitest run tests/gallery：8 个文件、62 项通过。
- pnpm test:browser gallery-subpages.spec.ts gallery-rendering.spec.ts：正式构建后释放 5173–5177 端口，17 项通过，包括五种宽度的顶栏回归及既有首页、指南、目录和公司详情回归。独立只读代码审查未发现可操作问题。
- 本机生产页面补充检查：1440、390、320px 指南锚点标题顶部约 128px，高于导航底部的 81px / 100.45px；无横向溢出或 pageerror。禁用 JavaScript 后导航可见。已查看桌面首页与 320px 指南实际截图，临时截图存于被忽略的 test-results/site-header-visual。
- 根 pnpm typecheck：失败。基线已有 tests/gallery/home-design.test.ts 和 subpages-design.test.ts 的无扩展名相对导入触发 TS2835，并导致 sitemap 回调的 TS7031；由 git show HEAD:<路径> 确认这些导入在本轮之前已经存在。本次未修改这些测试或扩展其配置；根类型检查不能声称通过。未运行根 pnpm test 全量服务测试，也未验证真实 OIDC、其他浏览器或线上部署。
- 原始架构文档 SHA-256 仍为 e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723，未修改契约、依赖或已有发布产物。

收口补充：pnpm verify:workspace、pnpm verify:docs、pnpm verify:release 与 git diff --check 均通过；文档检查仅报告既有历史链接提示。

### 2026-12-01 首页动效增强

基线 `6ec8a01f`，分支 `feat/home-motion-choreography`。在现有首页版式上增强首屏／章节错峰、趋势揭示、八柱生长、间歇巡游高光、双框架核心光路和资产浮动。桌面装饰使用原生 CSS 滚动时间线；不支持时为静态构图。未修改 `SiteHeader`、契约、依赖、示意数值或原始架构文档。

- 参考：本机 Playwright 实际访问 Linear、Resend 与 Vercel 官网；等待字体和首屏入场后重新检查 Linear／Resend 的画面及实际 CSS 动画，提取分层呈现、文字错峰、慢速光影的节奏。参考截图在忽略目录 `test-results/motion-references`，未将早期未加载完成的帧当作设计结论。
- RED：使用连接本机 dev 的临时 Playwright 配置运行新增前三项用例；分别因旧入场仅 280ms、无持续趋势光层、滚动时装饰深度不变而失败。GREEN：新增 4 项通过，之后补入入场事件暂停取帧与空动画守卫，避免有限动画已结束造成测试竞态。
- `pnpm build`：11 项成功，8 项使用缓存；画廊、后台与 CLI 实际重建，画廊 `/` 继续静态预渲染。构建前已关闭本机 dev，释放 5173–5177 端口。
- `pnpm --filter @company/gallery typecheck`：实际执行通过。`pnpm exec vitest run tests/gallery`：8 文件、62 项通过。
- `pnpm test:browser home-motion.spec.ts gallery-rendering.spec.ts gallery-subpages.spec.ts`：最终 21 项通过（11.6s）。覆盖真实入场帧、巡游 transform 变化、离屏暂停后动画时间冻结、后台 visibility 事件、动态减少动态偏好与恢复、无脚本 320px、原有一次入场不重播、框架 tab 键盘切换，以及五种宽度的导航／历史回归。后台处理通过模拟 `document.hidden` 并触发 `visibilitychange` 验证，未等同于操作系统切窗测试。
- 本机 Chromium 检查桌面首屏入场及稳定帧、共享核心、目录和团队区画面，以及 390／320px 全页截图；窄屏 `scrollWidth` 分别为 390／320，无新增横向溢出。实际截图留在忽略目录 `test-results/home-motion`；手机浮动位移为桌面一半。
- 根 `pnpm typecheck`：已执行，新增测试的空值类型错误修正后再次执行，现只剩基线 `tests/gallery/home-design.test.ts` 和 `subpages-design.test.ts` 的 NodeNext 无扩展名导入（TS2835）及连带 TS7031；根检查未通过，不计为通过。未运行全量服务测试、真实 OIDC、其他浏览器、真实手机或线上部署。
- `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 与 `git diff --check` 已执行；文档检查仅报告既有历史链接提示。原始架构文档 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。
- 独立只读审查未发现 Critical／Important／Minor 问题；原生滚动时间线按滚动进度运行，减少动态时禁用；恢复正常偏好不重播入场。审查方未独立运行浏览器或检查截图，上述运行证据均来自主代理实测。

### 2026-12-01 首页轻量背景动效

基线 `f03a5594`，分支 `feat/home-motion-choreography`。用户确认内容动画已满足要求，本轮只在首屏与双框架章节背后补充低对比光晕。两处装饰分别采用 24／28s 周期、14%–20% 透明度和小幅 transform；第二处透明度另乘 0.55，手机分别乘 0.6／0.35。绘制盒限制在 900px 高以内，渐变遮罩柔化边缘，使用负层级与独立 stacking context 保持在内容后方，不参与布局或点击。复用已有 HomeReveals 的离屏、后台与减少动态处理，不新增 JavaScript 控制器、依赖或此前移除的暂停控件。

- RED：`pnpm exec playwright test --config <系统临时配置> --grep "homepage background"` 连接本机 dev，因 `.home-ambient` 数量为 0 而按预期失败。GREEN：同一用例通过，直接读取伪元素计算样式与真实 CSSAnimation 时间；验证动画持续推进，起点／中点变化及周期闭合，离屏后时间冻结，模拟后台暂停／恢复，减少动态静止，强制色彩隐藏和 390／320px 无溢出。
- `pnpm --filter @company/gallery typecheck`：通过。`pnpm exec vitest run tests/gallery`：8 文件、62 项通过。
- 关闭开发服务并确认 5173–5177 无监听后，设置 `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:5173` 执行 `pnpm build`：11 项成功，其中 8 项缓存；画廊、后台与 CLI 实际重建，首页仍静态预渲染。
- 生产回归首次因测试进程未继承构建时的 `NEXT_PUBLIC_SITE_URL` 而在 sitemap 断言失败；保持同一环境值重跑，未修改或放宽断言。该轮另有既有 `homepage plays decorative entrances once` 用例在减少动态切换后留下 revealed 属性的间歇失败，未定位稳定触发条件；该用例独立连续运行 5 次均通过，没有据此修改内容动画或控制器。最终用相同环境运行 `pnpm test:browser home-motion.spec.ts gallery-rendering.spec.ts gallery-subpages.spec.ts --trace retain-on-failure`：22 项通过（13.0s）。此记录保留间歇失败事实，不声称已修复该潜在问题。
- 主代理使用本机 Chromium 查看桌面首屏光晕峰值、双框架章节及 390／320px 手机画面，补上渐变遮罩消除矩形边缘；手机 scrollWidth 分别为 390／320。截图留在忽略目录 `test-results/home-ambient`，没有提交临时图片。独立只读审查未发现明确缺陷；审查方未取得稳定服务窗口，未独立完成浏览器验收。
- `pnpm typecheck`：实际执行失败，仅剩既有 `tests/gallery/home-design.test.ts`／`subpages-design.test.ts` 无扩展名导入的 TS2835 及连带 TS7031；本轮新用例未新增根类型错误。未执行全量服务测试、真实 OIDC、其他浏览器、真实手机或线上部署；后台检查仍使用模拟 visibility 事件。
- `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 与 `git diff --check` 通过，文档检查只有既有非阻断提示。原始架构文档 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。
- 本轮属于平台 `0.2.26`／画廊 `0.1.10` 同一未发布首页细化周期，按规则合并升版，只补当前版本 CHANGELOG；不重复递增版本、不推送。Modern Web Guidance 检索并完整读取 `motion`，应用“Prefer to animate `opacity` and `transform`”及 no-preference 中启用动效的规则。

### 2026-12-01 目录卡片整卡跳转

基线 `309ac948`，分支 `fix/gallery-card-navigation`。公开目录与公司组件的标题保留原生 Next Link，通过单个 `card-primary-link::after` 覆盖整卡；只提升其他链接和按钮的层级，重试预览图和 Vue／React 详情入口仍独立响应。主链接键盘聚焦时显示整卡描边，公司卡片主入口沿用当前筛选实现。没有添加点击处理器、依赖或改变布局、权限与 API。

- RED：`pnpm exec playwright test --config tests/gallery-resilience.playwright.config.ts --grep 'public cards open details from padding' --max-failures=1`，390px 点击卡片留白后仍停在 `/components`，按预期失败。
- GREEN：`pnpm exec playwright test --config tests/gallery-resilience.playwright.config.ts --output test-results/gallery-card-navigation`，10 项通过（13.4s），由配置实际重建画廊生产产物。覆盖 390／1440px 留白、描述、预览图点击、原生修饰键新标签页、Shift+Tab 聚焦和 Enter、禁用脚本跳转、预览图失败重试与框架切换、320–1440px 无溢出。新标签页测试初次监听 `page.popup` 超时；截图已显示详情新标签页实际打开，改为监听浏览器上下文的 `page` 事件后通过，未为测试更改导航实现。
- 先关闭 `pnpm dev` 并确认 5173–5177 无监听，再设置 `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:5173` 执行 `pnpm build`：11 项成功、8 项缓存，画廊／后台／CLI 实际重建。保持相同环境执行 `pnpm test:browser gallery-library-auth.spec.ts gallery-subpages.spec.ts gallery-rendering.spec.ts --trace retain-on-failure`：25 项通过（15.9s）。公司组件整卡进入真实详情视图；独立 React 链接与 React 筛选后的主入口到达正确实现路径，未登录和撤权隔离回归通过。上述鉴权数据及资源使用本机测试 fixture，不冒充真实 OIDC／线上发布验收。
- `pnpm --filter @company/gallery typecheck` 通过；`pnpm exec vitest run tests/gallery`：8 文件、62 项通过。`pnpm typecheck` 实际执行失败，错误仍仅为 `tests/gallery/home-design.test.ts`／`subpages-design.test.ts` 既有 NodeNext 无扩展名导入的 TS2835 及连带 TS7031，本轮浏览器测试无新增类型错误。
- 主代理检查本机 Chromium 的 1440／390px 目录及整卡键盘焦点截图，卡片尺寸、留白、按钮与整卡描边正常；截图留在忽略目录 `test-results/gallery-card-navigation`。未验证其他浏览器、真实手机、真实登录、全量服务测试或线上部署。
- `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 与 `git diff --check` 通过，文档检查仅有既有非阻断提示。工具链实际为 pnpm 12.18.0、Node v24.6.0；原始架构文档 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。
- 本轮按独立卡片交互修复升级平台至 `0.2.27`、画廊至 `0.1.11`，版本与 CHANGELOG 独立提交；不合并、不推送。Modern Web Guidance 检索并完整读取 `card`，应用“use a native link for navigation”与“keep links and buttons for independent actions as separate native controls”，扩展主链接点击范围且不提升整块内容容器。
- 独立只读审查未发现 Critical／Important／Minor 缺陷，核对覆盖层、缩略图重试层叠、框架目标、焦点描边与测试断言；审查方未独立运行浏览器。文字拖选命中变化作为整卡链接的交互取舍保留，不额外加入复制功能。

### 2026-12-01 中风险问题加固

日期：2026-12-01（Asia/Shanghai）。本记录为新增独立记录，不改写上方历史验收。

基线 `main` `71c1d40f`（根 0.2.28），分支 `fix/medium-risk-hardening`，在独立 worktree `D:/project/zhinexus-fix-medium-risk` 实施，主工作区 tracked 文件未修改。分支 6 个修复提交：

- `716ae1ab`：新增 `tests/gallery/tsconfig.json` 继承画廊配置，根 `tsconfig.json` 排除 `tests/gallery`，根 `typecheck` 追加该配置，修复 `home-design`／`subpages-design` 测试的 TS2835。
- `d9d77d1a`：`sync-contracts.mjs` 缺少契约源文件即非零退出，并删除目标目录中不在清单内的旧副本。
- `f321f4f9`：后台上传、检索、匹配方案、组件精确查询、作业重试与密码登录请求统一设置 `cache: 'no-store'`、`redirect: 'error'`、`referrerPolicy: 'no-referrer'`。
- `6f90c8e5`：`ReleaseTags` 写 registry `latest` 前在持锁会话上复核 `release_tags.generation`，已被新版本取代或会话丢失时不写旧版本。
- `cf38788e`：移除 `server.ts` 内置开发管理员默认密码；未设置 `PLATFORM_DEV_ADMIN_PASSWORD` 时不启用开发管理员登录并告警。
- `f83b07ee`：`verify:workspace` 扫描各成员源码（含 `import type`），相对路径进入其他成员、导入未声明的 `@company/*` 包、契约包使用 `document`／`window` 等浏览器专属全局时失败；`rules/architecture.md` 同步说明。

没有共享契约、Schema、工作区成员或发布协议变化。原架构 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。

#### `t17-matrix/browser.test.ts` 失败归因

| 位置 | 命令 | 结果 |
| --- | --- | --- |
| `main` `71c1d40f` | `pnpm exec vitest run tests/acceptance/t17-matrix/browser.test.ts` | 22 项：8 通过、14 失败，均为 `browserType.launch: Executable doesn't exist at .tools\playwright\chromium_headless_shell-1254\...` |
| 分支 `f83b07ee` | 同上 | 同 14 项失败，报 `T17 固定 Playwright Chromium 浏览器目录不可用`（worktree 的 `.tools/playwright` 是指向主仓库的目录链接，被 `lstat` 符号链接检查拒绝） |
| `main` 与分支 | 设置 `PLAYWRIGHT_BROWSERS_PATH`、`T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH` 为 `%LOCALAPPDATA%\ms-playwright` 后重跑 | 两侧均 22/22 通过 |

结论：主仓库 `.tools/playwright` 为空目录，未安装 Playwright 1.65.0 对应的 `chromium_headless_shell-1254`，属既有本机环境问题；分支未修改 `tests/acceptance/t17-matrix/`，不是本轮改动引入。

#### 工程验证

Windows，全局 pnpm 12.18.0；系统 Node v24.6.0 无法安装当前依赖，命令在 worktree 内以仓库已有 Node v26.13.0 执行。测试前设置上述两个浏览器路径变量，并把 `C:\Windows\System32` 放在 `PATH` 前部使用 Windows 自带 `tar`。日志保留在 worktree 忽略目录 `test-results/medium-risk/`。

| 命令 | 结果 |
| --- | --- |
| `pnpm verify:workspace` | 通过：11 成员、无环、服务依赖图安全 |
| `pnpm verify:docs` | 通过，仅既有非阻断提示 |
| `pnpm verify:release` | 通过：根 0.2.28 与 CHANGELOG 首节一致（升版前） |
| `pnpm build` | 退出 0：11 项成功、8 项缓存 |
| `pnpm exec turbo run build typecheck --force` | 退出 0：22 项成功、0 缓存 |
| `pnpm typecheck` | 退出 0，含根、`tests/admin`、`tests/gallery` 三个 tsc 配置 |
| `pnpm test` 首轮 | 退出 1：`test:t10` 168 项中 2 项失败，Git 自带 GNU `tar` 把 `C:\...` 解析为远程主机（`Cannot connect to C: resolve failed`），与改动无关 |
| `pnpm test`（改用 Windows `tar` 后） | 退出 0：`test:t10` 168 项 161 通过、7 既有跳过、0 失败；根 `vitest run` 205 文件、2910 项中 2908 通过、2 跳过 |

#### 验收边界

- 未运行 `test:browser`（主仓库 5173–5177 端口被用户开发服务占用，未关闭用户进程）、`test:platform` 与真实三存储发布；`ReleaseTags` fencing 只有单元测试覆盖，未在真实 PostgreSQL／Verdaccio 并发下复现。
- 后台请求选项只由客户端单元测试断言，未经真实内网代理 302 验证。
- 未重新打包或安装 juz 分发包，未执行 push、tag 或注册表发布。

## 2026-12-02 组件依赖与兼容

- 复现：公开包 `juz-local-test-react@0.0.1` 的 API 已有两个宿主依赖，页面只列出 React。新增目录和页面断言均先失败，另一个真实外部消费者用例确认 CLI 为已安装 ECharts 的组件生成了空兼容数组。
- `pnpm exec vitest run tests/gallery tests/integration/project-publish.test.ts` 通过 9 个文件、86 项。双框架组件在浏览器中读取冻结包实际使用的 ECharts 版本，逐实现核对报告和 tarball 摘要。普通组件仍可不依赖 ECharts。Windows 首次独立安装用例遇到 `spawn pnpm ENOENT`，将系统全局安装目录内的原生 pnpm 加入进程 PATH 后重跑通过。
- `pnpm exec turbo run build --cache=local:w --output-logs=errors-only` 实际构建 11 个包，0 个缓存命中。`pnpm typecheck` 通过。`pnpm exec playwright test --config <临时配置>` 用 5193 端口启动已构建画廊，运行 `tests/browser/gallery-echarts-compatibility.spec.ts` 的 6 个用例，全部通过。公司组件用例使用鉴权接口 fixtures。
- 本机 Chromium 访问 `/components/juz-local-test#compatibility`，核实 `react 19.3.1`、`react-dom 19.3.1`、React 19.3.1 的原报告以及独立接收记录的空态均可见。构建期间本机 API 的开发监听进程一度中断，已恢复并从该接口复验页面。
- 本次未运行全仓测试套件或真实新包发布。平台已发布资产没有被修改。

## 2026-12-02 组件详情标签切换

- 旧页面选中「用法」时仍并列显示验证状态，并在下方显示兼容信息。先运行 `pnpm exec vitest run tests/gallery/subpages-design.test.ts`，新增的标签语义与默认面板断言失败。修改后 `pnpm exec vitest run tests/gallery` 通过 63 项，`pnpm --filter @company/gallery typecheck` 和 `pnpm --filter @company/gallery build` 通过。
- 使用生产构建在 5193 端口执行 `pnpm exec playwright test --config <临时配置>`。`gallery-subpages`、`gallery-library-auth`、`gallery-echarts-compatibility` 共 21 项通过，覆盖键盘焦点、地址片段、侧栏跳转、刷新、后退、窄屏以及登录后文档和报告访问。
- Chromium 访问本机已有公开组件 `juz-local-test`，验证默认只显示用法、无空 API 标签、侧栏能打开实际依赖、刷新恢复当前标签，End 和浏览器后退均可切换到对应面板。本次验证限于画廊，未执行全仓测试套件。

## 2026-12-02 组件详情用法与 API

- 为公开目录新增发布材料断言后，旧实现返回空属性列表。`pnpm exec vitest run tests/gallery` 最终通过 9 个文件、66 项，覆盖 Vue SFC 和 React JSX 编译、转交必填数据、默认值及无效材料降级。
- `pnpm --filter @company/gallery typecheck`、`pnpm exec tsc -p tests/gallery/tsconfig.json --noEmit` 和 `pnpm --filter @company/gallery build` 通过。
- `pnpm exec playwright test --config tests/browser gallery-subpages.spec.ts gallery-library-auth.spec.ts gallery-echarts-compatibility.spec.ts --workers=2` 在本机 5173 的开发服务上通过 21 项，覆盖公司组件的 Vue 示例、API 表、材料撤权，以及 320px 和 390px 视口。公司组件使用鉴权测试数据。
- 在 Chromium 打开本机已发布的 `juz-local-test-react@0.0.1`，确认示例使用 `Demo`、`"Hello juz"`、`42` 和 `onChange`，复制内容与页面代码一致。API 标签列出 6 个参数及 `change` 的 `{ value: number }` 载荷。
- 本次验收限于画廊，未运行全仓测试套件或发起新组件发布。

## 2026-12-03 画廊登录身份与详情加载反馈

用户于 12 月 2 日要求登录后显示用户名、顶栏登录直接进入登录页面，并为详情组件效果增加加载动画。检查确认顶栏原先链接 `/library`，会话仅暴露内部 subject，详情 iframe 在文档加载前立即可见。本次添加可选 `username` / `displayName`，服务端以已认证 issuer、identitySubject、platform subject 精确匹配托管账号；前端优先显示显示名和用户名。无托管资料仍回退原有 subject。详情沿用当前视觉样式，以原生 progress 与 CSS 加载动画覆盖授权和 iframe 文档加载，再以 180ms 淡入；减少动态效果时关闭动画，未引入依赖或改动冻结材料。

提交为 `75e9ea19`（登录与账号资料）、`fedb746e`（详情加载）；`0fa00c5d` 合入本地主分支时保留并行提交 `c0e777a0` 的匿名探测、失效 Cookie 清理、Bearer 校验和顶栏挂载一次探测。额外覆盖 Bearer 资料持久化与改名，未混入另一任务的 StrictMode 等未提交修改。独立只读审查未发现新增实质问题。`5e7db2fb` 将平台升至 0.2.41、Gallery 0.1.21、API 0.1.18。

实际验证：

- RED：`pnpm exec vitest run tests/gallery/header-session.test.ts tests/contracts/web-session-profile.test.ts` 新增 5 项断言失败；浏览器 3 项新行为失败；真实平台测试 3 项账号资料断言失败。整合时 Bearer 资料断言先失败后修复。
- 整合后 `pnpm exec vitest run tests/gallery tests/contracts tests/unit/session-client.test.ts tests/unit/oidc-session-probe.test.ts`：40 文件、694 项通过。
- `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/local-development.test.ts tests/platform/access-oidc.test.ts tests/platform/gallery-admin-browser-session.test.ts --silent`：3 文件、6 项通过。使用隔离 PostgreSQL、MinIO、签名 OIDC 和真实 HTTP/Chromium；覆盖登录回调、账号显示名、停用、退出、Cookie/来源隔离。原有退出后 401 断言按主分支新匿名探测语义更新为 200 未认证，私有资源权限不变。
- 在独立工作树的 `0fa00c5d` 设置 `TURBO_FORCE=true`，`pnpm build` 实际执行 11 项构建、0 缓存命中；`pnpm typecheck` 全图通过。
- 生产构建以 `pnpm --filter @company/gallery exec next start --hostname 127.0.0.1 --port 5384` 启动，设置 `GALLERY_TEST_ORIGIN=http://127.0.0.1:5384` 后执行 `pnpm exec playwright test -c tests/browser gallery-preview-grants.spec.ts gallery-rendering.spec.ts gallery-library-auth.spec.ts online-code-playground.spec.ts --workers=1 --reporter=line`：35 项通过。覆盖顶栏登录、显示名、刷新保留登录态、退出清除私有内容、延迟授权及 iframe 加载、固定高度、减少动态效果、刷新失败和既有 Vue/React 首次自动运行。
- 真实本机浏览器从顶栏「登录」抵达公司账号登录表单；公开 `juz-local-test-react@0.0.2` 详情和刷新均显示 Hello juz / 42 / [12,24,36]。未代替用户输入真实账号密码；用户真实账号的登录完成后界面未人工复验，已由上述真实接口和浏览器 fixtures 分层覆盖。
- `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release`、`git diff --check` 通过。原始架构 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

未通过与边界：曾运行全仓 `pnpm test`，T10 161 通过、7 跳过；Vitest 的 CLI 自动下载 Chromium 安装用例在 240 秒超时，未得完整聚合结果后中断，因此不声称全仓测试通过。T17 的 14 项失败定位为独立工作树缺少固定浏览器目录；设置 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH` 指向现有本机 Playwright 缓存后，单独复跑 `tests/acceptance/t17-matrix/browser.test.ts` 22 项全部通过。主工作区开发服务验证有两项依赖请求序号的用例受 StrictMode 双执行影响、一次顶栏热更新旧链接，最终本次交付以独立生产构建的 35 项通过为准。iframe load 仅表示文档加载，不证明组件业务异步渲染全部完成。未执行 push、tag、生产部署或组件重新发布。

## 2026-12-03 账号密码登录上线适配

本记录追加于上次登录与加载验收之后。基线 `b41aa8e8`（平台 0.2.42），独立分支 `codex/fix-local-login-deployment`。用户授权实现现有账号密码的上线体验，公司 SSO 留待后续。没有修改公共契约、数据库模型、组件产物或原始架构文件。

### 实现与问题复现

- `555be980`：生产 Compose 向 API / worker 透传 local 身份参数；预检核对同站 HTTPS、issuer、JWKS、audience、客户端、固定回调及 outbound，一致性错误只报告变量名与固定文本。部署子任务测试 RED 为 50 失败 / 26 通过，完成后 76/76 通过。
- `93718552`：画廊公开登录页、首登换密与错误反馈；网页登录授权在检查密码前校验持久化尝试、唯一 attempt Cookie、目标 Origin、nonce、PKCE、当前 generation 及有效期。Admin / CLI 保持内网登录入口；公网精确开放 authorize / discovery / JWKS，token 仅可信服务网络可达。
- 真实 HTTPS 验收先复现生产新库 JWKS 503，定位到签名密钥仅在开发初始化；改为启用 local 身份时初始化。随后复现 callback 401，定位到网络层覆盖 `application/x-www-form-urlencoded` 为 JSON；保留显式 Content-Type 后授权码交换成功。
- Chromium 原生跨源 POST 实测：登录页面的 `no-referrer` 会产生 `Origin: null`；采用 `strict-origin` 保留可校验来源并去掉查询串，授权响应仍为 `no-referrer`。页面动态渲染、禁索引、禁止共享缓存和嵌套框架；不在 URL、入口日志中传密码。
- `08114bfd`：独立升版至平台 0.2.43、Gallery 0.1.23、API 0.1.19，并同步 CHANGELOG。

### 实际验证

Windows，Node v26.13.0、pnpm 12.18.0、Docker 29.8.2。沿用仓库已有工具链和本机 Playwright 缓存，无新增 PowerShell 启动入口。除浏览器安装专项外，浏览器缓存通过 `PLAYWRIGHT_BROWSERS_PATH` 显式指定。命令均在本任务隔离工作树执行。

| 命令 | 结果 |
| --- | --- |
| `pnpm install --frozen-lockfile` | 通过，无依赖和锁文件变更 |
| `pnpm exec vitest run tests/integration/access-network.test.ts tests/unit/admin-login-page.test.ts tests/unit/local-web-authorization.test.ts tests/unit/local-identity.test.ts tests/gallery/login-page.test.ts tests/infra/gallery-admin-ingress.test.ts --reporter=dot --silent` | 6 文件、89 项通过；其中实际 Docker Nginx 入口 15 项，无 Docker 跳过 |
| `pnpm exec vitest run tests/unit/deployment.test.ts tests/unit/production-preflight.test.ts tests/gallery/login-page.test.ts --reporter=dot --silent` | 整合后 3 文件、84 项通过 |
| `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/local-development.test.ts tests/platform/cli-login-methods.test.ts tests/platform/gallery-admin-browser-session.test.ts --reporter=dot --silent` | 3 文件、8 项通过；隔离 PostgreSQL / MinIO、真实 HTTP、CLI 与外部 OIDC 浏览器回归 |
| `pnpm --filter @company/gallery build`；`pnpm exec vitest run --config tests/acceptance/local-login.config.ts --reporter=dot --silent` | 构建时设 `NEXT_PUBLIC_PLATFORM_API_URL=https://api.platform.test:19443`；1 个完整场景通过，使用真实生产 Next、API、PostgreSQL 和 Nginx HTTPS |
| `pnpm exec turbo run build --force` | 11 项成功、0 缓存命中；曾用 `pnpm build --force` 因脚本重复 cache 参数被拒绝，后改用此命令 |
| `pnpm typecheck` | 通过，包含根与 Gallery 测试类型检查 |
| `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release`、`git diff --check` | 通过 |
| `pnpm verify:deployment` | 模板通过，`environmentValidated: false`、`productionAcceptance: false` |
| `pnpm preflight:production` | 未提供目标环境，按预期报告 `exitCode: 2`；不表示生产预检通过 |

HTTPS 场景覆盖登录入口、错密提示、首次换密、回到画廊显示姓名、刷新保持登录、退出后匿名、API host-only Secure HttpOnly Cookie 不出现在 Gallery、登录查询参数和密码不进入 Nginx access log、390px 无横向溢出及无页面异常。主代理检查桌面与移动截图；截图和运行日志仅保存在忽略目录 `test-results/`。初次测试使用隔离端口 19443 / 19473，后续审查补修另加 19444 作为不可信浏览器入口；测试清理自身容器与临时证书，未关闭用户 3000 / 5173–5177 开发服务。

全仓 `pnpm test --reporter=dot --silent` 实际退出 1：T10 161 通过、7 跳过；Vitest 218 文件中 210 通过、7 失败、1 跳过，3,014 项通过、29 失败、3 跳过（676.19 秒）。失败均在未改动的 T16/T17 验收：工作树缺少 `.tools` 固定 Node / pnpm，或未设置 T17 固定浏览器目录；另一次 owned directory 清理拒绝是工具链校验提前失败后的伴随错误。没有修改测试断言。

将主工作区已有 Node v26.13.0 与原生 pnpm 12.18.0 复制到本任务的忽略目录 `.tools`，令本次进程 PATH 优先使用它们，设置 `PLAYWRIGHT_BROWSERS_PATH` 和 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH` 指向同一本机浏览器缓存，再运行：

```powershell
pnpm exec vitest run tests/integration/project-install-isolation.test.ts tests/integration/project-install-toolchain.test.ts tests/acceptance/t17-host/chain-failure.test.ts tests/acceptance/t17-host/chain.test.ts tests/acceptance/t17-host/runner.test.ts tests/acceptance/t17-matrix/browser.test.ts tests/acceptance/t17-matrix/product-executor.test.ts --reporter=dot --silent
```

复跑 7 文件、138 项全部通过（27.66 秒）。因此本轮全量运行的失败项已全部在正确环境复验通过，但没有重新完整运行一次 `pnpm test`，不记作该命令退出 0。原全量测试中的 CLI 新安装 Chromium 用例本轮未失败。原始日志与复跑日志分别保留为 `test-results/local-login-full-test.log`、`test-results/local-login-toolchain-retest.log`。

### 独立审查补修

独立只读审查在初版发现两项问题：P1，公开 `/identity/authorize` 可通过选择 CLI client / JSON Accept 绕过 Web 尝试绑定并进入 CLI 验密、首登改密与发码；P2，默认外部 OIDC 模式若误带 self-managed issuer，Compose 会启用缺少管理凭据的 Keycloak 适配器，旧预检却通过。主代理复核后补失败测试，3 文件出现 8 项预期失败、116 通过，再作以下最小修复：

- 两份 Nginx 在 API server 级按真实来源 ACL 覆盖内部 `X-Platform-Login-Scope`，公网不可信来源固定 `web`；生产 CLI 授权在验密前要求精确 `internal`。缺失、未知及重复合并值均拒绝，开发例外沿用已有 `platform.development`，Web 仍经过全部尝试校验。客户端 Accept / Origin / 转发头不决定此权限；源站仍须只能由受控入口访问。
- 生产模板预检拒绝 keycloak 模式下非空 `PLATFORM_SELF_MANAGED_ISSUER`（包括纯空白）；普通外部 OIDC 使用自身 `PLATFORM_OIDC_*` 配置。新增真实 `environmentOptions()` 回归，在隔离宿主变量后展开 Compose，逐项验证 API / worker 的合法 local 与普通外部 OIDC；未扩大本模板至托管 Keycloak 管理。
- 对上述 6 文件登录/入口测试追加 deployment / production-preflight 重跑：8 文件、179 项通过，含真实 Docker Nginx 的伪造头覆盖以及可信/开发 CLI 首登发码。`pnpm build:services`、Gallery 生产构建与 `pnpm typecheck` 通过。
- HTTPS 验收增强为可信服务入口 19443、不可信浏览器入口 19444、生产 Gallery 19473，保持浏览器可见 API origin 一致。实测携带正确临时密码、新密码、伪造 internal 头与 Admin Origin 的公网 CLI 请求返回 403，数据库口令摘要及 must_change 不变，授权码表仍为 0 行；随后完整网页登录、换密、姓名、刷新与退出通过。最终命令 `pnpm exec vitest run --config tests/acceptance/local-login.config.ts --reporter=dot --silent`：1 项通过，9.10 秒。首次增强运行在测试代理清理阶段超时，已显式释放 APIRequestContext 并关闭 CONNECT 双侧 socket 后复跑；未以超时结果宣称通过。最终日志 `test-results/local-login-review-https-final.log`。

补修独立复审确认 P1/P2 均关闭，无新增阻断；审查者只读核对最终补丁及 HTTPS 日志，未冒充自行重跑测试。补修后真实平台 HTTP / CLI / 外部 OIDC 的同一 3 文件回归再次 8/8 通过（11.81 秒）。最终 `pnpm typecheck`、workspace / docs / release 检查与 `git diff --check` 通过；曾因测试的 CONNECT 入站连接实际为 Duplex 而出现 TS2740，已将资源集合改为两端共用的 Duplex 类型后重跑类型检查通过。

补修提交 `8f31c2b3` 限制生产 CLI 授权并增强真实公网验收，`f1411469` 拦截生产模板不完整身份配置。该分支尚未发布，补修归入同一 0.2.43 发布周期，未再次递增版本。文档最终同步提交与完整提交列表可由分支 Git 历史核对。

### 未覆盖边界

目标预发布服务器、真实域名、证书和网络尚未提供；没有运行远端部署、目标 DNS/TLS 或跨公网/VPN/服务网络验收。上述临时证书验收的浏览器允许测试证书，服务端仍通过指定测试 CA 校验证书；不证明目标证书链可用。数据库中活动 OIDC revision、实际账号迁移、目标环境停用/撤权、告警与恢复演练仍按部署指南逐项验证。公司 SSO 未实施，本次不改变私有资产 ACL 或在线调试的执行边界。

未执行主分支合并、push、tag 或组件重新发布。原始架构 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

## 2026-12-03 浏览器返回后再次登录补修

基线 `c3a83d44`，沿用 `codex/fix-local-login-deployment`。用户报告登录成功后返回，再次登录出现 `UNAUTHENTICATED` JSON。检查时主目录仍为 `b41aa8e8`，本分支尚未合并。没有获取或提交用户真实账号凭据，测试使用隔离账号、数据库和服务。

原因：成功回调消耗一次性 `oidc_attempts`，再次访问会按预期拒绝，但控制器没有浏览器失败回跳。主目录旧表单重提也能到达此失败回调；本分支已有的表单绑定会先把旧表单带回失效页。本次补齐回调层，保持拒绝审计与非 HTML 客户端 401；使用 state 与唯一 attempt Cookie 绑定的持久化目标选择固定登录页，不能匹配则回画廊。恢复不消费新尝试、不签发或清除 Cookie、不复活旧授权。

RED：新增 `tests/platform/local-development.test.ts` 的两端回调重访断言后，实际得到 401 而非 303，2 失败 / 2 通过。真实生产 Next + HTTPS Nginx 浏览器测试的“返回旧表单 → 重新登录”已通过，但重访消耗过的 callback 时无法离开错误页，测试在该断言超时（40.00 秒）。随后只修改 API 两个文件恢复浏览器错误导航。

GREEN 实际命令与结果（沿用本工作树 Node v26.13.0 / pnpm 12.18.0 和本机 Playwright 缓存）：

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter @company/platform-api build` | 实际 Nest 构建通过，无 Turbo 缓存 |
| `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/local-development.test.ts tests/platform/cli-login-methods.test.ts tests/platform/gallery-admin-browser-session.test.ts --reporter=dot --silent` | 3 文件、8 项通过，12.08 秒 |
| `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/access-oidc.test.ts tests/platform/access-cookie.test.ts --reporter=dot --silent` | 2 文件、2 项通过，7.76 秒；外部 OIDC、候选登录、Cookie 与撤权回归 |
| `pnpm exec vitest run tests/unit/local-web-authorization.test.ts tests/unit/local-identity.test.ts tests/unit/admin-login-page.test.ts tests/unit/oidc-session-probe.test.ts tests/unit/access-generation.test.ts tests/unit/session-client.test.ts tests/gallery/login-page.test.ts --reporter=dot --silent` | 7 文件、88 项通过，11.19 秒 |
| `pnpm exec vitest run --config tests/acceptance/local-login.config.ts --reporter=dot --silent` | 1 项完整 HTTPS 浏览器验收通过，10.07 秒；沿用同分支未改动的 Gallery 生产构建 |
| `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/local-development.test.ts --reporter=dot --silent` | 增补审计与新尝试保护后 4/4 通过，8.74 秒 |
| `pnpm typecheck`、`pnpm exec tsc -p tsconfig.json --noEmit` | 通过；API 编译与类型检查实际执行，未改动包有 Turbo 命中 |
| `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release`、`git diff --check` | 通过；文档检查的既有历史链接警告不阻断 |

HTTPS Chromium 实际执行返回历史页、重提旧表单、点击重新登录得到新 state、再次成功显示用户名、重复旧回调回失效页、有效会话仍可进入公司组件、退出与刷新。两端真实 HTTP 还覆盖缺失/重复 attempt Cookie、恶意 return 参数、过期、退出后重放、JSON 401、审计事件、新标签尝试不受旧回调影响及再次登录。增补审计断言时曾误用不存在的 `action` 列而失败，按实际表结构改为 `event` 后重跑通过；未因此修改产品逻辑。

本次没有重新运行全仓 `pnpm test` 或全图强制构建；仅声称以上相关验证通过。测试清理自己创建的临时容器、证书、数据库及桶，保留用户开发服务。原始架构摘要仍为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

独立只读审查核对回调恢复、尝试绑定、JSON 401、拒绝审计与测试，未发现本补丁引入的重要问题。审查者运行 `git diff --check`，未冒充重跑测试。Firefox / WebKit 历史恢复、真实多标签并发、数据库故障和目标生产环境未实测；多尝试隔离由真实 HTTP 测试覆盖。

同一未发布的 0.2.43 周期内追加修复，依据 `rules/testing-release.md` 不重复升版；CHANGELOG 增补对应用户行为。未合并主分支、未 push、未远端部署，当前运行主目录不会因本工作树提交自动更新。

## 2026-12-03 登录错误中文反馈与可见性

用户反馈页面未看到账号密码错误提示。本轮开始时主目录已合入 `2a847d79`，此前工作树不存在，主目录干净；因此在主目录继续本轮小型前端修复，未执行额外合并。

复现：独立 Chromium 上，画廊 `/login?...&reason=credentials` 确实有中文提示，但计算样式为普通灰字、透明背景、无内边距；后台直接密码登录收到 `{code:'UNAUTHENTICATED',message:'UNAUTHENTICATED',details:[]}` 时原样显示英文错误码。前端 401 改成固定通用中文，未知错误提供中文兜底；首登换密、停用与服务不可用仍区分。后台错误摘要接受程序化焦点并通过 `aria-describedby` 关联输入，画廊使用边框、背景与明确文字提示。

验证：

- `pnpm exec playwright test -c tests/browser login-feedback.spec.ts --workers=1 --reporter=line`：先 6 项预期失败，再 6/6 通过（3.2 秒）。使用现有本机页面、测试浏览器上下文和桩 HTTP 错误响应，验证 401（含空 details 与不应原样显示的 details）、403、503、500、错误焦点和按钮恢复、画廊错误与过期区分。本命令不启动全套 `test:browser` 服务，不声称真实后台链路验收。
- 另用独立浏览器上下文实测运行中本机 API：画廊从顶栏点击登录，再用不存在的测试用户名和错误密码原生提交，返回 `reason=credentials`，中文提示可见，密码框为空，390px 无横向溢出；后台直接提交同类无效凭据，真实 `/identity/login` 返回 401，中文错误可见、焦点位于提示、用户名保留。未读取用户真实密码或改变账号。画廊移动截图 `test-results/login-feedback-gallery.png` 已人工检查。
- `pnpm exec vitest run tests/admin/login-page.test.ts tests/gallery/login-page.test.ts --reporter=dot --silent`：2 文件、26 项通过。
- `pnpm --filter @company/admin --filter @company/gallery build`、`pnpm --filter @company/admin --filter @company/gallery typecheck`、`pnpm exec tsc -p tsconfig.json --noEmit`：通过，两端直接构建无 Turbo 命中。
- `pnpm verify:workspace`、`pnpm verify:docs`、`git diff --check`：通过，既有文档历史链接提示不阻断。

使用 modern-web-guidance 的 forms / accessibility 指引补充错误说明关联与失败焦点，不新增依赖，不修改登录协议或鉴权。不声称全仓测试、Firefox / WebKit、屏幕阅读器或远端发布验收通过。原始架构摘要保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。本机开发页面已读取新代码；生产仍须按常规部署。

### 生产模式回归与测试审查补充

用户随后明确问题入口为画廊登录页。独立审查发现初版浏览器测试伪造 HTTP localhost 回调，只能在开发模式显示凭据表单；默认 `test:browser` 使用生产 Next，会将该输入判为无效。移除该环境假设：通用浏览器用例验证失效提示样式与重新登录入口；凭据错误的可见性、背景、边框、用户名保留与密码清空改由既有真实 HTTPS 登录验收覆盖，并验证过期提示不误称密码错误。没有放宽生产回调规则。

补充实测（系统 Node v24.6.0 / pnpm 12.18.0，本机 Playwright 缓存）：

- 设置 `NEXT_PUBLIC_PLATFORM_API_URL=https://api.platform.test:19443` 后执行 `pnpm --filter @company/gallery build`，真实构建通过；随后 `pnpm exec vitest run --config tests/acceptance/local-login.config.ts --reporter=dot --silent`：1 项完整生产 Next + HTTPS Nginx + API 浏览器验收通过（12.69 秒），包含新增错误可见性断言、首次换密、返回重试、会话与退出。
- 在独立端口 19573 / 19577 使用两端已有生产构建运行 `next start`，设置 `GALLERY_TEST_ORIGIN` / `ADMIN_TEST_ORIGIN` 指向这两个地址后执行 `pnpm exec playwright test -c tests/browser login-feedback.spec.ts --workers=1 --reporter=line`：6/6 通过（2.3 秒）。这次验证为生产页面；后台错误响应仍为桩，不冒充真实 API 验收，未运行完整默认浏览器套件。
- `pnpm exec vitest run tests/admin/login-page.test.ts tests/gallery/login-page.test.ts --reporter=dot --silent`：再次 2 文件、26 项通过。
- 验收后关闭本次创建的 19573 / 19577 进程；在默认环境重新执行 Gallery 构建恢复本机构建配置，两端 typecheck 与根 `tsc --noEmit` 通过，保留原 3000 / 5173 / 5177 开发服务。

独立复审确认生产测试的 P2 问题已关闭，未发现新增重要问题；复审者只读检查补丁及 `git diff HEAD --check`，上述测试由主代理实际运行。最终 workspace / docs 检查与暂存、未暂存差异格式检查通过。该补修在主目录形成独立修复提交，平台按 PATCH 升至 0.2.44，画廊 0.1.24、后台 0.0.18；未推送或部署远端。

## 2026-12-03 画廊行内错误与已登录返回

基线 `bf23b4dc`，主目录 main 开始时干净。用户要求画廊错误改为原表单小红字；已登录后返回登录页直接进入登录后的页面。此前页面只有服务端表单，没有进入/历史恢复时的会话核验。

实现范围限于画廊：错误移到密码区域之后、提交按钮之前，取消背景与边框，使用 13px 红字并保留 alert / 输入关联。新增登录页会话检查，在首次进入和 `pageshow.persisted` 时直接请求现有 session API；只有新鲜成功响应且符合认证 payload 才以 `location.replace('/library')` 导航，不采用本地历史登录标记或共用客户端的离线回退结果。检查期间隐藏表单，匿名、401、服务异常保留登录入口；请求 5 秒超时，离页及重检时取消旧请求。不修改 contracts、API、Cookie、一次性授权或其他入口。

RED：`pnpm exec playwright test -c tests/browser login-feedback.spec.ts -g gallery --workers=1 --reporter=line --timeout=12000` 实际 4 项预期失败、3 项通过：旧样式仍有色块、有效会话不跳转、恢复事件不重检、未隐藏检查中的表单。`pnpm exec vitest run tests/gallery/login-page.test.ts --reporter=dot --silent` 实际 1 失败 / 8 通过，旧错误提示在 form 外。随后做最小实现。

GREEN（Node v24.6.0 / pnpm 12.18.0，Playwright 使用本机浏览器缓存）：

| 命令 | 实际结果 |
| --- | --- |
| `pnpm exec playwright test -c tests/browser login-feedback.spec.ts --workers=1 --reporter=line --timeout=15000` | 开发页面 12/12 通过，5.5 秒；含现有 5 项后台反馈回归 |
| `pnpm exec vitest run tests/gallery/login-page.test.ts tests/admin/login-page.test.ts --reporter=dot --silent` | 2 文件、27 项通过；验证原生表单、错误位置和输入状态关联 |
| `pnpm --filter @company/gallery build`（临时设置 HTTPS 测试 API origin） | 真实 Next 生产构建通过，无 Turbo 命中 |
| `pnpm exec vitest run --config tests/acceptance/local-login.config.ts --reporter=dot --silent` | 1 项完整真实 HTTPS 登录验收通过，10.52 秒 |
| `pnpm exec playwright test -c tests/browser login-feedback.spec.ts --workers=1 --reporter=line --timeout=15000 --output=test-results/login-feedback-production` | 在独立 19573 / 19577 端口的两端 `next start` 生产页面上 12/12 通过，3.7 秒；通过 `GALLERY_TEST_ORIGIN` / `ADMIN_TEST_ORIGIN` 指向隔离地址 |
| `pnpm --filter @company/gallery typecheck`、根与 `tests/gallery` 的 `tsc --noEmit` | 均通过 |

真实 HTTPS 浏览器实测错密小红字、用户名保留、密码清空、首次换密、登录后返回旧页面、直接重访旧表单/已消费回调均自动进入公司组件；退出后重提旧表单仍拒绝，重新发起后可登录，再退出后直接访问登录页可停留。原账户姓名、Cookie 隔离、日志过滤与公开 CLI 拒绝断言保留。移动截图 `test-results/local-login-inline-error.png` 已检查。

通用浏览器测试的会话/错误响应使用桩，覆盖服务端匿名/401/503覆盖本地旧状态、替换历史记录、检查期间不显示错误和模拟 `pageshow.persisted`；真实 HTTPS 测试实际执行 `goBack`，不声称强制触发了浏览器 BFCache。未实测 Firefox、WebKit、屏幕阅读器或目标远端环境，也未运行全仓套件。关闭仅本轮 19573 / 19577 测试进程后，在默认环境重新构建 Gallery，保留用户原开发服务。

独立静态审查未发现阻断问题，确认新鲜会话响应、固定目标、请求取消与提示关联符合本轮需求；未另写超时、畸形 payload、请求交错完成的直接浏览器用例。最终 `pnpm verify:workspace`、`pnpm verify:docs`、`git diff --check` 通过；原始架构 SHA-256 仍为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。本轮独立修复后平台 PATCH 升至 0.2.45、画廊 0.1.25，其余包不变；未推送或部署远端。
