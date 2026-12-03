#!/bin/sh
# Spielt eine Vollsicherung von sichern.sh zurück (Datenbank + Uploads).
# Aufruf im Ordner deploy/:  ./wiederherstellen.sh sicherungen/spieltisch-….tar.gz
# Der bisherige Stand bleibt im Volume als vtt-vorher.sqlite und uploads-vorher/ liegen.
set -eu
if [ $# -ne 1 ] || [ ! -f "$1" ]; then
  echo "Aufruf: $0 <archiv.tar.gz>" >&2
  exit 1
fi
archiv=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "$(dirname "$0")"
datei=$(sed -n 's/^COMPOSE_DATEI=//p' .env 2>/dev/null | tail -n 1)
datei=${datei:-docker-compose.caddy.yml}
dc() { docker compose -f "$datei" --env-file .env "$@"; }

if [ "${ZUSTIMMEN:-}" != "ja" ]; then
  printf 'Ersetzt Datenbank und Uploads durch %s. Weiter? [j/N] ' "$archiv"
  read -r antwort
  [ "$antwort" = "j" ] || { echo "Abgebrochen."; exit 1; }
fi

dc stop vtt
dc run --rm --no-deps -T vtt sh -c '
set -e
cd /data
rm -rf wiederherstellung && mkdir wiederherstellung
tar -xzf - -C wiederherstellung
test -f wiederherstellung/sicherung.sqlite || { echo "Archiv ohne sicherung.sqlite" >&2; exit 1; }
rm -rf uploads-vorher vtt.sqlite-wal vtt.sqlite-shm
if [ -f vtt.sqlite ]; then mv vtt.sqlite vtt-vorher.sqlite; fi
if [ -d uploads ]; then mv uploads uploads-vorher; fi
mv wiederherstellung/sicherung.sqlite vtt.sqlite
if [ -d wiederherstellung/uploads ]; then mv wiederherstellung/uploads uploads; else mkdir uploads; fi
rm -rf wiederherstellung
' < "$archiv"
dc up -d
echo "Wiederhergestellt. Alter Stand: vtt-vorher.sqlite und uploads-vorher/ im Volume."
