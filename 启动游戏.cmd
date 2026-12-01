@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules\vite (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run dev
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
