# Hosting (Server im Internet)

So machst du den Spieltisch für deine Runde über das Internet erreichbar, mit HTTPS. Die Vorlagen liegen im Ordner `deploy/`.

## Voraussetzungen

- Ein Server (VPS oder Heimserver) mit **Docker** und Docker Compose.
- Eine **Domain**, deren DNS-Eintrag (A bzw. AAAA) auf die IP des Servers zeigt.
- Offene Ports: **80 und 443** (bei Caddy auch **443/UDP**). Bei Heimservern ggf. im Router weiterleiten. Der Spieltisch selbst nutzt intern Port 3000, den du bei Variante A und B nicht nach außen öffnen musst.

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
- Zertifikate und Daten liegen in den Docker-Volumes `caddy-data`, `caddy-config` und `vtt-data`.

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

Der Spieltisch glaubt dem Header `X-Forwarded-For` nur von Proxys aus privaten Netzen (localhost, Docker). Das ist der Standard und passt zu beiden Varianten. Mit der Variable `TRUST_PROXY` änderst du das:

| Wert                      | Bedeutung                                                          |
| ------------------------- | ------------------------------------------------------------------ |
| (nicht gesetzt)           | nur `loopback`, `linklocal`, `uniquelocal` (private Netze, Docker) |
| `all`                     | jedem Proxy vertrauen                                              |
| `off`                     | keinem vertrauen                                                   |
| `10.0.0.5,192.168.0.0/16` | kommagetrennte Adressen oder CIDR-Bereiche                         |

Die Client-IP bestimmt das Rate-Limit (siehe [Sicherheit und Backups](Sicherheit-und-Backups.md)). Falsche Einstellung heißt: alle teilen sich ein Limit oder die IP lässt sich fälschen.

## Erstes Spielleiter-Konto SOFORT anlegen

Beim ersten Aufruf fragt der Spieltisch nach dem Konto (Name, Passwort mit mindestens 8 Zeichen). **Wer zuerst kommt, wird Spielleitung.** Sobald ein Konto existiert, ist die Einrichtung abgeschlossen. Öffne also direkt nach dem Start `https://<DOMAIN>` und lege das Konto an, bevor du den Link weitergibst.

## Updates einspielen

Aus dem Ordner `deploy/` (je nach Variante):

1. Neuen Code in den Projektordner holen (Dateien ersetzen).
2. Neu bauen und starten:
   ```bash
   docker compose -f docker-compose.caddy.yml --env-file .env up -d --build
   ```
   (bzw. `docker-compose.nginx.yml`)
3. Deine Daten liegen im Volume `vtt-data` und bleiben erhalten. Beim Start werden Datenbank-Änderungen für bestehende Datenbanken automatisch nachgezogen (kleine Migration).

Vorher lohnt ein Blick auf die Sicherungen (siehe [Sicherheit und Backups](Sicherheit-und-Backups.md)).

## Hinweis zu Domain und Ports

- Ohne Domain gibt es mit diesen Vorlagen kein automatisches HTTPS: `DOMAIN` und `ACME_EMAIL` sind bei Caddy Pflicht (Compose bricht sonst mit Hinweis ab).
- Für das Zertifikat muss Port 80 (bzw. 443) aus dem Internet erreichbar sein.
- Cookies werden über HTTPS automatisch als `secure` gesetzt, Browser-Zugang per HTTPS ist daher der vorgesehene Weg.

← [Startseite](Home.md)
