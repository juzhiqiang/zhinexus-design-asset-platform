# Zhinexus 组件资产平台

Zhinexus 用于集中管理、预览、发布和复用企业图表与组件资产，提供组件画廊、Vue/React 双框架 SDK、本地 CLI，以及发布与静态预览服务。

可编辑 pen.dev 设计稿分为两个独立文件：[管理控制台](docs/design/management-api.md)（六张桌面画板）与 [组件画廊](docs/design/gallery.md)（四张桌面画板及预览，含科技朋克风介绍首页概念稿）。

## 主要功能

- **组件画廊**：浏览和检索组件，查看组件详情、API、检查报告与隔离预览。
- **双框架 SDK**：提供折线图、柱状图、饼图、散点图、趋势卡、排行榜和占比图的 Vue/React 实现。
- **资产发布**：支持 CLI 提交冻结 Bundle，以及网页上传预构建产物和手动截图；由独立 worker 协调包、预览资源与发布状态。
- **本地组件工作台**：`juz create/init/dev/preview/package/publish` 支持新建/接入、多包及 React/Vue 切换、源码热更新、参数/数据/状态调试、保存示例及只读冻结预览，复用外部消费者截图和发布链路；旧开发脚本使用 `juz dev --script`。本地开发无需登录，发布前分配启用分类并检查权限。见 [工作台实操指南](docs/guides/juz-workbench.md) 和 [发布指南](docs/guides/project-publishing.md)。
- **组件查询与装配**：按组件 ID、框架和精确包版本查询，通过显式设计 ID 映射生成装配方案；文本检索用于人工发现候选。
- **本地项目接入**：支持工程识别、接入计划、受控应用与恢复、本地验证、有限修复和 stdio MCP。

网页发布可分别导入冻结产物与截图，交错读取时保留已导入文件。截图按清单中的真实示例和框架实现关联，逐实现缺图或文件摘要不一致仍会阻断提交。

公开组件目录卡片展示对应发布版本与框架的真实截图，优先默认状态；截图详情不可用时保留目录信息。隔离预览要求 API 与预览网关使用同一套数据库、私有产物存储及预览配置；切换本地存储后需将相同环境变量传入新启动的网关，仅 `/healthz` 返回成功不能证明预览资源可读。

CLI 登录运行 `juz login --api-url http://127.0.0.1:3000`，在终端选择账号密码、浏览器授权或 Token；也可用 `--method password --username <账号>`、`--method browser` 或 `--token <token>` 直接选择。密码隐藏输入，首次登录按提示换密，仅保存验证后的 Token 和 API 地址。HTTP/HTTPS 均可，HTTP 会提示建议使用 HTTPS。

自托管身份签发的 JWT 有效期为 2 小时。CLI 在命令和后续平台请求前检查，剩余不足 5 分钟时自动续签并复用新令牌；已保存登录会原子更新，发布上传、状态轮询及重试均适用。完全过期后重新 `juz login`。外部公司 OIDC 令牌的有效期与续签由其身份源控制，平台不会冒签；网页 Cookie 的寿命不超过已验证令牌的剩余有效期。

## 技术架构

| 模块 | 技术 |
| --- | --- |
| 工程组织 | Monorepo、pnpm workspace、Turborepo |
| 平台画廊 | React、Next.js App Router |
| 管理 API 与预览网关 | NestJS、Express |
| 组件 SDK | Vue 3、React 19、ECharts 6 |
| 存储 | PostgreSQL、Verdaccio、MinIO |

## 目录结构

```text
apps/api                 身份、上传、目录、基线 API 与独立发布 worker
apps/gallery             公开画廊与登录后的授权资产目录
apps/admin               内网发布、任务、账号和配置管理端
apps/preview-gateway     短期授权的静态预览网关
packages/contracts       私有运行时契约、错误码与 JSON Schema
packages/charts-core     图表核心与兼容策略
packages/charts-vue      Vue 适配
packages/charts-react    React 适配
packages/component-cli   本地构建、冻结、检查、截图与工程接入工具
examples/vue             Vue 工作区示例
examples/react           React 工作区示例
tests                    单元、集成、消费者与浏览器测试
infra                    本地存储环境与接入检查
docs                     使用、部署、运维与工程文档
```

公开包为 `@company/charts-core`、`@company/charts-vue`、`@company/charts-react` 和 `@company/component-cli`。CLI 内联契约校验，公开包运行时不依赖私有 `@company/contracts`。画廊通过 HTTP 和公共契约访问后端。

CLI 工作区包保持内部名称，通过 `pnpm --filter @company/component-cli pack:juz` 生成独立的 `juz-cli` npm 分发包，可用 `npm install -g <生成的 tgz>` 本地测试；正常安装自动准备截图所需的 Chromium。实际发布到 registry 后才可使用 `npm install -g juz-cli`；当前后台导入本地 ZIP 需先解压。

新建组件按常规框架方式开发：编辑 `src/Demo.tsx` 或 `src/Demo.vue`，运行 `juz dev` 查看热更新；默认消费者桥接归入 `.juz/`，无需写进业务组件。新增参数时维护 API 与示例，发布时再处理分类和冻结验证。详见[日常开发与目录说明](docs/guides/juz-workbench.md#像普通组件一样开发)。

CLI 大于 10 MiB 的材料按 5 MiB 分片上传，逐片保存 ETag；中断后复用原检查点。上传 URL 到期时只续签原会话，原会话 TTL 或身份授权失效则保留冻结材料并明确报错。私有 CA 登录会保存证书快照供后续发布、状态和续签请求使用，仍严格校验证书及主机名。分发打包遇同版本不同摘要时拒绝覆盖，须升级版本后生成新候选。

## 本地开发（Windows x64）

参数 schema/editor 已作为共享基础接入工作台、发布 API 和机器匹配：参数声明集中维护，示例只保存值和状态，低代码编辑器后续建设。参见[组件多场景接入指南](docs/guides/component-inputs.md)。

在仓库根目录直接使用系统安装的 Node `>=24.6.0` 与 pnpm `12.18.0` 执行以下命令：

```powershell
pnpm install --frozen-lockfile
pnpm verify:workspace
pnpm infra:up
pnpm dev:infra-migrate

$env:NEXT_PUBLIC_SITE_URL = 'http://127.0.0.1:5173'
$env:NEXT_PUBLIC_PLATFORM_API_URL = 'http://127.0.0.1:3000'
pnpm build
pnpm dev
```

开发服务使用以下本机入口：

| 入口 | 地址 / 命令 |
| --- | --- |
| 公开画廊 / 授权资产库 | `http://127.0.0.1:5173` / `/library` |
| 内网后台 | `http://127.0.0.1:5177` |
| Vue 示例 | `http://127.0.0.1:5174` |
| React 示例 | `http://127.0.0.1:5175` |
| API 存活检查 | `http://127.0.0.1:3000/healthz` |
| 预览网关存活检查 | `http://127.0.0.1:3001/healthz` |
| CLI 帮助 | `pnpm component --help` |

根 `dev` 通过 `turbo run dev --concurrency=12 --cache=local:rw` 编排 11 个工作区包，先执行上游构建；开发任务不缓存。同一工作区只保留一组开发服务，重新启动前在原终端按 `Ctrl+C` 并等待退出。

未显式配置 OIDC/身份服务时，API 在非生产、绑定 `127.0.0.1` 的本地模式下使用真实 PostgreSQL 账号、成员权限和接入配置服务。首次启动创建 `admin` / `ZhinexusAdmin!2026`（可在首次启动前用 `PLATFORM_DEV_ADMIN_USERNAME` / `PLATFORM_DEV_ADMIN_PASSWORD` 指定），之后密码和账号状态保留，不随重启重置。`PLATFORM_DEV_ADMIN=false` 关闭默认入口；生产及 `0.0.0.0` 绑定拒绝启用该模式。数据库凭证缺失时启动失败，迁移仍需显式运行。HTTP 开发会话使用独立 cookie；部署时仍需 HTTPS/OIDC 配置。

若出现 `Port 5175 is already in use`，表示 React 示例端口已被占用。用 `Get-NetTCPConnection -State Listen -LocalPort 5175 | Select-Object LocalAddress,LocalPort,OwningProcess` 查询 PID，再用 `Get-Process -Id <PID>` 确认进程，在对应终端停止旧服务。其他开发端口同理。排查与实测记录见 git 历史中 2026-11-26 文档精简前的开发启动验证。

本地三存储已启动且 `.tools/g2-local/credentials.json` 凭证齐全时，`pnpm dev` 会为 API 配置 PostgreSQL、MinIO 并初始化私有产物桶。发布联调还需另开终端在仓库根运行 `pnpm dev:worker`，该进程独立取得本地 Verdaccio 发布凭证并处理作业。缺少存储凭证时仍可开发其他功能，但启动会提示上传不可用；须恢复原凭证或显式配置存储。修改启动配置后须重启开发服务；`healthz` 只表示进程存活。

生产与显式部署仍需配置 OIDC、存储和访问权限。配置与启动方式见 [API 接入说明](apps/api/README.md)、[预览网关说明](apps/preview-gateway/README.md) 和 [本地基础设施](infra/README.md)。

正式构建画廊时，`NEXT_PUBLIC_SITE_URL` 应设置为站点公开 origin，用于 sitemap 与 metadata；`NEXT_PUBLIC_PLATFORM_API_URL` 应指向管理 API，API 需允许画廊的精确 Origin。仅使用 IPv4 时，可以为画廊、API 和预览配置不同 HTTPS 端口，见 [IP 分端口部署](docs/guides/preview-ip-port.md)。

画廊原有的 `/upload`、`/jobs/*`、`/match`、`/users`、`/access-settings` 已迁至管理端，同路径在公开画廊返回 404。API 配置 `PLATFORM_GALLERY_ORIGIN` 与 `PLATFORM_ADMIN_ORIGIN` 两个精确来源。两端的 `NEXT_PUBLIC_PLATFORM_API_URL` 指向同一 API origin，维持 host-only 会话 Cookie；公网只开放目录、登录与预览必需接口，管理接口按可信网络来源限制。真实部署需要 VPN/防火墙、TLS 和源站网络隔离，见 [双入口部署](docs/guides/gallery-admin-deployment.md)。

## 常用验证命令

```powershell
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:browser
```

浏览器测试消费构建后的产物，运行前先执行 `build`，并关闭占用 5173–5177 端口的开发服务。构建和浏览器测试使用相同的 `NEXT_PUBLIC_SITE_URL`。根 `typecheck` 与 `test` 会先构建后端服务。

| 命令（仓库根目录） | 用途 |
| --- | --- |
| `pnpm verify:workspace` | 校验 11 个工作区成员、依赖边界与 Turbo 缓存排除规则 |
| `pnpm verify:docs` | 校验文档死链、失效路径、索引篇数与规则里的版本声明 |
| `pnpm verify:release` | 校验 CHANGELOG 与各包版本一致性及 Git tag 策略 |
| `pnpm build` 后接 `pnpm typecheck`、`pnpm test`、`pnpm test:browser` | 依次执行构建、类型检查、单元/HTTP 测试与浏览器测试 |
| `pnpm build:services` | 仅构建 API、预览网关及 contracts |
| `pnpm test:gallery-cache` | 检查画廊站点域名切换与 sitemap |
| `pnpm infra:up` / `pnpm infra:stop` | 启停本地 PostgreSQL、Verdaccio 与 MinIO |
| `pnpm test:infra` | 验证三存储读写、权限与备份恢复 |
| `pnpm test:platform` | 自建隔离三存储，验证上传、发布与恢复；需要 Docker 和本机锁定镜像 |

`build`、`typecheck` 使用本地缓存，画廊和管理端构建输出不进入 Turbo 缓存；测试、消费者安装、截图、发布和基线更新不进入 Turbo 缓存。平台测试与浏览器测试应顺序执行，避免重建产物相互影响。

## 发布与运行边界

- 组件构建、示例运行和自动截图在开发者电脑执行；API 与预览网关只接收和提供预构建产物。
- tarball 打包后冻结，工作区外消费者安装、截图、报告、上传与发布必须绑定同一份产物摘要；产物变化后需重新验证。
- 网页发布要求每个组件的每种框架实现至少关联一张有效手动截图，检查来源标记为 `manual-upload`。
- 已发布的包与预览资源保持不可变，发布冲突及恢复由持久化作业协调。
- `Ready` 仅表示包与预览资源可达，检查来源、视觉基线确认和检索索引状态独立维护。
- 预览通过短期授权在沙箱 iframe 中运行；SSR 宿主仅支持安全导入与客户端挂载。

## 文档导航

- [本地开发与运维准备](docs/guides/quickstart.md)
- [发布与恢复操作](docs/guides/publishing.md)
- [从真实项目发布已有组件](docs/guides/project-publishing.md)与[最终修复验证补录](docs/verification/project-publishing.md#2026-11-24-project-publishing-final-fixmd)
- [运维说明](docs/guides/operations.md)与[上线验收](docs/guides/release-acceptance.md)
- [组件精确查询 API](docs/phases/phase2/component-query-api.md)
- [本地接入计划](docs/phases/phase3/integration-plan.md)、[应用与恢复](docs/phases/phase3/local-project-apply.md)、[验证、有限修复与 MCP](docs/phases/phase3/local-project-verification.md)
- [ECharts 升级与回退](docs/guides/echarts-upgrade.md)
- [架构规格](component-platform-architecture.md)与[实施评估](component-platform-implementation-assessment.md)
- [协作规范](AGENTS.md)与[详细工程规则](rules/)

## 版本记录

版本信息与变更记录见 [CHANGELOG.md](CHANGELOG.md)。
