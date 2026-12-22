# Tablet und Sprache

## Touch

<img src="bilder/handy.webp" width="300" alt="Spieltisch am Handy (Spielersicht)">

- Ein Finger: Karte verschieben. Zwei Finger: zoomen (Hinweis „Ein Finger: Karte verschieben · Zwei Finger: zoomen“).
- **Lange drücken** (halbe Sekunde, Finger still) öffnet auf Karte oder Figur das Menü: **Kopieren** und **Hier einfügen** (nur Spielleitung), **Zur Auswahl hinzufügen** bzw. **Aus der Auswahl nehmen**, **Signal setzen**. Mehrere Figuren wählen: erste antippen, jede weitere lange drücken und hinzufügen. Mit der Maus öffnet ein Rechtsklick dasselbe Menü.
- Zoom (`apps/client/src/lib/pinch.ts`): Der Punkt unter der Fingermitte bleibt stehen. Maßstab zwischen 0,05 und 5.
- Ton: Knopf **Ton an** per Tipp.
- Würfel-Anzeige **3D** gilt nur auf diesem Gerät.
- Kompendium: Einträge am Griff ⠿ mit dem Finger auf Figur oder Bogen ziehen, siehe [Kompendium](Kompendium#per-ziehen-verteilen).
- Auf Touch-Geräten (`pointer: coarse`) sind Knöpfe größer (mind. 40 px, Reiter 44 px), Eingabefelder haben 16 px Schrift (kein automatischer iOS-Zoom). Unter 900 px Breite steht die Seitenleiste unter der Karte (`styles.css`).

## Sprache

- Oberfläche auf Deutsch und Englisch. Texte: `apps/client/src/i18n/de.ts` und `en.ts`.
- Umschalten per Knopf in der Oberfläche; die Seite lädt neu. Die Wahl liegt im Browser (`localStorage`, Schlüssel `vtt.lang`).
- Ohne gespeicherte Wahl entscheidet die Browsersprache: `de-*` → Deutsch, sonst Englisch.
- Bleibt (noch) Deutsch:
  - Server-Fehlertexte, z. B. „Dieser Dateityp wird nicht unterstützt …“, „Das Bild konnte nicht gelesen werden.“
  - ZIP-Import-Fehler: „Die Datei ist kein gültiges ZIP-Archiv.“, „In der Datei fehlt adventure.json.“, „adventure.json hat ein unbekanntes Format.“
  - Bogen-Feldnamen (Vorlagen in `packages/shared/src/sheets.ts`, Projektvorgabe Deutsch).
- Technische Namen bleiben englisch: `adventure.json`, `files/` im ZIP.
- Würfel: `W` statt `d`, z. B. `2W6+3`, `W20`. `W100` und `d%` sind als Eingabe erlaubt.

← [Startseite](Home.md)
