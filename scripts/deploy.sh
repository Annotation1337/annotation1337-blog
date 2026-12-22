#!/usr/bin/env bash
# 一键构建并部署：重新生成静态站点、替换容器，然后打印状态。
# 用法：bash scripts/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
	echo "缺少 .env，请先执行：cp .env.example .env" >&2
	exit 1
fi

docker compose up -d --build
docker compose ps

port="$(grep -E '^HTTP_PORT=' .env | cut -d= -f2- || true)"
site_url="$(grep -E '^SITE_URL=' .env | cut -d= -f2- || true)"
echo
echo "完成：${site_url:-http://localhost:${port:-8080}}"
