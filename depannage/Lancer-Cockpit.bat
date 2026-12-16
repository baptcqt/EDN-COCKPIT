@echo off
chcp 65001 >nul
title Cockpit EDN 2027
cd /d "%~dp0.."

rem Version installee par le setup : Node est fourni dans le dossier node
if exist "node\node.exe" (
  set COCKPIT_OPEN=1
  "node\node.exe" server\server.js
  echo.
  echo   Le serveur s'est arrete.
  pause
  exit /b 0
)

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js n'est pas installe sur ce PC.
  echo   Installe la version LTS depuis https://nodejs.org puis relance ce fichier.
  echo.
  start "" "https://nodejs.org/fr/download"
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 18 (
  echo.
  echo   Node.js %NODE_MAJOR% est trop ancien : il faut la version 18 ou plus recente ^(LTS conseillee^).
  echo.
  start "" "https://nodejs.org/fr/download"
  pause
  exit /b 1
)

set COCKPIT_OPEN=1
node server\server.js
echo.
echo   Le serveur s'est arrete.
pause
