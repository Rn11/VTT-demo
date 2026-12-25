# Hosting (Server im Internet)

So machst du den Spieltisch für deine Runde über das Internet erreichbar, mit HTTPS. Die Vorlagen liegen im Ordner `deploy/`.

## Voraussetzungen

- Ein Server (VPS oder Heimserver) mit **Docker** und Docker Compose.
- Eine **Domain**, deren DNS-Eintrag (A bzw. AAAA) auf die IP des Servers zeigt.
- Offene Ports: **80 und 443** (bei Caddy auch **443/UDP**). Bei Heimservern ggf. im Router weiterleiten. Der Spieltisch selbst nutzt intern Port 3000, den du bei Variante A und B nicht nach außen öffnen musst.

## Schnellstart (frischer Linux-Server, Caddy)

Beispiel Debian/Ubuntu, als Benutzer mit `sudo`. Vorher DNS-Eintrag der Domain auf den Server setzen.

```bash
curl -fsSL https://get.docker.com | sudo sh        # Docker + Compose
git clone https://github.com/Rn11/VTT-demo.git spieltisch
cd spieltisch/deploy
cp .env.example .env
nano .env                                          # DOMAIN und ACME_EMAIL eintragen
sudo docker compose -f docker-compose.caddy.yml --env-file .env up -d --build
```

Danach `https://<DOMAIN>` öffnen und **sofort** das Spielleiter-Konto anlegen (siehe unten). Fertig. Details zu
jedem Schritt folgen.

## Vorbereitung (für beide Varianten)

1. Code auf den Server holen (z. B. ZIP entpacken).
2. Einstellungen anlegen:
   ```bash
   cp deploy/.env.example deploy/.env
   ```
3. `deploy/.env` bearbeiten:
   - `DOMAIN` – deine Domain (Beispiel in der Vorlage: `vtt.example.org`)
   - `ACME_EMAIL` – E-Mail für Let's Encrypt (Ablaufwarnungen)
   - `BACKUP_KEEP_DAYS` (Vorlage: `7`) und `BACKUP_KEEP_WEEKS` (Vorlage: `4`) – Aufbewahrung der Sicherungen
   - `COMPOSE_DATEI` – welche Vorlage `sichern.sh`/`wiederherstellen.sh` ansprechen (Vorlage: Caddy)

## Variante A: Caddy (am einfachsten)

Caddy besorgt und erneuert das Zertifikat selbstständig.

1. Starten:
   ```bash
   cd deploy
   docker compose -f docker-compose.caddy.yml --env-file .env up -d --build
   ```
2. Beim ersten Mal dauert der Bau einige Minuten.
3. `https://<DOMAIN>` im Browser öffnen.

Was die Vorlage tut:

- Der Spieltisch veröffentlicht keinen Port, nur Caddy spricht mit ihm (`vtt:3000`).
- Caddy lauscht auf 80, 443 und 443/UDP.
- Uploads bis **500 MB** sind erlaubt (Abenteuer-Import).
- Komprimierung (`zstd`, `gzip`) ist an.
- Die Besucher-IP wird für das Rate-Limit an den Spieltisch weitergegeben (siehe Cloudflare unten).
- Caddy startet erst, wenn der Spieltisch „healthy“ meldet (Healthcheck `/api/health` aus dem `Dockerfile`).
- Zertifikate und Daten liegen in festen Docker-Volumes: `spieltisch_vtt-data` (Datenbank, Uploads, tägliche
  Sicherungen), `spieltisch_caddy-data` und `spieltisch_caddy-config` (Zertifikate). Der Projektname `spieltisch`
  steht in der Compose-Datei, die Namen hängen also nicht vom Ordner ab.
- Logs werden rotiert (je Container höchstens 3 × 10 MB).

## Variante B: nginx auf dem Server

Hier läuft nginx direkt auf dem Server, der Spieltisch nur auf `127.0.0.1:3000`.

1. Spieltisch starten:
   ```bash
   cd deploy
   docker compose -f docker-compose.nginx.yml --env-file .env up -d --build
   ```
2. `deploy/nginx/vtt.conf` nach `/etc/nginx/sites-available/` kopieren und **alle Vorkommen von `vtt.example.org` durch deine Domain ersetzen** (auch in den Zertifikatspfaden).
3. Zertifikat besorgen, z. B. mit certbot (Beispiel aus der Vorlage): `certbot --nginx -d vtt.example.org`
4. Datei nach `sites-enabled` verlinken, dann prüfen und neu laden:
   ```bash
   nginx -t && systemctl reload nginx
   ```

Was die Vorlage tut:

- Port 80 leitet auf HTTPS um.
- `client_max_body_size 500m` (Abenteuer-Import).
- WebSocket-Weiterleitung (`Upgrade`/`Connection`) und `proxy_read_timeout 1h`, damit die Verbindung am Tisch nicht abreißt.
- `X-Forwarded-For` wird mit der echten Adresse **überschrieben** (nicht angehängt), weil der Spieltisch diesem Header vertraut.

## Cloudflare davor (optional)

1. In Cloudflare den **Proxy-Modus** (orange Wolke) für den Eintrag einschalten.
2. SSL/TLS-Modus auf **„Full (strict)“** stellen. Dafür braucht der Server ein gültiges Zertifikat (Caddy bzw. certbot liefern es).
3. **Echte Besucher-IP:** Sonst teilen sich alle Besucher ein Rate-Limit.
   - Caddy: schon in `deploy/caddy/Caddyfile` erledigt (übernimmt `CF-Connecting-IP` von den Cloudflare-Adressen).
   - nginx: `deploy/nginx/cloudflare-realip.conf` nach `/etc/nginx/snippets/` kopieren und in `vtt.conf` die Zeile `include /etc/nginx/snippets/cloudflare-realip.conf;` einkommentieren. Die Adressliste aktuell halten: <https://www.cloudflare.com/ips/>.
4. WebSockets laufen über Cloudflare ohne Zusatzeinstellung.

## TRUST_PROXY

Der Spieltisch glaubt dem Header `X-Forwarded-For` ohne Einstellung nur einem Proxy auf demselben Rechner (localhost). Beide Vorlagen setzen `TRUST_PROXY=uniquelocal`, damit auch der Proxy im Docker-Netz zählt. Mögliche Werte:

| Wert                      | Bedeutung                                                     |
| ------------------------- | ------------------------------------------------------------- |
| (nicht gesetzt)           | nur `loopback` (Proxy auf demselben Rechner)                  |
| `uniquelocal`             | Proxys aus privaten Netzen, z. B. Docker (so in den Vorlagen) |
| `all`                     | jedem Proxy vertrauen                                         |
| `off`                     | keinem vertrauen                                              |
| `10.0.0.5,192.168.0.0/16` | kommagetrennte Adressen oder CIDR-Bereiche                    |

Die Client-IP bestimmt das Rate-Limit (siehe [Sicherheit und Backups](Sicherheit-und-Backups.md)). Falsche Einstellung heißt: alle teilen sich ein Limit oder die IP lässt sich fälschen.

## Erstes Spielleiter-Konto SOFORT anlegen

Beim ersten Aufruf fragt der Spieltisch nach dem Konto (Name, Passwort mit mindestens 8 Zeichen). **Wer zuerst kommt, wird Spielleitung.** Sobald ein Konto existiert, ist die Einrichtung abgeschlossen. Öffne also direkt nach dem Start `https://<DOMAIN>` und lege das Konto an, bevor du den Link weitergibst.

## Sicherungen

Drei Wege:

1. **Automatisch, täglich:** Der Spieltisch kopiert die Datenbank einmal am Tag nach `/data/backups/` im Volume
   (Details: [Sicherheit und Backups](Sicherheit-und-Backups.md)). Uploads sind dort **nicht** enthalten, und das
   Volume liegt auf demselben Server.
2. **Vollsicherung mit `deploy/sichern.sh`:** frische Datenbank-Kopie plus alle Uploads als ein Archiv, im
   laufenden Betrieb:

   ```bash
   cd deploy
   sudo ./sichern.sh                    # legt sicherungen/spieltisch-<Zeit>.tar.gz an
   sudo ./sichern.sh /mnt/usb/spieltisch # anderer Zielordner
   ```

   Täglich per cron (z. B. 4:30 Uhr), mit `sudo crontab -e`:

   ```
   30 4 * * * /pfad/zu/spieltisch/deploy/sichern.sh >> /var/log/spieltisch-sicherung.log 2>&1
   ```

   Alte Archive räumt das Skript nicht weg, z. B. zusätzlich:
   `find /pfad/zu/spieltisch/deploy/sicherungen -name '*.tar.gz' -mtime +30 -delete`.

3. **Im Browser:** auf der Übersicht **Vollsicherung laden**, gleiches Format wie `sichern.sh`
   ([Anleitung](Sicherheit-und-Backups.md#vollsicherung-im-browser)).

**Wichtig:** Archive enthalten Passwort-Hashes und Zugangs-Tokens (Datei ist nur für den Besitzer lesbar). Kopiere sie
regelmäßig auf einen **anderen** Rechner (z. B. `scp`, `rsync`, Cloud-Speicher mit Verschlüsselung). Eine Sicherung
nur auf dem Server hilft nicht, wenn der Server ausfällt.

Zurückspielen:

```bash
cd deploy
sudo ./wiederherstellen.sh sicherungen/spieltisch-2026-12-03T043000Z.tar.gz
```

Das Skript fragt nach, stoppt den Spieltisch, ersetzt Datenbank und Uploads und startet wieder. Der vorherige Stand
bleibt im Volume unter `vorher-<Zeit>/` liegen und braucht Platz, bis du ihn löschst. Alle Spielleitungen melden sich neu an.
Ohne Nachfrage (Skripte): `ZUSTIMMEN=ja ./wiederherstellen.sh …`.

## Updates einspielen

Aus dem Ordner `deploy/` (je nach Variante):

1. Vorher sichern: `sudo ./sichern.sh`.
2. Neuen Code holen: `git pull` (oder Dateien ersetzen).
3. Neu bauen und starten:
   ```bash
   docker compose -f docker-compose.caddy.yml --env-file .env up -d --build
   ```
   (bzw. `docker-compose.nginx.yml`)
4. Deine Daten liegen im Volume `spieltisch_vtt-data` und bleiben erhalten. Braucht die neue Version einen Umbau der Datenbank, macht der Server ihn beim Start selbst und legt vorher eine Sicherung an ([Sicherung vor dem Umbau](Sicherheit-und-Backups.md#sicherung-vor-dem-umbau)).
5. Prüfen: Auf der Übersicht steht unten die neue Versionsnummer, ein Klick darauf zeigt die Änderungsliste.

Altes Abbild aufräumen (optional): `docker image prune`.

## Zustand prüfen

```bash
docker compose -f docker-compose.caddy.yml --env-file .env ps     # STATUS „healthy“
docker compose -f docker-compose.caddy.yml --env-file .env logs -f vtt
curl https://<DOMAIN>/api/health                                  # {"ok":true}
```

## Lizenz

Der Spieltisch steht unter der MIT-Lizenz (`LICENSE`). Wer ihn öffentlich betreibt oder weitergibt, behält
`LICENSE` und `NOTICE` bei (beide liegen auch im Docker-Abbild unter `/app`). `NOTICE` enthält die Pflichtnennung für
die SRD 5.1 und 5.2.1 (CC BY 4.0) und die Lizenzen der mitgelieferten Pakete und Schriften.

## Hinweis zu Domain und Ports

- Ohne Domain gibt es mit diesen Vorlagen kein automatisches HTTPS: `DOMAIN` und `ACME_EMAIL` sind bei Caddy Pflicht (Compose bricht sonst mit Hinweis ab).
- Für das Zertifikat muss Port 80 (bzw. 443) aus dem Internet erreichbar sein.
- Cookies werden über HTTPS automatisch als `secure` gesetzt, Browser-Zugang per HTTPS ist daher der vorgesehene Weg.

← [Startseite](Home.md)
