#!/usr/bin/env bash
# PC-Verwaltung: einmalige Einrichtung auf dem NUC.
#   /opt/homeserver/scripts/pc-einrichten.sh            Schlüssel, Geheimnis, .env-Einträge, Firewall
#   /opt/homeserver/scripts/pc-einrichten.sh pc-merken  den PC als bekannt eintragen (wenn er an und eingerichtet ist)
# Der private Schlüssel und das Geheimnis bleiben auf dem NUC (data/ und .env, beides nicht im Repo).
set -euo pipefail
cd "$(dirname "$0")/.."
KEYS=data/pcctl
ENV=.env

get() { grep -m1 "^$1=" "$ENV" 2>/dev/null | cut -d= -f2- || true; }
put() { if grep -q "^$1=" "$ENV"; then sed -i "s|^$1=.*|$1=$2|" "$ENV"; else printf '%s=%s\n' "$1" "$2" >> "$ENV"; fi; }

if [ "${1:-}" = "pc-merken" ]; then
  ip=$(get PC_IP)
  [ -n "$ip" ] || { echo "PC_IP fehlt in der .env"; exit 1; }
  ssh-keyscan -T 5 -t ed25519 "$ip" 2>/dev/null > "$KEYS/known_hosts.neu"
  [ -s "$KEYS/known_hosts.neu" ] || { rm -f "$KEYS/known_hosts.neu"; echo "Der PC antwortet nicht auf $ip Port 22."; exit 1; }
  mv "$KEYS/known_hosts.neu" "$KEYS/known_hosts"
  echo "Fingerabdruck des PCs (muss zu der Zeile passen, die das Skript am PC gezeigt hat):"
  ssh-keygen -lf "$KEYS/known_hosts"
  exit 0
fi

# data/ gehört root (Docker hat es angelegt), der Schlüsselordner gehört dem eigenen Benutzer
sudo install -d -o "$(id -u)" -g "$(id -g)" -m 700 "$KEYS"
[ -f "$KEYS/id_ed25519" ] || ssh-keygen -q -t ed25519 -N "" -C nuc90-pcaus -f "$KEYS/id_ed25519"
chmod 600 "$KEYS/id_ed25519"
touch "$KEYS/known_hosts"

[ -n "$(get PCCTL_TOKEN)" ] || put PCCTL_TOKEN "$(openssl rand -hex 24)"
[ -n "$(get PC_MAC)" ] || put PC_MAC "${PC_MAC:-C8:7F:54:67:72:E1}"
[ -n "$(get PC_IP)" ] || put PC_IP "${PC_IP:-192.168.2.92}"
if [ -z "$(get PC_OWNER_EMAIL)" ]; then
  read -r -p "E-Mail-Adresse deines Kontos auf den Seiten (nur dieses Konto darf den PC schalten): " mail
  put PC_OWNER_EMAIL "$mail"
fi

# PocketBase (im Docker-Netz) muss den Schaltdienst auf dem NUC erreichen, sonst niemand
if command -v ufw >/dev/null && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow from 172.16.0.0/12 to any port 8791 proto tcp comment 'pcctl nur aus Docker' >/dev/null
  echo "Firewall: Port 8791 nur aus dem Docker-Netz."
fi

echo
echo "Öffentlicher Schlüssel für den PC (kein Geheimnis):"
cat "$KEYS/id_ed25519.pub"
