# 画廊参考站点校准版设计验证

日期：2026-11-30。分支：`chore/gallery-gemini-design`，起点 `e210e352`。本记录补充[玻璃版验证](2026-11-30-gallery-gemini-glass.md)。

用户反馈上一版视觉不协调。本版延续 Gemini Frontend Design，参考 [Linear](https://linear.app/) 的深色层次、[Raycast Store](https://www.raycast.com/store) 的搜索入口、[shadcn Charts](https://ui.shadcn.com/charts/area) 的图表卡片和 [Tremor](https://www.tremor.so/) 的图表表现。六张画板统一石墨灰底、青绿色数据和细边界，首页在首屏提供搜索及组件预览，磨砂材质只留在导航。未使用参考站点的图像或代码。

## 原生画板

Pencil MCP `Get` 实查六张画板，六页共 702 个命名节点，未命名、占位、布局裁切和小于 13px 的文字均为 0。两行目录卡片采用 411 / 410 / 411px 分配，校正居中图表的最大绘图宽度，消除了小数宽度引起的裁切报告。浏览器导出仍按实际可用宽度等比分列。

| 画板 | 尺寸 | 节点数 |
| --- | --- | --- |
| 首页 | 1440 × 1307 | 109 |
| 公开目录 | 1440 × 1235 | 211 |
| 组件详情 | 1440 × 1201 | 96 |
| 公司入口 | 1440 × 813 | 30 |
| 手机目录 | 390 × 2480 | 198 |
| 手机详情 | 390 × 1297 | 58 |

原始 00–03 四张画板的 FNV32 与历史基线一致：`I0RAl=46986ba7`、`oBjp6=1adab62e`、`BTiJR=ff6ccf1e`、`VyIbV=b920ea47`。正文保持 14 / 16 / 18px，字体为 Geist 和 Noto Sans SC，主标题为桌面 48px / 手机 32px。详情把资源可达性、报告来源、视觉基线、检索索引分开；公司登录提示不暴露私有资产名称或数量。

## 浏览器预览

本机 Playwright Chromium `158.0.8127.88` 访问 `127.0.0.1:5190`，等待 `document.fonts.ready`，逐页在桌面 1440×900 与手机 390×844 截取首屏和底部。横向溢出、文字截断、页面脚本异常与本地资源 HTTP 错误均为 0，页面滚到底部时导航仍位于视口顶部。完整产物和数值见[预览目录](../design/previews/2026-11-30-gemini-graphite/)及[检查数据](../design/previews/2026-11-30-gemini-graphite/browser-audit.json)。

通过 Chromium CDP `Emulation.setEmulatedMedia` 检查三种系统偏好：减少透明度时导航改为不透明，高对比度时加强边缘，强制系统色下用实线／虚线区分折线系列，柱图和环形图改用系统颜色。选中的目录范围使用系统 `Highlight` 下划线，未选中项不显示下划线。关键色对的最低实测参考值为搜索边界 3.32:1、正文 17.51:1、辅助文字 7.07:1；不代表完整 WCAG 审计。

## 仓库检查与范围

- `pnpm verify:docs` 通过：65 篇现行文档无死链，24 篇操作性文档路径有效，索引篇数与 TypeScript 声明一致。`git diff --check` 和 `git diff --cached --check` 均无空白错误。
- 原始架构文档 SHA-256 实测为 `e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`，与基线一致。
- 本次只交付设计稿和静态预览。未接入真实搜索、认证、权限、复制或预览 API，不涉及应用构建、组件发布、依赖、版本或线上环境验证。
