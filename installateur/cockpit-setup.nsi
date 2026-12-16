; Cockpit EDN 2027 : installateur Windows (NSIS 3, Unicode).
; Installe pour l'utilisateur courant, sans droits administrateur :
;   programme  -> %LOCALAPPDATA%\Programs\Cockpit EDN 2027 (avec Node.js intégré dans node\)
;   données    -> %APPDATA%\Cockpit EDN 2027\data (jamais effacées sans le demander)
; Construit par build-setup.sh (ou : makensis -DVERSION=x.y.z -DSRC=<app> -DNODE=<dossier node> cockpit-setup.nsi)

Unicode true
!include "MUI2.nsh"

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef SRC
  !define SRC "build\app"
!endif
!ifndef NODE
  !define NODE "build\node"
!endif
!ifndef OUTDIR
  !define OUTDIR "."
!endif

!define APP "Cockpit EDN 2027"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\CockpitEDN2027"
!define WSCRIPT "$WINDIR\System32\wscript.exe"

Name "${APP}"
OutFile "${OUTDIR}\Cockpit-EDN-2027-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${APP} v${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "Installation de ${APP}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Usage personnel"

!define MUI_ICON "${SRC}\public\app\cockpit.ico"
!define MUI_UNICON "${SRC}\public\app\cockpit.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "Ce programme installe ${APP} v${VERSION} pour ton compte Windows.$\r$\n$\r$\nNode.js est fourni : rien d'autre à installer.$\r$\n$\r$\nTes données (tâches, sessions, carnet, sauvegardes) sont rangées dans ton dossier AppData et ne sont jamais effacées par une mise à jour."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION OpenCockpit
!define MUI_FINISHPAGE_RUN_TEXT "Ouvrir le Cockpit maintenant"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Function OpenCockpit
  Exec '"${WSCRIPT}" "$INSTDIR\outils\cockpit-app.vbs"'
FunctionEnd

; Arrête un Cockpit déjà lancé (mise à jour par-dessus une installation existante)
!macro StopCockpit
  IfFileExists "$INSTDIR\outils\cockpit-app.vbs" 0 +2
    ExecWait '"${WSCRIPT}" //nologo "$INSTDIR\outils\cockpit-app.vbs" /arreter'
  nsExec::Exec `powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-Process node -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like '$INSTDIR\*' } | Stop-Process -Force"`
  Pop $0
!macroend

Section "Cockpit EDN 2027 (obligatoire)" SecMain
  SectionIn RO
  !insertmacro StopCockpit
  ; Ancienne version : son code est remplacé (les données sont ailleurs)
  RMDir /r "$INSTDIR\server"
  RMDir /r "$INSTDIR\public"
  RMDir /r "$INSTDIR\connector"
  RMDir /r "$INSTDIR\outils"
  RMDir /r "$INSTDIR\seed"
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  SetOutPath "$INSTDIR\node"
  File "${NODE}\node.exe"
  File "${NODE}\LICENSE"
  SetOutPath "$INSTDIR"
  FileOpen $0 "$INSTDIR\installe-par-setup.txt" w
  FileWrite $0 "Installe par le setup v${VERSION}. Donnees : %APPDATA%\${APP}\data$\r$\n"
  FileClose $0
  WriteUninstaller "$INSTDIR\desinstaller.exe"

  CreateShortcut "$DESKTOP\${APP}.lnk" "${WSCRIPT}" '"$INSTDIR\outils\cockpit-app.vbs"' "$INSTDIR\public\app\cockpit.ico" 0 SW_SHOWNORMAL "" "Ouvrir le Cockpit EDN 2027"
  CreateDirectory "$SMPROGRAMS\${APP}"
  CreateShortcut "$SMPROGRAMS\${APP}\${APP}.lnk" "${WSCRIPT}" '"$INSTDIR\outils\cockpit-app.vbs"' "$INSTDIR\public\app\cockpit.ico" 0 SW_SHOWNORMAL "" "Ouvrir le Cockpit EDN 2027"
  CreateShortcut "$SMPROGRAMS\${APP}\Arrêter le Cockpit.lnk" "${WSCRIPT}" '"$INSTDIR\outils\cockpit-app.vbs" /arreter' "$INSTDIR\public\app\cockpit.ico" 0 SW_SHOWNORMAL "" "Arrêter le serveur du Cockpit (backup puis fin)"
  CreateShortcut "$SMPROGRAMS\${APP}\Désinstaller.lnk" "$INSTDIR\desinstaller.exe"

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Cockpit EDN"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\public\app\cockpit.ico"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\desinstaller.exe"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" 110000
SectionEnd

Section /o "Démarrer le serveur avec Windows" SecStartup
  CreateShortcut "$SMSTARTUP\${APP} (serveur).lnk" "${WSCRIPT}" '"$INSTDIR\outils\cockpit-app.vbs" /serveur' "$INSTDIR\public\app\cockpit.ico"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} "Le Cockpit, Node.js intégré et les raccourcis (Bureau et menu Démarrer)."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStartup} "Le serveur démarre en arrière-plan à l'ouverture de session (sinon il démarre avec le raccourci et s'arrête à la fermeture de la fenêtre)."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  !insertmacro StopCockpit
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMSTARTUP\${APP} (serveur).lnk"
  RMDir /r "$SMPROGRAMS\${APP}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Supprimer aussi tes données ?$\r$\n(tâches, sessions, carnet d'erreurs, sauvegardes, clés API)$\r$\n$\r$\n$APPDATA\${APP}$\r$\n$\r$\nRéponds Non pour les garder (conseillé si tu réinstalles)." IDNO keep
    RMDir /r "$APPDATA\${APP}"
  keep:
SectionEnd
