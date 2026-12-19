#!/bin/zsh
set -eu
umask 077
cd "${0:A:h}"
unset NODE_PATH NODE_OPTIONS
[[ -f tools/daily.mjs && -f out/summary.json ]] || {
  echo '请先在 Relay 源码目录运行 npm ci 和 npm run build。' >&2
  exit 1
}
for bin in /opt/homebrew/bin/node /usr/local/bin/node "${commands[node]:-}"; do
  if [[ -x "$bin" ]] && "$bin" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=15?0:1)'; then
    exec "$bin" tools/daily.mjs --remove "$@"
  fi
done
echo '从源码启动需要 Node.js 22.15 或更高版本。' >&2
exit 1
