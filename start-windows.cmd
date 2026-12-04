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

set "URL=http://127.0.0.1:3211"

rem If a previous launch left the local server running, just reopen its page.
rem This also lets users recover from a launcher window that was closed early.
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; try { $health=Invoke-RestMethod -Uri '%URL%/api/health' -TimeoutSec 2; if ($health.mode -eq 'local') { Start-Process '%URL%'; exit 0 } } catch {}; exit 1" >NUL 2>NUL
if not errorlevel 1 exit /b 0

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
set "JOB_ENGINE_PORT=3211"
start "" /min powershell -NoProfile -Command "$url='http://127.0.0.1:3211'; for($i=0; $i -lt 30; $i++){ try { $response=Invoke-WebRequest -Uri ($url + '/api/health') -UseBasicParsing -TimeoutSec 1; if($response.StatusCode -eq 200){ Start-Process $url; exit 0 } } catch {}; Start-Sleep -Seconds 1 }"
echo Co-op Search runs while this window stays open. Press Ctrl+C to stop.
"%BUN_EXE%" --cwd "%APP_DIR%" run server.ts
pause
