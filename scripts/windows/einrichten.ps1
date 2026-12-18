# Richtet auf dem PC die geplante Aufgabe "NUC-Backup abholen" ein (einmal ausführen).
# Sie läuft täglich um 19:00 Uhr. War der PC da aus, holt Windows den Lauf beim nächsten Start nach.
# Entfernen:  Unregister-ScheduledTask -TaskName 'NUC-Backup abholen' -Confirm:$false
$skript = Join-Path $PSScriptRoot 'backup-abholen.ps1'
$aktion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$skript`""
$zeit = New-ScheduledTaskTrigger -Daily -At '19:00'
$opt = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName 'NUC-Backup abholen' -Action $aktion -Trigger $zeit -Settings $opt -Description 'Kopiert die Backup-Archive vom NUC (\\nuc90\nuc\backup) nach D:\Backup\nuc90' -Force | Out-Null
Get-ScheduledTask -TaskName 'NUC-Backup abholen' | Select-Object TaskName, State
