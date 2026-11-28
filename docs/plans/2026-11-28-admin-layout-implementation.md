# 后台功能与排版整改实施计划

> For agentic workers: 使用 subagent-driven-development 分任务实施；先 RED 再 GREEN，独立工作区与聚焦提交。

**Goal:** 落实已确认整理方案的第一、二批，让现有后台功能更易发现、操作与恢复。

**Architecture:** 复用现有管理 API 和契约；前端独立资产详情路由、步骤与分组改善日常流程。公共外壳、样式和验证统一收口；不新增依赖。

**Tech Stack:** 现有 React / Next App Router、CSS、Vitest、Playwright，精确版本保持不变。

**Spec:** [后台功能与排版整理建议](2026-11-28-admin-function-layout-review.md)。用户于 2026-11-28 确认按此方向整改。

## Global Constraints

- 原始架构文件字节不变；不改服务端零执行、短期预览、逐实现截图、冻结摘要、修订与幂等边界。
- 保留现有浅深主题、蓝色主色、系统字体；不增加外部字体、UI 依赖或脚本入口。
- 范围为原建议第一、二批；第三批全局统计、统一审计、治理查询尚无口径定义，按原建议独立排期。本轮明确当前页统计与最近 50 条范围，不用虚构指标代替后续接口。
- 公共文件根配置、锁文件、contracts、globals.css、shell.tsx、nav.ts 与现有通用测试由主代理统一收口。各任务新建独立测试，避免并发编辑同一文件。
- 所有写操作继续服务端鉴权；失败保留输入，提交期间阻止重复写；权限失效清空私有数据。
- 在 feat/admin-function-layout 实施与提交；不推送、不合并、不部署，不修改本机业务数据作为验证前提。

## Review Focus

1. 详情直达、浏览器前进后退与登录回跳不能丢失实现版本或列表筛选；归属 Task 2。
2. 表单未保存切换、保存失败与修订冲突必须保留用户草稿；归属 Task 3。
3. 尚未导入、缺图和终态不是同一种失败；归属 Task 4。
4. 983/390 像素宽与 200% 缩放必须能搜索、导航和操作；归属 Task 1、5。
5. 标签页键盘与表格滚动可操作；新路由继续清除过期会话与私有数据；归属所有任务及 Task 5 集成回归。

### Task 1: 公共外壳与交互基础

Files: apps/admin/app/lib/design/{shell.tsx,nav.ts,motifs.tsx,tabs.tsx}、apps/admin/app/globals.css；tests/admin/layout-interactions.test.ts；主代理负责。

Interfaces: 新增 TabList({id,label,value,onChange,tabs}) 与 TabPanel({id,value,active,children})，tabs 为 readonly {value:string,label:string}[]。面板 ID 使用 `${id}-panel-${value}`，标签 ID `${id}-tab-${value}`；键盘 ArrowLeft/Right/Home/End 切换与焦点，保留按钮 Enter/Space。不依赖实验性 focusgroup。

- [x] 先新增测试：菜单分组无编号、资产子路由导航激活、标签页选中和焦点键索引；运行确认 RED。
- [x] 实现公共标签页、四组导航、可折叠窄屏导航、可用搜索与账户操作；收紧重复标题、装饰及指标密度。
- [x] 所有表格滚动容器有名称、region 与 tabIndex；公共 CSS 兼容四个宽度，不裁切内容。
- [x] 运行 tests/admin 与管理端 typecheck，提交公共改动。

### Task 2: 资产列表与独立详情

Files: apps/admin/app/assets/**、必要 assets-client.ts；新增 tests/admin/assets-layout.test.ts；独立资产工作区。

Interfaces: 消费 Task 1 的 TabList/TabPanel；复用现有 listComponents/getVariantRelease 等真实客户端；新前端路由 /assets/[variantReleaseId]，返回路径仅允许 /assets 的查询。

- [x] RED：测试筛选 URL 往返、非法页码回到 1、详情返回路径防开放重定向、列表不保留空白详情栏。
- [x] 列表全宽，默认逻辑组件一行，Vue/React 各自入口；保留实现明细视图；搜索/框架/分类/页码进 URL，前进后退保持一致。
- [x] 从现有页提取详情：准确实现/版本上下文、独立可信度状态、概览/预览与截图/文档与 API/验证记录标签页。维护表单用明确入口展开，保留全部原能力与作用范围。
- [x] 保留旧 releaseId 查询链接的兼容跳转、历史版本、短期沙箱预览、权限清理；错误不回显旧目标的数据。
- [x] GREEN：运行独立测试及管理端 typecheck；提交，不碰公共样式和通用测试。报告需要的 CSS 类给主代理。

### Task 3: 成员权限与接入配置

Files: apps/admin/app/users/**、apps/admin/app/access-settings/**；新增 tests/admin/settings-layout.test.ts；独立权限配置工作区。

Interfaces: 消费 TabList/TabPanel；全部现有客户端与服务门禁不变；公共样式由主代理补充。

- [x] RED：草稿切换取消/放弃/保存（失败不切换）、本页统计标签、配置分组与验证前不可启用。
- [x] 成员页清楚区分基本资料、角色及组件/包授权、安全与审计；增加未保存保护（切换成员、新建、站内链接离开、刷新/关闭）；提供保存/放弃/取消，失败保留输入，保存前可看变更摘要。
- [x] 接入页先显示当前生效来源，再分组草稿；持续可见操作区按保存→验证→启用显示下一步与阻断原因，历史/审计为次级区；移除虚假“查看全部”。
- [x] 保留密码、安全操作、修订与同步锁定、所有恢复路径；长表单使用足够宽空间。
- [x] GREEN：独立测试及管理端 typecheck；提交，报告 CSS 类。

### Task 4: 发布工作流与匹配模式

Files: apps/admin/app/upload/**、apps/admin/app/jobs/**、apps/admin/app/match/**；新增 tests/admin/workflow-layout.test.ts；独立发布匹配工作区。

Interfaces: 消费 TabList/TabPanel；冻结产物与发布接口复用，匹配查询能力不扩展；公共样式由主代理补充。

- [x] RED：空上传为中性提示、逐实现缺图继续阻断、READY/失败终态文案准确、三模式只展示选中模式。
- [x] 上传按导入→核对→截图→提交排列；导入按钮在首屏，技术信息/演练为次级；核对表按组件实现展示，支持定位缺图与异常；保留原断点恢复。
- [x] 任务列表显示最近 50 条的真实范围，突出包/版本与中文状态；UUID 次要，动态改称阶段进度，终态结果准确，不编造日志。
- [x] 匹配一次显示元数据检索/精确发布/设计 ID 一种；共有项目环境可折叠，JSON 编辑在高级区，保留现有校验及结果。
- [x] GREEN：独立测试及管理端 typecheck；提交，报告 CSS 类。

### Task 5: 分类、登录与集成验收

Files: apps/admin/app/categories/**、apps/admin/app/login/**、tests/admin 现有断言、tests/browser 必要回归、README.md、docs/design/management-api.md、实施范围文档和新增验证记录；主代理负责。

- [x] RED：分类编辑对话框提交失败保留输入、登录高级入口不抢主操作；实现简洁分类列表+原生对话框，OIDC 显示企业统一登录，令牌入口进高级区。
- [x] 按各任务报告整合 CSS 和现有断言；保留设计令牌，更新设计稿说明的新结构，不重写历史验收。
- [x] 独立代码审查，处理发现；完成四宽度和缩放、键盘、直达/返回与状态浏览器检查。
- [x] 运行 pnpm verify:workspace、pnpm verify:docs、pnpm verify:release、pnpm build、pnpm typecheck、pnpm test；先构建且释放 5173–5177 后运行 pnpm test:browser。记录真实结果与外部未覆盖项。
- [x] 按发布周期一次升根 PATCH 与管理端 PATCH，同步 CHANGELOG，独立 chore 升版提交；最终提供提交记录，不推送。

## 本轮收口

第一、二批实现和限定复审已完成；本地构建、类型、文档／工作区／版本检查、120 项后台专项和固定运行时下完整根测试通过。浏览器 345 通过、2 跳过、2 项真实发布因缺少冻结 SDK Bundle 失败；该外部验收仍为未完成，不能据本计划勾选状态推断 G2 或生产验收通过。详细命令、先前失败、最终结果与提交见[验证记录](../verification/2026-11-28-admin-layout.md)。
