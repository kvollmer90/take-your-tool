#!/usr/bin/env bash
# Nächtliche Sicherung auf die USB-Platte (/mnt/backup). Per cron als root:
#   15 4 * * * /opt/homeserver/scripts/backup.sh >> /var/log/homeserver-backup.log 2>&1
#
# Ergebnis: /mnt/backup/snapshots/<Datum>/{pocketbase,homeserver,data}
# Unveränderte Dateien werden per Hardlink mit dem vorigen Stand geteilt, deshalb kosten
# viele Stände kaum zusätzlichen Platz. Die letzten KEEP Stände bleiben erhalten.
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${BACKUP_DIR:-/mnt/backup}"
DATA="${DATA_DIR:-/srv/data}"
KEEP="${KEEP:-30}"
PB="$HERE/data/pb_data"

log() { echo "$(date '+%F %T') $*"; }

# Ohne eingehängte USB-Platte abbrechen, sonst würde die System-SSD vollgeschrieben
if ! mountpoint -q "$DEST"; then
  log "FEHLER: $DEST ist nicht eingehängt. Ist die USB-Platte eingesteckt?" >&2
  exit 1
fi

mkdir -p "$DEST/snapshots"
LAST="$(find "$DEST/snapshots" -mindepth 1 -maxdepth 1 -type d -not -name '*.unvollstaendig' | sort | tail -n 1)"
SNAP="$DEST/snapshots/$(date +%F_%H%M)"
TMP="$SNAP.unvollstaendig"
rm -rf "$TMP"
mkdir -p "$TMP/pocketbase"
log "Starte Backup nach $SNAP"

link() { [ -n "$LAST" ] && [ -d "$LAST/$1" ] && echo "--link-dest=$LAST/$1" || true; }

# 1. PocketBase: Datenbank konsistent kopieren (geht auch im laufenden Betrieb), dazu die übrigen Dateien
sqlite3 "$PB/data.db" ".backup '$TMP/pocketbase/data.db'"
rsync -a $(link pocketbase/files) \
  --exclude='*.db' --exclude='*.db-wal' --exclude='*.db-shm' --exclude='*.db-journal' \
  "$PB/" "$TMP/pocketbase/files/"

# 2. Konfiguration (inkl. .env), ohne die Datenbank-Ordner
rsync -a $(link homeserver) --exclude='/data/' "$HERE/" "$TMP/homeserver/"

# 3. Daten-SSD
if mountpoint -q "$DATA"; then
  rsync -a $(link data) "$DATA/" "$TMP/data/"
else
  log "WARNUNG: $DATA ist nicht eingehängt, Daten-SSD übersprungen" >&2
fi

# Erst wenn alles geklappt hat, gilt der Stand als fertig
mv "$TMP" "$SNAP"

# Alte Stände aufräumen
find "$DEST/snapshots" -mindepth 1 -maxdepth 1 -type d -not -name '*.unvollstaendig' | sort | head -n "-$KEEP" | xargs -r rm -rf --

log "Fertig: $(du -sh "$SNAP" | cut -f1) in diesem Stand, $(df -h --output=avail "$DEST" | tail -n 1 | tr -d ' ') frei auf der Platte"
