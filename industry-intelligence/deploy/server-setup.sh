#!/usr/bin/env bash
# 服务器初始化（Ubuntu / Debian，以 root 运行；由 deploy.sh setup 上传并执行）
#   安装 Nginx 与 rsync → 建部署目录 → 写入站点配置 → 启动 Nginx → 系统防火墙开着时放行端口
# 用法：server-setup.sh <端口> <部署目录> <部署用户>
set -euo pipefail

PORT="$1"
ROOT="$2"
OWNER="${3:-root}"
HERE="$(cd "$(dirname "$0")" && pwd)"

if ! command -v apt-get >/dev/null; then
  echo "本脚本只支持 Ubuntu / Debian（建议 Ubuntu 22.04 或 24.04）" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q nginx rsync

mkdir -p "$ROOT/releases"
chown "$OWNER": "$ROOT" "$ROOT/releases"

CONF=/etc/nginx/sites-available/industry-intelligence
sed -e "s#__PORT__#$PORT#g" -e "s#__ROOT__#$ROOT#g" "$HERE/nginx.conf" > "$CONF"
ln -sfn "$CONF" /etc/nginx/sites-enabled/industry-intelligence
# 停用 Nginx 自带的欢迎页（默认占用 80 端口；只移除启用链接，原文件保留）
if [ -e /etc/nginx/sites-enabled/default ]; then
  rm /etc/nginx/sites-enabled/default
fi

nginx -t
if [ -d /run/systemd/system ]; then
  systemctl enable nginx
  systemctl reload-or-restart nginx
elif pgrep -x nginx >/dev/null; then
  nginx -s reload
else
  nginx
fi

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow "$PORT/tcp"
fi

echo "服务器初始化完成：Nginx 监听 $PORT 端口，部署目录 $ROOT"
