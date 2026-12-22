# Startet nach der Windows-Anmeldung "claude remote-control" im Projektordner, damit vom Handy
# (Claude-App, Code) ohne Handgriff am PC eine Sitzung auf diesem PC gestartet werden kann.
# Wird ueber eine Verknuepfung im Autostart-Ordner aufgerufen (claude-remote-einrichten.ps1).
# Laeuft nur, wenn der PC gerade ueber die PC-Verwaltung geweckt wurde (Frage an den NUC). Wer den PC
# am Knopf einschaltet, bekommt kein Remote Control; dann schliesst sich das Fenster von selbst.
# Beenden: dieses Fenster schliessen. Die Berechtigungen der Sitzungen bleiben auf dem Standard.
$Host.UI.RawUI.WindowTitle = 'Claude Remote Control (nicht schliessen)'
Set-Location (Resolve-Path (Join-Path $PSScriptRoot '..\..\..'))
$claude = Join-Path $env:USERPROFILE '.local\bin\claude.exe'
$geweckt = $false
foreach ($i in 1..12) {   # bis zu einer Minute warten, bis das Netz nach dem Start da ist
  try { $geweckt = [bool](Invoke-RestMethod 'http://192.168.2.132/api/pc/woken' -TimeoutSec 4).recent; break }
  catch { Start-Sleep -Seconds 5 }
}
if (-not $geweckt) { exit }
while ($true) {
  & $claude remote-control --name 'PC zuhause'
  # Ist die Verbindung laenger weg, beendet sich der Befehl. Dann nach einer Pause neu starten.
  Start-Sleep -Seconds 30
}
