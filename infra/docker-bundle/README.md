# Zhinexus 全量离线 Docker 部署包（Linux x86_64 · 对接外部 Verdaccio）

> **重要说明**：本部署包启用了显式内网明文 HTTP 试用开关（`PLATFORM_LAN_HTTP_TRIAL=true`），适用于无域名、无 HTTPS 证书的封闭内网联调与演示，**不替代正式公网/生产 HTTPS 安全验收**。本包**不内置 Verdaccio 容器**，直接复用服务器现有的 Verdaccio 私有 npm 源。

## 包含的容器（共 6 个镜像、8 个编排服务）

| 服务 | 默认端口 | 说明 |
| --- | --- | --- |
| `gallery` | `5173` | 公开画廊（运行时动态读取 `SERVER_IP`） |
| `admin` | `5177` | 内网管理后台（运行时动态读取 `SERVER_IP`） |
| `api` | `3000` | 平台管理 API 与内置本地身份服务 |
| `preview-gateway` | `3001` | 沙箱隔离静态预览与在线调试网关 |
| `worker` | 无端口 | 后台发布作业处理器（PostgreSQL / MinIO / 外部 Verdaccio） |
| `bootstrap` | 一次性 | 启动前自动执行数据库迁移、创建 MinIO 存储桶并校验/换取外部 Verdaccio 发包令牌 |
| `postgres` | 仅内网 | PostgreSQL 18.6 持久化库 |
| `minio` | `19000` | 私有对象存储（供浏览器/CLI 预签名上传） |

## 对接现成 Verdaccio 前置检查

1. **监听与防火墙**：确保现成 Verdaccio 监听在 `0.0.0.0:<端口>` 或服务器内网 IP（不能只监听 `127.0.0.1`），且宿主机防火墙允许 Docker 容器网段访问该端口。
2. **地址格式**：`.env` 中的 `REGISTRY_ORIGIN` 填 `http://<服务器IP>:<端口>` 或 `https://<域名>`（不要带末尾斜杠、子路径，也不能填 `127.0.0.1`、`localhost` 或 `host.docker.internal`）。若现成 Verdaccio 配了 `url_prefix`，必须与之完全一致。
3. **发包权限与不可变约束**：所填 Token 或账号必须对目标包（如 `@company/*`）有 `publish` 权限；建议在现成 Verdaccio 的 `config.yaml` 中将对应 scope 设为 `unpublish: []`，防止已发布版本被覆盖或删除。

## 如何获取现成 Verdaccio 的发包 Token（`REGISTRY_TOKEN`）

以下三种方式任选其一即可：

- **方式 A（最简单，已登录过 npm）**：在已用该 Verdaccio 发过包的机器上查看 `~/.npmrc`，找到类似：
  ```ini
  //192.168.1.100:4873/:_authToken=eyJhbGciOi...
  ```
  把 `_authToken=` 后面的整串内容填进 `.env` 的 `REGISTRY_TOKEN`。
- **方式 B（用 `npm login` 现场生成）**：
  ```bash
  npm login --registry=http://<服务器IP>:<端口>
  grep _authToken ~/.npmrc
  ```
- **方式 C（服务器上无 npm，直接用 `curl` 换取）**：
  ```bash
  curl -s -X PUT "http://<服务器IP>:<端口>/-/user/org.couchdb.user:<用户名>" \
    -H "Content-Type: application/json" \
    -d '{"name":"<用户名>","password":"<密码>","type":"user"}'
  ```
  返回 JSON 中的 `"token"` 字段值即为 `REGISTRY_TOKEN`。
- **方式 D（不想手动查 Token）**：将 `.env` 中的 `REGISTRY_TOKEN` 留空，改为填写 `REGISTRY_USERNAME` 与 `REGISTRY_PASSWORD`，启动时 `bootstrap` 会自动向现成 Verdaccio 登录并换取发布令牌。

## 目标 Linux 服务器部署步骤

1. 上传压缩包并解压：
   ```bash
   tar -xzf zhinexus-docker-offline-linux-amd64-v0.2.54.tar.gz
   cd zhinexus-deploy
   ```
2. 复制并修改环境变量（**修改 `SERVER_IP`、`REGISTRY_ORIGIN`、Verdaccio 凭据与各密码**）：
   ```bash
   cp .env.example .env
   vi .env
   ```
3. 一键导入镜像并启动：
   ```bash
   chmod +x deploy.sh
   ./deploy.sh
   ```

## 常用运维命令

- 查看容器状态：`docker compose ps`
- 查看日志：`docker compose logs -f bootstrap api worker preview-gateway gallery admin`
- 修改 `SERVER_IP`、`REGISTRY_ORIGIN` 或 `REGISTRY_TOKEN` 后重新生效：
  `docker compose up -d --force-recreate api worker preview-gateway gallery admin`（若改用了账号密码模式，再执行一次 `docker compose run --rm bootstrap` 刷新令牌即可，**无需重导镜像或重新构建**）
- 停止服务（保留全部数据库与存储卷）：`docker compose down`
- 彻底清空数据重置：`docker compose down -v`
