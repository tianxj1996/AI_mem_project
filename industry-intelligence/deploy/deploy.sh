#!/usr/bin/env bash
# 部署到云服务器：门户与 OIP 的正式包都是静态文件，由服务器上的 Nginx 托管
#   npm run deploy:setup      首次：在服务器上安装 Nginx 并写入站点配置（需要 root 或 sudo）
#   npm run deploy            本机打包 → 上传为新版本 → 切换到新版本，只保留最近几个版本
#   npm run deploy:rollback   切回上一个版本
# 服务器信息写在 deploy/deploy.env（参考 deploy/deploy.env.example）。SKIP_BUILD=1 跳过打包，直接上传现有正式包。
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f deploy/deploy.env ]; then
  # shellcheck disable=SC1091
  source deploy/deploy.env
fi
: "${DEPLOY_HOST:?请先在 deploy/deploy.env 里填写 DEPLOY_HOST（例如 root@1.2.3.4），参考 deploy/deploy.env.example}"
SSH_PORT="${DEPLOY_SSH_PORT:-22}"
HTTP_PORT="${DEPLOY_HTTP_PORT:-8080}"
ROOT="${DEPLOY_ROOT:-/srv/industry-intelligence}"
KEEP="${DEPLOY_KEEP:-3}"
OIP_DIR="${OIP_DIR:-../Open-Industry-Project}"
SSH_CMD="ssh -p $SSH_PORT ${DEPLOY_SSH_OPTS:-}"
URL="http://${DEPLOY_HOST#*@}:$HTTP_PORT/portal/"

die() { echo "错误：$*" >&2; exit 1; }
remote() { $SSH_CMD "$DEPLOY_HOST" "$@"; }

check() { # 参数 any：只要 Nginx 有响应就算通（初始化后还没有上传版本）
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "${URL}" || true)"
  if [ "${code}" = 200 ] || { [ "${1:-}" = any ] && [ "${code}" != 000 ]; }; then
    echo "访问地址：${URL}"
  elif [ "${code}" = 000 ]; then
    echo "警告：本机连不上 ${URL}，请检查云控制台安全组是否放行了 ${HTTP_PORT} 端口入站。" >&2
  else
    echo "警告：${URL} 返回 ${code}，请登录服务器查看 /var/log/nginx/error.log。" >&2
  fi
}

setup() {
  echo "==> 初始化服务器 ${DEPLOY_HOST}"
  remote 'rm -rf /tmp/ii-setup && mkdir -p /tmp/ii-setup'
  remote 'cat > /tmp/ii-setup/nginx.conf' < deploy/nginx.conf
  remote 'cat > /tmp/ii-setup/server-setup.sh' < deploy/server-setup.sh
  local tty=""
  if [ -t 0 ]; then tty="-t"; fi
  # 非 root 用户经 sudo 执行（可能要输入一次服务器密码）
  $SSH_CMD $tty "$DEPLOY_HOST" "
    if [ \"\$(id -u)\" = 0 ]; then bash /tmp/ii-setup/server-setup.sh $HTTP_PORT $ROOT root
    else sudo bash /tmp/ii-setup/server-setup.sh $HTTP_PORT $ROOT \"\$(id -un)\"; fi
    status=\$?; rm -rf /tmp/ii-setup; exit \$status"
  check any
}

upload() { # 本地目录 远端子目录：与当前版本相同的文件直接硬链接，只传有变化的文件
  local link=""
  if remote "test -d $ROOT/current/$2"; then link="--link-dest=$ROOT/current/$2/"; fi
  rsync -az --no-owner --no-group --delete $link -e "$SSH_CMD" "$1/" "$DEPLOY_HOST:$ROOT/releases/$REL/$2/"
}

deploy() {
  if [ -z "${SKIP_BUILD:-}" ]; then
    echo "==> 打包门户"
    npm run build
    echo "==> 打包 OIP（${OIP_DIR}）"
    (cd "$OIP_DIR" && npm run build)
  fi
  [ -f dist/index.html ] || die "缺少门户正式包 dist/"
  [ -f "$OIP_DIR/dist/app/index.html" ] || die "缺少 OIP 正式包 ${OIP_DIR}/dist/"
  remote "test -d $ROOT/releases" || die "服务器还没初始化，请先运行 npm run deploy:setup"

  REL="$(date +%Y%m%d-%H%M%S)"
  echo "==> 上传版本 $REL"
  remote "mkdir -p $ROOT/releases/$REL"
  upload dist portal
  upload "$OIP_DIR/dist" oip
  echo "门户 $(git rev-parse --short HEAD)$(git diff --quiet HEAD -- . || echo '（含未提交改动）')，OIP $(git -C "$OIP_DIR" rev-parse --short HEAD)，打包于 $(date '+%F %T')" \
    | remote "cat > $ROOT/releases/$REL/REVISION"

  echo "==> 切换到 $REL"
  remote "bash -s -- $ROOT $REL $KEEP" <<'EOF'
set -e
cd "$1"
ln -sfn "releases/$2" current.tmp && mv -Tf current.tmp current
# 只保留最近 $3 个版本，当前版本无论如何不删
ls -1d releases/*/ | sed 's#/$##' | sort -r | tail -n +"$(($3 + 1))" | while read -r old; do
  [ "$old" = "releases/$2" ] || rm -rf "$old"
done
echo "服务器上的版本（新 → 旧）："
for r in $(ls -1 releases | sort -r); do
  if [ "$r" = "$2" ]; then echo "  $r  ← 当前"; else echo "  $r"; fi
done
EOF
  check
}

rollback() {
  remote "bash -s -- $ROOT" <<'EOF'
set -e
cd "$1"
cur="$(readlink current)"
prev="$(ls -1d releases/*/ | sed 's#/$##' | sort | awk -v c="$cur" '$0 == c { print p; exit } { p = $0 }')"
[ -n "$prev" ] || { echo "没有比 ${cur#releases/} 更早的版本，无法回滚" >&2; exit 1; }
ln -sfn "$prev" current.tmp && mv -Tf current.tmp current
echo "已从 ${cur#releases/} 切回 ${prev#releases/}"
EOF
  check
}

case "${1:-}" in
  setup) setup ;;
  deploy) deploy ;;
  rollback) rollback ;;
  *) echo "用法：deploy.sh setup | deploy | rollback" >&2; exit 1 ;;
esac
