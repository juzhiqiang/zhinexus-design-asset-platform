#!/usr/bin/env sh
set -eu

DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$DIR"

if [ ! -f .env ]; then
  echo "未找到 .env 文件。请先执行：cp .env.example .env 并填写 SERVER_IP 与密码。" >&2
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

if [ -z "${POSTGRES_PASSWORD:-}" ] || [ -z "${MINIO_ROOT_PASSWORD:-}" ] || [ -z "${VERDACCIO_PUBLISHER_PASSWORD:-}" ] || [ -z "${ADMIN_PASSWORD:-}" ]; then
  echo "请在 .env 中填写完整的 POSTGRES_PASSWORD / MINIO_ROOT_PASSWORD / VERDACCIO_PUBLISHER_PASSWORD / ADMIN_PASSWORD。" >&2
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

echo "正在根据 .env 生成 Verdaccio 凭据文件..."
docker run --rm --entrypoint node \
  -e "PUB_PASS=${VERDACCIO_PUBLISHER_PASSWORD}" \
  -e "READ_PASS=${VERDACCIO_READER_PASSWORD:-${VERDACCIO_PUBLISHER_PASSWORD}}" \
  "zhinexus/api:${ZHINEXUS_VERSION:-0.2.52}" \
  -e "const c=require('node:crypto');const h=v=>'{SHA}'+c.createHash('sha1').update(v).digest('base64');process.stdout.write('platform-publisher:'+h(process.env.PUB_PASS)+'\nplatform-reader:'+h(process.env.READ_PASS)+'\n');" \
  > config/registry-users
chmod 644 config/registry-users 2>/dev/null || true

echo "正在启动 Zhinexus 全部容器..."
docker compose up -d

echo ""
echo "========================================================="
echo "Zhinexus 内网试用版已启动（SERVER_IP=${SERVER_IP}）"
echo "  公开画廊 (Gallery):  http://${SERVER_IP}:${GALLERY_PORT:-5173}"
echo "  内网后台 (Admin):    http://${SERVER_IP}:${ADMIN_PORT:-5177}"
echo "  平台 API:            http://${SERVER_IP}:${API_PORT:-3000}/healthz"
echo "  预览网关 (Preview):  http://${SERVER_IP}:${PREVIEW_PORT:-3001}/healthz"
echo "  私有 npm 源:         http://${SERVER_IP}:${REGISTRY_PORT:-14873}"
echo "  对象存储 (MinIO):    http://${SERVER_IP}:${MINIO_PORT:-19000}"
echo "  初始管理员账号:      ${ADMIN_USERNAME:-admin}"
echo "========================================================="
echo "查看运行状态：docker compose ps"
echo "查看初始化日志：docker compose logs bootstrap api"
