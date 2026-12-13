@echo off
rem Double-click to start the Savage Dice bot. Close this window to stop it.
title Savage Dice
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed, or isn't on the PATH. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist ".env" (
  echo There's no .env file here yet. Copy .env.example to .env and fill in your bot token first.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo First run: installing what the bot needs...
  call npm install
)

echo Registering slash commands...
call npm run --silent deploy
echo.
echo  Savage Dice is starting. Keep this window open while you play.
echo  Close it (or press Ctrl+C) to stop the bot.
echo.
call npm start
echo.
echo The bot has stopped.
pause
