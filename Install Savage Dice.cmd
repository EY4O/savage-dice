@echo off
rem New here? Double-click this once. It gets everything ready, then opens the setup page in your browser.
title Install Savage Dice
cd /d "%~dp0"
echo.
echo  === Savage Dice setup ===
echo.

rem --- 1. Node.js (the free program that runs the bot) ---
where node >nul 2>nul
if not errorlevel 1 goto checkversion

echo Savage Dice needs Node.js, a free program that runs the bot. It isn't installed yet.
where winget >nul 2>nul
if errorlevel 1 goto manualnode
echo.
choice /c YN /m "Install Node.js now with Windows' own installer (winget)"
if errorlevel 2 goto manualnode
winget install -e --id OpenJS.NodeJS.LTS
rem The new install isn't on this window's PATH yet, so look where it usually goes.
set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js is installed, but this window can't see it yet. Close this window and double-click "Install Savage Dice" again.
  pause
  exit /b 1
)
goto checkversion

:manualnode
echo.
echo Get the LTS version from https://nodejs.org, install it with the default options,
echo then double-click "Install Savage Dice" again.
start "" https://nodejs.org
pause
exit /b 1

:checkversion
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"
if errorlevel 1 (
  echo Your Node.js is too old. Savage Dice needs version 22.13 or newer.
  echo Get the LTS version from https://nodejs.org, install it, then run this again.
  start "" https://nodejs.org
  pause
  exit /b 1
)
for /f %%v in ('node -v') do echo [ok] Node.js %%v

rem --- 2. The bot's own packages ---
echo.
echo Installing what the bot needs (about a minute the first time)...
call npm install --omit=dev --no-fund --no-audit --loglevel=error
if errorlevel 1 (
  echo.
  echo That didn't work. Check your internet connection and run this again.
  pause
  exit /b 1
)
echo [ok] Packages installed

rem --- 3. The setup page ---
echo.
echo Opening the setup page in your browser. Follow the four steps there.
echo Keep this window open while you use the bot (you can minimize it). Closing it stops the bot.
echo.
node manager\server.js --open --setup
if errorlevel 1 pause
