@echo off
setlocal
cd /d "%~dp0"
if exist "App\start-local.ts" cd /d "App"
if not exist "local_app\package.json" (
  echo Co-op Search files are missing. Extract the complete release ZIP first.
  pause
  exit /b 1
)
set "BUN_EXE=%CD%\runtime\bun.exe"
if not exist "%BUN_EXE%" (
  where.exe bun.exe >nul 2>&1
  if errorlevel 1 (
    echo Download the Windows release ZIP with the included runtime.
    pause
    exit /b 1
  )
  set "BUN_EXE=bun.exe"
)
if not exist "local_app\node_modules\unpdf\dist\index.mjs" (
  pushd local_app
  "%BUN_EXE%" install --frozen-lockfile
  if errorlevel 1 (
    popd
    pause
    exit /b 1
  )
  popd
)
"%BUN_EXE%" run start-local.ts
if errorlevel 1 (
  echo Co-op Search could not start. See the message above.
  if not "%JOB_ENGINE_NO_BROWSER%"=="1" pause
  exit /b 1
)
