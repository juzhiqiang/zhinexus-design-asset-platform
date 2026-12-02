# 验证汇编：CLI 与 juz 工作台修复

## 终态结论

本汇编合并 2026-11-26 至 2026-11-27 的 5 篇 CLI 与 juz 本地工作台修复验证记录，原记录正文保持原貌。核心现状：

- **juz 工作台与常规开发**：修复 5 项工作台与常规组件开发缺陷，支持零配置项目初始化与双框架脚手架验证。
- **CLI 登录、两小时续签与私有 CA**：补齐登录方式与活跃令牌续签，私有 CA 证书快照在发布/上传/续签全链路持续生效。
- **发布可靠性与冻结分发**：按上传计划真实分片上传并校验 ETag，排他冻结候选包禁止同版本静默覆盖。

## 逐条合并记录

### 2026-11-26-juz-cli-fixes.md

### juz CLI 缺陷与常规组件开发验证记录

日期：2026-11-26（Asia/Shanghai）。本记录独立于原工作台交付，不改写历史验收。

#### 范围与基线

- 基线 `407b1628`，分支 `fix/juz-component-development`。工作目录为 `C:/Users/10208/.codex/worktrees/juz-cli-fixes/zhinexus-design-asset-platform`。
- 修复并发调参、项目编译配置、Vue SFC 类型及声明、有效数据绑定校验、启动包选择五项问题；将业务源码改成普通 TSX / SFC，消费者桥接收进 `.juz/`。
- 独立审查补充了插件钩子覆盖文件访问策略及普通 SFC 的本地类型声明引用两项，均先补失败测试再修正。
- 没有共享契约、Schema、工作区成员、服务端发布协议变化。原架构 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。
- 实施期间其他任务将 main 升到 `0.2.3`；本分支根版本顺延为 `0.2.4`、CLI 为 `0.1.1`。未自动合并 main 的新提交，主工作区 tracked 文件未修改。

#### 工具链

固定使用 bootstrap 校验的 Node `26.13.0` 与 pnpm `12.18.0`，没有放宽 engines。系统 Node 24.6.0 不能安装基线中既有 Angular 依赖的工具链组合。

以下命令在本分支工作目录执行。为避免全局命令漂移，实际 PowerShell 前置如下；表内 `pnpm` 表示该可执行文件：

```powershell
$env:PATH="$PWD/.tools/node-v26.13.0-win-x64;$env:PATH"
$pnpm = "$PWD/.tools/pnpm-native-12.18.0/package/pnpm.exe"
```

详细输出保留在本机 ignored `test-results/cli-fixes/`。浏览器和独立安装证据保留在 `test-results/workbench/`，没有将临时目录或凭据加入 Git。

#### RED → GREEN

| 问题 | 实际 RED | 最终 GREEN |
| --- | --- | --- |
| 并发控件编辑 | 挂起两个验证响应，label/value 编辑互相覆盖 | 每个实现累积待验证输入并用 revision 拒绝过期响应；框架切换、保存竞态通过浏览器验证 |
| Vite 项目配置 | alias / 虚拟插件 / CSS 模块无法显示；常规 resolve('src') 的 cwd 错误 | 清除平台凭证的项目编译子进程加载配置；真实 alias、插件、CSS 样式与源码热更新通过 |
| Vue SFC 与声明 | tsc 无法检查普通 SFC；本地 Props 文件/目录引用产生 NodeNext 错误 | vue-tsc 检查正常 SFC；错误类型产生 TS2322；真实 tarball 安装后 NodeNext 正确类型通过、错误 Props 失败 |
| dataProp | 无效标量/数组及越界值经绑定绕过 API / 控件校验 | 校验最终有效 Props、基础数组和全部保存状态；失败保存不改写文件摘要 |
| dev 包选择 | 错误选择仍启动监听；目录与配置路径语义不一致 | 启动前复用共享包选择；错误选择退出且端口未占；实际安装 CLI 的包名、目录、配置路径均选择 Vue |
| 插件策略覆盖 | config / configResolved / configureServer 各自放宽 fs 后，越界 @fs 请求均返回 200 | 三个钩子反例均返回 404，保留组件渲染及框架生命周期；HTTP 外层还校验 realpath |
| 声明引用遗漏 | 普通 SFC import type './props'，其中转导出 './types'，最终 NodeNext 失败 | AST 仅整理模块引用，支持文件与目录声明、转导出及 import() 类型；普通字符串字面量保持原值 |

安全修复迭代中曾将原始 `publicDir:false` 和 Windows 路径覆盖 Vite 已解析配置，导致浏览器失败；已分开配置阶段和 resolved 阶段，保留 Vite 正规化路径、禁用目录表示与客户端目录，再取得下面的最终通过结果。未把该次失败算成通过。

#### 实际执行结果

| 命令 | 结果 | 日志 |
| --- | --- | --- |
| `pnpm --filter @company/component-cli typecheck` | 通过 | 终端输出、root typecheck 日志 |
| `pnpm --filter @company/component-cli build` | 通过，契约内联与探针检查通过 | cli-final-build.log |
| `pnpm exec vitest run tests/unit/workbench-state.test.ts tests/unit/workbench-server.test.ts tests/unit/workbench-project.test.ts tests/unit/workbench-lifecycle.test.ts` | 4 文件，16 项通过 | unit-final.log |
| `pnpm exec playwright test --config tests/workbench/playwright.config.ts` | 11 项通过，57.0s | browser-final.log |
| `pnpm exec vitest run tests/integration/workbench-installed.test.ts tests/integration/workbench-freeze.test.ts tests/integration/workbench-templates.test.ts` | 3 文件，3 项通过，30.35s | integration-final.log |
| `pnpm verify:workspace` | 11 成员、安全服务依赖图通过 | workspace-final.log |
| `pnpm typecheck` | 15 任务通过；CLI 实际执行，14 个缓存；根 tsc 退出成功 | typecheck-final.log |
| `pnpm exec turbo run typecheck --force --only` | 11 任务通过，0 缓存，2.705s | force-types-final.log |
| `pnpm exec turbo run build --force` | 11 任务通过，0 缓存，21.354s | build-final.log |
| `pnpm test` | **未全绿**：T10 为 161 通过、7 skipped；Vitest 为 165 文件通过、2 文件失败，2619 通过、20 失败、2 skipped | all-tests.log |
| `$env:T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH="$env:LOCALAPPDATA/ms-playwright"; pnpm exec vitest run tests/acceptance/t17-matrix/browser.test.ts` | 指定已安装浏览器的实际目录后，22 项全部通过 | t17-browser-environment.log |
| `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/workbench-publishing.test.ts` | 真实 PostgreSQL、MinIO、Verdaccio、Nest HTTP，1 项通过，21.79s | real-platform-retry.log |
| `pnpm exec vitest run tests/integration/workbench-installed.test.ts` | 最终 README 与构建产物打包后的仓外安装，1 项通过，15.16s；摘要与交付 tgz 完全一致 | installed-final.log |

全仓首次 20 项失败中，14 项来自 T17 默认 `.tools/playwright` 目录不存在；上表通过显式环境变量复测该文件，未修改测试或降低断言。剩余 6 项属于 `tests/admin/console-render.test.ts`：上传页 mock 值形状不匹配、页面文案断言与当前页面不匹配、match 页缺少 App Router 测试上下文等。通过 `git diff --name-only 407b1628 -- apps/admin tests/admin vitest.config.ts` 确认相关源码、测试与配置未在本分支修改。未将各轮结果相加冒充一次全仓通过，也未修改后台来消除本任务范围外失败。

曾尝试直接在主工作区复测后台文件，但该工作区缺少 root React 依赖，止于导入失败；该尝试不作为“main 已复现同样六项失败”的证据。当前结论仅限基线文件未变、此分支的实际失败输出。

最后一次真实平台测试初试与强制构建并发，API dist 正被重建，runner.js 暂时不存在，故失败（real-platform-final.log）。待强制构建完成后串行重跑通过（real-platform-retry.log）；先前失败保留，不算作通过。

真实平台验收使用隔离服务与测试签名的 OIDC CLI 身份，不代表生产 OIDC、TLS、公司网络入口或线上部署通过。mock HTTP 的仓外闭环另有 `mockHttp:true` 标记，不与真实存储结果混用。

#### 交付物与摘要

生成命令：`node packages/component-cli/scripts/pack-juz.mjs --out .release/juz-cli-fixes-20261126`。

- CLI：`juz-cli 0.1.1`，570325 字节。
- SHA-256：`066692603b0f4dd401870145ffaf577847d697d6b8600771024915e79594fa78`。
- 工作分支产物：`.release/juz-cli-fixes-20261126/juz-cli-0.1.1.tgz`。
- 为便于本机安装，同摘要副本放在 `D:/project/zhinexus-design-asset-platform/.release/juz-cli-fixes-20261126/juz-cli-0.1.1.tgz`。该目录被 Git 忽略。
- `test-results/workbench/independent-cli.json` 与 `real-platform.json` 均记录上述最终 CLI tgz 摘要；没有仅验证源码后交付不同 tgz。
- 架构文件再次核对为本记录开头的原始摘要。

#### 开发方式和未覆盖边界

- 默认先建单框架包；`all` 明确是两个独立发布包，不是强制每个组件开发两遍。
- 日常只写 `src/Demo.tsx` / `src/Demo.vue` 和普通导出，使用框架 Props、回调/Emits、生命周期。桥接由生成消费者承担。
- `playground.json`、API、文档和配置仍是调试/发布元数据，总工程文件仍比单一最小组件模板多；不宣称完全无配置。
- 原有项目不会自动迁移为新模板；自定义 Provider、插槽和初始化仍通过已有消费者适配。项目插件是可信本地 Node 代码，不是操作系统沙箱，不能据浏览器隔离推断其无本机文件权限。
- 类型整理覆盖已发射的相对本地文件/目录引用，不承诺替自定义 TypeScript 路径别名、任意声明打包器或复杂跨包类型做迁移。
- 独立 CSS 仍按普通组件库的导出和消费者引入约定处理；本轮不新增自动样式发布协议。默认模板内联样式和源码 CSS 模块配置已实际验证。
- 未执行整个平台的 `test:browser`、生产身份/TLS验收、Git push、npm 发布或部署；没有合并本分支。

#### 聚焦提交

- `5d1c6af1`：范围与计划。
- `d7105b30`：有效绑定与全部状态校验。
- `6f2e487d`：启动前统一包选择与框架校验。
- `ddba9de8`：并发草稿、项目编译配置与常规组件模板。
- `b58d300e`：项目插件钩子安全策略与真实路径授权。
- `c1a14c74`：Vue 本地类型发布声明整理。

独立审查最终限定复核未发现新的阻断问题；审查者未代替本记录的浏览器、仓外安装与真实平台执行结果。全仓六项后台测试仍是后续集成门禁的未完成项。

### 2026-11-27-cli-login-methods.md

### CLI 三种登录方式与 HTTP 接入验证

日期：2026-11-27。环境：Windows、Node v24.6.0、全局 pnpm 12.18.0。基线提交 `959c1411`，工作分支 `feat/cli-login-methods`；开始时工作区干净。

#### 行为与范围

- `juz login` 交互选择账号密码、浏览器授权或 Token；`--method` 可直接选择，`--username` 隐含密码方式，`--token` 保持非交互登录。三种方式互斥，密码没有命令行明文参数。
- HTTP/HTTPS 均允许，HTTP 登录提示建议使用 HTTPS。保存地址复用、发布前置检查及 integrate 的 API/registry 读取不再限制非回环 HTTP；HTTPS 证书校验仍开启。
- 密码与手动输入 Token 隐藏输入；首次换密需要输入并确认新密码。只保存经 API 会话验证的 Token 与精确 origin，失败保留旧凭据，异源密码入口在发送前拒绝。
- 自托管元数据兼容提供密码入口与后台浏览器表单入口；密码接口只为精确注册的 client 签发对应身份。缺省仍为 web，未知、空值、null 与对象 client_id 拒绝。外部公司身份源不假设提供密码入口。
- 浏览器仍使用 state 与 S256 PKCE；后台页面和错误回跳识别 CLI 回环 callback，身份服务继续核对精确注册 URI。未改变生产 OIDC、预览 HTTPS 策略和现有权限。

#### RED 与定向 GREEN

原始日志位于本机忽略目录 `test-results/cli-login-methods/`，不提交完整日志或凭据。

| 验证 | 实际结果 |
| --- | --- |
| 基线 access CLI / credentials / metadata 三文件 | 9 测试通过 |
| 新增行为初次 RED | 10 失败、72 通过；其中 JWK 初始化夹具已修正，独立重跑确认 CLI 期望值仍错误地取得 web client |
| 显式 null client_id 的独立 RED | 1 失败、24 通过，确认被错误地当作缺省 web |
| 非回环 HTTP API/registry 的独立 RED | 1 失败，确认旧逻辑返回 INVALID_ENDPOINT |
| 登录、秘密输入、access、onboarding、identity、后台和全部 contracts 定向回归 | 30 文件、677 测试通过 |
| 真实 Nest/PostgreSQL 定向回归 | 3 文件、6 测试通过，两轮独立环境均通过 |
| 审查者重跑 CLI/secret/contracts | 3 文件、19 测试通过 |
| 审查者重跑 project-plan-network | 1 文件、33 测试通过 |

主要命令：

```powershell
pnpm exec vitest run tests/unit/cli-login-methods.test.ts tests/unit/cli-secret-prompt.test.ts tests/unit/access-cli.test.ts tests/unit/access-credentials.test.ts tests/unit/component-cli-onboarding.test.ts tests/unit/local-identity.test.ts tests/unit/admin-login-page.test.ts tests/admin/login-page.test.ts tests/contracts
pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/cli-login-methods.test.ts tests/platform/local-development.test.ts tests/platform/access-oidc.test.ts
pnpm exec vitest run tests/integration/project-plan-network.test.ts
```

真实平台检查使用独立 Docker 基础设施、独立数据库与 bucket，不访问或修改共享本地平台数据。新增平台用例验证真实密码签发 CLI 身份、默认 web 身份、拒绝未知客户端及错误密码，再用签名 Token 经 CLI 保存和真实会话验证。浏览器 PKCE 协议由 CLI 本地 HTTP 夹具与既有真实平台 OIDC 用例覆盖；不把夹具称作公司身份源验收。

#### 工程、浏览器与审查

- `pnpm verify:workspace`：11 个成员、依赖方向、公开包与服务端边界通过。
- `pnpm build:services`：5 个任务实际执行通过。
- `$env:TURBO_FORCE='true'; pnpm typecheck`：15 个任务实际执行、0 缓存，根及后台测试 TypeScript 检查通过。
- `$env:NEXT_PUBLIC_SITE_URL='http://127.0.0.1:5173'; $env:TURBO_FORCE='true'; pnpm build`：串行执行时 11 个任务实际执行、0 缓存通过。首次与 typecheck 并发执行时示例 Vue 缺失重建中的 style.css；没有修改 SDK，串行重跑排除了该执行竞争。
- `pnpm test`：T10 Node 测试 161 通过、7 个既有跳过；Vitest 首轮 172 文件通过、5 文件失败、2 个 worker 错误，2665 测试通过、21 失败、2 个既有跳过。该命令退出 1，不记为全绿。失败组全部按下列真实环境重跑，未修改任何失败用例：
  - T17 要求仓库固定 Node v26.13.0/npm 11.20.0，当前系统 Node v24.6.0 不满足其验收夹具；另需准备匹配的 Chromium 缓存。`$env:T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH=Join-Path $env:LOCALAPPDATA 'ms-playwright'; pnpm exec ./.tools/node-v26.13.0-win-x64/node.exe ./node_modules/vitest/vitest.mjs run tests/acceptance/t17-host tests/acceptance/t17-matrix`：23 文件、306 测试全部通过。
  - `project-inspect.test.ts`、`project-plan.test.ts` 的 worker 在系统 Node v24.6.0 首轮和独立重跑均以 3221226505 退出；`pnpm exec ./.tools/node-v26.13.0-win-x64/node.exe ./node_modules/vitest/vitest.mjs run tests/integration/project-inspect.test.ts tests/integration/project-plan.test.ts`：2 文件、116 测试全部通过。仅确认运行时差异，未在本任务追查 Node 原生进程退出原因或变更 CLI 的最低 Node 支持范围。
  - 因其余组已通过，未再次重复完整长耗时套件；不得把定向补跑改写成系统 Node v24.6.0 下 `pnpm test` 退出 0。
- 本机 Chromium 实际打开当前后台 CLI 授权页：表单可见、密码 type=password、回调保持、伪装回环域名被拒绝，截图已本地检查。没有重启或停止用户已有的前端服务。
- 全仓回归中的 T17 浏览器用例初次因固定 `.tools/playwright` 目录未准备而失败；设置 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH` 指向本机现有 Playwright 缓存后，`pnpm exec vitest run tests/acceptance/t17-matrix/browser.test.ts` 实际 22 测试全部通过。未修改 T17 源码、断言或版本。
- 代码审查者只读检查实现和测试，未发现阻断问题；另用 Windows PTY 的虚构输入确认秘密不回显及 Ctrl+C 可取消。
- 当前本机 API 元数据已返回新增密码/浏览器入口；仅检查公开元数据，没有读取或替换用户登录凭据。

#### 升版与最终安装

功能提交：`31c29807`。兼容变化按 0.x 规则递增 PATCH：平台根 0.2.10、CLI 0.1.4、API 0.1.9、admin 0.0.12，CHANGELOG 独立随升版提交。`pnpm install --lockfile-only --ignore-scripts` 返回 Already up to date，锁文件没有手工修改。

升版后再次使用全局 pnpm 执行 `pnpm verify:workspace`、`$env:TURBO_FORCE='true'; pnpm typecheck` 与配置本机 SITE_URL 的 `pnpm build`：分别通过；typecheck 15 个任务、build 11 个任务，均为 0 缓存。

`pnpm --filter @company/component-cli pack:juz` 生成冻结分发包 `packages/component-cli/.release/juz-cli-0.1.4.tgz`（584842 bytes），SHA-256：`fd15cfde4c776f706bdada73b397707ef7feb8ddf68da6c3a50d6de98f857258`。

- 在工作区外新建临时消费者，通过 `npm install --prefix <临时目录> <同一份 tgz> --no-audit --no-fund --foreground-scripts` 安装；真实 postinstall 成功准备 Chromium 缓存，56 个包安装完成。
- 对已安装包实际运行版本/帮助、HTTP 密码登录、浏览器 S256 PKCE 回环夹具、Token 进程登录、凭据隔离及隐藏输入检查，全部通过。这些登录网络服务明确为本机 synthetic 夹具；真实签名和会话由前述 Nest 平台用例覆盖。
- 通过 `npm install -g <同一份 tgz> --no-audit --no-fund --foreground-scripts` 更新本机 CLI，postinstall 成功，`juz --version` 实际返回 0.1.4，帮助含三种登录方式和 HTTP 建议。
- 最终全局 CLI 另用 Windows PTY 输入虚构密码，输出未回显；使用非 HTTP(S) 地址使请求在联网前拒绝，未写入临时凭据文件。
- 安装后再次计算冻结 tgz SHA-256，和上述摘要一致；没有重新打包，没有读取或替换用户原有登录文件。
- 最终构建后，已有 Nest watch 未自动拉起 API/网关。触发原监听进程重新编译，保持原运行环境；临时刷新后已恢复源文件原始字节，`git diff --exit-code -- apps/api/src/server.ts apps/preview-gateway/src/server.ts` 返回 0。最终 `GET http://127.0.0.1:3000/healthz`、`GET http://127.0.0.1:3001/healthz` 均成功，`GET /v1/auth/oidc/cli` 再次确认两种新增入口和 zhinexus-cli 客户端。

#### 边界与基线

未执行 npm/Verdaccio 对外发布、push、tag 或合并；未把本机通过等同公司生产 OIDC、远端 HTTP 网络、生产反向代理和 TLS 部署验收。未运行完整浏览器套件，因 5173–5177 上有用户开发服务，改用独立 Chromium 定向检查；完整套件仍须按原规则释放端口后运行。

原架构文件 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

### 2026-11-27-cli-release-reliability.md

### CLI 发布可靠性修复验证

#### 范围与基线

- 2026-11-27，基线 `e8d61cc0`；Node 26.13.0 / pnpm 12.18.0 / Windows x64。
- 四项修复：multipart 真实切片和 ETag 检查点、同会话 URL 续签、私有 CA 连续信任、分发候选不可覆盖。
- 原用户组件及其冻结材料不参与重打包或重发；本次使用随机隔离的 PostgreSQL / MinIO / Verdaccio 测试设施，不接管已有容器。

#### TDD 记录

- 契约 RED：`pnpm exec vitest run tests/contracts/upload-contract.test.ts`，1 失败 / 3 通过；合法 refresh 请求因未注册契约被拒。
- API RED：`pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/upload-refresh.test.ts`，2 失败；真实 HTTP refresh 路由返回 404。
- 契约 GREEN：`pnpm --filter @company/contracts schemas:generate`、强制 `pnpm build:services` 后，`pnpm exec vitest run tests/contracts/upload-contract.test.ts tests/contracts/api-schema.test.ts`，2 文件 / 35 测试通过。
- API 初轮 GREEN：`pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/upload-refresh.test.ts tests/platform/uploads.test.ts tests/platform/storage.test.ts`，3 文件 / 8 测试通过。完成原 multipart 第 1 片后重启 API、refresh 原 uploadId、上传剩余 2 片、冻结同一 SHA-256；TTL 未变化。

#### 后续收口

- API 补充同渠道不同 client、已停用身份后，重跑 `tests/platform/upload-refresh.test.ts`，2/2 通过。`pnpm verify:workspace`、`pnpm verify:docs` 通过；原架构 SHA-256 为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`，与基线一致。

#### CLI、CA 与分发的 RED/GREEN

- CLI 上传 RED：新增最初 21 项中 19 项按预期失败、2 项单 PUT 边界通过；实现后扩为 26 项，全部通过。覆盖 11 MiB 的 5/5/1 MiB、ETag、原会话续签、403 有界恢复及恶意计划。
- CA RED：最初 7 项中 6 项失败；保存证书快照、共享严格 TLS 请求层后专项通过。根集成增加命令级用例，先复现登录成功后发布出现 UNABLE_TO_VERIFY_LEAF_SIGNATURE，再验证 publish/refresh/resume/status。
- 检查点 RED：2/2 按预期失败，部分写入破坏旧 JSON、损坏 JSON 静默当新会话。改为同目录排他临时文件、flush、rename 后通过；损坏或不可读时保留文件并失败关闭。
- 分发 RED：4 项中 3 项失败，复现改写 mtime、不同摘要覆盖及并发不同候选双成功；改为输出卷临时完整文件加 fs.link 排他创建后 4/4 通过。
- 独立只读审查发现 P1：CA 原生传输缺 Content-Length，真实 MinIO 返回 411。新增长度断言先失败，按已知 body 的真实字节数补充长度后通过；独立复核的无凭据探测从 411 变为正常鉴权阶段 403，专项 3 文件 39/39 通过。

#### 根工作树集成验证

- `pnpm exec vitest run tests/unit/cli-ca-continuity.test.ts tests/unit/cli-upload-recovery.test.ts tests/unit/cli-session-durability.test.ts tests/unit/juz-distribution.test.ts`：4 文件 43/43 通过。初轮分发测试因新工作树未构建 CLI dist 而失败；补齐实际构建后重跑通过，未将缺产物失败算作行为 RED。
- `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/upload-refresh.test.ts tests/platform/cli-upload-refresh.test.ts tests/platform/uploads.test.ts tests/platform/storage.test.ts`：4 文件 9/9 通过，使用隔离的真实 PostgreSQL、MinIO 和 Verdaccio。新用例首轮材料缺必需 notes、末尾 SQL 列名笔误在验证期间修正。
- 新用例通过公共 `runCli publish` 入口恢复：11 MiB JavaScript 测试资产首片成功后中断，保存 ETag，重启 API，再把 URL 标为过期。第二轮保存 CA 强制原生请求层（HTTP MinIO，真实私有 HTTPS 在 TLS 专项验证），同会话续签并上传剩余材料，真实 worker 达到 READY。校验原幂等键、会话、multipart ID 与完整 SHA-256，数据库仅一个上传会话、一次续签审计。合成组件不是浏览器消费证据。
- 强制 `pnpm build`：11/11 tasks，0 cache；强制 `pnpm typecheck`：服务前置构建和 15/15 tasks，0 cache，根及 admin 测试类型检查通过。输出位于忽略的 `test-results/cli-reliability/`。

#### 冻结候选与仓外真实发布恢复

- `node packages/component-cli/scripts/pack-juz.mjs --out D:/project/zhinexus-design-asset-platform/packages/component-cli/.release`：生成 juz-cli 0.1.6，599814 bytes。只冻结这一个交付候选，后续验收均使用同一文件。
- SHA-256：`7471f569c4fb684c84ca0a1beffc2c6495902576b91cf80945b057321c2439a4`。
- 设置 `JUZ_TEST_TARBALL` 为该候选后执行 `pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/cli-upload-refresh.test.ts`：1/1 通过，16.07s。仓外 npm 安装后由独立进程运行实际 dist/bin.js，首轮第 2 片注入 503，次轮在新进程中读取原检查点及保存 CA，经 API 重启、同会话续签后真实 worker 达到 READY；冻结候选未再打包。
- 最初采用同进程导入安装包时，上传本身达到 READY，但 Windows 锁住已加载的 Rolldown .node 文件，测试清理返回 EPERM。改为独立 bin 进程后正常清理；另修正 Windows --import 参数为 file URL。单独清理最初遗留目录的命令被执行策略拒绝（仅返回 blocked by policy，未给更细原因），目录 `C:/Users/10208/AppData/Local/Temp/juz-real-multipart-OiYQXf` 保留，未换路线重试删除。
- 原 juz-cli 0.1.5 候选 593994 bytes，SHA-256 `41f996634e5affbf3d8521fac9c2d84e657d94059027e75695b3799dc33b77f2` 保持不变。早期记录中的其他 0.1.5 摘要为既有历史，不在本次重写。

- 同一个 `JUZ_TEST_TARBALL` 执行 `pnpm exec vitest run tests/integration/workbench-installed.test.ts --fsModuleCachePath <独立临时缓存>`：1/1 通过，22.93s。真实 Chromium 验证 create all、init source、dev Vue、package React、冻结只读 preview、login、publish interrupted/resume；此项 HTTP 平台为 mock，真实存储另由上项覆盖。`test-results/workbench/independent-cli.json` 记录 CLI 0.1.6、同一冻结 SHA-256、uploadCreates=1、originalKeyRetained=true。

#### 完整回归的环境修正记录

- 首轮因新 worktree PATH 仅有 pnpm 脚本 shim，仓外 execFile 测试出现 spawn pnpm ENOENT，已停止该轮并保留 `test-pnpm-shim-interrupted.log`。
- 第二轮使用原工作区的 Node/原生 pnpm：T10 为 161 通过、7 跳过；Vitest 为 181 文件通过、6 文件失败，2796 测试通过、13 失败、2 跳过，耗时 759.51s。一个失败为遗漏的 refresh 契约 fixture 快照，另外 12 个依赖当前 worktree 内的精确 Node/工具链路径；另有提前失败引发的清理错误，未把此轮记为通过。
- 通过既有生成器补齐 `tests/fixtures/releases/g1/json/api-messages.json`；在忽略的 `.tools/` 下准备该 worktree 自身的 Node 26.13.0、npm 11.20.0、原生 pnpm 12.18.0，未新增任何 `.ps1`。重跑上述 6 个失败文件，118/118 通过，24.37s，日志 `environment-regression.log`。
- SDK 测试重建 dist 时并行追加根 tsc 曾遇暂态缺产物；停止并行检查后，顺序强制 `pnpm typecheck` 通过，服务前置 5/5、全图 15/15 tasks 均 0 cache，根及 admin 测试检查也通过，日志 `typecheck.log`。
- 测试补充提交 `65135754`，独立升版提交 `076aad66`（平台 0.2.16、CLI 0.1.6、API 0.1.12）已生成。整合当前 main 后的最终完整回归仍待执行，不据专项通过宣称全量通过。
- 本次不构成生产部署或公开 npm 发布验收。既有 Node DEP0190 警告尚在，不宣称零警告。

#### 最终整合回归（2026-11-28）

- 用户明确授权本地合并 main 并清理本次开发分支，不包含 push、远程 tag、部署或 npm 发布。
- 主分支期间新增 `d6a90508` 与 `ab272972`，仅涉及设计规范、忽略规则与 README 重组。`e1f81b20` 将其整合到修复分支；唯一 README 冲突保留 main 的新结构，将恢复与 CA 说明放入 CLI 章节。两侧 `git cherry` 检查未发现重复补丁。
- 使用当前 worktree 自身 Node 26.13.0 / 原生 pnpm 12.18.0，设置 `TURBO_FORCE=true` 与本机 Playwright 路径，顺序运行 `pnpm test --reporter=verbose`：服务前置构建/类型检查 5/5 tasks 通过、0 cache；T10 为 161 通过、7 跳过、0 失败；Vitest 为 187/187 文件通过，2809 通过、2 跳过、0 失败，790.11s，命令退出码 0。
- 完整日志原为工作树忽略目录 `test-results/cli-reliability/test-final.log`，合并清理前连同前轮日志与冻结候选、仓外验收证据复制保留到主工作区 `test-results/cli-release-reliability-2026-11-28/`，不纳入 Git。
- 合并结果复用已验收的 CLI 0.1.6 冻结候选，不因文档整合重新打包；原架构文件与 0.1.5/0.1.6 候选摘要继续单独核对。

#### 修复提交

- `b281e1a7`：原上传会话的对象与分片 URL 安全续签。
- `86692db4`：同版本 juz 分发候选不可覆盖。
- `49e433bf`：CLI 实际分片上传与同会话恢复。
- `909d7181`：私有 CA 在后续请求与令牌续签中持续生效。
- `b4034f52`：发布链路 CA 贯通、二进制长度与原子上传检查点。
- `65135754`：续签契约快照、冻结 CLI 独立进程验收。
- `076aad66`：独立升版至平台 0.2.16、CLI 0.1.6、API 0.1.12。
- `f45e1e23`：CLI 恢复说明、冻结候选验收与中间失败留痕。

#### 合并后复核（2026-11-28）

- main 从 `ab272972` 快进到 `cc1ef542`，代码与完整回归时相同，后者仅追加计划和验证结果。主工作区同时由另一项任务使用 `chore/admin-function-layout-review`，本次在自身隔离 worktree 更新 main，保留该并行分支及其文件。
- main 上顺序强制执行 `pnpm build`：11/11 tasks 通过、0 cache；`pnpm typecheck`：服务前置 5/5、全图 15/15 tasks 通过、0 cache，根及 admin 测试类型检查通过。日志为保留证据目录下的 `post-merge-build.log`、`post-merge-typecheck.log`。
- `pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 全部通过，文档既有历史提示不阻断；本次没有跳过 Git hooks 或执行远程推送。
- 再次实际计算 SHA-256：原架构文件仍为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`；CLI 0.1.6 仍为 `7471f569c4fb684c84ca0a1beffc2c6495902576b91cf80945b057321c2439a4`；旧 0.1.5 仍为 `41f996634e5affbf3d8521fac9c2d84e657d94059027e75695b3799dc33b77f2`。
- 清理仅限本次 `fix/cli-release-reliability` 分支和任务工作树；Windows 最初同进程验收遗留目录仍按前述策略拒绝记录保留，不把清理失败伪记为成功。

### 2026-11-27-cli-token-renewal.md

### 两小时 JWT 与 CLI 活跃续签验证

日期：2026-11-27。Windows，分支 `fix/cli-token-renewal`，基线 `dc85e77c4df682b5451e01c57fc43722cb221f43`；开始时工作区干净。使用全局 pnpm 12.18.0，验证命令以仓库已有的 Node v26.13.0 运行；未更改最低 Node 支持范围。

#### 实现范围

- 自托管访问令牌是 ES256 JWT，签发有效期由 300 秒改为 7200 秒。网页 PKCE 会话 Cookie 的寿命改为已验证 access/id token 剩余有效期的较小值。授权尝试的五分钟窗口不变。
- `POST /v1/auth/oidc/renew` 先完整认证仍有效的 Bearer，再用本地密钥签发新 JWT。保留身份、client、账号版本、原始 `auth_time`，使用本次认证后的有效角色，记录不含令牌的审计。
- CLI 在发布前置检查、上传、完成上传、提交作业、状态轮询、重试和基线请求前检查有效期，不足 300 秒时续签；同进程相同凭证的并发续签合并。长上传检查不向对象存储发送 Bearer。
- 登录和续签落盘共用跨进程凭据路径锁；锁内重读并比较原 origin/token，匹配后才通过临时文件和 rename 原子替换。不会覆盖另一终端的新登录，不保存密码；显式或环境 Token 不覆盖其他已保存登录。锁仅有限等待，不自动删除未知锁；异常退出遗留锁需确认无相关 CLI 操作后人工清理。
- 完全过期需重新登录；停用、账号版本变更和强制退出检查继续生效。网页 Cookie 不能换出 JWT，外部 OIDC 不由本地冒签。本轮没有实现网页主动续签或外部 OIDC refresh。
- 未修改用户组件、冻结产物、上传会话、发布权限或已发布版本，未代用户执行 publish。

#### RED、审查与定向验证

| 检查 | 实际结果 |
| --- | --- |
| 修改前 identity / credentials 基线 | 2 文件、26 测试通过 |
| 新增两小时签发与 CLI 续签 RED | 12 失败、26 通过，复现旧 300 秒及缺少续签 |
| 真实 HTTP 两小时签发 RED | 1 失败、1 通过，响应仍为 300 秒 |
| 审查回归 RED | 3 失败、13 通过，复现并发新登录被覆盖与前置检查返回旧令牌 |
| `pnpm exec tsx tests/fixtures/releases/g1/generate.ts` 及 `--check` | 共享 API wire snapshot 生成并核对通过 |
| 全部 contracts 与 CLI/identity 定向回归 | 27 文件、657 测试通过 |
| 真实 Nest/PostgreSQL/MinIO 定向回归 | 最终独立环境 3 文件、8 测试通过 |

定向命令：

```powershell
pnpm exec vitest run tests/contracts tests/unit/cli-token-renewal.test.ts tests/unit/cli-release-response.test.ts tests/unit/local-identity.test.ts tests/unit/cli-login-methods.test.ts tests/unit/access-credentials.test.ts
pnpm exec vitest run --config tests/platform/vitest.config.ts tests/platform/cli-login-methods.test.ts tests/platform/local-development.test.ts tests/platform/access-oidc.test.ts
```

新增 CLI 回归使用真实本地 HTTP 与临时凭据文件，受控时钟覆盖临界过期、长操作跨续签、同进程并发、环境/显式 Token、跨 origin 拒绝、已过期拒绝、404 兼容、错误/重定向/无效响应保留原凭据。并发写入通过文件系统边界同步，覆盖同/异 origin、登录/续签两种先后顺序；另验证失败释放自有锁和不删除未知锁。时间推进不是实际等待两小时。

真实平台测试核对签名令牌 7200 秒、新 jti、身份和原始 auth_time 不变、审计不含 Token，以及强制退出、版本递增、停用、Cookie/Session、外部 issuer 等拒绝路径。独立测试基础设施没有访问共享本地测试账号或发布数据。

只读审查首次发现两项 Important：凭据匹配检查与写入间的竞态，以及前置检查返回旧令牌；补 RED 后修复。复核无剩余阻断项，没有由审查者代替执行完整测试。

#### 工程验证

- `pnpm verify:workspace`：11 个成员及服务端依赖边界通过。
- `$env:NEXT_PUBLIC_SITE_URL='http://127.0.0.1:5173'; $env:TURBO_FORCE='true'; pnpm build`：11 个任务实际执行，0 缓存，通过。
- `$env:TURBO_FORCE='true'; pnpm typecheck`：15 个任务实际执行，0 缓存，根和后台测试 TypeScript 检查通过。
- 首轮 `pnpm test`：T10 161 通过、7 既有跳过；Vitest 179 文件通过、2 文件失败，2744 通过、4 失败、2 既有跳过，退出 1。失败包含漏同步的 API wire snapshot 和审查新增的三项回归，不记为全绿；均已在定向回归中修复并通过。
- 最终代码重新执行完整 `pnpm test`：退出 0；T10 161 通过、7 既有跳过，Vitest 181 文件全部通过，2750 测试通过、2 既有跳过（656.25 秒）。保留现有 Node 子进程 shell 与 localStorage 警告，不将其描述为零警告。
- `git diff --check` 通过。共享本地开发 API 的只读健康检查返回 200；不带 Bearer 的新续签路由返回 401，确认开发进程已加载接口，没有读取或续签用户凭据。

测试使用当前用户已安装的 Playwright 缓存，分别设置 `PLAYWRIGHT_BROWSERS_PATH` 与 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH`，不以缺失浏览器的运行替代验收。原始构建、类型检查和测试日志位于本机忽略目录 `test-results/2026-11-27-token-renewal-*.log`，不提交账号、令牌或完整日志。

原始架构文件 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

#### 版本、安装与本机验证

功能修复提交：`53c616de`。版本独立收口为根 `0.2.12`、管理 API `0.1.10`、CLI `0.1.5`，同步 CHANGELOG；未改动依赖或手工编辑锁文件。完整构建、类型检查和测试针对功能实现执行；升版仅改元数据和说明，之后再次运行 `pnpm verify:workspace`，11 成员及服务依赖图通过。

`pnpm --filter @company/component-cli pack:juz` 重新构建 CLI、内联契约、生成并复核 73 个 probe 文件，生成唯一分发包 `packages/component-cli/.release/juz-cli-0.1.5.tgz`（587762 bytes）。SHA-256：

```text
2936c1d960e00cebba82a26d2a6a3db6f33d198d0d8ef4d571efe01d5e5544c1
```

以系统 Node v24.6.0 / npm 11.5.1 执行 `npm install -g <同一份本地 tgz> --no-audit --no-fund --foreground-scripts` 成功，postinstall 完成 Chromium 下载/缓存准备；安装前后复核 tarball SHA-256 一致，未重打包。实际 `juz --version` 返回 `0.1.5`。

再用本地 HTTP 夹具启动全局安装包的真实命令行入口执行 `status`：初始 JWT 剩余 120 秒，先 POST 续签，再用新 JWT GET 发布状态，共两次请求、退出 0。该检查运行在系统 Node v24.6.0，使用全新临时凭据路径，明确 Token 不创建登录文件，不读取或更改用户真实凭据；HTTP 夹具用于安装后传输行为检查，不充当真实服务端签名验收。真实签名与撤权由前述 8 项平台用例验证。

本地开发 API 已运行新路由；旧令牌不会原地延长，建议更新后重新 `juz login` 一次再继续 `juz publish`，复用现有冻结材料。本轮没有合并、push、打标签或发布 npm 包。

### 2026-11-27-cli-token-renewal-merge.md

### JWT 两小时有效期与 CLI 续签修复合并验收

日期：2026-11-27。用户明确要求开发完成后合并回主分支；本记录独立补充合并验收，不改写[开发验证记录](2026-11-27-cli-token-renewal.md)。

#### 合并范围

- 开始时分支为 `fix/cli-token-renewal`，工作区与暂存区干净，唯一 worktree 为普通主仓库。
- 原本地 `main`：`dc85e77c4df682b5451e01c57fc43722cb221f43`。修复分支包含 `53c616de`（两小时 JWT 与 CLI 活跃续签）及 `159c30dc`（升版至根 0.2.12、API 0.1.10、CLI 0.1.5）。
- 执行 `git switch main`、`git merge --ff-only fix/cli-token-renewal`，快进成功，无冲突。修复分支与合并结果的文件树一致。
- 回归期间，其他任务在同一仓库合入 `6b60797a`（文档与检查脚本），随后提交 `bdb40927`（同步文档索引篇数）。保留这些提交；相对 `159c30dc`，应用、契约、测试源码、锁文件及现有构建/测试配置均未变化。新增脚本在完整测试结束后重新通过全量构建与类型检查。
- 回归期间还观察到 `origin/main` 被并行操作推进至 `bdb40927`，本地 reflog 标记为 `update by push`。本任务未执行推送；新增合并验收记录仅提交本地。
- 相对原主分支执行 `git cherry dc85e77c fix/cli-token-renewal`，两项均为独立补丁。未引入重复修复或再次升版。

#### 实际验证

Windows，全局 pnpm 12.18.0。完整构建、类型检查和测试使用仓库已有的 Node v26.13.0；系统 Node v24.6.0 及最低支持范围不变。构建时设置 `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:5173`，构建和类型检查设置 `TURBO_FORCE=true`。测试设置 `PLAYWRIGHT_BROWSERS_PATH` 与 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH` 指向本机已安装的浏览器缓存。

| 命令或检查 | 实际结果 |
| --- | --- |
| `pnpm verify:workspace` | 11 个成员、无循环依赖、公开包边界与服务端安全依赖图通过 |
| `pnpm verify:docs` | 文档链接、操作路径、索引篇数及 TypeScript 声明通过 |
| `pnpm verify:release` | 根 0.2.12 与 CHANGELOG 一致，公开包与未推送升版提交校验通过 |
| `pnpm build` | 11 个任务实际执行，0 缓存，退出 0 |
| `pnpm typecheck` | 15 个任务实际执行，0 缓存；根与后台测试 TypeScript 检查通过，退出 0 |
| `pnpm test` | 退出 0；T10 161 通过、7 既有跳过；Vitest 181 文件通过、2750 测试通过、2 既有跳过，Vitest 耗时 655.60 秒 |
| `git diff --check` | 通过 |

首次运行新合入的文档检查时，索引的计划、验证及总篇数共三项不一致；随后由 `bdb40927` 同步并复验通过，不把首次失败记为通过。本记录新增后再次同步索引并运行上述文档检查。保留已有 Node 子进程 shell 与 localStorage 警告，不声明零警告。

原始输出保存在本机忽略目录 `test-results/2026-11-27-token-renewal-merge-*.log`，不提交完整日志或凭据。

#### 产物与验收边界

- 原架构文件 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。
- 已安装 CLI 的冻结分发包 `packages/component-cli/.release/juz-cli-0.1.5.tgz` SHA-256 保持 `2936c1d960e00cebba82a26d2a6a3db6f33d198d0d8ef4d571efe01d5e5544c1`；本轮没有重新打包或安装。
- 本轮未重跑独立平台测试与全站 `test:browser`，未代用户发布组件；真实签名、撤权和安装后 CLI 验证见开发记录，不以本轮普通回归替代外部生产 G2 验收。
- 未更改用户开发服务、容器、数据库、账号授权、凭据或冻结发布材料；本任务未执行 push、创建 tag 或向注册表发布。网页主动续签与外部 OIDC refresh 仍不在本轮范围。

### 2026-12-01-cli-release-provenance.md

### CLI 发布前材料复核与消费者实测版本修复验证

日期：2026-12-01（Asia/Shanghai）。本记录为新增独立记录，不改写上方历史验收。

#### 范围与基线

- 基线 `main` `309ac948`（根 0.2.26），分支 `fix/cli-release-provenance`，在独立 worktree 实施，主工作区 tracked 文件未修改。画廊整卡修复先行合入 `main` 并占用 0.2.27，本修复随后 rebase 到 `main` `f037a787`，根版本顺延为 0.2.28；rebase 后的复验见下方「rebase 后复验」。
- 来源：2026-12-01 整体架构审查列出的高级别问题。修复两项：`component release` 上传前不复核冻结材料；`prepare-release` / `check` 的报告与兼容记录写死框架、ECharts 与 CLI 版本。
- 审查中的「兼容性证据接口直接写入 passed」经核对属于既有设计（维护者提交本地探针证据，服务端零信任核对后入库，见 `sdk-release.md` B2 交付），本轮不改；`prepare-release` 报告 `baselineResult: 'NEW'` 表示未对比基线，符合契约，本轮不改。
- 没有共享契约、Schema、工作区成员、服务端或发布协议变化。原架构 SHA-256 保持 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

#### 实现

- `packages/component-cli/src/local/release.ts`：读取 Bundle 后只取清单内文件，调用契约 `validateReleaseBundle` 复核字节数、SHA-256、报告结构与环境键；失败抛出 `BUNDLE_INVALID`，不发出任何平台请求。清单外的本地会话文件不上传、不参与校验，断点恢复不受影响。
- 新增 `packages/component-cli/src/local/consumer-versions.ts`：从干净消费者 `node_modules` 读取 vue / react / react-dom / echarts 精确版本，缺失或非精确版本抛出 `CONSUMER_VERSION_UNKNOWN`。
- `local/manifest.ts` 与 `commands/check.ts`：截图环境、兼容记录使用上述实测版本；`toolVersion` 使用 `readCliToolVersion()`。

#### RED 与定向验证

| 命令 | 结果 |
| --- | --- |
| `vitest run tests/unit/cli-release-bundle-integrity.test.ts`（修复前） | RED：同长度篡改与清单外文件两例均未被拦截，实际发出 `POST /v1/uploads` |
| `vitest run tests/unit/cli-consumer-versions.test.ts`（修复前） | RED：模块不存在 |
| 上述两文件（修复后） | 2 文件 6/6 通过 |
| `vitest run` CLI 发布相关既有单元测试 4 文件 + 新文件 | 5 文件 57/57 通过 |
| `vitest run tests/integration/cli-bundle.test.ts` | 3/3 通过；本地 Chromium 真实生成 14 个实现，新增断言报告 `toolVersion` 等于 CLI 版本、兼容记录版本等于报告实测环境 |

#### 工程验证

Windows，全局 pnpm 12.18.0，仓库已有 Node v26.13.0（系统 Node v24.6.0 无法安装当前依赖）。worktree 内 `.tools` 的 Node、pnpm、Playwright 目录以目录链接指向主仓库同名目录；测试使用 Windows 自带 `tar`，并设置 `PLAYWRIGHT_BROWSERS_PATH` 与 `T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH` 指向本机浏览器缓存。

| 命令 | 结果 |
| --- | --- |
| `pnpm verify:workspace` | 通过 |
| `turbo run build --force` | 退出 0 |
| `pnpm typecheck` | 退出 1：`tests/gallery/home-design.test.ts`、`subpages-design.test.ts` 相对导入缺扩展名（TS2835），为 `main` 既有问题（`37d8dd29` 引入），本轮未触碰；`@company/component-cli` typecheck 与 `tests/admin` tsc 通过 |
| `pnpm test:t10` | 168 例：161 通过、7 既有跳过、0 失败 |
| 根 `vitest run` 首轮 | 202 文件：189 通过、13 失败（缺仓库本地 Node / pnpm / Chromium，worktree 环境原因） |
| 补齐工具链后重跑 13 个失败文件 | 12 文件通过；`t17-matrix/browser.test.ts` 设置浏览器路径后 22/22 通过 |

#### 验收边界

- 未运行 `test:browser`、`test:platform` 与真实三存储发布；未重新打包或安装 juz 分发包，未代用户发布组件。
- `pnpm typecheck` 未全绿，原因见上表，需另行修复画廊测试导入。
- 未执行 push、tag 或注册表发布。

#### rebase 后复验

修复提交 rebase 到 `main` `f037a787`（含画廊整卡修复，根 0.2.27）后，根版本升至 0.2.28，CLI 仍为 0.1.7。

| 命令 | 结果 |
| --- | --- |
| `pnpm verify:workspace` | 通过 |
| `pnpm verify:docs` | 通过 |
| `pnpm verify:release` | 通过：根 0.2.28 与 CHANGELOG 首节一致 |
| `pnpm --filter @company/component-cli typecheck` / `build` | 均退出 0 |
| `vitest run` 发布相关单元测试 6 文件 + `tests/integration/cli-bundle.test.ts` | 7 文件 63/63 通过 |

`main` 新增的画廊改动与本修复文件不重叠，未重跑全量 `vitest run` 与 `test:t10`。

### 2026-12-02 在线调试入口与普通 React 示例复制修复

基线 `0a0f5cc3`，修复分支 `fix/playground-copyable-example`。用户反馈组件详情找不到编辑预览入口。

- 真实本地公开目录只有 `juz-local-test-react@0.0.1`，该版本发布于 2026-11-27。数据库的原始 variant metadata 不含 `codePlayground`，`playground_materials_registered` 为 false；详情 API 和本地 Chromium 均确认没有在线调试入口。其他三个已登记实现同样没有材料。入口代码存在于公开和公司组件详情页，位于「复制安装命令」下方，符合原设计的旧版本隐藏规则。
- 在原项目之外复制候选目录，将组件版本设为 `0.0.2`。现有示例为 `adapter: auto`，新版 CLI 可以生成源码与 Runner。首次复制真实示例到干净消费者，严格 TypeScript 报 `TS2322: Property 'style' does not exist on type 'DemoProps'`。
- RED：扩展 `tests/integration/workbench-freeze.test.ts`，真实冻结普通 React 包，在新消费者安装 tarball 并原样复制示例，确认上述 TS2322 失败。
- GREEN：移除通用 React 示例强加的组件 `style`；保留 360px 外层容器，内置 SDK 在生成入口显式提供其支持的宽高属性。对应回归通过，Vue 生成路径未改动。
- `pnpm exec vitest run tests/unit/project-cli.test.ts tests/unit/workbench-project.test.ts tests/unit/code-playground.test.ts tests/contracts/code-playground.test.ts tests/integration/workbench-freeze.test.ts tests/integration/project-publish.test.ts`：6 文件、68 项通过。
- `pnpm --filter @company/component-cli build`、`pnpm --filter @company/component-cli typecheck`、`pnpm --filter @company/contracts build`、`pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release`、`git diff --check` 均通过。验证使用本机已有 Node 26.13.0 与 pnpm 12.18.0；最初 Node 24.6.0 的依赖安装因 Nest schematics 引擎要求失败，切换已有工具链后按原锁文件完成安装，未降级依赖。
- 修复后的 CLI 0.1.11 通过 `package --framework react --bundle-dir .component-releases/0.0.2-playground-fixed` 准备新的独立候选。完整材料二次摘要校验通过，包含一份 TSX 源码、7 个 Runner 文件、默认和空数据两张截图。组件 tarball SHA-256：`f3348161181da77dce739d3fc0fa10363c3d0f70272427ad4c6a50678a973fa1`。
- 干净消费者安装该候选 tarball，复制冻结的 `source.txt` 为 `App.tsx`，`pnpm run typecheck` 与 `pnpm run build` 均通过。Chromium 检查生产构建显示 `Hello juz`、`42`、`[12,24,36]`，容器高 360px。该验证是本地候选消费，不能代替平台正式发布后的编辑页验收。
- 独立只读审查未发现阻断问题，确认七个 React SDK 组件均支持显式尺寸参数。原始架构 SHA-256 仍为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。

边界：没有修改原组件项目、已有发布材料、数据库或资产权限。新候选尚未上传到现有注册表，当前画廊仍展示缺少调试材料的 `0.0.1`。需用户确认向当前本地平台发布 `0.0.2` 后，才能验收实际目录入口、新窗口和手动运行链路；本轮未重跑全仓测试、SDK 全量重新冻结或生产环境验收，未 push/tag。

### 2026-12-02 用户确认后的真实组件发布与在线调试验收

本记录追加于上述候选验证之后。用户确认发布，并亲自完成 CLI 浏览器 PKCE 登录。发布使用 CLI 0.1.11；页面验收时本地主分支为 `1387648e`（平台 0.2.38），包含其他任务已提交的顶栏账户菜单修改。

#### 发布与摘要

- `node packages/component-cli/dist/bin.js doctor --framework react --api-url http://127.0.0.1:3000`（从候选项目执行，CLI 使用绝对路径）：退出 0，真实身份的包、组件及分类权限通过。
- 使用 `runCli(["publish", "--api-url", "http://127.0.0.1:3000", "--bundle-dir", ".component-releases/0.0.2-playground-fixed", "--timeout", "600000"], "0.1.11", ...)` 发布现有冻结目录，输出只保留状态字段。17 个文件完成上传及服务端字节、摘要核验，没有重新构建或打包。
- 本地 Worker 原先未启动，直接执行 `pnpm dev:worker` 因缺少注册表发布令牌退出 1。通过现有 `g2publisher` 身份登录当前本地注册表，并在进程环境同时提供原注册表地址和令牌后启动同一命令。只提供令牌会触发整组环境覆盖，使启动器回落到旧默认端口；因此首次运行在 `ENSURE_PACKAGES` 报 `INFRA_UNAVAILABLE`。修正进程地址后原作业恢复，未创建新发布作业、未覆盖已发布版本。
- 发布作业 `08c7d5c4-8f14-4716-9186-244bd7d31b9c`：CLI 退出 0，`ok: true`，`state: READY`，`stage: READY`。Worker 完成 `ENSURE_PACKAGES → REGISTER_ASSETS → CHECK_AVAILABILITY → READY_TX`。
- PostgreSQL 只读查询确认 `juz-local-test-react@0.0.2` 为 READY，实现 `34ec5593-f052-480a-b5e0-218760e1459d` 为 Ready，原始 metadata 包含 `codePlayground`；旧 `0.0.1` 仍为 READY，未改写。
- 使用现有注册表只读消费身份读取 `juz-local-test-react/0.0.2` 并下载 tarball，SHA-256 为 `f3348161181da77dce739d3fc0fa10363c3d0f70272427ad4c6a50678a973fa1`，与批准的冻结包及此前干净消费者验证的包完全一致。

#### 真实浏览器验收

使用本机浏览器访问现有开发 Gallery `http://127.0.0.1:5173`、真实 API `http://127.0.0.1:3000` 与开发 Preview Gateway `http://127.0.0.1:3001`；未 mock 目录、授权、源码或 Runner 响应。验收遵循 web-design-engineer 的浏览器验收流程，仅检查现有界面与用户要求的交互。

| 路径或操作 | 实际结果 |
| --- | --- |
| `/components` | 显示 0.0.2；截图 `complete: true`，自然尺寸 800×400，截图目视可见 |
| `/components/juz-local-test` | 详情和普通沙箱预览正常，显示 `Hello juz`、`42`、`[12,24,36]` |
| 点击「在线调试 ↗」 | 详情页保留，另开 `/playground/34ec5593-f052-480a-b5e0-218760e1459d` |
| 编辑页首次打开 | App.tsx 有行号及语法高亮，诊断 0 条，提示点击运行同步预览 |
| 首次点击「运行」 | 真实沙箱显示 `Hello juz`、`42`、`[12,24,36]` |
| 草稿改为「发布验收：手动运行」与 73 | 提示草稿未运行；iframe 仍显示 `Hello juz` 与 42 |
| 点击「运行」 | iframe 更新为「发布验收：手动运行」与 73 |
| 追加 `const invalid = ;` | 实时出现 `App.tsx:19:17 Unexpected token (19:16)`，错误行标记可见 |
| 错误代码点击「运行」 | 显示「编译失败（已保留上次预览）」，iframe 保留 73 |
| 恢复原始代码并运行 | 诊断归零，重新显示 `Hello juz` 与 42；详情和编辑页采集的 error/warn 日志均为空 |

`pnpm verify:docs`、`pnpm verify:release`、`git diff --check` 均退出 0。文档检查确认 50 篇现行文档无死链，历史留痕提示不阻断；版本检查确认平台 0.2.38 与 CHANGELOG 一致。本轮仅补充文档，无需再次升版。

本轮只追加发布记录与计划状态，没有修改原组件项目、冻结材料内容或账户 ACL；测试草稿未保存为平台资产。原始架构 SHA-256 仍为 `E59BB77EDE1497D349FCC5EAE49BF892E1C92572F4777535FF13B89E1A371723`。本记录证明当前本地平台的 React 真实发布与页面链路；没有重跑全仓测试或生产 HTTPS / 独立预览域验收，没有执行 Git push/tag，也未发布 CLI 安装包。

### 2026-12-02 在线调试首次自动运行

用户补充要求「默认第一次要自动运行」。基于 `356e7b15`，Gallery 在可信沙箱的 `mounted` 消息到达后，复用编译 Worker 和既有消息通道，自动运行一次冻结默认源码。后续编辑仅诊断；加载期间提前编辑仍须手动运行，提前点击运行则取消默认自动运行。重置不重复触发首次运行。

- RED：产品代码未变时，设置 `GALLERY_TEST_ORIGIN=http://127.0.0.1:5173`，执行 `pnpm exec playwright test -c tests/browser online-code-playground.spec.ts --grep 'React TSX playground|Vue SFC playground' --workers=1 --reporter=line`，两项均在等待「已运行」时失败，实际为「已就绪 · 点击运行同步预览」，退出 1。
- GREEN：`pnpm --filter @company/gallery build` 与 `pnpm --filter @company/gallery typecheck` 均退出 0。使用直接构建命令，没有以 Turbo 缓存代替构建。
- `pnpm exec vitest run tests/gallery`：14 文件、91 项通过；`pnpm exec tsc -p tsconfig.json --noEmit` 退出 0，包含本次浏览器测试类型检查。
- 生产构建以 `pnpm --filter @company/gallery exec next start --hostname 127.0.0.1 --port 5384` 启动。设置 `GALLERY_TEST_ORIGIN=http://127.0.0.1:5384` 后执行 `pnpm exec playwright test -c tests/browser online-code-playground.spec.ts --workers=1 --reporter=line`：6 项通过。覆盖 React/Vue 首次自动运行恰好一次、实时诊断而不更新预览、失败保留旧预览、重置后手动运行、较新手动运行优先、延迟沙箱期间编辑与提前手动运行。
- 浏览器套件使用真实 Gallery、CodeMirror 和编译 Worker，目录与沙箱 Runner 使用测试替身；因此上述结果不能替代已发布组件的真实服务验收。独立端口浏览器访问真实服务时显示无法连接目录服务，未计为通过；真实链路留待主分支的现有入口验证。
- `pnpm verify:workspace`、`pnpm verify:docs`、`git diff --check` 均退出 0；架构文档 SHA-256 与上节一致。没有变更公共契约、CLI 冻结产物、API 或 Preview Gateway。

验证使用本机 Node 26.13.0、pnpm 12.18.0 与已安装 Playwright Chromium。未重跑全仓测试、三存储发布或生产 HTTPS / 独立预览域验收；本次不需要重新发布组件包。

补充：通过 `pnpm --filter @company/gallery exec next dev --hostname 127.0.0.1 --port 5385` 启动独立开发环境，将同一浏览器套件的 `GALLERY_TEST_ORIGIN` 改为 `http://127.0.0.1:5385` 后，6 项同样通过，覆盖开发模式中的首次执行计数。功能提交为 `d6bde7f4`，版本提交 `dbe6150d` 将平台升至 0.2.39、画廊升至 0.1.19，`pnpm verify:workspace` 与 `pnpm verify:release` 均退出 0。

#### 合并前审查修正：保留未运行草稿的错误诊断

只读审查发现：加载期间输入错误草稿，默认示例运行成功时，既有 `RUN_SUCCEEDED` 会清空草稿的错误诊断。新增状态机用例及 React/domain、Vue/ip-port 两个延迟沙箱用例：修复前状态机 1 项失败、9 项通过，两项浏览器用例均在默认运行成功后看到「无语法或模块错误」而失败。

最小修复为：运行成功时，若运行源码不同于当前草稿，则保留草稿诊断。修复后 `pnpm exec vitest run tests/gallery` 为 14 文件、92 项通过；同一 `online-code-playground.spec.ts` 在开发模式 5385 与重新构建后的生产模式 5384 均为 8 项通过，错误数量和 CodeMirror 错误标记在默认预览出现后仍保留。Gallery 构建、Gallery 类型检查及根 `tsc` 再次退出 0。该修正属于尚未合入主分支的同次发布，版本仍为平台 0.2.39 / Gallery 0.1.19。

#### 主分支真实组件补充验收

诊断修复提交 `8bacfb7a` 经原审查者复核通过。`git cherry main HEAD` 确认四个提交均未重复；主分支工作区干净，以 `git merge --ff-only fix/playground-initial-run` 合入。开发模式补充记录提交为 `3c8d006c`。

在现有 `http://127.0.0.1:5173/playground/34ec5593-f052-480a-b5e0-218760e1459d` 打开已发布的 `juz-local-test-react@0.0.2`，使用真实 API、短期授权及冻结 Runner，无响应替身：

- 未点击运行，页面自动显示「已运行」、`Hello juz`、42 和 `[12,24,36]`。
- 将草稿文案改为「首次自动运行验收」、数值改为 73，显示「草稿未运行」，真实 iframe 仍为 `Hello juz` 和 42。
- 点击运行后，真实 iframe 才更新为「首次自动运行验收」和 73。
- 刷新恢复冻结默认源码，并再次自动运行显示 `Hello juz` 和 42；浏览器采集的 error/warn 日志为空。

`pnpm verify:workspace`、`pnpm verify:docs`、`pnpm verify:release` 与 `git diff --check` 通过，原始架构摘要保持不变。验收仅改变浏览器草稿，未重发或改写组件包；正式生产环境验收边界仍与前述一致，未执行 Git push/tag。
