@echo off
setlocal
title LocalLead AI - Autonomous Lead Engine
cd /d "%~dp0"

echo =======================================================
echo   LocalLead AI - starting backend + frontend
echo =======================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Install Node 20+ from https://nodejs.org
  pause
  exit /b 1
)

if not exist "backend\node_modules" (
  echo Installing backend dependencies...
  pushd backend
  call npm install
  popd
)

if not exist "frontend\node_modules" (
  echo Installing frontend dependencies...
  pushd frontend
  call npm install
  popd
)

if not exist "backend\.env" (
  echo [NOTE] backend\.env is missing. Copy backend\.env.example to backend\.env and add your Gmail App Password.
)

start "LocalLead AI Backend" /D "%~dp0backend" cmd /k "npm run dev"
timeout /t 3 /nobreak >nul
start "LocalLead AI Frontend" /D "%~dp0frontend" cmd /k "npm run dev"
timeout /t 2 /nobreak >nul

echo.
echo Backend:  http://localhost:5000
echo Frontend: http://localhost:3000
echo.
start "" http://localhost:3000
echo Close the two server windows to stop the engine.
echo =======================================================
pause
