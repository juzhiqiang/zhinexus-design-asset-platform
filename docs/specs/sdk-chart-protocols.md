# SDK 七种图表公共协议汇总

本文件整合原 `docs/specs/` 下 6 篇图表组件接口对齐件（折线、柱状、饼图、散点、趋势卡片、排行榜、占比），统一作为双框架（Vue 3.5.45 / React 19.3.1 + ECharts 6.1.0）图表公共接口契约参考；完整原始单篇历史稿可经 Git 历史查阅。

## 折线图与双框架示例基线协议（T03）

> 原文件：`2026-11-12-sdk-framework-example-protocol.md`

## T03 双框架适配与示例就绪协议：公共接口对齐说明

日期：2026-11-12。负责人：A（SDK）。分支：`feat/t03-adapters`。任务定义见 [实现计划 T03](../plans/2026-11-11-component-platform-implementation.md)。

本文是 T03 开工前的接口对齐件，供 C（contracts / 根工具链）与 B（CLI / 消费者）评审。评审通过后 A 按本文实现；如有异议以本文更新版为准，再进入代码。

### 1. 范围与前置

- 输入：T02 已冻结并提交的 `@company/charts-core` 0.0.1 公共接口（`ChartData` / `ChartEvent` / `ChartConfig` / `LineChartConfig` / `SupportedOptionOverrides` / `buildLineOption` / `createChartController`）。
- 本任务交付：`@company/charts-vue` 0.0.1 与 `@company/charts-react` 0.0.1 的折线图组件、`./line` 子路径与样式入口、双框架示例（含统一就绪协议）、工作区外真实 tarball 消费者验收。
- 不在本任务：manifest / 截图 / 基线（T04）、bar/pie/scatter 与场景组件（T09）、 contracts 运行时校验（G1，C 主责）。

### 2. 框架包公共 API

两个包的组件 API 保持对等：同名 props / 回调、同一数据与事件语义，按框架惯例暴露（Vue 模板中用 `@point-click`，React 中用 `onPointClick`）。

#### 2.1 导出面

| 入口 | 内容 |
| --- | --- |
| `.` | `LineChart`、`useChart` / `useLineChart`、组件与 hook 类型、自 core 重新导出的共享类型 |
| `./line` | 仅折线图入口（组件 + hook + 类型），供按需加载；`. ` 从 `./line` 聚合，T09 起按图表继续拆分 |
| `./style.css` | 容器基础样式（`.charts-line`），不含框架运行时 |

自 core 重新导出的共享类型（两包一致）：`ChartData`、`ChartSeries`、`ChartPoint`、`ChartEvent`、`ChartConfig`、`LineChartConfig`、`SupportedOptionOverrides`、`Renderer`、`ThemeName`、`UnitSpec`、`PointClickListener`、`Unsubscribe`。两包均不重新导出 `createChartController` / `buildLineOption`（高级用法请直接依赖 `@company/charts-core`，与 T02 文档一致）。

#### 2.2 组件属性与事件

| Vue（`LineChart.vue`） | React（`LineChart.tsx`） | 类型 | 说明 |
| --- | --- | --- | --- |
| `data` | `data` | `ChartData` | 必填；更新按稳定 series id 合并，删除系列不残留 |
| `config` | `config` | `LineChartConfig` | 可选；`theme`/`renderer`/`unit`/`width`/`height`/`animation`/`smooth`/`area`/`connectNulls`/`xAxisName`/`yAxisName` |
| `optionOverrides` | `optionOverrides` | `SupportedOptionOverrides` | 可选；仅 grid/tooltip/legend/xAxis/yAxis/title 可深层合并 |
| — | `className` | `string` | 容器附加类名 |
| — | `style` | `CSSProperties` | 容器附加样式 |
| `@point-click` | `onPointClick` | `ChartEvent` | 统一载荷 `{seriesId, dataIndex, value:[x,y], nativeType}` |

- 容器：组件渲染单个 `div`，类名固定为 `charts-line`；容器需要明确宽高（由宿主 CSS 或 `config.width/height` 提供），零宽高等待 `ResizeObserver`。
- 生命周期：Vue 兼容 `KeepAlive` 激活后 `resize`；React 兼容 `StrictMode` 开发态 Effect 重复挂载/清理；两者卸载均解除监听、断开观察器并 `dispose()`，重复挂载只产生一个实例。
- 依赖声明：`vue`/`react`/`react-dom`/`echarts` 为 peer（精确实测版本 3.5.45 / 19.3.1 / 6.1.0），`@company/charts-core` 为普通依赖（打包时转精确版本）。

### 3. 示例就绪协议（`window.__COMPONENT_EXAMPLE__`）

示例页面（`examples/vue`、`examples/react`）在客户端挂载后暴露：

```ts
type CheckResult = { name: string; status: 'passed' | 'failed'; message?: string };
type ComponentExample = {
  readonly ready: Promise<void>;
  readonly states: readonly string[];   // A 提议新增：供 CLI 枚举可用状态
  runState(name: string): Promise<void>;
  getChecks(): CheckResult[];
};
```

语义约定（截图与消费验收共用，禁止以固定 sleep 代替就绪判定）：

- `ready`：组件已挂载、容器有效尺寸、`document.fonts.ready` 完成、控制器 `whenRendered()`（ECharts `finished`）后 resolve；随后刷新自检。
- `runState(name)`：切换到命名状态（初定 `default` / `empty` / `updated` / `missing` / `interaction`）并等待与 `ready` 相同条件；未知名称 reject 且保持当前状态不变。
- `getChecks()`：返回当前状态自检，至少包含 `single-instance`（实例数=1）、`no-page-error`（无未捕获 error / unhandledrejection）、`series-match`（系列 id 与状态定义一致）、`renderer-match`（实际渲染器与声明一致）。
- 页面级错误由示例启动时安装的 `error` / `unhandledrejection` 收集器计入 `no-page-error`。
- SSR 边界：协议相关模块顶层不访问 `window` / `document`，仅在客户端挂载后赋值全局。

需要 C 收口进 `packages/contracts/src/examples.ts`（G1）：`CheckResult`、`ComponentExample` 形状与 `COMPONENT_EXAMPLE_GLOBAL = '__COMPONENT_EXAMPLE__'` 常量；并增加 fixture 断言 `ExampleRef.requiredStates ⊆ 示例 states`。需要 B 确认：CLI 截图流程以 `ready` → `runState(state)` → `getChecks()` 驱动，`states` 枚举是否满足 T04 的 manifest `requiredStates` 需求。

### 4. 消费者模板与验收口径

- 模板：`tests/consumers/vue`、`tests/consumers/react`（A 建，供 B 复用）；自动化验收在 `tests/integration/packed-consumer.test.ts`。
- 口径（依 rules/testing-release.md）：`pnpm pack` 冻结 → 工作区外临时目录安装 tarball → 断言 `workspace:*` 已转精确版本、无私有依赖残留、`./line` 与 `./style.css` 可加载、Node 导入不访问 DOM、消费者 `tsc --noEmit` 通过、缺导出或源码 alias 必须失败、`vite build` 产物不含其他图表模块与跨包源码路径、真实浏览器渲染与点击载荷正确。
- 候选 core：消费者用 `overrides` 指向候选 core tarball；冻结的框架包 `package.json` 仍声明正式精确 core 版本，打包后不重写。

### 5. 需要 C 配合的工程变更

1. `packages/charts-vue` 增加 devDependencies `vue-tsc 3.3.14`、`typescript 6.0.3`（SFC 类型检查与声明 emit 的既有兼容例外，与 `examples/vue` 一致；根及其余包保持 TypeScript 7.0.2）；`rules/platform.md` 的编译器分层同步补充该例外范围。
2. `tests/playwright.config.ts` 增加 React 示例 dev 模式 webServer（`127.0.0.1:5176`）：StrictMode 双调用只发生在开发态，预览产物无法覆盖，规则要求验证该行为。
3. 合并本分支后由 C 执行一次 `pnpm install` 重新生成 `pnpm-lock.yaml`（A 不手工改锁文件）。

### 6. 已知边界与后续

- T02 控制器当前为折线专用（`createChartController(host, LineChartConfig)`）；T09 增加其他图表时把 config 泛化为图表类型联合，框架层 `config` 类型随之扩展。这是计划内扩展点，T03 不提前泛化。
- 就绪协议的 JSON Schema / 运行时校验属 G1，由 C 在 contracts 落 validator；本文只冻结形状与语义。
- API 清单由编译产物的类型/Props/Emits/TSX 生成（`docs/api/`），不与手写文档并行维护；示例与清单由测试交叉核对。

### 7. 实施结果（2026-11-12）

按本文实现完成，与本文的差异如下：

- 组件新增命令式句柄 `whenRendered()`：Vue 通过 `defineExpose`，React 通过 `ref` prop（React 19 约定，未使用已废弃的 `forwardRef`）。示例就绪协议依赖该信号判定渲染完成。
- Hook 名称统一为 `useChart`（两包一致），未提供 `useLineChart` 别名；`sameLineConfig` 一并导出供上层复用。
- 示例状态集合固定为 `default` / `empty` / `updated` / `missing` / `single`，数据与期望系列 id 由 `examples/fixtures/line.json` 统一驱动，保证两框架示例等价。
- 示例与消费者模板均显式导入 `<package>/style.css`；`.charts-line` 需要明确宽高，零宽高按设计等待 `ResizeObserver`。
- `charts-vue` 构建链为 `vue-tsc`（声明）+ `vite` 库模式（ESM）；构建对 vite 子进程强制 `NODE_ENV=production` 并关闭 `prodDevtools`，避免 SFC 产物写入构建机绝对路径（`__file`）。
- 集成测试命名为 `tests/integration/packed-consumer-frameworks.test.ts`：B 已在 `feat/t04-cli` 提交 `tests/integration/packed-consumer.test.ts`（charts-core 消费者），本任务聚焦框架包消费者，避免互相覆盖。
- `tests/playwright.config.ts` 增加 React 示例 dev webServer（`dev:strict`，端口 5176）用于 StrictMode 开发态验证。

## 柱状图协议（T09）

> 原文件：`2026-11-12-sdk-bar-chart-protocol.md`

## T09 第一批：双框架柱状图公共接口对齐说明

日期：2026-11-12。负责人：A（SDK）。分支：`feat/t09-bar`。任务定义见 [实现计划 T09](../plans/2026-11-11-component-platform-implementation.md)；折线图基线见本文件「折线图与双框架示例基线协议（T03）」。

本文是 T09 第一批（柱状图）的接口对齐件，供 C（contracts / 根工具链）与 B（CLI / 消费者）评审。T09 后续批次（pie / scatter / 场景组件）按同一模式扩展，不改变本文已冻结的形状。

### 1. 范围与前置

- 输入：T02 `@company/charts-core` 0.0.1 与 T03 双框架折线图组件（`LineChart`、`./line`、就绪协议）。
- 本批交付：`@company/charts-core` 柱状图 option 与图表类型联合、`@company/charts-vue` / `@company/charts-react` 的 `BarChart` 与 `./bar` 子路径、双框架柱状图示例（共享 `examples/fixtures/bar.json`）、消费者 `./bar` 验收。
- 不在本批：pie / scatter / trend-card / ranking / proportion（T09 后续批次）、manifest 与截图（T04）、ECharts 升级矩阵（T10）。

### 2. charts-core：图表类型联合

T02 控制器为折线专用，T03 对齐件第 6 节约定「T09 增加其他图表时把 config 泛化为图表类型联合」。本批按显式判别联合实现，不使用任意对象：

| 类型 | 形状 |
| --- | --- |
| `ChartType` | `'line' \| 'bar'` |
| `LineChartConfig` | `ChartConfig & { chart?: 'line'; smooth?; area?; connectNulls?; xAxisName?; yAxisName? }` |
| `BarChartConfig` | `ChartConfig & { chart: 'bar'; stack?; xAxisName?; yAxisName? }` |
| `AnyChartConfig` | `LineChartConfig \| BarChartConfig`（`createChartController` 入口） |
| `BarChartOption` | `ComposeOption<BarSeriesOption \| ChartComponentOption>` |

- `chart` 在 `BarChartConfig` 中为必填判别字段：框架组件在缺省配置时注入 `{ chart: 'bar' }`，调用方显式传配置时必须带该字段，避免把柱状图误判为折线。
- `chart` 在 `LineChartConfig` 中可选：T02/T03 既有调用方（`createChartController(host, {})`、`buildLineOption(data, {})`）行为不变。
- 新增导出：`buildBarOption`；`createChartController` / `buildLineOption` / `ChartData` / `ChartEvent` / `SupportedOptionOverrides` 等既有导出的语义不变。
- 内部新增 `src/charts/index.ts`（`chartTypeOf` / `buildChartOption` 分发）与 `src/charts/option-overrides.ts`（折线与柱状共用同一套受支持覆盖合并规则），均不从包入口导出；`ensureLineModules` 改为 `ensureChartModules(chart, renderer)`（非公开 API）。
- 控制器按运行期联合构建 option 与按需注册模块；主题 / 渲染器变化仍销毁重建，数据保留；`replaceMerge` 按稳定 series id 合并的规则不变。

#### 2.1 柱状图 option 语义

- 类目轴 + 数值轴：`xAxis.type='category'`、`boundaryGap=true`（柱条不贴边；折线图为 `false`，两者不得互相污染）；`yAxis.type='value'`。
- 缺失值（`null`）原样保留为 ECharts 缺失语义，不补 0；对齐后该类目无数据仍为 `null`。
- 负值原样进入系列数据，由数值轴渲染零轴以下区域；option 层不裁剪、不取绝对值。
- 单位格式化与折线图同一规则（`formatValue`），tooltip 与坐标轴一致；缺失值展示 `-`。
- `stack` 透传到系列；缺省为分组柱状。多系列才渲染图例，单系列与空数据不渲染。
- `optionOverrides` 仅深层合并 `grid` / `tooltip` / `legend` / `xAxis` / `yAxis` / `title`；系列、主题与渲染器不可覆盖（与 T02 一致）。
- 空数据：`series: []`、类目轴为空、无 NaN、无图例，不抛错。

### 3. 框架包导出面

| 入口 | 内容 |
| --- | --- |
| `.` | `LineChart`、`BarChart`、`useChart`、`sameLineConfig` / `sameBarConfig` / `sameChartConfig`、组件与 hook 类型、自 core 重新导出的共享类型（含 `BarChartConfig` / `LineChartConfig` / `AnyChartConfig` / `ChartType`） |
| `./line` | 仅折线图入口（组件 + hook + 类型），供按需加载 |
| `./bar` | 仅柱状图入口（组件 + hook + 类型），供按需加载 |
| `./style.css` | 容器基础样式（`.charts-line` 与 `.charts-bar`） |

- 两包仍不重新导出 `createChartController` / `buildLineOption` / `buildBarOption`（高级用法直接依赖 `@company/charts-core`）。
- 组件属性与折线图对等：`data` / `config` / `optionOverrides`；Vue `@point-click` 与 React `onPointClick` 共用 `ChartEvent`；React 另保留 `className` / `style` / `ref`。容器类名固定为 `charts-bar`。
- `useChart` 泛化为接收 `chart: ChartType`，折线与柱状走同一生命周期实现（挂载创建、卸载销毁、StrictMode / KeepAlive 适配、主题渲染器重建），保证两图表语义一致。

### 4. 示例与消费者

- 共享 fixture：`examples/fixtures/bar.json`，状态 `default` / `empty` / `missing` / `negative` / `single` / `updated`，每状态带 `expectedSeriesIds`；两框架示例读取同一文件，数据与点击载荷完全一致。
- 示例页：`examples/vue/bar.html`（`src/bar-main.ts` + `src/BarApp.vue`）与 `examples/react/bar.html`（`src/bar-main.tsx` + `src/BarApp.tsx`）；折线图页面与路由不变。
- 就绪协议不变（`ready` / `states` / `runState` / `getChecks`，自检 `single-instance` / `no-page-error` / `series-match` / `renderer-match`）。
- 测试钩子在 T03 形状上新增 `seriesData(): (number|null)[][]`（断言缺失值保持 `null`、负值不被裁剪），并为运行时 / 钩子新增可选 `hostSelector`（缺省 `.charts-line`），使同一页面可区分多个图表宿主。
- 消费者模板新增柱状图页面（`tests/consumers/{vue,react}/bar.html` 与对应入口），`tests/integration/packed-consumer-frameworks.test.ts` 覆盖 `./bar` 的 Node 导入、多页构建、真实渲染与点击载荷。

### 5. 需要 C / B 配合

1. 无新增依赖、无锁文件变化（柱状图复用既有 ECharts 按需模块）。
2. `packages/contracts` 的 `ExampleRef.requiredStates` 若需覆盖柱状图示例状态，按本文第 4 节的状态集合补充；当前 fixtures 未引用柱状图状态。
3. B 的 CLI 截图流程以 `ready` → `runState(state)` → `getChecks()` 驱动，柱状图示例状态名与折线图一致（`empty` / `missing` 等），可直接复用既有 manifest 状态定义。

### 6. 已知边界与后续

- 柱状图暂不提供 `orientation`（横向柱状）与 `barWidth` / `borderRadius` 专属配置；需要时通过 `optionOverrides` 或后续批次以兼容方式新增（升 PATCH / MINOR 按规则评估）。
- 图表类型在单个组件实例生命周期内固定；切换图表类型应改用对应组件（`LineChart` / `BarChart`），`config.chart` 不用于运行时切换。
- 饼图 / 散点 / 场景组件按同一模式扩展：core 增加图表入口与模块注册、框架包增加组件与子路径、fixtures 与示例同步、消费者与矩阵测试补充。

## 饼图协议（T09）

> 原文件：`2026-11-12-sdk-pie-chart-protocol.md`

## T09 第二批：双框架饼图 / 环形图公共接口对齐说明

日期：2026-11-12。负责人：A（SDK）。分支：`feat/t09-pie`。任务定义见 [实现计划 T09](../plans/2026-11-11-component-platform-implementation.md)；柱状图基线见本文件「柱状图协议（T09）」与 [柱状图验证记录](../verification/sdk-charts.md)。

本文是 T09 第二批（饼图 / 环形图）的接口对齐件，供 C（contracts / 根工具链）与 B（CLI / 消费者）评审。T09 后续批次（scatter / trend-card / ranking / proportion）按同一模式扩展，不改变本文已冻结的形状，也不改变第一批已冻结的折线与柱状形状。

### 1. 范围与前置

- 输入：T02 `@company/charts-core` 0.0.2、T03 双框架折线图、T09 第一批双框架柱状图（`ChartType` 联合已显式判别，`buildChartOption` 已按类型分发）。
- 本批交付：`@company/charts-core` 饼图 option 与图表类型联合扩展、`@company/charts-vue` / `@company/charts-react` 的 `PieChart` 与 `./pie` 子路径、双框架饼图示例（共享 `examples/fixtures/pie.json`）、消费者 `./pie` 验收。
- 不在本批：scatter / trend-card / ranking / proportion、ECharts 升级矩阵（T10）。柱状图的横向柱状、柱宽与圆角配置同样不在本批。

### 2. charts-core：图表类型联合扩展

| 类型 | 形状 |
| --- | --- |
| `ChartType` | `'line' \| 'bar' \| 'pie'` |
| `PieChartConfig` | `ChartConfig & { chart: 'pie'; donut?: boolean }` |
| `PieChartOption` | `ComposeOption<PieSeriesOption \| ChartComponentOption>` |
| `AnyChartConfig` | `LineChartConfig \| BarChartConfig \| PieChartConfig`（`createChartController` 入口） |

- `chart` 在 `PieChartConfig` 中为必填判别字段，与柱状图一致：框架组件在缺省配置时注入 `{ chart: 'pie' }`，调用方显式传配置时必须带该字段。
- `chart` 在 `LineChartConfig` 中仍可选，T02/T03 既有调用方行为不变。
- 新增导出：`buildPieOption`；`buildLineOption` / `buildBarOption` / `createChartController` / `ChartData` / `ChartEvent` / `SupportedOptionOverrides` 等既有导出的语义不变。
- 内部新增 `src/charts/pie.ts`；`src/charts/index.ts` 的 `chartTypeOf` / `buildChartOption` 增加 `'pie'` 分支；`src/engine/modules.ts` 的 `ensureChartModules('pie', renderer)` 注册 `PieChart` + `Tooltip` + `Legend` + `Title` + 指定渲染器（饼图无坐标轴，不注册 `Grid` 与轴组件）。
- `src/format.ts` 新增 `formatPercent(value, total)`：总量不可算（`total <= 0`）或值缺失时返回 `null`，由调用方省略占比，禁止产出 `NaN`。

#### 2.1 饼图 option 语义

- **数据复用 `ChartData`**：`series[].points[].x` 为扇形名称，`points[].y` 为数值。一个 `ChartSeries` 对应一圈（一环），多系列为**同心嵌套环**，外环在前（`series[0]` 最外）。
- **缺失值**（`null`）原样保留为 `value: null`，ECharts 不渲染该扇形；不补 0、不参与占比分母。
- **负值拒绝**：饼图角度没有负值语义，`buildPieOption` 对任一负值抛出 `ChartDataError`（`path` 指向出错点），与折线 / 柱状图的负值透传规则显式区分。
- **空数据**：`series: []` → 空系列、无图例、JSON 不含 `NaN`，不抛错。
- **半径**：外半径固定 `70%`；`n` 个系列时每环带宽 `70%/n`。`donut: true` 时从内侧预留 `35%`（外半径的 50%）作为内孔，其余规则不变——**donut 只改变内半径语义**，不影响数据、角度顺序、图例规则与占比口径。`donut` 缺省为 `false`（实心饼图）。
- **图例**：多系列（`series.length > 1`）才渲染，单系列与空数据不渲染；单系列靠扇形标签说明。
- **占比格式化**：`total` 为全部系列非缺失值之和。`total > 0` 时 tooltip 与标签展示 `值（xx.x%）`（占比固定 1 位小数）；`total <= 0`（全零或全缺失）时只展示值，不展示占比，不产出 `NaN`。
- **tooltip**：`trigger: 'item'`，`formatter` 输出 `名称: 值（占比）`。
- **标签**：`label.formatter` 输出 `名称\n值（占比）`；颜色取自主题文本色。
- **emphasis**：不显式设置，使用 ECharts 饼图默认的扇形外扩交互（与折线 / 柱状的 `focus: 'series'` 显式区分）。
- **optionOverrides**：饼图只深层合并 `tooltip` / `legend` / `title`；`grid` / `xAxis` / `yAxis` 对饼图无意义，合并不生效（显式规则，便于测试断言）。系列、主题与渲染器仍不可覆盖。

#### 2.2 控制器与生命周期

- 控制器按运行期联合分发：`chartTypeOf({chart:'pie'})` → `'pie'`；`update` 仍按稳定 series id 以 `replaceMerge: ['series']` 合并，删减系列不残留。
- 主题 / 渲染器变化仍销毁重建，数据保留；零宽高 / 隐藏容器等待 `ResizeObserver`；`dispose` 幂等。以上与折线 / 柱状共用同一实现，无饼图专属分支。
- 图表类型在单个组件实例生命周期内固定，`config.chart` 不用于运行时切换。

### 3. 框架包导出面

| 入口 | 内容 |
| --- | --- |
| `.` | `LineChart`、`BarChart`、`PieChart`、`useChart`、`sameLineConfig` / `sameBarConfig` / `samePieConfig` / `sameChartConfig`、组件与 hook 类型、自 core 重新导出的共享类型（含 `PieChartConfig`） |
| `./pie` | 仅饼图入口（组件 + hook + 类型），供按需加载 |
| `./style.css` | 容器基础样式（`.charts-line` / `.charts-bar` / `.charts-pie`） |

- 两包仍不重新导出 `createChartController` / `buildLineOption` / `buildBarOption` / `buildPieOption`。
- 组件属性与折线 / 柱状对等：`data` / `config` / `optionOverrides`；Vue `@point-click` 与 React `onPointClick` 共用 `ChartEvent`；React 另保留 `className` / `style` / `ref`。容器类名固定为 `charts-pie`。
- `useChart` 的 `chart` 参数接受 `'pie'`；`CHART_CONFIG_FIELDS.pie = ['donut']`，`defaultConfig('pie') = { chart: 'pie' }`；折线与柱状字段不变。
- 新增 `samePieConfig(a, b)`，与 `sameLineConfig` / `sameBarConfig` 同构。

### 4. 示例与消费者

- 共享 fixture：`examples/fixtures/pie.json`，每状态带 `expectedSeriesIds` 与 `donut`。环形图族 `default` / `empty` / `missing` / `zero-total` / `nested` / `updated`（`donut: true`）与实心饼图族 `solid` / `solid-empty` / `solid-missing` / `solid-zero-total` / `solid-nested`（`donut: false`）数据一一对应，只差内半径；两框架示例读取同一文件，数据与点击载荷完全一致。
- 示例页：`examples/vue/pie.html`（`src/pie-main.ts` + `src/PieApp.vue`）与 `examples/react/pie.html`（`src/pie-main.tsx` + `src/PieApp.tsx`）；`donut` 由状态自带（缺省 `true`），示例同时覆盖环形图与实心饼图，`donut` 变化触发控制器重建。
- 就绪协议不变（`ready` / `states` / `runState` / `getChecks`，自检 `single-instance` / `no-page-error` / `series-match` / `renderer-match`）。系列快照需包含 `radius`：`donut` 切换只改半径不改数据，漏掉它会让实心 / 环形之间的状态切换永远等不到变化而超时。
- 测试钩子增强（两框架 `src/example/runtime.ts` 同步修改，服务测试也服务消费者）：
  - `seriesData()` 兼容饼图数据项（`{name, value}` 取 `value`），缺失仍为 `null`；
  - `pointClientPosition(seriesIndex, dataIndex)` 泛化：有坐标轴时走 `convertToPixel`（折线 / 柱状），无坐标轴时回退到扇形几何中心（饼图 / 环形图），页面代码无需按图表类型分叉；
  - `seriesRadius(seriesIndex)` 返回 option 里的内外半径（百分比字符串）；
  - `sectorRadii(seriesIndex, dataIndex)` 返回扇形在画布上的实际内外半径（像素）——option 里的半径只是声明值，实心饼图必须由渲染几何证明内半径为 0。
- 消费者模板新增饼图页面（`tests/consumers/{vue,react}/pie.html` 与对应入口），`tests/integration/packed-consumer-frameworks.test.ts` 覆盖 `./pie` 的 Node 导入、多页构建、真实渲染与点击载荷。
- `vite.config.ts`（两示例 + 两消费者 + `charts-vue` 库入口）显式登记 `pie` 入口。

### 5. 需要 C / B 配合

1. 无新增依赖、无锁文件变化（饼图复用既有 ECharts 按需模块）。
2. `packages/contracts` 的 `ExampleRef.requiredStates` 若需覆盖饼图示例状态，按本文第 4 节的状态集合补充；当前 fixtures 未引用饼图状态。
3. B 的 CLI 截图流程以 `ready` → `runState(state)` → `getChecks()` 驱动；饼图状态名与折线 / 柱状图一致（`empty` / `missing` 等），`zero-total` / `nested` 与 `solid-*` 五个名字是饼图新增状态名，manifest 状态定义如需覆盖饼图示例须补充这些名字。

### 6. 已知边界与后续

- 饼图暂不提供 `roseType`（南丁格尔玫瑰）、`minAngle`、自定义内半径与环形间距配置；需要时通过 `optionOverrides` 或后续批次以兼容方式新增（升 PATCH / MINOR 按规则评估）。
- 实心饼图（`donut` 缺省或 `false`）的渲染已由浏览器矩阵覆盖（半径、扇形几何、嵌套环、缺失值、零总量、空数据与点击载荷）；尚未覆盖的是「空数据 + 控制器重建」这一组合：zrender 在没有可绘制内容时不创建画布，此时 `single-instance` 与 `renderer-match` 两项自检会失败。示例测试因此先经 `solid` 再切 `solid-empty`，让最后一步不发生重建，与环形图空数据用例同一口径。若要让自检容忍空数据，需改 `collectChecks` 的判定（把「恰好一个绘制面」放宽为「至多一个」），那会同时改变 B 的 CLI 所依赖的协议语义，须先对齐再动。
- 饼图不接受负值（见 2.1）；若后续要展示盈亏构成等含负值场景，应在 core 增加显式的正值化或正负分栏语义，不得静默取绝对值。
- 散点 / 场景组件按同一模式扩展：core 增加图表入口与模块注册、框架包增加组件与子路径、fixtures 与示例同步、`component-matrix` 与消费者验收补充。
- `pointClientPosition` 的扇形几何回退依赖 zrender 显示列表（`type === 'sector'` 的 `shape.cx/cy/r0/r/startAngle/endAngle`）与系列顺序，属测试钩子内部实现，不进契约；若 ECharts 升级后该结构变化，T10 兼容矩阵会暴露。

## 散点图协议（T09）

> 原文件：`2026-11-12-sdk-scatter-chart-protocol.md`

## T09 第三批：双框架散点图公共接口对齐说明

日期：2026-11-12。负责人：A（SDK）。分支：`feat/t09-scatter`。任务定义见 [实现计划 T09](../plans/2026-11-11-component-platform-implementation.md)；柱状图与饼图基线见本文件对应章节，验证证据见 [T09 第三批验证记录](../verification/sdk-charts.md)。

本文是 T09 第三批（散点图）的接口对齐件，供 C（contracts / 根工具链）与 B（CLI / 消费者）评审。T09 后续批次（trend-card / ranking / proportion）按同一模式扩展，不改变本文已冻结的形状，也不改变前两批已冻结的折线、柱状与饼图形状。

### 1. 范围与前置

- 输入：T02 `@company/charts-core` 0.0.3、T03 双框架折线图、T09 第一批双框架柱状图（0.0.2）、T09 第二批双框架饼图 / 环形图（0.0.3，`ChartType` 联合已显式判别，`buildChartOption` 已按类型分发）。
- 本批交付：`@company/charts-core` 散点图 option 与图表类型联合扩展（0.0.4）、`@company/charts-vue` / `@company/charts-react` 的 `ScatterChart` 与 `./scatter` 子路径、双框架散点图示例（共享 `examples/fixtures/scatter.json`）、消费者 `./scatter` 验收、示例就绪协议的重复状态幂等修复。
- 不在本批：trend-card / ranking / proportion、`symbolSize` 等散点专属配置、ECharts 升级矩阵（T10）。

### 2. charts-core：图表类型联合扩展

| 类型 | 形状 |
| --- | --- |
| `ChartType` | `'line' \| 'bar' \| 'pie' \| 'scatter'` |
| `ScatterChartConfig` | `ChartConfig & { chart: 'scatter'; xAxisName?: string; yAxisName?: string }` |
| `ScatterChartOption` | `ComposeOption<ScatterSeriesOption \| ChartComponentOption>` |
| `AnyChartConfig` | `LineChartConfig \| BarChartConfig \| PieChartConfig \| ScatterChartConfig`（`createChartController` 入口） |

- `chart` 在 `ScatterChartConfig` 中为必填判别字段，与柱状图、饼图一致：框架组件在缺省配置时注入 `{ chart: 'scatter' }`，调用方显式传配置时必须带该字段。
- `chart` 在 `LineChartConfig` 中仍可选，T02/T03 既有调用方行为不变。
- 新增导出：`buildScatterOption`；`buildLineOption` / `buildBarOption` / `buildPieOption` / `createChartController` / `ChartData` / `ChartEvent` / `SupportedOptionOverrides` 等既有导出的语义不变。
- 内部新增 `src/charts/scatter.ts`；`src/charts/index.ts` 的 `chartTypeOf` / `buildChartOption` 增加 `'scatter'` 分支；`src/engine/modules.ts` 的 `ensureChartModules('scatter', renderer)` 注册 `ScatterChart` + `Grid` + `Tooltip` + `Legend` + `Title` + 指定渲染器（散点图是双数值轴图表，坐标轴组件全部需要）。

#### 2.1 散点图 option 语义

- **数据复用 `ChartData`**：`points[].x` 为数值轴坐标，`points[].y` 为数值；系列数据项为 `[x, y]` 数值对（与折线 / 柱状的「类目 + 数值」显式区分）。
- **x 必须为数值**：散点图 x 轴为数值轴，字符串 x 没有坐标语义，`buildScatterOption` 对任一非数值 x 抛 `ChartDataError`（`path` 指向出错点）。共享规范化（重复 id、NaN y 等）规则不变。
- **缺失值**（`null`）原样保留为 `[x, null]`，ECharts 不渲染该符号；不补 0、不参与任何聚合（实测 zrender 中该符号不产生 path 元素）。
- **负值透传**：x / y 负值原样进入数据项，由数值轴自行渲染零轴以下区域；option 层不裁剪、不取绝对值（与折线 / 柱状一致，与饼图的负值拒绝显式区分）。
- **空数据**：`series: []` → 空系列、无图例、JSON 不含 `NaN`，不抛错。
- **单位口径**：`unit` 只作用于 y 轴与 tooltip 的 y（与折线 / 柱状「unit 描述被度量数值」的口径一致）；x 轴标签与 tooltip 的 x 按 `formatValue(value)` 无单位格式化（千分位分组、0 位小数）。
- **tooltip**：`trigger: 'item'`，`formatter` 输出 `名称: (x, y)`；y 缺失时输出 `名称: (x, -)`。
- **图例**：多系列（`series.length > 1`）才渲染，单系列与空数据不渲染。
- **坐标轴**：`xAxis.type='value'`、`yAxis.type='value'`，均显式设置 `axisLabel.formatter` 保证截图可复现；y 轴带分割线，x 轴不带；不设置 `boundaryGap`（散点图没有类目带，与柱状图的 `boundaryGap: true` 显式区分）。
- **emphasis**：`focus: 'series'`，与折线 / 柱状一致。
- **optionOverrides**：散点图合并全部坐标轴类字段 `grid` / `tooltip` / `legend` / `xAxis` / `yAxis` / `title`；系列、主题与渲染器仍不可覆盖。

#### 2.2 控制器与事件语义

- 控制器按运行期联合分发：`chartTypeOf({chart:'scatter'})` → `'scatter'`；`update` 仍按稳定 series id 以 `replaceMerge: ['series']` 合并，删减系列不残留；主题 / 渲染器变化仍销毁重建，数据保留；零宽高 / 隐藏容器等待 `ResizeObserver`；`dispose` 幂等。以上与既有图表共用同一实现，无散点专属分支。
- **点击载荷扩展**（本批对 `ChartEvent` 的唯一语义变化）：散点图数据项为 `[x, y]` 数值对，ECharts 点击参数 `params.value` 即该数组，控制器将其原样放入 `ChartEvent.value`（`value: [x, y]`，x / y 均为数值，y 缺失时为 `null`）。折线 / 柱状 / 饼图的 `[名称, 值]` 载荷形状与行为不变（控制器按 `params.value` 是否为数组显式分路，实测 `params.name` 对散点为 `''`，因此数值对路径不依赖 name）。
- 图表类型在单个组件实例生命周期内固定，`config.chart` 不用于运行时切换。

### 3. 框架包导出面

| 入口 | 内容 |
| --- | --- |
| `.` | `LineChart`、`BarChart`、`PieChart`、`ScatterChart`、`useChart`、`sameLineConfig` / `sameBarConfig` / `samePieConfig` / `sameScatterConfig` / `sameChartConfig`、组件与 hook 类型、自 core 重新导出的共享类型（含 `ScatterChartConfig`） |
| `./scatter` | 仅散点图入口（组件 + hook + 类型），供按需加载 |
| `./style.css` | 容器基础样式（`.charts-line` / `.charts-bar` / `.charts-pie` / `.charts-scatter`） |

- 两包仍不重新导出 `createChartController` / `buildScatterOption`。
- 组件属性与折线 / 柱状 / 饼图对等：`data` / `config` / `optionOverrides`；Vue `@point-click` 与 React `onPointClick` 共用 `ChartEvent`；React 另保留 `className` / `style` / `ref`。容器类名固定为 `charts-scatter`。
- `useChart` 的 `chart` 参数接受 `'scatter'`；`CHART_CONFIG_FIELDS.scatter = ['xAxisName', 'yAxisName']`，`defaultConfig('scatter') = { chart: 'scatter' }`；折线、柱状与饼图字段不变。
- 新增 `sameScatterConfig`，与 `sameLineConfig` / `sameBarConfig` / `samePieConfig` 同构。

### 4. 示例与消费者

- 共享 fixture：`examples/fixtures/scatter.json`，状态 `default` / `empty` / `missing` / `negative` / `single` / `updated`，每状态带 `expectedSeriesIds`；两框架示例读取同一文件，数据与点击载荷完全一致。
- 示例页：`examples/vue/scatter.html`（`src/scatter-main.ts` + `src/ScatterApp.vue`）与 `examples/react/scatter.html`（`src/scatter-main.tsx` + `src/ScatterApp.tsx`）；示例固定 `{ chart: 'scatter', theme: 'light', renderer: 'canvas', animation: false }`，不带 unit。
- 就绪协议不变（`ready` / `states` / `runState` / `getChecks`，自检 `single-instance` / `no-page-error` / `series-match` / `renderer-match`），另有一项协议修复：**`runState` 重复应用当前已激活状态时幂等返回**（状态→数据映射确定，重复应用不产生新快照；修复前会等待永不出现的变化而超时——CLI 截图流程总是先 `runState('default')`，驱动示例页必现）。该修复同时作用于折线 / 柱状 / 饼图示例页，与饼图实心批次的就绪协议改动（系列快照含 radius）叠加后浏览器矩阵 71 项全过，确认无回归。
- 测试钩子增强（两框架 `src/example/runtime.ts` 同步修改，服务测试也服务消费者）：
  - `seriesData()` 兼容 `[x, y]` 数值对（取 y，缺失仍为 `null`）；
  - `pointClientPosition(seriesIndex, dataIndex)` 泛化：数据项为数组时 x 取数据项自身坐标（散点图双数值轴），否则按类目轴取 x（折线 / 柱状），无坐标轴时回退扇形几何中心（饼图）——页面代码无需按图表类型分叉。
- 消费者模板新增散点图页面（`tests/consumers/{vue,react}/scatter.html` 与对应入口），`tests/integration/packed-consumer-frameworks.test.ts` 覆盖 `./scatter` 的 Node 导入、多页构建、真实渲染与点击载荷（`{seriesId:'revenue', dataIndex:0, value:[1,120], nativeType:'click'}`）。
- `vite.config.ts`（两示例 + 两消费者 + `charts-vue` 库入口）显式登记 `scatter` 入口。

### 5. 需要 C / B 配合

#### 5.1 候选包（0.0.4，`feat/t09-scatter` 分支）

候选 tarball 由 `pnpm pack` 冻结（Linux 复现环境，Node `26.13.0` / pnpm `12.18.0`），摘要如下，供 B 的材料生成接入与核对；**B 应在自己的工作树重新冻结并以新摘要贯穿自己的链路**（同一份 tarball 的 SHA-256 必须贯穿安装、截图、报告与上传）：

| 包 | 版本 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| `@company/charts-core` | 0.0.4 | 25,159 | `e1227694c30c74478bb4f18c5d6e773e91d1f49c968f2163cb9dce284e3122b6` |
| `@company/charts-vue` | 0.0.4 | 5,173 | `ae0b42cd74b682387d93f0278aa53a9bb8f8666936c06d6b46f25dd7d2b1bc74` |
| `@company/charts-react` | 0.0.4 | 9,313 | `a568e79efa3bb36227bf5811b472e6e195f1de23d802193440efc8a6cb84f50f` |

0.0.3 → 0.0.4 为兼容变更（0.x 阶段按规则升 PATCH），无新增依赖、锁文件不变（`workspace:*` 协议）。

#### 5.2 B：CLI 发布材料生成实现清单

当前 `packages/component-cli/src/local/manifest.ts` 的 `ComponentName = 'line' | 'bar'`，Bundle 入口只生成 line / bar 材料；SDK 0.0.3 起已有 `./pie`、本批再增 `./scatter`，**平台 API 的逐导出覆盖检查会拒绝未覆盖全部导出的 Bundle**（该拒绝行为已由 T05 实测记录，不得放宽）。需要 B 至少完成以下改动：

1. `manifest.ts`：
   - `ComponentName` 扩展为 `'line' | 'bar' | 'pie' | 'scatter'`；`components` 缺省值建议改为四者全量（与 API 的逐导出覆盖要求对齐）。
   - 入口文件名映射：`component === 'line' ? 'index.html' : \`${component}.html\``（bar / pie / scatter 均已有消费者页面，由 A 交付）。
   - `exportName` 映射补 `'PieChart'` / `'ScatterChart'`（可统一为按 componentId 首字母大写的映射表）。
   - docs 文案映射补「饼图 / 环形图」与「散点图」。
   - fixture 读取路径 `examples/fixtures/${component}.json` 已泛化，无需改动；`pie.json` 与 `scatter.json` 均已存在。
2. `capture.ts`（可选增强）：容器尺寸探测的选择器链当前为 `.charts-line` / `.charts-bar` / `.charts-pie` / `.chart-frame` / `#chart` / `#app`，散点页经 `.chart-frame` 已可探测；建议补 `.charts-scatter` 使探测更直接。
3. B 侧测试同步：`tests/unit/release-bundle.test.ts`、`tests/integration/cli-bundle.test.ts` 中硬编码的组件清单需覆盖 pie / scatter。
4. 状态名：若 Bundle 需要覆盖示例页多于 `default` 的状态，`ExampleRef.requiredStates` 与 manifest 状态定义需补充散点状态名（`negative` / `single`）与饼图状态名（`zero-total` / `nested`）；当前 fixtures 未被 manifest 引用，不影响默认流程。
5. 就绪协议驱动示例页时依赖本批的 `runState` 幂等修复（见第 4 节）；驱动消费者页面不依赖（消费者页 `runState` 为无操作）。

#### 5.3 C：contracts

- 无 schema 变化：`ComponentExample` / `CheckResult` / `ChartEvent`（payload 结构未变，仅散点取值口径为 `[x, y]`）/ `ExampleRef` / `ScreenshotRef` 形状均未变。
- 若 `ExampleRef.requiredStates` 需要覆盖 pie / scatter 示例状态，按各自 fixture 的状态集合补充（pie：`zero-total` / `nested`；scatter：`negative` / `single`）。

### 6. 已知边界与后续

- 散点图暂不提供 `symbolSize` / `symbol` / `itemStyle` 等系列级配置（系列不可通过 `optionOverrides` 覆盖）；需要时以兼容方式新增配置字段（升 PATCH / MINOR 按规则评估）。
- x 轴标签固定 0 位小数、无单位；小数 x 的轴标签会取整展示，需要小数刻度时通过 `optionOverrides.xAxis.axisLabel` 自定义。
- 数值轴的 `min` / `max` / `scale` 未做成配置字段，当前经 `optionOverrides.xAxis` / `yAxis` 合并设置。
- trend-card / ranking / proportion 按同一模式扩展：core 增加场景入口与模块注册、框架包增加组件与子路径、fixtures 与示例同步、消费者与矩阵测试补充。
- 折线与柱状图的模块注册未包含 `Title` / `Legend`（折线）/ `Title`（柱状）组件，而其 `optionOverrides` 白名单允许对应键——这是 T02/T09 第一批的既有边界，本批未改动以免影响既有产物体积基线；建议由 C / B 在 T09 收口时统一评估补齐（补齐后需重跑消费者体积护栏）。散点图本批即按「白名单 = 已注册组件」实现（含 `Title`）。

## 趋势卡片协议（T09）

> 原文件：`2026-11-12-sdk-trend-card-protocol.md`

## T09 第四批：双框架趋势卡片（trend-card）公共接口对齐说明

日期：2026-11-12。负责人：A（SDK）。分支：`feat/t09-trend`。任务定义见 [实现计划 T09](../plans/2026-11-11-component-platform-implementation.md)；前序折线、柱状、饼图与散点基线见本文件对应章节，验证证据见 [T09 第四批验证记录](../verification/sdk-charts.md)。

本文是 T09 第四批（趋势卡片，T09 第一个「组合场景」）的接口对齐件，供 C（contracts / 根工具链）与 B（CLI / 消费者）评审。T09 后续批次（ranking / proportion）按同一模式扩展，不改变本文已冻结的形状，也不改变前三批已冻结的折线、柱状、饼图与散点形状。

### 1. 范围与前置

- 输入：T02 `@company/charts-core` 0.0.3、T03 双框架折线图、T09 第一批柱状图（0.0.2）、第二批饼图 / 环形图（0.0.3）、第三批散点图（0.0.4，`ChartType` 联合已含 `'scatter'`，`buildChartOption` 已按类型分发）。
- 本批交付：`@company/charts-core` 趋势卡片 option 与图表类型联合扩展（0.0.5）、`@company/charts-vue` / `@company/charts-react` 的 `TrendCard` 与 `./trend-card` 子路径、双框架趋势卡片示例（共享 `examples/fixtures/trend-card.json`）、消费者 `./trend-card` 验收。
- 不在本批：ranking / proportion（T09 后续组合场景）、`symbolSize` 等散点专属配置、ECharts 升级矩阵（T10）。
- 趋势卡片是 T09 计划中的第一个「组合场景」：它在单一图表实例内组合**数值摘要**（当前值 / 前期值 / 变化）与**迷你趋势线（sparkline）**，复用 T02 起的数据与事件约定，不引入新的数据协议。

### 2. charts-core：图表类型联合扩展

| 类型 | 形状 |
| --- | --- |
| `ChartType` | `'line' \| 'bar' \| 'pie' \| 'scatter' \| 'trend-card'` |
| `TrendCardConfig` | `ChartConfig & { chart: 'trend-card'; title?: string; previousValue?: number \| null }` |
| `TrendCardOption` | `ComposeOption<LineSeriesOption \| ChartComponentOption \| GraphicComponentOption>` |
| `AnyChartConfig` | 前述四种配置联合再并上 `TrendCardConfig`（`createChartController` 入口） |
| `TrendSummary` | `{ current: number \| null; previous: number \| null; delta: number \| null; deltaPercent: number \| null; direction: 'up' \| 'down' \| 'flat' \| 'none' }` |

- `chart` 在 `TrendCardConfig` 中为必填判别字段，与柱状图、饼图、散点图一致：框架组件在缺省配置时注入 `{ chart: 'trend-card' }`，调用方显式传配置时必须带该字段。
- 新增导出：`buildTrendCardOption`、`computeTrendSummary`；`buildLineOption` / `buildBarOption` / `buildPieOption` / `buildScatterOption` / `createChartController` / `ChartData` / `ChartEvent` / `SupportedOptionOverrides` 等既有导出的语义不变。
- 内部新增 `src/charts/trend-card.ts`；`src/charts/index.ts` 的 `chartTypeOf` / `buildChartOption` 增加 `'trend-card'` 分支；`src/engine/modules.ts` 的 `ensureChartModules('trend-card', renderer)` 注册 `LineChart` + `Grid` + `Tooltip` + `Legend` + `Graphic` + 指定渲染器（趋势卡片是类目轴图表，坐标轴组件全部需要；`Graphic` 供数值摘要文本使用）。

#### 2.1 趋势卡片数值语义（`computeTrendSummary`）

- **数据复用 `ChartData`**：`points[].x` 为类目轴坐标（时间 / 期间标签），`points[].y` 为数值；与折线 / 柱状同一套类目轴与缺失值规则。
- **当前值**：取**第一个系列**（`series[0]`）中**最后一个非缺失值**（自末尾向前找第一个 `y !== null`）；没有可用值时 `current = null`。多系列时全部系列都绘成 sparkline，但摘要「当前值」只来自第一个系列（主要指标）。
- **前期值**：来自 `config.previousValue`；`undefined` / `null` / `NaN` 一律归一为 `previous = null`（视为无对比基线）。
- **变化量 / 变化率**：`current` 与 `previous` 均可算时 `delta = current - previous`；`previous !== 0` 时 `deltaPercent = (delta / Math.abs(previous)) * 100`（取基线绝对值，避免负基线导致方向反转）。任一不可算时对应字段为 `null`。
- **方向**：`delta === null → 'none'`；`delta > 0 → 'up'`；`delta < 0 → 'down'`；`delta === 0 → 'flat'`。
- **共享规范化不变**：重复 id、`NaN` y 等仍抛 `ChartDataError`；缺失值（`null`）不补 0、不参与当前值取末的逻辑（被跳过）。

#### 2.2 趋势卡片 option 语义

- **sparkline**：每个系列一条 `line` 系列，`smooth: true`、`areaStyle: { opacity: 0.15 }`（用系列自身色）、`showSymbol: true` + `symbolSize: 5`（保证符号可点击、可见）；系列 `id` / `name` 稳定，`emphasis: { focus: 'series' }`。
- **坐标轴隐藏但仍建坐标系**：`xAxis.type='category'`、`yAxis.type='value'`，均 `show: false`（卡片观感），但坐标系仍注册，`convertToPixel` 可用（点击测试钩子无需按图表类型分叉）。
- **数值摘要在 `graphic`**：`graphic` 文本元素自上而下三区——标题（`config.title`，小号 muted）、当前值（`formatValue(current, unit)`，大号加粗，`current === null` 时显示「暂无数据」）、meta 行（rich text：`前期 formatValue(previous)` 为 muted，`▲/▼ |delta| (|deltaPercent|%)` 按方向上绿 / 下红 / 平 muted）。`previous` 与 `delta` 均不可算时不渲染 meta 行。
- **空数据**：`series: []` → 无 sparkline 系列、`graphic` 显示「暂无数据」、无 meta 行，JSON 不含 `NaN`，不抛错。
- **单位口径**：`unit` 作用于当前值、前期值、变化量与 sparkline 的 y 轴 / tooltip（与折线 / 柱状一致）。
- **tooltip**：`trigger: 'axis'`，`valueFormatter` 用 `formatValue(value, unit)`（与折线一致）。
- **图例**：多系列（`series.length > 1`）才渲染，单系列与空数据不渲染。
- **optionOverrides**：趋势卡片合并全部坐标轴类字段 `grid` / `tooltip` / `legend` / `xAxis` / `yAxis` / `title`（默认白名单）；系列、主题、渲染器与 `graphic` 不可覆盖。

#### 2.3 控制器与事件语义

- 控制器按运行期联合分发：`chartTypeOf({chart:'trend-card'})` → `'trend-card'`；`update` / `setPresentation` / `dispose` / `ResizeObserver` 等待与既有图表共用同一实现，无趋势卡片专属分支。
- **点击载荷不变**：sparkline 为 `line` 系列，数据项为对齐后的数值（非数组），`params.value` 为单一数值，`ChartEvent.value` 走 `[类目, 值]` 路径，与折线 / 柱状同构（如 `{seriesId:'active', dataIndex:2, value:['周三',180], nativeType:'click'}`）。控制器 `eventValue` 无需改动。
- 图表类型在单个组件实例生命周期内固定，`config.chart` 不用于运行时切换。

### 3. 框架包导出面

| 入口 | 内容 |
| --- | --- |
| `.` | `LineChart`、`BarChart`、`PieChart`、`ScatterChart`、`TrendCard`、`useChart`、`sameLineConfig` / `sameBarConfig` / `samePieConfig` / `sameScatterConfig` / `sameTrendCardConfig` / `sameChartConfig`、组件与 hook 类型、自 core 重新导出的共享类型（含 `TrendCardConfig`） |
| `./trend-card` | 仅趋势卡片入口（组件 + hook + 类型），供按需加载 |
| `./style.css` | 容器基础样式（`.charts-line` / `.charts-bar` / `.charts-pie` / `.charts-scatter` / `.charts-trend-card`） |

- 两包仍不重新导出 `createChartController` / `buildTrendCardOption` / `computeTrendSummary`。
- 组件属性与既有图表对等：`data` / `config` / `optionOverrides`；Vue `@point-click` 与 React `onPointClick` 共用 `ChartEvent`；React 另保留 `className` / `style` / `ref`。容器类名固定为 `charts-trend-card`。
- `useChart` 的 `chart` 参数接受 `'trend-card'`；`CHART_CONFIG_FIELDS['trend-card'] = ['title', 'previousValue']`，`defaultConfig('trend-card') = { chart: 'trend-card' }`；既有图表字段不变。
- 新增 `sameTrendCardConfig`，与 `sameLineConfig` / `sameBarConfig` / `samePieConfig` / `sameScatterConfig` 同构。`title` / `previousValue` 变化走与主题无关的「销毁重建以应用新 option 语义」路径，数据由当前 props 保留。

### 4. 示例与消费者

- 共享 fixture：`examples/fixtures/trend-card.json`，状态 `default` / `empty` / `missing` / `single` / `no-previous` / `updated` / `down`，每状态带 `expectedSeriesIds`；两框架示例读取同一文件，数据与点击载荷完全一致。
- 示例页：`examples/vue/trend-card.html`（`src/trend-card-main.ts` + `src/TrendCardApp.vue`）与 `examples/react/trend-card.html`（`src/trend-card-main.tsx` + `src/TrendCardApp.tsx`）；示例固定 `{ chart: 'trend-card', theme: 'light', renderer: 'canvas', animation: false }` 与 `previousValue`，卡片容器固定高度（保证 graphic 布局与截图可复现）。
- 就绪协议不变（`ready` / `states` / `runState` / `getChecks`，自检 `single-instance` / `no-page-error` / `series-match` / `renderer-match`），沿用第三批的 `runState` 重复应用幂等修复。空状态经 `update` 到达（非重建），保留 1 个画布。
- 测试钩子无需改动：`seriesData()` 已兼容数值系列；`pointClientPosition` 对类目轴数值系列按类目取 x，散点图的 `[x, y]` 泛化不影响趋势卡片。
- 消费者模板新增趋势卡片页面（`tests/consumers/{vue,react}/trend-card.html` 与对应入口），`tests/integration/packed-consumer-frameworks.test.ts` 覆盖 `./trend-card` 的 Node 导入、多页构建、真实渲染与点击载荷。
- `vite.config.ts`（两示例 + 两消费者 + `charts-vue` 库入口）显式登记 `trend-card` 入口。

### 5. 需要 C / B 配合

#### 5.1 候选包（0.0.5，`feat/t09-trend` 分支）

候选 tarball 由 `pnpm pack` 冻结（Linux 复现环境，Node `26.13.0` / pnpm `12.18.0`），摘要如下，供 B 的材料生成接入与核对；**B 应在自己的工作树重新冻结并以新摘要贯穿自己的链路**。

| 包 | 版本 | 字节 | SHA-256 |
| --- | --- | --- | --- |
| `@company/charts-core` | 0.0.5 | 30,254 | `eb3b615969e4f8f882505813473056544a7db30b5bb7813037f3d7e972e7a87d` |
| `@company/charts-vue` | 0.0.5 | 5,686 | `45dac9436e0074aa885d04254652f7ac98b070a41dcbf91a510a0e53bde88856` |
| `@company/charts-react` | 0.0.5 | 10,300 | `c95c693125db8b903471fe66f3c5fd915387e7da8aa965b502c23b2f5f58a463` |0.0.4 → 0.0.5 为兼容变更（0.x 阶段按规则升 PATCH），无新增依赖、锁文件不变（`workspace:*` 协议）。

#### 5.2 B：CLI 发布材料生成实现清单

沿用 本文件「散点图协议（T09）」第 5.2 节 的同一缺口：`packages/component-cli/src/local/manifest.ts` 的 `ComponentName` 仍需从 `'line' | 'bar'` 扩展到含 `pie` / `scatter` / `trend-card`，否则平台 API 的逐导出覆盖检查会拒绝未覆盖全部导出的 Bundle。trend-card 需要 B 至少补充：

1. `ComponentName` 增加 `'trend-card'`；入口文件名 `trend-card.html`（消费者页由 A 交付）。
2. `exportName` 映射补 `'TrendCard'`。
3. docs 文案映射补「趋势卡片」。
4. `capture.ts` 容器尺寸探测选择器链建议补 `.charts-trend-card`（当前经 `.chart-frame` 已可探测）。
5. 状态名：若 Bundle 需覆盖示例多于 `default` 的状态，补充趋势卡片状态名（`missing` / `single` / `no-previous` / `down`）；当前 fixtures 未被 manifest 引用，不影响默认流程。

#### 5.3 C：contracts

- 无 schema 变化：`ComponentExample` / `CheckResult` / `ChartEvent`（payload 结构未变，趋势卡片取 `[类目, 值]`）/ `ExampleRef` / `ScreenshotRef` 形状均未变。
- 若 `ExampleRef.requiredStates` 需要覆盖趋势卡片示例状态，按 fixture 状态集合补充。

### 6. 已知边界与后续

- 趋势卡片「当前值」口径固定为第一个系列最后一个非缺失值，「前期值」来自 `config.previousValue`；不做聚合口径（求和 / 均值）配置，避免在组件内猜业务指标口径（与 proportion 的同一原则）。需要其它口径时以兼容方式新增配置字段并评估版本。
- sparkline 恒开启，不提供开关；卡片标题、单位、主题 / 渲染器、动画均沿用 `ChartConfig` 与既有语义。
- 数值摘要布局基于固定卡片高度的像素定位，示例使用固定高度保证截图可复现；宿主自行缩放容器时 graphic 文本位置随图表尺寸百分比/像素锚定，不保证任意高度下的像素级一致。
- ranking / proportion 按同一模式扩展：core 增加场景入口与模块注册、框架包增加组件与子路径、fixtures 与示例同步、消费者与矩阵测试补充。排名需明确排序方向与并列处理；比例需在总量为零时显示「暂无数据」并不输出 NaN。

### 7. 使用说明

按需加载（推荐，只打入趋势卡片所需模块）：

```ts
import { TrendCard } from '@company/charts-vue/trend-card';
// 或 import { TrendCard } from '@company/charts-react/trend-card';

<TrendCard
  data={{ series: [{ id: 'active', name: '活跃用户', points: [
    { x: '周一', y: 120 }, { x: '周二', y: 150 }, { x: '周三', y: 180 }, { x: '周四', y: 200 },
  ] }] }}
  config={{ chart: 'trend-card', title: '近 7 日活跃用户', previousValue: 160, unit: { suffix: '人' } }}
  onPointClick={(event) => console.log(event)}   // React；Vue 用 @point-click
/>
```

要点：

- `data` 复用 `ChartData`，`x` 为类目轴（时间 / 期间），`y` 为数值；缺失值（`null`）不补 0，也不参与「当前值」取末。
- 「当前值」= 第一个系列最后一个非缺失值；「前期值」= `config.previousValue`。省略 `previousValue` 时只展示当前值，不展示变化。
- 容器需要明确宽高（宿主 CSS 或 `config.width/height`）；数值摘要按固定卡片高度布局，示例使用 `360×180`。
- 空数据 / 更新 / 销毁与其它图表一致：`data` 变化按稳定 series id 以 `replaceMerge` 增量更新；卸载时控制器 `dispose()` 幂等释放实例、监听与 `ResizeObserver`；零宽高容器等待 `ResizeObserver` 获得有效尺寸后再初始化。
- SSR 安全：模块顶层不访问 `window` / `document`，SSR 宿主仅安全导入，图表实例只在客户端挂载后创建（与既有图表同一 `useChart` 实现）。
- 点击 sparkline 数据点的载荷为 `[类目, 值]`（如 `{ seriesId: 'active', dataIndex: 3, value: ['周四', 200], nativeType: 'click' }`），与折线 / 柱状同构。

## 排行榜与占比协议（T09）

> 原文件：`2026-11-13-sdk-ranking-proportion-protocol.md`

## T09 第五批：双框架排行榜（ranking）与占比（proportion）公共接口对齐说明

日期：2026-11-13。负责人：A（SDK）。分支：`feat/t09-ranking-proportion`。任务定义见 [实现计划 T09](../plans/2026-11-11-component-platform-implementation.md)；前序折线、柱状、饼图、散点与趋势卡片基线见本文件对应章节，验证证据见 [T09 第五批验证记录](../verification/sdk-charts.md)。

本文是 T09 第五批（排行榜与占比，T09 第二、第三个「组合场景」）的接口对齐件，供 C（contracts / 根工具链）与 B（CLI / 消费者）评审。本批完成后 T09 的 7 个逻辑组件、14 个框架实现全部齐套。本批不改变前四批已冻结的形状。

### 1. 范围与前置

- 输入：`@company/charts-core` 0.0.5（`ChartType` 联合已含 `'trend-card'`）、双框架 0.0.5（已有 `TrendCard` 与 `./trend-card` 子路径）。
- 本批交付：`@company/charts-core` 排行榜与占比的 option 构建、类型联合扩展与纯函数（0.0.6）；`@company/charts-vue` / `@company/charts-react` 的 `Ranking` / `Proportion` 与 `./ranking` / `./proportion` 子路径（0.0.6）；双框架示例（共享 `examples/fixtures/ranking.json` 与 `examples/fixtures/proportion.json`）；消费者 `./ranking` / `./proportion` 验收；`@company/component-cli` 的七组件 14 变体材料（0.0.6）。
- 不在本批：ECharts 升级矩阵（T10）、`README.md` SDK 段落刷新（建议 C 在 T09 收口时统一处理）。
- 两个场景都在单一图表实例内组合**数值摘要**（graphic 文本）与**横向条形**，复用 T02 起的数据与事件约定，不引入新的数据协议。

### 2. charts-core：图表类型联合扩展

| 类型 | 形状 |
| --- | --- |
| `ChartType` | `'line' \| 'bar' \| 'pie' \| 'scatter' \| 'trend-card' \| 'ranking' \| 'proportion'` |
| `RankingChartConfig` | `ChartConfig & { chart: 'ranking'; direction?: 'desc' \| 'asc'; limit?: number; title?: string }` |
| `RankingChartOption` | `ComposeOption<BarSeriesOption \| ChartComponentOption \| GraphicComponentOption>` |
| `RankingDirection` | `'desc' \| 'asc'` |
| `RankingEntry` | `{ rank: number; name: string \| number; value: number; sourceIndex: number }` |
| `ProportionChartConfig` | `ChartConfig & { chart: 'proportion'; title?: string }` |
| `ProportionChartOption` | `ComposeOption<BarSeriesOption \| ChartComponentOption \| GraphicComponentOption>` |
| `ProportionShare` | `{ name: string \| number; value: number \| null; share: number \| null; sourceIndex: number }` |
| `AnyChartConfig` | 前述六种配置联合再并上 `RankingChartConfig` 与 `ProportionChartConfig` |

- `chart` 在两个配置中均为必填判别字段，与既有图表一致：框架组件在缺省配置时注入 `{ chart: 'ranking' }` / `{ chart: 'proportion' }`。
- 新增导出：`buildRankingOption` / `computeRanking`、`buildProportionOption` / `computeProportionShares`、`sumDefinedValues` / `assertSingleSeries` / `assertUniqueNames`。既有导出语义不变。
- `ensureChartModules('ranking' | 'proportion', renderer)` 注册 `BarChart` + `Grid` + `Tooltip` + `Graphic` + 指定渲染器。单系列不需要图例，因此不注册 `Legend`；不注册坐标轴之外的组件。

### 3. 排行榜语义（`computeRanking` / `buildRankingOption`）

#### 3.1 排序方向与并列规则（本批核心约定）

- **排序方向**：缺省 `desc`（数值大者在前，榜首在最上方）；`direction: 'asc'` 反向。
- **并列共享名次**：数值相同的条目共享同一名次，采用**竞赛排名（standard competition ranking）1,2,2,4**——并列占用名次后，后续名次跳过被占用的位数。
- **并列项顺序稳定**：并列项之间按**原始输入顺序**排列，不引入随机或字典序，保证截图与断言可复现（实现上排序Comparator 在数值相等时回退 `sourceIndex`）。
- **名次在截断前计算**：`limit` 取前 N 名，因此「取前 3 名」拿到的仍是 1、2、3 名，不会因为截断改变名次。
- **缺失值不入榜**：`points[].y === null` 的条目不进入排行，也不占用名次（`sourceIndex` 仍记录原始序号，便于调用方回查）。
- **负值原样参与**：排行榜是条形场景不是占比场景，负值进入排行并由数值轴渲染在零轴左侧；排序方向决定它排在前还是后。
- **`limit` 取值**：仅正整数生效；`undefined` / `0` / 负数 / `NaN` 不截断，正小数向下取整（`2.7` 视为取前 2 名）。

#### 3.2 单系列与名称唯一性守卫

- 排行榜的输入语义是「一组条目」：**只接受单系列**，传入多系列抛 `ChartDataError`（`path: 'series[1]'`），而不是静默丢弃后续系列。
- **条目名称必须唯一**：类目轴上同名条目会落在同一个类目位而互相覆盖，抛 `ChartDataError`（`path: 'series[0].points[i].x'`）。并列指的是数值相同，名称仍必须可区分。
- 与折线 / 柱状 / 饼图共用同一套 `normalizeChartData` 规则（重复系列 id、`NaN` y 等仍抛 `ChartDataError`）。

#### 3.3 option 语义

- **横向条形**：`xAxis.type='value'`、`yAxis.type='category'` 且 `inverse: true`（数组第一条显示在最上方）；系列数据项为 `{ name, value }`，`name` 为原始条目名称。
- **名次在类目轴标签上**：`yAxis.axisLabel.formatter` 输出 `"{rank}. {name}"`（如 `1. 柱状图`）。
- **数值摘要在 `graphic`**：三个固定顺序的稳定槽位——标题（`config.title`，小号 muted）、统计行（`共 N 项`；被 `limit` 截断时为 `共 N 项 · 取前 M 名`）、空数据提示（`暂无数据`）。统计行与空数据提示互斥。
- **空数据**：`series: []` → 无条形系列、`graphic` 显示「暂无数据」、统计行槽位 `ignore`，JSON 不含 `NaN`，不抛错。
- **tooltip**：`trigger: 'item'`，展示 `条目名: formatValue(value, unit)`。
- **图例**：单系列不渲染。
- **optionOverrides**：合并全部坐标轴类字段 `grid` / `tooltip` / `legend` / `xAxis` / `yAxis` / `title`（默认白名单）；系列、主题、渲染器与 `graphic` 不可覆盖。

#### 3.4 点击载荷

- 横向条形系列数据项是 `{ name, value }`，`params.value` 为单一数值、`params.name` 为条目名称，`ChartEvent.value` 走 `[名称, 数值]` 路径，与折线 / 柱状 / 饼图同构（如 `{seriesId:'hot', dataIndex:0, value:['柱状图',180], nativeType:'click'}`）。控制器 `eventValue` 无需改动。

### 4. 占比语义（`computeProportionShares` / `buildProportionOption`）

#### 4.1 占比口径

- **占比 = 值 / 全部条目非缺失值之和**；缺失值（`null`）不参与占比，也不进入分母（与饼图 `pieTotal` 同一口径，复用 `sumDefinedValues`）。
- **总量不可算（`total <= 0`，即全零或全缺失）时 `share` 一律为 `null`**：由调用方省略占比展示，禁止产出 `NaN%`。此时整幅图按「暂无数据」处理——百分比没有分母，条形长度也没有基准。
- **不在组件内猜业务指标口径**：占比只描述「值 / 合计」，指标含义由调用方的 `unit` 与 `title` 表达。
- **条目顺序保持输入顺序**：占比场景**不排序**（与饼图角度顺序口径一致）。需要排序时用排行榜组件——两个场景的顺序口径因此可对照，不会出现同一份数据两种顺序难以核对的问题。

#### 4.2 守卫

- 同样只接受单系列（多系列抛 `ChartDataError`，`path: 'series[1]'`）且条目名称必须唯一。
- **负值抛 `ChartDataError`**（`path: 'series[0].points[i].y'`）：占比没有负值语义，与饼图同一规则；折线 / 柱状 / 排行榜为原样透传，规则显式区分。

#### 4.3 option 语义

- **横向条形**：`xAxis.type='value'`、`yAxis.type='category'` 且 `inverse: true`；系列数据项为 `{ name, value }`。
- **条末标签同时展示数值与百分比**：`label.formatter` 输出 `formatValue(value, unit)（percent）`（percent 由 `formatPercent(value, total)` 给出，固定 1 位小数）。
- **数值摘要在 `graphic`**：三个固定顺序的稳定槽位——标题、总量行（`总量 formatValue(total, unit)`，仅在总量可算时可见）、空数据提示（`暂无数据`，仅在总量不可算时可见）。
- **空数据 / 零总量**：无条形系列 + 「暂无数据」，JSON 不含 `NaN`，不抛错。
- **tooltip**：`trigger: 'item'`，展示 `条目名: formatValue(value, unit)（percent）`；占比不可算时只展示值。
- **图例**：单系列不渲染。
- **optionOverrides**：与排行榜相同（默认白名单；系列、主题、渲染器与 `graphic` 不可覆盖）。

#### 4.4 点击载荷

- 与排行榜同构：`{seriesId:'source', dataIndex:0, value:['搜索',120], nativeType:'click'}`。

### 5. 共享 graphic 槽位纪律（本批提取）

`src/charts/scene-slots.ts` 提供 `textSlot` / `hiddenSlot` / `EMPTY_DISPLAY` / `mutedColor`，趋势卡片、排行榜与占比共用：

- 每个场景的槽位**每次构建都完整给出**，顺序固定；未使用的槽位以 `ignore: true` 隐藏。
- **可见槽位必须显式 `ignore: false`**：控制器首次 `applyOption` 时数据尚为空（槽位 `ignore: true`），随后 `update` 才填数据；ECharts 按 id 合并 graphic 元素，若可见槽位不显式声明 `ignore: false`，合并后会保留上一次的 `ignore: true` 而不渲染。
- 不用 `$action: 'remove'`：首次渲染移除不存在元素会抛错。
- 槽位 id：趋势卡片 `trend-title` / `trend-value` / `trend-meta`；排行榜 `ranking-title` / `ranking-meta` / `ranking-empty`；占比 `proportion-title` / `proportion-total` / `proportion-empty`。

### 6. 框架包导出面

| 入口 | 内容 |
| --- | --- |
| `.` | `LineChart`、`BarChart`、`PieChart`、`ScatterChart`、`TrendCard`、`Ranking`、`Proportion`、`useChart`、`sameLineConfig` / `sameBarConfig` / `samePieConfig` / `sameScatterConfig` / `sameTrendCardConfig` / `sameRankingConfig` / `sameProportionConfig` / `sameChartConfig`、组件与 hook 类型、自 core 重新导出的共享类型 |
| `./ranking` | 仅排行榜入口（组件 + hook + 类型），供按需加载 |
| `./proportion` | 仅占比入口（组件 + hook + 类型），供按需加载 |
| `./style.css` | 容器基础样式（新增 `.charts-ranking` / `.charts-proportion`） |

- `useChart` 的 `CHART_CONFIG_FIELDS` 增加 `ranking: ['direction','limit','title']` 与 `proportion: ['title']`；`defaultConfig('ranking') = { chart: 'ranking' }`、`defaultConfig('proportion') = { chart: 'proportion' }`。
- 组件文件名采用 `RankingChart.vue` / `RankingChart.tsx`（与 `BarChart` / `PieChart` 同模式）：`ranking.ts` 与 `RankingChart.tsx` 的输出文件名在大小写不敏感文件系统（Windows / macOS）上会碰撞（`Ranking.js` vs `ranking.js`），必须避免。导出名仍为 `Ranking` / `Proportion`，与组件 id 一致。

### 7. 示例、消费者与 B 侧材料

- fixtures：`examples/fixtures/ranking.json`（`default` / `empty` / `missing` / `single` / `updated` / `tied`，`limit` 固定为 5 以覆盖「取前 N 名」路径）；`examples/fixtures/proportion.json`（`default` / `empty` / `zero-total` / `missing` / `single` / `updated`）。
- **就绪探针限制（写 fixture 时必须注意）**：占比的 `zero-total`（全零）与 `empty`（无系列）渲染结果完全相同（都没有系列、都显示「暂无数据」），系列快照不会变化，示例运行时的 `arm()` 会一直等到超时。这两个状态必须各自从 `default` 单独进入，不能连续切换。
- 示例页面：`examples/{vue,react}/ranking.html` + `src/RankingApp.{vue,tsx}` + `src/ranking-main.{ts,tsx}`、`proportion.html` + `src/ProportionApp.{vue,tsx}` + `src/proportion-main.{ts,tsx}`；两框架 vite `rollupOptions.input` 登记全部七个入口。
- 消费者页面：`tests/consumers/{vue,react}` 各新增 `ranking.html` / `proportion.html` 与对应 `src/*App` / `src/*-main`。
- 测试钩子泛化：`pointClientPosition` 增加横向条形判别（`xAxis.type==='value' && yAxis.type==='category'` 时按数值取 x、按类目取 y）；新增 `categoryLabels()` 读回类目轴标签（应用 `axisLabel.formatter` 后），用于在浏览器层断言名次标签。
- B 侧必须同批扩展（否则平台以 `ARTIFACT_MISMATCH` 拒绝 Bundle）：`manifest.ts` 的 `ComponentName` / `COMPONENT_ENTRY_HTML` / `COMPONENT_EXPORT` / 默认 `components`，`capture.ts` 的容器选择器链，以及 `tests/integration/cli-bundle.test.ts`、`tests/integration/cli-release.test.ts`、`tests/platform/http-support.ts` 的 `grant()` 三处清单（7 组件 × 2 框架 = 14 变体、14 份报告）。

### 8. C 侧 contracts

- 无 schema 变化：`ComponentExample` / `CheckResult` / `ChartEvent` / `ExampleRef` / `ScreenshotRef` 形状均未变（排行榜与占比仅取值口径为 `[条目名称, 数值]`，结构不变）。
- `componentId` 固定为 `ranking` / `proportion`，各派生 `ranking-vue` / `ranking-react` / `proportion-vue` / `proportion-react` 变体。
