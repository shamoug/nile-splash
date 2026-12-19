@echo off
title Nile Splash
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed to run Nile Splash. Get it from nodejs.org, then run this file again.
  pause
  exit /b 1
)
start "" http://127.0.0.1:4747
node server.mjs
pause
