#!/usr/bin/env python3
"""Schaltdienst für den privaten PC. Läuft auf dem NUC im Host-Netz und kann genau drei Dinge:
  GET  /status    -> ist der PC an? (Verbindungsversuch auf den SSH-Port, sonst nichts)
  POST /wake      -> Wecksignal (Wake-on-LAN) ins Heimnetz schicken
  POST /shutdown  -> den einen festen Befehl "Herunterfahren" am PC auslösen

Angesprochen wird er nur von PocketBase (pb_hooks/pc_lib.js), das vorher prüft, wer anfragt.
Schutz hier: nur Anfragen aus dem Docker-Netz oder vom NUC selbst, und nur mit dem Geheimnis
PCCTL_TOKEN aus der .env. Der SSH-Schlüssel ist am PC fest auf "shutdown" beschränkt
(siehe scripts/windows/pc-fernsteuerung-einrichten.ps1), eine Shell gibt es damit nicht.
"""
import hmac
import ipaddress
import json
import os
import re
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN = os.environ.get("PCCTL_TOKEN", "").strip()
MAC = re.sub(r"[^0-9a-fA-F]", "", os.environ.get("PC_MAC", ""))
PC_IP = os.environ.get("PC_IP", "").strip()
BROADCAST = os.environ.get("PC_BROADCAST", "192.168.2.255").strip()
SSH_USER = os.environ.get("PC_SSH_USER", "pcaus").strip()
PORT = int(os.environ.get("PCCTL_PORT", "8791"))
KEY = "/keys/id_ed25519"
KNOWN_HOSTS = "/keys/known_hosts"

ALLOWED = [ipaddress.ip_network("127.0.0.0/8"), ipaddress.ip_network("172.16.0.0/12")]
LOCK = threading.Lock()
last_action = 0.0
last_wake = 0.0  # wann zuletzt geweckt wurde (für "nur nach dem Wecken" am PC)


def configured():
    return len(TOKEN) >= 24 and len(MAC) == 12 and bool(PC_IP)


def pc_on():
    try:
        with socket.create_connection((PC_IP, 22), timeout=1.5):
            return True
    except OSError:
        return False


def wake():
    packet = b"\xff" * 6 + bytes.fromhex(MAC) * 16
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        for _ in range(3):
            for target in (BROADCAST, "255.255.255.255"):
                try:
                    s.sendto(packet, (target, 9))
                except OSError:
                    pass
            time.sleep(0.2)


def shutdown():
    # Kein Befehl in der Zeile: Was läuft, legt allein der PC fest (ForceCommand + command= am Schlüssel).
    cmd = ["ssh", "-F", "/dev/null", "-T", "-i", KEY,
           "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes",
           "-o", "StrictHostKeyChecking=yes", "-o", "UserKnownHostsFile=" + KNOWN_HOSTS,
           "-o", "ConnectTimeout=5", f"{SSH_USER}@{PC_IP}"]
    try:
        r = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, timeout=25)
    except subprocess.TimeoutExpired:
        return False, "Zeitüberschreitung"
    if r.returncode == 0:
        return True, ""
    err = (r.stderr or b"").decode("utf-8", "replace").strip().splitlines()
    print("shutdown fehlgeschlagen:", err[-1] if err else r.returncode, flush=True)
    return False, "Der PC hat den Befehl nicht angenommen"


class Handler(BaseHTTPRequestHandler):
    server_version = "pcctl"

    def log_message(self, fmt, *args):
        print(self.address_string(), fmt % args, flush=True)

    def reply(self, code, data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        try:
            src = ipaddress.ip_address(self.client_address[0])
        except ValueError:
            return False
        if not any(src in net for net in ALLOWED):
            self.reply(403, {"error": "forbidden"})
            return False
        if not configured():
            self.reply(503, {"error": "nicht eingerichtet"})
            return False
        if not hmac.compare_digest(self.headers.get("X-Token", ""), TOKEN):
            self.reply(403, {"error": "forbidden"})
            return False
        return True

    def do_GET(self):
        if not self.allowed():
            return
        if self.path == "/status":
            ago = int(time.time() - last_wake) if last_wake else None
            return self.reply(200, {"on": pc_on(), "woke_ago": ago})
        self.reply(404, {"error": "unbekannt"})

    def do_POST(self):
        global last_action, last_wake
        if not self.allowed():
            return
        if self.path not in ("/wake", "/shutdown"):
            return self.reply(404, {"error": "unbekannt"})
        with LOCK:
            if time.time() - last_action < 3:
                return self.reply(429, {"error": "zu schnell hintereinander"})
            last_action = time.time()
            if self.path == "/wake":
                wake()
                last_wake = time.time()
                return self.reply(200, {"ok": True})
            ok, msg = shutdown()
            return self.reply(200 if ok else 502, {"ok": ok, "error": msg})


if __name__ == "__main__":
    if not configured():
        print("pcctl: noch nicht eingerichtet (PCCTL_TOKEN, PC_MAC, PC_IP in der .env) - antwortet mit 503", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
