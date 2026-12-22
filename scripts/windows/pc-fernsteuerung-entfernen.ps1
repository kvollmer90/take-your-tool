# PC-Verwaltung: nimmt den Herunterfahr-Weg vom NUC wieder weg (Gegenstueck zu pc-fernsteuerung-einrichten.ps1).
# Als Administrator ausfuehren. Der Schnellstart bleibt aus; wieder einschalten: Systemsteuerung -> Energieoptionen.
#Requires -RunAsAdministrator
param([string]$User = 'pcaus')
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:ProgramData 'ssh'

Get-NetFirewallRule -Name 'PC-Verwaltung-SSH-NUC' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if (Get-Service sshd -ErrorAction SilentlyContinue) {
  Stop-Service sshd -ErrorAction SilentlyContinue
  Set-Service sshd -StartupType Disabled
}
Remove-Item (Join-Path $dir "${User}_authorized_keys") -ErrorAction SilentlyContinue
$conf = Join-Path $dir 'sshd_config'
if (Test-Path "$conf.vor-pc-verwaltung") { Move-Item "$conf.vor-pc-verwaltung" $conf -Force }
if (Get-LocalUser -Name $User -ErrorAction SilentlyContinue) {
  . (Join-Path $PSScriptRoot 'pc-recht.ps1')
  $sid = (Get-LocalUser -Name $User).SID.Value
  [PcRecht]::Set($sid, 'SeRemoteShutdownPrivilege', $false)
  [PcRecht]::Set($sid, 'SeShutdownPrivilege', $false)
  Remove-LocalUser -Name $User
}
Remove-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList' -Name $User -ErrorAction SilentlyContinue
Write-Host 'Entfernt: Firewall-Regel, Schluessel, Konto. Der SSH-Dienst ist abgeschaltet.'
