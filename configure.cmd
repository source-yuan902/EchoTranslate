@echo off
chcp 65001 >nul
cd /d "%~dp0"
title EchoTranslate - Settings
echo 正在打开 EchoTranslate 在线翻译设置，请在弹出的窗口中操作。
node configure.mjs
if errorlevel 1 pause
