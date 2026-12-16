@echo off
chcp 65001 >nul
title Cockpit EDN 2027 : arret
cd /d "%~dp0.."
rem Arret propre : le serveur fait son backup puis s'arrete (meme logique que le menu Demarrer)
wscript //nologo "outils\cockpit-app.vbs" /arreter
echo   Cockpit arrete (tes donnees sont enregistrees).
echo.
timeout /t 3 >nul
