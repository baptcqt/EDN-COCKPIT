' Cockpit EDN 2027 : lance le serveur sans fenetre noire, puis ouvre l'application.
' Utilise par les raccourcis "Cockpit EDN 2027" (crees par le setup ou par depannage\Installer-Application.bat).
' Argument /serveur : demarre seulement le serveur (lancement au demarrage de Windows).
' Argument /arreter : arrete proprement le serveur (backup puis fin).
Option Explicit
Dim sh, fso, root, dataDir, nodeExe, port, url, i, mode, txt, m, re, hs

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

If Not Running() Then
  If nodeExe = "node" Then
    If sh.Run("cmd /c where node >nul 2>nul", 0, True) <> 0 Then
      MsgBox "Node.js n'est pas installe sur ce PC." & vbCrLf & "Installe la version LTS depuis nodejs.org puis relance le Cockpit.", vbExclamation, "Cockpit EDN 2027"
      sh.Run "https://nodejs.org/fr/download"
      WScript.Quit 1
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
    WScript.Quit 1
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
