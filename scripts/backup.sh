#!/usr/bin/env bash
# Nächtliche Sicherung der Server-Daten als ein Archiv pro Lauf. Per cron als root:
#   15 4 * * * /opt/homeserver/scripts/backup.sh >> /var/log/homeserver-backup.log 2>&1
#
# Ziel: /srv/data/freigabe/backup (zweite SSD, über das Netzlaufwerk \\nuc90\nuc\backup sichtbar).
# Von dort holt der PC die Archive ab (scripts/windows/backup-abholen.ps1).
#
# Inhalt eines Archivs tyt-backup-<Datum>_<Uhrzeit>.tar.gz:
#   pocketbase/data.db      Datenbank: Spielstände, Konten (konsistente Kopie, auch im laufenden Betrieb)
#   pocketbase/storage/     hochgeladene Dateien, falls vorhanden
#   env                     die .env (Tunnel-Token, API-Schlüssel)
#   INFO.txt                Zeitpunkt, Code-Stand, Anzahl Spiele
# Der Code selbst liegt bei GitHub und wird nicht mitgesichert.
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
DATA="${DATA_DIR:-/srv/data}"
DEST="${BACKUP_DIR:-$DATA/freigabe/backup}"
KEEP="${KEEP:-30}"
OWNER="${BACKUP_OWNER:-konsler90}"
PB="$HERE/data/pb_data"

log() { echo "$(date '+%F %T') $*"; }

# Ohne eingehängte Daten-SSD abbrechen, sonst würde die System-SSD vollgeschrieben
if [ -z "${BACKUP_DIR:-}" ] && ! mountpoint -q "$DATA"; then
  log "FEHLER: $DATA ist nicht eingehängt." >&2
  exit 1
fi
if [ ! -f "$PB/data.db" ]; then
  log "FEHLER: Datenbank $PB/data.db nicht gefunden." >&2
  exit 1
fi

mkdir -p "$DEST"
rm -f "$DEST"/*.tar.gz.teil          # Reste eines abgebrochenen Laufs
NAME="tyt-backup-$(date +%F_%H%M)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/$NAME/pocketbase"
log "Starte Backup $NAME"

# 1. Datenbank konsistent kopieren und prüfen
sqlite3 "$PB/data.db" ".backup '$WORK/$NAME/pocketbase/data.db'"
CHECK="$(sqlite3 "$WORK/$NAME/pocketbase/data.db" 'PRAGMA integrity_check;')"
if [ "$CHECK" != "ok" ]; then
  log "FEHLER: Kopie der Datenbank ist beschädigt: $CHECK" >&2
  exit 1
fi
GAMES="$(sqlite3 "$WORK/$NAME/pocketbase/data.db" 'SELECT count(*) FROM games;' 2>/dev/null || echo '?')"

# 2. Hochgeladene Dateien und Einstellungen
if [ -d "$PB/storage" ]; then cp -a "$PB/storage" "$WORK/$NAME/pocketbase/storage"; fi
if [ -f "$HERE/.env" ]; then cp "$HERE/.env" "$WORK/$NAME/env"; fi
{
  echo "Backup:  $NAME"
  echo "Server:  $(hostname)"
  echo "Code:    $(git -C "$HERE" log -1 --format='%h %s' 2>/dev/null || echo unbekannt)"
  echo "Spiele:  $GAMES"
} > "$WORK/$NAME/INFO.txt"

# 3. Archiv schreiben. Erst wenn es vollständig und lesbar ist, bekommt es den endgültigen Namen
tar -czf "$DEST/$NAME.tar.gz.teil" -C "$WORK" "$NAME"
tar -tzf "$DEST/$NAME.tar.gz.teil" > /dev/null
chmod 600 "$DEST/$NAME.tar.gz.teil"
chown "$OWNER": "$DEST" "$DEST/$NAME.tar.gz.teil" 2>/dev/null || true
mv "$DEST/$NAME.tar.gz.teil" "$DEST/$NAME.tar.gz"

# 4. Alte Archive aufräumen, die neuesten KEEP bleiben
find "$DEST" -maxdepth 1 -type f -name 'tyt-backup-*.tar.gz' | sort | head -n "-$KEEP" | xargs -r rm -f --

log "Fertig: $NAME.tar.gz, $(du -h "$DEST/$NAME.tar.gz" | cut -f1), $GAMES Spiele, $(find "$DEST" -maxdepth 1 -name 'tyt-backup-*.tar.gz' | wc -l) Archive vorhanden"
