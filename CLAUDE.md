# CLAUDE.md – Spieltisch (VTT-demo)

Kostenloser, selbst betreibbarer virtueller Spieltisch für Pen-&-Paper-Runden (D&D 5e, Call of Cthulhu,
Delta Green, Shadowdark, Mörk Borg, frei). Spieler ohne Konto per Einladungslink, Spielleitung mit Passwort.
Details für Menschen: `README.md`.

## Arbeitsweise

- **Caveman ultracave** (maximale Einsparung) immer an: knapp, Fragmente, jede Info einmal. Code, Befehle,
  Pfade, Fehlermeldungen bleiben exakt. Sicherheitswarnungen, irreversible Schritte und Rückfragen an Max
  in normalen Sätzen. Eingestellt über `.caveman.json` und `.claude/settings.json` (Plugin `caveman@caveman`).
- Max schreibt Deutsch → Antworten, UI-Texte, Commits, PR-Texte auf Deutsch.
- PRs: eigenständig öffnen **und mergen**, Max nie fragen. Merge erst bei grüner CI.
- Lokale Arbeit auf Max' Windows-Rechner: `G:\Repos` nutzen (viel Platz).
- ECC: kuratierte Auswahl in `.claude/` (siehe `.claude/ECC-NOTICE.md`). Vor PR: Agent `typescript-reviewer`
  bzw. `react-reviewer`; bei Auth/Upload/WebSocket-Änderungen zusätzlich `security-reviewer`.

## Stack

npm-Workspaces, TypeScript überall, Node ≥ 22.13 (eingebautes `node:sqlite`).

```
packages/shared   Typen, zod-Nachrichtenprotokoll (protocol.ts), Würfel-Parser (dice.ts), Bogen-Vorlagen (sheets.ts)
apps/server       Fastify + ws, SQLite (db.ts/repo.ts), sharp (WebP), Export/Import ZIP
apps/client       React + PixiJS (Karte) + Zustand, Vite
e2e               Playwright: SL + Spieler in zwei Browsern
```

## Befehle

```bash
npm run dev      # Server + Client (http://localhost:5173)
npm run demo     # bauen + starten (http://localhost:3000)
npm run check    # lint + typecheck + vitest
npm run e2e      # Playwright (baut Client vorher)
npm run format   # prettier
```

CI (`.github/workflows/ci.yml`): lint, typecheck, test, e2e, Docker-Build mit Startprobe.

## Invarianten (nicht brechen)

- Server = einzige Quelle der Wahrheit. Client schickt Aktionen per WebSocket; Server validiert (zod),
  prüft Rechte, speichert, verteilt **pro Empfänger gefiltert** (`apps/server/src/visibility.ts`).
- SL-Geheimnisse (versteckte Figuren, Notizen, verdeckte Handouts, verdeckte Würfe) verlassen nie den
  Server Richtung Spieler. Jede neue Nachricht/Entität braucht Sichtbarkeitsregel + Test.
- D&D-Regelstand (2014/2024) je Abenteuer: Unterschiede nur in `packages/shared/src/edition.ts` (`rulesOf(edition)`), nie `edition === '2024'` in der Regellogik.
- Würfeln nur auf dem Server. Einzige Ausnahme: echte Würfel (Recht `ownDice`, Vorgabe aus): Der Client liefert nur die Augen,
  der Server prüft Recht, Anzahl und Bereich (`apps/server/src/handDice.ts`) und rechnet alles Weitere; Eintrag „von Hand“. Deutsche Schreibweise `W` statt `d` in der Anzeige.
- Alle UI-Texte zentral in `apps/client/src/i18n/de.ts` + `en.ts`; Bogen-Texte englisch in `i18n/sheets-en.ts`.
- Server-Fehler nur mit Code (`CodedError`, Texte de/en in `packages/shared/src/errors.ts`); Client übersetzt per `localizeError`.
- Spieler dürfen nur eigene Charaktere als Sprecher nutzen (serverseitig geprüft).
- DB-Änderungen: kleine Migration für bestehende Datenbanken mitliefern.
- Keine fremden Bilder/Assets; Beispielinhalte im Code erzeugt. Schriften lokal via `@fontsource` (SIL OFL).
- Sounds: per Web Audio erzeugt (`lib/sfxSynth.ts`) oder nur CC0/eigene Aufnahmen, jede Datei in `assets/sounds/CREDITS.md`.
- Kein externer Server zur Laufzeit (keine CDNs, kein Tracking).

## Stand (2026-12-24)

- Version 1.3. Fortschritt und Nummern: `docs/ROADMAP.md` (Phasen 1–12, #1–#215 umgesetzt, Reste je Punkt unter „Offen“; Phase 13 ab #216 läuft).
- Neue Version: Schritte in `docs/wiki/Entwicklung.md` (Nummer, `CHANGELOG.md` und `i18n/changelog.ts` gehören zusammen, Test prüft).
- Umbau der Datenbank: `apps/server/src/db.ts` vergleicht mit frischem Schema und sichert vorher (`backup.ts`).
- Licht/Wände/Sichtlinien zeichnet der Client; Server filtert trotzdem pro Spieler (Kartenbild eingebrannt, Figuren/Wände nach Sicht: `apps/server/src/sight.ts`).
- Bewusst nicht: Sprach-/Videochat.
- Lizenz: MIT.
