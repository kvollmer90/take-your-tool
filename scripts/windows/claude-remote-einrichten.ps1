# Legt im Autostart-Ordner des angemeldeten Benutzers eine Verknuepfung an, die nach der Anmeldung
# claude-remote-start.ps1 minimiert startet. Braucht keine Administratorrechte.
#   einrichten:  powershell -ExecutionPolicy Bypass -File scripts\windows\claude-remote-einrichten.ps1
#   entfernen:   powershell -ExecutionPolicy Bypass -File scripts\windows\claude-remote-einrichten.ps1 -Entfernen
param([switch]$Entfernen)
$ErrorActionPreference = 'Stop'
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Claude Remote Control.lnk'
if ($Entfernen) {
  Remove-Item $link -ErrorAction SilentlyContinue
  Write-Host 'Autostart entfernt. Ein noch offenes Fenster "Claude Remote Control" bitte schliessen.'
  return
}
$start = Join-Path $PSScriptRoot 'claude-remote-start.ps1'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$start`""
$s.WorkingDirectory = $PSScriptRoot
$s.WindowStyle = 7   # minimiert
$s.Description = 'Claude Code vom Handy aus erreichbar machen'
$s.Save()
Write-Host "Autostart angelegt: $link"
