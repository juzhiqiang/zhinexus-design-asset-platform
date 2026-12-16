#!/usr/bin/env sh
set -eu

DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$DIR"

if [ ! -f .env ]; then
  echo "未找到 .env 文件。请先执行：cp .env.example .env 并填写 SERVER_IP、REGISTRY_ORIGIN 与凭据。" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

if [ -z "${SERVER_IP:-}" ]; then
  echo "请在 .env 中填写 SERVER_IP（服务器真实内网 IPv4）。" >&2
  exit 1
fi

case "$SERVER_IP" in
  http://*|https://*|*/*|*:*)
    echo "SERVER_IP 只能填写纯 IPv4 地址（例如 192.168.1.100），不要带 http:// 或端口。" >&2
    exit 1
    ;;
esac

if [ -z "${REGISTRY_ORIGIN:-}" ]; then
  echo "请在 .env 中填写 REGISTRY_ORIGIN（服务器现成 Verdaccio 地址，例如 http://${SERVER_IP}:4873）。" >&2
  exit 1
fi

case "$REGISTRY_ORIGIN" in
  http://*)
    REG_REST="${REGISTRY_ORIGIN#http://}"
    REG_SCHEME="http"
    ;;
  https://*)
    REG_REST="${REGISTRY_ORIGIN#https://}"
    REG_SCHEME="https"
    ;;
  *)
    echo "REGISTRY_ORIGIN 必须以 http:// 或 https:// 开头（例如 http://${SERVER_IP}:4873）。" >&2
    exit 1
    ;;
esac

case "$REG_REST" in
  */*|*\?*|*#*|*@*)
    echo "REGISTRY_ORIGIN 不要带末尾斜杠、子路径或内嵌账号（例如 http://${SERVER_IP}:4873）。" >&2
    exit 1
    ;;
esac

REG_HOST="${REG_REST%%:*}"
case "$REG_HOST" in
  localhost|127.0.0.1|"[::1]"|host.docker.internal)
    echo "REGISTRY_ORIGIN 不能填写 ${REG_HOST}，请改为服务器真实内网 IP（例如 http://${SERVER_IP}:4873）或 HTTPS 域名。" >&2
    exit 1
    ;;
esac

if [ "$REG_SCHEME" = "http" ]; then
  case "$REG_HOST" in
    *[!0-9.]*|""|*.*.*.*.*)
      echo "内网明文 HTTP 模式下，REGISTRY_ORIGIN 的主机必须是纯 IPv4 地址（例如 http://${SERVER_IP}:4873）；域名请使用 https://。" >&2
      exit 1
      ;;
    *.*.*.*)
      ;;
    *)
      echo "内网明文 HTTP 模式下，REGISTRY_ORIGIN 的主机必须是纯 IPv4 地址（例如 http://${SERVER_IP}:4873）；域名请使用 https://。" >&2
      exit 1
      ;;
  esac
fi

if [ -z "${REGISTRY_TOKEN:-}" ] && { [ -z "${REGISTRY_USERNAME:-}" ] || [ -z "${REGISTRY_PASSWORD:-}" ]; }; then
  echo "请在 .env 中填写 REGISTRY_TOKEN，或同时填写 REGISTRY_USERNAME 与 REGISTRY_PASSWORD。" >&2
  exit 1
fi

if [ -z "${POSTGRES_PASSWORD:-}" ] || [ -z "${MINIO_ROOT_PASSWORD:-}" ] || [ -z "${ADMIN_PASSWORD:-}" ]; then
  echo "请在 .env 中填写完整的 POSTGRES_PASSWORD / MINIO_ROOT_PASSWORD / ADMIN_PASSWORD。" >&2
  exit 1
fi

if [ "${1:-}" = "--reload" ] || ! docker image inspect "zhinexus/api:${ZHINEXUS_VERSION:-0.2.52}" >/dev/null 2>&1; then
  if [ -f images/zhinexus-images.tar.gz ]; then
    echo "正在导入离线 Docker 镜像（可能需要 1-2 分钟）..."
    gzip -dc images/zhinexus-images.tar.gz | docker load
  elif [ -f images/zhinexus-images.tar ]; then
    echo "正在导入离线 Docker 镜像..."
    docker load -i images/zhinexus-images.tar
  else
    echo "未找到 images/zhinexus-images.tar.gz 离线镜像包。" >&2
    exit 1
  fi
else
  echo "检测到镜像已导入，跳过 docker load（如需强制重新导入请执行 ./deploy.sh --reload）。"
fi

echo "正在启动 Zhinexus 全部容器..."
docker compose up -d

echo ""
echo "========================================================="
echo "Zhinexus 内网试用版已启动（SERVER_IP=${SERVER_IP}）"
echo "  公开画廊 (Gallery):    http://${SERVER_IP}:${GALLERY_PORT:-5173}"
echo "  内网后台 (Admin):      http://${SERVER_IP}:${ADMIN_PORT:-5177}"
echo "  平台 API:              http://${SERVER_IP}:${API_PORT:-3000}/healthz"
echo "  预览网关 (Preview):    http://${SERVER_IP}:${PREVIEW_PORT:-3001}/healthz"
echo "  对象存储 (MinIO):      http://${SERVER_IP}:${MINIO_PORT:-19000}"
echo "  外部 npm 源(Verdaccio): ${REGISTRY_ORIGIN}"
echo "  初始管理员账号:        ${ADMIN_USERNAME:-admin}"
echo "========================================================="
echo "查看运行状态：docker compose ps"
echo "查看初始化日志：docker compose logs bootstrap api worker"
