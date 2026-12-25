# Würfeln

Gewürfelt wird im Reiter **Protokoll**. Alle Würfe werden **auf dem Server** ausgewürfelt, nie im Browser. Der Client schickt nur den Ausdruck. Ausnahme: [echte Würfel](#echte-würfel), wenn die Spielleitung sie freigibt.

## Würfel-Syntax

Statt `d` kann man `W` schreiben (Groß-/Kleinschreibung egal, Leerzeichen werden ignoriert). Im Protokoll steht immer die deutsche Schreibweise (`W`).

| Eingabe      | Bedeutung                                             |
| ------------ | ----------------------------------------------------- |
| `W20`        | ein W20                                               |
| `2W6+3`      | zwei W6, dazu 3                                       |
| `W100`, `d%` | Prozentwurf (`d%` wird als W100 angezeigt)            |
| `4W6kh3`     | vier W6, die 3 höchsten zählen (`kh` = keep high)     |
| `2W20kl1`    | zwei W20, der niedrigste zählt (`kl` = keep low)      |
| `4W6k3`      | `k` allein wirkt wie `kh`                             |
| `W8+W6-1`    | mehrere Terme, auch mit Minus                         |
| `3W6!`       | explodierend: jede 6 würfelt einen W6 dazu            |
| `2W6r1`      | Wiederwurf: jede 1 einmal neu (`r2`: 1 und 2)         |
| `6W10>=8`    | Erfolge zählen: Würfel ab 8 (auch `>` `<=` `<` `=`)   |
| `W100b1`     | ein Bonuswürfel (`b2`: zwei; Strafwürfel: `p1`, `p2`) |
| `(W8+3)*2`   | Klammern, Malnehmen mit einer festen Zahl             |

Regeln lassen sich verbinden, z. B. `6W10!>=8` oder `4W6r1kh3`. Sie wirken immer in dieser Folge: Wiederwurf, Explodieren, Behalten, Erfolge zählen. Unter dem Würfelfeld zeigt **Würfel-Schreibweise** die Beispiele; ein Klick übernimmt sie.

- Erfolge: Das Ergebnis ist die Anzahl („3 Erfolge“); eine Zahl dahinter (`6W10>=8+1`) zählt als Erfolge dazu.
- Behalten vergleicht jeden Würfel samt seinen Zusatzwürfeln.
- Angriffe mit Malnehmen oder Erfolge-Zählen auf dem W20 werden nicht mit der RK verglichen.
- Klammern rechnet das Protokoll aus: `(W8+3)*2` steht dort als W8 × 2 + 6.
- Natürliche 20/1 gilt bei explodierendem oder neu gewürfeltem W20 für den gezählten ersten Würfel.
- Verluste an Stabilität (CoC, Delta Green) gehen nicht mit `!` oder Erfolgen.

Nicht mitgezählte Würfel werden im Protokoll als „nicht gezählt“ gekennzeichnet (Text „(zählt nicht)“).

Grenzen:

- höchstens 20 Terme
- 1 bis 100 Würfel je Term und insgesamt höchstens 100
- 2 bis 1000 Seiten
- Behalten-Anzahl zwischen 1 und der Würfelanzahl
- feste Zahlen bis 1 000 000
- höchstens 100 Zusatzwürfel durch Explodieren je Wurf

Bei ungültigen Ausdrücken meldet der Server „Würfelausdruck: …“ mit dem Grund.

## Echte Würfel

Wer am Tisch selbst würfelt, trägt die Augen ein. Die Spielleitung schaltet das unter **Spieler → Rechte der Spieler → Echte Würfel** für die Gruppe ein oder unter **Eigene Rechte** nur für einzelne; Vorgabe ist aus.

- Danach fragt jeder eigene Wurf nach den Augen: ein Feld je Würfel. **Eintragen** gilt, **Server würfelt** überlässt den Wurf dem Server, **Abbrechen** verwirft ihn, ohne Aktion, Zauberplatz oder Munition zu verbrauchen.
- Der Server prüft Anzahl und Bereich und rechnet Bonus, Vorteil, Treffer und Folgen wie sonst. Das Protokoll zeigt **✋ von Hand**, für alle sichtbar.
- **Angriff:** Schaden gleich mitwürfeln, er zählt nur bei einem Treffer. So verrät die Frage nicht, ob der Angriff trifft. Bei einer natürlichen 20 erscheinen die zusätzlichen Schadenswürfel.
- Wiederwurf (`r1`) und Explodieren (`!`) decken das nächste Feld auf, sobald es nötig ist.
- W100: `00` zählt als 100. Mit Bonus- oder Strafwürfel (Call of Cthulhu) gibt es ein Feld für die Einer und je eines für die Zehner.
- Gilt für freie Würfe, Proben, Angriffe, Schaden, Hinterhältigen Angriff, Niederstrecken, Zauberschaden, Heilung, Rettungswürfe, Initiative, Todesrettung, Sterbeuhr, Zauberproben, Erste Hilfe, Verstecken, Packen, Stoßen und Befreien, Schlösser, Suchen und Entschärfen, in Mörk Borg für Angriff und Abwehr. Mehrere eigene Figuren fragen nacheinander; **Alle vom Server** beantwortet den Rest auf einmal.
- **Call of Cthulhu und Delta Green:** Der Angreifer trägt Wurf und Schaden schon beim Ansagen ein. Bis zur Verteidigung sieht das niemand, auch die Spielleitung nicht. Der Verteidiger würfelt seine Abwehr, beim Zurückschlagen gleich mit Schaden. Kommt danach ein Strafwürfel dazu (Sprung in Deckung), wirft ihn der Server.
- **Stabilität:** Prozentwurf und die Verluste für Erfolg und Misserfolg kommen zusammen; es zählt der zum Ausgang passende. Höchstverlust bei einem Patzer rechnet der Server.
- **Intelligenzprobe** (Call of Cthulhu): Ab 5 Punkten eingetragenem Verlust erscheint ihr Feld gleich mit; sie zählt nur, wenn dieser Verlust eintritt.
- **Konstitution** (Call of Cthulhu, schwere Wunde oder im Sterben): Sie steht als offene Probe im Protokoll. Ob du bei Bewusstsein bleibst, wirft spätestens zu Beginn deines Zugs der Server, das Durchhalten im Sterben am Ende deines nächsten Zugs. Am Kampfende wirft er alles Offene, ebenso sofort, wenn du nicht am Tisch bist. Außerhalb des Kampfs kann die Spielleitung für dich würfeln.
- **Wiederwurf** mit Inspiration, Glücksmarke oder Omen, Bardische Inspiration und **Forcieren** fragen ebenso. Ging der Angriff daneben, kommt der Schaden gleich mit dazu.
- **Schlaghagel:** Alle Schläge kommen in einer Frage, je Schlag Angriff und Schaden. Auch Zielsuchzauber, Wilder Angreifer und Göttlicher Funke fragen.
- **Gegenzauber:** Der W20 wird immer verlangt, zählt aber nur, wenn dein Zauberplatz nicht von selbst reicht. So verrät die Frage den Grad des Zaubers nicht. Im Regelstand 2024 entfällt er: Dort würfelt der Server den Rettungswurf des Unterbrochenen.
- **Trefferwürfel** und **TP beim Aufstieg** (gewürfelt), TP und Startgold beim [höheren Einstieg](Charakterboegen.md#auf-höherer-stufe-einsteigen) in D&D 5e, Realitätsprüfung und Zwischenzeit fragen auch.
- **Spielleitung:** Mit dem Haken **Eigene Würfe eintragen** im Reiter **Protokoll** fragen auch deine Würfe, nur auf diesem Gerät und unabhängig vom Recht der Spieler. Je Wurf geht **Server würfelt**; bei mehr als acht Figuren auf einmal würfelt immer der Server.
- Die Frage nennt nie SG, Rüstung oder den Wurf der Gegenseite.
- Weiter vom Server: **verdeckte Proben** der Spieler (sonst wüsstest du das Ergebnis), Würfe der Gegenseite, alles mit mehr als 40 Würfeln und Folgewürfe (Mal des Jägers, Schaden beim Vertreiben von Untoten, kritisch gegen Gelähmte, zusätzlicher Würfel gegen Untote, zweiter W20 durch den Kampfstil „Schutz“).

## Offen oder verdeckt

- Standard: **offen**, alle sehen den Wurf.
- Haken **verdeckt** (Tooltip: „Nur du und die Spielleitung sehen den Wurf“): Der Wurf geht nur an den Werfenden und die Spielleitung. Andere Spieler bekommen die Nachricht gar nicht vom Server.
- Verdeckte Einträge tragen im Protokoll den Hinweis „verdeckt – nur der Werfende und die Spielleitung sehen das“.

## Bezeichnung und Sprecher

- Feld **Wofür? (optional)**: Text, der im Protokoll statt des Ausdrucks fett steht (der Ausdruck folgt dahinter).
- **Ich spiele als**: Würfe laufen unter dem Namen eines eigenen Charakters. Spieler können nur ihre eigenen Charaktere wählen (serverseitig geprüft), die Spielleitung wählt „Spielleitung“ oder einen Charakter.

## Vorteil / Nachteil

Drei Knöpfe: **Normal**, **Vorteil**, **Nachteil**. Tooltip: „Gilt für den nächsten W20-Wurf: zwei Würfel, der höhere bzw. niedrigere zählt.“

- Der erste einzelne W20 im Ausdruck wird zu `2W20kh1` (Vorteil) bzw. `2W20kl1` (Nachteil).
- Beispiel: `W20+5` mit Vorteil wird zu `2W20kh1+5`.
- Ausdrücke ohne einzelnen W20 bleiben unverändert.
- Nach dem W20-Wurf springt die Auswahl auf **Normal** zurück. Würfe ohne W20 (Schaden) verbrauchen sie nicht.
- Gilt auch für die Würfel-Knöpfe und Schnellwürfe.

## Würfel-Knöpfe und Schnellwürfe

- **Würfel-Knöpfe** W4, W6, W8, W10, W12, W20, W100: würfeln sofort einen Würfel (mit gewähltem Vorteil/Nachteil und Haken „verdeckt“).
- **Schnellwürfe**: Knöpfe mit Bezeichnung und Ausdruck, die am Charakter hängen (je Charakter bis zu 30). Sie erscheinen über den Würfel-Knöpfen, sobald unter „Ich spiele als“ ein Charakter mit Schnellwürfen gewählt ist. Der Ausdruck steht im Tooltip. Ein Klick würfelt mit der Bezeichnung als Beschriftung.
- Schnellwürfe werden im Charakterbogen gepflegt (Bezeichnung: „Bezeichnung“, Ausdruck: „Würfelausdruck“, Vorgabe „Angriff“, Knopf „Schnellwurf“).
- Am Charakterbogen gibt es außerdem Würfel-Knöpfe an passenden Feldern („Würfeln“). Bei Call of Cthulhu und Delta Green kann ein Wurf gegen einen Zielwert laufen („Ziel {value}“).

## Makroleiste

Zehn Plätze unten über der Karte, ausgelöst per Klick oder **Umschalt+1** bis **Umschalt+0**. Jede Person hat ihre eigene Leiste je Abenteuer; niemand sonst sieht sie. Das Tastatur-Symbol klappt sie ein und aus.

- **Belegen:** Schnellwurf, Würfel-Knopf im Bogen, Knopf **Senden** (Chat-Text oder Befehl) auf einen Platz ziehen. Spielleitung zusätzlich: Würfel-Knöpfe einer Zufallstabelle und den Absende-Knopf von „Probe anfordern“.
- **Ohne Ziehen:** leeren Platz anklicken und auswählen. Belegte Plätze ändern oder leeren: Rechtsklick, oder Stift einschalten und Platz anklicken.
- **Tauschen:** einen Platz auf einen anderen ziehen.
- Schnellwürfe und Proben nehmen immer die aktuellen Werte des Bogens; Ziele sind die ausgewählten Figuren, bei Zaubern gilt der niedrigste freie Platz. Verborgene Monster würfeln verdeckt.
- **Vorteil/Nachteil:** ▲ und ▼ links in der Leiste, dieselbe Wahl wie im Protokoll. Gilt für das nächste Makro mit W20 (Schnellwurf, Probe, `/r`), danach wieder **Normal**. Gruppenproben und Zauber mit Rettungswurf ändert sie nicht.
- Blasser Platz: Quelle gelöscht, umbenannt oder nicht mehr deine.
- Auf deutschen Tastaturen ist Umschalt+7 auch „/“ (Chat): Ist Platz 7 belegt, geht das Makro vor.

## Erneut würfeln

Am eigenen Wurf im Protokoll steht der Knopf **↻** („Erneut würfeln“). Er wiederholt den Wurf mit gleichem Ausdruck, gleicher Bezeichnung, gleicher Sichtbarkeit und gleichem Sprecher (und Zielwert, falls vorhanden). Es wird neu gewürfelt, nicht das alte Ergebnis kopiert. Bei fremden Würfen gibt es den Knopf nicht; die Spielleitung sieht ihn bei Würfen, die sie selbst gemacht hat.

## Würfelstatistik

**📊 Statistik** über dem Protokoll zeigt je Person Würfe, Schnitt, Krits und Patzer für W20 und W100, für die letzte Sitzung oder gesamt.

- **Schnitt:** alle geworfenen Würfel, auch der nicht gezählte bei Vorteil/Nachteil.
- **Krits/Patzer:** natürliche 20 bzw. 1 des gewerteten W20; bei Prozentwürfen 01 bzw. Patzer (gegen den Zielwert, ohne Zielwert nur 100).
- Würfe zählen beim Besitzer des Charakters, auch wenn jemand anders sie auslöst (z. B. Initiative durch die SL). Rettungswürfe gelöschter Figuren fallen weg. Schadenswürfel eines Angriffs zählen nicht.
- Verdeckte Würfe zählen nur für die, die sie sehen dürfen. Zahlen von SL und Spielern können deshalb abweichen.
- Grundlage ist das gespeicherte Protokoll (neueste 20.000 Einträge). Eine Pause über 6 Stunden zwischen offenen Würfen oder Meldungen beginnt eine neue Sitzung; Chat und Verdecktes zählen dafür nicht.

## Protokoll

Jeder Wurf erscheint als Eintrag mit Name, Uhrzeit und „würfelt …“:

- die einzelnen Würfel mit Augenzahl, dahinter `=` und das **Ergebnis**
- bei Behalten-Würfen eine Notiz, z. B. „4W6, die 3 höchsten zählen“
- einfacher Einzelwurf: ein Würfelsymbol und das Ergebnis
- **Natürliche 20!** / **Natürliche 1** bei einem einzelnen W20
- Wurf gegen Zielwert („gegen {target}“): Extremer Erfolg, Schwieriger Erfolg, Erfolg, Misserfolg oder Patzer. Extrem bei höchstens Ziel/5, schwierig bis Ziel/2, Erfolg bis Ziel; 100 ist immer Patzer, bei Ziel unter 50 auch 96 bis 100.

Darunter stehen Eingabefeld für Würfel, Chat (**Senden**) und der Schalter für 3D-Würfel. Das Protokoll enthält auch Chat-Nachrichten und Systemmeldungen (z. B. Initiative-Würfe, endende Effekte).

## Proben anfordern (Spielleitung)

Die SL fordert über **🎯 Probe anfordern** (über dem Würfelbereich im Protokoll) eine Probe von mehreren Charakteren an:

- **Probe** = jedes Feld des Bogens mit Würfelknopf (Fertigkeit, Attribut, Rettungswurf; CoC/Delta Green: Prozentwert).
  Alle gewählten Bögen brauchen dieselbe Vorlage; bei mehreren Vorlagen erscheint eine Auswahl.
- **Weitere Fertigkeiten** (CoC/Delta Green): Zeilen wie `Latein 40 %` stehen am Ende der Auswahl. Gefragt werden nur
  Charaktere mit dieser Zeile.
- **SG** (nur W20-Systeme, optional). **SG geheim**: Spieler sehen Erfolg/Misserfolg, aber nicht den SG.
- **Verdeckt**: Spieler würfeln, sehen aber weder Wurf noch Ergebnis (nur „gewürfelt“). Die SL sieht alles.
- **Gruppenprobe**: bestanden, wenn mindestens die Hälfte Erfolg hat (D&D 5e).
- Im Protokoll erscheint eine Karte; jeder Spieler würfelt seine Charaktere per **🎲 Würfeln** (▲ Vorteil, ▼ Nachteil).
  Der Server rechnet den Wert vom aktuellen Bogen (magische Gegenstände, Erschöpfung inklusive). NSC-Bögen sieht nur
  die SL; sie würfelt mit **Alle offenen würfeln** gesammelt.

### Bonuswürfel, Forcieren, Glück (Call of Cthulhu)

- **Bonus-/Strafwürfel:** im Bogen über den Feldern für den nächsten Wurf wählen, bei angeforderten Proben setzt sie
  die SL. Der niedrigste (Bonus) bzw. höchste Zehner (Strafe) zählt. Nicht für Stabilität.
- Am letzten eigenen Prozentwurf aus Bogen oder Probe stehen danach Knöpfe (auch für die SL):
  - **⚠ Forcieren:** misslungenen Wurf einmal wiederholen. Nicht bei Kampf, Stabilität, Glück und Patzern.
  - **🍀 Erfolg / Schwieriger / Extremer Erfolg: −n Glück:** Glück 1:1 ausgeben, bis der Grad erreicht ist. Nicht bei
    Stabilität, Glück und Patzern, und nicht zusammen mit Forcieren.
- Verdeckte Proben und verdeckte Würfe der SL bieten nichts an und setzen keinen Haken (das verriete das Ergebnis).

### Steigerung (Call of Cthulhu, Delta Green)

Neben jeder Fertigkeit im Bogen steht ein **Steigerungshaken**. Der Server setzt ihn bei Würfen aus Bogen oder Probe; von Hand
ändern geht immer.

- **CoC:** nach einem Erfolg ohne Bonuswürfel und ohne ausgegebenes Glück.
- **Delta Green:** nach einem Fehlschlag.

Nach der Sitzung klickt die SL im Reiter **Charaktere** auf **📈 Steigerungsphase**. Sie gilt für alle Spielercharaktere:

- **CoC:** W100 je Haken; über dem Wert oder über 95 gibt es 1W10 dazu. Erreicht eine Fertigkeit 90, kommen 2W6
  Stabilität zurück. Glück: W100 über dem Glückswert gibt 1W10.
- **Delta Green:** 1W4 je Haken.

Werte enden bei 99, die Haken werden gelöscht, das Protokoll zeigt alles. Zeilen `Name 40 %` unter „Weitere Fertigkeiten“
zählen mit; ihr Haken ist das `✓` am Zeilenende.

### Stabilitätswürfe (Call of Cthulhu, Delta Green)

Wählt die SL als Probe **Stabilität**, erscheint **Stabilitätsverlust** „Erfolg / Misserfolg“ (Standard `0` / `1W6`).
Nach dem Prozentwurf würfelt der Server den passenden Verlust und zieht ihn vom Bogen ab; das Protokoll zeigt
„−n STA → neuer Wert“.

- **CoC:** Patzer = höchster Verlust. Alles Weitere unter [Wahnsinn](#wahnsinn-call-of-cthulhu).
- **Delta Green:** sinkt STA auf oder unter den Bruchpunkt, setzt der Server den neuen Bruchpunkt = STA − Willenskraft. Ab 5 Punkten auf einmal: Kurzschluss (fliehen, erstarren, um sich schlagen).
- **0 STA:** Hinweis „dauerhaft wahnsinnig“.
- Verdeckt angefordert: Spieler sehen den Verlust nicht im Protokoll (der Bogen zeigt die neue STA und einen Wahnsinn trotzdem).

### Wahnsinn (Call of Cthulhu)

Nach dem Verlust geht es ohne Zutun weiter:

- **5 oder mehr auf einmal:** Der Server würfelt gegen Intelligenz. Gelingt die Probe, ist der Charakter **vorübergehend wahnsinnig**, 1W10 Stunden Spielzeit.
- **Ein Fünftel der Stabilität an einem Spieltag:** wahnsinnig **auf unbestimmte Zeit**, dazu eine bleibende Angst oder ein Zwang. Nur die SL beendet das.
- **Anfall:** Jeder neue Wahnsinn und jeder weitere Verlust währenddessen löst einen aus. Im Kampf dauert er 1W10 eigene Züge, sonst sind 1W10 Stunden verloren (die Uhr stellt die SL).

Der Bogen zeigt alles unter **Geisteszustand**. Dort kann die SL Wahnsinn auslösen und beenden, einen neuen Anfall würfeln und Folgen ergänzen oder streichen. Der Tagesverlust zählt nur Stabilitätswürfe, keine von Hand geänderten Werte.

- **Realitätsprüfung:** Wahnsinnige würfeln am Bogen gegen Stabilität. Gelingt es, sehen sie klar, bis sie wieder Stabilität verlieren. Sonst −1 Stabilität und ein neuer Anfall.
- **Behandlung** (SL, je Klick ein Monat, die Uhr stellt sie selbst): Psychoanalyse (Wert der behandelnden Person), private Pflege (95 %) oder Anstalt (50 %). Erfolg: Stabilität +1W3. Bei Pflege und Anstalt beendet danach ein gelungener Stabilitätswurf den unbestimmten Wahnsinn. Ab 96: −1W6.

### Gewöhnung (Delta Green)

Fordert die SL einen Stabilitätswurf mit dem Auslöser **Gewalt** oder **Hilflosigkeit** an, zählt jeder Verlust ohne Kurzschluss und Bruchpunkt als Haken; beides löscht die Haken. Beim dritten ist der Agent daran gewöhnt: Solche Würfe gelingen immer. Einmalig sinken dafür Charisma und jede Bindung um 1W6 (Gewalt) oder die Willenskraft um 1W6 (Hilflosigkeit). Die SL kann die Haken im Bogen unter **Geisteszustand** ändern.

### Bindungen und Störungen (Delta Green)

Bindungen stehen im Bogen je Zeile als `Anna: 12`. Nach einem Verlust hat der Spieler im Protokoll zwei Möglichkeiten:

- **Abwälzen auf …:** 1W4. Verlust, Willenskraftpunkte und Bindung sinken um so viel; ein dadurch vermiedener Bruchpunkt gilt nicht. Einmal je Wurf und nur, solange sich am Bogen nichts geändert hat.
- **Störung auswürfeln:** am Bruchpunkt. Danach lässt sich der Verlust nicht mehr abwälzen.

### Zwischen den Einsätzen (Delta Green)

Die SL klickt im Reiter Charaktere **Zwischen den Einsätzen** und wählt, wie viele Tage vergehen. Jeder Agent wählt dann am Bogen eine Beschäftigung:

| Beschäftigung        | Wurf                 | Folge                                              |
| -------------------- | -------------------- | -------------------------------------------------- |
| Für andere da sein   | STA                  | Bindung +1W6, höchstens bis Charisma               |
| Raus in die Natur    | STA                  | STA +1W4                                           |
| Neue Bindung knüpfen | Charisma × 5         | neue Bindung mit halbem Charisma, eine andere −1W4 |
| Therapie             | 50 %                 | STA +1W4, kritisch klingt eine Störung ab          |
| Üben                 | Wert oder Fertigkeit | bei Misserfolg Fertigkeit +1W10 oder Wert +1       |
| Eigener Antrieb      | STA                  | STA +1, kritisch +1W4                              |
| Am Fall dranbleiben  | keiner               | STA +1W6−3, Hinweise gibt die SL                   |

Außer bei den Zeilen mit eigener Angabe sinkt eine Bindung um 1. STA steigt höchstens bis Willenskraft × 5, Willenskraftpunkte sind danach voll. Alle Tabellen sind selbst geschrieben.

## 3D-Würfel

![3D-Würfel rollen über die Karte, das Ergebnis steht im Protokoll](bilder/wuerfel-3d.webp)

- Schalter **3D** neben „verdeckt“ (Tooltip: „3D-Würfel über der Karte zeigen (nur auf diesem Gerät)“).
- Die Einstellung gilt **pro Gerät** und wird im Browser gespeichert. Ohne gespeicherte Wahl ist sie an, außer das Gerät meldet „weniger Bewegung“.
- Neue Würfe anderer und eigene werden über der Karte abgespielt (nur die zählenden Würfel). Verdeckte Würfe fremder Spieler kommen gar nicht an.
- Die 3D-Bibliothek wird erst beim ersten Wurf nachgeladen. Schlägt das fehl, schaltet sich 3D von selbst aus.
- Das Ergebnis steht immer auch im Protokoll; 3D ist nur Anzeige.

---

← [Startseite](Home.md)
