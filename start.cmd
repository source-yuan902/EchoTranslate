@echo off
chcp 65001 >nul
cd /d "%~dp0"
title EchoTranslate
where node >nul 2>nul || goto missing
if not exist "node_modules\@huggingface\transformers\package.json" (
  call npm.cmd ci --no-fund --no-audit
  if errorlevel 1 goto failed
)
node download.mjs
if errorlevel 1 goto failed
if "%~1"=="--no-open" (
  node server.mjs
) else (
  node server.mjs --open
)
if errorlevel 1 goto failed
exit /b 0
:missing
echo Please install Node.js 22 or newer from https://nodejs.org/
:failed
pause
exit /b 1
