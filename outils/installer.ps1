# Cockpit EDN 2027 : cree les raccourcis de l'application (Bureau, menu Demarrer, et option au demarrage de Windows)
param([switch]$Demarrage)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$vbs = Join-Path $PSScriptRoot 'cockpit-app.vbs'
$ico = Join-Path $root 'public\app\cockpit.ico'
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'
$ws = New-Object -ComObject WScript.Shell

function Make-Link($folder, $arguments) {
  $lnk = $ws.CreateShortcut((Join-Path $folder 'Cockpit EDN 2027.lnk'))
  $lnk.TargetPath = $wscript
  $lnk.Arguments = $arguments
  $lnk.WorkingDirectory = $root
  $lnk.IconLocation = "$ico,0"
  $lnk.Description = 'Cockpit de revision EDN 2027'
  $lnk.Save()
}

Make-Link ([Environment]::GetFolderPath('Desktop')) ('"' + $vbs + '"')
Make-Link ([Environment]::GetFolderPath('Programs')) ('"' + $vbs + '"')
Write-Host '  Raccourci cree sur le Bureau et dans le menu Demarrer.'

$startup = [Environment]::GetFolderPath('Startup')
$startLink = Join-Path $startup 'Cockpit EDN 2027.lnk'
if ($Demarrage) {
  Make-Link $startup ('"' + $vbs + '" /serveur')
  Write-Host '  Le serveur demarrera tout seul avec Windows (sans ouvrir de fenetre).'
} elseif (Test-Path $startLink) {
  Remove-Item $startLink
  Write-Host '  Lancement au demarrage de Windows retire.'
}
