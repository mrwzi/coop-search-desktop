@echo off
cd /d "%~dp0"
where bun >NUL 2>NUL
if errorlevel 1 (
  echo Install Bun from https://bun.sh/docs/installation and reopen this window.
  pause
  exit /b 1
)
if not exist "local_app\node_modules\unpdf" (
  pushd local_app
  bun install --frozen-lockfile
  if errorlevel 1 (popd & pause & exit /b 1)
  popd
)
set "JOB_ENGINE_LOCAL=1"
set "JOB_ENGINE_HOST=127.0.0.1"
set "JOB_ENGINE_PORT=3211"
start "" /min powershell -NoProfile -Command "$url='http://127.0.0.1:3211'; for($i=0; $i -lt 30; $i++){ try { $response=Invoke-WebRequest -Uri ($url + '/api/health') -UseBasicParsing -TimeoutSec 1; if($response.StatusCode -eq 200){ Start-Process $url; exit 0 } } catch {}; Start-Sleep -Seconds 1 }"
echo Co-op Search runs while this window stays open. Press Ctrl+C to stop.
bun run local_app/server.ts
pause
