# Entwicklung

## Voraussetzungen

Node.js ≥ 22.13 (wegen `node:sqlite`), `npm install` im Repo-Root (Workspaces `packages/*`, `apps/*`).

## Befehle

```bash
npm run dev       # Server (tsx watch) + Client (Vite): http://localhost:5173
npm run demo      # bauen + starten: http://localhost:3000
npm run build     # nur Client bauen (apps/client/dist)
npm start         # Server in Produktionsmodus (liefert gebauten Client aus)
npm run lint      # eslint .
npm run typecheck # tsc für shared, server, client
npm test          # vitest run
npm run check     # lint + typecheck + test (das läuft vor jedem PR)
npm run e2e       # Playwright, baut den Client vorher
npm run format    # prettier --write .
npm run passwort  # vergessenes SL-Passwort neu setzen (apps/server/src/passwort.ts)
npm run wiederherstellen -- <Datei> # Vollsicherung zurückspielen (apps/server/src/wiederherstellen.ts)
npm run wiki:bilder # Wiki-Bilder (docs/wiki/bilder) neu erzeugen, baut den Client vorher
```

Prettier-Einstellungen (`.prettierrc.json`): einfache Anführungszeichen, Semikolon, 100 Zeichen, `trailingComma: all`.
ESLint ignoriert ungenutzte Variablen mit Unterstrich-Präfix (`_hidden`).

Umgebungsvariablen (`apps/server/src/config.ts`, Liste in der README): `PORT`, `HOST`, `DATA_DIR`, `NODE_ENV`, `BACKUP*`,
`TRUST_PROXY`. Im Dev-Modus liegen die Daten in `./data`.

## Tests

### Vitest

Konfiguration `vitest.config.ts`: `packages/*/test/**/*.test.ts` und `apps/*/test/**/*.test.ts`, Umgebung `node`.

| Ort                     | Inhalt                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared/test/` | reine Logik: Würfel, Nebel, Messen, Regeln der Systeme, Kompendium                                                                                                                                |
| `apps/server/test/`     | `server.test.ts` (Konten, Sichtbarkeit, Figuren, Nebel, Dateien, Audio, Bibliothek, Export, Sprecher, Teilnehmer), `combat.test.ts`, `tables.test.ts`, `dice-comfort.test.ts`, `security.test.ts` |
| `apps/client/test/`     | `i18n.test.ts` (Schlüssel und Platzhalter de/en identisch), `pinch.test.ts`                                                                                                                       |

Servertests sind **Integrationstests**: `startServer()` baut die echte App mit temporärem Datenordner,
`Client.connect()` öffnet echte WebSockets (`apps/server/test/helpers.ts`). Muster siehe
[Sichtbarkeit](Sichtbarkeit.md#testmuster). Reine Funktionen (Würfel, Nebel, Kampf-Reihenfolge) testet man ohne Server.

Vorgehen laut Projektregeln: Test zuerst (rot), minimale Umsetzung (grün), aufräumen. Struktur Arrange-Act-Assert,
sprechende deutsche Testnamen (`'verbirgt fremde Figuren unter dem Nebel und zeigt aufgedeckte'`).

### Playwright (e2e)

- Dateien: `e2e/table.spec.ts` (ein ganzer Spielabend mit Spielleitung und Spieler in zwei Browser-Kontexten) läuft zuerst
  und richtet das Konto ein, danach je Bereich eine Datei (`zwielicht-….spec.ts` usw.).
- `playwright.config.ts`: ein Worker, Chromium, Locale `de-DE`, Port `4319`. Der `webServer` baut den Client und startet den
  Server mit `NODE_ENV=production`, `DATA_DIR=.e2e-data`. Mit `PW_CHROMIUM_PATH` lässt sich ein vorhandenes Chromium nutzen.
- Zugriff auf Interna im Browser: `window.__vtt` (Zustand-Store, `getState()`) und `window.__vttMap`
  (`worldToPage(x, y)` rechnet Kartenkoordinaten in Seitenpixel um, um Figuren per Maus zu ziehen).
- Texte werden über sichtbare deutsche Beschriftungen gefunden (`getByRole('button', { name: 'Konto anlegen' })`); wer UI-Texte
  ändert, muss die e2e-Selektoren mitziehen.

## Entwickler-Einblick (Debug)

Für Fehlersuche und automatische Tests, **nicht für den echten Spielbetrieb** (Logs enthalten dann
Spielernamen; Einladungs-Token werden maskiert):

- **Server**: `VTT_DEBUG=1` → Log-Level `debug` (überschreibbar mit `LOG_LEVEL`). Strukturierte JSON-Logs
  (pino): `ws verbunden`/`ws getrennt` (info), jede Aktion `ws aktion` mit `type` und `ms`, abgelehnte
  Aktionen `ws abgelehnt` mit `code`, ungültige Nachrichten `ws ungültig` (debug).
- **`GET /api/debug/state`** (nur mit `VTT_DEBUG`, sonst 404; nur angemeldete SL): eigene Abenteuer mit
  Verbindungszahl. `?adventure=<id>`: Verbindungen (Rolle, Name), Online-Liste, Zähler je Objektart, Kampf,
  Prozessdaten. Nur für die SL des Abenteuers, Spieler erfahren nichts.
- **Client**: `?debug=1` in der Adresse (merkt sich das Gerät, `?debug=0` schaltet aus; im Vite-Dev immer an).
  Dann `window.__vttDebug.state()` (Überblick), `.raw()` (ganzer Zustand), `.log('upsert')` (letzte 300
  WebSocket-Nachrichten), `.clear()`; jede Nachricht zusätzlich per `console.debug`.
- Playwright startet den Server mit `VTT_DEBUG=1 LOG_LEVEL=warn` (Beispiel in `e2e/table.spec.ts`).

## CI

`.github/workflows/ci.yml`, bei Push auf `main` und bei Pull Requests:

1. Job `check` (Ubuntu 24.04, Node 22): `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`,
   `npx playwright install --with-deps chromium`, `npm run e2e`. Bei Fehler wird `playwright-report` und `test-results`
   7 Tage als Artefakt gespeichert.
2. Job `docker`: `docker build -t vtt .`, Container starten und `/api/me` bis zu 30 s abfragen.

Gemergt wird erst bei grüner CI.

## Wiki und Bilder

- Quelle des Wikis: `docs/wiki/*.md`. `.github/workflows/wiki.yml` spiegelt die Seiten bei Push auf `main`
  per `scripts/wiki-sync.sh` ins GitHub-Wiki (Links `Seite.md` → `Seite`, Bilder `bilder/x.webp` → raw-URL des Wikis).
- Bilder: `docs/wiki/bilder/*.webp`, erzeugt von `scripts/wiki-bilder/bilder.spec.ts` (eigene Playwright-Konfiguration,
  Port `4320`, `DATA_DIR=.wiki-data`). Das Skript spielt mit Beispielinhalten einen kurzen Abend (SL, Spieler, Handy)
  und fotografiert unterwegs. Ein Bild wird nur überschrieben, wenn sich mehr als 1 % der Pixel merklich ändern
  (Uhrzeiten und Würfelzahlen gelten als Rauschen; `scripts/wiki-bilder/save.ts`).
- `.github/workflows/wiki-bilder.yml` läuft bei Änderungen an Client, Server, `packages/shared` oder am Skript auf `main`,
  committet geänderte Bilder direkt auf `main` und startet danach den Wiki-Abgleich. Manuell: „Run workflow“.
- Neues Bild: Schritt in `bilder.spec.ts` mit `saveShot(page, 'name')`, dann `![Beschreibung](bilder/name.webp)` in die Seite.
  Bei geänderten UI-Texten die Selektoren dort mitziehen (sonst schlägt der Workflow fehl).

## Code-Konventionen

- **TypeScript überall**, `any` vermeiden, Eingaben von außen sind `unknown` und werden mit zod geparst.
- **Immutability:** nie vorhandene Objekte ändern, immer neue erzeugen (Spread). Beispiele: `advance`/`retreat`/`patch` in
  `apps/server/src/combat.ts` und die Audio-Funktionen in `packages/shared/src/audio.ts` geben neue Zustände zurück;
  der Client-Store ersetzt Einträge per `{ ...current, [id]: item }`.
- **Server = Wahrheit:** Der Client rechnet nichts Spielentscheidendes selbst. Würfeln nur auf dem Server.
  Ausnahme echte Würfel (`ownDice`): Neue Würfe eines Spielers nehmen `throwDice(hand, …)` aus `handDice.ts`, bevor
  irgendetwas gebucht oder gesendet ist; die Nachricht bekommt `...handShape` und steht in `HAND_TYPES`.
  Die Frage lässt sich gratis abbrechen: Sie darf nur zeigen, was der Werfende schon weiß, sonst immer fragen (Gegenzauber).
- **Validierung an der Grenze:** jede neue Nachricht bekommt ein zod-Schema mit Grenzen ([Protokoll](Protokoll.md)).
  SQL nur mit Platzhaltern (`?`).
- **Sichtbarkeit:** jede neue Nachricht/Entität braucht eine Regel und einen Test ([Sichtbarkeit](Sichtbarkeit.md)).
- **Sprecher:** Spieler dürfen nur eigene Charaktere als Sprecher nutzen (serverseitig in `speakerName`).
- **Würfel-Schreibweise:** in der Anzeige `W` statt `d` (Deutsch), `d` (Englisch); Hilfen `diceExpr`/`describeDice` in
  `apps/client/src/i18n/index.ts`. Der Parser akzeptiert beides.
- **Dateien klein halten** (typisch 200–400 Zeilen, Obergrenze etwa 800), Funktionen unter ca. 50 Zeilen, frühe `return`s
  statt tiefer Verschachtelung, benannte Konstanten statt Magic Numbers (z. B. `FOG_MAX_SHAPES`, `MAX_COMBATANTS`).
- **Keine `console.log`** im Produktivcode; der Server loggt über Fastify (`app.log`).
- **Keine fremden Assets, keine CDNs:** Beispielinhalte entstehen im Code (`apps/server/src/samples.ts`), Schriften kommen
  lokal über `@fontsource`. Zur Laufzeit ruft die App keinen externen Server auf (die CSP erlaubt es auch nicht).
- **Commits** auf Deutsch, Format `<typ>: <Beschreibung>` (feat, fix, refactor, docs, test, chore, perf, ci).

### i18n: `de.ts` und `en.ts`

Alle UI-Texte stehen zentral in `apps/client/src/i18n/de.ts` (Objekt `de`; der Typ `Dict` wird daraus abgeleitet)
und in `apps/client/src/i18n/en.ts` (`export const en: Dict`). **Beide Dateien immer zusammen ändern.**
Fehlt ein Schlüssel in `en.ts`, schlägt `npm run typecheck` fehl; zusätzlich prüft `apps/client/test/i18n.test.ts`
gleiche Schlüssel und gleiche Platzhalter (`{name}`).

Neuen UI-Text hinzufügen:

1. Schlüssel samt deutschem Text in `de.ts` eintragen (Platzhalter in geschweiften Klammern).
2. Gleichen Schlüssel mit englischem Text in `en.ts` eintragen, dieselben Platzhalter.
3. Im Code `t('schluessel')` bzw. `t('schluessel', { name })` aus `apps/client/src/i18n` verwenden, keine festen Strings in Komponenten.

```ts
// de.ts
fogHintRect: 'Rechteck aufziehen · Esc: Werkzeug beenden',
// en.ts
fogHintRect: 'Drag a rectangle · Esc: leave tool',
// Komponente
<div className="map-hint">{t('fogHintRect')}</div>
```

Texte werden beim Laden gewählt (Browsersprache oder `localStorage['vtt.lang']`); `switchLang()` lädt die Seite neu.
Fehlermeldungen des **Servers** sind aktuell deutsch und liegen im Servercode (nicht in `de.ts`).

### Datenbank-Migration

Jede Schemaänderung muss für bestehende Datenbanken funktionieren (`apps/server/src/db.ts`):

1. Spalte bzw. Tabelle in `SCHEMA` ergänzen (`CREATE TABLE IF NOT EXISTS …`; neue Tabellen sind damit auch für alte
   Datenbanken abgedeckt).
2. Für eine neue **Spalte** in einer bestehenden Tabelle zusätzlich in `migrate()`:

   ```ts
   ensureColumn(db, 'scenes', 'fog', `fog TEXT NOT NULL DEFAULT '{"enabled":false,"shapes":[]}'`);
   ```

   `ensureColumn` prüft per `PRAGMA table_info` und führt `ALTER TABLE … ADD COLUMN` nur aus, wenn die Spalte fehlt.
   Der `DEFAULT` muss für vorhandene Zeilen sinnvoll sein.

3. Mapper in `repo.ts` tolerant halten (`parseJson` mit Fallback, `r.col ?? Standard`).
4. `exporter.ts` anpassen, wenn das Feld zum Abenteuer gehört (Exportformat ist versioniert: `FORMAT`, `VERSION`).
5. Test mit einer alten Datenbank bzw. Verhalten ohne den neuen Wert.

Vor jedem Umbau sichert `openDb` die Datenbank von selbst (`vtt-vor-umbau-….sqlite`). Ob einer ansteht, erkennt es am
Vergleich mit einer frisch angelegten Datenbank: Fehlende Tabellen, Spalten, Indizes und Trigger zählen. Ändert eine
Migration nur Inhalte, fällt das nicht auf; dann `needsUpgrade` erweitern. Der Umbau läuft in einer Transaktion.
Es gibt kein Down-Migrationsskript; zurück geht es über die Sicherung.

### Neue Version

1. `APP_VERSION` in `packages/shared/src/version.ts` und `version` in allen vier `package.json` erhöhen (`npm install` zieht `package-lock.json` nach).
2. Oben in `apps/client/src/i18n/changelog.ts` eine Ausgabe ergänzen (deutsch und englisch), die deutsche Fassung wortgleich in `CHANGELOG.md`.
3. Tests prüfen, dass Nummern und Listen zusammenpassen.

### Neue Bogen-Vorlage

Vorlagen liegen in `packages/shared/src/sheets.ts` im Array `SHEET_TEMPLATES` (derzeit `free`, `dnd5e`, `coc7`,
`deltagreen`, `shadowdark`, `morkborg`). Eine Vorlage bringt nur Felder mit; Regeln stehen in eigenen Modulen in `packages/shared/src/`.

```ts
{
  id: 'meinsystem',               // eindeutig, ≤ 40 Zeichen (character.create prüft isTemplateId)
  name: 'Mein System',
  sections: [
    {
      title: 'Attribute',
      fields: [
        num('kraft', 'Kraft', 'd20+@'),   // Würfel-Knopf; @ = Feldwert
        pct('geschick', 'Geschick'),       // d100 gegen den Wert (≤ Wert = Erfolg)
        text('klasse', 'Klasse'),
        area('notizen', 'Notizen'),
      ],
    },
    { title: 'Kampf', fields: [num('init', 'Initiative', 'd20+@')] },
  ],
},
```

Helfer: `text`, `num(key, label, roll?)`, `area`, `pct`. `key` ist der Speicherschlüssel in `Character.values` und darf später
nicht umbenannt werden (sonst verlieren bestehende Bögen den Wert). Ein Feld mit dem Schlüssel **`init`** wird für
`combat.roll` verwendet (`fieldRollExpression`), sonst gilt `d20`. Danach:

1. Beschriftungen sind im Template selbst (Deutsch); sie stehen nicht in `de.ts`.
2. Den Namen im Auswahlmenü prüft man im Browser unter „Charaktere“.
3. Test in `packages/shared/test/` ergänzen, wenn das Template eine Besonderheit hat (z. B. Würfelausdruck).
4. README (Liste der Vorlagen) aktualisieren.

## PR-Ablauf

1. Branch vom aktuellen `main`.
2. Test zuerst, dann Umsetzung ([Protokoll](Protokoll.md#neue-nachricht-ergänzen) bzw. [Sichtbarkeit](Sichtbarkeit.md#checkliste-neue-nachricht-oder-entität)).
3. UI-Texte in `de.ts` **und** `en.ts`; DB-Änderung mit Migration; README/Wiki aktualisieren, wenn sich Verhalten ändert.
4. `npm run check` (und `npm run e2e` bei Änderungen am Nutzerfluss) lokal grün.
5. Review durch den passenden Agenten: `typescript-reviewer` bzw. `react-reviewer`; bei Auth-, Upload- oder
   WebSocket-Änderungen zusätzlich `security-reviewer` (Agenten in `.claude/agents/`).
6. PR auf Deutsch öffnen: Zusammenfassung der Änderungen (gesamte Historie, nicht nur der letzte Commit) und Testplan.
7. Merge erst bei grüner CI (Job `check` und `docker`).

Hinweise zum Betrieb stehen in der `README.md`; Fahrplan und offene Ideen in `docs/ROADMAP.md`.

← [Startseite](Home.md)
