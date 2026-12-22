# PC-Verwaltung: richtet am privaten PC den einen engen Weg ein, ueber den der NUC ihn herunterfahren darf.
# Einmal als Administrator ausfuehren:
#   powershell -ExecutionPolicy Bypass -File scripts\windows\pc-fernsteuerung-einrichten.ps1 -NucKey "ssh-ed25519 AAAA... nuc90-pcaus"
#
# Was das Skript aendert:
#   1. Windows-Schnellstart aus (sonst laesst sich der PC oft nicht aus dem Aus-Zustand wecken)
#   2. OpenSSH-Server von Windows installieren und beim Start mitlaufen lassen
#   3. Lokales Konto "pcaus" ohne Adminrechte, nicht auf dem Anmeldebildschirm, Zufallspasswort das niemand kennt
#   4. Der Schluessel des NUC darf nur fuer dieses Konto und fuehrt immer nur "shutdown /s /t 20" aus:
#      keine Shell, keine Dateien, keine Weiterleitung, kein Passwort-Login, kein anderes Konto
#   5. Firewall: Port 22 nur von der Adresse des NUC, die allgemeine OpenSSH-Regel wird abgeschaltet
# Rueckgaengig: scripts\windows\pc-fernsteuerung-entfernen.ps1
#Requires -RunAsAdministrator
param(
  [Parameter(Mandatory = $true)][string]$NucKey,
  [string]$NucIp = '192.168.2.132',
  [string]$User = 'pcaus'
)
$ErrorActionPreference = 'Stop'
$NucKey = $NucKey.Trim()
if ($NucKey -notmatch '^ssh-ed25519 [A-Za-z0-9+/=]+( [\w.@-]+)?$') { throw 'NucKey ist kein oeffentlicher ed25519-Schluessel (eine Zeile, beginnt mit ssh-ed25519).' }

Write-Host '1/5 Schnellstart ausschalten'
Set-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Power' -Name HiberbootEnabled -Value 0

Write-Host '2/5 OpenSSH-Server'
if (-not (Get-Service sshd -ErrorAction SilentlyContinue)) {
  Add-WindowsCapability -Online -Name 'OpenSSH.Server~~~~0.0.1.0' | Out-Null
}
# Einmal starten, damit Windows den Ordner und die Geraeteschluessel anlegt
Start-Service sshd
$dir = Join-Path $env:ProgramData 'ssh'

Write-Host "3/5 Konto $User"
if (-not (Get-LocalUser -Name $User -ErrorAction SilentlyContinue)) {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $pw = ConvertTo-SecureString ([Convert]::ToBase64String($bytes) + 'aA1!') -AsPlainText -Force
  New-LocalUser -Name $User -Password $pw -PasswordNeverExpires -UserMayNotChangePassword `
    -Description 'Nur Herunterfahren durch den NUC (PC-Verwaltung)' | Out-Null
  Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $User   # Gruppe Benutzer: darf herunterfahren, sonst nichts Besonderes
}
$hide = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList'
New-Item $hide -Force | Out-Null
Set-ItemProperty $hide -Name $User -Value 0 -Type DWord

Write-Host '4/5 Schluessel und Regeln fuer den SSH-Dienst'
$keyFile = Join-Path $dir "${User}_authorized_keys"
Set-Content -Path $keyFile -Value ('command="shutdown /s /t 20",restrict ' + $NucKey) -Encoding ascii
icacls $keyFile /inheritance:r /grant '*S-1-5-32-544:F' '*S-1-5-18:F' | Out-Null   # nur Administratoren und SYSTEM

$conf = Join-Path $dir 'sshd_config'
$backup = "$conf.vor-pc-verwaltung"
if ((Test-Path $conf) -and -not (Test-Path $backup)) { Copy-Item $conf $backup }
@"
# Geschrieben von pc-fernsteuerung-einrichten.ps1 (PC-Verwaltung). Vorherige Fassung: sshd_config.vor-pc-verwaltung
Port 22
AllowUsers $User
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
AuthorizedKeysFile __PROGRAMDATA__/ssh/${User}_authorized_keys
ForceCommand shutdown /s /t 20
PermitTTY no
AllowTcpForwarding no
AllowAgentForwarding no
AllowStreamLocalForwarding no
X11Forwarding no
PermitTunnel no
GatewayPorts no
MaxAuthTries 3
LoginGraceTime 20
"@ | Set-Content -Path $conf -Encoding ascii

Write-Host "5/5 Firewall: Port 22 nur von $NucIp"
Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue | Disable-NetFirewallRule
Get-NetFirewallRule -Name 'PC-Verwaltung-SSH-NUC' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -Name 'PC-Verwaltung-SSH-NUC' -DisplayName 'PC-Verwaltung: Herunterfahren durch den NUC' `
  -Direction Inbound -Protocol TCP -LocalPort 22 -RemoteAddress $NucIp -Action Allow -Profile Any | Out-Null

Set-Service sshd -StartupType Automatic
Restart-Service sshd

Write-Host ''
Write-Host 'Fertig. Fingerabdruck dieses PCs (zum Vergleich am NUC):'
& (Join-Path $env:WINDIR 'System32\OpenSSH\ssh-keygen.exe') -lf (Join-Path $dir 'ssh_host_ed25519_key.pub')
