# 账号密码登录上线适配

日期：2026-12-03。基线：`b41aa8e8`（平台 0.2.42）。用户已确认保持开发环境的账号密码体验，后续再接公司统一登录。

## 范围与约束

- 画廊使用自己的 `/login` 页面；后台及 CLI 浏览器登录仍使用内网后台 `/login`。
- 保持现有 OIDC code + PKCE、数据库登录尝试、host-only HttpOnly Cookie 与固定成功回跳。失败回跳根据服务端保存的尝试选择入口，不接受客户端指定返回地址。
- 浏览器账号授权校验登录尝试、Cookie、nonce、PKCE 与入口 Origin；失效尝试要求重新开始。CLI 使用原有精确注册的 loopback 回调。
- 生产 CLI 授权还须由可信网关按连接来源写入内部登录作用域；公网请求不能通过 Accept / Origin 选择 CLI 分支。API 源站只接受受控入口连接，网关覆盖客户端的同名头。
- 公网只放行 `POST /identity/authorize`、`GET /identity/.well-known/openid-configuration` 和 `GET /identity/jwks`；`POST /identity/token` 仅可信服务网络可达。其余 identity 路径继续默认拒绝。
- 生产 local 模式下 Gallery、Admin、API 使用同站 HTTPS 子域，API 的内部 DNS 和可信网络使服务端能经过 HTTPS 获取 discovery/JWKS/token。
- 当前 Compose 的托管身份透传仅支持 local；普通外部 OIDC 不设置 `PLATFORM_SELF_MANAGED_ISSUER`，误带该字段须被预检拒绝，避免启用缺少管理凭据的 Keycloak 适配器。
- 不新增服务，不实现公司 SSO，不改变公共协议，不执行组件代码，不修改原始架构文档。
- 目标预发布服务器未提供；本次交付仓库修改与本机隔离 HTTPS 验收，不声称实际远端部署。

## Task 1：画廊登录和 API 授权

文件：`apps/gallery/app/login/`、`apps/gallery/next.config.ts`、`apps/api/src/access/oidc.ts`、`apps/api/src/identity/local/`、对应测试。

1. RED：画廊 start 必须进入画廊；错误密码重试停留原入口；错误/过期/跨浏览器尝试不得发码；外部 OIDC 和 CLI 保持可用。
2. GREEN：根据既有 `web_target` 路由，新增原生表单，首登换密、错误反馈、失效重启；对登录页禁缓存、禁索引、禁 Referer 泄露。
3. 验证：服务构建、登录单测、真实平台 HTTP 测试、Gallery 类型检查。

## Task 2：公网入口与部署检查

文件：`infra/gateway/gallery-public.conf`、`infra/compose.production.yaml`、`scripts/verify-deployment.ts`、对应部署/入口测试与部署文档。

1. RED：精确路径与方法、体积/频率限制、可信网 token、默认拒绝、伪造转发头、local 配置一致性。
2. GREEN：最小身份接口白名单与 local 环境变量透传；校验 issuer、客户端、回调、audience 与现有 OIDC 配置一致。
3. 验证：部署与预检单测、真实 Docker Nginx HTTPS 测试、模板预检。

## Task 3：验收与交付

1. 使用隔离数据库、临时证书、生产构建 Gallery 与真实 API 验证登录、错密、首次换密、刷新、用户名和退出。
2. 检查公开入口不能到达后台/账号管理/直接密码登录；保留外部 OIDC 回归。
3. 运行 workspace/docs/release 检查、构建/类型检查与相关回归；记录命令和未覆盖边界。
4. 独立审查整条分支，修复重要问题；功能提交与版本/CHANGELOG 分开。无 push、无远端发布。

## 协作与执行记录

- 主代理负责 Task 1、网关与最终 HTTPS 验收；如并行，部署配置/预检在独立 worktree 中完成，禁止修改公共版本与锁文件。
- Task 1 与 Task 2 共用上述固定路径与同站 HTTPS 配置；不新增 contracts 协议。
- Task 1：画廊页面、目标路由、失败返回与尝试绑定已实现，RED → GREEN；单测、真实开发 HTTP、CLI 回归通过。
- Task 2：网关 15 项真实 Docker Nginx 检查通过；生产配置与预检已整合为 `555be980`，合并后部署、预检与登录页 84 项测试通过。模板检查通过，未提供目标环境时生产预检报告 `exitCode: 2`、`productionAcceptance: false`。
- Task 3：本机实现与交付验收完成。生产 Next + 可信/不可信 Nginx + HTTPS + PostgreSQL 完整场景通过，桌面与 390px 移动布局已截图检查；独立审查发现的 P1/P2 已修复并复审关闭。相关 179 项、真实平台 8 项、构建和类型检查通过。全仓初跑的 29 项工具路径失败在补齐环境后逐文件复跑全部通过（7 文件、138 项），未将初跑退出 1 改记为全仓通过。详细命令、结果与未覆盖边界见[验证记录](../verification/admin-and-gallery-fixes.md#2026-12-03-账号密码登录上线适配)。目标服务器部署仍待环境输入。
- `test-driven-development` 技能文件不可用；按本仓库 AGENTS 的 RED → GREEN 流程执行。
- 验收发现并复现两项生产缺陷：启动未初始化签名公钥导致 discovery 后续 JWKS 503；授权码表单被网络层覆盖为 JSON Content-Type 导致 callback 401。均在原职责模块做最小修复，并增加真实 HTTPS 回归。
- 登录页 Referrer-Policy 定为 `strict-origin`：浏览器实测 `no-referrer` 会把原生 POST Origin 置为 null；仅发送 origin 可同时保留来源校验并避免查询参数泄露。

## Review Focus

审查登录尝试与浏览器绑定、失败回跳开放重定向、管理员入口/CLI 边界、外部 OIDC 兼容、网关精确匹配与代理头、配置检查是否真的对应运行时、敏感数据是否进入 URL/缓存/日志、HTTPS 验收是否运行真实 Next/API。

## 2026-12-03 返回后再次登录补修

用户反馈成功登录后返回，再次点击登录出现 `UNAUTHENTICATED` JSON。实际复现：旧授权回调的尝试已消耗，API 正确拒绝，但缺少浏览器失败返回；主目录旧版也没有本分支已实现的旧表单重提保护。

- 最小修改仅在 API 回调错误呈现与固定返回地址选择：HTML 导航失败回 `/login?reason=invalid-request`，继续保留一次性尝试、PKCE、拒绝审计与 JSON 401；不更改有效会话，不自动发起循环重试。
- 先补真实 HTTP 及 HTTPS 浏览器失败测试，再实现恢复。覆盖 Gallery / Admin、过期与重放、重复 Cookie、恶意返回参数、退出后重放、旧回调不破坏新尝试及重新登录。
- 交付仍属于尚未发布的 0.2.43 周期，不重复升版；验证另追加到 `docs/verification/admin-and-gallery-fixes.md`。当前补修不合并或重启主目录服务，不推送、不部署。

## 2026-12-03 登录错误提示补修

用户反馈页面缺少明确错误提示。开始检查时主目录已包含 `2a847d79`，旧任务工作树已移除，继续在干净的主目录处理。浏览器实测画廊已有密码错误文字但无提示样式；后台直接密码登录把 API 的 `message` 或 `details` 原样显示，可能出现 `UNAUTHENTICATED`。

- 后台 401 固定显示“用户名或密码不正确，请重试。”，其他未知失败使用中文兜底，保留首次换密、停用和服务不可用的区别。
- 错误提示与输入框关联，后台失败后焦点移到提示；画廊增加明显背景与边框。登录失效仍提示重新开始，不混同密码错误。
- 仅调整前端反馈，不更改鉴权、接口或登录成功回跳。浏览器回归先失败后通过，静态渲染、构建和类型检查覆盖两端。
- 用户确认画廊入口后，增加真实 HTTPS 生产登录错误样式、用户名保留与密码清空断言；修正通用测试依赖开发 HTTP 回调的问题，生产页面 6 项回归与完整 HTTPS 登录验收通过。具体命令和边界追加到验证记录。

## 2026-12-03 登录页交互调整

用户要求错误留在原登录表单以小红字显示；已登录后返回登录页应直接进入登录后的页面。

- 画廊错误提示移到密码区域之后、提交按钮之前，使用小红字，不显示大面积错误框；保留输入关联、用户名和原生登录流程。
- 进入登录页及浏览器从历史缓存恢复时向现有 session API 核验当前会话。只在服务端确认有效时用 replace 进入固定 `/library`；匿名、退出、过期、校验异常均保留登录入口，不凭本地曾登录标记跳转。检查期间暂不显示表单，避免错误页闪现。
- 先更新失败测试，再最小实现；覆盖匿名与有效会话、接口异常、本地旧缓存、浏览器恢复、历史替换和真实 HTTPS 返回登录页。保持 API 协议、一次性授权、Cookie 与鉴权不变。
- 已实现并完成 RED → GREEN：两端登录页 27 项测试、开发与生产各 12 项浏览器回归、真实 HTTPS 登录与返回/退出验收通过；独立审查无阻断。具体命令、截图和未覆盖边界见本次新增验证记录。
