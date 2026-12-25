# Architektur

Spieltisch ist ein npm-Workspace-Monorepo, komplett in TypeScript, Node ≥ 22.13 (eingebautes `node:sqlite`).
Leitgedanke: **Der Server ist die einzige Quelle der Wahrheit.** Der Client schickt Aktionen, der Server prüft,
speichert und verteilt das Ergebnis pro Empfänger gefiltert.

## Workspaces

| Pfad              | Paket         | Inhalt                                                                                                                                                                                             |
| ----------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared` | `@vtt/shared` | Typen (`types.ts`), zod-Protokoll (`protocol.ts`, `combat.ts`, `tables.ts`), Würfel (`dice.ts`), Bogen-Vorlagen (`sheets.ts`), Nebel (`fog.ts`), Messen (`measure.ts`), Audio-Zustand (`audio.ts`) |
| `apps/server`     | `@vtt/server` | Fastify (HTTP) + `ws` (WebSocket), SQLite, sharp, ZIP-Export/-Import                                                                                                                               |
| `apps/client`     | `@vtt/client` | React, PixiJS (Karte), Zustand (State), Vite                                                                                                                                                       |
| `e2e`             | –             | Playwright: Spielleitung und Spieler in zwei Browsern                                                                                                                                              |

Server und Client importieren aus `@vtt/shared` (`import { clientMessage } from '@vtt/shared'`).
Alles, was beide Seiten kennen müssen (Nachrichtenformat, Würfelregeln, Sichtbarkeits-Hilfen wie `isRevealed`),
gehört dorthin und nirgends sonst hin.

## Datenfluss

```mermaid
sequenceDiagram
    participant C as Client (Zustand + PixiJS)
    participant W as WebSocket /ws (app.ts)
    participant A as handleAction (actions.ts)
    participant D as SQLite (db.ts / repo.ts)
    participant R as Rooms (rooms.ts)
    participant V as visibility.ts

    C->>W: JSON, z. B. { type: 'token.move', id, x, y }
    W->>W: Rate-Limit, JSON.parse, clientMessage.safeParse (zod)
    W->>A: handleAction(db, rooms, conn, msg)
    A->>A: Rolle? Spieler nur PLAYER_ACTIONS + Feinprüfung
    A->>D: UPDATE / INSERT
    A->>R: broadcastEntity(advId, 'token', token)
    loop jede Verbindung im Raum
        R->>V: visibleEntity(viewer, kind, item, ctx)
        V-->>R: Fassung oder null
        R-->>C: { type: 'upsert', ... } bzw. { type: 'remove', ... }
    end
    C->>C: useGame.apply(msg) und PixiJS rendert neu
```

Schritt für Schritt (`apps/server/src/app.ts`, Funktion `attach`):

1. **Verbindung:** Upgrade auf `/ws?adventure=<id>`. In Produktion wird der `Origin` gegen den Host geprüft.
   `viewerFor` macht aus den Cookies einen `Viewer` (`gm` mit Session-Cookie, sonst `player` mit Spieler-Cookie).
   Ohne Zugang schließt der Server mit Code `4401`.
2. **Nachrichtenbudget:** je Verbindung 40 Nachrichten, pro Sekunde +40 (max. 80); `maxPayload` 64 KiB.
3. **Validierung:** `clientMessage.safeParse(data)` (zod, `packages/shared/src/protocol.ts`). Fehler → `{ type: 'error' }`.
4. **Rechte:** `handleAction` (`actions.ts`) lässt Spieler nur Nachrichten aus `PLAYER_ACTIONS` durch und prüft
   danach feiner (eigene Figur, eigener Charakter, eigener Kampfeintrag).
5. **Speichern:** parametrisierte SQL-Statements, kleine `update()`-Hilfe für Teil-Updates.
6. **Verteilen:** über `Rooms.broadcast*`, immer durch `visibility.ts` (siehe [Sichtbarkeit](Sichtbarkeit.md)).
7. Ein `ActionError` wird als `{ type: 'error', message }` nur an den Absender zurückgegeben; alles andere
   wird geloggt und als „Interner Fehler.“ gemeldet.

Würfeln passiert ausschließlich auf dem Server (`randomInt` aus `node:crypto`, in `actions.ts`, `combat.ts`, `tables.ts`).
Der Client schickt nur den Ausdruck (`dice.roll`) und bekommt ein `message` mit dem fertigen `RollResult`.

## Rooms

`apps/server/src/rooms.ts`, Klasse `Rooms`: eine `Map<adventureId, Set<Conn>>`. Eine `Conn` ist
`{ ws, viewer, adventureId }`.

- `join` sendet sofort einen **Snapshot** (`buildSnapshot`, gefiltert) und aktualisiert die Anwesenheit.
- `broadcastEntity(advId, kind, item)` filtert pro Verbindung. Liefert `visibleEntity` `null`, geht stattdessen
  `{ type: 'remove', kind, id }` raus, damit eine Figur, die nun versteckt ist, beim Spieler verschwindet.
- Weitere Verteiler: `broadcastRemove`, `broadcastMessage` (Protokoll), `broadcastAudio`, `broadcastCombat`,
  `broadcastSfx`, `broadcastPresence`.
- `resyncPlayers` schickt allen Spielern einen frischen Snapshot (Szenenwechsel, Nebel-Änderung der aktiven Szene).
- `closeWhere` beendet Verbindungen: `4403` (Spieler entfernt), `4404` (Abenteuer gelöscht).

Der Client wertet die Schließcodes in `lib/socket.ts` aus (`4401` denied, `4403` kicked, `4404` gone).

## Persistenz

`apps/server/src/db.ts` und `repo.ts`:

- `node:sqlite` (`DatabaseSync`), `journal_mode = WAL`, `foreign_keys = ON`. Daten liegen in `DATA_DIR/vtt.sqlite`.
- Schema als `CREATE TABLE IF NOT EXISTS`-Block (`SCHEMA`); Änderungen für bestehende Datenbanken über
  `migrate()` mit `ensureColumn(db, tabelle, spalte, ddl)`.
- Strukturierte Felder (Nebel, Kampf, Audio, Charakterwerte, Tabellenzeilen) liegen als JSON-Text in einer Spalte.
- `repo.ts` übersetzt Zeilen in Domänentypen (`toToken`, `toScene`, `toCharacter` …). Zeilen aus `node:sqlite`
  haben einen null-Prototyp, deshalb lesen die Mapper über `str()`/`Number()`.
- `getOne(db, table, mapper, id, adventureId)` prüft immer die Abenteuer-Zugehörigkeit.
- `tx(db, fn)` für mehrere zusammengehörige Schreibvorgänge (z. B. `player.remove`).
- IDs: `newId()` (`randomBytes`, base64url).
- Kampf (`adventures.combat`) und Audio (`adventures.audio`) sind je ein JSON-Dokument am Abenteuer.
- `fullBackup.ts`, `backupRoutes.ts`: Vollsicherung im Browser (nur erstes Konto, Passwort, Ticket gilt einmal), `tar.ts` packt und liest als Datenstrom; `wiederherstellen.ts` spielt sie auf dem Server zurück.
- `backup.ts`: Sicherung per `VACUUM INTO`, täglich und vor jedem Umbau der Datenbank (nur Datenbank, nicht `uploads/`).

HTTP-Routen (`app.ts`) decken alles ab, was kein Echtzeit-Zustand ist: Konten (`/api/setup`, `/api/login`, `/api/logout`,
`/api/gms`), Abenteuer (`/api/adventures…`), Beitritt (`/api/join/:token`, `/api/rejoin/:code`),
Rückkehr mit neuem Gerät (`/api/join/:token/return`, `seatReturns.ts`, nur im Speicher), Dateien, Bibliothek,
Export/Import, `/api/health`. Login und Beitritt sind über `RateLimiter` (`security.ts`) begrenzt.

## Dateien und Uploads

`apps/server/src/assets.ts`:

- Upload per `POST /api/adventures/:id/assets` (multipart, nur Spielleitung, Rate-Limit `upload`).
- **Bilder** (PNG, JPEG, WebP, GIF, AVIF) gehen durch `processImage`: sharp dreht nach EXIF, verkleinert auf höchstens
  8192 px Kantenlänge (`MAX_IMAGE_EDGE`) und schreibt **WebP** (Qualität 85) plus ein 256-px-Vorschaubild.
  Gespeichert wird als `uploads/<adventureId>/<assetId>.webp` und `….thumb.webp`.
- **Animierte Bilder** (WebM, MP4, animiertes WebP/GIF): `file` bleibt das Standbild, die bewegte Datei liegt unverändert
  als `….anim.<format>` daneben (`animationFile`). Das Format steckt in der ID (`…~webm`, `packages/shared/src/animation.ts`),
  damit Spieler es ohne Dateiliste kennen. Bei Videos liefert der Browser das Standbild als zweite Datei `poster` mit.
  Auslieferung `?anim=1`; Spieler bekommen sie bei Nebel/tiefer Dunkelheit nie (404). Wiedergabe: Karte
  `map/AnimationPool.ts`, Handout und Bühne `components/MovingImage.tsx`.
- **Audio** (MP3, OGG, WAV, WebM, M4A, AAC, FLAC) wird unverändert abgelegt; Dateiendung kommt aus einer festen Mime-Tabelle.
- **PDF** (nur Handouts, `apps/server/src/pdf.ts`): ID endet auf `~pdf`; Seite 1 liefert der Browser als `poster`. Spieler
  bekommen die Datei nur mit freigegebenem Handout, auf der Bühne nur `?page=N` der gezeigten Seite (Bild, das der Browser
  der SL per `PUT …/assets/:id/pages/:n` hochlädt). Anzeige: pdf.js, nur bei Bedarf geladen (`lib/pdf.ts`, Schriften unter
  `/pdfjs/`).
- Andere Typen: `AssetError` → HTTP 400. Größenlimits kommen aus `config.ts` (`maxImageBytes`, `maxAudioBytes`, `maxPdfBytes`).
- Ausgeliefert wird über `GET /api/assets/:id` (optional `?thumb=1`), nur wenn der Aufrufer Zugang zum Abenteuer hat
  (`viewerFor`). Header: `private, immutable`, `nosniff`.
- `Asset` im Snapshot ist für Spieler **leer** (`visibleEntity` liefert für `asset` `null`); Spieler laden Bilder
  nur über die ID, die in Szene, Figur oder Handout steht.
- `copyAsset` (Bibliothek, nur eigene andere Abenteuer derselben Spielleitung) und `deleteAsset` (entfernt Verweise).
- Export/Import (`exporter.ts`): ZIP mit `adventure.json` + `files/`, validiert per zod, vergibt neue IDs.

## Client-State (Zustand)

`apps/client/src/lib/store.ts`: ein Store `useGame` (zustand).

- Entitäten liegen als `Record<id, Entität>` (`players`, `scenes`, `tokens`, `handouts`, `notes`, `characters`,
  `assets`, `rollTables`), dazu `messages`, `audio`, `combat`, `online`, `me`, `adventure`.
- `apply(msg: ServerMessage)` ist der **einzige** Weg, wie Servernachrichten den Zustand ändern:
  `snapshot` ersetzt alles, `upsert`/`remove` arbeiten über die Tabelle `keyOf` (Entitätsart → Store-Feld).
- Rein lokaler Zustand: `viewSceneId` (welche Szene die Spielleitung bearbeitet), `selectedTokenId`, `mapTool`,
  `unseenHandouts`, `errors`, `status`, `serverOffset` (Serverzeit minus lokale Zeit, für synchrone Musik).
- `moveTokenLocal` verschiebt eine Figur schon beim Ziehen lokal; der Server bestätigt per `upsert`.
- `lib/socket.ts`: `GameSocket` hält die Verbindung, verbindet mit exponentiellem Backoff (500 ms … 10 s) neu.
  Senden: `send(msg: ClientMessage)`.

```ts
import { send } from '../lib/socket';
send({ type: 'token.move', id, x: Math.round(x), y: Math.round(y) });
```

Der Client ändert Server-Zustand nie lokal „auf Verdacht“; sichtbar wird eine Änderung, wenn der `upsert` zurückkommt.
UI-Texte kommen aus `apps/client/src/i18n` (`t('key')`), siehe [Entwicklung](Entwicklung.md).

## PixiJS-Karte

`apps/client/src/components/MapView.tsx` plus `components/map/`:

- `MapView` (React) legt ein `Application` an, erzeugt einen `MapRenderer` und abonniert den Store:
  `useGame.subscribe((s) => renderer.render(s))`. React rendert nur Hülle, Werkzeugleiste und Hinweise;
  die Karte zeichnet der Renderer imperativ.
- Import `pixi.js/unsafe-eval`, weil die CSP kein `'unsafe-eval'` erlaubt.
- Ebenen in `world` (von unten): `mapLayer` (Kartenbild), `grid`, `tokenLayer` (`TokenView` je Figur),
  `fog.root` (`FogLayer`), `preview` (Nebelform in Arbeit), `measureLayer.root` (`MeasureLayer`, Lineal).
- `FogLayer.ts`: zeichnet den Nebel per Canvas 2D als eine Textur (max. 2048 px); die Spielleitung sieht ihn halbtransparent.
  Neu gezeichnet wird nur, wenn sich das `Scene`-Objekt oder die Rolle ändert.
- Werkzeuge (`MapTool`): `pan`, `ruler`, `fog-reveal-rect`, `fog-hide-rect`, `fog-reveal-poly`, `fog-hide-poly`.
  Nebel schickt `fog.update` mit `add: { op, points }`.
- Figuren ziehen sendet `token.move` höchstens alle 80 ms und am Ende der Bewegung.
- Touch: Zwei-Finger-Zoom über `lib/pinch.ts` (getestet in `apps/client/test/pinch.test.ts`).
- Für e2e-Tests hängt `window.__vtt` (Store) und `window.__vttMap` (Renderer, z. B. `worldToPage(x, y)`) am Fenster.
- Würfel-Animation: `Dice3D.tsx` / `lib/dice3d.ts` (three.js, nur Anzeige; das Ergebnis kommt vom Server).

Nicht vorhanden (Stand main): Zeichnen/Markieren auf der Karte, Ping, Sprach-/Videochat.

← [Startseite](Home.md)
