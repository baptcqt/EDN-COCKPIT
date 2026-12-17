' Cockpit EDN 2027 : lance le serveur sans fenetre noire, puis ouvre l'application.
' Utilise par les raccourcis "Cockpit EDN 2027" (crees par le setup ou par depannage\Installer-Application.bat).
' Argument /serveur : demarre seulement le serveur (lancement au demarrage de Windows).
' Argument /arreter : arrete proprement le serveur (backup puis fin).
Option Explicit
Dim sh, fso, root, dataDir, nodeExe, port, url, i, mode, txt, m, re, hs, lockPath, lockFile, wasRunning

Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
mode = ""
If WScript.Arguments.Count > 0 Then mode = LCase(WScript.Arguments(0))

' Version installee par le setup : Node fourni avec l'application, donnees dans %APPDATA%
If fso.FileExists(root & "\installe-par-setup.txt") Then
  dataDir = sh.ExpandEnvironmentStrings("%APPDATA%") & "\Cockpit EDN 2027\data"
Else
  dataDir = root & "\data"
End If
If fso.FileExists(root & "\node\node.exe") Then
  nodeExe = """" & root & "\node\node.exe"""
Else
  nodeExe = "node"
End If

' Port : celui des reglages s'il a ete change, sinon 5173
port = "5173"
If fso.FileExists(dataDir & "\settings.json") Then
  txt = fso.OpenTextFile(dataDir & "\settings.json", 1).ReadAll
  Set re = New RegExp
  re.Pattern = """port""\s*:\s*(\d+)"
  Set m = re.Execute(txt)
  If m.Count > 0 Then port = m(0).SubMatches(0)
End If
url = "http://localhost:" & port

Function Running()
  Dim h
  On Error Resume Next
  Set h = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  h.setTimeouts 500, 500, 800, 800
  h.Open "GET", url & "/api/ping", False
  h.Send
  Running = (Err.Number = 0)
  If Running Then Running = (h.Status = 200)
  On Error GoTo 0
End Function

If mode = "/arreter" Then
  If Running() Then
    On Error Resume Next
    Set hs = CreateObject("MSXML2.ServerXMLHTTP.6.0")
    hs.setTimeouts 1000, 1000, 5000, 5000
    hs.Open "POST", url & "/api/shutdown", False
    hs.Send
    On Error GoTo 0
    For i = 1 To 20
      WScript.Sleep 250
      If Not Running() Then Exit For
    Next
  End If
  WScript.Quit 0
End If

' --- Garde-fou : une seule fenetre du Cockpit ---------------------------------
' Plusieurs clics rapproches sur le raccourci : le premier lancement prend un fichier verrou,
' les suivants le trouvent pris et s'arretent sans rien ouvrir.
lockPath = sh.ExpandEnvironmentStrings("%TEMP%") & "\cockpit-edn-lancement.lock"

Function TakeLock()
  On Error Resume Next
  Set lockFile = fso.CreateTextFile(lockPath, False) ' echoue si le fichier existe deja
  TakeLock = (Err.Number = 0)
  Err.Clear
  On Error GoTo 0
End Function

Sub ReleaseLock()
  On Error Resume Next
  If IsObject(lockFile) Then lockFile.Close
  fso.DeleteFile lockPath, True
  On Error GoTo 0
End Sub

Sub Finish(code)
  If mode = "" Then ReleaseLock
  WScript.Quit code
End Sub

' Fenetre du Cockpit deja ouverte (meme reduite) : on la remet au premier plan. Vrai si trouvee.
Function FocusExisting()
  FocusExisting = False
  If Not fso.FileExists(root & "\outils\focus-fenetre.ps1") Then Exit Function
  On Error Resume Next
  FocusExisting = (sh.Run("powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & root & "\outils\focus-fenetre.ps1""", 0, True) = 0)
  If Err.Number <> 0 Then FocusExisting = False
  On Error GoTo 0
End Function

If mode = "" Then
  If Not TakeLock() Then
    ' Verrou laisse par un lancement interrompu (plus de 30 s) : on le reprend
    On Error Resume Next
    If DateDiff("s", fso.GetFile(lockPath).DateLastModified, Now) > 30 Then fso.DeleteFile lockPath, True
    On Error GoTo 0
    If Not TakeLock() Then WScript.Quit 0 ' un autre clic est deja en train d'ouvrir le Cockpit
  End If
End If

wasRunning = Running()
If mode = "" And wasRunning Then
  If FocusExisting() Then Finish 0
End If

If Not wasRunning Then
  If nodeExe = "node" Then
    If sh.Run("cmd /c where node >nul 2>nul", 0, True) <> 0 Then
      MsgBox "Node.js n'est pas installe sur ce PC." & vbCrLf & "Installe la version LTS depuis nodejs.org puis relance le Cockpit.", vbExclamation, "Cockpit EDN 2027"
      sh.Run "https://nodejs.org/fr/download"
      Finish 1
    End If
  End If
  sh.CurrentDirectory = root
  ' Lance par le raccourci : le serveur s'arrete seul quand la fenetre est fermee
  If mode <> "/serveur" Then sh.Environment("PROCESS")("COCKPIT_AUTOSTOP") = "1"
  ' Le journal du lancement precedent est garde dans cockpit.prev.log (sortie d'un plantage)
  If fso.FileExists(root & "\cockpit.log") Then
    On Error Resume Next
    fso.CopyFile root & "\cockpit.log", root & "\cockpit.prev.log", True
    On Error GoTo 0
  End If
  ' Serveur cache ; son journal va dans cockpit.log (utile en cas de souci)
  sh.Run "cmd /c """ & nodeExe & " server\server.js > cockpit.log 2>&1""", 0, False
  For i = 1 To 60
    WScript.Sleep 250
    If Running() Then Exit For
  Next
  If Not Running() Then
    MsgBox "Le serveur du Cockpit n'a pas demarre." & vbCrLf & "Detail dans " & root & "\cockpit.log", vbExclamation, "Cockpit EDN 2027"
    Finish 1
  End If
End If

If mode = "/serveur" Then WScript.Quit 0

' Fenetre d'application (Edge, sans barre d'adresse) ; sinon navigateur par defaut
On Error Resume Next
sh.Run "msedge --app=" & url, 1, False
If Err.Number <> 0 Then
  Err.Clear
  sh.Run url, 1, False
End If
On Error GoTo 0

' Le verrou est garde quelques secondes, le temps que la fenetre apparaisse :
' un clic de plus pendant ce temps ne l'ouvre pas une deuxieme fois.
WScript.Sleep 4000
Finish 0
