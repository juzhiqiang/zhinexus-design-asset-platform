# 后台两项上线缺陷修复计划

> 实施方式：当前会话按测试先行逐项执行，使用 systematic-debugging、test-driven-development 与 verification-before-completion。用户已确认修复前两项；后续真实环境问题待测试环境反馈。

**目标：** 修复成员审计 SQL 与生产预检漏检网页登录依赖，不扩展身份模式或前端功能。

**基线：** `4c30258d`；依据 [上线差距检查](../verification/2026-11-28-admin-release-readiness.md)。复用现有 NestJS API、PostgreSQL、契约校验与 Vitest；不新增依赖、不修改公共协议、原始架构或已完成验证记录。

## 任务 1：成员审计

涉及 `apps/api/src/accounts/service.ts`、`apps/api/src/identity/local/dev-admin.ts`、`infra/scripts/self-managed.ts` 及对应平台、初始化测试。原遗漏修复 `03b1f8b7` 作为恢复依据，保持来源可追溯；不合并整个历史分支或重复升版。

- [x] 先恢复测试，确认真实数据库 HTTP 审计查询因错误时间字段失败，并捕获初始化记录错误目标 ID。
- [x] 读取真实 `created_at`，新初始化审计使用账号 ID；仅在唯一匹配的旧部署初始化记录上解析用户名，保留历史原始数据。无法安全归属的旧记录不返回为成员审计。
- [x] 验证时间、排序、过滤、结果与请求 ID，审计接口保持 401/403 权限门禁，返回契约合法。
- [x] 运行真实隔离数据库测试与初始化单测，聚焦提交。

## 任务 2：生产预检

涉及 `infra/compose.production.yaml`、`scripts/verify-deployment.ts`、`tests/unit/production-preflight.test.ts` 及部署指南。仅修复现有公司 OIDC 生产模板，不改变本地开发与自管身份装配。

- [x] 先补缺少管理员、首次 OIDC、出站规则及 JSON 非法、空集合、错误回调的失败回归。
- [x] 模板将三项配置声明为必填；预检复用 API `validateAccessOptions` 和公共 OIDC 配置校验；首次 issuer 对应管理员及精确出站主机/端口，带密钥引用时必须显式注入。
- [x] 保留离线无网络、无业务写入、不泄露环境值与 `productionAcceptance:false` 的边界。
- [x] 运行预检、部署、接入和后台相关回归，聚焦提交。

## 收口

- [x] 新增本次验证记录，更新 README、部署指南和文档索引；历史报告通过新增记录补充现状。
- [x] 运行工作区、文档、版本检查、服务构建与类型检查、根测试，记录真实结果和外部未验证项；检查完整差异与架构摘要。根测试初轮工具链失败已通过所有失败文件复跑验证，详见验证记录。
- [x] 修复完成后独立升根与 API PATCH，同步 CHANGELOG；不推送、不合并、不部署。

风险重点：旧审计匹配歧义不得错误指向账号；无配置不能被误判成功；非法 JSON 仅输出固定错误；不能以离线检查替代真实登录或测试环境验收。
