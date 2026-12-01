@echo off
chcp 65001 >nul
cd /d "%~dp0"
node -e "fetch('http://127.0.0.1:4186/',{signal:AbortSignal.timeout(1500)}).then(async r=>process.exit(r.ok && (await r.text()).includes('Total Frontline') ? 0 : 1)).catch(()=>process.exit(1))" >nul 2>&1
if not errorlevel 1 (
  start "" "http://127.0.0.1:4186/"
  exit /b 0
)
if not exist node_modules\vite (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run dev -- --port 4186 --open
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
