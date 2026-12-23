#!/usr/bin/env bash
# Schaut bei GitHub nach und spielt nur dann ein Update ein, wenn dort
# wirklich ein neuer Stand liegt. Gedacht für den Zeitplan (cron) auf dem NUC:
#   */5 * * * * /opt/homeserver/scripts/auto-update.sh
# Ohne neuen Stand passiert nichts, die Dienste laufen ungestört weiter.
set -euo pipefail
cd "$(dirname "$0")/.."

LOG="${AUTO_UPDATE_LOG:-$HOME/homeserver-auto-update.log}"

# Nie zwei Läufe gleichzeitig
exec 9>/tmp/homeserver-auto-update.lock
flock -n 9 || exit 0

git fetch --quiet origin main

LOKAL=$(git rev-parse HEAD)
GITHUB=$(git rev-parse origin/main)
[ "$LOKAL" = "$GITHUB" ] && exit 0

# Nur einspielen, wenn GitHub einfach weiter ist (kein Durcheinander auf dem NUC)
if ! git merge-base --is-ancestor "$LOKAL" "$GITHUB"; then
  echo "$(date '+%d.%m.%Y %H:%M') ABBRUCH: Stand auf dem NUC weicht von GitHub ab, bitte von Hand prüfen." >> "$LOG"
  exit 1
fi

{
  echo "$(date '+%d.%m.%Y %H:%M') Neuer Stand gefunden: ${LOKAL:0:7} -> ${GITHUB:0:7}"
  if ./scripts/update.sh; then
    echo "$(date '+%d.%m.%Y %H:%M') Update fertig."
  else
    echo "$(date '+%d.%m.%Y %H:%M') FEHLER beim Update."
  fi
  echo
} >> "$LOG" 2>&1
