# 在线示例代码调试设计

日期：2026-12-02

状态：待设计评审

## 1. 目标

在组件详情页增加“在线调试”入口。点击后打开新的浏览器页面，在不修改已发布组件包、不执行服务端代码的前提下，允许用户编辑一个可复制到真实项目中的 Vue SFC 或 React TSX 示例，并在点击“运行”后更新右侧组件预览。

核心交互必须满足：

- 编辑器提供 Vue SFC / React TSX 代码高亮。
- 代码错误提供编辑器标记、错误列表和行列定位。
- 编辑过程只更新本地草稿，不更新预览。
- 只有点击“运行”后才编译并同步预览。
- 运行失败时保留上一次成功预览，不用错误代码覆盖当前预览。
- 复制出的代码使用真实组件包导入方式，拿到项目中可继续使用。

## 2. 非目标

P1 不做完整在线 IDE，也不做服务端代码执行平台。以下能力不在范围内：

- 多文件工程、目录树和文件间跳转。
- 任意 npm 依赖安装或浏览器联网拉包。
- 在线修改组件包源码。
- 服务端构建、服务端安装依赖或服务端运行用户代码。
- 在线保存团队草稿、分享链接和协作编辑。
- 在线截图、视觉基线、发布或修改 Ready 状态。
- 复杂 Provider、业务接口、权限上下文和不可声明的插槽场景。
- P1 完整 TypeScript 类型服务；首期保证语法、编译和运行时错误反馈。

## 3. 设计原则

### 3.1 浏览器执行，服务端零执行

用户代码只在访问者浏览器中的 Worker 和 sandbox iframe 内处理。`apps/api` 只返回已经发布的调试描述和初始示例，`apps/preview-gateway` 只分发已冻结的 Runner 与组件预览资源，不构建、不导入、不执行用户代码。

### 3.2 发布版本绑定

在线调试必须绑定一个具体的 `variantReleaseId`、框架实现、包版本和 tarball SHA-256。Runner、组件运行时、初始示例和允许的模块映射都来自同一冻结发布版本，不能使用工作区源码或当前最新包替代。

### 3.3 草稿和运行版本分离

页面同时维护 `draftSource` 和 `lastRunSource`。输入事件只改变 `draftSource` 并触发诊断；点击“运行”才把当前草稿提交给编译 Worker。编译失败时 `lastRunSource` 和 iframe 预览保持不变。

### 3.4 桥接协议复用现有隔离模型

预览仍使用 Preview Grant、独立预览网关、sandbox iframe、严格 CSP 和单一 `MessagePort`。新协议扩展现有 `MessageChannel` 方式，不向 iframe 注入平台 Bearer token，也不把授权令牌放入页面 URL。

### 3.5 P1 开放范围

默认只对同时满足以下条件的版本显示“在线调试”：

- 发布状态为 `Ready`。
- 发布渠道为 `cli`。
- 当前 variant 声明了合法的 `codePlayground`。
- 公开资产允许匿名访问；私有资产仅对已有组件读取权限的登录用户开放。

`DEPRECATED` 版本、网页手动上传版本和没有冻结调试材料的旧版本继续使用普通预览，不影响其既有 `Ready`、报告、基线或发布状态。

## 4. 页面和入口

### 4.1 新页面

建议新增 Gallery 路由：

```text
/playground/:variantReleaseId
```

页面根据 `variantReleaseId` 获取精确发布详情和 `codePlayground` 描述，然后单独申请预览授权。页面刷新、复制 URL 或直接打开时都重新做权限检查，不复用详情页内存中的 grant。

### 4.2 详情页入口

组件详情页在满足调试能力声明时显示“在线调试”按钮，使用普通新窗口打开：

```text
window.open('/playground/<variantReleaseId>', '_blank', 'noopener,noreferrer')
```

不把 grant、Bearer token 或源代码拼入 URL。IP-port 预览模式仍使用页面内受控 iframe，不提供绕过当前沙箱策略的独立预览窗口。

### 4.3 页面布局

```text
┌──────────────────────────────────────────────────────┐
│ 组件名 / 框架 / 包版本       重置  复制代码  运行     │
├─────────────────────────────┬────────────────────────┤
│                             │                        │
│  CodeMirror 6 编辑器         │  sandbox 预览 iframe    │
│  App.tsx 或 App.vue          │                        │
│                             │                        │
├─────────────────────────────┤                        │
│ 诊断列表：行、列、错误消息    │ 运行状态 / 事件日志     │
└─────────────────────────────┴────────────────────────┘
```

小屏幕下改为上下布局；编辑器和预览都保留明确的焦点顺序、键盘操作和错误播报区域。

## 5. 编辑器技术方案

### 5.1 CodeMirror 6

Gallery 使用 CodeMirror 6 作为编辑器，按框架加载对应语言支持：

- React：TypeScript + JSX 高亮。
- Vue：HTML / CSS / TypeScript 分区高亮，外层识别 Vue SFC 的 `<template>`、`<script>` 和 `<style>`。
- 诊断通过 CodeMirror lint 扩展映射到文档位置。

编辑器只持有内存草稿；P1 不自动写入服务端，不修改发布材料。

### 5.2 输入诊断

编辑内容变更后以短防抖调用编译 Worker，执行语法解析和受限模块检查。诊断结果只用于：

- 编辑器红色标记。
- 下方错误/警告列表。
- 当前错误行列定位。
- 运行按钮状态提示。

这次诊断不挂载组件，不更新 iframe，不产生发布或检查报告。

## 6. 浏览器编译链

### 6.1 统一编译 Worker

Gallery 页面加载平台版本固定的编译 Worker。Worker 接收源码、语言、入口信息和当前发布版本的冻结模块映射，不访问网络，不解析任意外部模块；编译完成后只把结果发送给 sandbox iframe。Runner iframe 只负责挂载已编译代码和组件，不自行创建 Worker。

React 路径：

1. 校验源码长度和允许的导入语句。
2. 使用浏览器侧 TypeScript/JSX 编译器转换 TSX。
3. 仅从冻结模块映射解析当前组件包、React 运行时和允许的公共运行时。
4. 返回不含 bare import 的 `CompiledProgramV1` 模块图和诊断信息。

Vue 路径：

1. 解析 SFC 的 template、script 和 style 区块。
2. 使用冻结版本的 Vue SFC 编译器生成组件模块。
3. 使用同一浏览器侧编译器转换 TypeScript。
4. 将样式整理为当前预览文档可注入的样式输出，并从冻结模块映射解析组件包和 Vue 运行时。

编译器由 Gallery 固定构建并随前端发布；组件运行时和依赖闭包由 CLI 在发布前冻结为 Runner 资源。两者都不通过 CDN、npm registry 或动态网络请求获取依赖。

### 6.2 模块白名单

源代码可以保留真实项目中的包名导入，例如：

```tsx
import { Demo } from '@company/charts-react';
```

编译 Worker 只接受发布描述中声明的模块：

- 当前框架组件包及其声明的公开子路径。
- 当前框架运行时。
- 当前示例明确登记的公共运行时模块。

以下全部拒绝：

- 未登记的 bare import。
- 相对路径导入其他文件。
- `import()` 动态导入。
- `eval`、`new Function` 和运行时加载脚本。
- 网络请求、Worker 派生 Worker、iframe 派生 iframe。

拒绝时返回明确诊断，例如：

```text
App.tsx:3:21  Module "some-package" is not allowed in online playground
```

## 7. 预览同步协议

### 7.1 连接

Gallery 页面向本次加载的预览 iframe 发送一次 `juz-connect`，只转移一个专用 `MessagePort`。iframe 必须继续校验：

- `event.source === parent`。
- `event.origin` 与冻结的父页面来源匹配。
- 消息类型正确。
- 恰好一个端口。
- 本次 iframe 加载尚未连接。

不把不透明源的 `null` 当成身份依据。父页面为每次 iframe 加载生成一次性 `connectNonce`，并绑定当前 iframe 的 `WindowProxy`；IP-port 模式下即使 `event.origin === 'null'`，也必须同时满足当前 `event.source`、nonce 和单一端口条件。

### 7.2 编译 Worker 协议

源码只发送给 Gallery 页面自己的编译 Worker，不直接发送给 iframe。建议新增：

```ts
type CodePlaygroundWorkerToFrameV1 = {
  type: 'diagnose' | 'compile';
  requestId: string;
  language: 'tsx' | 'vue';
  fileName: string;
  source: string;
};

type CompiledProgramV1 = {
  format: 'module-graph-v1';
  entry: string;
  modules: { id: string; code: string }[];
  styles?: string[];
};
```

`diagnose` 只返回语法、模块白名单和可定位的编译诊断；`compile` 在同一套检查通过后返回完整模块图。点击“运行”必须重新执行 `compile`，不能只复用输入诊断缓存。

### 7.3 父页面到 iframe

建议新增 `CodePlaygroundToFrameV1`：

```ts
type CodePlaygroundToFrameV1 =
  | { type: 'run'; requestId: string; program: CompiledProgramV1; sourceSha256: string }
  | { type: 'reset' }
  | { type: 'dispose' };
```

`run` 携带编译后的模块图和当前源码摘要；源码只在 Gallery 页面内存和编译 Worker 中流转，不进入 API、数据库、MinIO 或网关请求。Runner 将模块图转换成一次性 Blob URL，入口加载完成后立即回收旧 URL。

### 7.4 iframe 到父页面

建议新增 `CodePlaygroundFromFrameV1`：

```ts
type CodePlaygroundFromFrameV1 =
  | { type: 'mounted' }
  | { type: 'diagnostics'; requestId: string; diagnostics: DiagnosticV1[] }
  | { type: 'run-started'; requestId: string }
  | { type: 'run-succeeded'; requestId: string }
  | { type: 'compile-error'; requestId: string; diagnostics: DiagnosticV1[] }
  | { type: 'runtime-error'; requestId: string; message: string; stack?: string }
  | { type: 'event'; name: string; payload: unknown; time: string };
```

所有消息先通过 `@company/contracts` 的运行时 Schema 校验。`requestId` 保证旧运行结果不会覆盖新运行状态。

### 7.5 点击运行的状态机

```text
编辑中
  -> 点击运行
  -> RUNNING
  -> 编译失败 -> ERROR，预览保持上一次成功版本
  -> 编译成功 -> iframe 重新挂载
  -> 挂载成功 -> READY，更新 lastRunSource
  -> 运行时异常 -> RUNTIME_ERROR，显示错误但保留诊断和源代码
```

运行按钮在同一时间只允许一个运行请求；新请求会取消旧 Worker 任务或丢弃其过期响应。

## 8. 发布材料与契约调整

不修改 `component-platform-architecture.md`。实施前先更新 `packages/contracts`、实施评估和任务计划。

建议在 `VariantRef` 中增加可选的 `codePlayground`：

```ts
type CodePlaygroundV1 = {
  schemaVersion: 1;
  language: 'tsx' | 'vue';
  fileName: string;
  source: ArtifactRef;
  runnerEntry: string;
  runnerFiles: ArtifactRef[];
  packageName: string;
  packageVersion: string;
  packageSha256: string;
  dependencyClosureDigest: string;
  exportPath: string;
  exportName: string;
  allowedImports: string[];
};
```

约束：

- `language` 必须和 `VariantRef.framework` 一致。
- `packageName`、`packageVersion`、`exportPath`、`exportName` 必须和当前 variant 一致。
- `packageSha256` 必须和冻结 tarball 摘要一致。
- `dependencyClosureDigest` 必须绑定 CLI 冻结的浏览器运行时依赖闭包，包含框架运行时、组件包传递依赖和必要样式资源的精确版本与摘要。
- `source` 与 `runnerFiles` 必须出现在同一发布 manifest 的 `files` 中。
- `source` 只允许小写路径、文本 MIME 和大小上限。
- `runnerEntry` 必须属于 `runnerFiles`。
- `allowedImports` 不允许通配符或网络 URL。

现有 `PlaygroundV1` 继续负责 Props、数据和状态；`CodePlaygroundV1` 只负责代码编辑和运行描述，二者不混用。

## 9. 安全边界

- 用户源码不上传服务端；浏览器日志不记录完整源码或访问令牌。
- iframe 继续使用现有 Preview Grant 和短期授权。
- Preview Gateway 只分发冻结 Runner、组件运行时和已声明资源。
- iframe 仍使用受控 `sandbox`，不增加 forms、popups、top-navigation、管理 API 访问权限。
- iframe CSP 禁止 `connect-src`、外部脚本、子 iframe、对象加载和 Worker；仅为在线调试 Runner 增加 `script-src blob:`，用于加载当前运行生成的模块 Blob，不增加 `unsafe-eval` 或外部脚本来源。编译 Worker 属于 Gallery 自身的固定资源，不在不可信 Runner iframe 内创建。
- 编译器对源码长度、单次运行时间、诊断数量和生成代码大小设上限。
- 每次运行前清理上一次组件实例、事件监听和生成的 Blob URL。
- 错误栈只展示脱敏后的浏览器错误，不回传平台凭证和请求头。

## 10. 兼容和降级

以下情况不显示“在线调试”，只显示普通预览：

- 没有 `codePlayground` 描述。
- 自定义消费者没有可验证的单文件入口。
- 组件依赖未登记的 Provider、外部接口或复杂初始化。
- Runner 或组件包摘要校验失败。
- 当前框架和代码语言不一致。

浏览器不支持所需 Worker 或模块能力时，页面显示“当前浏览器不支持在线调试”，不退化为服务端执行。

## 11. 测试和验收矩阵

### 契约和单元测试

- 合法 Vue / React `CodePlaygroundV1` 能通过 Schema 校验。
- 框架、语言、包摘要、入口文件和资源白名单不一致时拒绝。
- 非法 import、动态 import、URL import、相对路径和超限源码被拒绝。
- 消息协议能拒绝错误 `requestId`、未知消息类型和错误字段。

### Gallery 浏览器测试

- 详情页点击“在线调试”打开新页面，URL 不含 grant 或 token。
- Vue 页面和 React 页面均有正确代码高亮。
- 输入语法错误后出现红色标记和行列错误，右侧预览不改变。
- 点击“运行”后，成功代码才更新预览。
- 编译失败时右侧仍保持上一次成功预览。
- 运行时异常显示在预览错误区和状态区。
- 重置恢复冻结初始源码，复制内容为真实包导入代码。
- 连续快速点击运行时，旧响应不能覆盖新运行结果。

### 安全和隔离测试

- iframe 只接受当前父页面和当前 MessagePort。
- 过期或错误 Preview Grant 无法加载 Runner。
- Runner 无法访问 API、管理端 Cookie、Authorization、MinIO 和任意外部 URL。
- 恶意源码无法通过 import、动态脚本、iframe、Worker 或顶层导航逃逸。
- IP-port 模式仍使用不透明源沙箱并遵守现有路径授权。

### 双框架真实验证

- 至少一个真实 Vue 组件和一个真实 React 组件使用发布 tarball 对应的 Playground Runner。
- 使用同一冻结包摘要完成安装、运行和验证。
- 不使用工作区源码 alias 冒充发布包。

## 12. 实施顺序

1. 在 contracts 中增加 `CodePlaygroundV1`、诊断类型和 MessageChannel 消息协议。
2. 在 CLI 生成并冻结单文件示例、Runner、运行时依赖闭包和模块白名单；Gallery 固定提供编译 Worker。
3. 在 API / catalog 中返回调试描述并允许受控读取初始源码 artifact。
4. 在 Preview Gateway 中增加 Runner 资源白名单和摘要绑定校验。
5. 在 Gallery 增加新页面、CodeMirror 编辑器和新窗口入口。
6. 接入 React TSX 编译和预览重挂载。
7. 接入 Vue SFC 编译和预览重挂载。
8. 补齐契约、单元、HTTP、安全和双框架浏览器测试。

## 13. P1 示例宿主约定

为了保证“调试完成后拿过去就能用”，首期生成的示例统一是单文件默认导出：

- React 文件名为 `App.tsx`，必须 `export default function App()` 或导出默认 React 组件。
- Vue 文件名为 `App.vue`，SFC 默认导出由 Vue 编译器生成。
- Runner 只挂载这个默认导出，不猜测任意命名导出、Provider 或业务初始化。
- Props、数据和事件记录由示例文件自己表达；平台只提供固定的组件包导入、运行容器和事件日志桥接。
- 复制按钮复制完整单文件源码，保留真实的 `@company/*` 包导入，不包含 Playground 专用桥接代码。

CLI 生成器在冻结前检查默认导出、禁止相对路径和未登记导入，并把实际运行时依赖闭包写入 `dependencyClosureDigest`。

## 14. 诊断规范

`DiagnosticV1` 统一使用 1-based 行列，`start` 为包含位置，`end` 为排他位置；若编译器只能给出单点位置，则 `end` 与 `start` 相同。建议字段为：

```ts
type DiagnosticV1 = {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  fileName: string;
  start: { line: number; column: number };
  end: { line: number; column: number };
  source: 'syntax' | 'module' | 'compile' | 'runtime';
};
```

P1 首先保证错误定位回到用户编辑的单文件；Vue template 错误使用 SFC 原始区块位置，无法映射时退化到对应区块起点并保留编译器原始消息。诊断按文件位置、严重级别和错误码稳定排序，最多展示 100 条。

## 15. 需要在实施前锁定的工程决策

以下属于实现阶段的技术验证，不改变产品交互范围：

- Vue SFC 编译器在目标浏览器 Worker 中的最终打包方式。
- Runner 中冻结模块图和 Blob URL 重写的具体格式。
- React / Vue 运行时是否统一由 CLI 预打包，还是按框架拆分 Runner 资源。
- 初始源码 artifact 的最大字节数和运行产物最大字节数。

这些决策必须通过真实浏览器验证后写入实施计划，不能以服务端构建或工作区 alias 结果代替。
