# QA-Liste

Laufende Liste aus Testdurchläufen (SL + 2 Spieler, headless, Desktop 1400×900 und Tablet 820×1180).
Status: ✅ behoben · 🔧 in Arbeit · 📝 offen · 💡 Idee

## 2026-12-02

| #   | Bereich         | Fund                                                                                                                                                                            | Status |
| --- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Seitenleiste    | SL hat 9 Reiter in einer Zeile → Beschriftungen abgeschnitten („Proto…“, „Hand…“, „Chara…“, „Tabell…“). Jetzt Raster (5 + 4).                                                   | ✅     |
| 2   | Kartenwerkzeuge | Häkchen „Nebel“ (und andere Werkzeug-Häkchen) standen über statt neben der Beschriftung (globale `label`-Spalte schlug durch).                                                  | ✅     |
| 3   | Spieler         | Gleiche Namen möglich (z. B. dreimal „Alex“) → in Flüstern, „Gehört“ und Figur zuweisen nicht unterscheidbar. Jetzt „Alex 2“ usw. (Beitritt + Umbenennen).                      | ✅     |
| 4   | Start           | Spieler, der `/` öffnet, sieht nur die SL-Anmeldung, kein Weg zurück an seinen Tisch. Jetzt Kasten „Zurück an deinen Tisch“.                                                    | ✅     |
| 5   | Texte           | Anmeldeseite sagte „Spielleiter“, Rest der UI „Spielleitung“.                                                                                                                   | ✅     |
| 6   | Uhren           | Knopf hieß nur „Uhr“ (klingt nach Uhrzeit), Feld „Felder“ (wie Rasterfelder). Jetzt „Fortschrittsuhr“ und „Abschnitte“.                                                         | ✅     |
| 7   | Uhren           | Formular „Neue Uhr“ lag unter Kampfleiste/Monster-Zug-Box.                                                                                                                      | ✅     |
| 8   | Musik           | Knöpfe ▶ 🌲 🔔 ohne Erklärung (Tooltip fehlt auf Tablet); zwei Regler „Lautstärke für alle“. Jetzt Legende + „Geräusche: Lautstärke für alle“.                                  | ✅     |
| 9   | Tabellen        | „0 Einträge“ brach in zwei Zeilen um.                                                                                                                                           | ✅     |
| 10  | Figur           | Feld „Gehört“ → „Gehört zu“.                                                                                                                                                    | ✅     |
| 11  | Figur           | Figur anklicken bearbeitet sie nur im Reiter „Szene“; ist ein anderer Reiter offen, passiert scheinbar nichts. Jetzt Hinweis „Skelett ✎ Bearbeiten“ unten rechts auf der Karte. | ✅     |
| 12  | Handy           | Spielerliste in der Kopfzeile brach nicht um → Seite breiter als Bildschirm (390 px), Knöpfe teils verdeckt.                                                                    | ✅     |
| 13  | Übersicht       | Sprach-Umschalter (fest oben rechts) verdeckte Name und „Abmelden“ der SL. Jetzt in der Kopfzeile.                                                                              | ✅     |
| 14  | Übersicht       | Häkchen „Mit Beispielkarte …“ lief auf dem Handy über den Rand.                                                                                                                 | ✅     |
| 15  | Würfeln         | Ungültiger Ausdruck („quatsch“) → verständliche Meldung, ok.                                                                                                                    | ✅ ok  |
| 16  | Server          | Strg+C / `docker stop` hing, solange ein Browser verbunden war (offene WebSockets blockierten `server.close`). Jetzt `preClose` beendet sie, 5 s Notausstieg.                   | ✅     |
| 17  | Figur           | Feld „Gehört zu“ brach im Figuren-Formular um.                                                                                                                                  | ✅     |
| 18  | Karte           | Figur ohne Bild auf leerer Szene: Namensschild winzig (≈6 px), unlesbar.                                                                                                        | 📝     |
| 19  | Handy           | Nebel-Werkzeuge (6 Knöpfe) und Monster-Zug-Box verdeckten fast die ganze Karte. Jetzt einklappbar „Nebel-Werkzeuge ▾“, auf schmalen Bildschirmen eingeklappt, Knöpfe kleiner.   | ✅     |
| 20  | Handy           | Initiative-Leiste lag über dem Uhr-Knopf, Namen abgeschnitten. Jetzt darunter in voller Breite.                                                                                 | ✅     |
| 21  | Karte           | 3D-Würfel landete über den Werkzeug-Knöpfen. Jetzt liegt die Leiste darüber.                                                                                                    | ✅     |
| 22  | Vorschau        | Spieler sahen nur graues Raster: Vorschau hängte `?f=` an `data:`-URL. Echter Server liefert gleiche Detailtiefe (geprüft). Fix im Vorschau-Bau.                                | ✅     |
