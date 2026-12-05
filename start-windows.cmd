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

rem Reuse this release only. An older Co-op Search server may still own 3211.
set "JOB_ENGINE_PORT="
for /f "delims=" %%P in ('powershell -NoProfile -Command "$ErrorActionPreference='SilentlyContinue'; foreach($p in 3211..3225){ try { $h=Invoke-RestMethod -Uri ('http://127.0.0.1:'+$p+'/api/health') -TimeoutSec 1; if($h.mode -eq 'local' -and $h.version -eq '0.2.15'){ Write-Output $p; Start-Process ('http://127.0.0.1:'+$p); exit 0 } } catch {}; $l=$null; try { $l=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$p); $l.Start(); $l.Stop(); Write-Output $p; exit 0 } catch { if($l){$l.Stop()} } }; exit 1" 2^>NUL') do if not defined JOB_ENGINE_PORT set "JOB_ENGINE_PORT=%%P"
if not defined JOB_ENGINE_PORT (
  echo Could not find an available local port between 3211 and 3225. Close another Co-op Search copy and try again.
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
start "" /min powershell -NoProfile -Command "$url='%URL%'; for($i=0; $i -lt 30; $i++){ try { $health=Invoke-RestMethod -Uri ($url + '/api/health') -TimeoutSec 1; if($health.version -eq '0.2.15' -and $health.mode -eq 'local'){ Start-Process $url; exit 0 } } catch {}; Start-Sleep -Seconds 1 }"
echo Co-op Search runs while this window stays open. Press Ctrl+C to stop.
"%BUN_EXE%" --cwd "%APP_DIR%" run server.ts
pause
