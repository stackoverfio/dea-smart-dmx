@echo off
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Installa Node.js 24 LTS per avviare DEA SMART DMX.
  pause
  exit /b 1
)
if not defined DMX_PORT set "DMX_PORT=8080"
echo.
echo DEA SMART DMX: http://127.0.0.1:%DMX_PORT%
echo La chiave viene salvata in data\access-key.
echo Lascia aperta questa finestra durante l'utilizzo.
echo.
set "DMX_OPEN_BROWSER=1"
node server/app.mjs
pause
