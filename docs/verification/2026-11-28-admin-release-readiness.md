# 后台管理上线差距检查

检查日期：2026-11-28。默认目标为公司内网正式上线；公开画廊与独立预览按现有部署边界一并检查。本次只检查、记录，不修改业务代码、不部署、不发布组件。

## 结论与检查基线

**当前不具备正式上线条件。** 后台第一、二批功能与排版整改已有实现和本地验证，但当前主线存在两项已复现的代码问题，身份接入、生产网络、真实发布与运维验收也未收口。页面可打开、版本号递增或局部测试通过均不能替代这些验收。

检查开始于 `feat/admin-function-layout@c3edfeb4`。过程中共享工作区被其他操作切换并合入主线，本记录最终代码结论以 `main@f4e7d2bd91b6aac38ca0c40d9a4995d09c965945` 为准：根版本 `0.2.17`、API `0.1.12`、后台 `0.0.14`。本次未切换分支、合并或覆盖现有修改。

此前成员服务修复提交 `03b1f8b7` 不是当前 HEAD 的祖先，且当前源码仍包含原错误查询。因此不能凭相同版本号或其他分支上的修复记录认定主线已修复；收口时还需核对提交与版本是否对应。

## 正式上线前必须关闭

| 优先级 / 项目 | 当前证据与影响 | 通过条件 |
| --- | --- | --- |
| P1：成员审计查询错误 | `apps/api/src/accounts/service.ts` 的 `auditTrail` 查询 `audit_events.at`；真实数据库仅有 `created_at`，只读执行当前查询返回 PostgreSQL `42703`。成员审计接口会失败。当前初始化审计还以用户名填入目标字段，需同时核对账号 ID 的一致性。 | 将已存在的修复正确纳入发布候选，或以最小修改修复查询与目标 ID；先补失败回归，再用真实 PostgreSQL 验证成员列表、详情和审计，不再因该 SQL 返回服务不可用。 |
| P1：生产预检漏检网页登录依赖 | `infra/compose.production.yaml` 将 `PLATFORM_ACCESS_ADMINISTRATORS`、`PLATFORM_ACCESS_OUTBOUND`、`PLATFORM_ACCESS_INITIAL_OIDC` 设为可空；`scripts/production-preflight.ts` 的必填收集仅覆盖模板 `:?` 参数。按现有测试夹具补齐其要求的变量，预检可返回 `environment: passed`、退出码 0，但同组配置构造出的平台没有 `companyOidc`，真实登录控制器返回 `INFRA_UNAVAILABLE` / 503。 | 按选定身份模式校验启动与网页登录所需配置，缺少配置时明确失败；覆盖上述反例，并用目标环境验证登录、回调、会话与退出。脚本始终保留的 `productionAcceptance: false` 也不能被外部流水线忽略。 |
| P1：身份模式与成员功能未对齐 | 后台提供密码与企业登录；密码入口请求 `/identity/login`，无本地身份服务时返回 503。当前生产模板只注入公司 OIDC，未装配自管身份模式；平台成员服务依赖身份适配器。公司登录成功不等于自管账号可用。Keycloak 备选版本文件仍有待官方核验的空值。 | 明确正式环境使用公司 SSO、本地身份或 Keycloak，并让部署配置与页面入口、成员功能一致。若交付自管成员，需真实验证创建、初始密码、角色、组件及包权限、停用/恢复，以及旧 Web 会话、CLI token 和预览授权的撤销；采用机密客户端或私有 CA 时补齐对应 secret / CA 注入。 |
| P1：目标网络与接入未验收 | 本次 `pnpm infra:check-access` 的 OIDC、预览均为 `unconfigured`，`g2Ready: false`；生产入口仍需替换示例域名、证书和网段。 | 在真实内网/VPN、正式 DNS/TLS 与浏览器中验证后台入口限制、共享 API 主机名与回调、Cookie/CORS/CSRF、逐资产授权、原始端口不可绕过入口，以及预览隔离。内网 API 允许完整身份路由，不能用公网 API 的拒绝规则代替内网部署实测。 |
| P1：真实上传发布回归未闭环 | 上一轮后台浏览器记录最终为 345 通过、2 跳过、2 失败；两项真实上传用例因缺少显式冻结目录 `ZHINEXUS_SDK_BUNDLE_DIR` 停在材料检查，未执行真实三存储链路。本次环境也未提供该目录。 | 使用已冻结、可追溯的同一份 tarball 与摘要，在本地真实消费者完成 Vue / React 各实现截图，再验证上传、worker 推进至 READY、缺图/错框架/摘要错误拒绝、丢失响应后的同幂等键恢复、私有预览与消费者安装。保持已发布版本不可变，不为补验而覆盖或重新打包历史权威产物。 |
| P1：生产交付与运维证据不完整 | 生产模板为 API、worker、预览网关与三存储共六个服务，后台和画廊需独立交付；预检仍列出生产镜像、权限、告警、备份容量与真实试点待验收。`/healthz` 仅报告 bootstrap 存活，不检查依赖可用性。 | 提供不可变 Linux 镜像和正确 API 地址的前端产物，验证迁移、最小权限、重启恢复与回退；依赖探测、日志和告警实际送达；执行受保护的定时备份与隔离恢复，给出目标容量下的 RPO/RTO。全平台正式验收还需真实 Vue、React 业务项目试点。 |

代码入口包括 `apps/api/src/platform.ts`、`apps/api/src/accounts/service.ts`、`apps/api/src/identity/local/controller.ts`、`apps/api/src/access/auth-routes.ts`、`apps/api/src/access/oidc.ts`、`apps/admin/app/login/TokenLoginForm.tsx`、`infra/compose.production.yaml`、`scripts/production-preflight.ts`、`scripts/verify-deployment.ts`。初始化目标字段见 `apps/api/src/identity/local/dev-admin.ts` 与 `infra/scripts/self-managed.ts`。

## 可以后续优化的功能

- 发布任务目前以最近 50 条和任务 ID 查询为主，后续补分页、时间和包名筛选；不应与发布状态正确性混为同一门槛。
- 全局统计、统一审计与治理查询是原整改计划第三批，尚未定义口径与契约，不属于第一、二批漏做。
- 现有成员审计最多 200 条；更长留存、筛选与导出需按公司审计要求确定范围。若公司制度将其列为强制要求，再纳入上线门槛。

以上增强项不代替已确认的 SQL、登录、授权和真实发布问题。

## 本次实际验证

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

## 建议处理顺序与试用范围

1. 固定发布候选提交，收回成员审计遗漏补丁，修复身份配置预检反例，明确正式身份模式并对齐生产配置与后台入口。
2. 配齐目标内网与预览入口，完成真实登录、成员权限、撤权及浏览器隔离验收；提供冻结材料，关闭真实上传与恢复用例。
3. 对同一候选执行规定的工程和浏览器检查，再补齐镜像、迁移、告警、备份恢复与业务试点证据，形成上线验收记录。

若先做内网小范围试用，可限制用户、资产与开放入口，并延后全平台业务试点；已知成员查询错误、实际登录、最小权限、真实发布与备份恢复仍需先通过。

参考：[上线验收指南](../guides/release-acceptance.md)、[基础设施门槛](gates-infra.md)、[画廊与后台部署](../guides/gallery-admin-deployment.md)、[自管账号](../guides/self-managed-accounts.md)。
