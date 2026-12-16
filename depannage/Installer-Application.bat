@echo off
chcp 65001 >nul
title Cockpit EDN 2027 : installation de l'application
cd /d "%~dp0.."
echo.
echo   Installation du Cockpit EDN 2027 comme application
echo   ---------------------------------------------------
echo   Un raccourci "Cockpit EDN 2027" va etre cree sur le Bureau et dans le menu Demarrer.
echo   Il lance le serveur sans fenetre noire et ouvre le Cockpit dans sa propre fenetre.
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo   Node.js n'est pas installe : installe la version LTS depuis https://nodejs.org puis relance ce fichier.
  start "" "https://nodejs.org/fr/download"
  pause
  exit /b 1
)
choice /c ON /n /m "  Demarrer aussi le serveur automatiquement avec Windows ? (O = oui, N = non) "
if errorlevel 2 (
  powershell -NoProfile -ExecutionPolicy Bypass -File "outils\installer.ps1"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "outils\installer.ps1" -Demarrage
)
if errorlevel 1 (
  echo.
  echo   Un probleme est survenu pendant la creation des raccourcis.
  pause
  exit /b 1
)
echo.
echo   C'est pret. Double-clique sur "Cockpit EDN 2027" sur ton Bureau.
echo   Si tu deplaces le dossier du Cockpit, relance ce fichier.
echo.
pause
