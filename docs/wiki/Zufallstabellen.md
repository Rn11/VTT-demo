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

Allgemeines zum Würfeln: [Würfeln](Wuerfeln.md).

---

← [Startseite](Home.md)
