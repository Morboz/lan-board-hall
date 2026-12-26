@echo off
chcp 65001 >nul
title 雅集棋馆 · 局域网三合一精品棋室
cd /d "%~dp0"
echo 正在启动雅集棋馆（跳棋 · 五子棋/连珠 · Blokus 角斗士）...
echo.
start "" "http://localhost:3000"
node server.js
pause
