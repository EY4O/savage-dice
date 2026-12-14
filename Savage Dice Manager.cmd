@echo off
rem Double-click to open the Savage Dice Manager: start, stop and watch the bot from your browser.
rem Keep this window open (you can minimize it). Closing it stops the bot too.
title Savage Dice Manager
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed, or isn't on the PATH. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo First run: installing what the bot needs...
  call npm install
)

node manager\server.js --open
if errorlevel 1 pause
