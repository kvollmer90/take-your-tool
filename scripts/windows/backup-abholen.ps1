# Holt die Backup-Archive vom NUC auf den PC. Läuft als geplante Windows-Aufgabe (einrichten.ps1).
# Quelle: \\nuc90\nuc\backup   Ziel: D:\Backup\nuc90
# Voraussetzung: Die Zugangsdaten für \\nuc90 sind in Windows gespeichert (Netzlaufwerk mit "Anmeldedaten speichern").
param(
  [string]$Quelle = '\\nuc90\nuc\backup',
  [string]$Ziel = 'D:\Backup\nuc90',
  [int]$Behalten = 180,      # so viele Archive bleiben auf dem PC
  [int]$WarnTage = 3         # Hinweis, wenn das neueste Backup älter ist
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $Ziel | Out-Null
$log = Join-Path $Ziel 'abholen.log'
function Log($t) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $t" | Out-File -FilePath $log -Append -Encoding utf8 }
function Hinweis($t) { try { & msg.exe $env:USERNAME /TIME:0 "NUC-Backup: $t" } catch {} }

if (-not (Test-Path $Quelle)) {
  Log "NUC nicht erreichbar ($Quelle). Naechster Versuch beim naechsten Lauf."
} else {
  # Nur fertige Archive kopieren, vorhandene nicht erneut. Auf dem NUC wird nichts geloescht oder geaendert.
  & robocopy.exe $Quelle $Ziel 'tyt-backup-*.tar.gz' /XO /R:2 /W:5 /NP /NJH /NJS /NDL /NFL | Out-Null
  if ($LASTEXITCODE -ge 8) { Log "FEHLER beim Kopieren (robocopy $LASTEXITCODE)"; Hinweis "Kopieren fehlgeschlagen. Siehe $log"; exit 1 }
  Log "Abgeholt (robocopy $LASTEXITCODE)"
}

$alle = @(Get-ChildItem -Path $Ziel -Filter 'tyt-backup-*.tar.gz' | Sort-Object Name)
if ($alle.Count -eq 0) { Log 'Noch kein Archiv vorhanden.'; exit 0 }

# Neuestes Archiv pruefen: laesst es sich lesen?
$neu = $alle[-1]
& tar.exe -tzf $neu.FullName | Out-Null
if ($LASTEXITCODE -ne 0) { Log "FEHLER: $($neu.Name) ist nicht lesbar"; Hinweis "$($neu.Name) ist beschaedigt."; exit 1 }

# Alte Archive auf dem PC aufraeumen
$anzahl = $alle.Count
if ($anzahl -gt $Behalten) { $alle[0..($anzahl - $Behalten - 1)] | Remove-Item -Force; $anzahl = $Behalten }

$alter = [int]((Get-Date) - $neu.LastWriteTime).TotalDays
Log "$anzahl Archive, neuestes: $($neu.Name) ($([math]::Round($neu.Length/1KB)) KB, $alter Tage alt)"
if ($alter -ge $WarnTage) { Hinweis "Das neueste Backup ist $alter Tage alt ($($neu.Name)). Laeuft der NUC?" }
