@echo off
setlocal
cd /d "%~dp0"

set "APP_DIR=%~dp0local_app"
set "PORT_HELPER=%~dp0select-windows-port.ps1"
if exist "%~dp0App\local_app\package.json" (
  set "APP_DIR=%~dp0App\local_app"
  set "PORT_HELPER=%~dp0App\select-windows-port.ps1"
)
if not exist "%APP_DIR%\package.json" (
  echo Co-op Search could not find its app files. Re-extract the complete download.
  pause
  exit /b 1
)
if not exist "%PORT_HELPER%" (
  echo The Windows launcher helper is missing. Re-extract the complete release ZIP.
  pause
  exit /b 1
)

rem Use Windows' system path directly; Explorer may not include PowerShell on PATH.
set "POWERSHELL_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%POWERSHELL_EXE%" set "POWERSHELL_EXE=%SystemRoot%\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%POWERSHELL_EXE%" (
  echo Co-op Search needs Windows PowerShell, but Windows could not find it.
  echo Ask your administrator to restore Windows PowerShell, then try again.
  pause
  exit /b 1
)

rem Reuse the current version if it is already running; otherwise choose a free port.
set "JOB_ENGINE_PORT="
set "PORT_RESULT_FILE=%TEMP%\coop-search-port-%RANDOM%-%RANDOM%.txt"
"%POWERSHELL_EXE%" -NoProfile -ExecutionPolicy Bypass -File "%PORT_HELPER%" > "%PORT_RESULT_FILE%"
if errorlevel 1 (
  del /q "%PORT_RESULT_FILE%" >nul 2>&1
  echo Co-op Search could not find a free local web address. Your other apps were left alone.
  echo Close another Co-op Search window and try again.
  pause
  exit /b 1
)
set /p PORT_RESULT=<"%PORT_RESULT_FILE%"
del /q "%PORT_RESULT_FILE%" >nul 2>&1
if not defined PORT_RESULT (
  echo Co-op Search could not find a free local web address. Your other apps were left alone.
  echo Close another Co-op Search window and try again.
  pause
  exit /b 1
)
for /f "tokens=1,2 delims=:" %%A in ("%PORT_RESULT%") do (
  set "PORT_ACTION=%%A"
  set "JOB_ENGINE_PORT=%%B"
)
if not defined JOB_ENGINE_PORT (
  echo Co-op Search could not find a free local web address. Your other apps were left alone.
  pause
  exit /b 1
)
set "URL=http://127.0.0.1:%JOB_ENGINE_PORT%"
if /i "%PORT_ACTION%"=="existing" (
  start "" "%URL%"
  exit /b 0
)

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
start "" /min "%POWERSHELL_EXE%" -NoProfile -Command "$url='%URL%'; for($i=0; $i -lt 30; $i++){ try { $health=Invoke-RestMethod -Uri ($url + '/api/health') -TimeoutSec 1; if($health.version -eq '0.2.23' -and $health.mode -eq 'local'){ Start-Process $url; exit 0 } } catch {}; Start-Sleep -Seconds 1 }"
echo Co-op Search runs while this window stays open. Press Ctrl+C to stop.
pushd "%APP_DIR%"
"%BUN_EXE%" run server.ts
set "SERVER_EXIT=%ERRORLEVEL%"
popd
if not "%SERVER_EXIT%"=="0" echo Co-op Search stopped with error code %SERVER_EXIT%.
pause
