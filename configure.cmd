@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".env" (
  copy /-Y ".env.example" ".env" >nul
  if errorlevel 1 (
    echo Could not create .env
    pause
    exit /b 1
  )
)
notepad.exe "%~dp0.env"
