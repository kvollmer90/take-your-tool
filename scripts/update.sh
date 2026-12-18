#!/usr/bin/env bash
# Holt den neuesten Stand von GitHub und startet die Dienste damit neu.
# Aufruf auf dem NUC:  /opt/homeserver/scripts/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."

git pull --ff-only

# Profil "tunnel" nur, wenn ein Tunnel-Token eingetragen ist
PROFILE=()
if grep -q '^CF_TUNNEL_TOKEN=.\+' .env 2>/dev/null; then PROFILE=(--profile tunnel); fi

docker compose "${PROFILE[@]}" up -d --build
# Caddy und PocketBase lesen geänderte Einstellungen und Migrationen erst beim Neustart
docker compose restart caddy pocketbase

echo
git log -1 --format="Stand: %h vom %cd – %s" --date=format:"%d.%m.%Y %H:%M"
