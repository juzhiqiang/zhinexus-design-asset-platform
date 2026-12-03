# 生产 local 账号密码登录部署

本说明适用于已包含 Gallery 登录页、登录尝试校验与精确身份入口规则的完整版本。使用平台自有账号密码身份源，继续走 OIDC code + PKCE；公司 SSO 不在本次范围。仅更新 Compose 或通过离线预检不足以证明登录可用，必须同时部署对应 API、Gallery、Admin 和入口配置。

基础拓扑、镜像摘要、存储凭据及内网入口见 [画廊与内网管理端部署](gallery-admin-deployment.md)。生产 Compose 保持六服务拓扑；Gallery、Admin 与 TLS 入口独立部署。身份变量通过共享环境配置同时传给 API 和 worker，预览服务不接收这些变量。

## 域名、Cookie 与登录入口

生产 local 模式要求 Gallery、API、Admin 使用三个不同主机名、同站 HTTPS origin，例如 `gallery.example.com`、`api.example.com`、`admin.example.com`。Origin 不含路径、尾斜杠、凭据或通配符。同站判断使用注册域并包含公共后缀表中的私有后缀；不同 `github.io` 租户不能当作同站。IP 分端口预览模式的既有授权不适用于本次 local 登录部署。

| 入口 | 地址与边界 |
| --- | --- |
| Gallery 登录 | `https://gallery.example.com/login`，公开页面 |
| Admin / CLI 浏览器登录 | `https://admin.example.com/login`，仅公司网络 / VPN |
| Web OIDC 回调 | `https://api.example.com/v1/auth/oidc/callback`，两前端共用 |
| CLI 回调 | 精确登记的 `http://127.0.0.1:43129/callback`，内网 CLI 本机回环 |

登录从 API 的 `/v1/auth/oidc/start?target=gallery` 或 `?target=admin` 开始，服务端保存目标和登录尝试；不要手工拼接授权参数或允许任意返回地址。attempt Cookie 为 host-only、Secure、HttpOnly、`SameSite=Lax`，因此凭据表单到 API 的 POST 需要同站 HTTPS。两前端构建时的 `NEXT_PUBLIC_PLATFORM_API_URL` 必须与部署的 API origin 完全一致。

Gallery 登录页必须保留 `Referrer-Policy: strict-origin`，使浏览器的原生跨源表单 POST 携带可校验的 Origin。不要在登录页设置 `no-referrer`，否则可能生成 `Origin: null` 并被拒绝；授权响应仍使用 `Referrer-Policy: no-referrer`。登录页面和身份响应禁止共享缓存，入口日志不记录查询串、密码、Cookie、Authorization 或授权码。

成功登录后，浏览器返回旧表单、重复回调或登录尝试过期时，页面提示重新开始登录，不展示 API JSON。回调失败仅根据 state 与唯一 attempt Cookie 匹配的持久化目标选择固定登录页；无法匹配时回画廊（未配置画廊则回后台）。此恢复不签发、延长或清除会话，也不修改其他标签页的新尝试。非 HTML 客户端仍收到 401，拒绝事件继续审计。上线验收须覆盖返回后重试、退出后旧回调以及两端重新登录。

## 环境变量与一致性

默认 `PLATFORM_IDENTITY_MODE=keycloak`，未设置或空值也使用该默认模式；这不要求外部 OIDC 部署补齐 local 变量。仅当显式选择 `local` 时，预检要求下面六个身份变量都有非空值，即使运行时代码对部分字段存在默认值也必须显式登记。身份模式拼写错误会拒绝。

当前生产模板的托管身份参数仅支持 local。使用普通外部 OIDC 时，只配置 `PLATFORM_OIDC_*` 和接入配置，须留空 `PLATFORM_SELF_MANAGED_ISSUER`；否则预检拒绝。非空的 self-managed issuer 会让运行时启用托管 Keycloak 账号适配器，而当前模板未透传该适配器的管理端地址、客户端和 Secret；不要将它当作外部 OIDC issuer 的别名。其他完整托管 Keycloak 部署的运行时能力不变。

以下仅为无凭据示例；在受控部署环境中替换域名、客户端标识、回调端口和 CIDR。数据库、存储、发布 Token、镜像及 Secret 文件继续按生产模板注入，不写入仓库。

```text
PLATFORM_IDENTITY_MODE=local
PLATFORM_GALLERY_ORIGIN=https://gallery.example.com
PLATFORM_API_ORIGIN=https://api.example.com
PLATFORM_ADMIN_ORIGIN=https://admin.example.com

PLATFORM_SELF_MANAGED_ISSUER=https://api.example.com/identity
PLATFORM_IDENTITY_AUDIENCE=zhinexus-api
PLATFORM_IDENTITY_WEB_CLIENT_ID=zhinexus-web
PLATFORM_IDENTITY_CLI_CLIENT_ID=zhinexus-cli
PLATFORM_IDENTITY_WEB_REDIRECT_URIS=https://api.example.com/v1/auth/oidc/callback
PLATFORM_IDENTITY_CLI_REDIRECT_URIS=http://127.0.0.1:43129/callback

PLATFORM_OIDC_ISSUER=https://api.example.com/identity
PLATFORM_OIDC_AUDIENCE=zhinexus-api
PLATFORM_OIDC_JWKS_URI=https://api.example.com/identity/jwks
PLATFORM_OIDC_WEB_CLIENT_IDS=zhinexus-web
PLATFORM_OIDC_CLI_CLIENT_IDS=zhinexus-cli
PLATFORM_ACCESS_INITIAL_OIDC={"issuer":"https://api.example.com/identity","audience":"zhinexus-api","webClientId":"zhinexus-web","cliClientId":"zhinexus-cli","webRedirectUri":"https://api.example.com/v1/auth/oidc/callback","cliRedirectUri":"http://127.0.0.1:43129/callback","roleClaim":"roles","roleMapping":{"reader":"reader","publisher":"publisher","maintainer":"maintainer"}}
PLATFORM_ACCESS_OUTBOUND=[{"hostname":"api.example.com","port":443,"networks":["10.20.0.0/24"]}]
```

预检交叉核对 local 身份配置、bootstrap Bearer 校验器的 `PLATFORM_OIDC_*` 与 `PLATFORM_ACCESS_INITIAL_OIDC`：

- issuer 必须精确等于 API origin 加 `/identity`，JWKS 必须等于 issuer 加 `/jwks`。
- audience、不同的 Web / CLI client ID 必须一致；local client ID 为 1–64 个字母、数字、点、下划线或短横线，首字符为字母或数字。
- 每个 channel 只登记一个精确回调，并与 initial OIDC 相等；Web 必须回 API 的固定 callback，CLI 必须回 `127.0.0.1` 上端口不低于 1024 的 HTTP 路径。不登记通配符、额外回调、query 或 fragment。
- `PLATFORM_ACCESS_ADMINISTRATORS` 中至少有一个与 local issuer 一致的真实管理员 subject；outbound 必须包含该 API hostname 和 HTTPS 端口的精确规则，CIDR 必须有效且非空。

## 首次管理员与已有账号

沿用 [本地身份初始化](self-managed-accounts.md) 的数据库迁移与首个管理员流程。已有同 issuer 的账号、口令摘要和签名密钥应随数据库保留，不重复 bootstrap、不重置持久卷。开发环境 issuer 与生产 issuer 不同的账号不会自动成为生产身份；离线预检不迁移身份，也不检查数据库中的账号状态。

仅首次空身份目录，在可直连目标数据库的受控运维环境注入与生产一致的 `PLATFORM_SELF_MANAGED_ISSUER`、`PLATFORM_DATABASE_URL`，执行：

```powershell
pnpm infra:self-managed:bootstrap-local
```

该命令会执行迁移、创建首个管理员，临时密码只向操作者输出一次，首次登录必须换密。不要把该输出收集进 CI 日志或验证报告。已有管理员时命令拒绝，不能用它轮换现有口令。不要为生产调用本机试用栈的 `infra:self-managed:up`。

通过受控数据库只读查询取得这个账号的 `managed_accounts.subject`，将其与相同 issuer 登记为 `PLATFORM_ACCESS_ADMINISTRATORS` 的 JSON 数组；不要用用户名、账号 id 或 `platform_subject` 替代 subject。预检仅检查结构和 issuer，不证明管理员真实存在。运行生产迁移和 API 初始化后，还需确认数据库签名密钥可用。

## 分流 DNS、TLS 与入口边界

API / worker 所在网络须把 `api.example.com` 解析到可信服务入口的内部地址，外部浏览器访问相同 HTTPS origin。TLS 的主机名和证书链必须有效；保持证书校验开启，确保所有 API 进程信任证书链。若使用私有 CA，需把 CA 加入实际容器和 Node 的信任配置，且同时覆盖 OIDC discovery、JWKS 和 token 客户端；Compose 本次透传不自动挂载 CA。

`PLATFORM_ACCESS_OUTBOUND` 的 hostname / port 必须与 API origin 对应，CIDR 覆盖内部 DNS 返回的所有地址，范围按实际服务入口收窄。服务端始终经 HTTPS 获取 `/identity/.well-known/openid-configuration`、`/identity/jwks` 并 POST `/identity/token`，不能把 issuer 改成 Docker 服务名、明文 HTTP 或其他内部 origin。离线预检不查询 DNS、不验证 CIDR 实际可达性、不检查证书，也不发送授权请求。

| 路径与方法 | 入口策略 |
| --- | --- |
| `POST /identity/authorize` | 公网精确放行，保留请求体与频率限制、登录尝试 / Cookie / Origin 校验 |
| `GET /identity/.well-known/openid-configuration` | 公网精确放行 |
| `GET /identity/jwks` | 公网精确放行，仅公钥 |
| `POST /identity/token` | 仅可信服务网络放行；公网拒绝 |
| 其他 identity 路径 / 方法 | 默认拒绝，包括 `/identity/login`、`/identity/password`、`GET /identity/authorize` 与子路径变体 |

入口限制依据真实连接来源，不信任客户端提供的转发头。Admin 页面和管理 API 继续只对内网 / VPN 开放；CLI 浏览器登录及 token 交换需在相应可信网络内完成。源站端口不得绕过 TLS 入口直接暴露。公开登录不授予管理权限或全部私有资产权限。

两份入口模板在 API server 级覆盖 `X-Platform-Login-Scope`：公网非可信来源固定为 `web`，经来源 ACL 允许的内部连接为 `internal`。生产 API 的 CLI 授权分支在验密、首登改密和发码之前要求精确 `internal`；Web 分支仍须完整验证登录尝试，标记不能绕过 Cookie / Origin / nonce / PKCE。该标记只是受控入口的内部信息，不能由客户端决定；源站防火墙必须只允许受控入口，其他反向代理若替换模板也须执行相同覆盖策略。API 与两份网关模板须同批部署，否则 CLI 授权会按默认拒绝处理。

## 预检与上线验收

使用固定 Node / pnpm 工具链，先安装冻结依赖，再运行：

```powershell
pnpm install --frozen-lockfile
pnpm verify:deployment
pnpm exec vitest run tests/unit/deployment.test.ts tests/unit/production-preflight.test.ts
pnpm preflight:production --environment
```

`verify:deployment` 先构建服务并检查模板；后续单测加载真实服务编译产物。`--environment` 读取当前进程环境，必须与启动 Compose 所用环境一致。预检不会自动读取 Compose 的私有 env 文件。报告的 `exitCode` 为 `0` 表示离线配置检查通过，`1` 表示配置或模板错误，`2` 表示缺少配置；输出只包含变量名和固定错误文本，不包含环境变量值。单独运行 `pnpm preflight:production` 不读取环境，报告会给出 `exitCode: 2`；pnpm 脚本包装可能把非零进程退出统一为 `1`。需要区分进程退出码的自动化，在构建服务后直接运行 `pnpm exec tsx scripts/verify-deployment.ts --preflight --environment`。

报告的 `productionAcceptance` 始终为 `false`。local 模式保留 `local-identity-login-revocation` 待验收项；默认外部 OIDC 保留 `company-oidc-login-revocation`。已有激活的数据库 OIDC revision 可能覆盖 initial OIDC，部署方必须在内网接入管理中核对活动配置，预检不能证明其与新环境一致。

上线前从真实公网、VPN 和服务网络分别验收：Gallery 登录和错密重试、首次改密、刷新与退出；Admin / CLI 登录边界；账号停用与权限撤回；API 分流 DNS / TLS 以及 discovery / JWKS / token 可达性；公网 token、其他 identity 路径、管理 API 和源站直连拒绝；预览隔离与资产授权。按实际测试另存记录。本说明和离线测试均不声称已部署到目标生产服务器。
