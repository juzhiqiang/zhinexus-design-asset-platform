# 2026-11-30 画廊已发布组件的预览运行环境修复

## 基线与复现

基线提交 `0d06190a`，工作区起始干净，修复分支 `fix/gallery-preview-runtime`。使用真实已发布的 `juz-local-test-react@0.0.1`，不改变包、版本、Ready 状态及冻结资源。

- 公开目录与精确发布详情返回 200；默认/空态截图均返回 503 `INFRA_UNAVAILABLE`。
- 预览授权返回 201；网关返回 404，CSP 为 `frame-ancestors 'none'`，未初始化可用预览配置。
- 原发布所用的独立 MinIO（19010）与 Verdaccio（14883）容器在机器重启后停止；旧开发服务仅恢复 PostgreSQL，没有此前临时 shell 中的 S3 参数。`.tools/g2-local/credentials.json` 当前只有数据库凭证，不能代替另一套存储的身份。
- 恢复原容器后，直接读取两张截图及 HTML、JavaScript、playground JSON 共五个原对象，逐一确认大小与登记一致，SHA-256 全部匹配。没有修改或重新生成这些对象。

## 修复范围

在现有 `scripts/dev-environment.ts` 中增加本机配置读取，`scripts/dev.ts` 在数据库与存储初始化之前调用：只在非生产环境读取根目录 `.env.local` 的 `PLATFORM_*` 变量；文件中的发布令牌 `PLATFORM_REGISTRY_TOKEN` 仅由独立 worker 加载，普通开发与迁移入口不加载。现有进程变量优先，任何显式 S3/注册表配置都会阻止补入文件中同组值，避免跨设施混用密钥。不加载 `NODE_OPTIONS` 等无关变量，不新增依赖、公共契约或 PowerShell 入口。

本机连接参数存入被 Git 忽略的 `.env.local`，启动原 MinIO/Verdaccio 容器，为这两个容器和当前本机 PostgreSQL 设置 `unless-stopped` 重启策略，使用普通 `pnpm dev` 重启原开发服务。配置、凭证与容器状态不进入提交。没有把对象桶公开或降低 CSP/iframe 授权要求。

## 已执行验证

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

## 验收边界

本轮实际浏览器验证覆盖用户已发布的 React 原版本与本机公开画廊；没有另发 Vue 包，没有执行生产 DNS/TLS/OIDC 验收，不替代完整 G2、T11/T12 或已发布版本不可变性的全部线上检查。修改的是开发配置恢复，API、网关和画廊包代码及其版本不变；平台整体按兼容修复升 PATCH。

原始架构文件 SHA-256 保持 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`。
