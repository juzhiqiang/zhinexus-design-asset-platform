# 画廊 Gemini 玻璃视觉加强版验证

日期：2026-11-30。分支：`chore/gallery-gemini-design`，起点 `fe7c9552`。本记录独立补充[首版验证](2026-11-30-gallery-gemini-design.md)，不改写历史结果。

## 范围与产物

用户要求遵循 Gemini Frontend Design，进一步加强视觉并允许磨砂玻璃。修改 `docs/design/gallery.pen` 内六张 Gemini 画板及对应说明；既有 00–03 不变。使用用户指定的 Gemini Frontend Design、Apple Design 材质规则和 Modern Web Guidance 的 visual-effects 指南。

新增[玻璃版预览目录](../design/previews/2026-11-30-gemini-glass/)：六份原生 PNG、六份静态 HTML、配套 CSS、十二张视口截图、两张偏好模式截图及[浏览器检查结果](../design/previews/2026-11-30-gemini-glass/browser-audit.json)。所有图表为可编辑矢量；无 AI 图片、外部照片或循环动效。

| 页面 | 画板 | 原生尺寸 | 节点数 |
| --- | --- | --- | --- |
| 首页 | kK4kf | 1440 × 1454 | 96 |
| 公开目录 | evcDH | 1440 × 1331 | 173 |
| 详情 | kOAkB | 1440 × 1289 | 91 |
| 公司登录态 | ul7kG | 1440 × 925 | 30 |
| 手机目录 | jB5sY | 390 × 2508 | 160 |
| 手机详情 | O2PVAp | 390 × 1365 | 53 |

## 原生与业务边界检查

Pencil MCP `Get` 全树检查：六张画板共 603 个命名节点，未命名 0、未完成 placeholder 0、小于 13px 文字 0。正文 14 / 16 / 18px，品牌 24px，主标题单独采用 72 / 64 / 40px；字体仅 Geist 与 Noto Sans SC。已通过 `TakeScreenshot` 检查材质、构图和详情/手机布局。

既有四画板 `Get(includePathGeometry: true)` 序列化 FNV32 与首版基线相同：`I0RAl=46986ba7`、`oBjp6=1adab62e`、`BTiJR=ff6ccf1e`、`VyIbV=b920ea47`；变量仍为空。

Pencil 布局诊断仍返回 7 项：末列资产、柱图末柱与环形绘图区。原生截图和浏览器实际边界检查未见对应裁切，不能把此结果表述为 Pencil 诊断为零。导出器的 content-box、填充宽度及 border-image 圆角差异已在独立 CSS 中校准；预览根容器使用 visible，没有靠隐藏溢出掩盖布局。

公开/公司范围仍是信息架构提案；公司登录态不展示内部名称或数量。详情资源可达性、报告来源、视觉基线和索引仍独立表达未知/未载入。安装命令来自仓库声明，不代表注册表或真实兼容验证。

## 浏览器视觉检查

本机 Playwright Chromium `158.0.8127.88`，静态服务 `127.0.0.1:5189`。桌面 1440×900、手机 390×844；Windows 滚动条使实际内容宽度分别为 1425、375。等待 `document.fonts.ready` 后逐页截图，并滚动到底部再次截图。

最终六页：横向溢出 0、文本 scrollWidth/scrollHeight 超界 0、最小文字 14px。已逐页查看首屏及滚动区域，确认导航单行、图表完整、下半页层次延续、手机安装命令与代码可读。实际页面高度依次为 1453 / 1330 / 1286 / 924 / 2507 / 1363px，与原生画板有字体及边框亚像素舍入差异，不声称逐像素一致。

检查中修正了中文渐变标题行框偏紧，原生与导出统一提高至 1.5 行高；亮色图表坐标与系列线加深。字体加载为 Geist / Noto Sans SC。当前玻璃版没有页面 JavaScript 错误；浏览器历史记录中旧 `5188/favicon.ico` 的 404 与本版无关，本版使用 data favicon。

使用 CDP `Emulation.setEmulatedMedia` 实测手机详情：

- `prefers-reduced-transparency: reduce` 匹配为 true，导航 backdrop-filter 为 none，亮色图表切为不透明 `rgb(181,217,226)`。
- `prefers-contrast: more` 匹配为 true，图表切为 `rgb(213,238,242)`，标题切为实色 `rgb(245,255,255)`。
- 无 backdrop-filter 的 CSS fallback 已提供；没有模拟旧版浏览器，不将其作为跨浏览器实测通过。

对比度按 sRGB 相对亮度计算，并纳入透明端点叠加：深色最亮参考底 `#183C50` 上辅助文字 `#B1C2D3` 为 6.40:1；冰蓝最暗端 `#98C2D9EB` 叠加 `#080F1F` 后，坐标 `#234554` 为 4.64:1。主线 `#064954`、对比虚线 `#2F4D61` 在该底上分别 4.55:1、4.04:1；再叠最深面积渐隐后为 3.60:1、3.19:1。坐标文字位于面积绘图区之外。此为关键配色检查，不是完整 WCAG 审计。

Modern Web Guidance 实际调用：
`pnpx modern-web-guidance@latest search 'backdrop filter frosted glass reduced transparency' --skill-version 2026_11_16-268fb9ea`，随后 `retrieve 'visual-effects'`。应用规则 “Use `in oklab` or `in oklch` to explicitly specify the interpolation color space”；CSS 渐变使用 oklab，避免透明中性色插值偏色。SVG 保留原生导出渐变。

## 仓库检查

- `pnpm verify:docs`：通过；65 篇现行文档无死链、24 篇操作性文档路径有效，索引篇数与 TypeScript 声明一致；3 处历史留痕、87 处根相对链接为既有非阻断提示。
- `git diff --check`：通过，无空白错误；Git 对 `.pen` 的既有行尾归一化提示不作为源码变更处理。
- `git diff --cached --check`：退出码 0；已修正新预览 CSS 的 EOF 多余空行，暂存范围仅包含本轮设计与文档。

原始架构文档实测 SHA-256：
`e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`，与基线一致。

## 未覆盖边界

HTML 控件是静态设计示意；未接入真实搜索、登录、权限、复制、预览授权或 API。不运行产品 build/typecheck/test/test:browser；未改变产品、契约、依赖、版本或 G1/G2 状态。无生产发布、推送或合并。第一版预览和首版验证记录保留。
