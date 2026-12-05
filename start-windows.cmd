@echo off
setlocal
cd /d "%~dp0"

set "APP_DIR=%~dp0local_app"
if not exist "%APP_DIR%\package.json" (
  echo Co-op Search files are incomplete. Extract the full ZIP, then double-click start-windows.cmd.
  echo Expected to find: "%APP_DIR%\package.json"
  pause
  exit /b 1
)
if not exist "%~dp0select-windows-port.ps1" (
  echo The Windows launcher helper is missing. Re-extract the complete v0.2.17 ZIP.
  pause
  exit /b 1
)

rem Reuse this release only. Older Co-op Search servers may own the first ports.
set "JOB_ENGINE_PORT="
for /f "delims=" %%P in ('powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0select-windows-port.ps1" -ExpectedVersion 0.2.17') do if not defined JOB_ENGINE_PORT set "JOB_ENGINE_PORT=%%P"
if not defined JOB_ENGINE_PORT (
  echo Could not reserve a local port for Co-op Search. The old app was left running.
  echo Restart Windows and try again. If it still fails, send this full message to support:
  powershell -NoProfile -ExecutionPolicy Bypass -File select-windows-port.ps1 -ExpectedVersion 0.2.17
  pause
  exit /b 1
)
set "URL=http://127.0.0.1:%JOB_ENGINE_PORT%"

rem Resolve Bun from PATH, then check common per-user install locations. Windows
rem Explorer can retain an old PATH after Bun is installed or upgraded.
set "BUN_EXE="
for /f "delims=" %%I in ('where.exe bun.exe 2^>NUL') do if not defined BUN_EXE set "BUN_EXE=%%I"
if not defined BUN_EXE if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\bun.exe" set "BUN_EXE=%LOCALAPPDATA%\Microsoft\WinGet\Links\bun.exe"
if not defined BUN_EXE if exist "%USERPROFILE%\.bun\bin\bun.exe" set "BUN_EXE=%USERPROFILE%\.bun\bin\bun.exe"
if not defined BUN_EXE (
  echo Bun is needed once to run Co-op Search. Install it from https://bun.sh/docs/installation,
  echo then reopen this folder and double-click start-windows.cmd again.
  start "" "https://bun.sh/docs/installation"
  pause
  exit /b 1
)
for %%I in ("%BUN_EXE%") do set "BUN_DIR=%%~dpI"
set "PATH=%BUN_DIR%;%PATH%"
if not exist "%APP_DIR%\node_modules\unpdf" (
  pushd "%APP_DIR%"
  if errorlevel 1 (
    echo Could not open the application folder: "%APP_DIR%"
    pause
    exit /b 1
  )
  "%BUN_EXE%" install --frozen-lockfile
  if errorlevel 1 (popd & pause & exit /b 1)
  popd
)
set "JOB_ENGINE_LOCAL=1"
set "JOB_ENGINE_HOST=127.0.0.1"
start "" /min powershell -NoProfile -Command "$url='%URL%'; for($i=0; $i -lt 30; $i++){ try { $health=Invoke-RestMethod -Uri ($url + '/api/health') -TimeoutSec 1; if($health.version -eq '0.2.17' -and $health.mode -eq 'local'){ Start-Process $url; exit 0 } } catch {}; Start-Sleep -Seconds 1 }"
echo Co-op Search runs while this window stays open. Press Ctrl+C to stop.
pushd "%APP_DIR%"
"%BUN_EXE%" run server.ts
set "SERVER_EXIT=%ERRORLEVEL%"
popd
if not "%SERVER_EXIT%"=="0" echo Co-op Search stopped with error code %SERVER_EXIT%.
pause
