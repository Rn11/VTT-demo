# Spielleitung

Alles, was die Spielleitung (SL) im Spieltisch tut: Abenteuer anlegen, Szenen und Karten vorbereiten, Figuren und Nebel steuern, Spieler verwalten.

Gegenstücke: [Spieler](Spieler.md) · [Charakterbögen](Charakterboegen.md)

## Konto anlegen und anmelden

![Erster Start: Konto der Spielleitung anlegen](bilder/einrichten.webp)

1. Beim ersten Start öffnest du den Spieltisch im Browser. Es erscheint „Willkommen! Lege das erste Spielleiter-Konto an“.
2. Trage **Name** und **Passwort** ein (mindestens 8 Zeichen) und klicke **Konto anlegen**.
3. Später meldest du dich über „Anmeldung für Spielleiter“ mit **Anmelden** an. **Abmelden** findest du oben rechts.

Weitere SL-Konten: Auf der Übersicht unten **+ Weiteres Spielleiter-Konto anlegen**, Name und Passwort eintragen, **Anlegen**.

Eigenes Passwort: auf der Übersicht unten **Passwort ändern**; alle anderen Geräte sind danach abgemeldet. **Andere Geräte abmelden** geht auch einzeln. Vergessen: siehe [Fehlersuche](Fehlersuche.md#passwort-vergessen).

Hinweis: Auf einem frisch ins Netz gestellten Server wird die erste Person, die das Konto anlegt, Spielleitung. Lege es sofort an.

## Abenteuer

Unten auf der Übersicht steht die Versionsnummer; ein Klick darauf (oder am Tisch **Mehr → Was ist neu?**) zeigt die Änderungsliste.

![Abenteuer-Übersicht mit Einladungslink](bilder/abenteuer.webp)

Die Übersicht „Deine Abenteuer“ listet alle Abenteuer.

1. Unter **Neues Abenteuer** den Namen eintragen.
2. Optional den Haken bei „Mit Beispielkarte und -figuren zum Ausprobieren“ lassen (siehe [Beispielabenteuer](#beispielabenteuer)).
3. Für D&D 5e unter **D&D-Regeln** 2014 oder 2024 wählen (später änderbar, siehe [Regelstand](#regelstand-2014-oder-2024)).
4. **Anlegen** klicken.

Für den ersten Abend gibt es ein fertiges Abenteuer: **Einstiegsabenteuer laden** (siehe [Einstiegsabenteuer](#einstiegsabenteuer)).

Pro Abenteuer gibt es: **Öffnen**, **Exportieren**, **Umbenennen**, **Löschen** sowie den Einladungslink (siehe [Spielerverwaltung](#spielerverwaltung)).

## Der Spieltisch im Überblick

![Spieltisch der Spielleitung mit Beispielkarte, Protokoll und Würfeln](bilder/tisch-sl.webp)

Links die Karte, rechts die Reiter. Als SL siehst du alle Reiter:

| Reiter     | Inhalt                                          |
| ---------- | ----------------------------------------------- |
| Protokoll  | Würfe und Chat                                  |
| Kampf      | Initiative und Runden                           |
| Handouts   | Briefe, Hinweise, Bilder                        |
| Charaktere | Charakterbögen                                  |
| Musik      | Musik und Geräusche                             |
| Szene      | Szenen, Karte, Raster, Figuren, Bilder (nur SL) |
| Notizen    | private Notizen (nur SL)                        |
| Tabellen   | Zufallstabellen (nur SL)                        |
| Spieler    | Einladung und Teilnehmer (nur SL)               |

Oben stehen der Abenteuername, „Spieler sehen gerade: …“, wer online ist, **Ton an** (nur solange der Ton noch nicht freigeschaltet ist) und **Einladungslink kopieren**. **← Zur Übersicht** bringt dich zurück.

## Szenen

Eine Szene ist eine Karte samt Figuren, Raster und Nebel. Ein Abenteuer kann mehrere Szenen haben.

### Szene anlegen

1. Reiter **Szene**, Abschnitt „Szenen“.
2. Namen unter „Name der Szene“ eintragen, **+ Neue Szene** klicken.
3. Mit dem Stift (✎) benennst du um, mit ✕ löschst du.

### Szene ohne Karte

Für Gespräche, Verfolgungen oder einen schnellen Kampf ohne Vorbereitung: Beim Anlegen **ohne Karte** anhaken. Statt eines Rasters gibt es Gruppen („Theke“, „Tür“, „Galerie“), Figuren stehen als Karten darin. Das Bild der Szene liegt abgedunkelt dahinter.

- **Gruppen** richtest du im Reiter **Szene** ein: Name, Reihenfolge, Abstand zur vorigen. Direkt daneben sind 1,5 m, nah 9 m, fern 18 m; über mehrere Gruppen zählt die Summe. Zwischen zwei Gruppen steht der Abstand, neben dem Namen der von der gewählten Figur aus.
- **Verschieben:** Figuren wählen (Umschalt+Klick für mehrere) und bei der Gruppe **Hierher** klicken, oder Karten mit der Maus ziehen. Spieler verschieben nur die eigene.
- **Alle wählen** nimmt die ganze Gruppe als Ziel, etwa für einen Feuerball.
- Die Stecknadel legt fest, in welcher Gruppe neue Figuren, Gegner und Begegnungen ankommen.
- Das Auge verbirgt eine Gruppe samt allen darin. Spieler sehen dann weder sie noch die Figuren; nur wem eine Figur darin gehört, der sieht sie unter „Abseits“. Setze verborgene Gruppen ans Ende der Reihe: Dazwischen verrät der größere Abstand, dass dort etwas ist.
- Löschst du eine Gruppe, kommen ihre Figuren in die nächstgelegene. Aus einer verborgenen Gruppe kommen sie versteckt an.
- Angriffe, Reichweite, Zustände, Auren, Reiten und Initiative laufen wie auf der Karte. Es entfallen Raster, Nebel, Licht, Wände, Deckung, gesetzte Zauberflächen, Wegstoßen, Objekte, Beute und Kartennotizen.

### Karten auf den Tisch ziehen

Der schnellste Weg: eine oder mehrere Kartendateien aus dem Dateimanager auf den Spieltisch ziehen. Am Handy: Reiter **Szene** → **Karten als Szenen hinzufügen**.

- **Jede Datei wird eine Szene:** Bilder, Videos (WebM/MP4) und Universal VTT (`.dd2vtt`, `.uvtt`, `.df2vtt`, mit Wänden, Türen und Lichtern).
- **Name** aus dem Dateinamen. **Raster** aus Angaben wie `Mühle_30x20.jpg` (Felder) oder `[70ppi]` (Pixel je Feld), wenn sie zum Bild passen, sonst aus dem Kartenbild vorgeschlagen.
- **Spieler sehen nichts davon**, bis du **Den Spielern zeigen** klickst. Das gilt auch für die erste Szene eines Abenteuers.

Danach öffnet sich **Szene einrichten**, bei mehreren Karten der Reihe nach: Name, Raster, Wandvorschlag, Nebel, Dunkelheit und Wetter neben einer Vorschau. Alles wirkt sofort. Falsche Wandvorschläge klickst du in der Vorschau weg. Später öffnest du das Fenster über **Szene einrichten** im Reiter **Szene**.

Ist gerade eine Szene offen, fragt der Tisch bei Bildern, was daraus wird: **Neue Szene**, **Figur**, **Objekt** oder **Handout**, bei einer Szene ohne Bild auch **Karte dieser Szene**. Figuren und Objekte landen an der Ablagestelle und sind zunächst versteckt. PDFs werden immer Handouts, die nur du siehst. Für Markdown-Dateien öffnet sich [Texte einlesen](#texte-einlesen-und-sichern).

### Karte hochladen und setzen

1. Reiter **Szene**, unten im Abschnitt „Bilder“ auf **Hochladen** klicken und ein Bild wählen. Bilder werden in WebP umgewandelt (maximal 8192 Pixel Kantenlänge, Upload bis 30 MB).
2. Wähle die Szene in der Liste aus.
3. Im Abschnitt „Karte: …“ über „Karte auswählen“ das Bild setzen.

Mit **Aus anderen Abenteuern** (im Abschnitt „Bilder“) übernimmst du Dateien aus deinen anderen Abenteuern, ohne sie neu hochzuladen.

**Animierte Karten und Figuren:** Als Bild gehen auch Videos (WebM, MP4, bis 60 MB) und animierte WebP/GIF, z. B. für Wasser oder Feuer. Sie laufen in Schleife und ohne Ton; in der Bilderliste steht „animiert“ daran. Ein Standbild erscheint stattdessen:

- für Spieler, solange auf der Szene Nebel oder tiefe Dunkelheit liegt (sonst verriete das Video die verdeckte Karte),
- bei „Weniger Bewegung“ und bei Grafik „Niedrig“ (auch automatisch auf schwachen Geräten),
- bei WebP/GIF, wenn der Tisch ohne HTTPS läuft (außer `localhost`) oder der Browser es nicht kann. WebM läuft auch dann.

In Handouts und auf der Bühne laufen sie ebenfalls, siehe [Bewegte Handouts](#bewegte-handouts).

Bewegte Dateien speichert der Server unverändert, samt Tonspur und Metadaten (bei Handyvideos z. B. der Aufnahmeort). Spieler können sie herunterladen.

### Raster und Maßstab

Im Abschnitt „Karte: …“ der gewählten Szene:

- **Raster anzeigen**: Raster ein- oder ausblenden.
- **Raster**: Quadrate oder Sechsecke (Hex, Spitze oben). Figuren rasten auf Feldmitten ein, das Lineal zählt Hex-Felder.
- **Rastergröße (Pixel pro Feld)**: zwischen 10 und 500. Passe sie an die Kästchen deiner Karte an, auch krumme Werte wie 69,8 gehen.
- **Raster ausrichten**: legt das Raster genau auf ein Kartenbild mit eingezeichneten Kästchen (siehe unten).
- **Maßstab pro Feld** und **Einheit** (m, ft, km oder mi): Das Lineal rechnet damit Felder in Strecke um.

Ist das Raster sichtbar, rasten Figuren nach dem Ziehen im Raster ein.

So richtest du das Raster am Kartenbild aus:

1. **Raster ausrichten** drücken. Das Raster leuchtet golden, bis du fertig bist.
2. Auf der Karte ein eingezeichnetes Feld von Ecke zu Ecke umranden. Größe und Versatz werden berechnet. Genauer wird
   es mit mehreren Feldern: **Felder im Rahmen** z. B. auf 5 stellen und 5 × 5 Felder umranden.
   Bei Sechsecken den Rahmen von der linken zur rechten Kante ziehen, oben an der Spitze beginnen.
3. Mit **−** und **+** Feldgröße (Schritt 0,1) und Versatz (Schritt 1 Pixel) nachstellen, dann Esc.

Das Ausrichten lässt sich rückgängig machen. Stehende Figuren bleiben, wo sie sind, und rasten beim nächsten Ziehen ins neue Raster ein.

### Szene kopieren

Das Kopiersymbol in der Szenenliste legt eine zweite Fassung der Szene an, z. B. Taverne bei Tag und bei Nacht. Mit dabei: Karte, Raster, Nebel, Licht, Wetter, Wände, Türen, Regionen, Objekte, feste Lichter, Kartennotizen, Beute, Stimmung und deine Zeichnungen.

- **NSC und Begegnungen mitkopieren:** NSC bekommen einen eigenen Bogen, Schaden in der Kopie trifft also nicht das Original.
- Nicht kopiert werden Figuren und Zeichnungen der Spieler, Begleiter, Beschworenes, laufende Zauber und der erkundete Nebel.
- **Ganzes Gebäude kopieren** (nur bei Stockwerken): kopiert alle Stockwerke als neues Gebäude, die Treppen führen in die Kopie. Der Name gilt für das Gebäude, „Turm – 1. OG“ wird passend mitbenannt.
- Ohne diesen Haken steht die Kopie eines Stockwerks für sich; Treppen auf andere Stockwerke verlieren ihr Ziel. Übergänge in andere Szenen bleiben.
- Die aktive Szene bleibt, Spieler bemerken nichts.

### Aktive Szene und Vorbereiten

Zwei Dinge sind getrennt:

- Die **aktive Szene** sehen die Spieler. Sie ist in der Liste mit **aktiv** markiert, oben steht „Spieler sehen gerade: …“.
- Die Szene, die du in der Liste anklickst, **bearbeitest** du. Ist es nicht die aktive, zeigt die Kopfzeile „Du bearbeitest: …“. Spieler bekommen davon nichts mit.

So bereitest du eine Szene vor, während die Runde noch in der alten spielt:

1. Szene in der Liste anklicken, Karte, Raster, Figuren und Nebel einrichten.
2. Wenn es soweit ist, bei dieser Szene **Den Spielern zeigen** klicken (alternativ der gleichnamige Knopf oben in der Kopfzeile).

Solange keine Szene freigegeben ist, steht bei Spielern „Der Spielleiter hat noch keine Szene freigegeben.“

Spieler sehen nie andere Szenen als die aktive, auch keine Figuren daraus.

### Gruppe aufteilen

Trennt sich die Gruppe, schickst du einzelne Spieler in eine andere Szene: Reiter **Spieler**, bei der
Person unter **Szene** die gewünschte Szene wählen. Sie sieht ab sofort nur diese Szene (Figuren, Nebel,
Pings, Zeichnungen), die anderen erfahren nicht, wohin. In der Szenenliste zeigen Farbpunkte, wer wo ist.
**Mit der Gruppe** holt die Person zurück; **Den Spielern zeigen** bei einer Szene holt alle dorthin.
Handelst du als Figur (Würfeln, Angriff), gelten die Regeln auf der Szene dieser Figur.
Im **Protokoll** lesen Spieler nur, was Figuren auf ihrer Szene tun (Würfe, Angriffe, Zauber, Fallen, Effekte).
Nachrichten der Spieler, freie Würfe ohne Figur, Rasten und Aufstiege erreichen weiter alle; du siehst alles. Das bleibt auch so,
wenn die Gruppe wieder zusammen ist.

### Stockwerke

Ein Gebäude besteht aus gestapelten Szenen: Jedes Stockwerk hat eigene Karte, Wände, Nebel und Licht.

1. Szene des Erdgeschosses wählen, unter **Stockwerke** auf **Stockwerk darüber** oder **Keller darunter** klicken. Raster und Dunkelheit werden übernommen, die Karte setzt du selbst. Eine vorhandene Szene hängst du mit **Als Stockwerk anhängen an …** an.
2. Rechts auf der Karte wechselst du zwischen den Stockwerken; Farbpunkte zeigen, wer wo ist. **◩** lässt das Stockwerk darunter durchscheinen (nur für dich), praktisch zum Ausrichten von Treppen.
3. Treppe: auf beiden Stockwerken eine [Region](#regionen) zeichnen und bei **Teleport/Treppe/Übergang** die Region des anderen Stockwerks als Ziel wählen. Für beide Richtungen beide Regionen verknüpfen.

Wechselt eine Figur das Stockwerk (Treppe oder Auswahl **Stockwerk** an der Figur), folgt ihr Spieler automatisch; bei Vertrauten und Begleitern nur, wenn dort keine eigene Figur zurückbleibt. Zuschauer gehen mit, sobald die letzte Spielerfigur das Stockwerk verlässt. Die anderen sehen die Figur nur verschwinden. Dass es weitere Stockwerke gibt, erfahren Spieler nicht (außer durch eine sichtbare Öffnung).

#### Blick hinab

Loch, Galerie oder Schacht: auf dem oberen Stockwerk eine [Region](#regionen) zeichnen und als Wirkung **Öffnung im Boden** wählen. Darin erscheint das nächste Stockwerk darunter mit Karte und Figuren.

- Spieler sehen nur, was in der Öffnung liegt und unten aufgedeckt und beleuchtet ist. Versteckte und unsichtbare Figuren fehlen. Dunkelsicht reicht nicht hinab.
- Oben gelten Nebel, Dunkelheit und Wände: Wer die Öffnung nicht sieht, sieht auch nicht hindurch.
- **Für Spieler sichtbar** aus: Nur du siehst hindurch (z. B. eine noch verschlossene Falltür).
- Zeichnungen, Objekte, Beute, Flächen und Türen des unteren Stockwerks sind nicht zu sehen. Die Figuren lassen sich von oben nicht anwählen.

**Sturz:** Mit **Figuren stürzen hinein** (bei neuen Öffnungen an) landet im Stockwerk darunter, wer in der Öffnung stehen bleibt, auf demselben oder dem nächsten freien Feld. Der Server zieht 1W6 Wuchtschaden je volle 3 m **Fallhöhe** ab (höchstens 20W6, im Protokoll zurücknehmbar) und setzt „liegend“; unter 3 m passiert nichts weiter.

- Wer fliegt (Zustand oder Höhe), fällt nicht; wer in der Öffnung landet, schon. Wer die Figur in einem Zug darüber hinwegzieht, springt.
- Liegen Öffnungen übereinander, geht es weiter hinab, die Höhen zählen zusammen.
- Ist die Öffnung für Spieler verborgen, gilt sie als geschlossen: niemand fällt. Nach dem Öffnen fällt, wer sich das nächste Mal darin bewegt.
- Eine Falle am Grund (Speergrube) löst beim Aufprall aus.
- Liegt darunter kein Stockwerk, schlägt die Figur auf dem Grund der Grube auf und bleibt dort. Wer sich nur darin bewegt, stürzt nicht noch einmal. Soll eine Öffnung bloß Ausblick sein, **Figuren stürzen hinein** ausschalten.
- **Verborgene Fallgrube** (Haken unter **Figuren stürzen hinein**): Der Boden bricht unter der ersten Figur ein, auch wenn sie nur darüber hinwegzieht. Der Server würfelt sofort die Rettung am Rand: Geschafft, bleibt sie davor stehen, sonst stürzt sie. Ohne Stockwerk darunter liegt sie danach auf dem Grund der Grube. Danach ist die Grube offen und sichtbar; wieder verbergen spannt sie neu. Fliegende und versteckte Figuren lösen sie nicht aus. Spieler finden sie mit **Suchen**, wenn ein SG eingetragen ist.
- Für Galerien und Fenster im Boden den Schalter ausschalten.

## Figuren (Tokens)

![Ausgewählte Figur mit Knopf „Bearbeiten“ unten rechts](bilder/figur-auswahl.webp)

Figuren legst du im Reiter **Szene** für die gerade bearbeitete Szene an.

1. Wähle die Szene. Ist keine Figur angeklickt, zeigt der Abschnitt „Neue Figur“.
2. Trage **Name**, **Farbe** und **Größe (Felder)** ein (0,25 bis 20). Optional ein **Bild**.
3. Unter **Gehört** wählst du, wem die Figur gehört (Spielleitung oder ein Spieler).
4. Klicke **Figur auf die Karte setzen**. Sie erscheint in der Kartenmitte.
5. Ziehe sie mit der Maus an den richtigen Platz.

Bestehende Figur ändern: Auf der Karte anklicken, dann erscheint „Ausgewählte Figur“. Änderungen mit **Speichern** übernehmen, **Löschen** entfernt die Figur.

### Bild zuschneiden

**Bild hochladen** (oder **Zuschneiden** bei einem vorhandenen Bild) öffnet den Zuschnitt: Bild im Kreis verschieben, mit Mausrad oder Regler vergrößern, **Übernehmen**. Nur der Ausschnitt landet unter „Bilder“; ein schon vorhandenes Bild bleibt zusätzlich erhalten. Danach die Figur mit **Speichern** übernehmen.

### Ringfarbe

- Spielerfiguren: Ring in der Farbe des Spielers.
- Sonst nach **Haltung**: Freund (grün), neutral (gelb), Feind (rot). Ohne Haltung bleibt der Ring schmal in der Farbe der Figur.
- Begegnungen setzen ihre Monster auf „Feind“. Der Ring ist für alle sichtbar: Wer sich verstellt, bekommt eine andere Haltung.

### Figuren verstecken

Hake **Für Spieler versteckt** an. Auf deiner Karte ist die Figur dann halbtransparent, Spieler sehen sie nicht. Der Server schickt versteckte Figuren gar nicht erst an Spieler. Zum Aufdecken den Haken wieder entfernen und speichern.

### Was Spieler über Gegner wissen

Unter **Spieler kennen** (Figur ohne Besitzer, Reiter **Szene**) gibst du einzeln frei:

- **Name**: aus heißt sie bei Spielern „Unbekannt“, auch in Kampfleiste, Protokoll und Fehlermeldungen.
- **Bild**: aus sehen Spieler nur eine Scheibe in der Farbe der Figur.
- **Zustand (statt LP)**: unverletzt, angeschlagen, schwer verletzt (ab der Hälfte) oder am Boden, ohne Zahlen. „LP für Spieler sichtbar“ geht vor.
- **Rüstungsklasse** und **Abwehr**: Werte aus dem verknüpften Bogen. Spieler lesen sie, wenn sie die Figur anklicken.

**Für alle übernehmen** gilt für gleichnamige Figuren der Szene („Goblin“, „Goblin 2“). Im Reiter **Spieler** stellst du unter **Neue Gegner** ein, was bei neu gesetzten Figuren gilt; Verbündete (Haltung „Freund“) bleiben offen.
Gibst du einen Namen frei, gilt das ab dann: Ältere Zeilen im Protokoll bleiben „Unbekannt“. Was du selbst in den Chat schreibst, ändert der Spieltisch nicht.

### Lebenspunkte, Zustände, Sperre

![Figur bearbeiten: Lebenspunkte, Licht, Dunkelsicht und Zustände](bilder/figur-bearbeiten.webp)

Unter „Ausgewählte Figur“ (Änderungen gelten sofort, ohne Speichern):

- **LP** und **max.**: setzen einen Balken über der Figur (grün → gelb → rot). **−**/**+** ändern um 1, leeres Feld entfernt den Balken.
- **LP ändern**: Betrag + **Schaden**/**Halb**/**Heilen**, auch für mehrere Figuren (Umschalt+Klick), siehe [Kampf](Kampf.md#schaden-und-heilung).
- **LP für Spieler sichtbar**: ohne Haken sehen Spieler den Balken nur bei eigenen Figuren; der Server schickt die Werte sonst nicht.
- **Zustände** (vergiftet, bewusstlos, liegend, brennend, gesegnet, …): Symbol über der Figur, für alle sichtbar. Viele haben zusätzlich eine animierte Aura (z. B. grüne Blasen bei Gift, Funken bei Feuer, Sterne bei Betäubung); bei „Weniger Bewegung“ bleibt nur der farbige Schein. Unsichtbare Figuren erscheinen durchscheinend.
- **Gesperrt**: Figur lässt sich nicht ziehen, auch nicht von dir (Schloss-Symbol). Zum Bewegen Haken entfernen.

### Höhe

**Höhe** hebt eine Figur über den Boden (Fliegen, Balkon) oder darunter (Grube), in der Einheit der Szene; **−**/**+** ändern um ein Feld. Über der Figur steht dann z. B. „▲ 9 m“. Spieler stellen die Höhe eigener Figuren selbst ein.

- Reichweite und Nahkampf zählen den Höhenunterschied (der größere Wert aus waagerecht und senkrecht gilt).
- Licht, Dunkelsicht und besondere Sinne reichen als Kugel: Eine Fackel zeigt kein Ziel hoch darüber.
- Im Kampf kosten Steigen und Sinken Bewegung und können Gelegenheitsangriffe auslösen.
- Wer über dem Boden ist, löst keine Bodenfallen aus und ignoriert schwieriges Gelände.
- Über [niedrige Wände](#niedrige-wände) sehen und ziehen alle, die mindestens so hoch sind. Wände ohne Höhe reichen bis zur Decke.

### Mehrere Bilder je Figur

Eine Figur kann bis zu acht Bilder haben: Wache wach und schlafend, Kutsche mit offener Tür, Gast mit und ohne Maske.

1. Figur anklicken, im Reiter „Szene“ unter **Weitere Bilder** auf **+ Bild**, Bezeichnung und Bild wählen.
2. **Name** und **Größe** nur ausfüllen, wenn sie mitwechseln sollen; leer gilt das Grundbild.
3. Umschalten: Figur rechts anklicken (Touch: lange drücken), **Bild wechseln**, oder **Zeigen** in der Liste.

- Werte, Zustände und Bogen bleiben gleich. Andere Werte bringt [Gestalt wechseln](Charakterboegen.md#gestalt-wechseln-tiergestalt-verwandlung); solange eine Gestalt läuft, lässt sich das Bild nicht wechseln.
- Wem die Figur gehört, der sieht alle ihre Bilder samt Bezeichnung und schaltet selbst um. Alle anderen Spieler bekommen nur das gezeigte und erfahren nicht, dass es weitere gibt.
- Änderst du Name, Größe oder Bild oben bei der Figur, gilt das dem gerade gezeigten Bild.
- Kopien, Bausteine und Export nehmen alle Bilder mit.

### Wer darf Figuren ziehen

- Du (SL) kannst alle nicht gesperrten Figuren ziehen.
- Spieler nur ihre eigenen, nur in der aktiven Szene und nur, wenn die Figur weder versteckt noch gesperrt ist.
- Reittiere und Fahrzeuge lenkt auch, wer darauf sitzt, siehe [Reiten, Tragen, Fahrzeuge](#reiten-tragen-fahrzeuge).

### Reiten, Tragen, Fahrzeuge

Eine Figur kann auf einer anderen sitzen und zieht dann mit: Reiter, Bootsfahrt, getragener Verletzter.

1. Figuren auswählen, dann die tragende Figur rechts anklicken (Touch: lange drücken) und **Auswahl aufsitzen lassen** wählen.
2. **Absteigen** im selben Menü setzt sie daneben ab; an der tragenden Figur steigen alle ab. Herunterziehen geht auch, Verschieben auf dem Boot bleibt an Bord.

- Spieler steigen auf Figuren der Gruppe und auf deine, wenn du bei der Figur **Reittier/Fahrzeug** anhakst. Wer darauf sitzt, darf sie ziehen. Bewusstlose Mitspieler können sie **aufheben und tragen**.
- Im Kampf zählt die Bewegungsrate der tragenden Figur, getrennt von der eigenen (🐎 neben 👣). Auf- und Absteigen kostet im eigenen Zug die halbe eigene Rate. Wer jemanden trägt, der nicht kleiner ist, kommt halb so schnell voran. Spieler sehen die Restbewegung ihres Reittiers, auch wenn es dir gehört.
- Hält ein Reiter jemanden gepackt, zieht und steigt der Gepackte mit; das Reittier ist dabei so gebremst wie jeder Packende.
- Absteigen in der Luft heißt Sturz, siehe [Absturz](Kampf.md#absturz).
- Treppen, Höhe und Stürze gelten für alle an Bord. Fallen am Boden treffen nur die tragende Figur, Zauberflächen alle.
- Wer in der Luft absteigt und nicht selbst fliegt, landet ohne Schaden am Boden.

### Spiel anhalten

Knopf **Spiel anhalten** in der Kopfzeile oder `/pause` im Chat: Alle sehen „Pause“, Spieler können ihre Figuren nicht
mehr bewegen, keine Flughöhe ändern, keine Türen öffnen und niemanden wegstoßen. Ein gerade laufendes Ziehen bricht ab. Würfeln, Chat, Bögen
und Kampfreihenfolge gehen weiter, du selbst darfst alles. **Weiterspielen** oder noch einmal `/pause` hebt es auf. Die
Pause bleibt auch nach Neuladen oder Serverneustart bestehen.

### X-Karte, Linien und Schleier

Zeigt jemand die **X-Karte**, erscheint oben eine rote Leiste, auch in der Spieleransicht, mit Ton. Wer es war, erfährst du nicht, auch nicht aus dem Serverprotokoll. Überspring die Stelle oder lenke um, ohne nachzufragen, dann **Erledigt**. Hat die Person das Spiel anhalten lassen, setzt du es mit **Weiterspielen** fort. Warst du nicht am Tisch, siehst du die Leiste beim Zurückkommen.

Im Reiter **Spieler** steht die Liste **Linien und Schleier**. Alle dürfen ohne Namen ergänzen, nur du änderst und löschst. Sie kommt mit in den Export (vor dem Weitergeben prüfen); eine Kopie des Abenteuers beginnt leer.

### Mehreres wählen, ziehen, kopieren

- **Rahmen ziehen:** Werkzeug **Figuren auswählen (Rahmen)** in der Kartenleiste oder ohne Werkzeug **Umschalt+Ziehen** auf freier Fläche. Gewählt wird, wessen Mitte im Rahmen liegt; gesperrte Figuren nicht. Mit Umschalt kommen Figuren zur Auswahl dazu.
- **Objekte und Lichter (nur Spielleitung):** Der Rahmen nimmt sie mit, gesperrte Objekte nicht. Mit dem Werkzeug wählt auch ein Klick, Umschalt+Klick nimmt dazu oder heraus; am Touchgerät lange drücken → **Zur Auswahl hinzufügen**. Ziehen, Kopieren, Sperren, Verstecken und Löschen gelten dann für alles zusammen und sind **ein** Schritt für Strg+Z. Ein Hebel, der samt seinem Licht kopiert wird, schaltet die Kopie des Lichts.
- **Gemeinsam ziehen:** eine Figur der Auswahl ziehen, alle anderen folgen, die Formation bleibt. Wegpunkte gelten für alle. Strg+Z nimmt die ganze Bewegung zurück.
- Auch Spieler können so ihre eigenen Figuren zusammen bewegen. Steht einer davon eine Wand im Weg oder reicht die Bewegung im Kampf nicht, bleibt die ganze Gruppe stehen.
- **Kopieren (nur Spielleitung):** **Strg+C** merkt die Auswahl, **Strg+V** setzt Kopien an den Mauszeiger, auch in einer anderen Szene. Kopien werden durchnummeriert („Goblin 2“); Monster und NSC bekommen einen eigenen Bogen mit eigenen LP. Ohne Tastatur: **Rechtsklick** oder **langes Drücken** auf Figur oder Karte, dann **Kopieren** bzw. **Hier einfügen**.
- Spielercharaktere gibt es je Szene nur einmal: In einer Szene ohne ihre Figur bleibt die Kopie mit dem Bogen verbunden, sonst entsteht ein bloßes Abbild ohne Bogen und Besitzer.
- Strg+Z entfernt eingefügte Figuren wieder; ihre neuen Bögen bleiben in der Charakterliste.

### Objekte

Möbel, Wagen oder eine eingestürzte Decke liegen als Bild unter den Figuren.

1. Knopf **Objekte** (Stuhl) in der Werkzeugleiste, dann unter **Bild als Objekt ablegen** ein Bild wählen oder hochladen. Es erscheint in der Mitte des Kartenausschnitts und ist gleich gewählt.
2. Ziehen verschiebt, die Ecke unten rechts ändert die Größe, der runde Griff dreht. Mit **Am Raster einrasten** geht das in halben Feldern und 15°-Schritten. Genaue Werte stehen im Feld daneben.
3. **Zweites Bild** wählen, wenn das Objekt sein Aussehen wechseln soll (Truhe zu / auf). Danach genügt ohne Werkzeug ein Klick auf das Objekt, auch wenn es gesperrt ist.

- **Für Spieler sichtbar** aus: nur du siehst es (blass). Im Nebel oder Dunkeln sehen Spieler ein Objekt erst, wenn sie einen Teil davon sehen. Name und zweites Bild erfahren sie nie.
- **Gesperrt** schützt vor versehentlichem Ziehen. Entf löscht, Esc hebt die Auswahl auf, Rückgängig gilt auch hier.
- Objekte sind nur Bild: Sie halten weder Licht noch Figuren auf. Höchstens 200 je Szene.
- **Spieler dürfen es bedienen:** Spieler wechseln das Bild selbst mit einem Klick, wenn ihre Figur daneben steht (1,5 Felder, keine Wand dazwischen). Ein goldener Punkt zeigt, was sich anklicken lässt.

**Hebel und Schalter:** Ein Objekt kann Türen, feste Lichter und Regionen derselben Szene umschalten.

1. Objekt wählen, **Auf der Karte verbinden** drücken, dann Tür, Licht oder Region antippen. Linien zeigen, was dranhängt; nochmal antippen löst. Höchstens 12 Ziele.
2. **Fertig verbunden**, bei Bedarf **Spieler dürfen es bedienen** einschalten. Du selbst ziehst den Hebel jederzeit mit einem Klick bei freier Hand.

- Jedes Ziel wechselt seinen Zustand: Tür auf / zu, Licht an / aus, Falle scharf / entschärft, Fallgrube offen / verborgen, andere Regionen wirken / ruhen (Schalter **Wirkt gerade** an der Region).
- Verschlossene Türen und Geheimtüren gehen mit auf. War die Tür verschlossen, verriegelt der Hebel sie beim Schließen wieder. Aufgebrochene bleiben offen.
- Wer beim Öffnen auf einer Falltür steht, stürzt ohne Rettungswurf ins Stockwerk darunter, bei einer Fallgrube ohne Stockwerk auf den Grund.
- Spieler erfahren nicht, woran ein Hebel hängt. Rückgängig nimmt deinen Zug am Hebel in einem Schritt zurück (einen Sturzschaden nicht).

### Feste Lichter

Kerze, Wandfackel, Laterne, Kamin, Mondstrahl oder magisches Licht leuchten ohne Figur auf der Karte. Sie wirken, sobald die Szene mindestens auf „Dämmerung“ steht.

1. Knopf **Lichter** (Kerze) in der Werkzeugleiste, **Art** wählen. Reichweite, Farbe und Flackern lassen sich anpassen.
2. Klick auf die Karte setzt das Licht. Weitere Klicks setzen gleiche Lichter.
3. Ein Licht anklicken wählt es: ziehen, ändern, mit **Brennt** löschen oder anzünden, Entf entfernt es.

- Es gelten dieselben Regeln wie für Licht von Figuren: hell bis zum Radius, dämmrig doppelt so weit; Wände, geschlossene Türen und magische Dunkelheit halten es auf. Angriffe, Verstecken und Wahrnehmung rechnen damit.
- **Spieler dürfen es löschen und anzünden:** Klick auf die Flamme, wenn die eigene Figur daneben steht. Freigegebene Lichter zeigen allen eine kleine Flamme; gelöschte finden Spieler im Dunkeln nur in Griffweite.
- Sonst sehen Spieler nur den Schein, nie die Marke. Lichter unter Nebel oder hinter Wänden kennen sie nicht.
- Höchstens 200 je Szene. Fackeln aus dem Karten-Baukasten und Lichter aus Dungeondraft-Karten kommen von selbst dazu.

### Bausteine

Wiederkehrende Kartenteile (Wachposten, Lager mit Fackeln, Fallengang, ganze Räume) einmal speichern und in jede Szene setzen. Nur die Spielleitung sieht sie.

1. Reiter **Szene**, Abschnitt **Bausteine**: **+ Neuer Baustein**, dann einen Rahmen um die Teile ziehen. Gewählt wird, was mit der Mitte im Rahmen liegt, auch Wände, Türen, Beute und Kartennotizen.
2. Einzelne Arten (Figuren, Wände, Beute …) bei Bedarf abwählen, benennen, **Speichern**.
3. In einer beliebigen Szene **Setzen** drücken und auf die Karte tippen. Der Umriss zeigt vorher, wie viel Platz der Baustein braucht; er rastet am Raster ein und passt sich der Feldgröße an. **R** oder der Knopf **Drehen** auf der Karte dreht ihn vorher (Quadratraster 90°, Hex 60°); der Pfeil am Umriss zeigt, wo oben war.

- Der Baustein ist eine eigene Kopie: Er bleibt, auch wenn du das Original änderst oder löschst. NSC bekommen beim Setzen eigene Bögen (eigene LP) und freie Namen („Goblin 2“); Licht, Verstecktheit und Zustände gehen mit, Reiter sitzen auf ihrem Reittier.
- Beute kommt mit dem Inhalt vom Zeitpunkt des Speicherns, Türen samt Schloss. Hebel bleiben mit Türen, Lichtern und Regionen im selben Baustein verbunden.
- **Aus anderen Abenteuern** übernimmt Bausteine aus deinen übrigen Abenteuern, mit Bildern, Tönen und eigenen Bogen-Vorlagen. Verknüpfungen von Notizen zu Handouts fallen dabei weg.
- Nicht dabei: Figuren der Spieler, Begleiter, Beschworenes, laufende Zauber und Nebel. Übergänge bleiben nur, wenn ihr Ziel im selben Baustein liegt.
- Höchstens 50 Figuren und 300 Zeichnungen je Baustein, 100 Bausteine je Abenteuer.
- **Strg+Z** nimmt das Setzen zurück, auch die Beute (schon Genommenes behalten die Spieler); neue Bögen bleiben in der Charakterliste.

## Nebel des Krieges

![Nebel aus Sicht der Spielleitung: verdeckte Bereiche bleiben durchscheinend, Nebel-Werkzeuge unten](bilder/nebel-sl.webp)

Der Nebel verdeckt Teile der Karte vor den Spielern.

### Einschalten

1. Szene anzeigen, über der Karte die Werkzeugleiste „Kartenwerkzeuge“ nutzen.
2. Haken bei **Nebel** setzen. Danach ist die ganze Karte zugedeckt, bis du Bereiche aufdeckst.

Erst wenn der Nebel an ist, erscheinen die Knöpfe:

| Knopf           | Wirkung                                           |
| --------------- | ------------------------------------------------- |
| Aufdecken ▭     | Rechteck aufziehen, Bereich wird aufgedeckt       |
| Zudecken ▭      | Rechteck aufziehen, Bereich wird wieder zugedeckt |
| Aufdecken ⬠     | Polygon aufdecken                                 |
| Zudecken ⬠      | Polygon zudecken                                  |
| Aufdecken 🖌     | Mit dem Pinsel aufdecken                          |
| Zudecken 🖌      | Mit dem Pinsel zudecken                           |
| Aufdecken ⬡     | Einzelne Rasterfelder aufdecken                   |
| Zudecken ⬡      | Einzelne Rasterfelder zudecken                    |
| Alles aufdecken | Gesamten Nebel entfernen                          |
| Alles zudecken  | Alles wieder zudecken                             |

### Pinsel

1. **Aufdecken 🖌** oder **Zudecken 🖌** anklicken.
2. Unter **Pinsel (Felder)** die Breite wählen (1, 2, 4 oder 8 Felder).
3. Mit gedrückter Maustaste über die Karte malen. Beim Loslassen wird der Strich angewendet.

### Rechteck

1. **Aufdecken ▭** oder **Zudecken ▭** anklicken.
2. Auf der Karte ein Rechteck aufziehen. Beim Loslassen wird es angewendet.
3. **Esc** beendet das Werkzeug.

### Polygon

1. **Aufdecken ⬠** oder **Zudecken ⬠** anklicken.
2. Auf der Karte nacheinander Ecken anklicken.
3. **Doppelklick** oder **Enter** schließt die Form ab, **Esc** bricht ab.

Die Formen wirken in der Reihenfolge, in der du sie anwendest. Ein erneutes Klicken auf den aktiven Werkzeugknopf schaltet ihn wieder ab.

### Was Spieler sehen

![Derselbe Nebel aus Spielersicht: nur der aufgedeckte Raum ist sichtbar](bilder/nebel-spieler.webp)

- Die Karte unter dem Nebel ist für Spieler vollständig verdeckt (undurchsichtig).
- Du siehst den Nebel nur halbtransparent und kannst darunter weiterarbeiten.
- Figuren der Spielleitung und anderer Spieler unter dem Nebel schickt der Server nicht an Spieler. Eigene Figuren bleiben für den jeweiligen Spieler sichtbar.
- Auch das Kartenbild ist dicht: Der Server schwärzt verdeckte Bereiche, bevor er es an Spieler schickt.

## Licht, Dunkelheit und Wetter

![Szene „Stockfinster“ aus Sicht der Spielleitung: Die Heldin trägt eine Fackel](bilder/licht-sl.webp)

Musik und Ambiente je Szene: [Stimmung](Musik-und-Geraeusche.md). Änderungen an Dunkelheit und Wetter blenden weich über.

Im Reiter **Szene** stellst du **Dunkelheit** (hell bis stockfinster) und **Wetter** (Regen, Schnee, Nebelschwaden) ein. Im Menü einer Figur legst du unter **Licht** fest, wie weit sie leuchtet (Kerze, Fackel, Laterne, großes Licht). Unter **Dunkelsicht** bekommt eine Spielerfigur eigene Sicht im Dunkeln (z. B. 12 Felder = 18 m): Nur ihr Besitzer sieht diesen Bereich, ohne Lichtschein. Ebenso gibt es **Blindsicht**, **Erschütterungssinn** und **Wahre Sicht** (Regeln: [Kampf](Kampf.md)). Unsichtbare SL-Figuren sehen Spieler nur mit einem dieser Sinne. **Magische Dunkelheit** setzt du unter **Zeichnen → Magische Dunkelheit** (Klick = 4,5 m, Ziehen = eigener Radius); du siehst sie halbdurchsichtig, Spieler fast schwarz. Sie hängt an der Konzentration des gewählten Sprechers, sonst entfernst du sie mit dem Radierer. Du siehst die Dunkelheit nur halb so stark wie die Spieler.

### Tageslicht

Für Außenszenen wählst du unter **Dunkelheit** den Eintrag **Folgt der Spielzeit**. Dann bestimmt die [Uhr](#spielzeit), wie hell es ist, egal ob du sie vorstellst, setzt oder die Gruppe rastet. Eine feste Stufe schaltet das für diese Szene wieder ab.

| Uhrzeit (ohne Kalender) | Licht                  |
| ----------------------- | ---------------------- |
| 8–18 Uhr                | hell                   |
| 5–8 und 18–21 Uhr       | Dämmerung, stufenweise |
| 21–5 Uhr                | Nacht                  |

Mit [Kalender](#kalender-der-spielwelt) zählen auch:

- **Mond:** Bei Vollmond ist die Nacht nur dämmrig, um Neumond sehen Spieler ohne Licht oder Dunkelsicht nichts.
- **Jahreszeit:** Im Sommer wird es bis zu 1½ Stunden früher hell und später dunkel, im Winter umgekehrt. Das Jahr beginnt dabei im Winter.

Darunter steht ein **Wettervorschlag für heute**, passend zur Jahreszeit. **Übernehmen** setzt ihn, von selbst ändert sich das Wetter nie. Spieler sehen nur das Licht, nicht die Uhr dahinter.

### Fackeln brennen ab

Unter **Anzünden** (Figur anklicken oder Reiter **Szene**) brennen Fackel, Laterne und Kerze mit Restzeit. Du darfst das auch ohne Vorrat im Bogen, z. B. für NSC; deren Restzeit siehst nur du.

| System       | Fackel           | Laterne (je Öl)   | Kerze          | Uhr        |
| ------------ | ---------------- | ----------------- | -------------- | ---------- |
| Shadowdark   | 6 Felder, 1 Std. | 12 Felder, 1 Std. | 1 Feld, 1 Std. | echte Zeit |
| alle anderen | 4 Felder, 1 Std. | 6 Felder, 6 Std.  | 1 Feld, 1 Std. | Spielzeit  |

- **Spielzeit** läuft beim Vorstellen der Uhr, bei Gruppenrasten und am Kampfende (6 s je Runde). Uhr setzen oder zurückstellen ändert nichts.
- **Echte Zeit** läuft nur, solange du und mindestens ein Spieler oder Zuschauer (z. B. der Tisch-Bildschirm) verbunden sind, und ruht bei **Spiel anhalten**.
- Warnung im Chat 10 Minuten (echte Zeit: 5 Minuten) vor dem Ende.
- Beim Platzieren auf einer neuen Szene geht das Licht des Charakters mit.
- Stellst du **Licht** von Hand, brennt es unbegrenzt, und der Spieler kann es nicht löschen.
- **Licht-Zauber** aus dem Bogen (**Leuchten lassen**) zeigen ✨ und die Restzeit: Licht 4 Felder und Tageslicht 12 Felder je 1 Stunde, Flamme erzeugen und Feuerschild 2 Felder für 10 Minuten (nur am Wirker), Dauerhafte Flamme 4 Felder ohne Ende. In Shadowdark leuchtet **Licht** 6 Felder für 1 Stunde echte Zeit.
- **Abdecken** macht einen Licht-Zauber dunkel, seine Dauer läuft weiter. Wer Licht, Flamme erzeugen oder Feuerschild erneut wirkt, beendet das alte. Dauerhafte Flamme entfernst du, indem du **Licht** von Hand auf 0 stellst.

### Wände

Wände halten das Licht der Figuren auf. Dahinter bleibt es dunkel.

1. In der Kartenleiste **Wand zeichnen** anklicken.
2. Nacheinander Ecken anklicken. **Doppelklick** oder **Enter** schließt den Wandzug ab, **Esc** bricht ab.
3. **Letzte Wand weg** nimmt das zuletzt gezeichnete Stück zurück. **Alle Wände und Türen löschen** leert die Szene.

Du siehst die Wände als goldene Linien, sobald die Szene dunkel ist oder das Werkzeug aktiv ist. Spieler sehen die Linien nicht, nur ihre Wirkung.

### Wände aus dem Kartenbild vorschlagen

Für hochgeladene Karten: **Wand zeichnen → Aus dem Bild vorschlagen** (auch unter **Raster ausrichten**). Gerechnet wird in deinem Browser, das Bild geht an keinen fremden Dienst. Bis du übernimmst, sieht niemand sonst den Vorschlag.

1. **Raster:** Ist eins im Bild, steht die Feldgröße zur Auswahl (rosa Linien), oft samt halber oder doppelter Größe. **Raster übernehmen** setzt Größe und Versatz. Bei Sechsecken gibt es nur Wände.
2. **Wände:** Die hellblauen Linien sind der Vorschlag. Schmale Mauern werden zur Mittellinie, Fels bekommt einen Umriss knapp hinter der Kante. Die **Empfindlichkeit** ist passend zum Bild voreingestellt: niedriger nimmt nur das Dunkelste, höher auch Mittleres.
3. **Falsches löschen:** Linie anklicken (kleine Umrisse wie Tische verschwinden ganz) oder einen Rahmen darum ziehen. **Gelöschtes zurückholen** nimmt den letzten Schritt zurück.
4. **Wände übernehmen.** Rückgängig nimmt alle auf einmal zurück. Türen setzt du danach selbst.

- **Dünne Striche sind Wände:** für gezeichnete Pläne. Ohne Haken gelten dünne Linien als Raster oder Fugen.
- **Wände sind hell:** für Blaupausen und Pläne mit hellen Mauern auf dunklem Grund.
- Klappt am besten, wenn Mauern oder Fels deutlich dunkler sind als der Boden. Bei Wald und Wiese ist Zeichnen von Hand oft schneller.
- Wo schon eine Wand oder Tür steht, schlägt das Werkzeug nichts vor. Eine Szene fasst 1000 Wandstücke.
- Am Handy stecken Raster und Regler unter **Raster und Einstellungen**, damit die Karte frei bleibt.

### Niedrige Wände

Mauer, Hecke, Palisade: Im Werkzeug **Wand zeichnen** (und **Tür setzen**) steht das Feld **Höhe**. Leer = bis zur Decke. Mit Höhe gilt die Wand nur für alle, die niedriger sind:

- Wer mindestens so hoch fliegt, zieht darüber hinweg, sieht hinüber und wird von drüben gesehen. Sein Licht scheint darüber, und die Wand gibt keine Deckung.
- Niedrige Wände sind für dich blau statt golden.
- **Vorhandene Wände ändern** anhaken, Höhe einstellen und die Wandstücke anklicken (auch aus Baukasten oder Import). Bei Türen: Tür mit dem Werkzeug auswählen, Höhe ändern.
- Ihre Höhe stellen Spieler selbst ein. Auch eine verschlossene Tür mit Höhe hält Fliegende nicht auf; soll niemand hinüber, die Höhe leer lassen.
- Eine Geheimtür braucht dieselbe Höhe wie die Wand daneben, sonst verrät sie sich Fliegenden.

### Türen

1. **Tür setzen** anklicken.
2. Die Tür auf der Karte aufziehen (drücken, ziehen, loslassen).
3. Werkzeug mit **Esc** weglegen: Ein Klick auf den runden Griff öffnet oder schließt die Tür.

Bei aktivem Werkzeug wählt der Klick auf den Griff die Tür aus: Art und Schloss ändern, öffnen, aufdecken oder entfernen. **Letzte Tür weg** entfernt die zuletzt gesetzte Tür.

Geschlossene Türen halten Licht und Sicht auf wie Wände, offene nicht. Spieler können Türen in der laufenden Szene selbst öffnen und schließen, wenn ihre Figur daneben steht.

| Art / Schloss    | Für Spieler                                                                                                   | Für dich                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Geheimtür**    | eine gewöhnliche Wand, bis du sie aufdeckst oder jemand sie findet (der Server schickt sie auch nur als Wand) | violetter Griff; Klick deckt auf, der nächste Klick öffnet              |
| **Verschlossen** | sieht aus wie jede Tür; beim Öffnen kommt „Die Tür ist verschlossen.“                                         | roter Griff mit Schloss; Klick öffnet und schließt damit auf            |
| **Fenster**      | Sicht, Licht und Angriffe gehen durch, Figuren nur bei offenem Fenster                                        | hellblaue Linie; feste Fenster haben den Griff nur bei aktivem Werkzeug |

Mit einem SG können Spieler es selbst versuchen; ein leeres Feld heißt: nur du.

- **Schloss knacken** (Geschicklichkeit; bei D&D 5e mit Übungsbonus, wenn „Diebeswerkzeug“ unter „Übungen“ steht) und **Aufbrechen** (Stärke): Die Knöpfe bekommen Spieler, sobald jemand an der Tür gerüttelt hat. Aufgebrochenes bleibt offen, bis du es schließt.
- **Finden durch Suchen**: Spieler suchen über ihre Figur im Umkreis von 3 Feldern, nicht durch andere Wände.
- **Fenster**: „Spieler können es öffnen“ oder **Einschlagen** mit SG.

Den SG sehen Spieler nie. Bei Prozentwürfen (Call of Cthulhu, Delta Green) zählt statt des SG der Wert im Bogen. Jeder Versuch steht im Protokoll und kostet bei D&D 5e im Kampf die Aktion. Ob ein Charakter Diebeswerkzeug dabeihat, prüfst du.

Ist die Tür auf dem Kartenbild eingezeichnet, sehen Spieler sie trotzdem: Für Geheimtüren eine Karte ohne gemalte Tür nehmen.

### Sichtlinien

In dunklen Szenen sehen Spieler nur, was ihre eigenen Figuren sehen. Wände und geschlossene Türen verdecken die Sicht. Spieler ohne eigene Figur in der Szene sehen alles Beleuchtete. Du siehst immer alles.

Wichtig: Licht, Wände und Sichtlinien sind Darstellung, kein Geheimnisschutz. Was Spieler wirklich nicht sehen dürfen, deckst du mit dem Nebel zu oder versteckst es.

### Regionen

Regionen sind Bereiche auf der Karte mit Wirkung.

1. Knopf **Regionen** in der Werkzeugleiste, dann **Rechteck** (aufziehen) oder **Polygon** (Ecken klicken, Doppelklick/Enter: fertig).
2. Die neue Region ist gleich ausgewählt. Name, Wirkung und **Für Spieler sichtbar** im selben Feld einstellen.

Wirkungen:

- **Schwieriges Gelände:** Bewegung darin kostet im Kampf doppelt (jedes betretene Feld zählt zweimal).
- **Falle:** Betritt eine Figur den Bereich (auch im Vorbeigehen), kommt ein Rettungswurf mit SG und Schaden ins Protokoll, wie bei einem Zauber. NSC würfeln sofort, Spieler selbst. **Zustand bei Misserfolg** setzt z. B. vergiftet oder festgesetzt, im Kampf mit Dauer in Runden und auf Wunsch neuer Rettung am Zugende; außerhalb des Kampfs bleibt der Zustand, bis du ihn entfernst. **Auslösen:** einmalig (danach entschärft), bei jedem Betreten, oder wiederkehrend: dann trifft sie im Kampf auch jeden, der zu Beginn seines Zugs darin steht (höchstens einmal je Zug, z. B. Giftgas, Flammen). **Schaden automatisch abziehen:** Der Server zieht den Schaden nach dem Rettungswurf selbst ab (im Protokoll zurücknehmbar). Ausgelöste Fallen werden für alle sichtbar. Neue Fallen sind verborgen. **Finden durch Suchen: SG** und **Entschärfen: SG** lassen Spieler die Falle entdecken und mit einer Figur daneben unschädlich machen; ein misslungenes Entschärfen löst sie aus. Leer = geht nur durch dich.
- **Druckplatte:** Tritt eine Figur darauf (auch im Vorbeigehen), schaltet die Platte um, was mit ihr verbunden ist, genau wie ein [Hebel](#objekte): Türen, feste Lichter, Fallen, Falltüren und andere Regionen derselben Szene. **Auf der Karte verbinden**, dann die Ziele antippen. **Nur einmal, danach ruht sie** für Auslöser ohne Rückweg. Neue Platten sind verborgen und werden beim ersten Auslösen sichtbar; Fliegende lösen sie nicht aus.
- **Erhöhung (Mauer, Balkon, Dach):** Fläche mit **Höhe**. Wer mit dieser Höhe darauf steht (Höhe an der Figur einstellen), stürzt, sobald er die Fläche verlässt, ohne zu fliegen: 1W6 Schaden je volle 3 m, danach liegend, unter 3 m nur hinab. Liegt daneben eine niedrigere Erhöhung, endet der Sturz dort. Zum Hinabklettern erst die Höhe der Figur senken. Figuren am Boden gehen darunter hindurch. Schaltet ein Hebel oder eine Druckplatte die Erhöhung ab, stürzt, wer darauf steht.
- **Teleport/Treppe/Übergang:** Endet eine Bewegung darin, springt die Figur in die Mitte der Ziel-Region oder auf das nächste freie Feld daneben. Das Ziel liegt auf derselben Karte, einem anderen [Stockwerk](#stockwerke) oder in einer anderen Szene (Stadttor → Wald). Der Spieler folgt seiner Figur, die übrigen bleiben, wo sie sind. Mit **Nimmt die ganze Gruppe mit** gehen alle Spielerfiguren dieser Szene mit, sobald eine von ihnen den Bereich betritt; verborgene und gesperrte bleiben zurück, im Kampf geht jede für sich. Für den Rückweg die Ziel-Region ebenso verknüpfen.
- **Öffnung im Boden:** zeigt das Stockwerk darunter, auf Wunsch stürzen Figuren hinein, siehe [Blick hinab](#blick-hinab).
- **Ton-Zone:** Spielt eine Audio-Datei in Schleife bei jedem, dessen Figur darin steht (du hörst sie mit einer ausgewählten Figur).

**Wegstoßen** (D&D 5e, im Kampf) wirkt wie eine Bewegung: Wer in eine Falle, auf eine Druckplatte, in eine Grube oder über eine Kante gestoßen wird, löst sie aus bzw. stürzt; an einer verborgenen Fallgrube gibt es den Rettungswurf am Rand. Treppen und Teleporte nehmen Gestoßene nicht mit.

Verborgene Regionen, Fallenwerte, Ziele von Druckplatten und Teleportziele bleiben auf dem Server und erreichen Spieler nie. Die Fallhöhe steht erst beim Sturz im Protokoll.

### Kartennotizen (Pins)

Stecknadeln auf der Karte mit Titel und Text, z. B. Raumbeschreibungen zum Vorlesen.

1. Knopf **Kartennotiz setzen** (Stecknadel) in der Werkzeugleiste, dann auf die Karte klicken.
2. Titel, Text und Symbol (Info, Achtung, Geheimnis, Wichtig, Raum/Tür, Schatz) eintragen, **Speichern**.
3. Neue Notizen sind verborgen (blass, nur für dich). **Für Spieler sichtbar** deckt sie auf: Spieler sehen die Nadel
   und lesen den Text per Klick.

Anklicken öffnet eine Notiz zum Bearbeiten oder Löschen, Ziehen verschiebt sie. Notizen liegen über dem Nebel und
lassen sich mit Strg+Z zurücknehmen. Verborgene Notizen erreichen Spieler nie.

**Handout verknüpfen:** In der Notiz ein Handout wählen. Spieler sehen die Verknüpfung nur, wenn sie das Handout sehen
dürfen; sonst wirkt die Notiz wie eine ohne Handout. **Für alle freigeben** gibt es direkt aus der Notiz frei. Hat die
Notiz keinen eigenen Text, öffnet der Klick beim Spieler sofort das Handout.

**Alle auf einmal:** Ist das Werkzeug **Kartennotiz setzen** aktiv, erscheint rechts **Alle Notizen dieser Karte**:
**Aufdecken** oder **Verdecken**, auf Wunsch nur für ein Symbol (z. B. nur Raum/Tür).

### Beute

Truhen, Säcke und Besiegte mit Münzen und Gegenständen, aus denen die Spieler selbst nehmen.

1. Knopf **Beute ablegen** (Truhe) in der Werkzeugleiste, dann auf die Karte klicken. Oder: NSC-Figur wählen, im Reiter
   **Szene** auf **Als Beute ablegen** klicken; Münzen und Gegenstände kommen aus dem Bogen (Bogen und Figur bleiben).
2. Name, Symbol, Münzen und Gegenstände eintragen, **Speichern**.
3. **Für Spieler** bestimmt, was sie sehen: **verborgen** (nichts), **verschlossen** (nur den Behälter), **freigegeben** (Inhalt, sie dürfen nehmen).
4. Auf Wunsch **Schloss knacken: SG** und **Aufbrechen: SG** eintragen: Dann öffnen Spieler Verschlossenes selbst, mit einer
   Figur daneben. Den SG sehen sie nicht. Im Kampf kostet jeder Versuch die Aktion.

**Eingebaute Falle** (Haken an verborgener oder verschlossener Beute): trifft, wer sie knackt oder aufbricht, und wer beim Entschärfen scheitert. Mit **Finden durch Suchen: SG** entdecken Spieler sie vorher, mit **Entschärfen: SG** machen sie sie unschädlich. Öffnest du die Beute selbst, passiert nichts.

Werte aus dem Bogen (Waffe, Rüstung, Magie, Zauber) bleiben an der Beute und landen beim Finder.
Mit **❔ Verdecken** bekommt ein Fund einen Decknamen, siehe [Unerkannte Gegenstände](Charakterboegen.md#unerkannte-gegenstände).

Mit 🎁 im Bogen gibst du Gegenstände direkt an Charaktere oder die Gruppe, auch von einem NSC (sein Name bleibt geheim).

Freigegebene Beute verteilst du auch selbst: Ziel wählen (Charakter oder **Gruppe**), dann **Nehmen** oder **Alles nehmen**.
Jede Entnahme steht im Protokoll. Ziehen verschiebt die Beute, sie liegt über dem Nebel. Strg+Z ändert sie nicht, damit
Genommenes nicht doppelt zurückkommt. Nimmt jemand etwas, während du bearbeitest, weist das Fenster darauf hin; **Neu laden** holt den aktuellen Inhalt.

### Händler

1. Reiter **Gruppe** → **Händler**: Namen eintragen, unter **Sortiment** leer oder fertig (Krämer, Waffen, Rüstungen, Alchemist für D&D 5e) wählen, **Laden anlegen**.
2. **Verwalten**: Waren aus dem Kompendium suchen oder eigene hinzufügen, **Preis** und **Bestand** eintragen. Ohne Preis ist eine Ware nicht verkäuflich, ohne Bestand unbegrenzt. Preise dürfen Bruchteile sein (Fackel 0,01); beim Kauf zählt die aufgerundete Summe.
3. **Für Spieler geöffnet** anhaken. Vorher sehen Spieler den Laden nicht.

**Verkaufspreis in %** ist Aufschlag oder Rabatt, **Ankauf in %** bestimmt, was der Händler zahlt (0 = kauft nichts an, nie mehr als sein Verkaufspreis).
Er kauft, was in seinem Sortiment steht, auch bei Bestand 0, und bei D&D-Bögen alles aus der SRD-Preisliste. Magisches nur, wenn es mit denselben Werten im Sortiment steht.
Angekauftes landet im Sortiment. Du kannst unter **Kaufen** und **Verkaufen** auch selbst für einen Charakter oder die Gruppe handeln.
Jeder Handel steht im Protokoll; Strg+Z nimmt ihn nicht zurück. Beim Export kommen Läden mit, nach dem Import sind sie geschlossen.

## Spielzeit

In der Kopfleiste steht die Uhr der Spielwelt (**Tag 1 · 08:00** bei neuen Abenteuern, Symbol je Tageszeit). Ein Klick darauf öffnet die Knöpfe: Mit **+10 Min.**, **+1 Std.**, **+8 Std.** und **+1 Tag** stellst du sie vor, ✎ setzt Tag und Uhrzeit direkt. Das Auge blendet sie für Spieler ein; vorher sehen nur du sie und die Protokolleinträge.

- **Rasten** der Gruppe kosten Zeit: kurze Rast 1 Stunde, lange Rast 8 Stunden.
- **Kampfende** zählt die gespielten Runden mit 6 Sekunden je Runde.
- **Zauber mit Dauer** (z. B. Schild des Glaubens, Mal des Jägers, Beschwörungen) laufen beim Vorstellen ab; die Konzentration endet dann. Direktes Setzen lässt Wirkungen unberührt.

### Vorräte und Hunger

Das Brot 🍞 neben der Uhr schaltet ein, dass jeder Tageswechsel die Charaktere der Spieler eine Ration kostet, aus dem Bogen oder dem Gruppeninventar. Auf Reisen gilt das dann auch ohne den Haken **Vorräte verbrauchen**; kein Tag zählt doppelt. Springst du mehr als 7 Tage vor, gilt das als Zwischenzeit: Die Vorräte bleiben unangetastet und niemand hungert.

Wer nichts isst, hat **Hunger**. Bogen und Gruppenübersicht zeigen die Tage ohne Essen, eine Mahlzeit setzt sie zurück:

| System                       | Folgen                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| D&D 5e                       | nach 3 + KO-Modifikator Tagen (mindestens 1) je Tag eine Stufe Erschöpfung; Rasten baut keine ab |
| Mörk Borg                    | Rasten heilt nicht; ab dem dritten Tag 1W4 TP je Tag                                             |
| Shadowdark                   | die lange Rast bringt nichts                                                                     |
| Call of Cthulhu, Delta Green | Hausregel: ab dem vierten Tag je Tag eine Konstitutionsprobe, bei Misserfolg 1W3 TP              |
| eigene Vorlagen              | nur die Meldung im Protokoll                                                                     |

**Essen** im Bogen verbraucht eine Ration und beendet den Hunger. Bei dir geht das auch ohne Ration, etwa nach einem Festmahl. Verwandelte Charaktere (z. B. Tiergestalt) versorgen sich selbst. **Rückgängig** nimmt Mahlzeiten nur zusammen mit einer Reise oder Erkundungsrunde zurück, nicht nach dem Vorstellen der Uhr von Hand oder einer Rast.

### Kalender der Spielwelt

Uhr anklicken, dann **📅 Kalender**. Statt Tage zu zählen, zeigt die Spielzeit danach ein Datum (z. B. **12. Januar · 14:30**).

1. Vorlage wählen: **Echter Kalender (Erde)** mit Schaltjahren, richtigen Wochentagen und Mondphasen (gut für Call of Cthulhu und Delta Green) oder **Fantasy-Kalender**.
2. Anpassen: Monate (je Zeile Name und Tage), Wochentage, Schaltjahre, bis zu vier Monde, Datum von Spieltag 1 und Zeitrechnung.
3. Im Monatsblatt einen Tag anklicken und **+ Eintrag** wählen. Einträge können jedes Jahr wiederkehren.

- Spieler sehen den Kalender nur, wenn die Spielzeit eingeblendet ist, und darin nur Einträge mit **Für Spieler sichtbar**.
- Stellst du die Zeit vor, meldet der Chat die erreichten Einträge. Verdeckte liest nur die SL.
- Einträge hängen am Spieltag. Änderst du Monate oder Startdatum, bleiben sie dort und bekommen ein neues Datum.
- Export, Import und Kopie nehmen Kalender und Einträge mit.

### Erkundungsrunden

Zugfolge ohne Kampf, z. B. im Verlies: Jede Figur kommt einmal dran, danach rückt die [Uhr](#spielzeit) vor (Fackeln und Zauber laufen mit). Du findest sie im Reiter **Kampf**.

1. **Beginnen:** Es machen die auf der Karte ausgewählten Figuren mit, sonst alle sichtbaren Figuren der Spieler. Über der Karte erscheint die Leiste mit der Zugfolge.
2. **Nächster Zug** gibt weiter. Spieler beenden ihren eigenen Zug selbst. Waren alle dran, beginnt die nächste Runde.
3. **Zugfolge auswürfeln** sortiert nach Initiative, mit ▲ ▼ ✕ änderst du sie von Hand. **Figuren dazunehmen** ergänzt Ausgewählte.
4. **Zug zurück** geht auch über den letzten Rundenwechsel und stellt dann die Uhr zurück. Nach einem Neustart des Servers endet das am Rundenanfang.

**Dauer und Begegnungen dieser Szene:** Minuten je Runde (Vorgabe 10), dazu eine [Zufallstabelle](Zufallstabellen.md), die Chance je Probe (17 % entspricht 1 auf W6) und wie oft geprüft wird. Der Server würfelt am Rundenende. Bei einer Begegnung siehst du das Ergebnis zum Übernehmen; Monster darin stellst du mit [Als Begegnung setzen](Zufallstabellen.md#als-begegnung-setzen) auf die Karte. Spieler erfahren von Tabelle und Probe nichts. Steht die Gruppe auf mehreren Szenen, gilt die längste Dauer, geprüft wird je Szene bis zur ersten Begegnung.

**In den Kampf** trägt alle Figuren der Runde als Teilnehmer ein, Gegner ergänzt du wie gewohnt. Während des Kampfes ruht die Erkundung und läuft danach an derselben Stelle weiter. Hältst du das Spiel an, können Spieler ihren Zug nicht beenden.

### Reisen auf der Überlandkarte

Für Landkarten mit Hex- oder Quadratraster. Das Kartenwerkzeug **Reisen** (nur für dich) zeigt Gelände und Weg.

1. **Maßstab:** Misst die Szene noch in Metern, stellt ein Knopf sie auf 10 km je Feld. Andere Werte setzt du im Reiter **Szene**.
2. **Gelände malen:** Gelände wählen, dann Felder anklicken oder überstreichen. Alles Unbemalte hat das **übliche Gelände**.
3. **Ziel wählen:** Feld anklicken. Jeder weitere Klick führt den Weg zum nächsten Ziel fort, **Letztes Ziel entfernen** nimmt einen Schritt zurück. Du siehst Strecke und Dauer. Es reisen die ausgewählten Figuren, sonst alle sichtbaren Figuren der Spieler.
4. **Losziehen:** Die Figuren ziehen über alle Zwischenziele ins letzte Feld, die [Uhr](#spielzeit) geht vor. Mit Nebel deckt die Reise die Felder am Weg auf, so weit wie unter **Sicht in Feldern** eingestellt.

| Tempo   | Straße, Ebene, Wasser | Wald, Hügel, Gebirge, Sumpf, Wüste |
| ------- | --------------------- | ---------------------------------- |
| langsam | 3 km/h                | 1,5 km/h                           |
| normal  | 4,5 km/h              | 2,25 km/h                          |
| schnell | 6 km/h                | 3 km/h                             |

**Begegnungen:** Wähle je Gelände eine [Zufallstabelle](Zufallstabellen.md). Für jedes betretene Feld wird mit der eingestellten Chance gewürfelt. Kommt etwas dazwischen, hält die Gruppe in diesem Feld an und du siehst das Ergebnis zum Übernehmen. [Als Begegnung setzen](Zufallstabellen.md#als-begegnung-setzen) bringt Monster und Gruppe auf eine Szene deiner Wahl. Spieler erfahren vom Gelände, von den Tabellen und vom Wurf nichts.

**Tagesmarsch** (Vorgabe: nicht zählen):

- **Zauberflächen am Weg:** Führt der Weg durch eine Fläche oder fremde Aura, trifft sie jeden Reisenden einmal. Flächen, deren Dauer bis dahin abgelaufen ist, und Auren von Mitreisenden zählen nicht. Die Reise geht danach weiter.
- **Nachtlager:** Nach 8 Stunden Weg lagert die Gruppe 16 Stunden bis zum Aufbruch am nächsten Tag. Mehrere Reisen am selben Tag zählen zusammen, auch über mehrere Überlandkarten hinweg, nach 8 Stunden Pause beginnt der Marsch neu. Die Bögen frischt das Lager nicht auf: Dafür gibst du der Gruppe selbst eine lange Rast.
- **Gewaltmarsch:** Die Gruppe zieht durch, höchstens 24 Stunden am Stück. Für jede volle Stunde über 8 würfelt der Server bei D&D 5e eine KO-Rettung gegen SG 10 + Stunden über 8, Misserfolg bringt eine Stufe Erschöpfung. Wer reitet oder mitfährt, würfelt nicht. In anderen Systemen erinnert dich das Protokoll daran.

**Vorräte verbrauchen:** Jeder Charakter der Spieler isst je Reisetag eine Ration, auch an angebrochenen Tagen: erst unterwegs Gejagtes, dann aus dem eigenen Bogen, dann reihum aus dem Gruppeninventar. Es zählen Gegenstände, deren Name mit „Rationen“, „Proviant“ oder „Verpflegung“ beginnt, „(3 Tage)“ im Namen reicht drei Tage. Schon vor dem Losziehen siehst du, wem etwas fehlt. Was ein Tag ohne Essen bewirkt, steht unter [Hunger](#vorräte-und-hunger).

**Jagen und Sammeln** (Feld **Jagen**, sobald Vorräte zählen): Mit einem SG über 0 würfelt je Reisetag ohne Mahlzeit, wer es am besten kann (D&D 5e Überlebenskunst, Shadowdark Weisheit, Mörk Borg Präsenz, Call of Cthulhu und Delta Green Überleben). Wer die Gruppe führt, jagt nur, wenn es sonst niemand kann. Ein Erfolg bringt 1W6 Tagesrationen, Übriges landet im Gruppeninventar. Führt der Weg vor allem durch Gebirge oder Wüste, ist der SG um 5 höher; im schnellen Tempo jagt niemand. Spieler lesen nur, wie viel gefunden wurde.

**Verirren:** Mit einem SG über 0 würfelt je 8 Stunden Weg verdeckt, wer sich am besten auskennt (D&D 5e Überlebenskunst, Shadowdark Weisheit, Mörk Borg Präsenz, Call of Cthulhu und Delta Green Orientierung). Der SG gilt für schwieriges Gelände, in Ebene und auf Wasser ist er um 5 niedriger, auf Straßen verirrt sich niemand. Bei Misserfolg endet die Reise in einem falschen Nachbarfeld. Nur du erfährst davon aus dem Protokoll.

Während eines Kampfes wird nicht gereist. **Rückgängig** holt Figuren, Nebel, Uhr, Rationen (auch die der Gruppe), Hunger und Erschöpfung zurück, dazu alles, was unterwegs ablief: Zauber, Fackeln, Beschwörungen, Gestalten und aufgeladene Gegenstände. Hat der Wirker seither neu gezaubert, bleiben die Zauber, wie sie jetzt sind. Protokolleinträge bleiben stehen.

## Uhren und Kartenstapel

Über der Karte legst du mit **Fortschrittsuhr** und **Stapel** an:

- **Fortschrittsuhr:** Name und Abschnitte (2–12). Ein Klick füllt ein Feld, Rechtsklick oder Umschalt+Klick leert es. Mit **Für Spieler sichtbar** und **Spieler dürfen füllen** bestimmst du, wer sie sieht und bedient.
- **Kartenstapel:** Spielkarten (52 oder 54 mit Jokern) oder eigene Karten, eine pro Zeile. **Karte ziehen** legt die Karte offen ins Protokoll, verdeckt gezogen sehen sie nur du und der Ziehende. **Alle Karten zurück und mischen** setzt den Stapel zurück. Mit **Spieler dürfen ziehen** gibst du ihn frei.

## Tagebuch

Im Reiter **Tagebuch** schreiben alle am Tisch gemeinsam: Questlog, Hinweise, Namen. Jeder darf Einträge anlegen, ändern und löschen. Unter jedem Eintrag steht, wer zuletzt geändert hat. Für Geheimes nimm die **Notizen**, die nur du siehst. Spieler haben einen eigenen Reiter **Notizen**; was sie davon mit dir teilen, steht bei dir im Reiter **Notizen** unter **Von Spielern geteilt** (nur lesen, fehlt im Export).

**📜 Sitzung zusammenfassen** legt einen Eintrag zur letzten Sitzung an: Kämpfe, EP, Münzen, Beute, Stufenaufstiege und [Würfelstatistik](Wuerfeln.md#würfelstatistik). Er enthält nur, was alle sehen durften, und lässt sich frei ergänzen.

### Aufgaben

Über dem Tagebuch stehen die **Aufgaben** der Gruppe. **+ Neue Aufgabe** legt eine verborgene an; mit **Für Spieler sichtbar** gibst du
sie frei. Der Stand ist **offen**, **erledigt** oder **gescheitert**. Freigabe und Abschluss stehen im Protokoll. Spieler lesen nur.

### Personen und Orte

Darunter steht das Verzeichnis: wer und wo in eurer Geschichte, mit Bild, Namen und einem Satz. **+ Neue Person oder Ort** legt einen Eintrag an, auf Wunsch mit Ort (ein anderer Eintrag) und Spieltag. **Nur für die Spielleitung** ist dein Teil; ihn bekommen Spieler nie.

- Einträge beginnen verdeckt. Spieler erfahren von ihnen nichts, auch nicht über Suche, Vorschläge oder Verweise. **Sichtbar für** deckt sie auf, für alle oder für **Ausgewählte Spieler**, und nimmt sie wieder weg.
- **Ausgewählte Spieler** lesen am Eintrag „nicht allen bekannt“, aber nicht, wer ihn noch kennt. Schreiben sie Anmerkungen, sehen die anderen Eingeweihten sie samt Namen; deckst du später für alle auf, lesen alle mit.
- **Ordner** (unter **Bearbeiten**) ordnen dein Verzeichnis, gemeinsam für Personen und Orte. Spieler sehen sie nicht.
- Den Ort eines Eintrags lesen Spieler erst, wenn auch der Ort aufgedeckt ist, den Tag nur bei eingeblendeter [Spielzeit](#spielzeit).
- Direkt vom Tisch: **Vorstellen** steht im Kartenmenü einer Figur ohne Spieler und im Chat neben den NSC. Es deckt den Eintrag mit diesem Namen für alle auf oder legt ihn samt Bild an. Bei einem Handout öffnet **Ins Verzeichnis** ein vorbelegtes Fenster.
- Alle, die im Tagebuch schreiben dürfen, ergänzen **Anmerkungen**. Jeder ändert nur seine eigenen, du kannst jede löschen.
- Export und Kopie nehmen das Verzeichnis samt Anmerkungen mit.

## Lineal und Maßstab

Das Lineal steht allen offen, auch Spielern.

1. In „Kartenwerkzeuge“ auf **Lineal** klicken.
2. Auf der Karte ziehen. Die Anzeige lautet z. B. „4 Felder · 6 m“.
3. **Esc** beendet das Lineal.

Haken **Für alle zeigen** (erscheint bei aktivem Lineal): Die anderen sehen dein Lineal live mit.

Auch beim Ziehen einer Figur erscheint die zurückgelegte Strecke. Die Umrechnung stellst du pro Szene mit **Maßstab pro Feld** und **Einheit** ein, siehe [Raster und Maßstab](#raster-und-maßstab).

## Zeichnen und Markieren

In „Kartenwerkzeuge“ **Zeichnen** öffnet die Zeichenleiste (für alle, auch Spieler):

- **Freihand**, **Linie**, **Rechteck**, **Kreis**: auf der Karte ziehen. **Text**: klicken und Text eingeben.
- **Farbe** und **Stärke** gelten für neue Zeichnungen.
- **Radierer**: Zeichnung anklicken löscht sie. Spieler löschen nur eigene, du alle.
- **Nur für mich** (nur SL): Zeichnungen sehen nur du, z. B. Fallen oder Notizen auf der Karte. Sie erscheinen bei dir halbtransparent.
- **Alle Zeichnungen löschen** (nur SL): räumt die Karte der Szene auf.

Grenzen: 200 Zeichnungen pro Spieler und 2000 pro Szene.

## Rückgängig und Wiederholen

**Strg+Z** nimmt deinen letzten Schritt auf der Karte zurück, **Strg+Y** (oder Strg+Umschalt+Z) holt ihn wieder. Die
beiden Pfeil-Knöpfe unten in der Werkzeugleiste tun dasselbe. Zurücknehmen lassen sich: Figuren anlegen, ziehen,
ändern und löschen, Zeichnungen, Nebel, Wände, Türen, Regionen, Kartennotizen, Reisen samt Uhr und Szenen-Einstellungen (Karte, Raster, Dunkelheit, Wetter).
Eine zurückgenommene Bewegung gibt im Kampf die gezählte Strecke zurück. Der Tisch merkt sich die letzten 50 Schritte, bis der Server neu startet. Lebenspunkte und Zustände gehören zum
Bogen und Kampf und bleiben außen vor; Lebenspunkte nimmst du im [Protokoll](Kampf.md) zurück, auch von Hand eingetippte.

## Signal (Ping)

**Doppelklick** oder **Alt+Klick** auf die Karte setzt ein kurzes, pulsierendes Signal für alle (in deiner bzw. der Spielerfarbe). Mit **Umschalt** dazu ziehst du als SL alle Ansichten an diese Stelle. Signale auf einer Szene, die du nur vorbereitest, sehen Spieler nicht.

## Zeigestock

**Z** halten und die Maus bewegen: alle auf derselben Szene sehen deinen Zeiger live, mit Namen und in deiner Farbe. Loslassen nimmt ihn weg. Am Handy lange drücken und den Finger weiterziehen, oder das Werkzeug **Zeigestock** in der Leiste wählen und ziehen. Spieler können das auch, solange sie das Recht **Signal (Ping) und Zeigestock** haben.

## Menü der Karte

Rechtsklick oder langes Drücken auf eine Figur: **Bearbeiten** (Reiter Szene), **Vor Spielern verstecken** bzw. **Den Spielern zeigen**, **Sperren** bzw. **Entsperren**, **Kopieren**, **Löschen** (mit Nachfrage). Gehört die Figur zu einer Auswahl, gelten Verstecken, Sperren, Kopieren und Löschen für alle ausgewählten; die Zahl steht am Eintrag. **Strg+Z** holt die ganze Gruppe auf einmal zurück (Beschworene nicht).

Auch **Objekte**, **Lichter** und **Türen** haben dieses Menü: Lichter anzünden und löschen, Türen öffnen, schließen und verschließen, Geheimtüren aufdecken. **Bearbeiten** öffnet das passende Werkzeug mit dem Gedrückten.

## Notizen

Der Reiter **Notizen** ist nur für dich sichtbar. Spieler bekommen Notizen nie.

1. **+ Neue Notiz** klicken.
2. Titel und Text eintragen. Gespeichert wird, sobald du das Feld verlässt.
3. Mit „Gehört zu Szene“ bindest du eine Notiz an eine Szene, „Ganzes Abenteuer“ gilt für alle. Notizen der gerade bearbeiteten Szene stehen oben.
4. **Löschen** entfernt die Notiz.

### Texte einlesen und sichern

**Texte einlesen** im Reiter **Notizen** nimmt Markdown-Dateien (`.md`, `.markdown`, `.txt`), auch mehrere, oder ein ZIP davon, etwa
einen gepackten Obsidian-Ordner. Du kannst sie auch auf den Tisch ziehen.

- **Zuordnen:** Je Ordner oder je Datei wählst du **Notiz**, **Handout**, **Person**, **Ort** oder **Auslassen**. Heißt ein Ordner etwa „NSC“,
  „Orte“ oder „Handouts“, ist das schon vorgewählt.
- **Alles landet verdeckt.** Der Text von Personen und Orten steht im Teil **Nur für die Spielleitung**.
- **Ordner** bleiben erhalten, verschachtelte heißen dann „Kapitel 1 / Orte“.
- **Verweise** `[[Name]]` funktionieren weiter, auch mit Pfad, Überschrift oder Beschriftung. Gibt es das Ziel nicht, steht dort nur Text.
- **Handouts** kommen ohne Kommentare (`%%…%%`, `<!-- … -->`; fehlt das Ende, warnt das Fenster) und ohne die Angaben im Kopf der Datei an, denn die lesen später die Spieler.
- **Bilder** aus dem ZIP kommen mit, wenn ein Text sie zeigt (`![[Karte.png]]`, `![Karte](Bilder/Karte.png)`), und liegen danach in der Bibliothek. PNG, JPEG, WebP, GIF und AVIF, höchstens 200 auf einmal und 30 MB je Bild. Bilder und Links aus dem Netz stehen nur als Text da. Mehr als 20.000 Zeichen werden auf mehrere Einträge verteilt.
- **Auslassen, was es hier schon gibt** verhindert Doppeltes, wenn du denselben Ordner noch einmal einliest.
- **Grenzen:** 500 Einträge und 4 MB Text auf einmal, 1 MB je Datei, 200 MB je ZIP, 2000 Notizen und 2000 Handouts je Abenteuer.

**Als Markdown sichern** lädt alle Notizen als ZIP herunter: eine Datei je Notiz, Ordner als Ordner, die Bilder darin unter „Bilder“ (von Videos nur das Standbild). Die Szene einer Notiz steht nicht darin.

### Ablaufplan

Oben im Reiter **Notizen** bereitest du die Sitzung vor: Art und Ziel wählen, auf Wunsch ein **Stichwort** dazu, **Schritt anlegen**.
Ein Klick startet den Schritt und hakt ihn ab:

| Art             | Knopf         | Was passiert                                                                                                               |
| --------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Szene           | **Zeigen**    | wird für alle Spieler aktiv                                                                                                |
| Begegnung       | **Beginnen**  | setzt die Monster und beginnt den Kampf mit allen sichtbaren Figuren der Spieler auf der Szene, auch auf verborgener Szene |
| Handout         | **Freigeben** | für alle Spieler                                                                                                           |
| Tabelle         | **Würfeln**   | Ergebnis im Reiter **Tabellen**, nur für dich bis zur Übernahme                                                            |
| Notiz           | **Öffnen**    | springt zur Notiz                                                                                                          |
| Person oder Ort | **Aufdecken** | für alle Spieler                                                                                                           |
| Merkzettel      | –             | nur abhaken                                                                                                                |

↑ und ↓ ordnen, der Haken lässt sich auch von Hand setzen. **Noch einmal** wiederholt einen erledigten Schritt; bei Begegnungen
kommen die Monster dann ein zweites Mal. Spieler sehen vom Plan nichts.

### Texte formatieren

Handouts, Notizen, Kartennotizen und Tagebuch zeigen Formatierung. **Bearbeiten** öffnet das Textfeld mit Knöpfen
darüber, **Vorschau** zeigt das Ergebnis. Du kannst die Zeichen auch selbst tippen:

| Eingabe                                     | Ergebnis                                     |
| ------------------------------------------- | -------------------------------------------- |
| `# Titel`, `## Titel`, `### Titel`          | Überschrift                                  |
| `**fett**`, `*kursiv*`                      | **fett**, _kursiv_                           |
| `- Punkt`, `1. Punkt`                       | Liste, Unterpunkt mit zwei Leerzeichen davor |
| `> Text`                                    | Vorlesekasten                                |
| `---`                                       | Trennlinie                                   |
| `\| A \| B \|`, darunter `\| --- \| --- \|` | Tabelle                                      |

Der **Vorlesekasten** hebt Text zum Vorlesen auf Pergament hervor. In einem Handout sehen ihn auch die Spieler: Er ist
kein Versteck. HTML, Internet-Links und Bilder aus dem Netz bleiben normaler Text. Ein `\` davor zeigt ein Zeichen unverändert (`\*`).

### Bilder im Text

Der Bild-Knopf über dem Textfeld fügt ein Bild aus der Bibliothek ein oder lädt eines hoch. Im Text steht dann
`![Beschreibung](bild:…)` in einer eigenen Zeile. Das geht überall, wo es die Formatierung gibt: Handouts, Notizen, Kartennotizen, Tagebuch,
Aufgaben, Kalender, Personen und Orte. Ein Klick auf das Bild öffnet es groß.

- **Spieler** laden ein Bild aus deinen Texten nur, solange sie es am Tisch sehen dürfen: im Text oder sonst, etwa als Figur. Verdeckst du das Handout wieder, ist auch das Bild weg.
- Im **Tagebuch** fügt nur die Spielleitung neue Bilder ein. Spieler können den Verweis auf ein Bild, das sie gerade sehen, in Tagebuch und eigene Notizen übernehmen; dort bleibt es dann, auch wenn du das Handout wieder verdeckst.
- **Kopie und Export** des Abenteuers nehmen die Bilder mit, die Speicherübersicht zählt sie als benutzt. Eigene Notizen der Spieler zählen dort nicht.
- Löschst du ein Bild aus der Bibliothek, steht im Text nur noch die Beschreibung, bei dir rot unterstrichen.
- Dient dasselbe Bild als Karte einer Szene mit Nebel oder Dunkelheit, sehen Spieler es auch im Text nur so wie auf der Karte oder gar nicht.

### Verweise und Würfel im Text

| Eingabe             | Ergebnis                                                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[[Krypta]]`        | springt zu Szene, Bogen, Handout, Notiz, Tagebuch, Tabelle, Aufgabe, Kartennotiz, Person oder Ort, Hausregel, Kompendium-Eintrag oder Regelhilfe „Krypta“ |
| `[[Krypta\|Gruft]]` | dasselbe, angezeigt wird „Gruft“                                                                                                                          |
| `[[2W6+3]]`         | Würfelknopf                                                                                                                                               |
| `[[2W6+3\|Feuer]]`  | Würfelknopf mit Beschriftung                                                                                                                              |

Nach `[[` und den ersten Buchstaben erscheinen Vorschläge. Tragen mehrere Einträge denselben Namen, gilt der erste in der
Reihenfolge der Tabelle. Rot unterstrichen heißt: kein Eintrag mit diesem Namen. Beides geht auch im **Chat**.

**Umbenennen** zieht Verweise in Handouts, Notizen, Kartennotizen, Kalender, Aufgaben, Personen und Orten, Hausregeln und Tagebuch nach. Sehen nicht alle
Spieler das Ziel, bleibt in ihren Texten der alte Name als Beschriftung stehen, und im Tagebuch ändert sich nichts. Heißt noch
etwas anderes wie der alte oder der neue Name, bleibt der Verweis, wie er ist. Geschriebenes im Chat ändert sich nie.
Benennt ein Spieler seinen Charakter um, folgt nur das Tagebuch, deine Texte bleiben.

- **Spieler** bekommen einen Verweis nur, wenn sie das Ziel sehen dürfen. Sonst steht dort bloß der angezeigte Text. Ist der
  Name selbst geheim, schreibe deshalb `[[Name|harmloser Text]]`: Der Name verlässt den Server dann nicht. Szenen, Tabellen,
  Notizen, Monster und NSC sind für Spieler nie verlinkt, Kartennotizen nur aufgedeckt und auf ihrer Szene, Aufgaben, Personen, Orte und Hausregeln nach der
  Freigabe.
- **Ausnahme Tagebuch:** Dort schreiben und lesen alle denselben Text, auch den Namen vor dem `|`.
- Würfe aus Notizen und aus noch nicht für alle freigegebenen Texten sind bei dir **verdeckt**.

### Ordner

Handouts (unter **Bearbeiten**), Notizen, Szenen (im Abschnitt „Karte: …“), Bögen, Personen und Orte haben ein Feld **Ordner**: vorhandenen wählen oder neuen Namen eintippen,
leer = kein Ordner. Ordner lassen sich auf- und zuklappen (merkt sich das Gerät), umbenennen und auflösen; die Einträge
bleiben dabei erhalten. Ein schon vorhandener Name legt beide Ordner zusammen. Spieler sehen Ordnernamen nie.

**Szenen und Bögen sortieren:** Am Griff **⠿** ziehen, mit Maus oder Finger, auch in einen anderen Ordner oder auf dessen
Kopfzeile. Mit der Tastatur: Griff ansteuern, **↑**/**↓**. Bögen stehen nach Namen, bis du sie in ihrem Ordner sortierst; neue
kommen dann ans Ende. Die Reihenfolge der Szenen gilt auch in Auswahllisten.

## Suche

**Strg+K** (Mac: Cmd+K) oder die Lupe oben rechts durchsucht Szenen, Bögen, Handouts, Notizen, Kartennotizen, Tagebuch,
Tabellen und Kompendium, auch im Text. Mit Pfeiltasten wählen, **Enter** springt zum Treffer: Reiter, Ordner und Eintrag
gehen auf; bei Szenen und Kartennotizen wechselt nur deine Ansicht, nicht die der Spieler.

## Regelstand 2014 oder 2024

D&D 5e läuft je Abenteuer nach den Regeln von **2014** (Vorgabe, auch für alle bestehenden Abenteuer) oder **2024** (SRD 5.2.1). Wählbar beim Anlegen, umstellen: **Mehr** → **SL-Schirm** → **Regelstand**. Vor dem Wechsel stehen die Folgen da, danach meldet ihn das Protokoll allen. Export und Kopie behalten den Stand.

| Thema               | 2014                                  | 2024                                                                                  |
| ------------------- | ------------------------------------- | ------------------------------------------------------------------------------------- |
| Erschöpfung         | Stufentabelle, ab 4 halbes TP-Maximum | je Stufe −2 auf W20-Prüfungen und −1,5 m                                              |
| Überraschung        | erster Zug verloren                   | Nachteil auf Initiative                                                               |
| Packen, Stoßen      | vergleichende Probe                   | Rettungswurf des Ziels gegen 8 + ST + Übungsbonus                                     |
| Tränke              | zählt der Tisch                       | Bonusaktion                                                                           |
| Zauberplätze je Zug | unbegrenzt                            | höchstens ein Zauber mit Zauberplatz, Reaktionen mitgezählt                           |
| Betäubt             | keine Bewegung                        | Bewegung bleibt                                                                       |
| Gepackt             | Bewegung 0                            | dazu Nachteil auf Angriffe gegen andere als den Packenden                             |
| Waffenbeherrschung  | gibt es nicht                         | [Folgen am Treffer](Kampf.md#klassenmerkmale-im-regelstand-2024)                      |
| Völker, Merkmale    | Gerissenheit nur gegen Magie          | gegen alles; [Liste](Kampf.md#merkmale-die-von-selbst-zählen-dd-5e)                   |
| Klassenmerkmale     | Stand von 2014                        | [geänderte Merkmale](Kampf.md#klassenmerkmale-im-regelstand-2024)                     |
| Verstecken          | gegen passive Wahrnehmung             | gegen SG 15                                                                           |
| Inspiration         | besseres Ergebnis zählt               | neues Ergebnis gilt                                                                   |
| Konzentration       | halber Schaden, ohne Grenze           | höchstens SG 30                                                                       |
| Lange Rast          | halbe Trefferwürfel                   | alle Trefferwürfel; bei der kurzen Rast heilt jeder mindestens 1                      |
| Hunger              | nach 3 + KO-Modifikator Tagen         | ab dem fünften Tag                                                                    |
| Kompendium          | Monster, Zauber, Gegenstände SRD 5.1  | Fassung des SRD 5.2.1, die andere über einen Filter                                   |
| Gestalt wechseln    | TP des Tiers                          | eigene TP, dazu temporäre                                                             |
| Gegenzauber         | Probe des Reagierenden                | KO-Rettungswurf des Unterbrochenen, sein Zauberplatz bleibt                           |
| Versetzte Flächen   | treffen erst am Zug                   | treffen sofort, wen sie erreichen                                                     |
| Beschwörungen       | Tiere beschwören setzt Tiere          | [Wesen mit Werten je Grad](Kampf.md#beschwörungen-vertrauter-tiere-spirituelle-waffe) |
| Begegnungen         | angepasste EP gegen vier Schwellen    | reine EP gegen das Budget: niedrig, moderat, hoch                                     |

Die Zauberplatz-Grenze gilt nur im laufenden Kampf und nur für Spieler, die Spielleitung darf mehr. [Erstellung](Charakterboegen.md#mit-den-regeln-von-2024) und [Aufstieg](Charakterboegen.md#aufstieg-mit-den-regeln-von-2024) folgen ebenfalls dem Regelstand; bestehende Bögen und bereits eingesetzte Monster rechnet niemand um, Bögen zeigen einen Hinweis. Der Wechsel zurück auf 2014 senkt die TP von Figuren mit Erschöpfung 4 und mehr sofort auf das halbe Maximum.

## SL-Schirm

**Mehr** (drei Punkte oben rechts) → **SL-Schirm** zeigt die [Regelhilfe](Spieler.md#regelhilfe) der Spieler und dazu Übersichten für
dich (durchgestrichenes Auge): Schaden für Fallen, Gegenstände zerstören, Reisetempo, Moral, Schwierigkeit festlegen, je nach
System. Suchfeld und Abschnitte grenzen ein; alles steht auch in **Strg+K**.

### Hausregeln

Ganz oben stehen eure eigenen Regeln. **+ Neue Hausregel** nimmt Titel und Text, mit Formatierung, Bildern, Verweisen und Würfelknöpfen. Mit dem
Haken **Für alle Spieler** steht sie auch in deren Regelhilfe, ohne ihn nur auf deinem Schirm (durchgestrichenes Auge); Spieler merken davon nichts.
**Strg+K** findet Hausregeln, `[[Titel]]` verweist auf sie und geht dabei gleichnamigen eingebauten Regeln vor. Export und Kopie nehmen sie mit, höchstens 200 je Abenteuer.

## Handouts

Handouts sind Briefe, Hinweise oder Bilder für die Spieler.

1. Reiter **Handouts**, **+ Neues Handout**.
2. **Titel** eintragen, **Text** und/oder **Bild** hinzufügen, **Anlegen**.
3. Wähle unter **Sichtbar für**:
   - „Niemand (noch verdeckt)“: Spieler sehen nichts davon.
   - „Alle Spieler“
   - „Ausgewählte Spieler“: dann die Namen anhaken.
4. Spieler erhalten das Handout, sobald es für sie sichtbar ist. Ein neues Handout ist beim Spieler mit „neu“ markiert.

**Bearbeiten** ändert Titel, Text und Bild, **Löschen** entfernt das Handout. Titel oder Bild anklicken zeigt es in Großansicht.

**PDF als Handout:** Unter **Bild oder PDF** geht auch eine PDF (bis 60 MB). Anklicken öffnet den Betrachter: blättern
(auch mit ←/→), vergrößern, laden. Wer das Handout sieht, kann die **ganze** PDF lesen und laden. Sollen die Spieler nur
eine Seite sehen, lass das Handout verdeckt und nimm **Zeigen**.

### Bewegte Handouts

Animierte Bilder und Videos laufen im Handout und bei **Bild zeigen** in Schleife und zunächst stumm. Darunter stehen
**Pause** und, wenn das Video eine Tonspur hat, **Videoton an**; beides gilt nur für den, der klickt (Lautstärke: eigener
Regler im Reiter „Musik“). Bei „Weniger Bewegung“ und Grafik „Niedrig“ steht zuerst das Standbild, **Abspielen** startet es.
Dient dieselbe Datei als Karte unter Nebel, sehen Spieler sie auch hier nicht.

### Bild zeigen (Bühne)

- **Zeigen** am Handout oder **Bild zeigen** (beliebiges Bild aus der Bibliothek): wählen, ob **Allen** oder **Ausgewählten Spielern**.
- Das Bild blendet bei den Empfängern bildschirmfüllend ein, mit Titel und Text. Klick oder Esc schließt es nur bei dem, der klickt.
- Bei einer PDF wählst du die **Seite** und blätterst danach unten mit ◀ ▶ für alle. Spieler bekommen nur die gezeigte
  Seite als Bild, nie die Datei.
- Das Handout wird dabei **nicht** freigegeben: Sichtbarkeit bleibt, wie sie ist.
- Oben erscheint bei dir „Bühne: …“ mit **Für alle schließen**. Wer später dazukommt, sieht das offene Bild auch.
- Kartenleiste, Knopf **Ansicht aller auf meinen Ausschnitt**: zieht alle Spieler auf deinen Kartenausschnitt samt Zoom (wie Umschalt+Doppelklick, nur mit Zoom).

### NSC im Gespräch

- **Sprechblase:** Spricht eine Figur (Auswahl **Ich spiele als**), steht der Text kurz über ihr auf der Karte. Das gilt auch für die Charaktere der Spieler. Langes ist gekürzt, ganz steht es im Protokoll.
- **Schnellwechsel:** Über dem Chatfeld stehen die NSC der gezeigten Szene. Ein Klick wählt den Sprecher, ein zweiter spricht wieder als Spielleitung. Verborgene Figuren sind gestrichelt.
- **Groß zeigen:** Solange der Knopf gedrückt ist, erscheint das Gesagte statt als Blase groß mit Bild und Namen unten auf der Karte. Es verschwindet nach der Lesezeit; jeder kann es bei sich vorher schließen.
- Wer die Zeile im Protokoll nicht liest (Flüstern, andere Szene), sieht nichts davon. Fremde Sprachen und unbekannte Namen erscheinen wie im Protokoll. Über verborgenen Figuren sehen Spieler keine Blase, groß gezeigt fehlt ihr Bild. Ein NSC ganz ohne Figur zeigt sein Porträt, wenn Spieler das Aussehen neuer Gegner kennen dürfen.
- Neue NSC samt Figur legt der Knopf **🎲 NSC** in den [Zufallstabellen](Zufallstabellen.md) an.
- Abschalten je Gerät: oben rechts **Mehr**, **Sprechblasen und Gesprächsbild zeigen**.

## Spielerverwaltung

Der Reiter **Spieler** ist deine Zentrale.

### Einladungslink

1. Reiter **Spieler**, Abschnitt „Neue Spieler einladen“.
2. **Einladungslink kopieren** klicken und den Link an die Runde schicken (z. B. per Discord). Den Knopf gibt es auch oben in der Kopfzeile und auf der Übersicht.
3. Wer den Link öffnet, gibt einen Namen ein und sitzt am Tisch.

Link ungültig machen: Auf der Übersicht **Neuen Link erzeugen**. Der alte Link funktioniert danach nicht mehr, bereits beigetretene Spieler bleiben drin.

### Teilnehmer

Unter „Teilnehmer“ steht pro Spieler eine Karte. Der Punkt zeigt, ob der Spieler online ist. Du kannst dort:

- den **Namen** ändern und die **Farbe** wählen,
- Charaktere und Figuren zuweisen (siehe [Charaktere zuweisen](#charaktere-zuweisen)),
- **Zuschauer** an- oder abhaken (siehe [Zuschauer](#zuschauer)),
- **Persönlichen Link kopieren**,
- den Spieler **Entfernen**,
- mit **Ansicht** den Tisch durch seine Augen sehen (siehe [Spieleransicht](#spieleransicht)).

### Vertretung

Fehlt jemand, wählst du auf seiner Karte unter **Heute**:

- **Heute nicht dabei:** Proben an alle, das Hinzufügen aller Figuren und das Würfeln der ganzen Gruppe im Kampf, Erkundungsrunden, Gruppenrast und
  Mahlzeiten übergehen seine Charaktere. Einzeln auswählen kannst du sie weiterhin. Die Belohnung fragt nach, ob sie trotzdem etwas bekommen.
- **SL spielt mit:** Du führst die Charaktere, sie zählen überall mit.
- **… vertritt:** Ein Mitspieler führt Bogen und Figuren zusätzlich zu seinen eigenen: ziehen, würfeln, bearbeiten, durch ihre Augen sehen.
  Vertreten kann nur, wer selbst da ist und nicht bloß zuschaut.

Der Platz bleibt beim Besitzer; kommt er dazu, können beide handeln. Der Vertreter darf auch Gegenstände und Münzen des Charakters
weitergeben, selbst an den eigenen; das Protokoll nennt jede Übergabe. Geflüstertes, Handouts und verdeckte Würfe des Besitzers
bekommt der Vertreter nicht. **Ist da** beendet es, ebenso **Ich bin wieder da** beim Besitzer; der Vertreter kann im Bogen
**Vertretung abgeben**. Alle lesen im Protokoll, wer für wen spielt.

Von selbst endet es mit dem Abend: sechs Stunden nach dem letzten offenen Wurf, wenn seit dem Eintragen gespielt wurde (mindestens drei Würfe). Du liest das im Protokoll.
Stellst du es vorab ein, wartet es auf den nächsten Abend.

### Spieleransicht

**Ansicht** auf der Karte eines Spielers zeigt dir Karte, Protokoll, Handouts und Kampf genau so, wie der Server sie für
diesen Spieler filtert, auch wenn er gerade nicht da ist. Ein gelber Rahmen und die Leiste „Ansicht von …“ erinnern
daran. Du kannst dort nur ansehen; Änderungen am Tisch kommen live an. **Ansicht beenden** bringt dich zurück zu deiner
Szene und deinem Reiter. Der Spieler merkt davon nichts und gilt dadurch nicht als online.

### Rechte der Spieler

Reiter **Spieler**, Abschnitt **Rechte der Spieler**: Haken weg heißt, kein Spieler darf es mehr. Wirkt sofort, gilt
für alle Spieler des Abenteuers ohne eigene Ausnahme, die SL darf immer alles.

- **Zeichnen und Zauberflächen** samt Radierer (auch magische Dunkelheit)
- **Lineal**
- **Signal (Ping) und Zeigestock**
- **Im Tagebuch schreiben** (lesen geht weiter)
- **Frei würfeln**: Würfelfeld, Schnellwürfe, Angriffe und Zauber mit Rettungswurf. Angeforderte Proben, Rettungswürfe,
  Initiative und Todesrettung gehen immer.
- **Echte Würfel** (Vorgabe: aus): Eigene Würfe der Spieler fragen nach den Augen vom Tisch, siehe
  [Würfeln](Wuerfeln.md#echte-würfel). Braucht für freie Würfe und Angriffe auch **Frei würfeln**.

**Ausnahmen je Spieler:** Auf der Karte des Spielers unter **Eigene Rechte** stellst du jedes Recht auf „Wie Gruppe“,
„Erlaubt“ oder „Gesperrt“. Die Ausnahme geht vor; die Zahl daneben zeigt, wie viele gesetzt sind. Andere Spieler erfahren
davon nichts. Wer über den Einladungslink unter neuem Namen beitritt, beginnt ohne Ausnahmen; sicher sperrst du nur für die
ganze Gruppe.

### Zuschauer

Für einen Bildschirm am Tisch, einen Stream oder Gäste: Beim Beitreten über den normalen Einladungslink
**Nur zuschauen** anhaken, oder du hakst auf der Karte der Person **Zuschauer** an. Zuschauer

- sehen, was die Figuren aller Spieler ihrer Szene **zusammen** sehen (Nebel, Dunkelheit), nie SL-Geheimnisse,
- können nichts bewegen, würfeln oder schreiben,
- haben oben den Knopf **Nur Karte**, der die Seitenleiste ausblendet.

Zuschauer kennen damit auch, was sonst nur ein einzelner Spieler sieht; machst du sie zu Spielern, bleibt ihnen die
bis dahin erkundete Karte. Wer zuschaut, steht mit Augensymbol in der
Kopfzeile. Die Rolle ändert nach dem Beitritt nur die SL.

### Tisch-Bildschirm

Ein Fernseher oder Beamer im selben Raum zeigt nur die Karte, auf Wunsch groß genug für echte Miniaturen.

1. Am Gerät über den Einladungslink mit **Nur zuschauen** beitreten, oben **Tisch-Bildschirm** und **Einschalten**. Leisten
   verschwinden, die Karte lässt sich dort nicht mehr verschieben. Der blasse Knopf unten rechts führt zurück zu den Einstellungen.
   Nach dem Neuladen bleibt das Gerät Tisch-Bildschirm.
2. Für Miniaturen **Felder in echter Größe** anhaken, den hellen Balken einmal mit dem Lineal messen und die Länge eintragen.
   Ein Feld ist dann 2,5 cm groß (änderbar). Das Gerät merkt sich den Abgleich, auch bei anderem Browser-Zoom.
3. Du steuerst von deinem Platz aus: Werkzeug **Tisch-Bildschirm** in der Kartenleiste (erscheint, sobald es einen Zuschauer
   gibt). Den blauen Rahmen ziehen oder daneben klicken; **Mein Ausschnitt** zeigt am Tisch, was du gerade siehst, **−/+** zoomt,
   **Drehen** dreht um 90°. Die dicke Kante des Rahmens ist unten am Bildschirm; Figuren bleiben lesbar.
4. Sitzt ihr an einer anderen Kante, wähle am Gerät **Lesbar von** (unterer, linker, oberer oder rechter Kante): Figuren, Sprechblasen,
   Zugleiste, Uhren und gezeigte Bilder stehen dann für diese Kante richtig herum. Die Karte dreht weiter die SL.
5. **Weglassen** blendet am Tisch die Spielerfiguren oder alle Figuren aus. Licht und Sicht rechnen weiter mit ihnen, also
   zieh sie auf der Karte mit.

Der Ausschnitt gilt je Szene, Drehung und Weglassen fürs ganze Abenteuer. „Ansicht aller auf meinen Ausschnitt“ lässt den
Tisch-Bildschirm in Ruhe. In echter Größe steht der Zoom fest.

### Weitere Spielleitung

Zu zweit leiten, ohne zweites Konto. Reiter **Spieler**, Abschnitt **Weitere Spielleitung**:

1. **Einmal-Link erzeugen**, dann **Link kopieren** und nur an die Person schicken, die mitleiten soll. Er gilt einmal
   und 7 Tage; eine offene Einladung kannst du **Zurückziehen**.
2. Die Person öffnet den Link, gibt ihren Namen ein und sitzt als SL am Tisch. Ihr Browser merkt sich den Zugang, die
   Startseite führt sie zurück.
3. **Zugang entziehen** wirkt sofort, auch wenn sie gerade am Tisch ist.

Sie sieht und darf alles am Tisch, auch Geheimes, und hat eine eigene Makroleiste. Beim Besitzer bleiben: Abenteuer
löschen, umbenennen, kopieren und exportieren, Spieler und weitere Spielleitungen einladen, persönliche Links sowie die
Bibliothek mit Dateien aus anderen Abenteuern. Höchstens fünf, offene Einladungen zählen mit. Für ein anderes Gerät
braucht sie einen neuen Link.

### Wiederbeitritt

Der Browser merkt sich den Zugang. Wechselt ein Spieler das Gerät oder hat Browserdaten gelöscht, öffnet er den
normalen Einladungslink, gibt seinen Namen ein und klickt **Ich war schon dabei**:

1. Über deinem Tisch erscheint „… möchte zurück an den Tisch“ mit einer Nummer. Gibt es einen Platz mit diesem Namen, ist
   er schon gewählt; sonst wähle ihn aus.
2. Lass dir die Nummer nennen; der Spieler sieht dieselbe. So bekommt niemand sonst seinen Platz. Ist der Platz gerade verbunden,
   steht eine Warnung dabei.
3. **Bestätigen**: Der Spieler sitzt mit Charakteren, Figuren und Rechten wieder am Tisch. Das alte Gerät behält seinen
   Zugang. **Ablehnen** verrät ihm nichts über den Platz.

Eine Anfrage gilt zehn Minuten. Sie erscheint nur beim Besitzer des Abenteuers, nicht bei weiteren Spielleitungen. Ist
jemand schon versehentlich als „Cem 2“ beigetreten, kann er den Einladungslink noch einmal öffnen und so zurückkehren;
„Cem 2“ entfernst du danach von Hand.

Ohne Anfrage, zum Beispiel wenn du nicht am Tisch bist, geht der persönliche Link:

1. Auf seiner Karte **Persönlichen Link kopieren** klicken.
2. Link an den Spieler schicken. Er ist **nur einmal nutzbar** („Einmal nutzbar – z. B. für ein anderes Gerät.“).
3. Ist der Link schon benutzt, erscheint beim Spieler „Dieser persönliche Link ist ungültig oder wurde schon benutzt. Bitte die Spielleitung um einen neuen.“ Dann einfach einen neuen kopieren.

### Entfernen

1. Auf der Spielerkarte **Entfernen** klicken und bestätigen.
2. Figuren und Charaktere des Spielers bleiben erhalten und gehören dann der Spielleitung.
3. Der Spieler sieht „Die Spielleitung hat dich aus diesem Abenteuer entfernt.“

## Charaktere zuweisen

Auf der Spielerkarte im Reiter **Spieler**:

1. Bei „Charaktere“ im Auswahlfeld **Charakter zuweisen …** einen Charakter wählen.
2. Bei „Figuren (aktuelle Szene)“ genauso **Figur zuweisen …**.
3. Mit ✕ am Namen hebst du die Zuordnung auf („Zuordnung lösen“).

Alternativ stellst du **Gehört** direkt am Charakter oder an der Figur ein. „NSC (nur Spielleitung)“ heißt: kein Spieler besitzt ihn.

Wichtig: Spieler sehen nur Charaktere, die einem Spieler zugewiesen sind. NSC-Bögen bleiben bei dir. Ein Spieler darf nur als eigener Charakter sprechen und würfeln, siehe [Charakterbögen](Charakterboegen.md).

## Gruppe

Reiter **Gruppe**: Übersicht aller Spielercharaktere (TP, RK, passive Wahrnehmung, Zustände, Erschöpfung, Zauberplätze, Trefferwürfel, Münzen), dazu Gruppenkasse und Gruppeninventar. Spieler sehen und bearbeiten Kasse und Inventar ebenfalls.

- **Nächste Sitzung:** **Termin planen** (Beginn in deiner Ortszeit, Dauer, Titel, Hinweis). Spieler sagen zu oder ab, du siehst die Antworten. Ein neuer Beginn setzt die Antworten zurück; **Absagen** löscht den Termin. Beim Export wandert er ohne Antworten mit.
- **Terminserie:** unter **Wiederholung** „jede Woche“ oder „jede zweite Woche“ wählen. Nach jeder Sitzung steht von selbst die nächste an, zur selben Ortszeit und mit neuen Antworten. **Fällt aus** überspringt einen Termin, **Serie beenden** löscht alles. Beim Verschieben entscheidest du, ob nur dieser Termin oder die ganze Serie umzieht.
- **Abstimmung starten:** zwei bis fünf Zeitpunkte vorschlagen, Spieler stimmen über jeden ab. „beste Wahl“ markiert den Vorschlag mit den meisten Zusagen; **Übernehmen** macht einen Vorschlag zur nächsten Sitzung, die Stimmen werden zu Antworten. Eine laufende Serie geht danach am gewohnten Tag weiter. Die Abstimmung wird nicht exportiert.
- **Einzahlen/Entnehmen** mit „ohne Bogen“ ändert nur die Kasse, mit einem Charakter wandern die Münzen vom bzw. in dessen Bogen.
- **Gleichmäßig verteilen** teilt die ganze Kasse auf alle Spielercharaktere (Rest an die ersten, alphabetisch).
- Kasse und Inventar wandern mit Export/Import.

## Export und Import

### Exportieren

Auf der Übersicht beim Abenteuer **Exportieren** klicken. Du erhältst eine ZIP-Datei mit dem Abenteuer samt Karten, Bildern und Audio.

Nicht enthalten: Spieler und Protokoll. Zuordnungen zu Spielern entfallen.

### Importieren

1. Auf der Übersicht **Abenteuer importieren (ZIP)** klicken.
2. ZIP-Datei wählen. Das Abenteuer erscheint in der Liste.

Spieler-Charaktere werden beim Import zu NSC. Handouts, die nur für „Ausgewählte Spieler“ sichtbar waren, sind danach „Niemand (noch verdeckt)“.

Alle Abenteuer auf einmal sichert **Vollsicherung laden** auf der Übersicht, siehe [Sicherheit und Backups](Sicherheit-und-Backups.md#vollsicherung-im-browser).

## Beispielabenteuer

Mit dem Haken „Mit Beispielkarte und -figuren zum Ausprobieren“ beim Anlegen entsteht ein Abenteuer mit selbst erzeugten Inhalten, ohne fremde Bilder:

- Szene **Das alte Gewölbe** mit Raster, bereits die aktive Szene.
- Figuren **Heldin** und **Händlerin** (sichtbar) sowie **Lauerndes Ungeheuer** (für Spieler versteckt).
- Handout **Ein zerknitterter Brief**, noch verdeckt.
- Notiz **Was hier passiert** mit Hinweisen für dich.

Probe zu zweit: Einladungslink in einem privaten Fenster öffnen und prüfen, dass der Spieler das Ungeheuer und die Notiz nicht sieht.

## Einstiegsabenteuer

Auf der Übersicht stehen zwei selbst geschriebene Abende für je vier Spieler. **Einstiegsabenteuer laden** darunter legt das Abenteuer an:

- **Das stille Mühlrad** (D&D 5e, Stufe 1): Gasthaus, Mühle und ein Schrein darunter, mit Truhen, einer Falle, Händler und drei Kämpfen. Die Auswahl **D&D-Regeln** daneben lädt es mit Helden, Gegnern und Waren von 2024.
- **Die Glocke unter dem Watt** (Call of Cthulhu, November 1926): Gasthof, Kapelle am Deich und die Gruft darunter. Mehr Spurensuche als Kampf, mit Hinweisen als Handouts und einem Kalender mit echtem Datum und Mond.

Text und Bögen kommen in der Sprache, die gerade in der Oberfläche eingestellt ist (Deutsch oder Englisch). Das Laden dauert ein paar Sekunden, weil der Server die Karten zeichnet. Beide enthalten Wände, Türen, Licht und Übergänge, Begegnungen, Notizen, eine Gerüchtetabelle, eine Fortschrittsuhr, einen Ablaufplan und vier fertige Charaktere mit Bogen und Figur.

1. Einladungslink an die Runde schicken.
2. Im Reiter **Charaktere** jeden Bogen öffnen und unter **Gehört zu** den Spieler wählen. Seine Figuren auf den Karten gehören ihm damit auch.
3. Im Reiter **Notizen** den **Ablaufplan** von oben nach unten abarbeiten: Er zeigt Szenen, gibt Handouts frei und beginnt Kämpfe.

In der **Glocke unter dem Watt** liegen Stabilitätswürfe (leeres Grab, Ertrunkener, Glockenschlag, Horcher) und häufige Proben schon in deiner Makroleiste. Ein Klick fragt alle Spieler auf einmal; Voraussetzung ist, dass die Bögen zugewiesen sind. Die Taschenlampen der Ermittler leuchten bereits.

Jedes Laden legt ein neues Abenteuer an, das du frei ändern kannst.

Figuren folgen dem Bogen in jedem Abenteuer: Wechselt unter **Gehört zu** der Spieler, wechseln die verknüpften Figuren mit. Hast du eine Figur ausdrücklich jemand anderem gegeben, bleibt sie dort.

---

← [Startseite](Home.md)
