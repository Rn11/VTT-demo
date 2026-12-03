# Zufallstabellen

Reiter **Tabellen** (🎲), **nur für die Spielleitung** sichtbar. Spieler sehen weder Tabellen noch deren Einträge; der Server schickt sie nicht an Spieler. Ergebnisse landen im Protokoll.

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

## Würfeln

Zwei Knöpfe je Tabelle (aktiv erst, wenn mindestens ein Eintrag da ist):

| Knopf           | Wirkung                                                                     |
| --------------- | --------------------------------------------------------------------------- |
| 🎲 **Würfeln**  | **Offen**: Ergebnis im Protokoll, alle sehen es                             |
| 🔒 **Verdeckt** | **Verdeckt**: Ergebnis nur für die Spielleitung, Spieler sehen nichts davon |

- Der Server zieht eine Zeile (gleichverteilt, wie ein Würfel mit so vielen Seiten wie Einträgen, Anzeige `W{n}`).
- Protokolleintrag: `{Tabellenname}: {Eintrag}`, dazu der Würfel mit der gewürfelten Zeilennummer.
- Der Wurf läuft unter der Spielleitung, ohne Charakter.
- Eine leere Tabelle meldet „Die Tabelle ist leer.“

Achtung: Der Knopf **↻** („Erneut würfeln“) am Protokolleintrag würfelt bei einem Tabellenwurf nur einen einfachen `W{n}` mit dem Ergebnistext als Beschriftung, nicht die Tabelle. Für einen neuen Tabellenwurf die Knöpfe im Reiter benutzen. Allgemeines zum Würfeln: [Würfeln](Wuerfeln.md).

---

← [Startseite](Home.md)
