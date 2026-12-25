# Installation

Diese Seite zeigt, wie du den Spieltisch auf deinem eigenen Rechner startest. Für den Betrieb im Internet siehe [Hosting](Hosting.md).

## Voraussetzungen

- **Node.js ab Version 22.13** (nur für die Wege ohne Docker). Der Spieltisch nutzt die in Node eingebaute SQLite-Datenbank (`node:sqlite`), ältere Versionen funktionieren nicht.
- Oder **Docker** mit Docker Compose (dann ist kein Node nötig).

## Ports

| Weg                       | Adresse                 |
| ------------------------- | ----------------------- |
| Entwicklungsmodus         | <http://localhost:5173> |
| Gebaut (`npm start`/Demo) | <http://localhost:3000> |
| Docker                    | <http://localhost:3000> |

Der Server-Port lässt sich mit der Umgebungsvariable `PORT` ändern (Standard `3000`). Alle Variablen stehen in [Sicherheit und Backups](Sicherheit-und-Backups.md).

## Lokal mit npm (Entwicklungsmodus)

1. Node.js ab 22.13 installieren (<https://nodejs.org>).
2. Im Projektordner ein Terminal öffnen und ausführen:
   ```bash
   npm install
   npm run dev
   ```
3. <http://localhost:5173> im Browser öffnen.
4. Beim ersten Start das Spielleiter-Konto anlegen (Passwort mindestens 8 Zeichen).

Im Entwicklungsmodus lauscht der Server nur auf `127.0.0.1` (nur dein Rechner) und legt keine automatischen Sicherungen an.

## Lokal ohne Entwicklungsmodus

```bash
npm install
npm run build
npm start
```

Der Spieltisch läuft dann auf <http://localhost:3000>. `npm run demo` macht Bauen und Starten in einem Schritt.

## Windows (ohne Vorkenntnisse)

1. **Node.js installieren:** Auf <https://nodejs.org> die Version „LTS“ laden (mindestens 22.13) und den Installer mit den Standardeinstellungen durchklicken.
2. **Code herunterladen:** Auf der GitHub-Seite des Projekts **Code → Download ZIP** klicken und die ZIP-Datei entpacken.
3. **Eingabeaufforderung im Ordner öffnen:** Den entpackten Ordner im Explorer öffnen, oben in die Adresszeile `cmd` tippen, Enter drücken.
4. **Starten:**
   ```
   npm install
   npm run demo
   ```
   Beim ersten Mal dauert das einige Minuten. Fragt Windows nach der Firewall, „Zulassen“ klicken.
5. Im Browser <http://localhost:3000> öffnen.
6. Beenden mit Strg+C in der Eingabeaufforderung. Beim nächsten Mal reicht `npm start`.

## Mitspieler im selben WLAN

`npm start` und Docker sind im ganzen Heimnetz erreichbar, der Entwicklungsmodus nicht.

1. Beim Start steht im Terminal „Im selben WLAN: http://192.168.…:3000“. Diese Adresse auch selbst im Browser öffnen, nicht `localhost`. (Mit Docker die Adresse des Rechners selbst nachsehen, Windows: `ipconfig`.)
2. Einladungslink dort kopieren und verschicken. Links mit `localhost` gehen nur auf dem eigenen Rechner.
3. Kommt niemand durch, blockt meist die Firewall: Port 3000 für private Netzwerke zulassen.

Über das Internet: [Hosting](Hosting.md).

## Neue Version einspielen (ohne Docker)

1. Auf der Übersicht [Vollsicherung laden](Sicherheit-und-Backups.md#vollsicherung-im-browser), dann den Spieltisch mit Strg+C beenden.
2. Neuen Code holen:
   - mit Git: `git pull`
   - mit ZIP: neue ZIP in einen neuen Ordner entpacken und den alten Ordner `data/` hineinkopieren
3. Bauen und starten:
   ```bash
   npm install
   npm run demo
   ```
4. Offene Browserfenster melden „Der Spieltisch wurde aktualisiert“: **Neu laden** klicken.

Mit Docker: `git pull`, dann `docker compose up -d --build`. Auf einem Server: [Updates einspielen](Hosting.md#updates-einspielen).

## Mit Docker

1. Im Projektordner:
   ```bash
   docker compose up -d
   ```
2. <http://localhost:3000> öffnen und das Spielleiter-Konto anlegen.

Was dabei passiert (aus `Dockerfile` und `docker-compose.yml`):

- Das Abbild wird auf Basis von `node:22-bookworm-slim` gebaut.
- Der Container läuft als Benutzer `node` mit `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000`, `DATA_DIR=/data`.
- Port 3000 wird veröffentlicht, die Daten liegen im Docker-Volume `vtt-data` (im Container unter `/data`).
- `restart: unless-stopped`: Der Container startet nach einem Neustart des Rechners wieder.
- Eine Gesundheitsprüfung fragt alle 30 Sekunden `/api/health` ab.

Stoppen: `docker compose down` (die Daten im Volume bleiben erhalten).

## Datenverzeichnis

Alles liegt im Ordner `data/` im Projekt (Docker: `/data`). Ändern mit `DATA_DIR`.

- `vtt.sqlite`: Datenbank (Abenteuer, Szenen, Figuren, Handouts, Notizen, Charaktere, Protokoll, Konten)
- `uploads/`: hochgeladene Bilder und Audiodateien
- `backups/`: tägliche Sicherungen (nur im Produktivbetrieb) und Sicherungen vor einem Umbau der Datenbank (siehe [Sicherheit und Backups](Sicherheit-und-Backups.md))

Der Ordner wird beim ersten Start automatisch angelegt. Wer den Ordner `data/` kopiert (bei gestopptem Server), hat den kompletten Stand gesichert.

## Beispielabenteuer

Beim Anlegen eines Abenteuers den Haken **„Mit Beispielkarte und -figuren“** setzen. Dann „Einladungslink kopieren“ und den Link in einem privaten Browserfenster öffnen, um als Spieler mitzuspielen.

Ganze vorbereitete Abende (D&D 5e, Call of Cthulhu) gibt es über **Einstiegsabenteuer laden** auf der Übersicht, siehe [Spielleitung](Spielleitung.md#einstiegsabenteuer).

← [Startseite](Home.md)
