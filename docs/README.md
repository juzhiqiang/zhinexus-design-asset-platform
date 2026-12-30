# Zhinexus 设计资产平台 — 文档索引

本文件是 `docs/` 的总索引与唯一阅读入口。2026-12-30 补充组件源码接入实施及验证记录后，`docs/` 保留 **60 篇现行与归档文档**（含本索引共 61 篇）：操作指南、工程基线、有效契约、分期用法、核心计划与提案、设计说明、验收材料、在线调试专题以及 16 篇验证汇编。被清理的短期过程计划（2026-11-26～29 共 12 篇）与被替代的过程设计预览目录（`2026-11-30-gemini` 与 `2026-11-30-gemini-glass`）均可通过 Git 历史完整恢复；21 篇 2026-11-26～30 独立验证记录已一字不改归并入两篇新汇编。

## 目录结构

```
docs/
├── README.md                     本文件：总索引、事实来源速查、阅读约定
├── versions.discovery.json       版本发现证据（status 为 official-discovery-only，勿移动）
├── guides/                       使用与运维指南（14 篇）——「现在怎么做」
├── foundation/                   工程基线验证（2 篇，AGENTS.md 指定的事实来源）
├── specs/                        仍然成立的契约与边界（4 篇）
├── phases/
│   ├── phase2/                   二期用法与评估规范（6 篇）
│   └── phase3/                   三期本地接入用法（4 篇）
├── plans/                        核心实施计划与待审提案（8 篇，其中 4 篇 AGENTS.md 登记）
├── design/                       .pen 设计稿说明（2 篇，设计稿本体与最新预览在同目录）
├── acceptance/                   验收材料（2 篇）
├── superpowers/                  专项功能设计与实施计划（2 篇）
└── verification/
    ├── *.md                      16 篇：8 篇阶段主题汇编 + 8 篇专项修复/交付汇编
    └── evidence/                 历史日志、JSON 证据与视觉验收截图素材（勿修改）
```

## 三类文档，三种读法

- **指南（`guides/`）**回答「现在怎么做」——面向开发者与运维人员，随现状维护，是日常操作的第一入口。
- **契约与用法（`specs/`、`phases/`）**回答「接口是什么、边界在哪里」——描述当前仍然成立的组件协议、权限边界与命令行用法。
- **验证汇编（`verification/`）**回答「做过什么、结论是什么、还差什么」——顶部为「终态结论」，正文按 `### <原文件名>.md` 逐条堆叠原始记录且不改写历史正文；阅读早期小节时不要直接复跑其中的历史命令。

## 当前事实来源速查

| 问题 | 应查文档 |
|---|---|
| 整体技术栈与工程基线 | [NestJS / React 基线](foundation/nest-react-bootstrap.md)、[画廊 Next 迁移](foundation/gallery-next-migration.md) |
| 组件源码接入 | [发布和本地安装规则](plans/2026-12-29-source-install.md) |
| 任务拆解 T01–T17 与验收标准 | [完整实现计划](plans/2026-11-11-component-platform-implementation.md) |
| 三人分工与并行依赖 | [三人分工计划](plans/2026-11-11-three-person-allocation.md) |
| 公开画廊与内网后台职责拆分 | [画廊与管理端拆分边界](plans/2026-11-24-gallery-admin-split.md)、[双入口部署](guides/gallery-admin-deployment.md) |
| 七种图表组件公共接口（Vue / React） | [SDK 七种图表公共协议汇总](specs/sdk-chart-protocols.md) |
| 画廊公开/私有渲染边界 | [画廊渲染边界](specs/2026-11-11-gallery-next-public-private-rendering.md) |
| 画廊整站重规划与石墨灰设计提案 | [画廊信息架构重规划](plans/2026-11-30-gallery-information-architecture.md)、[画廊设计稿说明](design/gallery.md) |
| 在线示例代码调试 P1 设计与计划 | [在线代码调试设计](superpowers/specs/2026-12-02-online-code-playground-design.md)、[在线代码调试 P1 实施计划](superpowers/plans/2026-12-02-online-code-playground.md) |
| SDK 兼容性策略与 ECharts 升级 | [ECharts 升级与回退](guides/echarts-upgrade.md)、[SDK 发布汇编](verification/sdk-release.md) |
| 平台上传/发布/预览与运维 | [平台运维](guides/operations.md)、[发布操作边界](guides/publishing.md)、[平台服务汇编](verification/platform-services.md) |
| 真实项目发布与 juz 本地工作台 | [真实项目发布](guides/project-publishing.md)、[juz 工作台指南](guides/juz-workbench.md)、[组件多场景输入](guides/component-inputs.md) |
| CLI 登录、续签、私有 CA 与工作台修复 | [CLI 与工作台修复汇编](verification/cli-and-workbench-fixes.md) |
| 后台排版整改、上线阻断修复、画廊韧性与设计检查 | [后台与画廊修复汇编](verification/admin-and-gallery-fixes.md) |
| 自管账号后台与公司 OIDC / 预览接入 | [自管账号指南](guides/self-managed-accounts.md)、[自管账号设计](specs/2026-11-22-self-managed-accounts-design.md)、[接入设置指南](guides/access-settings.md)、[接入设置设计](specs/2026-11-22-g2-access-settings-design.md) |
| 二期匹配、查询 API 与离线评估 | [组件查询 API](phases/phase2/component-query-api.md)、[评估协议](phases/phase2/evaluation-protocol.md)、[二期验证汇编](verification/phase2-matching.md) |
| 三期本地工程接入（inspect/plan/apply/verify） | [接入计划](phases/phase3/integration-plan.md)、[应用与恢复](phases/phase3/local-project-apply.md)、[验证与 MCP](phases/phase3/local-project-verification.md)、[T15](verification/phase3-t15.md)～[T17](verification/phase3-t17.md) |
| 门槛状态（G0/G1/G2）与上线还差什么 | [门槛与设施汇编](verification/gates-infra.md)、[上线验收清单](guides/release-acceptance.md)、[后台上线差距检查](verification/admin-and-gallery-fixes.md#2026-11-28-admin-release-readinessmd) |

## 分类导航

### 指南 `docs/guides/`（14 篇）

| 文件 | 主题 |
|---|---|
| [quickstart.md](guides/quickstart.md) | 本地开发、三存储启动与运维演练入口 |
| [browser-testing.md](guides/browser-testing.md) | Playwright Chromium 安装、环境变量与 worktree 浏览器测试排查 |
| [juz-workbench.md](guides/juz-workbench.md) | `juz` 本地工作台创建、双框架调试与冻结预览 |
| [component-inputs.md](guides/component-inputs.md) | `api/demo.json` 多场景输入与低代码/工作台契约 |
| [project-publishing.md](guides/project-publishing.md) | 从真实业务项目发布已有组件包（CLI / 后台） |
| [publishing.md](guides/publishing.md) | 发布不可变性、重试恢复与服务端零执行边界 |
| [echarts-upgrade.md](guides/echarts-upgrade.md) | ECharts 6.1.0 基线、6.0.0 候选 hold 结论与回退 |
| [operations.md](guides/operations.md) | 生产部署准备、故障恢复、备份演练与指标令牌 |
| [gallery-admin-deployment.md](guides/gallery-admin-deployment.md) | 公开画廊与内网管理端双入口部署边界 |
| [local-login-deployment.md](guides/local-login-deployment.md) | 账号密码模式的生产环境配置、预检与 HTTPS 验收 |
| [preview-ip-port.md](guides/preview-ip-port.md) | 无独立域名时的同 IPv4 分 HTTPS 端口预览模式 |
| [access-settings.md](guides/access-settings.md) | 公司 OIDC 与预览入口后台配置及凭证过滤 |
| [self-managed-accounts.md](guides/self-managed-accounts.md) | 自主管理账号栈、本机试用与外部 IdP 未验证边界 |
| [release-acceptance.md](guides/release-acceptance.md) | 一期上线验收清单（最新现状以 `gates-infra.md` 为准） |

### 工程基线 `docs/foundation/`（2 篇）

- [nest-react-bootstrap.md](foundation/nest-react-bootstrap.md)：NestJS 12.4.2 + React 19.3.1 + Next 16.4.6 技术栈调整实测基线。
- [gallery-next-migration.md](foundation/gallery-next-migration.md)：画廊 Next.js App Router 迁移与公开/私有渲染边界。

### 契约与规格 `docs/specs/`（4 篇）

- [sdk-chart-protocols.md](specs/sdk-chart-protocols.md)：整合原 6 篇图表协议（折线、柱状、饼图、散点、趋势卡片、排行榜、占比）的双框架公共接口规范。
- [2026-11-11-gallery-next-public-private-rendering.md](specs/2026-11-11-gallery-next-public-private-rendering.md)：画廊公开与私有渲染边界。
- [2026-11-22-self-managed-accounts-design.md](specs/2026-11-22-self-managed-accounts-design.md)：自管账号与成员权限后台设计。
- [2026-11-22-g2-access-settings-design.md](specs/2026-11-22-g2-access-settings-design.md)：公司 OIDC 与预览入口动态配置设计。

### 核心计划与提案 `docs/plans/`（8 篇）

- [2026-11-11-component-platform-implementation.md](plans/2026-11-11-component-platform-implementation.md)：总实现计划 T01–T17（`AGENTS.md` 指定为准）。
- [2026-11-11-three-person-allocation.md](plans/2026-11-11-three-person-allocation.md)：三人分工与并行依赖（`AGENTS.md` 指定为准）。
- [2026-11-11-bootstrap-execution.md](plans/2026-11-11-bootstrap-execution.md)：迁移前首次初始化范围（`AGENTS.md` 注明仅供历史追溯）。
- [2026-11-24-gallery-admin-split.md](plans/2026-11-24-gallery-admin-split.md)：公开画廊与内网管理端拆分边界（`AGENTS.md` 指定为准）。
- [2026-11-30-gallery-information-architecture.md](plans/2026-11-30-gallery-information-architecture.md)：画廊公司/公开目录范围与整站视觉重规划提案（待确认，未改产品代码）。
- [2026-12-02-online-code-playground-platform.md](plans/2026-12-02-online-code-playground-platform.md)：在线调试平台交付、首次运行及发布记录。
- [2026-12-03-local-login-deployment.md](plans/2026-12-03-local-login-deployment.md)：账号密码登录上线适配、任务与验收边界。
- [2026-12-29-source-install.md](plans/2026-12-29-source-install.md)：源码分发、批量接入与发布方配置。

### 二期与三期用法 `docs/phases/`（10 篇）

- **二期 `phases/phase2/`（6 篇）**：[component-query-api.md](phases/phase2/component-query-api.md)（测试直接读取其中样例）、[component-profiles.md](phases/phase2/component-profiles.md)、[component-query-sdk-matrix.md](phases/phase2/component-query-sdk-matrix.md)、[evaluation-protocol.md](phases/phase2/evaluation-protocol.md)、[evaluation-runner.md](phases/phase2/evaluation-runner.md)、[id-evaluation-runner.md](phases/phase2/id-evaluation-runner.md)（附 `id-evaluation-report.example.json`）。
- **三期 `phases/phase3/`（4 篇）**：[integration-plan.md](phases/phase3/integration-plan.md)、[local-project-apply.md](phases/phase3/local-project-apply.md)、[local-project-verification.md](phases/phase3/local-project-verification.md)、[project-support-matrix.md](phases/phase3/project-support-matrix.md)。

### 设计稿与验收材料 `docs/design/`（2 篇）& `docs/acceptance/`（2 篇）

- [design/gallery.md](design/gallery.md)：画廊 `gallery.pen` 说明（含 2026-11-30 石墨灰参考站点校准版、首页与 `/guide` 提案及既有 00–03 实现映射，附 `previews/2026-11-30-gemini-graphite/`、`previews/2026-11-23/` 与 `shaders/`）。
- [design/management-api.md](design/management-api.md)：管理后台 `management-api.pen` 历史画稿说明与 2026-11-28 布局整改摘要。
- [acceptance/platform-test-checklist-2026-11-22.md](acceptance/platform-test-checklist-2026-11-22.md) 与 [acceptance/first-batch-assets-2026-11-22.md](acceptance/first-batch-assets-2026-11-22.md)：试用验收清单与首批组件资产草案。

### 专项功能设计与计划 `docs/superpowers/`（2 篇）

- [superpowers/specs/2026-12-02-online-code-playground-design.md](superpowers/specs/2026-12-02-online-code-playground-design.md)：在线示例代码调试 P1 设计（浏览器 Worker 编译、CodeMirror 6、沙箱 iframe 与隔离协议）。
- [superpowers/plans/2026-12-02-online-code-playground.md](superpowers/plans/2026-12-02-online-code-playground.md)：在线示例代码调试 P1 实施计划与双人任务边界（T1–T10）。

### 验证汇编 `docs/verification/`（16 篇）

| 汇编 | 合并篇数 | 内容与终态要点 |
|---|---|---|
| [sdk-charts.md](verification/sdk-charts.md) | 19 | T02/T03 核心与适配、T09 六种图表交付与计数演进（Windows 原生复验清单未执行） |
| [sdk-release.md](verification/sdk-release.md) | 30 | T10 兼容性纪律、混合版本三闸门、探针体系与 SDK/CLI 各版本发布验收 |
| [platform-services.md](verification/platform-services.md) | 33 | T04–T08 平台能力、T11/T12 运维试点、C 侧集成/隔离/分发/生产准备 |
| [phase2-matching.md](verification/phase2-matching.md) | 45 | 二期上下文、档案、打分、候选、检索、ID 匹配与查询 API 验证链 |
| [phase3-t15.md](verification/phase3-t15.md) | 14 | T15 项目导入与矩阵、CLI 0.0.13 验收、2026-11-22 视觉验收（300/302） |
| [phase3-t16.md](verification/phase3-t16.md) | 23 | T16 契约、断言审查、产品红与技术验收、CLI 0.0.14 冻结 |
| [phase3-t17.md](verification/phase3-t17.md) | 38 | T17 矩阵执行器、CLI 0020–0023 回归、黑盒验收与 CLI 0.0.23 候选 |
| [gates-infra.md](verification/gates-infra.md) | 16 | G0/G1（已放行）/G2（未通过）、基础设施、Next 迁移、IP 端口预览与自管账号 |
| [project-publishing.md](verification/project-publishing.md) | 3 | 真实项目 CLI 发布、修复补录与 `juz` 简化发布四服务链 Ready 证据 |
| [self-managed-accounts.md](verification/self-managed-accounts.md) | 2 | 自管账号创建核查、本地管理员播种、令牌修复与后台登录页 |
| [gallery-admin-split.md](verification/gallery-admin-split.md) | 2 | 画廊/管理端拆分集成验证与只读安全边界审查（P0-1～P2-16） |
| [cli-and-workbench-fixes.md](verification/cli-and-workbench-fixes.md) | 5 | 2026-11-26～27 juz 工作台缺陷修正、CLI 登录方式、两小时续签、私有 CA 与冻结分发 |
| [admin-and-gallery-fixes.md](verification/admin-and-gallery-fixes.md) | 16 | 2026-11-26～30 后台功能/排版整改、上线阻断修复、画廊预览/韧性修复与设计稿验证 |
| [source-install.md](verification/source-install.md) | — | 源码接入契约、实现范围与主要验证结果 |
| [source-install-final-browser-rerun.md](verification/source-install-final-browser-rerun.md) | — | 首轮完整浏览器复验结果、失败分布与源码专项复跑 |
| [source-install-merge-acceptance.md](verification/source-install-merge-acceptance.md) | — | 源码冻结包网页发布复验与 `main` 基线对照 |

原始日志与 JSON 证据位于 `docs/verification/evidence/`，保持只读不改。按原文件名检索所属汇编：

```bash
grep -rl '^### <原文件名>' docs/verification/
```

核对汇编内原记录篇数：

```bash
grep -c '^### .*\.md' docs/verification/<汇编>.md
```

## 阅读注意与尚未关闭事项

- **G1 已放行，但 G2 仍未关闭**：真实公司 OIDC 登录与撤权、生产独立预览域 DNS/TLS、生产镜像 digest、生产等量备份 RPO/RTO 与容量 SLA、两个真实 Vue/React 业务项目试点，均待测试/生产环境实测闭环。
- **ECharts 6.0.0 仍为 hold**：peer 保持 `6.1.0`，勿依据早期草案升级或扩大范围。
- **既有未关闭专项**：2026-11-22 视觉验收三项阻断（V01/V02/V03，见 `verification/phase3-t15.md`）、T09 Windows 原生复验与自管账号真实外部 IdP（Keycloak）验收仍未关闭。
- **旧路径说明**：经过六轮整理，`docs/superpowers/`、`docs/phase2/`、`docs/phase3/`、已合并的 `docs/verification/2026-11-*.md` 单篇、已完结的 `docs/plans/2026-11-26..29-*.md` 短期计划、分拆的 `docs/specs/2026-11-1*-sdk-*-protocol.md` 以及两套被替代的 `docs/design/previews/2026-11-30-gemini*` 预览目录均已移除或归并，均可通过 Git 历史按原路径恢复。
