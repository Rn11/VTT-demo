# Zufallstabellen

Reiter **Tabellen** (🎲), **nur für die Spielleitung** sichtbar. Spieler sehen weder Tabellen noch deren Einträge; der Server schickt sie nicht an Spieler. Übernommene Ergebnisse landen als Ereigniskarte im Protokoll.

## Tabelle anlegen

![Zufallstabelle im Reiter Tabellen](bilder/tabellen.webp)

1. **+ Neue Tabelle** klicken. Es entsteht eine leere Tabelle namens „Neue Tabelle“.
2. Unter **Name der Tabelle** einen Namen eintragen (bis 80 Zeichen).
3. Im Textfeld **Einträge**: eine Zeile pro Ergebnis. Beispiel:

```
3 Goblins
Ein verirrter Händler
Nichts passiert
```

- Leere Zeilen werden verworfen, Leerzeichen am Rand abgeschnitten.
- Häufigere Ergebnisse einfach mehrfach eintragen („Häufigere Ergebnisse einfach mehrfach eintragen.“). Ohne Bereiche hat jede Zeile dieselbe Chance.
- Bis zu 200 Einträge, je höchstens 500 Zeichen.
- Gespeichert wird, sobald das Feld den Fokus verliert. Darunter steht „{n} Einträge“.
- Tabellen sind nach Name sortiert. **Löschen** fragt nach.

## Fertige Tabellen

**Fertige Tabellen** öffnet eine Liste selbst geschriebener Tabellen: NSC, Vornamen, Nachnamen, Namen um 1920, Tavernen, Ortsnamen, Wetter, Gerüchte, Fundstücke und sieben Beutetabellen (Taschen, Truhe, Hort, Magisches ungewöhnlich und selten, Magische Waffen, Schriftrollen), dazu fünf Tabellen **Weltuntergang** für Mörk Borg (Auftrag, Ort, Wetter, Vorzeichen, Was die Leiche bei sich trägt).

- **Hinzufügen** übernimmt die Tabelle samt ihren Bausteinen (z. B. „NSC: Beruf“) ins Abenteuer. Danach gehört sie dir: ändern, ergänzen, löschen. Tabellen, die es unter diesem Namen schon gibt, bleiben unberührt.
- **Würfeln** übernimmt sie bei Bedarf und würfelt gleich verdeckt.
- Der Knopf **🎲 NSC** oben im Reiter würfelt mit einem Klick eine ganze Person aus.
  - **Bogen anlegen** macht daraus einen NSC-Bogen in der Vorlage der Runde, der gewürfelte Text steht als Notiz darin. Der Name lässt sich vorher ändern.
  - **Bogen und Figur** setzt zusätzlich eine Figur in die Bildmitte. Mit dem Häkchen **Verdeckt** ist sie für Spieler noch verborgen.
- Die Texte kommen in der Sprache der Oberfläche.

## Ohne Zurücklegen

Mit dem Haken **ohne Zurücklegen** kommt jeder Eintrag nur einmal: **Übernehmen** hakt die gezogene Zeile ab, auch in Untertabellen. Verworfene Vorschläge haken nichts ab.

- Unter **Abgehakt: n von m** einzelne Einträge von Hand abhaken oder zurückholen, **Alle zurücklegen** beginnt von vorn.
- Sind alle abgehakt, meldet die Tabelle das. Eine leere Untertabelle bleibt als `[Name]` im Text stehen.
- Fällt der eigene Würfel auf einen abgehakten Eintrag, würfelt der Server neu.

## Beute auswürfeln

Im Fenster der [Beute auf der Karte](Spielleitung.md) **Aus Tabelle würfeln** wählen und 🎲 klicken: Münzen und Gegenstände kommen in den Entwurf. Gespeichert wird erst mit **Speichern**; bei Tabellen ohne Zurücklegen ist der Eintrag sofort abgehakt.

So liest das Fenster eine Zeile: `2W6×10 GM; 1W4× Fackel; Dolch (schartig)`

- Strichpunkt trennt. `GM`, `Gold`, `Silber` oder `Münzen` nach einer Zahl zählen als Münzen des Bogens.
- `3× Fackel` ist eine Anzahl, Klammern am Ende werden zur Notiz, `–` heißt: nichts.
- Steht der Gegenstand im [Kompendium](Kompendium.md) (System des Abenteuers, eigene Einträge zuerst), bringt er Text und Werte mit: Waffe, Rüstung, Ladungen, Einstimmung, Boni. Sie landen beim Nehmen im Bogen.
- Bei D&D 5e gehen auch `Langschwert +1` (jede Waffe und Rüstung, +1 bis +3) und `Schriftrolle: Feuerball` (jeder Zauber; SG nach Grad).

## Bereiche und eigener Würfel

```
1–3: 2W6 Goblins
4–5: Ein verirrter Händler
6: [Schätze]
```

- Bereich am Zeilenanfang: `1–3:`, `4-6:` oder `7.`; `00` zählt als 100. Größere Bereiche kommen öfter.
- Bereiche gelten erst, wenn **jede** Zeile einen hat. Der Editor weist auf fehlende, doppelte und ausgelassene Zahlen hin.
- **Würfel**: leer = passend zu den Einträgen (alle Zahlen gleich wahrscheinlich, Lücken werden übersprungen). Mit einem Ausdruck wie `2W6` kommen mittlere Zahlen öfter. Fällt eine Zahl ohne Eintrag, zählt der nächste Eintrag darunter, sonst der niedrigste.

## Würfel und Untertabellen im Text

- **Würfel mit Anzahl** werden ausgewürfelt: „2W6 Goblins“ wird zu „7 Goblins“, „2W6×10 Gold“ zu „70 Gold“. Ein bloßes „W20“ bleibt Text; `[W6]` in Klammern wird gewürfelt.
- **`[Name]`** würfelt auf der Tabelle mit diesem Namen (Groß- und Kleinschreibung egal) und setzt das Ergebnis ein. Gibt es sie nicht, bleibt der Text stehen und der Editor weist darauf hin. Nach dem Umbenennen einer Tabelle die Verweise anpassen.
- Untertabellen dürfen weitere aufrufen (bis 5 Ebenen, höchstens 50 Würfe je Ergebnis).

## Bilder

Unter **Bilder** einen Eintrag wählen und ein Bild aus der Bibliothek zuordnen oder hochladen. Es erscheint im Vorschlag und auf der Ereigniskarte. Hat der Eintrag keines, zählt das Bild der Untertabelle. Beim Umsortieren wandert das Bild mit seiner Zeile.

## Text oder CSV einfügen

**Text/CSV einfügen** legt eine neue Tabelle an oder hängt Zeilen an eine vorhandene an. Es liest:

- aus Excel oder Google Sheets kopierte Zellen und CSV-Dateien (Komma, Strichpunkt oder Tabulator), Zahlen in der ersten Spalte,
- nummerierten Text wie „01–05 Wölfe“, wenn die Zahlen lückenlos zählen,
- sonst eine Zeile pro Ergebnis.

Beginnt eine Kopfzeile mit einem Würfel (`W100;Ergebnis`), wird er übernommen.

## Würfeln und übernehmen

Zwei Knöpfe je Tabelle (aktiv erst, wenn mindestens ein Eintrag da ist):

| Knopf                   | Wirkung                                                                        |
| ----------------------- | ------------------------------------------------------------------------------ |
| 🎲 **Würfeln**          | Vorschlag; „Übernehmen“ legt eine **offene** Ereigniskarte ab (alle sehen sie) |
| 🔒 **Verdeckt würfeln** | Vorschlag; „Übernehmen“ legt eine **verdeckte** Karte ab (nur Spielleitung)    |

1. Der Server zieht eine Zeile, löst Würfel und Untertabellen auf und schickt sie **nur an die würfelnde Spielleitung**. Im Protokoll erscheint nichts, Spieler erfahren nichts.
2. Unter der Tabelle steht der Vorschlag („Gewürfelt – nur du siehst das“) mit:
   - dem fertigen Text, dem Bild und den einzelnen Würfen (nur für die SL).
   - **Anderes Ergebnis wählen**: Auswahlliste aller Einträge; Würfel im Text werden neu geworfen.
   - **Verdeckt (Karte nur für die Spielleitung)**: Haken vorbelegt je nach Knopf, umschaltbar.
   - **Übernehmen**: legt die Ereigniskarte ins Protokoll.
   - **Neu würfeln**: neuer Vorschlag. **Verwerfen**: Vorschlag schließen, nichts passiert.
3. Die **Ereigniskarte** zeigt nur Tabellenname, Ergebnis und Bild, ohne „würfelt“, ohne Würfel und ohne Werfenden. Im gespeicherten Protokoll steht sie als `📜 {Tabelle}: {Eintrag}`.

- Verworfene oder neu gewürfelte Vorschläge landen nirgends, auch nicht in der Datenbank.
- Eine leere Tabelle meldet „Die Tabelle ist leer.“

## Als Begegnung setzen

Nennt das Ergebnis Monster aus dem [Kompendium](Kompendium.md), steht darunter der Knopf **Als Begegnung setzen**, z. B. „7× Goblin, 1× Hobgoblin“. Das gilt im Reiter **Tabellen**, in den [Erkundungsrunden und auf der Reise](Spielleitung.md#reisen-auf-der-überlandkarte).

- **Erkannt** werden Einzahl und Mehrzahl, Zahlen und Zahlwörter: „2W6 Goblins und 1 Hobgoblin“, „Drei hungrige Wölfe“, „Zombies (3)“. Es zählen eigene Einträge zuerst, dann die Monster des Systems und Regelstands der Runde. Fehlt die Anzahl, ist es eines.
- **Anzahl:** vor dem Setzen je Monster änderbar, 0 lässt es weg. Zusammen höchstens 50. Bei D&D 5e steht die Schwierigkeit für eure Gruppe dabei.
- **Nicht im Kompendium** nennt, was der Tisch nicht zuordnen konnte. Es bleibt im Ergebnis stehen, setzen musst du es selbst.
- **Setzen** stellt die Figuren beieinander auf, etwa 9 m von der Gruppe entfernt und auf ihrer Seite von Wänden und geschlossenen Türen. Ist dort zu wenig Platz, wartet der Rest nebenan. Ohne Figuren der Spieler stehen sie in der Mitte der Karte. In einer Szene ohne Karte kommen alle in eine Gruppe neben eurer.
- **Figuren verdeckt** (Vorgabe: an): Spieler sehen sie erst, wenn du sie aufdeckst.
- **Gleich in den Kampf:** nimmt Gegner und Gruppe auf, würfelt die Initiative der Gegner wie beim [Starten einer Begegnung](Kampf.md#begegnungen-vorbereiten) und beginnt den Kampf. Läuft schon einer, stoßen sie dazu.
- **Szene:** vorbelegt ist die angezeigte. Auf der Überlandkarte wählst du sie selbst; **Gruppe mitnehmen und Szene zeigen** stellt die Figuren der Spieler dort in die Mitte und wechselt für alle die Szene. Auf der Überlandkarte bleiben sie stehen, für die Weiterreise zeigst du wieder diese.

Das Ergebnis gilt damit als übernommen: Der Eintrag ist abgehakt, die Karte im Protokoll siehst nur du.

Allgemeines zum Würfeln: [Würfeln](Wuerfeln.md).

---

← [Startseite](Home.md)
