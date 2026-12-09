@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instala Node.js 22 o superior desde https://nodejs.org/
  pause
  exit /b 1
)
node server\index.mjs
pause