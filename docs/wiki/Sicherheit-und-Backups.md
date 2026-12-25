# Sicherheit und Backups

## Rate-Limits

Der Server begrenzt Versuche pro Client-IP (im Speicher, feste Zeitfenster). Bei Überschreitung antwortet er mit **HTTP 429** und der Meldung „Zu viele Versuche. Bitte kurz warten.“. IPv6-Adressen werden als /64-Netz gezählt.

| Aktion                                    | Limit                                                 |
| ----------------------------------------- | ----------------------------------------------------- |
| Anmeldung, pro IP und Name                | 10 Versuche pro 15 Minuten                            |
| Anmeldung, pro IP (alle Namen)            | 30 Versuche pro 15 Minuten                            |
| Einrichtung des ersten Kontos (pro IP)    | zählt auf das Anmelde-Limit (10 pro 15 Minuten)       |
| Passwort ändern, Vollsicherung, pro Konto | 10 Versuche pro 15 Minuten                            |
| Einladungs-, Rückkehr- und SL-Links       | 30 Versuche pro Minute                                |
| Anfragen „Ich war schon dabei“            | 10 in 10 Minuten; offen 5 je Adresse, 20 je Abenteuer |
| Uploads und Import                        | 60 pro Minute                                         |
| Eigenes Porträt, pro Teilnehmer           | 10 pro Minute                                         |

Die Limits gelten pro IP. Hinter einem Proxy ist daher die richtige Client-IP wichtig, siehe `TRUST_PROXY` in [Hosting](Hosting.md).

## Sperre nach Fehlversuchen

Es gibt keine dauerhafte Kontosperre, sondern die Rate-Limits oben: Nach 10 falschen Anmeldungen mit demselben Namen von derselben IP wird weiteres Probieren für den Rest des 15-Minuten-Fensters abgelehnt (429, mit Wartezeit). Eine erfolgreiche Anmeldung setzt den Zähler für diese IP+Name zurück. Da zusätzlich pro IP+Name gezählt wird, kann ein Angreifer den Spielleiter nicht für alle aussperren. Passwörter werden mit scrypt gehasht, bei unbekanntem Namen wird trotzdem gerechnet, damit die Antwortzeit nichts verrät.

## Sitzungen

- Spielleiter-Anmeldung: Cookie `vtt_gm`, 60 Tage gültig.
- Spieler: Cookie pro Abenteuer, 365 Tage.
- Weitere Spielleitung: Cookie `vtt_c_<Abenteuer>`, 365 Tage, bis der Besitzer den Zugang entzieht.
- Passwort ändern beendet alle Anmeldungen des Kontos bis auf die eigene, auch an offenen Tischen. Ohne neues Passwort geht das mit **Andere Geräte abmelden**. Zugänge weiterer Spielleitungen bleiben; die entzieht der Besitzer am Tisch. War jemand Fremdes angemeldet, dort nachsehen und auch die Einladungslinks erneuern.
- Passwort vergessen: nur per Befehl auf dem Server, siehe [Fehlersuche](Fehlersuche.md#passwort-vergessen).
- Cookies sind `httpOnly` und werden über HTTPS automatisch `secure`.

## Sicherheits-Header

Im Produktivbetrieb (`NODE_ENV=production`) setzt der Server:

- `Content-Security-Policy`: nur eigene Quellen (`default-src 'self'`), kein Einbetten (`frame-ancestors 'none'`), keine Objekte.
- `Strict-Transport-Security: max-age=31536000`, nur wenn die Anfrage über HTTPS kam.

Immer (auch im Entwicklungsmodus):

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer` (Einladungslinks stehen in der URL und werden nie weitergegeben)
- `Cross-Origin-Opener-Policy: same-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`

## Healthcheck

`GET /api/health` liefert `{"ok":true}`. Der Docker-Container prüft das alle 30 Sekunden (Timeout 5 s, Startzeit 20 s, 3 Fehlversuche bis „unhealthy“). Von Hand testen:

```bash
curl http://localhost:3000/api/health
docker ps
```

In `docker ps` steht in der Spalte STATUS „healthy“ oder „unhealthy“.

## Tägliche Sicherung (SQLite)

- Im Produktivbetrieb **standardmäßig an** (`BACKUP=on`), sonst aus.
- Beim Serverstart und danach stündlich geprüft; pro Tag wird **eine** Datei angelegt: `vtt-JJJJ-MM-TT.sqlite` (Datum in UTC) in `data/backups/` (Docker: `/data/backups/`).
- Die Sicherung ist eine konsistente Kopie (`VACUUM INTO`), auch während der Server läuft.
- Die Dateien enthalten Passwort-Hashes und Zugangs-Tokens; sie sind nur für den Server-Benutzer lesbar (Ordner 0700, Dateien 0600).
- Ein Fehler wird im Server-Log als „Sicherung fehlgeschlagen“ gemeldet.
- Wann zuletzt gesichert wurde und ob der letzte Versuch klappte, steht auf der Übersicht unter **Sicherungen**
  (nur für das zuerst angelegte Konto).
- **Nicht** enthalten: der Ordner `uploads/` (Bilder, Audio). Dafür gibt es die Vollsicherung.

## Vollsicherung im Browser

Auf der Übersicht unter **Sicherungen** auf **Vollsicherung laden** klicken und das eigene Passwort eingeben. Der Browser
lädt `spieltisch-<Zeit>.tar.gz` mit der Datenbank und allen Bildern, Ton und PDF, auch während gespielt wird.

- Nur für das **zuerst angelegte Konto**: Die Datei enthält alle Abenteuer aller Konten.
- Sie enthält auch Passwort-Hashes und die Zugänge der Spieler, aber keine laufenden SL-Anmeldungen. Sicher aufbewahren und
  nicht weitergeben.
- Während des Ladens braucht der Server so viel freien Platz wie die Datenbank. Es läuft immer nur eine Vollsicherung.
- Ein angehaltener Download endet nach 5 Minuten.
- Bricht das Laden ab, einfach neu starten; „zuletzt geladen“ zählt nur vollständige.
- Automatisch und ohne Browser, etwa per cron: `deploy/sichern.sh`, siehe [Hosting → Sicherungen](Hosting.md#sicherungen).
  Beide erzeugen dasselbe Format.

### Vollsicherung zurückspielen

Das geht nur mit einem Befehl auf dem Server, nicht über das Netz. Der Server braucht dieselbe oder eine neuere Version
des Spieltischs als die, von der die Sicherung stammt.

**Ohne Docker**, auch unter Windows, im Projektordner:

1. Spieltisch mit Strg+C beenden.
2. `npm run wiederherstellen -- "Pfad/zu/spieltisch-2026-12-25T120000Z.tar.gz"`
   (Pfad vollständig oder ab dem Projektordner)
3. Spieltisch wieder starten.

**Mit Docker** (`docker-compose.yml` im Projektordner; unter Windows in der Eingabeaufforderung `cmd`, denn PowerShell kennt `<` nicht):

```bash
docker compose stop vtt
docker compose run --rm -T vtt npm run -s wiederherstellen -- - < spieltisch-2026-12-25T120000Z.tar.gz
docker compose up -d
```

**Mit den Vorlagen in `deploy/`**: `sudo ./wiederherstellen.sh <Datei>`, siehe [Hosting → Sicherungen](Hosting.md#sicherungen).

- Läuft der Spieltisch noch oder ist die Datei beschädigt, bricht der Befehl ab und ändert nichts.
- Der bisherige Stand liegt danach im Datenordner unter `vorher-<Zeit>/`. Passt alles, kann der Ordner weg; sonst Inhalt
  zurück in den Datenordner verschieben.
- Benutzt der Server einen eigenen `DATA_DIR`, den Befehl mit demselben Wert starten.
- Alle Spielleitungen melden sich neu an, mit dem Passwort vom Zeitpunkt der Sicherung. Spieler kommen mit ihrem Browser
  wieder an den Tisch, auf einem Server mit anderer Adresse über [„Ich war schon dabei“ oder einen persönlichen Link](Spielleitung.md).

### Sicherung vor dem Umbau

Ändert eine neue Version den Aufbau der Datenbank, kopiert der Server den alten Stand **vorher** nach
`vtt-vor-umbau-<Zeit>.sqlite` in denselben Ordner. Das gilt immer, auch mit `BACKUP=off` und im Entwicklungsmodus
(dann in `<DATA_DIR>/backups`).

- Gelingt die Sicherung nicht (Platte voll, Ordner gesperrt), startet der Server nicht und ändert nichts. Der Grund steht im Log.
- Bricht der Umbau ab, bleibt die Datenbank, wie sie war.
- Die neuesten fünf dieser Dateien bleiben, die Regeln unten gelten für sie nicht.
- Zurück zur alten Version: alten Code einspielen und die Datei wie unten beschrieben wiederherstellen.

### Aufbewahrung

- `BACKUP_KEEP_DAYS` (Standard 7, mindestens 1): so viele neueste Tages-Sicherungen bleiben.
- `BACKUP_KEEP_WEEKS` (Standard 4, 0 erlaubt): zusätzlich so viele neueste **Sonntags**-Sicherungen.
- Ältere Tages-Sicherungen werden automatisch gelöscht. Die neueste Sicherung bleibt immer.

## Tägliche Sicherung zurückspielen

Ohne Docker (Ordner `data/`):

1. Server stoppen (Strg+C).
2. Sicherungsdatei in `data/backups/` aussuchen, z. B. `vtt-2026-12-01.sqlite`.
3. Die aktuelle `vtt.sqlite` zur Sicherheit woanders hin kopieren. Falls vorhanden, auch `vtt.sqlite-wal` und `vtt.sqlite-shm` (die Datenbank nutzt WAL) wegsichern und aus `data/` entfernen, damit sie nicht zur alten Datei gemischt werden.
4. Die Sicherung als `data/vtt.sqlite` zurückkopieren.
5. Server starten und prüfen.

Mit Docker: Vollsicherungen von `deploy/sichern.sh` spielt `deploy/wiederherstellen.sh` zurück
(siehe [Hosting → Sicherungen](Hosting.md#sicherungen)). Eine **tägliche** Sicherung aus `/data/backups/` von Hand
(Volume `spieltisch_vtt-data`, Beispiel Caddy-Variante, im Ordner `deploy/`):

1. Stoppen: `docker compose -f docker-compose.caddy.yml --env-file .env stop vtt`
2. Mit einem Hilfs-Container die Datei zurückkopieren. Bei den Vorlagen in `deploy/` heißt das Volume `spieltisch_vtt-data` (bei `docker-compose.yml` im Hauptordner
   zeigt `docker volume ls` den Namen, er endet auf `vtt-data`). Beispiel:
   ```bash
   docker run --rm -v spieltisch_vtt-data:/data alpine sh -c 'cd /data && cp backups/vtt-2026-12-01.sqlite neu.sqlite && d=vorher-$(date +%s) && mkdir $d && mv vtt.sqlite* $d/ && mv neu.sqlite vtt.sqlite && chown 1000:1000 vtt.sqlite'
   ```
   Der bisherige Stand liegt danach in `/data/vorher-<Zeit>/`. Fehlt die Sicherungsdatei (Tippfehler im Datum), bricht der Befehl ab und
   ändert nichts. Welche es gibt, zeigt `docker run --rm -v spieltisch_vtt-data:/data alpine ls /data/backups`.
   (Der Container-Benutzer `node` hat im Abbild `node:22-bookworm-slim` die ID 1000.)
3. Wieder starten: `docker compose -f docker-compose.caddy.yml --env-file .env start vtt`

Uploads sind in der täglichen Sicherung nicht enthalten, dafür gibt es die [Vollsicherung](#vollsicherung-im-browser). Einzelne Abenteuer lassen sich über „Exportieren“ als ZIP sichern (ohne Spieler und Protokoll; Spieler-Charaktere werden beim Import zu Nichtspielercharakteren).

## Umgebungsvariablen

Exakt aus `apps/server/src/config.ts`:

| Variable            | Standard                                             | Bedeutung                                                                            |
| ------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `NODE_ENV`          | nicht gesetzt                                        | `production` liefert den gebauten Client aus, aktiviert CSP/HSTS und Backup-Standard |
| `PORT`              | `3000`                                               | Port des Servers                                                                     |
| `HOST`              | `127.0.0.1` (bei `NODE_ENV=production`: `0.0.0.0`)   | Adresse, auf der der Server lauscht                                                  |
| `DATA_DIR`          | `data/` im Projektordner                             | Ablage für Datenbank und Dateien                                                     |
| `CLIENT_DIR`        | `apps/client/dist` im Projektordner (nur Produktion) | Ordner mit dem gebauten Client                                                       |
| `TRUST_PROXY`       | `loopback` (Vorlagen in `deploy/`: `uniquelocal`)    | `all`, `off`, `uniquelocal` oder kommagetrennte Adressen/CIDRs                       |
| `BACKUP`            | `on` in Produktion, sonst `off`                      | Tägliche Sicherung (nur der Wert `off` schaltet aus)                                 |
| `BACKUP_DIR`        | `<DATA_DIR>/backups`                                 | Ablage der Sicherungen                                                               |
| `BACKUP_KEEP_DAYS`  | `7` (mindestens 1)                                   | Anzahl täglicher Sicherungen                                                         |
| `BACKUP_KEEP_WEEKS` | `4` (mindestens 0)                                   | Zusätzlich behaltene Sonntags-Sicherungen                                            |

Fest eingebaute Grenzen (nicht per Variable änderbar): Bilder bis 30 MB, Audio und Video bis 60 MB, PDF bis 60 MB, Abenteuer-Import bis 500 MB.

Im Docker-Abbild sind vorgesetzt: `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000`, `DATA_DIR=/data`.

← [Startseite](Home.md)
