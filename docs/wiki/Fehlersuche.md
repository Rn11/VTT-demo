# Fehlersuche

Nur Probleme, die sich aus Code und Vorlagen des Projekts ableiten lassen.

## Node ist zu alt

- Der Spieltisch braucht **Node.js ab 22.13** (`engines` in `package.json`), weil er das eingebaute `node:sqlite` nutzt.
- Version prüfen: `node --version`. Bei älterer Version die LTS-Version von <https://nodejs.org> installieren und `npm install` erneut ausführen.
- Mit Docker gibt es das Problem nicht (Abbild `node:22-bookworm-slim`).

## Port ist belegt

- Der Standardport ist `3000` (Entwicklung: `5173`).
- Anderen Port wählen, Beispiel Linux/macOS: `PORT=3001 npm start`. Unter Windows (Eingabeaufforderung): `set PORT=3001` und danach `npm start`.
- Docker: in `docker-compose.yml` bei `ports` die linke Zahl ändern, z. B. `'3001:3000'`.
- Bei Caddy müssen die Ports 80 und 443 frei sein; läuft dort schon ein anderer Webserver, kollidiert es.

## Seite nicht erreichbar

- Lokal läuft der Entwicklungsmodus nur auf `127.0.0.1`; andere Geräte kommen nur ran, wenn `HOST` gesetzt ist (im gebauten Produktivmodus lauscht er auf `0.0.0.0`).
- Windows fragt beim ersten Start nach der Firewall: „Zulassen“ klicken.
- Prüfen, ob der Server lebt: `GET /api/health` muss `{"ok":true}` liefern; im Docker-Betrieb zeigt `docker ps` „healthy“ oder „unhealthy“.

## WebSocket hinter Proxy (Verbindung bricht ab, Tisch lädt nicht)

- Der Proxy muss den Pfad `/ws` als WebSocket durchreichen.
- nginx: die Header `Upgrade` und `Connection` aus `deploy/nginx/vtt.conf` (inkl. `map`-Block) und `proxy_http_version 1.1` übernehmen; `proxy_read_timeout 1h` verhindert Abbrüche bei ruhigen Phasen.
- Caddy leitet WebSockets mit `reverse_proxy` selbst durch.
- Cloudflare: läuft ohne Zusatzeinstellung.
- Meldet der Server beim WebSocket „Kein Zugang“ (Code 4401), fehlt das Anmelde-/Spieler-Cookie: neu anmelden bzw. den Einladungs- oder Wiederbeitritts-Link nutzen.

## Zertifikat / HTTPS

- Caddy holt das Zertifikat selbst. Voraussetzungen: DNS-Eintrag der Domain zeigt auf den Server, Ports 80 und 443 offen, `DOMAIN` und `ACME_EMAIL` in `deploy/.env` gesetzt (sonst bricht Compose mit „DOMAIN in .env setzen“ bzw. „ACME_EMAIL in .env setzen“ ab).
- Logs ansehen: `docker compose -f docker-compose.caddy.yml --env-file .env logs caddy`
- nginx: Zertifikat z. B. mit `certbot --nginx -d <deine-domain>`; die Pfade in `vtt.conf` (`/etc/letsencrypt/live/<domain>/...`) müssen zu deiner Domain passen. Konfiguration prüfen mit `nginx -t`.
- Cloudflare: Bei Fehlern wie Umleitungsschleifen den SSL-Modus auf **„Full (strict)“** stellen und sicherstellen, dass der Server ein gültiges Zertifikat hat.

## Alle bekommen „Zu viele Versuche“ (HTTP 429)

- Hinter einem Proxy sieht der Spieltisch sonst nur die Proxy-IP, und alle teilen sich ein Limit.
- Cloudflare: bei nginx `cloudflare-realip.conf` einbinden, bei Caddy ist es in der Vorlage enthalten. Siehe [Hosting](Hosting.md).
- `TRUST_PROXY` prüfen (Standard: nur private Netze, Docker). Alle Limits: [Sicherheit und Backups](Sicherheit-und-Backups.md).
- Sonst einfach die genannte Wartezeit abwarten.

## Upload zu groß

- Grenzen im Spieltisch: Bild 30 MB, Audio 60 MB, PDF 60 MB, Abenteuer-Import (ZIP) 500 MB. Meldung: „Die Datei ist zu groß (höchstens … MB).“ (HTTP 413).
- Brichst du schon vorher ab (Fehler 413 vom Proxy), erlaubt der Proxy zu wenig: Die Vorlagen setzen 500 MB (`request_body max_size 500MB` bei Caddy, `client_max_body_size 500m` bei nginx). Eigene Proxys entsprechend einstellen.
- Cloudflare begrenzt Uploads je nach Tarif zusätzlich; dazu findet sich im Projekt nichts.
- Bilder werden beim Hochladen in WebP umgewandelt und auf höchstens 8192 Pixel Kantenlänge verkleinert.

## Anmeldung klappt nicht

- „Name oder Passwort stimmt nicht.“: Passwörter sind mindestens 8 Zeichen lang. Passwort vergessen: siehe [unten](#passwort-vergessen).
- „Die Einrichtung ist bereits abgeschlossen.“: Es gibt schon ein Konto; melde dich damit an.
- „Dieser Einladungslink ist ungültig oder wurde erneuert.“: Die Spielleitung hat den Link erneuert; neuen Link anfordern.

## Passwort vergessen

Ein Befehl auf dem Server setzt ein neues, zufälliges Passwort und zeigt es einmal an. Über das Netz geht das nicht. Der Spieltisch darf dabei weiterlaufen.

- Ohne Docker, im Projektordner: `npm run passwort`
- Docker, im Projektordner: `docker compose exec vtt npm run passwort`
- Mit den Vorlagen, im Ordner `deploy/`: `docker compose -f docker-compose.caddy.yml --env-file .env exec vtt npm run passwort` (bzw. `docker-compose.nginx.yml`)

Gibt es mehrere Konten, listet der Befehl sie auf; dann den Namen anhängen: `npm run passwort -- "Name"`. Benutzt der Server einen eigenen `DATA_DIR`, den Befehl mit demselben Wert starten.

Danach sind alle Geräte dieses Kontos abgemeldet, offene Tische schließen nach wenigen Sekunden. Melde dich mit dem angezeigten Passwort an und vergib auf der Übersicht unter **Passwort ändern** ein eigenes. Kommt „Zu viele Versuche“, 15 Minuten warten oder den Server neu starten. Spieler merken nichts davon.

## Kein Ton

Browser erlauben Ton erst nach einem Klick: oben auf **„Ton an“** klicken.

## Daten weg oder Fehler nach Update

- Sicherungen liegen in `data/backups/`, Anleitung: [Sicherheit und Backups](Sicherheit-und-Backups.md).
- Bei Docker nicht `docker compose down -v` ausführen: `-v` löscht die Volumes samt Daten.
- Schlägt die Sicherung fehl, steht das auf der Übersicht unter **Sicherungen**, der Grund im Server-Log („Sicherung fehlgeschlagen“).
- Ganzen Stand zurückholen oder auf einen anderen Rechner umziehen: [Vollsicherung zurückspielen](Sicherheit-und-Backups.md#vollsicherung-zurückspielen).

← [Startseite](Home.md)
