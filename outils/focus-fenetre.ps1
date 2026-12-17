# Cockpit EDN 2027 : remet au premier plan une fenetre du Cockpit deja ouverte (meme reduite).
# Appele par cockpit-app.vbs avant d'ouvrir une nouvelle fenetre.
# Code de sortie : 0 = fenetre trouvee et affichee, 1 = aucune fenetre (le lanceur en ouvre une).
# Seules les fenetres d'un navigateur sont visees (pas un dossier de l'Explorateur au meme nom).
param([string]$Title = 'Cockpit EDN 2027')
$ErrorActionPreference = 'Stop'
try {
  Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class CockpitWin {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
  $browsers = @('msedge', 'opera', 'chrome', 'brave', 'vivaldi', 'firefox')
  $script:found = [IntPtr]::Zero
  $cb = [CockpitWin+EnumProc] {
    param($h, $p)
    if (-not [CockpitWin]::IsWindowVisible($h)) { return $true }
    $sb = New-Object System.Text.StringBuilder 512
    [void][CockpitWin]::GetWindowText($h, $sb, 512)
    if (-not $sb.ToString().StartsWith($Title)) { return $true }
    [uint32]$procId = 0
    [void][CockpitWin]::GetWindowThreadProcessId($h, [ref]$procId)
    $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($proc -and ($browsers -contains $proc.ProcessName.ToLower())) { $script:found = $h; return $false }
    return $true
  }
  [void][CockpitWin]::EnumWindows($cb, [IntPtr]::Zero)
  if ($script:found -eq [IntPtr]::Zero) { exit 1 }
  if ([CockpitWin]::IsIconic($script:found)) { [void][CockpitWin]::ShowWindow($script:found, 9) } # 9 = restaurer
  [void][CockpitWin]::SetForegroundWindow($script:found)
  exit 0
} catch {
  exit 1
}
