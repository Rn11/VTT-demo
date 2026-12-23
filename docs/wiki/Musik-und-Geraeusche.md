# Musik und Geräusche

Tab **Musik** (`tabAudio`). Steuern kann nur die Spielleitung. Spieler hören synchron mit.

## Zwei Spuren

![Reiter Musik mit hochgeladenem Titel und den Spuren Musik und Ambiente](bilder/musik.webp)

- **Musik** (`channelMusic`): ein Titel oder eine Playlist.
- **Ambiente** (`channelAmbience`): zweite Spur, läuft gleichzeitig mit Musik.
- Je Spur: Anzeige „Es läuft: {Name}“ mit Laufzeit, **Pause** / **Weiter**, **Stopp**, Checkbox **Wiederholen**, Regler **Lautstärke für alle** (Startwert 60 %).

## Einen Titel abspielen

- Bei jedem Titel: ▶ spielt auf Musik, 🌲 spielt auf Ambiente.
- Checkbox **Wiederholen** (Standard: an) gilt für den nächsten Start.

## Playlist

1. Titel ankreuzen. Reihenfolge = Klickreihenfolge, Badge zeigt die Nummer.
2. Erscheint „{n} Titel als Playlist abspielen auf:“, dann **Musik** oder **Ambiente** wählen.
3. Auswahl wird nach dem Start geleert.

- Laufende Playlist: Anzeige „Titel {n} von {total}“, Knopf **⏭ Nächster** ab 2 Titeln.
- Am Titelende schaltet der Server weiter, für alle gleich.

## Stimmung je Szene

Im Reiter **Szene** unter **Stimmung** legst du fest, welcher Ton beginnt, sobald du die Szene den Spielern zeigst.

- Je Spur: **Weiterlaufen lassen** (Standard), **Stille** oder ein Titel mit eigener Lautstärke.
- **Laufenden Ton übernehmen** speichert, was gerade läuft, auch Playlists.
- **Jetzt für alle abspielen** startet die Stimmung ohne Szenenwechsel.
- Der alte Titel blendet in 2 Sekunden aus, der neue ein. Läuft der Titel schon, spielt er ohne Neustart weiter.
- Spieler sehen die Stimmung nicht.

## Ton je Teilgruppe

Ist die Gruppe aufgeteilt (Spieler in eine andere Szene geschickt oder auf ein anderes Stockwerk gegangen), hört jeder den Ton seiner Szene.

- Betritt jemand eine Szene abseits der Gruppe, beginnt dort ihre **Stimmung**. Ohne Stimmung läuft der Ton der Gruppe weiter.
- Oben im Reiter **Musik** erscheint **Ton für**: Gruppe und jede Teilgruppe mit Namen. Du hörst und steuerst immer den Ton der Szene, die du gerade ansiehst; ein Klick wechselt dorthin.
- Jede Spur ist einzeln: **Wieder wie die Gruppe** hängt sie zurück an den Ton der Gruppe.
- Geht eine Teilgruppe in eine weitere Szene, endet ihr eigener Ton; dort gilt wieder Stimmung oder Gruppe.
- Sind alle wieder zusammen, gilt nur noch der Ton der Gruppe.

## Klangbrett

Kacheln für Geräusche, die sofort sitzen sollen (Donner, Türknarren, Wolfsgeheul). Nur die Spielleitung sieht sie.

- **+ Kachel**: Geräusch, Name, Taste, Lautstärke und Farbe wählen. Höchstens 40 Kacheln.
- Klick spielt das Geräusch einmal für alle, **Umschalt+Buchstabe** ebenso, egal welcher Reiter offen ist.
- **In Schleife** (im Kachel-Fenster): Ein Klick oder die Taste startet das Geräusch, der nächste beendet es. Es blendet weich ein und aus. Wer später dazukommt, hört es auch; eine neue Lautstärke wirkt sofort.
- Darüber steht, was gerade läuft: Klick auf ein Geräusch bricht es ab, **Alle stoppen** beendet alles samt Schleifen (Musik und Ambiente laufen weiter). Abgebrochenes verklingt in 1,5 Sekunden.
- **Bearbeiten**: Klick auf eine Kachel öffnet sie zum Ändern oder Löschen.
- Bei aufgeteilter Gruppe hört ein Geräusch nur, wer in der Szene ist, die du gerade ansiehst (sonst die Gruppe). Schleifen gelten ebenso je Teilgruppe und enden, wenn sie sich auflöst.
- Ein Neustart des Servers beendet laufende Schleifen.
- Das Klangbrett ist im Export und in der Kopie des Abenteuers dabei.

## Geräusche (einmal abspielen)

- 🔔 neben jedem Titel (Tooltip „Einmal abspielen (Geräusch)“). Spielt einmal für alle.
- Regler **🔔 Lautstärke für alle** (Startwert 80 %, nur Spielleitung). Wird nicht gespeichert.

## Hochladen und Löschen

- Knopf **Hochladen** (Titel „Musik oder Geräusch hochladen“).
- Erlaubt: MP3, OGG, WAV, M4A. Im Code zusätzlich WebM, AAC, FLAC.
- Max. 60 MB pro Audiodatei (README).
- ✕ löscht die Datei nach Bestätigung „„{name}“ wirklich löschen?“.
- Weitere Titel aus anderen Abenteuern: siehe [Bibliothek](Bibliothek.md).

## Lautstärke pro Spieler

- Regler **Meine Lautstärke** (Spielleitung und Spieler), Startwert 80 %.
- Wird nur im Browser dieses Geräts gespeichert.
- Endlautstärke = Spur-Regler × eigener Regler.
- **Ton an**: Browser erlauben Ton erst nach einem Klick. Knopf „Ton an“ drücken.
- Spieler sehen keine Titelnamen, nur:
  - „Die Spielleitung spielt Musik.“
  - „Im Hintergrund läuft Ambiente.“
  - „Gerade läuft nichts.“

## Technik (kurz)

- Der Server speichert Titel, Position und Startzeit. Der Browser springt nach, wenn er mehr als 0,75 s abweicht.

← [Startseite](Home.md)
