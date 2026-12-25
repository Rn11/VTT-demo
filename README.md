# Spieltisch – ein kostenloser virtueller Spieltisch

Ein schlanker Online-Spieltisch für Rollenspielrunden (D&D 5e, Call of Cthulhu, Delta Green, Shadowdark, Mörk Borg oder eigene Systeme). Läuft im Browser, lässt sich selbst betreiben und braucht für Spieler kein Konto.

## Was er kann

- **Karten und Spielfiguren:** mehrere Szenen pro Abenteuer, Karte hochladen, Figuren ziehen, Raster mit Einrasten, Zoom und Verschieben. Die Spielleitung entscheidet, welche Szene die Spieler sehen, und kann währenddessen andere Szenen vorbereiten.
- **Nebel des Krieges:** Spielleitung deckt Bereiche per Rechteck, Polygon oder Pinsel auf und zu (oder alles auf einmal) und sieht den Nebel halbtransparent. Fremde Figuren unter dem Nebel schickt der Server gar nicht erst an Spieler. Auch das Kartenbild schwärzt der Server vor dem Verschicken.
- **Licht, Wände und Sicht:** Dunkelheit pro Szene, Figuren mit Fackel oder Laterne, Dunkelsicht für Spielerfiguren, Wände und Türen halten Licht auf; Spieler sehen im Dunkeln nur, was ihre Figuren sehen. Dazu Wetter (Regen, Schnee, Nebelschwaden).
- **Lineal:** alle messen in Feldern und Metern/Fuß (Maßstab pro Szene); beim Ziehen einer Figur erscheint die Strecke.
- **Zeichnen:** Freihand, Linie, Rechteck, Kreis, Text mit Farbe und Stärke; Spieler radieren eigene Zeichnungen, die Spielleitung alle. Zeichnungen „nur für mich“ sieht nur die Spielleitung.
- **Signal und geteiltes Lineal:** Doppelklick oder Alt+Klick setzt ein kurzes Signal für alle; die Spielleitung kann mit Umschalt alle Ansichten dorthin ziehen. Das Lineal lässt sich für alle sichtbar machen. Zeigestock: Z halten zeigt den eigenen Zeiger live.
- **Figuren-Extras:** Lebenspunkte-Balken (für Spieler optional), Zustandssymbole, Figuren sperren, Hex-Raster.
- **Geheimnisse der Spielleitung:** versteckte Figuren, private Notizen und noch nicht aufgedeckte Handouts verlassen den Server nie in Richtung der Spieler.
- **Würfeln:** `2W6+3`, `W20`, `W100`/`d%`, `4W6kh3`, `2W20kl1`, `3W6!`, `2W6r1`, `6W10>=8`, `(W8+3)*2`, mehrere Terme; offen oder verdeckt. Gewürfelt wird auf dem Server, auf Wunsch trägt man die Augen echter Würfel ein.
- **Handouts:** Text und/oder Bild, für alle oder ausgewählte Spieler aufdecken; neue Handouts werden markiert.
- **Charakterbögen:** Vorlagen für D&D 5e, Call of Cthulhu, Delta Green, Shadowdark, Mörk Borg und „Frei“, eigene Vorlagen für andere Regelwerke, eigene Zusatzfelder, Würfel-Knöpfe an passenden Feldern und geführte Erstellung für alle fünf Regelwerke.
- **Regeln, die mitrechnen:** Angriffe, Schaden, Zauber, Zustände, Rast und Aufstieg (D&D 5e), vergleichende Proben, Wunden und Wahnsinn (Call of Cthulhu, Delta Green), Zauberproben und Sterbeuhr (Shadowdark), Abwehr und Omen (Mörk Borg). Alles bleibt von Hand änderbar.
- **D&D 5e in zwei Regelständen:** je Abenteuer 2014 (Vorgabe) oder 2024.
- **Kompendium:** Monster, Zauber und Gegenstände aus dem SRD 5.1 (Zauber und Gegenstände auch in der Fassung des SRD 5.2.1) sowie eigene Inhalte für die anderen vier Systeme.
- **Musik und Geräusche:** Die Spielleitung spielt Musik synchron für alle ab (Pause, Wiederholen, Lautstärke) oder löst einmalige Geräusche aus. Jeder Spieler hat einen eigenen Lautstärkeregler.
- **Protokoll und Chat** für Würfe und Nachrichten, Flüstern und Chat-Befehle (`/r`, `/gr`, `/w`, `/gm`, `/pause`).
- **Erkundungsrunden:** Zugfolge ohne Kampf; nach jeder Runde rückt die Spielzeit vor und der Server prüft auf eine Zufallsbegegnung.
- **Uhren, Kartenstapel, Tagebuch:** Fortschrittsuhren, Kartenstapel (Spielkarten oder eigene), gemeinsames Tagebuch für alle am Tisch, private Notizen für jeden Spieler.
- **Export/Import** eines Abenteuers als ZIP-Datei; einzelne Charaktere samt Porträt als Datei mitnehmen oder drucken.
- **Beispielinhalte:** Auf Wunsch wird ein Abenteuer mit selbst erzeugter Beispielkarte und -figuren angelegt (keine fremden Bilder, keine Lizenzfragen).
- **Fertige Einstiegsabenteuer:** „Das stille Mühlrad“ (D&D 5e, Stufe 1) und „Die Glocke unter dem Watt“ (Call of Cthulhu, 1920er): je ein Abend für vier Spieler mit Karten, Begegnungen, Handouts, Ablaufplan und fertigen Bögen, auf Deutsch oder Englisch.

Bewusst (noch) nicht enthalten: Sprach-/Videochat (Discord & Co. bleiben).

Ausführliche Anleitungen für Spielleitung, Spieler, Betrieb und Entwicklung: **[Wiki](docs/wiki/Home.md)**.

## Schnellstart (lokal)

Voraussetzung: [Node.js](https://nodejs.org) ab Version 22.13.

```bash
npm install
npm run dev
```

Dann <http://localhost:5173> öffnen. Beim ersten Start legst du das Spielleiter-Konto an.

### Ohne Entwicklungsmodus

```bash
npm install
npm run build
npm start
```

Der Spieltisch läuft dann auf <http://localhost:3000>.

### Unter Windows (ohne Vorkenntnisse)

1. **Node.js installieren:** Auf <https://nodejs.org> die Version „LTS“ herunterladen (mindestens 22.13) und den Installer mit den Standardeinstellungen durchklicken.
2. **Code herunterladen:** Auf der GitHub-Seite des Projekts auf **Code → Download ZIP** klicken und die ZIP-Datei entpacken.
3. **Eingabeaufforderung im Ordner öffnen:** Den entpackten Ordner im Explorer öffnen, oben in die Adresszeile `cmd` tippen und Enter drücken.
4. **Starten:**
   ```
   npm install
   npm run demo
   ```
   Beim ersten Mal dauert das ein paar Minuten. Fragt Windows nach der Firewall, „Zulassen“ klicken.
5. Im Browser <http://localhost:3000> öffnen. Beenden mit Strg+C im Fenster der Eingabeaufforderung. Beim nächsten Mal reicht `npm start`.

### Mit Docker

```bash
docker compose up -d
```

Der Spieltisch läuft auf Port 3000, die Daten liegen im Docker-Volume `vtt-data`.

### Online mit HTTPS

Vorlagen liegen in `deploy/`. Vorher: Server mit Docker, Domain, deren DNS-Eintrag auf den Server zeigt.

1. `cp deploy/.env.example deploy/.env` und `DOMAIN` sowie `ACME_EMAIL` eintragen.
2. Einen der beiden Wege wählen:
   - **Caddy (am einfachsten):** `cd deploy && docker compose -f docker-compose.caddy.yml --env-file .env up -d --build`.
     Caddy holt das Zertifikat selbst. Ports 80 und 443 müssen offen sein.
   - **nginx auf dem Server:** `cd deploy && docker compose -f docker-compose.nginx.yml --env-file .env up -d --build`,
     dann `deploy/nginx/vtt.conf` anpassen und einbinden, Zertifikat z. B. mit certbot.
3. Im Browser `https://<DOMAIN>` öffnen und das Spielleiter-Konto anlegen. **Das sofort tun:** Wer zuerst kommt, wird Spielleitung.

**Mit Cloudflare davor:** Proxy-Modus (orange Wolke) einschalten, SSL-Modus auf **„Full (strict)“** stellen.
Die Caddy-Vorlage übernimmt die echte Besucher-IP schon aus `CF-Connecting-IP`; für nginx die
Datei `deploy/nginx/cloudflare-realip.conf` einbinden (siehe Kommentar in `vtt.conf`), sonst teilen sich alle Besucher ein Rate-Limit. WebSockets laufen über Cloudflare ohne Zusatzeinstellung.

Der Spieltisch glaubt `X-Forwarded-For` standardmäßig nur einem Proxy auf demselben Rechner (localhost);
die Caddy-/nginx-Vorlagen setzen `TRUST_PROXY=uniquelocal` (Proxy-Container im Docker-Netz). Anders mit
`TRUST_PROXY` (`all`, `off`, `uniquelocal` oder kommagetrennte Adressen/CIDRs).

**Schutz eingebaut:** Begrenzung von Anmelde- und Beitrittsversuchen (HTTP 429), Sicherheits-Header
(CSP, HSTS über HTTPS, kein Einbetten in fremde Seiten, keine Weitergabe von Einladungslinks als Referrer),
Gesundheitsprüfung unter `/api/health`.

## Demo ausprobieren

So spielst du allein beide Rollen durch:

1. Starte den Spieltisch (siehe oben) und öffne ihn im Browser.
2. Lege das Spielleiter-Konto an und dann ein Abenteuer mit Haken bei **„Mit Beispielkarte und -figuren“**.
3. Klicke **„Einladungslink kopieren“** und öffne den Link in einem **privaten Fenster** (oder einem anderen Browser). Dort bist du Spieler.
4. Probiere es aus: Figuren ziehen, im Reiter **Handouts** den Brief für alle aufdecken, im Reiter **Protokoll** würfeln, unter **Charaktere** einen Bogen anlegen, unter **Musik** eine MP3 hochladen und abspielen.
5. Achte darauf, dass der Spieler das versteckte Ungeheuer im Wasserbecken und die Notizen der Spielleitung nicht sieht.

## So wird gespielt

1. Die Spielleitung meldet sich an und legt ein Abenteuer an.
2. Über „Einladungslink kopieren“ bekommt sie einen Link, den sie an die Runde schickt (z. B. per Discord).
3. Spieler öffnen den Link, geben ihren Namen ein und sind am Tisch. Der Browser merkt sich den Zugang.
4. Wird ein Link erneuert, funktioniert der alte nicht mehr. Bereits beigetretene Spieler bleiben drin.

Browser erlauben Ton erst nach einem Klick. Deshalb gibt es oben den Knopf **„Ton an“**.

## Daten und Sicherung

Alles liegt im Ordner `data/` (in Docker unter `/data`):

- `vtt.sqlite`: Datenbank (Abenteuer, Szenen, Figuren, Handouts, Notizen, Charaktere, Protokoll)
- `uploads/`: hochgeladene Bilder und Audiodateien

Im Produktivbetrieb legt der Server **jeden Tag automatisch** eine Sicherung der Datenbank in `data/backups/` an
(`vtt-JJJJ-MM-TT.sqlite`, behalten werden 7 Tage und 4 Sonntage). Zum Wiederherstellen den Server stoppen und die
gewünschte Datei als `vtt.sqlite` zurückkopieren. Braucht eine neue Version einen Umbau der Datenbank, sichert der
Server den alten Stand vorher von selbst (`vtt-vor-umbau-….sqlite`). Hochgeladene Dateien (`uploads/`) sind darin nicht enthalten.

Alles in einer Datei, samt Bildern und Ton: auf der Übersicht **Vollsicherung laden** (nur das zuerst angelegte Konto, mit Passwort). Zurück geht es bei gestopptem Server mit `npm run wiederherstellen -- <Datei>`, auch in Docker und unter Windows ([Anleitung](docs/wiki/Sicherheit-und-Backups.md#vollsicherung-zurückspielen)). Einzelne Abenteuer lassen sich auch über „Exportieren“ als ZIP-Datei sichern. Spieler und Protokoll werden dabei nicht exportiert, und Spieler-Charaktere werden beim Import zu Nichtspielercharakteren.

Bilder werden beim Hochladen in WebP umgewandelt und auf höchstens 8192 Pixel Kantenlänge verkleinert. Erlaubt sind Bilder bis 30 MB, Audio bis 60 MB und Videos (WebM, MP4) als animierte Karten und Figuren bis 60 MB, dazu PDF als Handout bis 60 MB.

## Einstellungen

Über Umgebungsvariablen:

| Variable            | Standard                        | Bedeutung                                    |
| ------------------- | ------------------------------- | -------------------------------------------- |
| `PORT`              | `3000`                          | Port des Servers                             |
| `HOST`              | `127.0.0.1` (Produktion: alle)  | Adresse, auf der der Server lauscht          |
| `DATA_DIR`          | `./data`                        | Ablage für Datenbank und Dateien             |
| `NODE_ENV`          | –                               | `production` liefert den gebauten Client aus |
| `BACKUP`            | `on` in Produktion, sonst `off` | Tägliche Datenbank-Sicherung                 |
| `BACKUP_DIR`        | `<DATA_DIR>/backups`            | Ablage der Sicherungen                       |
| `BACKUP_KEEP_DAYS`  | `7`                             | Anzahl täglicher Sicherungen                 |
| `BACKUP_KEEP_WEEKS` | `4`                             | Zusätzlich behaltene Sonntags-Sicherungen    |
| `LOG_LEVEL`         | `warn` (Produktion), `error`    | Server-Logs (pino): `debug`, `info`, …       |
| `VTT_DEBUG`         | aus                             | `1`: Entwickler-Modus (siehe Wiki)           |

Hinter einem Reverse Proxy (z. B. Caddy oder nginx) muss der Proxy WebSockets für `/ws` durchreichen. Für HTTPS setzt der Server Cookies automatisch als `secure`.

## Entwicklung

```
packages/shared   gemeinsame Typen, Nachrichtenprotokoll (zod), Würfel-Parser, Bogen-Vorlagen
apps/server       Fastify + WebSocket, SQLite (in Node eingebaut), sharp für Bilder
apps/client       React + PixiJS (Karte) + Zustand (State)
e2e               Playwright-Test: Spielleitung und Spieler in zwei Browsern
```

Der Server ist die einzige Quelle der Wahrheit. Clients schicken Aktionen per WebSocket, der Server prüft Eingabe und Berechtigung, speichert und verteilt Änderungen **pro Empfänger gefiltert** (`apps/server/src/visibility.ts`).

```bash
npm run check      # Lint, Typprüfung, Unit- und Servertests
npm run e2e        # End-to-End-Test im Browser (baut vorher den Client)
npm run format     # Code formatieren
```

Alle Oberflächentexte stehen in `apps/client/src/i18n/` (`de.ts` und `en.ts`).

## Version und Ausblick

Aktuelle Version: 1.5.0, siehe [Änderungsliste](CHANGELOG.md). Was gebaut ist und was offen bleibt: [Fahrplan](docs/ROADMAP.md).

## Lizenz

[MIT](LICENSE), Copyright (c) 2026 Max (Rn11). Inhalte und Pakete Dritter mit ihren Lizenzen: [NOTICE](NOTICE)
(neu erzeugen mit `node scripts/drittlizenzen.mjs`, CI prüft den Stand).

Ausnahme Kompendium (`packages/shared/src/srd.ts`) und Regelhilfe (`apps/client/src/i18n/rules/dnd5e.ts`): enthält Material aus dem System Reference Document 5.1
(„SRD 5.1“) von Wizards of the Coast LLC, lizenziert unter
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode); übersetzt und gekürzt (englische Fassung in
`srd-en.ts`). Der Regelstand 2024 (`packages/shared/src/edition.ts`, `srd-2024.ts`, `srd-spells-2024/`, `srd-items-2024/`, `rules/dnd5e-2024.ts`) enthält Material aus dem
Systemreferenzdokument 5.2.1 („SRD 5.2.1“) unter derselben Lizenz, volle Nennung in `NOTICE`. Für dieses Material gilt CC BY 4.0, nicht MIT; die Nennung muss bei Weitergabe bleiben. Einträge für Call of Cthulhu, Delta Green, Shadowdark und Mörk Borg (`compendium-systems.ts`, `mb-compendium-data.ts`) sind eigene Inhalte.
