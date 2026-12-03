#!/bin/sh
# Vollsicherung im laufenden Betrieb: frische Kopie der Datenbank + alle Uploads als .tar.gz.
# Aufruf im Ordner deploy/:  ./sichern.sh [Zielordner]   (Standard: ./sicherungen)
# Das Archiv enthält Passwort-Hashes und Zugangs-Tokens: nur für dich lesbar ablegen und
# zusätzlich auf einen anderen Rechner kopieren.
set -eu
cd "$(dirname "$0")"
datei=$(sed -n 's/^COMPOSE_DATEI=//p' .env 2>/dev/null | tail -n 1)
datei=${datei:-docker-compose.caddy.yml}
dc() { docker compose -f "$datei" --env-file .env "$@"; }

ziel=${1:-sicherungen}
umask 077
mkdir -p "$ziel"
archiv="$ziel/spieltisch-$(date -u +%Y-%m-%dT%H%M%SZ).tar.gz"
aufraeumen() { rm -f "$archiv.tmp"; dc exec -T vtt rm -f /data/sicherung.sqlite || true; }
trap aufraeumen EXIT

# VACUUM INTO schreibt eine konsistente Kopie, auch während gespielt wird.
dc exec -T vtt node -e "
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
fs.rmSync('/data/sicherung.sqlite', { force: true });
const db = new DatabaseSync('/data/vtt.sqlite');
db.exec('PRAGMA busy_timeout = 10000');
db.exec(\"VACUUM INTO '/data/sicherung.sqlite'\");
db.close();"
dc exec -T vtt tar -czf - -C /data sicherung.sqlite uploads > "$archiv.tmp"
mv "$archiv.tmp" "$archiv"
echo "Sicherung: $archiv"
