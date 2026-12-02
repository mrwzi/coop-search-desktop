#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v bun >/dev/null 2>&1; then
  echo "Bun is required. Install it from https://bun.sh/docs/installation, then run this script again."
  exit 1
fi
if command -v curl >/dev/null 2>&1 && curl -fsS --max-time 1 http://127.0.0.1:3211/api/health >/dev/null 2>&1; then
  echo "Co-op Search is already using http://127.0.0.1:3211. Close that app first, or open the existing page."
  exit 1
fi
if [ ! -d local_app/node_modules/unpdf ]; then
  (cd local_app && bun install --frozen-lockfile)
fi
export JOB_ENGINE_LOCAL=1 JOB_ENGINE_HOST=127.0.0.1 JOB_ENGINE_PORT=3211
(
  ready=0
  for ((attempt=0; attempt<30; attempt++)); do
    if command -v curl >/dev/null 2>&1 && curl -fsS --max-time 1 http://127.0.0.1:3211/api/health >/dev/null 2>&1; then ready=1; break; fi
    sleep 1
  done
  if [ "$ready" = 1 ]; then
    if command -v xdg-open >/dev/null 2>&1; then xdg-open http://127.0.0.1:3211 >/dev/null 2>&1 || true
    elif command -v open >/dev/null 2>&1; then open http://127.0.0.1:3211 >/dev/null 2>&1 || true
    fi
  else
    echo "The local engine did not become ready within 30 seconds. Check the server output below."
  fi
) &
echo "Co-op Search runs while this terminal stays open. Press Ctrl+C to stop."
bun run local_app/server.ts
