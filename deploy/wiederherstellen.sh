#!/bin/sh
# Spielt eine Vollsicherung von sichern.sh zurück (Datenbank + Uploads).
# Aufruf im Ordner deploy/:  ./wiederherstellen.sh sicherungen/spieltisch-….tar.gz
# Der bisherige Stand bleibt im Volume unter vorher-<Zeit>/ liegen.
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
# Der Befehl prüft erst alles und ändert bei einem Fehler nichts; dann startet der alte Stand wieder.
ergebnis=0
dc run --rm --no-deps -T vtt npm run -s wiederherstellen -- - < "$archiv" || ergebnis=1
dc up -d
exit "$ergebnis"
