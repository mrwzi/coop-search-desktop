#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if [ -f App/start-local.ts ]; then cd App; fi
if [ -f runtime/bun ]; then
  chmod u+x runtime/bun
  bun_exe="$PWD/runtime/bun"
elif command -v bun >/dev/null 2>&1; then
  bun_exe="$(command -v bun)"
else
  echo "Download the Linux or macOS release ZIP with the included runtime." >&2
  exit 1
fi
if [ ! -f local_app/node_modules/unpdf/dist/index.mjs ]; then
  (cd local_app && "$bun_exe" install --frozen-lockfile)
fi
exec "$bun_exe" run start-local.ts
