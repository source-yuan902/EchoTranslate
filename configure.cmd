@echo off
chcp 65001 >nul
cd /d "%~dp0"
node configure.mjs
if errorlevel 1 pause
