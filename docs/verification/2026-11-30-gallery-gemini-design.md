# 画廊 Gemini 设计稿验证

日期：2026-11-30。范围：静态设计资产。用户指定 Gemini Frontend Design skill，随后确认优化画廊。

## 交付

分支 `chore/gallery-gemini-design`，基线 `15671de8`，开工工作区干净。新增六张画板，共 583 个命名图层；原四张画板保留。设计说明、六张原生 PNG、六份静态 HTML、预览 CSS 与浏览器首屏/滚动截图位于 `docs/design/`。

六张画板分别为：首页、公开组件画廊、组件详情、公司组件登录态、手机组件画廊、手机组件详情。所有数据均为设计示意。未修改应用代码、契约、工作区配置或依赖，不触发版本升级。

## 原生画板检查

通过 Pencil MCP `Get`、`TakeScreenshot`、`Export`、`save` 检查和保存。每张新画板字体均为 Geist / Noto Sans SC，排除品牌与页面主标题后，正文只有 14 / 16 / 18px；小于 13px 的文字为 0；未命名图层和 placeholder 为 0。

原画板完整子树（包括路径几何）在本轮修改前后使用相同序列化与 FNV-1a 32 位结构指纹检查：

| 旧画板 | 修改前 | 修改后 |
| --- | --- | --- |
| I0RAl | 46986ba7 | 46986ba7 |
| oBjp6 | 1adab62e | 1adab62e |
| BTiJR | ff6ccf1e | ff6ccf1e |
| VyIbV | b920ea47 | b920ea47 |

设计变量定义保持原样。此结构指纹用于变更核对，不是发布产物摘要。Pencil 的 `ctx.problems` 对若干自动布局节点报告与实际画面不符的偏移，故未将该诊断称为零问题；最终以原生截图与浏览器实测补充检查。

## 浏览器实测

使用本机已有 Node 临时静态 HTTP 服务（仅监听 `127.0.0.1:5188`）与 Playwright，等待 `document.fonts.ready` 后截图。没有新增 PowerShell 脚本或产品服务入口。

导出器初始把带 padding 的边框容器写成 content-box，导致页眉/页脚超宽；另把 `fill_container` 固化成像素值。复现后仅在预览导出中校准 border-box，并按原画板父级方向恢复纵向 100% / 横向 flex 填充，未使用 overflow 隐藏问题。中文文档语言与静态页面标题同步修正。

| 页面 | 视口 | 内容宽度 / scrollWidth | 超出横向边界的节点 | 文字裁切 |
| --- | --- | --- | --- | --- |
| home.html | 1440×900 | 1425 / 1425 | 0 | 0 |
| catalog.html | 1440×900 | 1425 / 1425 | 0 | 0 |
| detail.html | 1440×900 | 1425 / 1425 | 0 | 0 |
| company.html | 1440×900 | 1440 / 1440 | 0 | 0 |
| mobile.html | 390×844 | 375 / 375 | 0 | 0 |
| mobile-detail.html | 390×844 | 375 / 375 | 0 | 0 |

内容宽度差值来自本机浏览器的 15px 纵向滚动条。两套字体实际加载成功。已查看桌面首屏、滚动到页尾的区域及手机首屏/长页截图，核对导航单行、图表对齐、文案和接入区可读性。

安装命令保留单一完整文本 `pnpm add @company/charts-vue@0.0.12`，由容器自然换行；随后对桌面与手机详情重新检查并更新截图，横向越界仍为 0。该命令及依赖版本用于展示，不作为真实安装验收证据。

现代布局指导使用 `modern-web-guidance` 的 `css-layout`，应用的约束为 “Do NOT use overflow: hidden to mask layout issues”；仅用于修正静态导出，未采用新运行时库。

## 仓库检查与边界

- `node --version`：v24.6.0；`pnpm --version`：12.18.0。
- `Get-FileHash component-platform-architecture.md -Algorithm SHA256`：`e59bb77ede1497d349fcc5eae49bf892e1c92572f4777535ff13b89e1a371723`，与开工一致。
- `pnpm verify:docs`：退出码 0；65 篇现行文档无死链，24 篇操作性文档路径有效，索引篇数及 TypeScript 声明一致；既有 3 处历史留痕和 87 处根相对链接仅报告。
- `git diff --check -- README.md docs/README.md docs/design/gallery.md docs/plans/2026-11-30-gallery-information-architecture.md`：无空白错误。
- 对 HTML/CSS 检索 `transition: all`、`transition-all`、eyebrow/kicker 及禁止的长破折号：无匹配（rg 的无匹配退出码为 1）。
- 对新稿令牌计算文字对比度：辅助文字/预览底 8.04:1，主文字/背景 17.75:1，按钮文字/强调底 14.14:1。
- 最后统一选择控件圆角为 8px，重新导出六张 PNG、更新六份浏览器首屏与滚动截图；六页面横向越界及文字裁切仍为 0。PNG 文件头实测尺寸与设计说明一致。

本轮不执行产品 build/typecheck/test/test:browser，不验证真实搜索、登录、授权、在线沙箱、复制命令、状态切换、API 或双框架安装。静态 HTML 的链接和控件没有业务交互；手机稿是独立画板，不宣称桌面页面已经实现响应式。使用指南和公司集合仍属于信息架构提案；本轮没有新增对应业务路由或开放私有权限。G1/G2 及生产验收状态不变。
