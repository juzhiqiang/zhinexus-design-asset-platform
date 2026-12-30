# Zhinexus 组件资产平台

Zhinexus 是企业级图表与组件资产平台，用于集中管理、隔离预览、版本发布与工程接入 Vue / React 组件资产。系统由三部分协同构成：

- **公开画廊（`apps/gallery`）**：面向使用者的品牌首页、使用指南、公开组件目录（`/components`）与登录后按权限访问的公司组件（`/library`）。
- **内网后台与平台服务（`apps/admin`、`apps/api`、`apps/preview-gateway`）**：仅限内网/VPN 访问的发布、任务、分类、成员与接入配置控制台，以及目录 API 与只读静态预览网关。
- **本地 CLI 与工作台（`packages/component-cli`）**：运行在开发者电脑上的 `juz` / `component` 工具，负责组件初始化、本地热更新调试、构建、打包冻结、Playwright 自动截图、发布与本地工程接入（含 MCP）。

在线示例 P1 由 CLI 从同一份冻结包生成源码和 Runner。带调试材料的 Ready 版本在详情页「复制安装命令」下显示「在线调试」，点击另开编辑页。首次打开会在沙箱就绪后自动运行一次默认示例，后续编辑须点击「运行」才更新预览。缺少材料的旧版本隐藏入口，需要用新版 CLI 生成材料并发布新版本。接入接口与本地发布验收见[平台交付说明](docs/plans/2026-12-02-online-code-playground-platform.md)。

画廊顶部「登录」直接进入公司账号登录流程；登录后显示账号名称，展开可查看用户名与角色、进入公司组件或退出。组件详情的「组件效果」在申请授权及 iframe 加载期间显示加载动画，随后淡入预览；系统开启减少动态效果时不播放动画。

账号密码模式的画廊登录使用画廊自己的 `/login`，预发布与正式部署均走 HTTPS、固定 API 回调和会话 Cookie；后台登录仍在内网。公网模板只开放必要身份接口，生产配置与验收方法见[双入口部署](docs/guides/gallery-admin-deployment.md)与[登录上线计划](docs/plans/2026-12-03-local-login-deployment.md)。公司统一登录可后续通过现有 OIDC 接入，当前不自动迁移或合并账号。

登录后返回登录页或重复访问登录回调时，画廊会重新核验当前会话；仍有效则直接进入公司组件页。会话已失效时显示登录入口或重新登录提示；旧授权不会再次生效。

画廊账号密码错误在原表单密码区域下方显示小红字，保留用户名供修改重试；账号密码错误与登录请求失效分开说明。后台密码登录会显示中文提示并把焦点移到错误提示。

> **核心原则 — 服务端零执行**：所有组件构建、依赖安装、示例运行、自动截图与视觉回归都在开发者本机执行；`apps/api` 与 `apps/preview-gateway` 只校验、存储和分发已冻结的预构建产物。

![Zhinexus 公开画廊首页](docs/assets/readme/gallery-home.png)

---

## 系统架构与目录结构

![Zhinexus 系统总体架构图](docs/assets/readme/architecture.svg)

| 层次 | 技术选型 |
| --- | --- |
| 工程编排 | Monorepo、pnpm workspace（`12.18.0`）、Turborepo |
| 前端应用 | React 19.3.1、Next.js 16.4.6 App Router |
| 后端服务 | NestJS 12（Express 适配器） |
| 组件 SDK | Vue 3.5.45、React 19.3.1、ECharts 6.1.0 |
| 身份体系 | 平台自研身份（可接 Keycloak）或公司 OIDC |
| 存储层 | PostgreSQL、Verdaccio、MinIO |

**依赖边界**：服务端（`apps/api`、`apps/preview-gateway`）的依赖闭包仅允许包含自身与 `@company/contracts`，不引入图表运行时、画廊、CLI 或示例包；公开包为 `@company/charts-core`、`@company/charts-vue`、`@company/charts-react` 与 `@company/component-cli`（CLI 构建产物内联契约校验，公开包运行时不依赖私有包 `@company/contracts`）。

```text
apps/
├── api/                 身份、上传、目录、基线 API 与独立发布 worker
├── gallery/             公开画廊、使用指南、组件目录与公司组件入口
├── admin/               内网发布、任务、分类、成员与接入配置管理端
└── preview-gateway/     短期授权的只读静态预览网关
packages/
├── contracts/           私有运行时契约、错误码与 JSON Schema
├── charts-core/         框架无关图表核心与兼容策略
├── charts-vue/          Vue 3 组件适配
├── charts-react/        React 19 组件适配
└── component-cli/       本地工作台、构建冻结、截图发布与工程接入 CLI
examples/
├── vue/                 Vue 3 工作区示例
└── react/               React 19 工作区示例
infra/                   本地三存储、自管账号栈与接入检查脚本
tests/                   单元、契约、集成、消费者与 Playwright 浏览器测试
docs/                    指南、契约、设计稿、实施计划与验证汇编
design.md                前端界面设计规范
```

> CLI 在工作区内保留内部包名，通过 `pnpm --filter @company/component-cli pack:juz` 生成独立的 `juz-cli` 分发 tarball（可用 `npm install -g <tgz>` 本机测试，正常安装会自动准备截图所需的 Chromium）。

---

## 核心能力与模块展示

### 1. 公开画廊与消费体验（`apps/gallery`）

- **统一组件画廊**：提供首页（`/`）、使用指南（`/guide`）、公开组件（`/components`）与公司组件（`/library`），支持搜索、框架与分类筛选、双框架实现切换、整卡跳转详情、真实截图加载重试及窄屏浏览。设计稿与交互说明见 [前端界面设计规范](design.md) 与 [画廊设计说明](docs/design/gallery.md)。
- **组件用法、API 与依赖兼容**：在详情页复制当前发布版本的 Vue 或 React 渲染示例并查看声明的参数、默认值、事件载荷、运行时依赖、宿主依赖及本地检查与实测记录。
- **隔离沙箱预览**：公开组件支持匿名隔离预览，公司组件需有效会话并按逐组件 ACL 校验；预览通过短期授权（preview grant）在沙箱 `iframe` 中运行。

| 公开组件目录（`/components`） | 组件详情、API 与验证状态（`/components/[slug]`） |
| :---: | :---: |
| ![公开组件目录](docs/design/previews/2026-11-30-gemini-graphite/evcDH.png) | ![组件详情与 API](docs/design/previews/2026-11-30-gemini-graphite/kOAkB.png) |
| **公司组件按 ACL 门控（`/library`）** | **组件查找、接入与提交指南（`/guide`）** |
| ![公司组件门控](docs/design/previews/2026-11-30-gemini-graphite/ul7kG.png) | ![使用指南](docs/design/previews/2026-11-30-gemini-graphite/ac9cy.png) |

### 2. 双框架图表 SDK（`packages/charts-*`）

基于 `@company/charts-core` 提供 **Vue 3.5.45** 与 **React 19.3.1** 对等实现，图表引擎基线为 **ECharts 6.1.0**，首批覆盖 7 类常用业务图表（以下为真实构建产物的 Chromium 验收渲染图）：

| 折线图 `chart.line` | 柱状图 `chart.bar` | 饼图 `chart.pie` | 散点图 `chart.scatter` |
| :---: | :---: | :---: | :---: |
| ![折线图](docs/acceptance/first-batch-assets-2026-11-22/line-vue.png) | ![柱状图](docs/acceptance/first-batch-assets-2026-11-22/bar-vue.png) | ![饼图](docs/acceptance/first-batch-assets-2026-11-22/pie-vue.png) | ![散点图](docs/acceptance/first-batch-assets-2026-11-22/scatter-vue.png) |

| 趋势卡片 `chart.trend-card` | 排行榜 `chart.ranking` | 占比图 `chart.proportion` |
| :---: | :---: | :---: |
| ![趋势卡片](docs/acceptance/first-batch-assets-2026-11-22/trend-card-vue.png) | ![排行榜](docs/acceptance/first-batch-assets-2026-11-22/ranking-vue.png) | ![占比图](docs/acceptance/first-batch-assets-2026-11-22/proportion-vue.png) |

### 3. 内网管理后台（`apps/admin`）

按资产、发布、平台管理与工具组织，覆盖逻辑组件与框架实现独立详情、预构建产物上传与逐实现截图校验、发布任务状态追踪、分类维护、成员与 ACL 权限、接入配置及组件匹配（设计说明见 [管理控制台设计](docs/design/management-api.md)）。

| 资产管理与双框架实现视图（`/assets`） | 预构建产物上传与逐实现截图校验（`/upload`） |
| :---: | :---: |
| ![内网管理后台资产列表](docs/assets/readme/admin-assets.png) | ![内网管理后台上传发布](docs/assets/readme/admin-upload.png) |

### 4. 本地开发工作台、冻结发布与工程接入 / MCP（`packages/component-cli`）

- **本地开发工作台**：`juz create / init / dev / preview` 支持新建或接入已有组件包，提供多包索引、Vue / React 切换、源码热更新、参数与数据调试、示例保存与只读冻结预览，本地开发无需登录。
- **冻结发布与多场景契约**：`juz package / publish` 在本地构建、验证并冻结产物（同一份 tarball SHA-256 贯穿全链路），由独立 worker 协调 PostgreSQL、Verdaccio 与 MinIO；统一的 `api/demo.json` 同时服务框架开发、本地工作台、低代码与按标识接入。
- **精确查询与受控接入**：支持按组件 ID、框架与精确包版本查询及显式设计 ID 装配；`component integrate` 提供本地工程的只读识别、接入计划、受控应用、独立验证、有限修复与回滚；`component mcp serve` 通过 stdio 暴露四个受控 MCP 工具（`apply` / `verify` 须由宿主显式授权）。

![本地工作台、冻结发布链路与工程接入 MCP 流程图](docs/assets/readme/publish-workflow.svg)

---

## 快速开始

### 1. 环境要求

- **Node.js**：`>=24.6.0`（仓库隔离验证基线 `26.13.0`）
- **pnpm**：`12.18.0`（全局直接运行 `pnpm`）
- **Docker**：用于启动本地三存储（PostgreSQL / Verdaccio / MinIO）或自管账号栈

### 2. 启动本地开发环境（Windows PowerShell）

```powershell
pnpm install --frozen-lockfile
pnpm verify:workspace
pnpm infra:up
pnpm dev:infra-migrate

$env:NEXT_PUBLIC_SITE_URL = 'http://127.0.0.1:5173'
$env:NEXT_PUBLIC_PLATFORM_API_URL = 'http://127.0.0.1:3000'
$env:PLATFORM_DEV_ADMIN_PASSWORD = '<设置本地管理员密码>'   # 本地管理员入口必需
pnpm build
pnpm dev
```

- 根 `pnpm dev` 通过 `turbo run dev --concurrency=12` 编排全部 11 个工作区成员；同一工作区只运行一组开发服务，重启前请在原终端按 `Ctrl+C` 等待退出。
- **发布作业联调**：在本地三存储启动后，另开终端运行 `pnpm dev:worker` 独立消费发布作业（获取本地 Verdaccio 写入凭证）。

### 3. 本机服务入口

| 服务 / 入口 | 地址或命令 |
| --- | --- |
| 公开画廊 / 使用指南 / 公司组件 | `http://127.0.0.1:5173` · `/guide` · `/components` · `/library` |
| 内网管理端 | `http://127.0.0.1:5177` |
| Vue / React 示例 | `http://127.0.0.1:5174` · `http://127.0.0.1:5175` |
| API / 预览网关存活检查 | `http://127.0.0.1:3000/healthz` · `http://127.0.0.1:3001/healthz` |
| 本地工作台 / CLI 帮助 | `http://127.0.0.1:1111` · `pnpm component --help` |

### 4. 本地联调注意事项

- **本地管理员账号**：未显式配置 OIDC 且绑定 `127.0.0.1` 的非生产模式下，须显式设置 `PLATFORM_DEV_ADMIN_PASSWORD`（默认用户名 `admin`，可用 `PLATFORM_DEV_ADMIN_USERNAME` 指定）才启用本地管理员登录，代码中无默认密码；首次创建后保留状态且不覆盖已有密码。`PLATFORM_DEV_ADMIN=false` 关闭该入口，生产环境及 `0.0.0.0` 绑定拒绝启用。
- **连接已有本机存储**：可将完整的 `PLATFORM_S3_*` 写入根目录 `.env.local`（Git 已忽略，仅非生产态生效，`PLATFORM_REGISTRY_TOKEN` 仅由 `dev:worker` 加载）；进程显式环境变量优先。切勿以切空桶或重复发布修复预览，排查详见[预览运行环境修复记录](docs/verification/admin-and-gallery-fixes.md#2026-11-30-gallery-preview-runtimemd)。
- **端口占用排查**：若出现 `Port 5175 is already in use`，执行 `Get-NetTCPConnection -State Listen -LocalPort 5175 | Select-Object LocalAddress,LocalPort,OwningProcess` 查找 PID，再用 `Get-Process -Id <PID>` 确认后停止旧进程。

---

## CLI 与本地工作台

在组件项目目录运行以下命令（本地开发无需登录；发布前须分配启用分类并完成身份授权）：

| 命令 | 用途 |
| --- | --- |
| `juz create <目录> --framework react\|vue\|all` | 创建离线可运行的组件项目模板 |
| `juz init` | 接入已有组件包（支持 `--package` 指定子包） |
| `juz dev` | 启动本地交互调试工作台（`127.0.0.1:1111`） |
| `juz preview --bundle-dir <目录>` | 只读预览已冻结发布材料 |
| `juz package` | 本地构建、检查并冻结产物，生成本地 ZIP |
| `juz login` | 账号密码、浏览器授权或 Token 登录 |
| `juz publish` | 构建验证并发布；失败重试复用既有冻结产物 |
| `juz add <组件 ID...> --framework vue\|react` | 预检选中的源码接入；加 `--apply` 安装到项目 |
| `juz add --all --framework vue\|react` | 预检有权访问、最新版本附源码的全部组件；加 `--apply` 安装 |
| `juz add --list --framework vue\|react` | 查看当前账号可访问的组件与源码可用状态 |
| `juz add --release <发布 ID> --framework vue\|react` | 预检详情页中指定发布版本；加 `--apply` 安装 |

源码安装沿用发布版本和目录授权，默认写入 `src/components/zhinexus/<组件 ID>/<框架>/`。不会覆盖用户改动、自动安装依赖或改全局样式。发布方可在每个变体配置 `sourceFiles` 与 `sourceEntry` 明确选出可分发的文件。详细说明见[组件源码接入](docs/plans/2026-12-29-source-install.md)。
| `component integrate inspect\|plan\|apply\|verify\|repair\|rollback` | 本地工程识别、接入计划、受控写入、验证与回滚 |
| `component mcp serve --config <文件>` | 以 stdio 启动受控本地接入 MCP 服务 |

**三种登录方式**：

```powershell
juz login --api-url http://127.0.0.1:3000                     # 交互式选择
juz login --method password --username <账号>                 # 隐藏输入密码（首次提示改密）
juz login --method browser                                    # 浏览器 OIDC 授权（S256 PKCE）
juz login --api-url https://api.example.com --token <token>   # 直接使用已有令牌
```

- **凭证与续签**：登录凭证原子保存至 `~/.zhinexus`（仅存已验证 Token、API 地址与可选私有 CA 快照，不存密码）。自托管 JWT 有效期 2 小时，CLI 在剩余不足 5 分钟时自动续签；外部 OIDC 令牌有效期由其身份源控制。
- **可靠上传与防覆盖**：大于 10 MiB 的材料按 5 MiB 分片上传并记录检查点，支持中断续传；分发打包遇同版本不同摘要时拒绝覆盖。更多参数见 `juz --help-all`，版本见 `juz --version`。

---

## 身份认证与公开 / 内网边界

### 自管账号栈与公司 OIDC

平台支持接入公司现有 OIDC，或使用平台自研身份服务（亦可对接 Keycloak）。自管账号栈使用独立容器与端口（PostgreSQL `25432`、身份服务 HTTPS `29443`），首次启动自动生成随机凭据、本地 CA 与 IP 证书：

```powershell
pnpm infra:self-managed:up                 # 启动栈并生成凭据（本地身份模式自动播种管理员）
pnpm infra:self-managed:bootstrap-local    # 本地身份模式手动播种管理员
pnpm infra:self-managed:credentials        # 查看凭据目录位置
pnpm infra:self-managed:stop               # 停止自管账号栈
```

成员创建、角色与组件/包授权、停用与恢复均在管理端「成员与权限」完成；停用会立即失效已有 Web 会话、CLI Token 与预览授权。详见[自主管理账号栈](docs/guides/self-managed-accounts.md)与[接入设置](docs/guides/access-settings.md)。

### 公开画廊与内网管理端隔离

- 原上传、任务、匹配、成员与接入配置路径（`/upload`、`/jobs/*`、`/match`、`/users`、`/access-settings`）均位于内网管理端，公开画廊对这些路径返回 `404`。
- API 严格校验 `PLATFORM_GALLERY_ORIGIN` 与 `PLATFORM_ADMIN_ORIGIN` 两个精确来源，两端共用同一 API origin 的 host-only 会话 Cookie；公网只暴露目录、登录与预览必需接口，管理接口须由网络层限制仅内网/VPN 可达。
- 正式构建画廊须配置 `NEXT_PUBLIC_SITE_URL` 以生成准确的 sitemap 与 metadata；无独立预览域名时可按 [IP 分端口部署](docs/guides/preview-ip-port.md) 启用同 IPv4 分 HTTPS 端口模式，完整网络隔离与 TLS 要求见 [双入口部署](docs/guides/gallery-admin-deployment.md)。

---

## 常用验证命令

```powershell
pnpm verify:workspace
pnpm verify:docs
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:browser
```

> 运行 `pnpm test:browser` 前须先执行 `pnpm build` 并关闭占用 `5173–5177` 端口的开发服务，且与构建使用相同的 `NEXT_PUBLIC_SITE_URL`。根 `typecheck` 与 `test` 会自动先构建后端服务；`test:platform` 与 `test:browser` 建议顺序执行。

| 命令 | 用途 |
| --- | --- |
| `pnpm verify:workspace` | 校验 11 个工作区成员、依赖闭包、公开/私有包边界与 Turbo 缓存规则 |
| `pnpm verify:docs` | 校验文档死链、操作性路径、索引篇数与规则内版本声明 |
| `pnpm verify:release` | 校验 `CHANGELOG.md`、各包版本一致性及发布提交规范 |
| `pnpm build` / `pnpm typecheck` / `pnpm test` | 执行全量构建、类型检查、单元与 HTTP 集成测试 |
| `pnpm build:services` | 仅构建并类型检查 `apps/api` 与 `apps/preview-gateway`（含 `@company/contracts`） |
| `pnpm test:browser` | 运行 Playwright 浏览器端到端回归（依赖已构建产物） |
| `pnpm test:gallery-cache` | 校验画廊 `NEXT_PUBLIC_SITE_URL` 切换与 sitemap 无残留缓存 |
| `pnpm test:infra` / `pnpm test:platform` | 验证本地三存储读写恢复，以及完整上传/发布/恢复链路（需 Docker） |
| `pnpm rehearse:backup` / `pnpm rehearse:recovery` | 执行备份恢复与发布中断恢复演练 |
| `pnpm preflight:production` | 离线校验部署模板与必填配置项（不等同于生产实测验收） |

> Turbo 本地缓存仅用于仓库内 `build` 与 `typecheck`（画廊与管理端 Next 构建输出不入缓存）；所有测试、外部消费者安装、截图、基线更新与发布作业均严禁进入 Turbo 缓存。

---

## 发布与运行边界

- **服务端零执行**：组件构建、示例运行与自动截图仅在开发者电脑执行；API 与预览网关不构建组件、不执行上传代码、不启动浏览器。
- **产物冻结与摘要一致**：`pnpm pack` 生成 tarball 后即冻结；消费者安装、截图、报告、上传与发布须绑定同一份 SHA-256，产物变化须重新验证。
- **网页手动提交逐实现必检**：网页发布要求每个逻辑组件的每个框架实现至少关联一张匹配框架的有效截图，来源强制标记为 `manual-upload`，严禁伪造 `local-automatic`。
- **已发布版本不可变**：Verdaccio 与 MinIO 已发布产物严禁覆盖或删发；同名同版本不同摘要返回 `CONFLICT` 并失败关闭，跨存储一致性由 PostgreSQL `release_jobs` 持久化状态机协调。
- **状态正交分离**：`Ready` 仅代表包与预览资源可达，与检查报告来源、视觉基线确认状态、检索索引状态相互独立，不得互推。
- **预览隔离与凭证保护**：预览资源仅凭短期授权在沙箱 `iframe` 中运行，严禁获取平台凭证或访问管理 API；SSR 宿主仅承诺安全导入与客户端挂载，不提供服务端图表渲染。

---

## 文档导航

完整分类目录与事实来源速查请直接查看 **[docs/README.md](docs/README.md)**。高频文档入口：

- **上手与开发**：[本地开发与运维准备](docs/guides/quickstart.md) · [juz 本地工作台实操](docs/guides/juz-workbench.md) · [组件多场景接入](docs/guides/component-inputs.md) · [前端界面设计规范](design.md)
- **发布与验收**：[从真实项目发布已有组件](docs/guides/project-publishing.md) · [发布与恢复操作](docs/guides/publishing.md) · [上线验收清单](docs/guides/release-acceptance.md) · [ECharts 升级与回退](docs/guides/echarts-upgrade.md)
- **部署与运维**：[API 说明](apps/api/README.md) · [预览网关说明](apps/preview-gateway/README.md) · [本地基础设施](infra/README.md) · [运维说明](docs/guides/operations.md) · [双入口部署](docs/guides/gallery-admin-deployment.md) · [IP 分端口部署](docs/guides/preview-ip-port.md) · [自管账号栈](docs/guides/self-managed-accounts.md) · [接入设置](docs/guides/access-settings.md)
- **架构、契约与工程接入**：[组件精确查询 API](docs/phases/phase2/component-query-api.md) · [本地接入计划](docs/phases/phase3/integration-plan.md) · [应用与恢复](docs/phases/phase3/local-project-apply.md) · [验证与 MCP](docs/phases/phase3/local-project-verification.md) · [架构规格](component-platform-architecture.md) · [实施评估](component-platform-implementation-assessment.md) · [AI 协作规范](AGENTS.md) · [工程规则](rules/)

## 版本记录

完整版本演进与变更明细见 [CHANGELOG.md](CHANGELOG.md)；已安装的 CLI 版本以 `juz --version` 输出为准。
