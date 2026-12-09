@echo off
cd /d "%~dp0"
title Kingside Review - tests
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed yet. Run start.bat first for instructions.
  pause
  exit /b 1
)
if not exist node_modules\stockfish (
  echo  First-time setup...
  call npm install
  if errorlevel 1 (
    echo  Setup failed. Please check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo.
echo  Running the tests...
echo.
call npm test
echo.
echo  Done. Scroll up: a line saying "fail 0" means every test passed.
pause
