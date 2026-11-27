# 平台 API 接入

T05 提供身份验证、上传/冻结、发布登记、基线维护和审计。T06 独立 worker 读取 PENDING 作业，固化对象、发布原 tarball、检查可达性并原子登记 Ready。API/worker 不运行 CLI，不构建、安装或执行上传组件，不启动浏览器。

## 配置

通过进程环境注入；不要把真实值写入仓库、日志或请求 URL。

| 变量 | 含义 |
| --- | --- |
| PLATFORM_DATABASE_URL | 专用 PostgreSQL registry 数据库连接串 |
| PLATFORM_S3_ENDPOINT | MinIO/S3 origin；生产用 HTTPS，仅本机允许 HTTP |
| PLATFORM_S3_BUCKET / PLATFORM_S3_REGION | 私有产物 bucket / region（默认 us-east-1） |
| PLATFORM_S3_ACCESS_KEY / PLATFORM_S3_SECRET_KEY | 平台服务写入身份，客户端不持有 |
| PLATFORM_OIDC_ISSUER / PLATFORM_OIDC_AUDIENCE | 精确 issuer / 管理 API audience |
| PLATFORM_OIDC_JWKS_URI | 身份服务的 HTTPS JWKS 地址 |
| PLATFORM_OIDC_WEB_CLIENT_IDS / PLATFORM_OIDC_CLI_CLIENT_IDS | 逗号分隔的可信客户端 ID，两个列表不能重叠 |
| PLATFORM_REGISTRY_ORIGIN / PLATFORM_REGISTRY_TOKEN | worker 专用 Verdaccio origin 与仅服务端持有的发布 token；只对同 origin 发请求，拒绝重定向 |
| PLATFORM_WORKER_JOB_ID | 可选；诊断时将 worker 限制为一个已存在的作业，通常不设置 |
| PLATFORM_GALLERY_ORIGIN | 浏览器画廊的精确 Origin（含端口，不带末尾斜杠）；与管理端来源一起用于精确 CORS/CSRF 校验 |
| PLATFORM_ADMIN_ORIGIN | 内网管理端的精确 Origin；本机默认 `http://127.0.0.1:5177`，生产必须配置 HTTPS 内网来源 |

画廊跨域配置使用 HTTPS。本机开发可显式设置 `http://127.0.0.1:5173`、`http://localhost:<port>` 或 `http://[::1]:<port>`。未配置画廊来源时不开放画廊跨域；管理端本机默认来源为 `http://127.0.0.1:5177`，生产必须显式配置 HTTPS 来源。配置了预览部署时默认采用其中的 platformOrigin，显式画廊 Origin 必须与其一致。预览使用 HTTPS，默认采用独立注册域。可显式启用 `PLATFORM_PREVIEW_MODE=ip-port`，见 [IP 预览部署](../../docs/guides/preview-ip-port.md)。

API 跨域仅允许 GET/POST/OPTIONS、Authorization/Content-Type/Idempotency-Key，并暴露 X-Request-Id；不允许跨域 Cookie 凭证。OPTIONS 不要求 Bearer，实际业务请求仍使用原 OIDC/角色/组件权限校验。MinIO 预签名 PUT 的 CORS 与 ETag 暴露须在存储端独立配置和验证，API 的配置不会替代它。

OIDC 接收 RS256/ES256 access token；验证 issuer、audience、签名、时间与 azp/client_id。角色读取 token 的 roles 数组（reader/publisher/maintainer）；身份服务需配置该 claim 映射。web/cli 来源根据已验证客户端确定。CLI PKCE 与网页登录由客户端实现；当前公司资源未提供，无开发后门。缺 OIDC 时业务请求 401；缺 PostgreSQL 配置时数据库业务请求 503；上传及产物读取等依赖对象存储的请求在缺 MinIO/S3 配置时 503。仅查询 PostgreSQL 元数据的目录请求不需要 MinIO。healthz 仅表示进程存活。

## 初始化和运行

自托管身份下，`GET /v1/auth/oidc/cli` 兼容提供 `passwordLoginEndpoint` 和后台表单 `browserAuthorizationEndpoint`。`POST /identity/login` 接收 `username`、`password`、可选 `new_password` 与 `client_id`；缺省客户端保持 web，精确匹配已注册 CLI client 才签发 CLI 身份，其他值拒绝。密码验证、首次换密、停用及角色/权限检查保持生效。CLI 可选择密码、浏览器 PKCE 或已有 Token，HTTP/HTTPS 均可，HTTP 提示推荐 HTTPS；部署策略和 TLS 证书验证保持。

1. 本地三存储可用根 `pnpm infra:up` 启动。开发环境从根目录运行 `pnpm dev` 会在未显式设置连接串时读取 `.tools/g2-local/credentials.json` 并配置 PostgreSQL；没有显式 S3 变量且 MinIO 凭证齐全时，同时配置本地 MinIO 并初始化私有桶 `zhinexus-local-artifacts`。缺少存储凭证时启动会提示上传不可用；仅有数据库密码不能启用上传。生产环境不读取这些本地存储凭证，显式 S3 配置不会混入本地密钥。新数据库须先执行 `pnpm dev:infra-migrate`。迁移不会随 API 启动自动执行，桶不设为公开。
2. 生产环境构建服务并显式迁移：

```powershell
pnpm build:services
pnpm --filter @company/platform-api migrate
pnpm --filter @company/platform-api start
```

3. 管理员按已验证 OIDC subject 预建 components、component_permissions 和 package_permissions。组件 grant 的 can_publish/can_maintain 分别控制发布/维护，npm 包发布另需 package_permissions；没有默认通配授权。维护者角色不会自动拥有所有组件。授权变更通过受控运维执行。

4. 本地开发在仓库根另开终端运行 `pnpm dev:worker`。它复用本地数据库和私有桶，仅向固定本地 Verdaccio 地址认证取得发布 token；该 token 不写文件，也不注入前端开发任务。首次运行前须已有 `pnpm build:services` 编译产物。

显式部署配置后，在独立进程启动 worker（可运行多个实例，全部共享同一数据库、私有 bucket 和 Verdaccio）：

```powershell
pnpm --filter @company/platform-api worker
```

worker 不需要登录令牌；它只处理 API 已接受的作业。生产中由进程管理器保证重启，SIGTERM/SIGINT 等待当前轮结束；强制终止后默认 60 秒租约到期可接管，每 20 秒续租。诊断 `worker --once` 处理一轮并退出，退出 0 不等于作业 Ready，仍须查询作业状态。worker 不执行迁移，部署须先显式应用 004 及之前的迁移。

## T06 发布与恢复

- 检查点为 FINALIZE_OBJECTS → ENSURE_PACKAGES → REGISTER_ASSETS → CHECK_AVAILABILITY → READY_TX；复用 T05 预登记的包/实现。网络 I/O 不持有数据库行锁，所有状态回写核对租约和 fencing token。
- 最终私有对象位于 `releases/<jobId>/<原相对路径>`，完整映射存于 release_artifacts；条件 PUT 只允许首次写，恢复时核对相同摘要。已接受作业不受原上传会话到期影响。
- npm 先按依赖拓扑发布 core，再发布框架包；使用同一 tarball 的 npm HTTP 协议，不执行 npm 脚本。先写 candidate-<jobId> tag；已有版本必须下载真实字节核对，相同则继续，不同进入 CONFLICT。
- Ready 前核对全部文件、预览入口、包字节和公司依赖；READY_TX 恢复时重新检查。Ready 同事务写包/实现/任务状态、审计、release_outbox 和 release_tags。报告来源、基线确认和索引状态不受 Ready 推断。
- 默认 latest tag 在 Ready 后独立协调，目标选择最高 Ready SemVer（预发布按 SemVer 排序，Ready 不代表正式投产验收）；旧版本晚完成不会下调目标。每包使用 PostgreSQL 会话 advisory lock 串行更新，成功后每 60 秒重检实际值，失败 5 秒后再试。npm 不提供 tag CAS，超时旧请求可能晚到，重检负责恢复，存在短暂不一致窗口；不是严格线性一致。tag 和索引失败不会倒退 Ready；release_outbox 的索引消费者属于后续任务。
- 可恢复错误进入 RETRY_WAIT，默认自动重试 5 次（5/15/45/120/300 秒 ±20% 抖动），耗尽后等待人工 retry；进程连续崩溃同样限制接管次数。人工 retry 重置自动预算，保留 attempt 总计与原检查点。
- 同版本异摘要为 CONFLICT，确定性材料错误为 REJECTED，两者不能用 retry 绕过；修正需新版本/新材料。UPLOAD_INCOMPLETE 表示缺资源/依赖，GET 作业的 missingArtifacts 给出关联材料路径。外部错误正文和凭证不会写入作业错误。
- 精确 npm 版本可能在 Ready 前已经可下载。实测 Verdaccio 7.1.0 在首次包只有 candidate tag 时，读取 metadata/dist-tags 会自动补出 latest（store 的 normalizePackage 逻辑）；平台发布请求仍仅写 candidate，首次包的默认安装同样不能靠 tag 隐藏。目录/推荐须按 Ready 控制；若需注册表层隐藏所有未 Ready 包，需要另立读权限/网关需求。

迁移目录按顺序、事务和摘要检查执行；不得修改已应用 SQL。程序化空库回滚仅用于测试，拒绝任何有业务数据的库。部署前备份数据库，在测试环境演练向前迁移；迁移后应用回退不能假设 schema 自动回退。

## HTTP

写操作、用户态目录和预览授权使用 `Authorization: Bearer <access token>`；T07 公开目录和公开详情允许匿名读取。JSON 请求最大 8 MiB，响应错误结构为 `{code,message,details,requestId}`。角色拒绝 403，他人私有会话/作业返回 404 并记录拒绝审计。

| 接口 | 行为 |
| --- | --- |
| POST /v1/uploads | 返回会话和签名 PUT 地址；大于 10 MiB 返回 5 MiB 分片计划 |
| POST /v1/uploads/:id/refresh | `{manifestDigest}`；重新鉴权，仅原 owner/client/channel、摘要一致且原 TTL 内的 OPEN 会话可续签；返回原对象与 multipart ID 的 createUploadResponse，不延长会话保留期限 |
| POST /v1/uploads/:id/complete | 提交 path/partNumber/etag；单 PUT 不填 parts；逐文件重读校验并冻结 |
| POST /v1/releases | uploadSessionId + manifest，必须带 Idempotency-Key；同主体/客户端/请求重试返回同作业 |
| GET /v1/releases/:id | 私有状态、轮询间隔及可选 baselineCandidates 服务端候选 ID |
| POST /v1/releases/:id/retry | 仅 RETRY_WAIT 且租约已释放的作业进入 PENDING，保留发布检查点 |
| POST /v1/baselines | maintainer + 组件权限；服务端 screenshotId、variant/example/environment、reason、更新时 expectedRevision |
| POST /v1/variant-releases/:id/deprecate | maintainer + 组件权限；仅已有 Ready 版本，必须提供 reason |
| GET /v1/components | 仅公开 Ready 目录；framework/category/query/page/pageSize，默认 1/20，pageSize 最大 100；先过滤再分页，每实现取最高 Ready SemVer |
| GET /v1/variants/:id/releases/:version | 精确版本公开详情；包、API、文档、截图、示例与兼容记录来自同一 variant_release；废弃详情保留标识，不在目录推荐 |
| GET /v1/variants/:id/releases/:version/artifacts?path=... | 仅该实现的 docs/API/截图；文档为 text/plain，禁止执行 HTML；不返回预览文件或 tarball |
| GET /v1/variants/:id/releases/:version/reports | 当前 job/variant 的完整检查记录；manual-upload 无报告时返回空数组；对应 /v1/me/ 路径支持私有访问 |
| GET /v1/variant-releases/:releaseId | 推荐入口：直接使用目录返回的 variantReleaseId；支持 /artifacts?path=... 与 /reports，以及 /v1/me/ 私有路径 |
| GET /v1/me/components | 已登录目录；角色与组件 ACL；不进入 SSR/ISR 共享缓存 |
| GET /v1/me/variants/:id/releases/:version | 已登录精确详情；支持相同的 /artifacts 子路径 |
| POST /v1/preview-grants | `{variantReleaseId}` → `{bootstrapUrl,expiresAt}`；5 分钟一次性授权，详见网关 README |

所有 API 响应 `Cache-Control: no-store`。公开入口即使携带 Bearer 也只返回公开 DTO；私有入口加 `X-Robots-Tag: noindex, nofollow`，还需 B 在页面 SSR/metadata/sitemap 层落实隔离。Ready、reportSource、baselineStatus、indexStatus 四个状态独立；公开 DTO 不包含操作者、上传会话、对象 key 或存储凭证。

迁移 005 增加 `components.category`（默认 uncategorized）、`component_permissions.can_read` 和 `disabled_subjects`；读取私有组件需要 reader/publisher/maintainer 角色及该组件 can_read/can_publish/can_maintain。停用主体会拒绝所有需登录的 API，并立即阻断其预览资源；OIDC 角色撤销需由公司身份同步器同时停用主体/撤销授权，该外部接入仍待验收。

`components.public` 默认 false，上传 manifest 无法自行公开。当前没有审批 UI，可信管理员须在同一事务中维护 public/category/ACL/disabled_subjects 并向 audit_events 写入操作者、目标和理由；撤回公开后新请求即时生效，B 必须同步清理旧 ISR 页面及 sitemap。迁移 006 增加预览授权表，网关配置、最小权限和日志脱敏见 [预览网关接入](../preview-gateway/README.md)。

会话 24 小时，签名 URL 15 分钟。超过 URL 有效期可新建会话重传；目前没有刷新签名 URL 接口。会话绑定 subject/client/channel，complete 重试不会生成另一份已完成材料。冻结副本不接受客户端覆盖，同包同版本不能被另一个作业重新占用。

基线候选服务端 ID 与冻结材料中的客户端截图 ID 分离，原报告和 manifest 保留原字节。旧截图 ID 仅在已授权 variant/example/environment 内唯一时可兼容；歧义 409，应从作业候选映射选择服务端 ID。manual-upload 永远不能升级为自动视觉基线。PENDING/Ready、报告来源、基线确认与索引状态彼此独立。

## 验证与限制

二期文本候选接口为 `POST /v1/search/candidates`。Bearer 主体必须具有 reader/publisher/maintainer 角色；请求 `{query,context,reactDomVersion?}`，响应为公共 `SearchCandidatesResponse`。React DOM 只接受显式精确版本，不从 React 推断；未满足必需 peer 的候选不会返回。`context.requirements` 暂未进行语义理解，响应 gaps 明确提示此限制。

008_search 持久化 `metadata-text-v1` 元数据文本索引，仅包含组件/实现/导出名/包名/分类。运行 `pnpm exec node apps/api/dist/index/search-runner.js` 单独消费发布 outbox；`--once` 消费至多一个作业，设置 `PLATFORM_SEARCH_REBUILD_JOB_ID` 可重建指定作业。索引失败记录为 failed 并可重试，不撤回 Ready。作业同一事务完成全部实现索引；查询最多检查前 50 个文本命中，并在最终批次 SQL 快照重新核验权限、状态和元数据 revision。最后读取完成后发生的撤权无法撤回已发送响应，不宣称跨响应的永久授权。

API 请求/响应禁止缓存且 noindex；用途/视觉分数省略，不将人工截图或 Ready 当作兼容验证。兼容 verified 仅来自服务器接受的精确版本/摘要记录。无上传代码执行、组件构建或服务端浏览器。

`pnpm test:platform` 必须在 Windows 开发机运行：先构建服务及 SDK，使用隔离测试数据库/私有 bucket、真实签名 JWT、真实 HTTP/S3，并调用本地 CLI 生成双框架截图。缺本地存储会失败，不会 skip；不要在 API 容器中运行此命令。

初始限制为单包 50 MiB、单图 10 MiB、8192 像素边长、tar 展开 200 MiB/5000 文件、总材料 500 MiB；属于安全上限，不是已完成的并发容量承诺。失败/过期冻结尝试可能留下未引用对象，后续运维按引用清理，禁止按时间删除已发布资产。

真实公司 OIDC/PKCE/撤权、独立预览域和生产容量尚未验收。T06 本地恢复测试使用真实三存储，完整 SDK 发布使用历史 0.0.2 冻结样本；两类新消费者验证精确注册表安装，未重新执行该历史版本浏览器截图。CLI 当前 Bundle 的 preview HTML 为占位内容，文件可达不会据此宣称 T07 在线预览可用。

合并最新 SDK 后的接入边界：SDK 0.0.3 新增 ./pie，而 CLI 的 Bundle 入口目前仍只生成 line/bar 材料，该输入会被 T05 正确拒绝。正向回归保留实际验证过的 0.0.2 冻结样本；当前 SDK 必须由 B 补齐 pie 的双框架材料后才能完整提交，不允许删除 API 的逐导出覆盖检查。

T07 精确定位补充：同一 variant 换包名后可能存在同号版本。B 应以目录返回的 variantReleaseId 调用 `/v1/variant-releases/:releaseId` 及材料/报告子资源；旧 variantId/version 路径仅在唯一时可用，多条匹配返回 CONFLICT，不随意选择材料。当前 SDK 已到 0.0.4（line/bar/pie/scatter 八实现）；B 仍需同步已合入 T06，并提供该版本完整冻结材料和真实画廊联调证据。

运维补充：会话默认24小时，可通过 PLATFORM_UPLOAD_RETENTION_HOURS 配置；新会话采用新期限，签名URL仍15分钟。独立 PLATFORM_METRICS_TOKEN 保护 /internal/metrics；API/worker输出字段白名单JSON，阶段统计持久化。配置与故障/备份命令见 [operations](../../docs/guides/operations.md)。
