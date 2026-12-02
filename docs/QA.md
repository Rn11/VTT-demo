# QA-Liste

Laufende Liste aus Testdurchläufen (SL + 2 Spieler, headless, Desktop 1400×900 und Tablet 820×1180).
Status: ✅ behoben · 🔧 in Arbeit · 📝 offen · 💡 Idee

## 2026-12-02

| #   | Bereich         | Fund                                                                                                                                                                                               | Status |
| --- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Seitenleiste    | SL hat 9 Reiter in einer Zeile → Beschriftungen abgeschnitten („Proto…“, „Hand…“, „Chara…“, „Tabell…“). Jetzt Raster (5 + 4).                                                                      | ✅     |
| 2   | Kartenwerkzeuge | Häkchen „Nebel“ (und andere Werkzeug-Häkchen) standen über statt neben der Beschriftung (globale `label`-Spalte schlug durch).                                                                     | ✅     |
| 3   | Spieler         | Gleiche Namen möglich (z. B. dreimal „Alex“) → in Flüstern, „Gehört“ und Figur zuweisen nicht unterscheidbar. Jetzt „Alex 2“ usw. (Beitritt + Umbenennen).                                         | ✅     |
| 4   | Start           | Spieler, der `/` öffnet, sieht nur die SL-Anmeldung, kein Weg zurück an seinen Tisch. Jetzt Kasten „Zurück an deinen Tisch“.                                                                       | ✅     |
| 5   | Texte           | Anmeldeseite sagte „Spielleiter“, Rest der UI „Spielleitung“.                                                                                                                                      | ✅     |
| 6   | Uhren           | Knopf hieß nur „Uhr“ (klingt nach Uhrzeit), Feld „Felder“ (wie Rasterfelder). Jetzt „Fortschrittsuhr“ und „Abschnitte“.                                                                            | ✅     |
| 7   | Uhren           | Formular „Neue Uhr“ lag unter Kampfleiste/Monster-Zug-Box.                                                                                                                                         | ✅     |
| 8   | Musik           | Knöpfe ▶ 🌲 🔔 ohne Erklärung (Tooltip fehlt auf Tablet); zwei Regler „Lautstärke für alle“. Jetzt Legende + „Geräusche: Lautstärke für alle“.                                                     | ✅     |
| 9   | Tabellen        | „0 Einträge“ brach in zwei Zeilen um.                                                                                                                                                              | ✅     |
| 10  | Figur           | Feld „Gehört“ → „Gehört zu“.                                                                                                                                                                       | ✅     |
| 11  | Figur           | Figur anklicken bearbeitet sie nur im Reiter „Szene“; ist ein anderer Reiter offen, passiert scheinbar nichts. Jetzt Hinweis „Skelett ✎ Bearbeiten“ unten rechts auf der Karte.                    | ✅     |
| 12  | Handy           | Spielerliste in der Kopfzeile brach nicht um → Seite breiter als Bildschirm (390 px), Knöpfe teils verdeckt.                                                                                       | ✅     |
| 13  | Übersicht       | Sprach-Umschalter (fest oben rechts) verdeckte Name und „Abmelden“ der SL. Jetzt in der Kopfzeile.                                                                                                 | ✅     |
| 14  | Übersicht       | Häkchen „Mit Beispielkarte …“ lief auf dem Handy über den Rand.                                                                                                                                    | ✅     |
| 15  | Würfeln         | Ungültiger Ausdruck („quatsch“) → verständliche Meldung, ok.                                                                                                                                       | ✅ ok  |
| 16  | Server          | Strg+C / `docker stop` hing, solange ein Browser verbunden war (offene WebSockets blockierten `server.close`). Jetzt `preClose` beendet sie, 5 s Notausstieg.                                      | ✅     |
| 17  | Figur           | Feld „Gehört zu“ brach im Figuren-Formular um.                                                                                                                                                     | ✅     |
| 18  | Karte           | Figur ohne Bild auf leerer Szene: Namensschild winzig (≈6 px), unlesbar. Behoben in #41.                                                                                                           | ✅     |
| 19  | Handy           | Nebel-Werkzeuge (6 Knöpfe) und Monster-Zug-Box verdeckten fast die ganze Karte. Jetzt einklappbar „Nebel-Werkzeuge ▾“, auf schmalen Bildschirmen eingeklappt, Knöpfe kleiner.                      | ✅     |
| 20  | Handy           | Initiative-Leiste lag über dem Uhr-Knopf, Namen abgeschnitten. Jetzt darunter in voller Breite.                                                                                                    | ✅     |
| 21  | Karte           | 3D-Würfel landete über den Werkzeug-Knöpfen. Jetzt liegt die Leiste darüber.                                                                                                                       | ✅     |
| 22  | Vorschau        | Spieler sahen nur graues Raster: Vorschau hängte `?f=` an `data:`-URL. Echter Server liefert gleiche Detailtiefe (geprüft). Fix im Vorschau-Bau.                                                   | ✅     |
| 23  | Sicherheit      | Leck: Nach Szenenwechsel lieferte `/api/assets/:id` Spielern die Karte einer vernebelten Szene unverhüllt (ID war bekannt). Jetzt 404, Test.                                                       | ✅     |
| 24  | Sicherheit      | Spieler konnten beliebig viele Charaktere anlegen (Datenbank vollmüllen). Jetzt max. 20 je Spieler.                                                                                                | ✅     |
| 25  | Sicherheit      | Unbegrenzt viele WebSocket-Verbindungen je Person (jede lädt Gesamtzustand, eigenes Aktionsbudget). Jetzt max. 10, sonst Code 4429.                                                                | ✅     |
| 26  | Sicherheit      | ZIP-Bombe beim Import: wenige KB entpackten sich zu GB im Speicher. Jetzt Größenprüfung vor dem Entpacken (64 MB je Datei, 600 MB gesamt).                                                         | ✅     |
| 27  | Sicherheit      | Dunkelheit/Licht wird nur im Client gezeichnet: Spieler bekommen die volle Karte und könnten sie per Entwicklerwerkzeug sehen. Offen, ggf. später wie Nebel serverseitig einbrennen.               | 📝     |
| 28  | Sicherheit      | Ändert die SL eine versteckte Figur, bekommen Spieler ein `remove` mit deren ID (verrät nur, dass es etwas Verstecktes gibt). Gering, offen.                                                       | 📝     |
| 29  | Last            | Nebelkarte: Limit 60/min je IP. Gruppe im selben WLAN (8 Spieler) bekam nach wenigen Nebel-Pinselstrichen 429, Karte weg. Jetzt 120/min je Spieler.                                                | ✅     |
| 30  | Last            | Nebelkarte 7000×5000: jedes Neuberechnen 5,3 s (WebP-Dekodieren + Kodieren). Jetzt Rohbild im Speicher (max. 40 MP, 5 min) + JPEG: 0,9 s je Nebeländerung, erster Abruf für 8 Spieler 5,0 → 2,4 s. | ✅     |
| 31  | Last            | Lasttest 8 Spieler × 10 Züge/s + Würfe + Nebel: Zug-Latenz p50 2,5 ms, p95 8 ms, p99 37 ms. Kein Engpass.                                                                                          | ✅ ok  |
| 32  | Karte           | Sehr große Karten (> 4096 px) überschreiten auf älteren Handys die maximale Texturgröße. Offen: verkleinerte Fassung für schwache Geräte.                                                          | 📝     |
| 33  | Verbindung      | Ohne Verbindung gesendete Aktionen verschwanden still, Chat-Text war weg. Jetzt Hinweis „nicht gesendet“, Text bleibt stehen (e2e-Test).                                                           | ✅     |
| 34  | Verbindung      | Handy aus dem Standby / Netz zurück: bis zu 10 s Warten oder tote, scheinbar offene Verbindung. Jetzt sofort neu verbinden (nach > 20 s Hintergrund immer), Aufbau-Timeout 10 s.                   | ✅     |
