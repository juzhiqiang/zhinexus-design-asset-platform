# 组件画廊设计稿

用 pen.dev / Pencil 打开同目录的 [gallery.pen](gallery.pen)。画廊使用独立设计文件；管理后台的六张画板仍在 [management-api.pen](management-api.pen)，见 [管理控制台设计说明](management-api.md)。

## 2026-11-30 首页介绍与使用指南

石墨灰版首页吸收「00 介绍首页 · 科技朋克」的内容：从团队经验与资产复用切入，首屏保留搜索和组件预览，下接 Vue / React 原生实现、共享 ECharts 核心，以及发现资产、沙箱预览、精确接入、本地验证四步。历史科技朋克画板保留原样。

「使用指南」设计为拟议的 `/guide`。桌面使用左侧章节目录，手机使用正文上方目录；三节依次解释查找与预览、Vue / React 精确接入、提交组件。安装和导入以折线图为例，版本及依赖来自仓库；实际接入以所选组件详情和可访问版本为准。发布部分说明开发者本地 CLI 与公司内网后台两条路径。

| 画板 | 节点 | 尺寸 | 原生预览 | 浏览器预览 |
| --- | --- | --- | --- | --- |
| Gemini · 画廊首页 | kK4kf | 1440 × 1562 | [首页](previews/2026-11-30-gemini-graphite/kK4kf.png) | [首页 HTML](previews/2026-11-30-gemini-graphite/home.html) |
| Gemini · 使用指南 | ac9cy | 1440 × 1388 | [桌面指南](previews/2026-11-30-gemini-graphite/ac9cy.png) | [指南 HTML](previews/2026-11-30-gemini-graphite/guide.html) |
| Gemini · 手机使用指南 | eJOwk | 390 × 2145 | [手机指南](previews/2026-11-30-gemini-graphite/eJOwk.png) | [手机首屏](previews/2026-11-30-gemini-graphite/guide-mobile-top.png) |

浏览器预览可从顶部导航进入使用指南、跳转三节并返回组件目录。实际应用尚未新增 `/guide` 或替换首页。检查详见[首页与使用指南验证](../verification/2026-11-30-gallery-home-guide-design.md)。

## 2026-11-30 参考站点校准版

用户反馈上一版不协调，并要求参考网上成熟设计。本轮实际浏览 Linear、Raycast Store、shadcn Charts 与 Tremor，重新统一六张 Gemini 画板的配色、图表与排版。采用石墨灰底、同色系层次、细边框和青绿色数据；玻璃只保留在导航，首页标题与搜索集中放置，首屏直接看到组件效果。

| 参考站点 | 提取的设计方法 |
| --- | --- |
| [Linear](https://linear.app/) | 深色中性色层次、紧凑导航、标题与正文的克制比例 |
| [Raycast Store](https://www.raycast.com/store) | 搜索优先、组件目录的连续节奏与统一卡片结构 |
| [shadcn Charts](https://ui.shadcn.com/charts/area) | 标题、说明、图表归入同一表面，坐标与线宽一致 |
| [Tremor](https://www.tremor.so/) | 数据图形以清晰线条、有限色阶表达层次 |

参考用于视觉分析，没有复制第三方图片或页面代码。目录结构、公开/公司范围、Vue/React 与独立验证信息沿用既有方案。

| 画板 | 节点 | 当前尺寸 | 原生预览 | 浏览器预览 |
| --- | --- | --- | --- | --- |
| Gemini · 画廊首页（已按上节更新） | kK4kf | 1440 × 1562 | [首页](previews/2026-11-30-gemini-graphite/kK4kf.png) | [首页 HTML](previews/2026-11-30-gemini-graphite/home.html) |
| Gemini · 公开组件画廊 | evcDH | 1440 × 1235 | [目录](previews/2026-11-30-gemini-graphite/evcDH.png) | [目录 HTML](previews/2026-11-30-gemini-graphite/catalog.html) |
| Gemini · 组件详情 | kOAkB | 1440 × 1201 | [详情](previews/2026-11-30-gemini-graphite/kOAkB.png) | [详情 HTML](previews/2026-11-30-gemini-graphite/detail.html) |
| Gemini · 公司组件登录态 | ul7kG | 1440 × 813 | [公司入口](previews/2026-11-30-gemini-graphite/ul7kG.png) | [公司入口 HTML](previews/2026-11-30-gemini-graphite/company.html) |
| Gemini · 手机组件画廊 | jB5sY | 390 × 2480 | [手机目录](previews/2026-11-30-gemini-graphite/jB5sY.png) | [手机目录 HTML](previews/2026-11-30-gemini-graphite/mobile.html) |
| Gemini · 手机组件详情 | O2PVAp | 390 × 1297 | [手机详情](previews/2026-11-30-gemini-graphite/O2PVAp.png) | [手机详情 HTML](previews/2026-11-30-gemini-graphite/mobile-detail.html) |

背景 `#0C0E10`、卡片 `#15181A`、边框 `#2B3033`、主文字 `#F2F4F3`、辅助文字 `#A3A8AE`、数据强调 `#82D6BB`。主按钮使用偏白底，组件表面统一 16px 圆角。页面标题桌面 48px / 手机 32px，品牌 24px，正文仅 14 / 16 / 18px；字体仍为 Geist 与 Noto Sans SC。

16 组图表全部重绘为原生可编辑路径与形状：统一细线、虚实系列、网格和坐标，主线保留轻微面积渐隐。去掉亮色图表底、金属柱、渐变标题及多重模糊表面；列表卡片直接包含标题、说明与图表。首页两张图表等高，详情、公司入口与手机延续同一配色和间距。

HTML 为静态设计预览，配套 `preview.css` 校准导出器盒模型与填充宽度，并提供减少透明度、高对比度与强制系统色模式。PNG 可离线查看；HTML 字体通过 Google Fonts 加载。控件不接入真实搜索、复制、认证或 API。本机预览为 `http://127.0.0.1:5190/home.html`，仅在当前服务运行时可用。

这轮原有六页的首屏、滚动区域及偏好模式截图保存在同目录，首页文件已按上节更新；历史结果见[参考站点校准版验证](../verification/2026-11-30-gallery-reference-redesign.md)。原始四画板、前两轮导出与历史验证均保留。

## 2026-11-30 玻璃视觉加强版

本节是上一轮历史快照；六张同名画板已迭代为上方参考站点校准版，下表尺寸及预览保持当时状态。

用户要求继续遵循 Gemini Frontend Design，并明确希望更亮眼、允许一定磨砂玻璃感。本版直接迭代六张 `Gemini ·` 画板，采用「冰青玻璃 + 午夜蓝」：首页主标题 72px，桌面页面标题 64px，手机标题 40px；亮色趋势预览与深色图表形成主次，导航、搜索和公司入口使用半透明材质。目录仍直接进入搜索与组件，不增加全屏营销区。

| 画板 | 节点 | 当前尺寸 | 原生预览 | 浏览器预览 |
| --- | --- | --- | --- | --- |
| Gemini · 画廊首页 | kK4kf | 1440 × 1454 | [首页](previews/2026-11-30-gemini-glass/kK4kf.png) | [首页 HTML](previews/2026-11-30-gemini-glass/home.html) |
| Gemini · 公开组件画廊 | evcDH | 1440 × 1331 | [目录](previews/2026-11-30-gemini-glass/evcDH.png) | [目录 HTML](previews/2026-11-30-gemini-glass/catalog.html) |
| Gemini · 组件详情 | kOAkB | 1440 × 1289 | [详情](previews/2026-11-30-gemini-glass/kOAkB.png) | [详情 HTML](previews/2026-11-30-gemini-glass/detail.html) |
| Gemini · 公司组件登录态 | ul7kG | 1440 × 925 | [公司入口](previews/2026-11-30-gemini-glass/ul7kG.png) | [公司入口 HTML](previews/2026-11-30-gemini-glass/company.html) |
| Gemini · 手机组件画廊 | jB5sY | 390 × 2508 | [手机目录](previews/2026-11-30-gemini-glass/jB5sY.png) | [手机目录 HTML](previews/2026-11-30-gemini-glass/mobile.html) |
| Gemini · 手机组件详情 | O2PVAp | 390 × 1365 | [手机详情](previews/2026-11-30-gemini-glass/O2PVAp.png) | [手机详情 HTML](previews/2026-11-30-gemini-glass/mobile-detail.html) |

主要令牌：背景 `#080F1F`、正文 `#F3F5FA`、辅助文字 `#B1C2D3`、强调 `#84EEE5`。亮色图表采用冰青至雾蓝的半透明渐变，坐标文字 `#234554`，主线 `#064954`，对比虚线 `#2F4D61`。正文维持 14 / 16 / 18px 和 Geist、Noto Sans SC 两套字体。采用少量边缘高光、局部软阴影和面积渐隐，没有循环动效、装饰徽章或嵌套卡片。所有图表仍是可编辑原生图层。

HTML 为静态设计预览。配套 `preview.css` 修正导出器盒模型、填充宽度及圆角渐变边框，提供不支持 backdrop-filter、减少透明度、高对比度的材质兜底；CSS 渐变显式使用 oklab。字体通过 Google Fonts 加载，PNG 可离线查看。六页的桌面 1440×900 / 手机 390×844 首屏与滚动截图保存在同目录。控件仍为视觉示意，不代表真实搜索、认证或复制功能。

第一版快照和验证保留在下节；既有 00–03 画板保持不变，产品代码与原始架构文档未改。详细检查见[玻璃版独立验证](../verification/2026-11-30-gallery-gemini-glass.md)。

## 2026-11-30 Gemini 视觉优化提案

本节记录首版快照；六张同名画板已迭代为上方参考站点校准版，下表尺寸及预览按首版历史状态保留。

用户指定 Gemini Frontend Design skill，并确认本轮优化画廊。新增六张以 `Gemini ·` 开头的可编辑画板，位于旧稿下方；00–03 保留为已实现页面的历史参照，以下原第四版说明及验证记录按当时状态保留。

新稿延续原 Z 标记、深蓝底与青色强调，首屏直接提供搜索、范围切换和图表预览。目录不使用营销大屏、装饰徽章、假实时数据或嵌套卡片。公开与公司组件同层切换，详情先看效果，再看接入和独立验证信息。

| 画板 | 节点 | 尺寸 | 原生预览 | 浏览器预览 |
| --- | --- | --- | --- | --- |
| Gemini · 画廊首页 | kK4kf | 1440 × 1274 | [首页](previews/2026-11-30-gemini/kK4kf.png) | [首页 HTML](previews/2026-11-30-gemini/home.html) |
| Gemini · 公开组件画廊 | evcDH | 1440 × 1307 | [目录](previews/2026-11-30-gemini/evcDH.png) | [目录 HTML](previews/2026-11-30-gemini/catalog.html) |
| Gemini · 组件详情 | kOAkB | 1440 × 1265 | [详情](previews/2026-11-30-gemini/kOAkB.png) | [详情 HTML](previews/2026-11-30-gemini/detail.html) |
| Gemini · 公司组件登录态 | ul7kG | 1440 × 901 | [公司入口](previews/2026-11-30-gemini/ul7kG.png) | [公司入口 HTML](previews/2026-11-30-gemini/company.html) |
| Gemini · 手机组件画廊 | jB5sY | 390 × 2496 | [手机目录](previews/2026-11-30-gemini/jB5sY.png) | [手机目录 HTML](previews/2026-11-30-gemini/mobile.html) |
| Gemini · 手机组件详情 | O2PVAp | 390 × 1353 | [手机详情](previews/2026-11-30-gemini/O2PVAp.png) | [手机详情 HTML](previews/2026-11-30-gemini/mobile-detail.html) |

视觉约定：背景 `#080D1C`、预览底 `#111B2C`、主文字 `#F3F5FA`、辅助文字 `#A6B2C4`、强调色 `#84EEE5`。英文使用 Geist，中文使用 Noto Sans SC；正文仅 14 / 16 / 18px，页面主标题及品牌字号单独设置。手机菜单与筛选操作预留 44px 区域。无渐变、发光、自动播放动效或新增装饰图片。

所有图表、目录计数均为设计示意；公司登录态不露出内部资产名称、数量和缩略图。安装版本来自仓库包声明，不代表注册表可达或兼容验证。资源可达性、报告来源、视觉基线、检索索引分列，不合并为“全部通过”。

HTML 是 Pencil 静态导出，`preview.css` 仅校准导出器的盒模型与 `fill_container` 宽度；需要保留在同一目录。字体通过 Google Fonts 加载，PNG 可离线查看。链接、搜索、复制和折叠控件均为视觉示意，不是产品交互实现。桌面 1440×900、手机 390×844 的首屏与滚动截图见同目录，详细边界及检查见[本轮验证记录](../verification/2026-11-30-gallery-gemini-design.md)。

## 既有画板与第四版首页参照

00 是用户确认方向后新增的介绍首页概念稿，当前为第四版：保留第三版的钛金属数字雕塑、悬浮玻璃趋势光带与立体柱阵，改用清透冰蓝、钴蓝和鸢尾紫反射，避免灰雾感；纯黑底改为午夜蓝，并增加慢漂光场、稀疏微粒、首屏细轨道及局部游光，不沿用现有后台风格。01–03 仍为依据 `apps/gallery` 现有公开页面路由、文案和样式的静态还原，未随首页重设计。原有文字、图表、雕塑和表格均保留可编辑原生图层；新增五层可调 shader 装饰，PNG 仅为静态代表帧。

| 画板 | 参照页面 | 展示内容 | 尺寸 |
| --- | --- | --- | --- |
| 00 介绍首页 · 科技朋克 | `/`（已按本画板实现） | 钛金属主视觉、资产展示、Vue/React 双框架、光纤接入流程与行动入口 | 1440 × 3196 |
| 01 组件目录 · 公开空状态 | `/components` | 目录建设中提示与浏览官方预置规范入口 | 1440 × 800 |
| 02 组件目录 · 官方预置规范 | `/components` | 框架筛选、搜索及折线/柱状/饼图/散点图四张卡片 | 1440 × 1120 |
| 03 折线图详情 · Vue 实现 | `/components/line` | 框架切换、独立状态项、预览、精确安装命令、Props/Events 和兼容性分区 | 1440 × 2199 |

画板沿水平方向排列，00–03 起点依次为 `(-1520, 0)`、`(0, 0)`、`(1520, 0)`、`(3040, 0)`。首页和详情页使用内容驱动的高度，保留完整长页；新增首页未移动原三张画板。

## 预览与范围

当前预览：[介绍首页 · 第四版](previews/2026-11-23/I0RAl-v4.png)、[清透图表 · 局部](previews/2026-11-23/hly06-v4.png)、[首屏氛围 · 局部](previews/2026-11-23/DkEmJ-v4.png)、[公开空状态](previews/2026-11-23/oBjp6.png)、[组件目录](previews/2026-11-23/BTiJR.png)、[组件详情](previews/2026-11-23/VyIbV.png)。01–03 未改变内部布局，沿用原导出预览；[首页第一版](previews/2026-11-23/I0RAl.png)、[第二版](previews/2026-11-23/I0RAl-v2.png)、[第三版全页](previews/2026-11-23/I0RAl-v3.png) 与 [第三版图表局部](previews/2026-11-23/hly06-v3.png) 保留用于历史追溯，不代表当前画板。

首页包含顶部导航、原生矢量 Möbius 金属雕塑、技术生态横带、不对称双图表展示、双框架金属徽章、四步光纤接入流程、最终行动区和页脚。首页有 2184 个命名可编辑图层，其中雕塑由 1860 个复合路径构成；资产展示分区有 186 个图层，包含玻璃光带、聚焦注释、金属柱的独立顶面/侧面/倒角/反射、浮空底台和底层氛围装饰。没有位图、待生成图片或外部图片依赖。图表数字均为设计示意。导航、筛选、沙箱预览与按钮仅为静态视觉，不代表新增交互或已完成业务验收。

五个背景层共同引用 [gallery-atmosphere.glsl](shaders/gallery-atmosphere.glsl)，通过 `@time` 驱动慢漂；各层 `u_mode` 区分构图，`u_speed=0` 可手动冻结，`u_frame` 选择静止帧。复制设计时须同时保留 `gallery.pen` 和相邻 `shaders/` 目录；每层另有午夜蓝纯色兜底。导出的 PNG 不会播放动效；本轮不包含应用动画实现、系统减少动态效果偏好接入或完整 Pencil 播放性能验收。

02–03 的包版本 `0.0.4` 与状态取自 `apps/gallery/app/lib/catalog.ts` 的内置规范示例，不代表真实发布、Ready 可达性或兼容性验收通过。03 展示预览授权及兼容性来源暂不可用时的状态，保留 React 切换入口，但不包含 React 切换后的独立详情画板或移动端画板。

## 实现映射

00 画板已于 2026-11-24 在 `apps/gallery` 落地为介绍首页（路由 `/`，路由组 `(intro)`），分区组件集中在 `app/_home/`：`home-content.ts` 承载文案与设计令牌，`home.css` 逐条镜像令牌；`AtmosphereCanvas.tsx` 与 `atmosphere.ts` 用 Canvas 2D 复刻五层 `gallery-atmosphere.glsl` 慢漂光场（尊重 `prefers-reduced-motion`，只绘一帧静止画面）；`TitanSculpture.tsx` 以「环带 + 顶部亮缘 + 左青右紫反射 + 底部压暗」近似重建 1860 条路径的钛金属雕塑；`TrendWindow.tsx` 与 `StructureWindow.tsx` 还原两扇艺术窗。契约测试 `tests/gallery/home-design.test.ts` 从 `gallery.pen` 现读文案、五层 shader 参数与设计令牌逐条比对，`tests/gallery/home-sculpture.test.ts` 钉住雕塑中空几何与实测尺寸，设计稿一改即红。

范围偏差：设计稿是 1440 宽概念稿，实现沿用同一容器宽 1280、左右留白 80，未做完整响应式画板；「接入文档」「管理控制台」在设计稿中保留入口文案，但公开画廊没有对应路由，实现为不可点击文本（`href: null`），不伪造链接；`/components`、`/library` 等既有公开页面仍沿用原浅色样式与根布局导航，未随首页改版。

## 验证

2026-11-23 从原九张画板完整另存，再从画廊副本移除六张后台画板、重编号为 01–03 并移动到画布起点。保存并重新打开后，通过 Pencil MCP 全树比较确认 275 个图层的 ID、文案、样式、顺序及内部布局保持不变；仅顶层画板名称与 x 坐标发生变化，无裁切诊断、未完成占位或未命名图层。

以下四版首页的当时验证记录均已随 2026-11-26 文档精简移除（git 历史可追溯），图层与预览数字按当时实测值保留。2026-11-23 的还原依据、原始过程与独立文件及后台保留验证亦在其中；本轮仅处理静态设计资产，未进行浏览器交互、逐像素比对或 API 集成测试，不改变 T07/G1/G2 验收状态。

首版新增首页时首页 273 个图层、全文件 548 个图层，首版预览保持不变。

第二版当时首页 2068 个图层、全文件 2343 个图层，预览保持不变。

第三版当时首页 2179 个命名可编辑图层、全文件四张画板 2454 个图层；保存前后完整树严格相等，剔除两张图表卡片子树后与修改前全树仍严格相等，包括原三张画板的 275 个图层、变量及首页其他分区，预览保持不变。

当前第四版：保存重开及再次读取的完整树均严格相等。原三张画板的 275 个图层、变量和雕塑的 1860 个路径不变；两卡保留几何、文案、尺寸和层序，仅 126 个现有节点改变材质颜色（包含容器与环境反射）。此外调整首页及八分区底色、标题渐变和环境光，禁用两层旧矩形淡出，更新首页设计说明，新增五个底层 shader 矩形。当前首页 2184 层、全文件 2459 层，无裁切、未命名或未完成占位诊断。本机独立 WebGL1 验证通过编译、链接、五种构图的时间变化和手动冻结；不等同于完整编辑器播放或应用验收。
