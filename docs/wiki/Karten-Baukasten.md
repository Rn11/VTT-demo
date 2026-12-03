# Karten-Baukasten

Karten selbst bauen oder eine der Beispielkarten nehmen – ohne Grafikprogramm, ohne fremde Bilder.
Öffnen: Reiter **Szene** → **🧱 Karten-Baukasten** (nur Spielleitung).

## Start

- **Leere Karte:** Breite/Höhe (4–60 Felder) und Grund (Fels, Gras, Stein, Sand, Wasser).
- **Vorlagen:** Gewölbe, Höhle, Taverne, Waldlichtung, Dorf, Krypta, Lager, Küste, Turm.
  Mit 🎲 entsteht eine neue zufällige Variante (Gewölbe, Höhle, Wald, Dorf, Lager, Küste).
- **„… weiter bearbeiten“:** erscheint, wenn die gerade gewählte Szene im Baukasten entstanden ist.

## Werkzeuge

| Werkzeug | Taste | Wirkung                                                                                          |
| -------- | ----- | ------------------------------------------------------------------------------------------------ |
| Pinsel   | B     | Boden malen (Größe 1–5). Rechtsklick radiert.                                                    |
| Fläche   | R     | Rechteck mit Boden füllen.                                                                       |
| Raum     | M     | Rechteck mit Mauern; angrenzende Räume verbinden sich.                                           |
| Füllen   | F     | Zusammenhängende Fläche umfärben.                                                                |
| Tür      | D     | Klick in eine Maueröffnung setzt/entfernt eine Tür.                                              |
| Objekt   | O     | Tische, Fässer, Bäume, Fackeln … setzen (halbe Felder), Klick aufs Objekt entfernt, **Q** dreht. |
| Radierer | E     | Macht Fels und entfernt Objekte.                                                                 |

Strg+Z / Strg+Y: rückgängig / wiederholen.

## Speichern

- **Als neue Szene speichern:** Der Server zeichnet das Kartenbild (70 px je Feld) und legt eine Szene an.
- **Szene aktualisieren:** ersetzt Karte, Wände und Türen der Szene; Figuren, Nebel, Licht und Wetter bleiben.
- **Wände und Türen entstehen automatisch:** an jeder Kante zwischen Fels/Mauer/dichtem Wald und begehbarem Boden.
  Damit funktionieren Licht, Sichtlinien und Türen sofort.
- Der Bauplan bleibt an der Szene (nur für die SL abrufbar) und wandert mit Export/Import mit.

## Technik

- Bauplan-Format, Wände, Vorlagen und SVG-Zeichnung: `packages/shared/src/mapgen/` (läuft im Browser für die
  Vorschau und auf dem Server für das endgültige Bild).
- Server: `POST /api/adventures/:id/maps` (`apps/server/src/mapbuild.ts`), `GET …/scenes/:sceneId/layout`.
