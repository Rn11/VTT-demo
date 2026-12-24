# Tablet und Sprache

## Touch

<img src="bilder/handy.webp" width="300" alt="Spieltisch am Handy (Spielersicht)">

- Ein Finger: Karte verschieben. Zwei Finger: zoomen (Hinweis „Ein Finger: Karte verschieben · Zwei Finger: zoomen“).
- **Lange drücken** (halbe Sekunde, Finger still) öffnet auf Karte oder Figur das Menü: **Bearbeiten**, **Vor Spielern verstecken**, **Löschen**, **Kopieren** und **Hier einfügen** (nur Spielleitung), **Zur Auswahl hinzufügen** bzw. **Aus der Auswahl nehmen**, **Signal setzen**. Finger liegen lassen und weiterziehen: Das Menü schließt, der Finger wird zum **Zeigestock**. Mehrere Figuren wählen: erste antippen, jede weitere lange drücken und hinzufügen. Mit der Maus öffnet ein Rechtsklick dasselbe Menü. Für die Spielleitung gibt es das Menü auch an Objekten, Lichtern und Türen; kurzes Antippen öffnet eine Tür wie bisher.
- Zoom (`apps/client/src/lib/pinch.ts`): Der Punkt unter der Fingermitte bleibt stehen. Maßstab zwischen 0,05 und 5.
- Ton: Knopf **Ton an** per Tipp.
- Würfel-Anzeige **3D** gilt nur auf diesem Gerät.
- Kompendium: Einträge am Griff ⠿ mit dem Finger auf Figur oder Bogen ziehen, siehe [Kompendium](Kompendium.md#per-ziehen-verteilen).
- Auf Touch-Geräten (`pointer: coarse`) sind Knöpfe größer (mind. 40 px, Reiter 44 px), Eingabefelder haben 16 px Schrift (kein automatischer iOS-Zoom). Unter 900 px Breite steht die Seitenleiste unter der Karte (`styles.css`).

## Lesbarkeit

Unter **Mehr** (drei Punkte in der Kopfzeile), gilt nur für dieses Gerät:

- **Schriftgröße**: Normal, Groß (115 %), Sehr groß (130 %). Wirkt auf die ganze Oberfläche und die Namensschilder auf der Karte.
- **Hoher Kontrast**: schwarzer Grund, hellere Schrift, deutlicher Rahmen um das gewählte Feld. Ohne eigene Wahl folgt der Schalter dem Betriebssystem.
- **Muster statt nur Farben**: Der Ring zeigt die Haltung als Form (Freund Punkte, neutral Striche, Feind Zacken). LP-Balken werden blau, gelb, orangerot und sind ab der Hälfte gestreift, ab einem Viertel dicht gestreift; temporäre LP sind weiß.

## Figur antippen am Handy

Die gewählte Figur steht in einer schmalen Zeile über der Karte. **▴** klappt LP, Höhe, Licht, Stockwerk und „Bewegung zurück“ auf, **▾** wieder zu. Das Feld bleibt beim Wechsel der Figur offen, nimmt höchstens die halbe Karte ein und lässt sich rollen.

## Kampf am Handy

- **Eigener Wurf:** Würfelst du im Reiter **Kampf** oder im Bogen, erscheint das Ergebnis ein paar Sekunden über der Karte (Summe, Ziel, Treffer, Schaden). Antippen zeigt den Eintrag im Protokoll.
- **Zu meiner Figur** (Rahmen mit Punkt in den Kartenwerkzeugen, nur Spieler, auch am Rechner): schiebt die Karte auf deine Figur und holt sie heran. Bei mehreren Figuren zuerst die am Zug, nochmal drücken wechselt zur nächsten.
- Betrittst du eine große Szene, steht deine Figur am Handy gleich in der Mitte.

## Als App auf dem Handy

Alles unter **Mehr** (drei Punkte in der Kopfzeile), jeder Schalter gilt nur für dieses Gerät:

- **Auf den Startbildschirm legen**: startet den Spieltisch ohne Adresszeile. Auf dem iPhone über „Teilen“ und „Zum Home-Bildschirm“, sonst per Knopf oder Browser-Menü.
- Die App auf dem iPhone kennt deine Anmeldung aus Safari unter Umständen nicht. Bitte die SL um deinen persönlichen Link und füge ihn in der App unter „Einladungslink oder persönlicher Link“ ein.
- **Vollbild**: blendet Adress- und Statuszeile aus (nicht auf dem iPhone).
- **Bildschirm bleibt an**: auf Handy und Tablet von Anfang an eingeschaltet, solange der Tisch zu sehen ist.
- **Ton und Vibration, wenn ich dran bin**: bei „Du bist am Zug!“, offener Probe und offenem Rettungswurf. Der Hinweis erscheint unten auf dem Bildschirm; antippen führt zu deiner Figur bzw. zum Würfelknopf. Der Ton folgt der Lautstärke der Soundeffekte.
- **Browser-Meldung, wenn ich dran bin**: für den Fall, dass gerade eine andere App vorn ist. Kommt nur, solange der Tisch offen ist; legt das Handy ihn schlafen, meldet er sich erst beim Zurückkehren. Es gibt keinen Push-Dienst.

„Bildschirm bleibt an“ und Browser-Meldungen brauchen eine Adresse mit https, siehe [Hosting](Hosting.md).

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

## Eigenes Fenster (zweiter Bildschirm)

Der Knopf mit dem Pfeil aus dem Kasten öffnet am PC das **Protokoll**, einen offenen **Bogen** oder ein offenes **Handout** in
einem eigenen Browserfenster, das du auf den zweiten Bildschirm ziehen kannst. Am Handy fehlt der Knopf.

- Das Fenster aktualisiert sich live, zeigt nur, was du auch am Spieltisch siehst, und übersteht das Neuladen.
- Angriffe und Zauber von dort treffen die Figuren, die du am Spieltisch ausgewählt hast.
- Zauberflächen setzt du auf der Karte: Nach **Auf Karte setzen** geht es am Spieltisch weiter. Verweise springen ebenfalls dort.
- Töne, Würfelanimation und Hinweise laufen nur am Spieltisch.
- Meldet der Tisch „Der Browser hat das Fenster blockiert“, erlaube Pop-ups für die Seite.
- Höchstens zehn Fenster, Tabs und Geräte je Person und Abenteuer.
