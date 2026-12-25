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

## Kopieren (Vorlage)

- Übersicht: Knopf **Kopieren** beim Abenteuer, Namen eingeben.
- Gleicher Umfang wie Export und Import, ohne Umweg über eine ZIP: keine Spieler, kein Protokoll, neuer Einladungslink, Spieler-Charaktere werden zu NSC.
- Auch der nächste Termin wird nicht kopiert.

## Einzelnen Charakter mitnehmen

1. Bogen öffnen, **Als Datei sichern** (Besitzer und Spielleitung). Es entsteht `<Name>.vttchar`.
2. Im anderen Abenteuer oder auf dem anderen Server lädt die Spielleitung die Datei: **+ Neuer Charakter** → **Aus Datei laden**.
3. Der Bogen öffnet sich als NSC. Oben unter **Gehört zu** den Spieler wählen, erst dann sieht er ihn.

- Enthalten: Name, Vorlage (auch eine [eigene](Charakterboegen.md#eigene-vorlagen)), alle Werte, eigene Felder, Schnellwürfe, Inventar, Zauber, Zustände, Porträt.
- Nicht enthalten: Besitzer, Figuren auf der Karte, Begleiter, laufende Verwandlung (gesichert wird die eigene Gestalt).
- Die Datei ist lesbarer Text und lässt sich verändern: Als Spielleitung den Bogen nach dem Laden kurz prüfen. Der Server lehnt Ungültiges ab und wandelt das Porträt neu um.
- **Drucken** im Bogen öffnet den Druckdialog mit einer schlichten Fassung (nur Ausgefülltes); dort auch als PDF speicherbar.

## Eigene Kompendium-Einträge mitnehmen

Reiter **Kompendium** → **Eigenes Material**: aus den anderen eigenen Abenteuern übernehmen oder als ZIP sichern und einlesen. Mehr unter [Kompendium](Kompendium.md#eigenes-material-aus-anderen-abenteuern).

- Die Datei enthält alle eigenen Einträge, auch Monster, im Klartext, dazu ihre Bilder. Nicht an Spieler weitergeben.
- Texte aus gekauften Büchern sind nur für die eigene Runde gedacht; die Datei nicht veröffentlichen.

## Inhalt der ZIP

- `adventure.json` (Format `vtt-adventure`, Version 1):
  - Name und aktive Szene
  - Eigene Bogen-Vorlagen
  - Szenen: Karte, Größe, Raster, Maßstab und Einheit, Nebel, Reihenfolge, Ordner
  - Spielfiguren (inkl. verdeckter)
  - Bausteine
  - Handouts (Titel, Text, Bild, Sichtbarkeit, Ordner)
  - Personen und Orte samt SL-Teil und Anmerkungen (vom Verfasser bleibt nur der Name; nur einzelnen Spielern Gezeigtes ist im neuen Abenteuer verdeckt)
  - Hausregeln
  - Zufallstabellen
  - Notizen
  - Charaktere (Werte, eigene Felder, Schnellwürfe, Ordner, Reihenfolge)
  - Makroleiste der Spielleitung
  - Laufende Zauberflächen und Auren mit Restdauer, samt der Konzentration, an der sie hängen
- `files/`: Bilder und Audiodateien des Abenteuers.

## Nicht enthalten

- Spieler und Protokoll.
- Einladungslink.
- Zuordnung von Figuren und Charakteren zu Spielern.
- Makroleisten der Spieler.

## Hinweise

- Spieler-Charaktere werden beim Import zu NSC (nur Spielleitung).
- Makros der Spielleitung, die einem Spieler flüstern, werden zu leeren Plätzen: Den Spieler gibt es im neuen Abenteuer nicht.
- Flächen von Spielern gehören danach der Spielleitung. Spieler-Charaktere vor dem Weiterspielen wieder zuweisen, sonst gelten sie für Auren als Gegner der Gruppe.
- Handouts mit „Ausgewählte Spieler“ werden zu „Niemand (noch verdeckt)“.
- Die ZIP enthält alles, auch Geheimnisse: verdeckte Figuren, Notizen und Handouts im Klartext. ZIP nicht unbedacht weitergeben.
- Bilder werden beim Import neu in WebP umgewandelt. Audio nur, wenn der Typ passt.
- Fehlt eine Datei im Speicher, wird sie beim Export still übersprungen.
- Der Export ist pro Abenteuer. Die tägliche Datenbank-Sicherung (`data/backups/`) enthält keine Uploads (README).
- Grenzen je Abenteuer (Auszug): 5000 Dateien, 1000 Szenen, 20000 Spielfiguren, 5000 Handouts, 5000 Notizen, 5000 Charaktere, 200 Zeilen pro Zufallstabelle.

← [Startseite](Home.md)
