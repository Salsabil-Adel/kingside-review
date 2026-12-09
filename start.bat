@echo off
cd /d "%~dp0"
title Kingside Review
echo.
echo  Kingside Review - starting...
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed yet.
  echo  Opening the download page. Install the version marked "LTS", then
  echo  double-click start.bat again.
  start https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\stockfish (
  echo  Setting up: downloading what the app needs (including the Stockfish chess engine).
  echo  This can take several minutes, and the engine download is large. It only happens once.
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo  Setup failed. Please check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo.
echo  Starting the app. Your web browser will open by itself.
echo  Keep this window open while you use the app. Close it to stop the app.
echo.
call npm run dev
pause
