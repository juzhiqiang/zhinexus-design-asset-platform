# 组件源码接入验收记录

日期：2026-12-30（北京时间）

实现分支：`feat/source-install`。本记录只描述本机代码与冻结材料验证，不代表已推送、部署或发布。

## 结果

- 发布方可按实现声明允许分发的源码文件和入口；CLI 产物将源码清单绑定对应实现及同一冻结 tarball 的 SHA-256。网页人工发布先按原契约校验，再剔除 CLI 专属源码与调试材料。
- CLI 支持指定组件、多选、`--list`、`--all` 和详情对应的精确发布 ID；默认预检，明确 `--apply` 才写入。应用时校验路径、大小写冲突、既存修改和依赖版本，不改 `package.json`、不运行依赖安装，也不覆盖冲突文件。
- API 使用现有目录 ACL 授权每次获取，仅分发 Ready 的 CLI 发布源码；校验实际对象大小和 SHA-256。API 不构建、不导入执行、不运行发布者源码。撤权后后续下载被拒绝；已经下载到本地的副本无法远程收回。
- 公开详情、公司详情和画廊使用指南均记录源码接入入口；根 README、CLI README 与实施计划已同步。
- 未重新打包或发布 SDK。已有的不可变旧版无法补录源码；需要由发布方在新的正式 CLI 发布中登记，用户届时才可获取相应官方实现源码。

## 实际验证

以下命令已在 Windows、Node v26.13.0、pnpm 12.18.0 执行：

| 命令 / 验收 | 结果 |
|---|---|
| `pnpm verify:workspace` | 通过：11 个工作区成员、依赖环和服务依赖边界检查通过。 |
| `pnpm verify:docs` | 通过：现行文档链接、操作性路径与索引校验通过。 |
| `pnpm --filter @company/contracts schemas:generate` | 通过：重新生成契约 JSON Schema。 |
| `pnpm verify:release`（升版前） | 通过：根版本、CHANGELOG、公开包及 Git 升版记录一致。 |
| `pnpm exec turbo run build --force` | 通过：无 Turbo 缓存强制构建工作区包。 |
| `pnpm typecheck` | 通过：15 项 Turbo typecheck/build 任务成功，根及测试类型检查完成。 |
| `pnpm test` | 通过：T10 为 161 通过 / 7 跳过；Vitest 为 222 文件通过、1 跳过，3,081 项通过 / 3 跳过。Windows ZIP 测试用系统 `tar.exe` 验证解包，保留字节与敏感文件排除断言。 |
| `pnpm test:platform` | 通过：51 文件通过、3 跳过，180 项通过 / 4 跳过；真实 PostgreSQL、MinIO、Verdaccio 发布 worker、ACL、撤权及源码目录交付专项通过。 |
| `pnpm exec vitest run tests/integration/project-publish.test.ts` | 通过：23 项通过，涵盖独立 CLI 包安装、显式 React 源码清单随冻结发布及摘要核验。 |
| `pnpm exec vitest run tests/integration/packed-consumer-frameworks.test.ts -t 'fourteen source'` | 通过：Vue、React 共 14 个实现，在仓库外消费者中不安装框架组件包，完成类型检查、生产构建与 Chromium 渲染。 |
| `pnpm exec playwright test --config tests/gallery-resilience.playwright.config.ts` | 通过：11 项；含详情页复制精确发布命令、无源码实现隐藏入口，以及点击进入源码指南。 |
| `pnpm exec playwright test --config tests/playwright.config.ts --grep 'guide|源码|source'` | 通过：1 项；主页到公开目录、指南与授权目录导航。 |
| `pnpm exec playwright test --config tests/playwright.config.ts tests/browser/contracts-runtime.spec.ts` | 通过：浏览器端真实加载 contracts 模块并验证 schema 和摘要；补齐动态模块 fixture 中的 `code-playground` 映射。 |
| `pnpm exec vitest run tests/unit/project-archive.test.ts tests/unit/web-upload-workflow.test.ts tests/unit/source-install.test.ts tests/contracts/source-bundle.test.ts` | 通过：41 项通过。 |

完整 `pnpm test:browser` 也曾执行，结果为 379 项通过、16 项失败。失败集中在既有浏览器测试对当前首页文案、站点地图环境、导航/动画、管理端会话断言及真实上传 UI 文案/状态的预期不一致；不将该次整套浏览器运行记作通过。源码相关的指南、契约模块和公司详情行为已通过独立浏览器验证。完整套件里一次 contracts runtime 失败已由补齐 mock 模块映射修复，并单测复验通过；尚未重跑完整浏览器套件。

双框架外部消费者使用现有已冻结 SDK 材料，未重打包。未在生产 OIDC、生产域名/TLS 或生产存储上执行验收，因而不声明生产部署就绪。
