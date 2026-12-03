# 单组件在线示例 P1 · 平台交付

成员 A 维护发布清单、CLI 冻结材料、目录 API 和预览网关。成员 B 维护独立 Gallery 编辑页、编译 Worker 和页面测试。

1. 契约使用 ArtifactRef 的 path、bytes、sha256，编辑文件名为 App.vue 或 App.tsx，源码以 playground/<variantId>/source.txt 登记。源码上限 128 KiB，编译图 JS 与 CSS 总计 512 KiB。
2. CLI 在工作区外消费冻结包，登记独立 runner/<variantId>/ 文件集合。运行时和示例使用同一包版本及 tarball 摘要。
3. Gallery 从精确发布详情读取 channel、variant.codePlayground，在对应 artifacts 路径读取初始源码。以 entry=playground 申请短期 grant。可执行文件经网关按用途分发。
4. Worker 接收 allowedImports，返回 diagnose-result、compile-succeeded 或 compile-error。Runner 接收 run，成功后回复 run-succeeded 及原 requestId。
5. 部署顺序为数据库迁移 019、API 和 Preview Gateway、Gallery。
6. 2026-12-02 用户补充确认首次打开自动运行：Gallery 等可信沙箱就绪后自动编译并运行一次冻结默认示例，之后编辑仍须手动运行。加载期间编辑只改变草稿；提前手动运行会取代首次默认运行。复用现有编译 Worker 与消息通道，不变更冻结材料或服务端执行边界。
7. 2026-12-02 登录与详情加载补充：顶栏「登录」直接导航至固定 `target=gallery` 的 OIDC 入口。会话响应向后兼容增加可选 `username`、`displayName`，仅从已认证身份匹配的托管账号读取，供界面显示；身份与授权仍使用原 subject/roles。顶栏优先显示显示名、用户名，无资料的旧会话沿用 subject。详情预览从申请授权到 iframe load 均显示固定高度加载层；加载后短暂淡入，减少动态效果时关闭动画。iframe load 仅表示文档加载，不宣称组件业务渲染已完成。

## 2026-12-02 本地验收

从同一次 CLI 冻结得到三个包、七个组件的十四个框架实现。同一份材料进入隔离的 PostgreSQL、MinIO 和 Verdaccio，发布作业达到 READY。

- `pnpm exec vitest run tests/contracts tests/unit/code-playground.test.ts tests/integration/cli-bundle-tamper-orchestration.test.ts` 共 604 项通过。
- `A10_FROZEN_BUNDLE` 与 `P1_FROZEN_BUNDLE` 指向同一份完整 bundle。运行 `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/preview-ip-port.test.ts tests/platform/preview.test.ts tests/platform/catalog.test.ts tests/platform/preview-browser.test.ts` 共 29 项通过。覆盖私有与公开授权、废弃与撤权、普通预览兼容，以及两个真实折线图在手动运行后由 360px 改为 410px。
- 同一 `P1_FROZEN_BUNDLE` 下运行 `pnpm exec vitest run tests/integration/cli-playground-bundle.test.ts` 通过。两个工作区外消费者各复制一份修改过的 App.vue 或 App.tsx，安装对应冻结 tarball，分别通过类型检查与构建。
- `pnpm build`、`pnpm typecheck`、`pnpm verify:workspace`、`pnpm verify:docs` 均通过。
- 全仓 `pnpm test` 在本机 Node 26.12.1 下的 Vitest 阶段有 2793 项通过、132 项失败、3 项跳过。T17 宿主测试要求仓内 Node 26.13.0。在 803bba43 的独立副本复现了 T16 安装隔离的同一断言失败。将系统原生 pnpm.exe 加到本次进程 PATH 后，独立 CLI 安装发布、工作台冻结和模板三个用例单独复跑通过。其余全仓失败待逐项归因。
- 浏览器测试使用独立消费者编译器和真实网关。Gallery 页面交互由成员 B 验收。正式 OIDC 与生产预览域的部署验收仍开放。

内置 SDK 的七个组件均提供示例。项目 CLI 在工作台示例使用 auto 适配器且 variantId 符合小写存储规则时生成调试材料。自定义宿主使用普通预览。通用 React 示例只传配置中的属性，容器负责高度；内置 SDK 的尺寸属性由 SDK 材料生成入口显式提供。

详情页入口位于「复制安装命令」下方，点击「在线调试」在新页打开 `/playground/<variantReleaseId>`。既有 `Ready` 版本若没有 `codePlayground`，不会自动补齐材料。开发者须使用新版 CLI、递增组件包版本，在本地重新冻结并发布带材料的新版本；不得覆盖旧版本或只给目录补一个能力标记。`juz package` 仅准备本地材料，`juz publish` 才上传发布，恢复旧材料不会产生在线调试能力。

## 2026-12-02 主分支合并验收

平台和画廊合并于 `f3b24a82`。`83fcdd87` 将画廊临时描述类型替换为公共冻结契约，增加双框架真实页面联调。`ec8f9597` 将平台版本升至 0.2.35、画廊升至 0.1.16。

- `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 通过。设置 `TURBO_FORCE=true` 后，`pnpm build` 执行全部 11 项构建，`pnpm typecheck` 通过。
- `pnpm exec vitest run tests/gallery tests/contracts/code-playground.test.ts tests/integration/cli-playground-bundle.test.ts` 共 99 项通过。`P1_FROZEN_BUNDLE` 指向完整冻结材料。两个工作区外消费者复制并修改示例后都完成类型检查和构建。
- `pnpm exec playwright test -c tests/browser online-code-playground.spec.ts` 共 4 项通过。默认端口由开发服务使用，本次用 `pnpm --filter @company/gallery exec next start --hostname 127.0.0.1 --port 5383` 提供生产构建，将 `GALLERY_TEST_ORIGIN` 设为 `http://127.0.0.1:5383`。覆盖另开页面、高亮、错误定位、手动运行与错误后保留旧预览。
- 将 `P1_GALLERY_PORT` 设为 `5383`，`A10_FROZEN_BUNDLE` 与 `P1_FROZEN_BUNDLE` 指向同一目录。`pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/preview-ip-port.test.ts tests/platform/preview.test.ts tests/platform/catalog.test.ts tests/platform/preview-browser.test.ts` 共 29 项通过，无跳过。隔离的 PostgreSQL、MinIO 和 Verdaccio 完成冻结包发布。生产 Gallery 和编译 Worker 通过真实 API、网关和沙箱 Runner 加载 React、Vue 折线图。两者编辑后都保留 360px，点击运行后变为 410px。
- `pnpm test` 返回 0。T10 阶段 161 项通过、7 项跳过。Vitest 阶段 213 个文件通过，2,948 项通过、2 项跳过。首次回归存在固定工具链缺失，复跑前从本机已有归档恢复测试指定的 Node 26.13.0、配套 npm 与原生 pnpm 12.18.0。

本次验收使用本地隔离服务。正式 OIDC 登录和生产预览域的部署验收仍待上线环境验证。

## 2026-12-02 本地画廊回归

本地开发库停在迁移 018 时，公开目录可列出 `juz-local-test`，但详情 API 返回 503，画廊因此缺少卡片截图并将详情显示为 404。运行 `pnpm dev:infra-migrate` 应用 019 后，从真实目录点击进入详情返回 200，浏览器解码截图得到 800×400，未发布组件仍返回 404。

顶栏改为订阅画廊会话。浏览器用例通过模拟已登录会话，验证公开目录顶栏显示「公司组件」，退出后切回「登录」。`pnpm exec vitest run tests/gallery` 通过 88 项，Gallery 类型检查与生产构建通过。对生产构建运行 `gallery-rendering.spec.ts` 与 `online-code-playground.spec.ts` 共 16 项通过。

## 2026-12-02 当前本地平台真实组件发布

用户确认后，通过真实 CLI 浏览器登录将已冻结的 `juz-local-test-react@0.0.2` 发布到当前本地平台，作业达到 READY。注册表下载摘要与此前干净消费者验证的冻结包一致，旧 0.0.1 保持原样。

当前画廊缩略图、详情页与普通预览正常。详情页「在线调试 ↗」已实际另开编辑页，代码高亮、实时语法诊断、点击运行后更新预览、编译失败保留上次预览均经真实浏览器验证。验收使用本地开发服务，生产部署门槛仍保持开放；操作与证据见[真实组件发布记录](../verification/cli-and-workbench-fixes.md#2026-12-02-用户确认后的真实组件发布与在线调试验收)。

## 2026-12-02 首次自动运行补充

平台 0.2.39、Gallery 0.1.19 已合入本地主分支。打开或刷新编辑页，可信沙箱就绪后自动运行一次默认示例；后续编辑仍须点击运行。加载期间的错误草稿会保留诊断，提前手动运行优先。Gallery 92 项单测、开发与生产模式各 8 项浏览器回归、构建和类型检查通过；真实已发布 React 组件验证了首次自动预览、编辑不更新、点击运行更新及刷新恢复默认。证据见[首次自动运行记录](../verification/cli-and-workbench-fixes.md#2026-12-02-在线调试首次自动运行)。

## 2026-12-03 登录与详情加载补充

`0fa00c5d` 合入登录入口、托管账号显示名/用户名及详情加载动画，保留主分支会话探测优化。平台 0.2.41、Gallery 0.1.21、API 0.1.18。整合后 694 项单测、6 项真实平台测试、35 项生产构建浏览器回归及强制构建/全图类型检查通过；全仓测试未通过，不据此扩展生产验收结论。完整命令与边界见[登录与加载验证](../verification/admin-and-gallery-fixes.md#2026-12-03-画廊登录身份与详情加载反馈)。

## 2026-12-03 登录上线方向确认

用户确认当前继续使用平台账号密码登录，上线后的用户操作与开发环境一致；使用成熟后可升级为公司统一登录体系。本节记录范围决定，不表示已完成网关适配或真实部署验收。

- 当前交付目标：登录页在目标访问网络可达，账号密码登录后返回画廊并显示账号信息，刷新保持有效会话，退出清除私有内容。在线调试继续新标签页打开、首次自动运行，后续编辑手动运行。
- 待实施的部署适配：确认目标环境的登录页入口及必要身份接口路由，配置 HTTPS、精确回调和会话；保留管理端与管理 API 的内网限制，不整体放开 `/identity/` 或以开发模式启动代替适配。现有公网模板及本地身份模式的差异见[部署说明](../guides/gallery-admin-deployment.md)。
- 后续扩展边界：身份认证与平台权限继续分离。接入公司身份源时，复用现有 OIDC 接入与受控身份关联机制，经身份核对后关联原平台权限主体，不按用户名或邮箱自动合并；角色映射、组件归属、审计与撤权分别验收，切换后重新登录，不承诺旧会话继续有效。具体机制见[接入设置](../guides/access-settings.md)。
- 待明确的后续范围：接入公司已有统一登录，或将当前身份服务扩展为其他系统共用的统一登录服务。两者不影响当前账号密码上线目标；本轮不实施多应用身份服务或自动账号迁移。
- 验收仍开放：真实 HTTPS 登录、首次改密、错误密码、停用与撤权、刷新和退出，以及画廊、后台和 CLI 的权限一致性须在目标环境验证。公司统一登录另行验证，不阻塞当前平台账号模式的预发布准备。

本次仅更新范围文档，`pnpm verify:docs` 与 `git diff --check` 通过；未修改登录实现或网关配置，未部署服务。原始架构文档 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

## 2026-12-03 账号密码上线适配实施

后续用户授权实施后，在独立分支 `codex/fix-local-login-deployment` 完成画廊 `/login`、登录尝试和浏览器绑定、公网精确身份路由及 local 生产配置预检。平台版本 0.2.43、Gallery 0.1.23、API 0.1.19。本机生产 Gallery、真实 API / PostgreSQL 与 Docker Nginx HTTPS 已验证错密、首次换密、显示姓名、刷新会话与退出；同时修复新库未初始化签名公钥和 token 表单被覆盖为 JSON 的生产缺陷。

实施计划见[账号密码上线适配](2026-12-03-local-login-deployment.md)，部署参数与网络条件见[生产 local 登录部署](../guides/local-login-deployment.md)。目标服务器和域名尚未提供，未合入主分支、未推送或部署到远端；公司统一登录仍保留为后续范围。
