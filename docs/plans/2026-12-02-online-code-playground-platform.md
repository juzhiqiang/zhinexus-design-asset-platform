# 单组件在线示例 P1 · 平台交付

成员 A 维护发布清单、CLI 冻结材料、目录 API 和预览网关。成员 B 维护独立 Gallery 编辑页、编译 Worker 和页面测试。

1. 契约使用 ArtifactRef 的 path、bytes、sha256，编辑文件名为 App.vue 或 App.tsx，源码以 playground/<variantId>/source.txt 登记。源码上限 128 KiB，编译图 JS 与 CSS 总计 512 KiB。
2. CLI 在工作区外消费冻结包，登记独立 runner/<variantId>/ 文件集合。运行时和示例使用同一包版本及 tarball 摘要。
3. Gallery 从精确发布详情读取 channel、variant.codePlayground，在对应 artifacts 路径读取初始源码。以 entry=playground 申请短期 grant。可执行文件经网关按用途分发。
4. Worker 接收 allowedImports，返回 diagnose-result、compile-succeeded 或 compile-error。Runner 接收 run，成功后回复 run-succeeded 及原 requestId。
5. 部署顺序为数据库迁移 019、API 和 Preview Gateway、Gallery。

## 2026-12-02 本地验收

从同一次 CLI 冻结得到三个包、七个组件的十四个框架实现。同一份材料进入隔离的 PostgreSQL、MinIO 和 Verdaccio，发布作业达到 READY。

- `pnpm exec vitest run tests/contracts tests/unit/code-playground.test.ts tests/integration/cli-bundle-tamper-orchestration.test.ts` 共 604 项通过。
- `A10_FROZEN_BUNDLE` 与 `P1_FROZEN_BUNDLE` 指向同一份完整 bundle。运行 `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/preview-ip-port.test.ts tests/platform/preview.test.ts tests/platform/catalog.test.ts tests/platform/preview-browser.test.ts` 共 29 项通过。覆盖私有与公开授权、废弃与撤权、普通预览兼容，以及两个真实折线图在手动运行后由 360px 改为 410px。
- 同一 `P1_FROZEN_BUNDLE` 下运行 `pnpm exec vitest run tests/integration/cli-playground-bundle.test.ts` 通过。两个工作区外消费者各复制一份修改过的 App.vue 或 App.tsx，安装对应冻结 tarball，分别通过类型检查与构建。
- `pnpm build`、`pnpm typecheck`、`pnpm verify:workspace`、`pnpm verify:docs` 均通过。
- 全仓 `pnpm test` 在本机 Node 26.12.1 下的 Vitest 阶段有 2793 项通过、132 项失败、3 项跳过。T17 宿主测试要求仓内 Node 26.13.0。在 803bba43 的独立副本复现了 T16 安装隔离的同一断言失败。将系统原生 pnpm.exe 加到本次进程 PATH 后，独立 CLI 安装发布、工作台冻结和模板三个用例单独复跑通过。其余全仓失败待逐项归因。
- 浏览器测试使用独立消费者编译器和真实网关。Gallery 页面交互由成员 B 验收。正式 OIDC 与生产预览域的部署验收仍开放。

内置 SDK 的七个组件均提供示例。项目 CLI 在工作台示例使用 auto 适配器且 variantId 符合小写存储规则时生成调试材料。自定义宿主使用普通预览。
