#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if ! command -v bun >/dev/null 2>&1; then
  echo "Install Bun from https://bun.sh/docs/installation, then run this script again."
  exit 1
fi
if [ ! -d local_app/node_modules/unpdf ]; then
  (cd local_app && bun install --frozen-lockfile)
fi
export JOB_ENGINE_LOCAL=1 JOB_ENGINE_HOST=127.0.0.1 JOB_ENGINE_PORT=3211
(sleep 2; if command -v open >/dev/null 2>&1; then open http://127.0.0.1:3211; elif command -v xdg-open >/dev/null 2>&1; then xdg-open http://127.0.0.1:3211; fi) >/dev/null 2>&1 &
echo "Co-op Search runs while this terminal stays open. Press Ctrl+C to stop."
bun run local_app/server.ts
