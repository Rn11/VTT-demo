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
- Häufigere Ergebnisse einfach mehrfach eintragen („Häufigere Ergebnisse einfach mehrfach eintragen.“). Jede Zeile hat dieselbe Chance.
- Bis zu 200 Einträge, je höchstens 500 Zeichen.
- Gespeichert wird, sobald das Feld den Fokus verliert. Darunter steht „{n} Einträge“.
- Tabellen sind nach Name sortiert. **Löschen** fragt nach.

## Würfeln und übernehmen

Zwei Knöpfe je Tabelle (aktiv erst, wenn mindestens ein Eintrag da ist):

| Knopf                   | Wirkung                                                                        |
| ----------------------- | ------------------------------------------------------------------------------ |
| 🎲 **Würfeln**          | Vorschlag; „Übernehmen“ legt eine **offene** Ereigniskarte ab (alle sehen sie) |
| 🔒 **Verdeckt würfeln** | Vorschlag; „Übernehmen“ legt eine **verdeckte** Karte ab (nur Spielleitung)    |

1. Der Server zieht eine Zeile (gleichverteilt) und schickt sie **nur an die würfelnde Spielleitung**. Im Protokoll erscheint nichts, Spieler erfahren nichts.
2. Unter der Tabelle steht der Vorschlag („Gewürfelt – nur du siehst das“) mit:
   - **Anderes Ergebnis wählen**: Auswahlliste aller Einträge.
   - **Verdeckt (Karte nur für die Spielleitung)**: Haken vorbelegt je nach Knopf, umschaltbar.
   - **Übernehmen**: legt die Ereigniskarte ins Protokoll.
   - **Neu würfeln**: neuer Vorschlag. **Verwerfen**: Vorschlag schließen, nichts passiert.
3. Die **Ereigniskarte** zeigt nur Tabellenname und Eintrag, ohne „würfelt“, ohne Würfel und ohne Werfenden. Im gespeicherten Protokoll steht sie als `📜 {Tabelle}: {Eintrag}`.

- Verworfene oder neu gewürfelte Vorschläge landen nirgends, auch nicht in der Datenbank.
- Eine leere Tabelle meldet „Die Tabelle ist leer.“

Allgemeines zum Würfeln: [Würfeln](Wuerfeln.md).

---

← [Startseite](Home.md)
