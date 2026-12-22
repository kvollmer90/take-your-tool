# Home-Server auf dem ASUS NUC

Fertiges Paket für den NUC: PocketBase (Daten + Logins), Caddy (verteilt die Seiten), Cloudflare Tunnel (Zugang von außen). Erste App: die Backgammon-Punkteliste.

```
homeserver/
├─ docker-compose.yml        alle Dienste
├─ .env.example              Domain, Claude-Schlüssel, Tunnel-Token (als .env kopieren)
├─ pocketbase/
│  ├─ Dockerfile             PocketBase-Version hier einstellen
│  ├─ pb_migrations/         legt die Tabelle "games" an und importiert die 1.254 Spiele
│  ├─ pb_hooks/              Server-Regeln + Fotoauswertung über die Claude-API
│  └─ import/                backgammon-daten.json
├─ caddy/Caddyfile           backgammon.<domain> → Seite + /api
├─ sites/backgammon/         die Seite (index.html)
└─ scripts/backup.sh         nächtliche Sicherung auf die USB-Platte
```

## Aufteilung der Speicher

| Speicher | Eingehängt unter | Inhalt |
|---|---|---|
| SSD 1 (System) | `/` | Ubuntu, Docker, `/opt/homeserver` mit der PocketBase-Datenbank |
| SSD 2 (Daten) | `/srv/data` | große Daten: später Immich-Fotos und -Videos, Dateiablage |
| USB-Platte | `/mnt/backup` | nächtliche Sicherung von beidem, dauerhaft eingesteckt |

Kein RAID: Fällt eine SSD aus, wird aus der USB-Sicherung wiederhergestellt (höchstens ein Tag Verlust).

## 1. Ubuntu auf den NUC

1. **Ubuntu Server 26.04.1 LTS** (oder neuer LTS) laden, mit balenaEtcher oder Rufus auf einen USB-Stick schreiben.
2. Monitor (HDMI), USB-Tastatur und LAN-Kabel anschließen. Die USB-Platte noch **nicht** einstecken, damit sie im Installer nicht verwechselt wird.
3. NUC vom Stick starten (beim Einschalten **F10** für das Bootmenü, F2 fürs BIOS).
4. Im Installer bei **Storage configuration**:
   - „Use an entire disk“ wählen und **eine** der beiden SSDs nehmen (die erste in der Liste). Beide heißen gleich, das ist egal.
   - **„Set up this disk as an LVM group“ abhaken.** Sonst nutzt Ubuntu nur einen Teil der SSD.
   - Die zweite SSD **nicht anfassen**, sie wird danach eingerichtet.
5. Benutzername wählen, **„Install OpenSSH server“ anhaken**. Sonst nichts zusätzlich.
6. Im BIOS lohnt sich: *Power → After Power Failure → Power On*, damit der NUC nach Stromausfall von selbst startet.
7. Im Router dem NUC eine **feste IP** geben (DHCP-Reservierung), `192.168.2.132` (Speedport: Heimnetzwerk → Übersicht der Geräte → „Immer die gleiche IPv4-Adresse zuweisen“, beim LAN-Eintrag des NUC).

Ab jetzt alles von einem beliebigen Rechner aus per SSH (Monitor und Tastatur können weg):

```powershell
ssh konsler90@192.168.2.132
```

Benutzer ist `konsler90`, der NUC hat per LAN die feste Adresse `192.168.2.132`. Übergangsweise per WLAN: `ssh konsler90@192.168.2.133`.

### LAN nachträglich einrichten (wenn bei der Installation nur WLAN lief)

Der Installer richtet nur die Verbindung ein, die er gerade sieht. Nach dem Einstecken des LAN-Kabels einmal:

```bash
sudo tee /etc/netplan/60-lan.yaml >/dev/null <<'EOF'
network:
  version: 2
  ethernets:
    lan:
      match:
        name: "enp*"
      dhcp4: true
      dhcp4-overrides:
        route-metric: 50
EOF
sudo chmod 600 /etc/netplan/60-lan.yaml
sudo netplan apply
ip -4 addr show | grep inet
```

Dann im Speedport die feste IP für den **LAN-Eintrag** des NUC setzen (siehe Schritt 7) und `sudo reboot`. `route-metric: 50` sorgt dafür, dass das LAN dem WLAN vorgezogen wird.

## 2. Updates und Docker

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER     # danach einmal ab- und wieder anmelden
sudo apt install -y sqlite3 rsync # für das Backup
```

## 2a. Zweite SSD als Daten-SSD einrichten

Erst nachsehen, welche SSD frei ist:

```bash
lsblk -o NAME,SIZE,MODEL,MOUNTPOINTS
```

Die SSD **ohne** Einträge bei MOUNTPOINTS ist die freie, meist `nvme1n1`. Die andere trägt `/` und `/boot/efi` und darf **nicht** angefasst werden. Im Folgenden `nvme1n1` durch den richtigen Namen ersetzen, falls er anders ist. **Achtung: Der nächste Befehl löscht die SSD.**

```bash
sudo parted -s /dev/nvme1n1 mklabel gpt mkpart data ext4 0% 100%
sudo mkfs.ext4 -L data /dev/nvme1n1p1
sudo mkdir -p /srv/data
echo 'LABEL=data  /srv/data  ext4  defaults,noatime  0  2' | sudo tee -a /etc/fstab
sudo mount -a && df -h /srv/data
```

`df` sollte jetzt rund 1,8 TB unter `/srv/data` zeigen. Durch das `LABEL` wird die SSD auch dann richtig eingehängt, wenn sich ihr Name beim nächsten Start ändert.

## 2b. USB-Platte für das Backup einrichten

Die USB-Platte jetzt einstecken und wie oben suchen (`lsblk`, meist `sda`). **Achtung: Das löscht die Platte.**

```bash
sudo parted -s /dev/sda mklabel gpt mkpart backup ext4 0% 100%
sudo mkfs.ext4 -L backup /dev/sda1
sudo mkdir -p /mnt/backup
echo 'LABEL=backup  /mnt/backup  ext4  defaults,noatime,nofail,x-systemd.device-timeout=10s  0  2' | sudo tee -a /etc/fstab
sudo mount -a && df -h /mnt/backup
```

`nofail` sorgt dafür, dass der NUC auch ohne eingesteckte Platte normal startet. Das Backup-Skript bricht dann mit einer Fehlermeldung ab, statt die System-SSD vollzuschreiben.

## 3. Paket auf den NUC kopieren und starten

Vom PC aus (PowerShell, im Ordner über `homeserver`):

```powershell
scp -r homeserver konsler90@192.168.2.132:/tmp/
```

Auf dem NUC:

```bash
sudo mv /tmp/homeserver /opt/ && sudo chown -R $USER: /opt/homeserver
cd /opt/homeserver
cp .env.example .env && nano .env       # Domain + Claude-API-Schlüssel eintragen
docker compose up -d --build
docker compose logs pocketbase | grep backgammon
```

Erwartet: `1254 Spiele importiert, Stand Koni 18683, Mondel 18399`. Der Import läuft nur einmal (bei leerer Tabelle).

## 4. Admin-Konto und Logins für Koni und Tobi

Die Admin-Oberfläche ist absichtlich nur auf dem NUC selbst erreichbar. Vom PC aus per Tunnel:

```powershell
ssh -L 8090:127.0.0.1:8090 konsler90@192.168.2.132
```

Dann im Browser `http://localhost:8090/_/` öffnen. Beim ersten Mal zeigt `docker compose logs pocketbase` einen Link zum Anlegen des Admin-Kontos.

In der Admin-Oberfläche: **Collections → users → New record** zweimal anlegen (E-Mail, Passwort, Name „Koni“ bzw. „Tobi“).

Selbst-Registrierung ist gesperrt (Migration `1765000002_users_no_signup.js`): Neue Konten entstehen nur hier in der Admin-Oberfläche.

Test im Heimnetz: `http://192.168.2.132` auf dem Handy öffnen und anmelden.

## 5. Domain und Cloudflare Tunnel

Domain: **take-your-tool.com** (bei Cloudflare). In der `.env`: `DOMAIN=take-your-tool.com`.

| Adresse | zeigt |
|---|---|
| `take-your-tool.com` | Startseite (`sites/start`) |
| `backgammon.take-your-tool.com` | Backgammon |
| `http://nuc90` (Heimnetz) | Startseite, Spiele unter `/backgammon/` |

1. **Zuerst die Pforte** (damit nichts ungeschützt online geht): Zero Trust → Access → Applications → Add → Self-hosted. Domains `take-your-tool.com` und `*.take-your-tool.com`. Policy „Allow“, Regel *Emails* mit den erlaubten Adressen. Login per E-Mail-Code (One-time PIN).
2. **Tunnel:** Zero Trust → Networks → Tunnels → Create tunnel (Cloudflared). Den Token (Teil nach `--token`) in `.env` als `CF_TUNNEL_TOKEN` eintragen.
3. Im Tunnel unter **Public Hostname** je Adresse einen Eintrag, Service `HTTP`, URL `caddy:80`: `take-your-tool.com`, `www`, `backgammon`.
4. Tunnel starten:
   ```bash
   docker compose --profile tunnel up -d
   ```

Neues Spiel: Ordner `sites/<spiel>`, Block in `caddy/Caddyfile` (Vorlage steht dort), Kachel in `sites/start/index.html`, Public Hostname `<spiel>` im Tunnel. Die Pforte gilt dank `*.take-your-tool.com` automatisch.

## 6. Sicherung

Zwei Stufen: Der NUC sichert jede Nacht bei sich selbst, der PC holt die Archive ab.

**Stufe 1, auf dem NUC** (`scripts/backup.sh`): schreibt ein Archiv `tyt-backup-<Datum>_<Uhrzeit>.tar.gz` nach `/srv/data/freigabe/backup` (zweite SSD). Inhalt: Datenbank (konsistente Kopie, auch im laufenden Betrieb), hochgeladene Dateien, die `.env`, eine `INFO.txt`. Die letzten 30 Archive bleiben. Der Code liegt bei GitHub und wird nicht mitgesichert.

```bash
sudo /opt/homeserver/scripts/backup.sh          # einmal testen
sudo crontab -e
# Zeile einfügen (jede Nacht um 4:15 Uhr):
# 15 4 * * * /opt/homeserver/scripts/backup.sh >> /var/log/homeserver-backup.log 2>&1
```

Kontrolle: `tail /var/log/homeserver-backup.log`

**Stufe 2, auf dem PC** (`scripts/windows/`): Die geplante Aufgabe „NUC-Backup abholen“ kopiert neue Archive von `\\nuc90\nuc\backup` nach `D:\Backup\nuc90`, täglich um 19 Uhr bzw. beim nächsten Start danach. Sie prüft das neueste Archiv und meldet sich, wenn es älter als 3 Tage ist. Protokoll: `D:\Backup\nuc90\abholen.log`. Einrichten: `scripts\windows\einrichten.ps1` einmal ausführen. Voraussetzung: Die Zugangsdaten für `\\nuc90` sind in Windows gespeichert.

**Wiederherstellen:**

```bash
cd /opt/homeserver && docker compose stop pocketbase
tar -xzf /srv/data/freigabe/backup/tyt-backup-<Datum>.tar.gz -C /tmp
sudo cp /tmp/tyt-backup-<Datum>/pocketbase/data.db data/pb_data/data.db
sudo rm -f data/pb_data/data.db-wal data/pb_data/data.db-shm
docker compose start pocketbase
```

Bei einem ganz neuen NUC: Ubuntu und Docker wie oben, Repo klonen, `env` aus dem Archiv als `.env` ablegen, Datenbank wie oben einspielen, `scripts/update.sh`.

**Noch offen:** eine Kopie außer Haus. NUC und PC stehen im selben Haushalt, das hilft nicht bei Brand oder Diebstahl.

## Updates

```bash
cd /opt/homeserver
docker compose pull && docker compose up -d --build     # Caddy, cloudflared
```

Für PocketBase `PB_VERSION` im `pocketbase/Dockerfile` hochsetzen und neu bauen. Vorher ein Backup machen.

## Fotoerkennung

Läuft über `POST /api/backgammon/analyze` (nur angemeldet). Die Seite verkleinert das Foto auf 1.568 px und schickt es an den NUC, der NUC fragt Claude (Opus 5.5) und rechnet die Augen selbst aus der Punktliste aus. Der API-Schlüssel steht nur in `.env`. Kosten: wenige Cent pro Foto.

Später wird dieser Endpunkt durch das lokale OpenCV-Skript ersetzt. Die Seite muss dafür nicht geändert werden, solange die Antwort dasselbe Format hat: `{loser:"K"|"M", pips, points:[{point,checkers}], note}`.

## Was der Server erzwingt

- Neue Spiele: Zeit, Urheber und die Punkte für Koni/Mondel setzt der Server, nicht das Handy.
- Löschen: nur das zuletzt eingetragene Spiel, nie eines aus der alten App.
- Ändern: nur über die Admin-Oberfläche.

## PC-Verwaltung (privaten PC wecken und herunterfahren)

Seite `pc.take-your-tool.com` (im Heimnetz `http://nuc90/pc/`), keine Kachel auf der Startseite. Zeigt an/aus, „Einschalten“ (Wake-on-LAN) und „Herunterfahren“ mit Rückfrage.

Der Weg ist absichtlich schmal:

- Die Seite fragt PocketBase (`/api/pc/...`). PocketBase lässt nur das Konto aus `PC_OWNER_EMAIL` durch, unabhängig von Cloudflare.
- PocketBase fragt den Schaltdienst `pcctl` (eigener Container im Host-Netz, Port 8791, nur aus dem Docker-Netz und nur mit `PCCTL_TOKEN`). Er kann genau drei Dinge: Port 22 des PCs prüfen, Wecksignal schicken, per SSH „Herunterfahren“ auslösen.
- Am PC läuft der OpenSSH-Server von Windows nur für das Konto `pcaus` (keine Adminrechte), nur mit dem Schlüssel des NUC, nur von `192.168.2.132`, und führt immer nur `shutdown /s /t 20` aus. Keine Shell, keine Dateien, keine Weiterleitung.

Einrichten:

1. NUC: `scripts/pc-einrichten.sh` (legt Schlüssel und Geheimnis an, trägt `PC_*` in die `.env` ein, öffnet Port 8791 nur für Docker), danach `scripts/update.sh`.
2. PC, als Administrator: `scripts\windows\pc-fernsteuerung-einrichten.ps1 -NucKey "<öffentlicher Schlüssel aus Schritt 1>"`.
3. NUC: `scripts/pc-einrichten.sh pc-merken` und den Fingerabdruck mit dem vom PC vergleichen.
4. Im Speedport dem PC eine feste Adresse geben (`192.168.2.92`). Im BIOS des PCs (ASUS): *Advanced → APM Configuration → Power On By PCI-E: Enabled*, *ErP Ready: Disabled*.
5. Cloudflare: im Tunnel den Public Hostname `pc` → `http://caddy:80`, bei Access eine eigene Anwendung für `pc.take-your-tool.com` nur mit Konis Adresse.

Rückbau am PC: `scripts\windows\pc-fernsteuerung-entfernen.ps1`.

## 7. Aktualisieren über GitHub

Der Code liegt im privaten Repo `kvollmer90/take-your-tool`. `.env` und `data/` sind ausgeschlossen und bleiben nur auf dem NUC.

Neuen Stand einspielen (auf dem NUC):

```bash
/opt/homeserver/scripts/update.sh
```

Das holt die Änderungen (`git pull`) und startet die Dienste neu. Auf einen älteren Stand zurück: `git log --oneline`, dann `git checkout <kürzel> -- .` und das Skript erneut starten.
