# Zhinexus 全量离线 Docker 部署包（Linux x86_64 · 内网 HTTP 试用版）

> **重要说明**：本部署包启用了显式内网明文 HTTP 试用开关（`PLATFORM_LAN_HTTP_TRIAL=true`），适用于无域名、无 HTTPS 证书的封闭内网联调与演示，**不替代正式公网/生产 HTTPS 安全验收**。

## 包含的容器（共 7 个镜像、9 个编排服务）

| 服务 | 默认端口 | 说明 |
| --- | --- | --- |
| `gallery` | `5173` | 公开画廊（运行时动态读取 `SERVER_IP`） |
| `admin` | `5177` | 内网管理后台（运行时动态读取 `SERVER_IP`） |
| `api` | `3000` | 平台管理 API 与内置本地身份服务 |
| `preview-gateway` | `3001` | 沙箱隔离静态预览与在线调试网关 |
| `worker` | 无端口 | 后台发布作业处理器（PostgreSQL / MinIO / Verdaccio） |
| `bootstrap` | 一次性 | 启动前自动执行数据库迁移（001–019）、创建 MinIO 存储桶并换取 Verdaccio 发布令牌 |
| `postgres` | 仅内网 | PostgreSQL 18.6 持久化库 |
| `verdaccio` | `14873` | 私有 npm 源（禁止 unpublish） |
| `minio` | `19000` | 私有对象存储（供浏览器/CLI 预签名上传） |

## 目标 Linux 服务器部署步骤

1. 上传压缩包并解压：
   ```bash
   tar -xzf zhinexus-docker-offline-linux-amd64-v0.2.52.tar.gz
   cd zhinexus-deploy
   ```
2. 复制并修改环境变量（**至少修改 `SERVER_IP` 与各密码**）：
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
- 查看日志：`docker compose logs -f api worker preview-gateway gallery admin`
- 修改 `SERVER_IP` 或端口后重新生效：`docker compose up -d --force-recreate api worker preview-gateway gallery admin`（**无需重新导入镜像或重新构建**）
- 停止服务（保留全部数据库与存储卷）：`docker compose down`
- 彻底清空数据重置：`docker compose down -v`
