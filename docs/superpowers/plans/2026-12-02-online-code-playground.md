# 在线示例代码调试 P1 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在组件详情页增加“在线调试”入口，打开独立 Playground 页面，支持 Vue SFC / React TSX 高亮、错误定位和点击运行后更新沙箱预览。

**Architecture:** 组件发布时由 CLI 生成并冻结单文件示例、Runner 文件、模块白名单和依赖闭包摘要；API 只返回已发布版本的调试描述和受控 artifact；Gallery 在浏览器 Worker 中诊断/编译源码，再通过现有 Preview Grant、sandbox iframe 和单一 MessagePort 运行编译后的模块图。服务端不构建、不安装、不导入、不执行用户代码。

**Tech Stack:** Next.js 16 App Router、React 19、CodeMirror 6、浏览器 Web Worker、TypeScript/JSX 编译器、Vue SFC 编译器、NestJS 12、PostgreSQL/MinIO 现有发布与预览链路、Vitest、Playwright。

**Spec:** `docs/superpowers/specs/2026-12-02-online-code-playground-design.md`

## Global Constraints

- P1 只对 `Ready`、`channel: 'cli'`、存在合法 `codePlayground` 的 variant 显示在线调试；`DEPRECATED`、网页手动上传和缺少冻结调试材料的版本继续使用普通预览。
- 用户源码只在 Gallery 页面内存、Gallery 自有 Worker 和 sandbox iframe 之间流转，不上传 API、数据库、MinIO，不在服务端执行。
- 编辑状态与运行状态分离：`draftSource` 只触发诊断，`lastRunSource` 只在点击“运行”且成功挂载后更新。
- 编译失败时保留上一次成功预览；旧 Worker 响应、旧 iframe 响应不得覆盖当前 `requestId`。
- iframe 继续使用短期 Preview Grant、受控 sandbox、严格 CSP、一次性 `connectNonce` 和单一 `MessagePort`；不得把 grant、Bearer token 或源码放进 URL。
- 发布调试材料必须绑定具体 variant、框架、包版本、tarball SHA-256 和 `dependencyClosureDigest`；禁止使用工作区源码 alias 冒充已发布包。
- `component-platform-architecture.md` 保持原始字节不变；服务端依赖闭包仍只允许自身与 `@company/contracts`。
- 本功能采用临时两人责任边界，不修改仓库现有三人分工文档；根 `package.json`、`pnpm-lock.yaml`、`turbo.json` 和 `packages/contracts` 由成员 A 统一收口。
- 所有外部依赖使用精确版本；成员 B 不直接修改锁文件，发现依赖需求时提交给成员 A 集中处理。

## 两人分工与文件所有权

### 成员 A：契约、发布材料、API、Preview Gateway、安全验收

- 负责 `packages/contracts/**`、`packages/component-cli/**`、`apps/api/**`、`apps/preview-gateway/**`。
- 负责发布清单、artifact 摘要、CLI 冻结闭包、Preview Grant 入口选择、资源白名单和服务端安全测试。
- 负责根依赖与 `pnpm-lock.yaml` 收口；成员 B 不直接编辑这些文件。
- 不负责 Gallery 页面组件和浏览器编辑器实现。

### 成员 B：Gallery、编辑器、浏览器 Worker、iframe 交互和浏览器验收

- 负责 `apps/gallery/**`、`tests/gallery/**`、`tests/browser/**` 中本功能新增测试。
- 负责 `/playground/[variantReleaseId]`、详情页新窗口入口、CodeMirror 6、诊断展示、编译 Worker、运行状态机和 MessageChannel 客户端。
- 不修改 `packages/contracts`；Wave 0 可使用本地临时类型搭建页面，契约合并后必须切换到 `@company/contracts`。
- 不修改 API、Preview Gateway 或 CLI；发现后端接口缺口时只在协作记录中提出，由成员 A 实现。

### 文件冲突规则

- `packages/contracts` 只允许成员 A 修改；成员 B 只消费已构建的契约产物。
- `apps/gallery/app/(public)/components/[slug]/ComponentDetailViewer.tsx` 由成员 B 独占修改；成员 A 不在该文件补入口。
- 根配置、锁文件、发布清单契约和 API response shape 不允许两人并行编辑。
- 两人各自使用独立分支或 worktree；合并前由协调人检查 `git diff --check`、契约构建和文件冲突。

## Review Focus

- 编译失败后预览是否仍保持上一次成功版本；由成员 B 的页面状态测试和浏览器测试覆盖。
- 连续点击运行或输入快速变更时，过期 Worker/iframe 响应是否不能覆盖新请求；由成员 B 的 Worker 单测和浏览器测试覆盖。
- IP-port 模式下 `event.origin === 'null'` 是否不会被单独信任；由成员 A 的 Gateway 安全测试和成员 B 的握手测试覆盖。
- `codePlayground` 的包摘要、依赖闭包、入口文件和允许模块是否与冻结发布物一致；由成员 A 的契约、CLI 和 API 测试覆盖。
- 匿名公开访问、私有权限访问、DEPRECATED/manual-upload/非 CLI 降级是否保持既有行为；由成员 A 的 API 测试和成员 B 的入口测试覆盖。

## 开发波次

### Wave 0：接口冻结，可并行

- 成员 A 先完成契约草案并提交；成员 B 同时搭建 Gallery 页面骨架和本地状态模型，但不改公共契约。
- 成员 A 在契约测试通过后发布接口清单；成员 B 只使用接口清单中的字段和消息类型。

### Wave 1：两条实现线并行

- 成员 A：CLI 生成/冻结材料、API 返回调试描述、Preview Gateway 资源白名单。
- 成员 B：CodeMirror、诊断 Worker、页面交互、iframe 客户端和 React/Vue 双语言适配。

### Wave 2：接口接入

- 成员 A 先完成 API/Gateway 的真实 artifact 和 grant 测试。
- 成员 B 接入真实 `@company/contracts`、API detail/artifact 和 Preview Grant，不再使用临时 fixture 替代核心链路。

### Wave 3：联合验收

- 两人共同验证真实 Vue/React 发布 tarball、Runner、CSP、IP-port、权限、恶意 import 和过期响应。
- 由成员 A 负责服务端/契约/发布门禁，成员 B 负责 Gallery/Playwright 交互门禁；最终命令由协调人统一执行。

## 任务列表

### Task 1：成员 A — 锁定在线调试公共契约

**Files:**
- Create: `packages/contracts/src/code-playground.ts`
- Modify: `packages/contracts/src/release-manifest.ts`
- Modify: `packages/contracts/src/schemas.ts`
- Modify: `packages/contracts/src/api.ts`
- Modify: `packages/contracts/src/index.ts`
- Modify: `packages/contracts/package.json` only if a new export is required
- Test: `tests/contracts/code-playground.test.ts`
- Test: `tests/contracts/api-schema.test.ts`

**Interfaces:**
- Produces `CodePlaygroundV1` with `schemaVersion`, `language`, `fileName`, `source`, `runnerEntry`, `runnerFiles`, `packageName`, `packageVersion`, `packageSha256`, `dependencyClosureDigest`, `exportPath`, `exportName`, `allowedImports`。
- Produces `DiagnosticV1`，使用 1-based 行列、`start` 包含、`end` 排他、`severity`、`code`、`message`、`fileName`、`source`。
- Produces `CompiledProgramV1`，格式固定为 `module-graph-v1`，包含 `entry`、`modules` 和可选 `styles`。
- Produces Worker/iframe 消息联合类型和运行时校验器；未知类型、未知字段、错误 `requestId`、超过大小/数量上限的消息必须拒绝。
- `VariantRef` 增加可选 `codePlayground?: CodePlaygroundV1`；`variantSchema` 和 manifest 交叉校验保证框架/包/版本/导出、source/runner 文件引用和摘要一致。
- `previewGrantRequest` 增加向后兼容的可选用途字段，建议为 `entry: 'preview' | 'playground'`，缺省仍为 `preview`；`playground` grant 只能选择 `codePlayground.runnerEntry`。

- [ ] **Step 1: 写失败测试**：覆盖合法 React/ Vue 描述、框架不一致、错误包摘要、缺失 runnerEntry、runner 文件未列入 `files`、通配符/URL import、非法消息和错误坐标。
- [ ] **Step 2: 运行契约定向测试确认失败**：运行 `pnpm exec vitest run tests/contracts/code-playground.test.ts tests/contracts/api-schema.test.ts`；预期新断言失败。
- [ ] **Step 3: 实现契约和运行时 Schema**：在 `code-playground.ts` 集中定义类型、Schema、校验器和消息协议；在现有 `api.ts`、`schemas.ts`、`release-manifest.ts` 接入，不把 DOM、React、Vue 或 ECharts 引入 contracts。
- [ ] **Step 4: 生成 JSON Schema 并验证通过**：运行 `pnpm --filter @company/contracts schemas:generate` 和 `pnpm exec vitest run tests/contracts/code-playground.test.ts tests/contracts/api-schema.test.ts`；预期 PASS。
- [ ] **Step 5: 提交**：`git commit -m "feat: 增加在线调试公共契约"`。

### Task 2：成员 B — 搭建 Playground 页面骨架和状态机

**Files:**
- Create: `apps/gallery/app/playground/[variantReleaseId]/page.tsx`
- Create: `apps/gallery/app/playground/PlaygroundViewer.tsx`
- Create: `apps/gallery/app/playground/playground-state.ts`
- Create: `apps/gallery/app/playground/playground-client.ts`
- Create: `apps/gallery/app/playground/playground.css`
- Modify: `apps/gallery/app/(public)/components/[slug]/ComponentDetailViewer.tsx`
- Test: `tests/gallery/playground-state.test.ts`

**Interfaces:**
- `PlaygroundState` 至少包含 `draftSource`、`lastRunSource`、`diagnostics`、`runStatus`、`activeRequestId`、`runtimeError`、`previewGrant`。
- `reducePlaygroundState(state, action)` 必须保证 `SOURCE_CHANGED` 不改变 `lastRunSource`，`RUN_COMPILE_FAILED` 不清空旧预览状态，只有 `RUN_SUCCEEDED` 才更新 `lastRunSource`。
- 详情页按钮使用 `window.open('/playground/<variantReleaseId>', '_blank', 'noopener,noreferrer')`；URL 不携带 grant、token、源码或包摘要。
- 页面加载时以 `variantReleaseId` 请求精确 detail，再单独请求用途为 `playground` 的 Preview Grant；直接打开/刷新必须重新鉴权。

- [ ] **Step 1: 写失败状态测试**：覆盖输入不更新预览、运行成功更新 `lastRunSource`、运行失败保留旧运行源、重置恢复初始源、旧 requestId 被丢弃。
- [ ] **Step 2: 运行 `pnpm exec vitest run tests/gallery/playground-state.test.ts` 确认失败**。
- [ ] **Step 3: 实现状态机和空页面**：先使用 Task 1 接口或临时本地类型搭建，不实现编译器；页面提供编辑区、预览区、诊断区、运行区和错误区。
- [ ] **Step 4: 增加详情页入口**：只在 `codePlayground` 能力为真时显示按钮；不改变普通 Preview 的授权和渲染逻辑。
- [ ] **Step 5: 运行 Gallery 类型检查**：运行 `pnpm --filter @company/gallery typecheck`；预期 PASS。
- [ ] **Step 6: 提交**：`git commit -m "feat: 增加在线调试页面骨架"`。

### Task 3：成员 A — CLI 生成并冻结 Playground 材料

**Files:**
- Create: `packages/component-cli/src/local/code-playground.ts`
- Modify: `packages/component-cli/src/local/manifest.ts`
- Modify: `packages/component-cli/src/local/freeze.ts`
- Modify: `packages/component-cli/src/workbench/templates.ts`
- Test: `tests/unit/code-playground.test.ts`
- Test: `tests/integration/cli-playground-bundle.test.ts`

**Interfaces:**
- `buildCodePlaygroundMaterial(input): Promise<{ descriptor: CodePlaygroundV1; files: ArtifactRef[] }>`：输入当前框架、组件、精确包版本/摘要、导出信息和输出目录，输出初始单文件源码、Runner 文件、模块白名单和闭包摘要。
- React 默认文件为 `App.tsx`，必须有默认导出；Vue 默认文件为 `App.vue`，必须是可编译 SFC。
- 生成器拒绝相对路径、动态 import、URL import、未登记 bare import、`eval`、`new Function` 和超过上限的源码。
- `dependencyClosureDigest` 必须由框架运行时、组件包传递依赖、必要样式资源的精确版本与摘要确定性计算；不能来自工作区 alias。

- [ ] **Step 1: 写失败测试**：覆盖双框架默认示例、真实 `@company/charts-*` 导入、非法导入拒绝、默认导出检查、摘要稳定性、冻结后修改源文件导致校验失败。
- [ ] **Step 2: 运行 `pnpm exec vitest run tests/unit/code-playground.test.ts tests/integration/cli-playground-bundle.test.ts` 确认失败**。
- [ ] **Step 3: 实现材料生成器**：将生成逻辑放在 `local/code-playground.ts`；`manifest.ts` 只负责在现有 `prepareReleaseBundle` 流程中登记 artifact 和 `VariantRef.codePlayground`。
- [ ] **Step 4: 绑定同一冻结包**：在 tarball 冻结、工作区外消费者安装、截图前后复核中，验证 `packageSha256` 和 `dependencyClosureDigest` 未变化；不重新打包绕过失败。
- [ ] **Step 5: 运行 CLI 定向测试**：预期所有测试 PASS，且服务端没有新增组件构建/执行路径。
- [ ] **Step 6: 提交**：`git commit -m "feat: 冻结在线调试运行材料"`。

### Task 4：成员 B — CodeMirror 6 编辑器和输入诊断 Worker

**Files:**
- Create: `apps/gallery/app/playground/CodeEditor.tsx`
- Create: `apps/gallery/app/playground/compiler.worker.ts`
- Create: `apps/gallery/app/playground/compiler-client.ts`
- Create: `apps/gallery/app/playground/diagnostics.ts`
- Modify: `apps/gallery/package.json`
- Modify: `apps/gallery/app/playground/PlaygroundViewer.tsx`
- Test: `tests/gallery/compiler-client.test.ts`
- Test: `tests/gallery/diagnostics.test.ts`

**Interfaces:**
- `diagnose(request: { requestId: string; language: 'tsx' | 'vue'; fileName: string; source: string; allowedImports: string[] }): Promise<{ requestId: string; diagnostics: DiagnosticV1[] }>`。
- `compile(request): Promise<{ requestId: string; program: CompiledProgramV1; sourceSha256: string } | { requestId: string; diagnostics: DiagnosticV1[] }>`。
- 输入变更采用短防抖，只发送 `diagnose`；点击运行必须重新发送 `compile`，不能把诊断缓存当作运行结果。
- React 使用 TypeScript JSX 转换；Vue 解析 SFC template/script/style 并把错误映射回单文件坐标；P1 不承诺完整 TypeScript 类型服务。
- Worker 不联网、不创建子 Worker、不加载未登记模块；过期请求由客户端丢弃。

- [ ] **Step 1: 写失败测试**：覆盖 JSX/SFC 高亮对应语言配置、语法错误坐标、非法 import、动态 import、诊断排序、过期 requestId、运行编译不复用诊断结果。
- [ ] **Step 2: 运行定向测试确认失败**：`pnpm exec vitest run tests/gallery/compiler-client.test.ts tests/gallery/diagnostics.test.ts`。
- [ ] **Step 3: 收口编辑器依赖**：成员 B 只提交依赖需求；成员 A 将 CodeMirror 6、Vue/TypeScript 浏览器编译依赖按精确版本写入 `apps/gallery/package.json` 和根锁文件。
- [ ] **Step 4: 实现 CodeMirror 6**：React 加载 TypeScript/JSX 高亮，Vue 加载 HTML/脚本/样式分区高亮；lint 扩展显示红色标记、错误列表和行列定位。
- [ ] **Step 5: 实现 Worker**：固定编译器资源随 Gallery 构建发布；Worker 只接受受控请求和模块白名单，返回稳定排序、最多 100 条诊断。
- [ ] **Step 6: 运行 Gallery 定向测试和类型检查**：预期 PASS。
- [ ] **Step 7: 提交**：`git commit -m "feat: 增加在线调试编辑器与诊断"`。

### Task 5：成员 A — API 返回调试描述并受控读取初始源码

**Files:**
- Modify: `apps/api/src/catalog/service.ts`
- Modify: `apps/api/src/catalog/routes.ts` only if新增精确资源路由需要
- Modify: `apps/api/src/preview/service.ts`
- Test: `tests/platform/catalog-playground.test.ts`
- Test: `tests/unit/public-preview.test.ts`

**Interfaces:**
- `CatalogService.detail` 继续返回现有 `variantReleaseResponse`，仅在版本同时满足 `Ready`、release job `channel='cli'`、`codePlayground` 合法且所有引用 artifact 可验证时返回 `variant.codePlayground`。
- `CatalogService.artifact` 允许读取 `codePlayground.source` 和 `codePlayground.runnerFiles`，仍要求路径精确匹配 manifest、对象 key、字节数和 SHA-256；不能读取未声明文件。
- 公开资产匿名访问沿用 `catalog_can_read`；私有资产必须经过现有 subject 权限；`DEPRECATED` 可以返回普通 detail，但不得返回在线调试能力。
- API 不接收源码上传、不保存草稿、不执行 CLI 生成器。

- [ ] **Step 1: 写失败 HTTP/服务测试**：覆盖 Ready+CLI 放行、web/DEPRECATED/摘要错配降级、匿名公开、私有无权限拒绝、source/runner artifact 逐文件摘要校验。
- [ ] **Step 2: 运行定向测试确认失败**：`pnpm exec vitest run tests/platform/catalog-playground.test.ts tests/unit/public-preview.test.ts`。
- [ ] **Step 3: 扩展 catalog 查询和 detail 校验**：补充 release channel 和调试材料交叉检查，保持原有报告、基线和 index 状态正交。
- [ ] **Step 4: 扩展 artifact 读取白名单**：只增加 `codePlayground` 引用，不放宽路径规范化、对象 key 或存储摘要检查。
- [ ] **Step 5: 运行 `pnpm build:services` 和定向测试**：预期 PASS。
- [ ] **Step 6: 提交**：`git commit -m "feat: 提供在线调试发布材料接口"`。

### Task 6：成员 A — Preview Gateway Runner 资源与 CSP 隔离

**Files:**
- Modify: `apps/preview-gateway/src/auth.ts`
- Modify: `apps/preview-gateway/src/http.ts`
- Modify: `apps/preview-gateway/src/path-policy.ts`
- Test: `tests/unit/preview-gateway-hardening.test.ts`
- Test: `tests/platform/preview-browser.test.ts`
- Test: `tests/platform/preview-ip-port.test.ts`

**Interfaces:**
- `previewGrantRequest.entry='playground'` 兑换后只能进入当前 variant 的 `codePlayground.runnerEntry`；普通 `preview` 行为不变。
- `PreviewRuntime.resource` 对 runner 文件使用与普通 preview 文件相同的 session、权限、对象 key、字节数、SHA-256 和二次 generation 校验。
- Runner 响应 CSP 允许 `script-src blob:`，仍禁止外部脚本、`connect-src`、`frame-src`、`worker-src`、对象、表单和顶层导航；不增加 `unsafe-eval`。
- IP-port 模式继续使用不透明源 sandbox；不得以 `event.origin === 'null'` 作为身份判断。

- [ ] **Step 1: 写失败安全测试**：覆盖错误 grant、过期 grant、路径穿越、未列出的 runner 文件、摘要错误、外部 URL、CSP 缺失 `blob:`、CSP 错误放行 `unsafe-eval` 和 IP-port cookie/Authorization 泄露。
- [ ] **Step 2: 运行定向测试确认失败**：`pnpm exec vitest run tests/unit/preview-gateway-hardening.test.ts tests/platform/preview-ip-port.test.ts`。
- [ ] **Step 3: 实现用途绑定和资源白名单**：按 `codePlayground.runnerFiles` 选择资源；不要将所有 release artifact 变成可读路径。
- [ ] **Step 4: 实现 CSP 和响应头**：保持 `nosniff`、`no-store`、`referrer-policy` 和现有 frame ancestor 规则。
- [ ] **Step 5: 运行 `pnpm build:services`、定向测试和服务 HTTP 测试**：预期 PASS。
- [ ] **Step 6: 提交**：`git commit -m "feat: 隔离在线调试 Runner 资源"`。

### Task 7：成员 B — iframe MessageChannel 和点击运行流程

**Files:**
- Create: `apps/gallery/app/playground/preview-bridge.ts`
- Create: `apps/gallery/app/playground/runner-frame.ts`
- Modify: `apps/gallery/app/playground/PlaygroundViewer.tsx`
- Modify: `apps/gallery/app/playground/playground-client.ts`
- Modify: `apps/gallery/app/playground/playground-state.ts`
- Modify: `apps/gallery/app/playground/playground.css`
- Test: `tests/gallery/preview-bridge.test.ts`
- Test: `tests/browser/online-code-playground.spec.ts`

**Interfaces:**
- `connectPreviewFrame(frame: HTMLIFrameElement, grant: PreviewGrant): Promise<MessagePort>`：每次 iframe 加载生成一次 `connectNonce`，只接受当前 `WindowProxy`、当前 nonce、单一端口和合法消息。
- `runProgram(port, request: { requestId: string; program: CompiledProgramV1; sourceSha256: string }): void`。
- `resetProgram(port): void` 和 `disposeProgram(port): void`。
- iframe 到父页面的 `mounted`、`run-started`、`run-succeeded`、`compile-error`、`runtime-error`、`event` 消息都经过 contracts 校验。

- [ ] **Step 1: 写失败桥接和浏览器测试**：覆盖错误 source、错误 nonce、第二个端口、旧 requestId、编辑不刷新预览、运行成功刷新预览、编译失败保留旧预览、新窗口 URL 不含 token。
- [ ] **Step 2: 运行定向测试确认失败**：`pnpm exec vitest run tests/gallery/preview-bridge.test.ts` 和 `pnpm exec playwright test tests/browser/online-code-playground.spec.ts`。
- [ ] **Step 3: 实现握手**：保留现有 Preview Grant 校验；对 IP-port 只组合 `event.source`、nonce、单一端口和当前 iframe 生命周期，不信任 opaque origin 字符串。
- [ ] **Step 4: 实现运行状态机**：点击运行重新 compile；成功后将模块图传入 iframe；失败只更新错误区和诊断，不替换 iframe 当前程序。
- [ ] **Step 5: 实现重置/复制/运行时错误**：重置恢复冻结源码；复制输出完整单文件源码和真实 `@company/*` 导入，不输出 Playground bridge 代码。
- [ ] **Step 6: 运行 Gallery 定向测试和浏览器测试**：预期 PASS。
- [ ] **Step 7: 提交**：`git commit -m "feat: 接入在线调试运行预览"`。

### Task 8：成员 A — 发布链路和真实双框架材料验收

**Files:**
- Modify: `packages/component-cli/src/local/manifest.ts` only for integration fixes
- Modify: `packages/component-cli/src/local/code-playground.ts` only for integration fixes
- Test: `tests/integration/cli-playground-bundle.test.ts`
- Test: `tests/integration/packed-consumer-frameworks.test.ts` only for Playground assertions
- Test: `tests/platform/real-artifacts.test.ts` only for Playground assertions

- [ ] **Step 1: 用现有组件包生成候选 tarball**：分别验证 Vue/React 真实包，不使用工作区源码 alias。
- [ ] **Step 2: 在工作区外临时消费者安装同一 tarball**：检查精确版本、真实包导入、Runner 依赖闭包和样式资源。
- [ ] **Step 3: 使用同一份 tarball 完成材料冻结和摘要复核**：截图/报告完成后不得重新打包；摘要变化必须失败关闭。
- [ ] **Step 4: 验证 manifest 自洽**：`source`、`runnerFiles`、`runnerEntry` 均在 `files` 中且字节摘要一致。
- [ ] **Step 5: 提交集成修复**：`git commit -m "test: 验证双框架在线调试冻结材料"`。

### Task 9：成员 B — Gallery 双框架浏览器验收

**Files:**
- Modify: `tests/browser/online-code-playground.spec.ts`
- Modify: `tests/gallery/playground-state.test.ts` only for test gaps
- Modify: `tests/gallery/compiler-client.test.ts` only for test gaps

- [ ] **Step 1: React 验收**：打开新 Playground 页面，确认 TSX 高亮；输入语法错误出现标记、错误列表和行列；预览不变；点击运行后成功更新。
- [ ] **Step 2: Vue 验收**：确认 template/script/style 高亮；SFC 语法错误定位到原始区块；运行成功更新预览。
- [ ] **Step 3: 失败路径验收**：编译失败保留旧预览；运行时异常显示脱敏错误；连续运行旧响应不能覆盖新状态。
- [ ] **Step 4: 交互验收**：重置、复制代码、键盘焦点顺序、小屏上下布局和错误播报区域可用。
- [ ] **Step 5: 安全验收**：新页面 URL 不含 grant/token/source；iframe 无平台凭证、无任意外部网络和无子 iframe 能力。
- [ ] **Step 6: 提交浏览器验收补充**：`git commit -m "test: 验证在线调试双框架交互"`。

### Task 10：两人联合 — 完整门禁、文档和版本收口

**Files:**
- Modify: `component-platform-implementation-assessment.md`：记录 P1 范围和技术栈调整
- Modify: `docs/plans/2026-11-11-component-platform-implementation.md`：增加在线调试任务状态和依赖
- Modify: `README.md`：补充 P1 在线调试能力和降级条件
- Create: `docs/verification/online-code-playground-2026-12-02.md`：记录实际验证命令、摘要和未覆盖边界
- Modify: relevant `CHANGELOG.md` files only when implementation triggers release versioning

- [ ] **Step 1: 成员 A 运行契约、服务和发布验证**：`pnpm verify:workspace`、`pnpm --filter @company/contracts schemas:generate`、`pnpm build:services`、定向 Vitest、真实 artifact/tarball 验证。
- [ ] **Step 2: 成员 B 运行 Gallery 和浏览器验证**：`pnpm --filter @company/gallery typecheck`、定向 Gallery Vitest、`pnpm build` 后释放 `5173–5177` 端口，再运行 `pnpm exec playwright test tests/browser/online-code-playground.spec.ts`。
- [ ] **Step 3: 协调人运行联合门禁**：`pnpm verify:workspace`、`pnpm build`、`pnpm typecheck`、`pnpm test`；若基础设施可用，再运行对应 `pnpm test:platform` / `pnpm test:browser`。
- [ ] **Step 4: 记录阻塞**：若 PostgreSQL、Verdaccio、MinIO、OIDC 或独立 Preview 域不可用，记录具体命令和原因，不把任务标记为完整通过。
- [ ] **Step 5: 按 AGENTS.md 进行版本和 CHANGELOG 收口**：对外功能变更分别升对应包版本，单独提交 `chore: 升级版本号至 x.y.z`；不修改原始架构文档。
- [ ] **Step 6: 完成最终审查**：确认 `git status`、`git diff --check`、测试输出和提交范围；未经用户授权不 push、不合并、不清理其他工作区修改。

## 交付顺序

1. 成员 A 完成 Task 1 后，成员 B 将临时类型替换为 `@company/contracts`。
2. Task 3、Task 5、Task 6 与 Task 4 可并行，但 Task 7 必须等待 Task 1、Task 5、Task 6 的接口可用。
3. Task 8 和 Task 9 完成后，才能执行 Task 10 的完整门禁和版本收口。
4. 任何契约字段变化必须先回到 Task 1 更新并重新生成 Schema，禁止在 Gallery 或 API 中私自扩展字段。

