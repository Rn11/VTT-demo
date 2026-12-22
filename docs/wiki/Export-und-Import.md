# Export und Import

Ein Abenteuer lässt sich als ZIP sichern und in einen anderen Spieltisch laden.

## Exportieren

- Übersicht: Knopf **Exportieren** beim Abenteuer.
- Ergebnis: ZIP-Datei mit dem Abenteuernamen.

## Importieren

- Übersicht: **Abenteuer importieren (ZIP)**.
- Das Abenteuer gehört danach dem importierenden Spielleitungs-Konto.
- Es entsteht ein neues Abenteuer mit neuen IDs und neuem Einladungslink.
- Ist der Import fehlgeschlagen, werden die schon geschriebenen Dateien gelöscht.

## Inhalt der ZIP

- `adventure.json` (Format `vtt-adventure`, Version 1):
  - Name und aktive Szene
  - Szenen: Karte, Größe, Raster, Maßstab und Einheit, Nebel, Reihenfolge
  - Spielfiguren (inkl. verdeckter)
  - Handouts (Titel, Text, Bild, Sichtbarkeit, Ordner)
  - Zufallstabellen
  - Notizen
  - Charaktere (Werte, eigene Felder, Schnellwürfe)
- `files/`: Bilder und Audiodateien des Abenteuers.

## Nicht enthalten

- Spieler und Protokoll.
- Einladungslink.
- Zuordnung von Figuren und Charakteren zu Spielern.

## Hinweise

- Spieler-Charaktere werden beim Import zu NSC (nur Spielleitung).
- Handouts mit „Ausgewählte Spieler“ werden zu „Niemand (noch verdeckt)“.
- Die ZIP enthält alles, auch Geheimnisse: verdeckte Figuren, Notizen und Handouts im Klartext. ZIP nicht unbedacht weitergeben.
- Bilder werden beim Import neu in WebP umgewandelt. Audio nur, wenn der Typ passt.
- Fehlt eine Datei im Speicher, wird sie beim Export still übersprungen.
- Der Export ist pro Abenteuer. Die tägliche Datenbank-Sicherung (`data/backups/`) enthält keine Uploads (README).
- Grenzen je Abenteuer (Auszug): 5000 Dateien, 1000 Szenen, 20000 Spielfiguren, 5000 Handouts, 5000 Notizen, 5000 Charaktere, 200 Zeilen pro Zufallstabelle.

← [Startseite](Home.md)
