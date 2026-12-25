# Kampf

Reiter **Kampf** (⚔️) für alle. Über der Karte erscheint während des Kampfs die **Initiative-Leiste**. Die Spielleitung steuert den Kampf, Spieler dürfen nur für sich würfeln und ihren Zug weitergeben.

## Kampf starten und beenden

Nur Spielleitung:

1. Teilnehmer hinzufügen (siehe unten). **Kampf beginnen** ist erst mit mindestens einem Eintrag klickbar.
2. **Kampf beginnen**: Runde 1 beginnt, der erste Eintrag der Liste ist am Zug.
3. **Kampf beenden** (mit Rückfrage: „Kampf beenden? Initiative-Liste und Effekte werden geleert.“): Liste und Effekte werden geleert.

Ohne laufenden Kampf zeigt der Reiter „Gerade kein Kampf.“ (Spieler) bzw. „Noch niemand im Kampf.“ (Spielleitung).

## Begegnungen vorbereiten

Nur Spielleitung, unten im Reiter **Kampf**. Begegnungen gehören zur gerade angezeigten Szene und werden mit ihr gespeichert (auch im Export). Spieler erfahren nichts davon, bis die Begegnung startet.

1. **+ Neue Begegnung** legt eine Begegnung an; Name direkt im Feld ändern.
2. **Monster hinzufügen …**: Namen tippen oder aus der Liste wählen (alle Monster des Kompendiums, eigene eingeschlossen; das System des Abenteuers zuerst). Jede Zeile ist eine Gruppe gleicher Monster.
3. Je Gruppe: **Anzahl** (bis 20), **Aufstellung** (Haufen, Reihe, Kreis), 👁 **verdeckt** (Standard: an) und 🗺 **Position**: danach auf die Karte tippen, dort steht die Mitte der Gruppe (Esc bricht ab). Ohne Wahl gilt die Kartenmitte beim Hinzufügen. Höchstens 50 Monster je Begegnung.
4. **ab Runde** (Standard 1): Ab 2 kommt die Gruppe als **Verstärkung**, siehe unten.
5. **Starten**: setzt die Figuren (mit Bogen und Porträt wie beim Ziehen aus dem Kompendium), nimmt sie in den Kampf auf, würfelt ihre Initiative und beginnt den Kampf. Mit dem Haken **TP würfeln** bekommt jedes D&D-Monster eigene TP aus seinen Trefferwürfeln, auch in der Verstärkung. Läuft schon ein Kampf, stoßen sie nur dazu. Die Begegnung bleibt erhalten und lässt sich erneut starten.

**Ausgewürfelt:** Aus dem Ergebnis einer Zufallstabelle entsteht die Begegnung [mit einem Klick](Zufallstabellen.md#als-begegnung-setzen).

**Verstärkung:** Gruppen mit **ab Runde** 2 oder später treffen zu Beginn dieser Runde von selbst ein (gezählt ab dem Start der Begegnung), würfeln Initiative und handeln in derselben Runde mit. Ausstehende stehen im Reiter unter **Verstärkung**: **Jetzt** holt sie sofort, ✕ sagt sie ab. Spieler erfahren vorher nichts; das Protokoll meldet die Ankunft allen nur, wenn die Figuren sichtbar sind. Fehlt das Monster inzwischen oder ist der Kampf voll, entfällt sie mit Hinweis an die SL.

**Schwierigkeit (D&D 5e):** Unter dem Namen steht die Einstufung nach Erfahrungspunkten (Trivial, Leicht, Mittel, Schwer, Tödlich) mit Summe der Monster-EP und angepassten EP (Multiplikator für mehrere Monster; bei weniger als 3 SC eine Stufe höher, ab 6 SC eine niedriger). Die Gruppe sind alle D&D-Charaktere von Spielern mit ihrer Stufe; gibt es keine, lassen sich Anzahl und Stufe von Hand einstellen. Die Schwellen zeigt der Tooltip. Im [Regelstand 2024](Spielleitung.md#regelstand-2014-oder-2024) zählen die reinen Monster-EP gegen das EP-Budget der Gruppe (Niedrig, Moderat, Hoch, Über dem Budget; unter dem halben niedrigen Budget Trivial), ohne Multiplikator. Für Monster anderer Systeme (Call of Cthulhu, Delta Green, Shadowdark, Mörk Borg) gibt es keine Schwierigkeit, Starten funktioniert genauso.

## Belohnung verteilen (EP und Beute)

Nur Spielleitung. Nach **Kampf beenden** öffnet sich **Belohnung verteilen** (mit **Überspringen** schließen); jederzeit auch über den Knopf **Belohnung verteilen** im Reiter.

- **Wer bekommt etwas?** Vorausgewählt sind die Spielercharaktere, die im Kampf waren (sonst alle). NSC bekommen nichts, der Server lehnt sie ab.
- **EP gesamt:** Vorschlag = Summe der EP aller Monster im Kampf nach Herausforderungsgrad (D&D 5e, Bogenfeld Klasse „HG 1/4“). Frei änderbar. Gleichmäßig auf alle Gewählten mit EP-Feld (D&D 5e, Shadowdark) verteilt, abgerundet.
- **Stabilität je Kopf:** erscheint, wenn ein Bogen Call of Cthulhu oder Delta Green nutzt (ohne EP-Bögen anstelle der EP). Zahl oder Würfel wie `1W6`; der Server würfelt für jeden einzeln, höchstens bis zum Höchstwert (Cthulhu 99 − Mythos-Wissen, Delta Green EN × 5).
- **Münzen gesamt:** gleichmäßig verteilt, Rest an die ersten. Ziel: Feld **Gold** (D&D 5e, Shadowdark) bzw. **Silber** (Mörk Borg); andere Bögen bekommen die Zeile „Münzen“ im Inventar.
- **Münzen in die Gruppenkasse:** legt sie ungeteilt in die Kasse (Reiter **Gruppe**).
- **Beute:** je Zeile Gegenstand, Anzahl, Empfänger (Charakter oder **Gruppe**), Notiz. Landet im Inventar; gleichnamige Gegenstände (keine Waffen) werden aufgestockt.
- **Verteilen** speichert alles auf einmal. Im Protokoll (für alle): „EP: 200 für Ada, Bo (100 je Kopf).“, „Münzen: 12 für …“, „Ada erhält 1× Heiltrank.“ Reichen die EP eines D&D-Charakters für eine höhere Stufe, meldet das Protokoll „Ada hat genug EP für Stufe 4.“ Der Knopf **⬆ Stufenaufstieg** im Bogen leuchtet dann dezent (siehe [Stufenaufstieg](Charakterboegen.md#stufenaufstieg)).

## Teilnehmer

Nur Spielleitung (bis zu 100 Einträge):

- **Name** + **Hinzufügen**: freier Eintrag ohne Figur, z. B. ein Gegner.
- **Figuren der Szene hinzufügen**: übernimmt alle Figuren der angezeigten Szene (höchstens 50 auf einmal), die noch nicht im Kampf sind. Passt ein Charakter mit gleichem Namen und Besitzer, wird er verknüpft. Versteckte Figuren kommen versteckt in den Kampf.
- **Aus dem Kampf nehmen** (✕): entfernt einen Eintrag. War er am Zug, geht der Zug an den nächsten.

## Initiative

- Die Liste ist immer **absteigend nach Initiative** sortiert. Einträge ohne Wert stehen am Ende (angezeigt als „–“). Bei Gleichstand bleibt die bisherige Reihenfolge.
- **Initiative würfeln** (🎲 am Eintrag): würfelt auf dem Server.
  - Hängt ein Charakter dran, dessen Bogen-Vorlage ein Feld `init` hat, wird dessen Würfelausdruck genommen. Sonst `W20`.
  - **Call of Cthulhu, Delta Green:** kein Wurf, die Initiative ist die **Geschicklichkeit** des Bogens.
  - Der Wurf steht im Protokoll als „Initiative“ mit dem Namen des Eintrags.
- **Fehlende würfeln**: würfelt für alle Einträge ohne Wert (nur Spielleitung, nur sichtbar, wenn welche fehlen).
- Spielleitung kann den Wert im Zahlenfeld per Hand setzen (leer = kein Wert) und jederzeit neu würfeln.
- **Spieler** sehen 🎲 nur an eigenen Einträgen (über Charakter oder Figur) und nur, solange noch keine Initiative gesetzt ist. Neuwürfe bleiben der Spielleitung vorbehalten.

### Gruppeninitiative

Nur Spielleitung, unter **Gruppen, Timer, Hort, Überraschung** im Reiter: **Gleichartige NSC gruppieren** (Standard: aus, bleibt über das Kampfende hinaus gesetzt).

- Gleichartig: gleicher Name ohne Nummer („Goblin“, „Goblin 2“) und gleiche Haltung. Figuren von Spielern, Begleiter und Beschworene bleiben einzeln.
- Die Gruppe steht als „Goblin ×3“ in Liste und Leiste, würfelt **einmal** Initiative (ein Eintrag im Protokoll) und hat einen **gemeinsamen Zug**: Alle Mitglieder dürfen sich bewegen und handeln, jedes mit eigener Bewegung und eigenen Aktionen.
- Im Zug der Gruppe wählt die Spielleitung über die Namensknöpfe (Reiter und Monster-Zug-Box), wer gerade handelt. Gefallene (💀) werden ausgelassen.
- Nachzügler (auch aus Begegnungen) stoßen zur Gruppe und übernehmen ihre Initiative. ⛓ löst ein Mitglied heraus (nicht im laufenden Zug der Gruppe).
- Spieler sehen nur die Anzahl der Mitglieder, die sie auch sonst sehen.

**Alle greifen an:** Ziele auf der Karte wählen, dann in der Monster-Zug-Box unter **Alle 5** den Angriff antippen (oder **Mehrfachangriff**).

- Jedes Mitglied würfelt selbst und greift das nächste gewählte Ziel an, sofern es in Reichweite steht und seine Aktion noch hat. Wie viele nicht angriffen und warum, sieht nur die Spielleitung.
- Das Protokoll fasst zusammen: „5 × Goblin gegen Ada: 3 Treffer, 14 Schaden“. **Einzelne Angriffe** klappt die Würfe auf. Wartet ein Angriff auf eine Reaktion (z. B. Schild), steht er schon offen da und der Knopf heißt **Ohne Reaktion anwenden**. Schild zählt auch gegen die späteren Angriffe derselben Gruppe.
- **Offene Treffer anwenden** zieht den Schaden aller Treffer ab, jeden für sich (Resistenz, Konzentration). Fällt ein Ziel, bleiben die übrigen Treffer darauf offen; ein weiterer Klick wendet sie an.
- Zauber mit Zauberplatz oder Rettungswurf sowie Angriffe in Call of Cthulhu, Delta Green und Mörk Borg führt jeder weiter einzeln aus.

### Überraschung

😲 am Eintrag oder an der Gruppe, oder **Spieler überrascht** / **NSC überrascht** für eine ganze Seite. Wer überrascht ist, hat bis zum **Ende seines ersten Zugs** keine Bewegung, keine Aktion und keine Reaktion (D&D 5e); danach fällt die Marke von selbst weg. Der Server lehnt Versuche von Spielern ab, die Spielleitung darf trotzdem.

[Regelstand 2024](Spielleitung.md#regelstand-2014-oder-2024): Kein Zug geht verloren, dafür würfeln Überraschte die Initiative mit Nachteil. Die Marke also **vor** dem Wurf setzen. Gelähmte, Betäubte und Bewusstlose würfeln ebenso, Unsichtbare und Versteckte mit Vorteil.

### Hortaktion (D&D 5e)

Nur Spielleitung, unter **Gruppen, Timer, Hort, Überraschung**: **Hortaktion bei Initiative 20** nimmt den Ort als eigenen Eintrag „Hort“ auf, nach allen anderen mit 20. Er ist zuerst verdeckt (Spieler sehen „Verdeckter Zug“); 👁 deckt ihn auf.

- Ist der Hort an der Reihe, zeigt die Leiste unten links einen Knopf je Hortaktion. Sie stammen aus dem Bogen der Monster im Kampf, Zeile „Hortaktionen: Lavafontäne; Beben; Giftwolke.“ (englisch „Lair Actions: …“).
- Eine Aktion je Runde, nie zweimal hintereinander dieselbe. Der Knopf sagt sie im Protokoll an und würfelt einen gleichnamigen Angriff oder Rettungswurf des Bogens gleich mit.

## Zug und Runden

- **Zug-Timer** (Spielleitung, aus oder 0:30 bis 5:00): Restzeit ⏱ für alle, überzogen rot mit Minus. Reine Anzeige, der Zug endet nicht von selbst; die Zeit läuft auch bei angehaltenem Spiel weiter. Bei verdeckten Zügen sehen Spieler keine Zeit.

- Zeile oben: **Zug zurück** (◀, nur Spielleitung) und **Nächster Zug** (▶). Spieler sehen statt „Nächster Zug“ den Knopf **Zug beenden**, aber nur wenn ihr eigener Eintrag dran ist; dazu die Meldung **Du bist am Zug!**
- **Verzögern** (⤵, Hausregel): Die Spielleitung schaltet es unter **Gruppen, Timer, Hort, Überraschung** frei. Wer am Zug ist und noch nichts getan hat, rückt hinter den Nächsten, der diese Runde noch dran ist, und behält diese Initiative. Mehrmals möglich, aber nicht über das Rundenende hinaus. Der Zug läuft dort nur weiter: Effekte, Zauberflächen und Fallen wirken nicht noch einmal. Begleiter ziehen mit. Spieler rücken nur hinter Teilnehmer, die alle sehen.
- Der aktuelle Eintrag ist in Liste und Leiste hervorgehoben.
- Nach dem letzten Eintrag beginnt die nächste **Runde** (Anzeige „Runde {n}“ als Titel des Abschnitts und in der Leiste). Die Runde zählt hoch, wenn die Reihenfolge von vorn beginnt.
- **Zug zurück** wechselt zum Vorgänger, bei Beginn einer Runde in die vorige Runde (nicht unter Runde 1). Effekte werden dabei **nicht** zurückgezählt.
- Ohne laufenden Kampf lehnt der Server Zugwechsel ab („Es läuft kein Kampf.“).
- **Würfe von {Name}:** Unter der Zugzeile zeigt der Reiter die Angriffe, Zauber und Würfe der Figur am Zug (Spielleitung: jede Figur mit Bogen, Spieler: nur die eigene). Dieselben Knöpfe stehen in der **Monster-Zug-Box** auf der Karte. Sie kommen direkt aus dem Bogen: Waffen als Paar (**Krummsäbel** würfelt den Angriff, mit gewähltem Ziel steht „🎯 Angriff“ dabei; **⚔ nur Schaden** daneben würfelt nur den Schaden), Zauber mit Rettungswurf als 🛡 (SG vom Bogen), übrige Inventarzeilen mit Würfeln (Heiltrank, Messer in CoC) als einfacher Wurf. Was aus dem Kompendium in den Bogen gelegt oder gezogen wird, steht sofort dort, ohne Bogen öffnen oder Nachtragen. Würfe verbrauchen Munition, Ladungen, Tränke und Zauberplätze; leer = gesperrt, siehe [Charakterbögen](Charakterboegen.md#verbrauch-und-rast).

## Verdeckte Gegner

- 👁️ / 🙈 am Eintrag: **Vor Spielern verbergen** bzw. **Spielern zeigen** (nur Spielleitung).
- Verdeckte Einträge schickt der Server **nicht** an Spieler: weder in Liste noch Leiste.
- Ist ein verdeckter Eintrag am Zug, sehen Spieler in der Leiste „Verdeckter Zug“. Spieler können für verdeckte Einträge nicht würfeln oder den Zug beenden.
- Initiative-Würfe und Meldungen zu endenden Effekten verdeckter Einträge sind im Protokoll verdeckt (nur Spielleitung).

## Schaden und Heilung

Wirkt auf alle **ausgewählten Figuren** mit Lebenspunkten. Spieler dürfen das nur für **eigene Figuren** (z. B. Heiltrank); der Server prüft es.

- Figur anklicken wählt sie aus, **Umschalt+Klick** nimmt weitere dazu (oder wieder heraus). Klick auf leere Karte hebt die Auswahl auf. **Umschalt+Ziehen** auf der Karte zieht einen Rahmen um mehrere Figuren.
- Kasten unten rechts auf der Karte (bzw. „LP ändern“ im Figuren-Formular): **Betrag** eintippen, dann **Schaden**, **Halb** (halber Schaden, abgerundet, z. B. Rettungswurf geschafft) oder **Heilen**.
- **Zurücknehmen:** Jede Änderung steht im Protokoll („Ork: −7 LP“). Das gilt auch für LP, die jemand an Figur oder Bogen eintippt („von Hand“); mehrere Schritte kurz hintereinander werden ein Eintrag. **↶ Zurücknehmen** macht genau diese rückgängig: LP, temporäre LP, Zustände, Todesrettung, Konzentration samt ihren Wirkungen, gefallene Gestalt und verschwundene Beschwörungen. Späterer Schaden bleibt; fiel die Figur danach auf 0 LP, zählt davon nur, was sie wirklich verloren hat. Die SL darf alles zurücknehmen (die letzten 100 Einträge), Spieler nur, was sie selbst angewendet haben. Mitlesen kann den Eintrag nur, wer die LP der Figur sieht.
- **Von selbst buchen:** Im Reiter **Spieler** stellt die SL unter **Schaden von selbst buchen** ein, ob der Server den Klick übernimmt: **Aus** (Vorgabe), **Nur an Gegnern** (bei Spielerfiguren und Verbündeten klickt weiter die SL) oder **An allen**.
  - Gebucht wird, sobald der Treffer feststeht, bei Rettungswürfen nach jedem Wurf, mit Resistenz und temporären LP wie von Hand. Heilung mit Ziel ebenso. Gilt in allen Systemen.
  - Kann noch jemand reagieren (Schild, Ausweichen, Gegenzauber …), wartet der Schaden, bis reagiert wird, jemand auf **Keine Reaktion** klickt oder der nächste Zug beginnt.
  - Ändert sich der Wurf danach (Niederstrecken, Inspiration, Omen), nimmt der Server seine Buchung zurück und bucht neu. Hat die SL selbst angewendet oder zurückgenommen, bleibt es dabei.
  - Bei der SL bleiben: verdeckte Würfe (der Schaden verriete sie), Ziele ohne Rüstungsklasse, tödliche Treffer in Delta Green, weitere Treffer einer Gruppe auf Gefallene, Heilung außer Reichweite, Heilung aus einem Vorrat und Schadenswürfe ohne Ziel. Würfe von vor dem Umschalten auch.
  - Schaden rechnet der Server aus dem Wurf des Spielers. Wer Spielern nicht frei gewürfelten Schaden anvertrauen will, lässt den Schalter aus.
- Im **Protokoll** stehen bei ausgewählten Figuren unter jedem Wurf Knöpfe **−Summe**, **½ Summe**, **+Summe**: Schadenswurf mit einem Klick anwenden.
- Schaden endet bei 0, Heilung beim Maximum. Verknüpfte Charakterbögen ziehen mit. Der Server rechnet.
- **Temporäre LP** (Feld „temp.“ im Figuren-Formular bzw. „Temporäre TP“ im D&D-Bogen, beide synchron) fangen Schaden **zuerst** ab; erst der Rest geht von den LP. Heilung lässt sie stehen. Auf der Karte zeigt ein schmaler blauer Bogen außen am LP-Balken, wie viel sie noch abfangen.

### Heilung mit Ziel

Heilendes Wort, Wunden heilen, Heiltrank und andere heilende Würfe tragen im Protokoll und in „Würfe von …“ ein 💚.

1. **Figur anklicken**, die geheilt werden soll (**Umschalt+Klick**: mehrere). Ohne Auswahl heilt man **sich selbst**. Beim Spieler zählen ausgewählte Feinde nicht mit.
2. **Würfeln**: Unter dem Wurf stehen die Ziele, je mit **Anwenden +Summe**; bei mehreren auch **Alle**. Jedes Ziel bekommt die Punkte einmal, danach steht dort „✓ geheilt“.
3. Spieler heilen damit **eigene Figuren, Mitspieler und verbündete Figuren** (Haltung „verbündet“) selbst; auch wem das Ziel gehört, darf anwenden. Alle anderen Figuren heilt die SL. Die LP fremder Figuren verrät das nicht.

- Einzelzauber und Tränke wirken auf **eine** Figur, Massenzauber und Gebet der Heilung auf bis zu **sechs**. Tote heilt der Wurf nicht.
- **Feste Heilung** ohne Würfel geht genauso: „Heilung“ (70 LP, je höherem Grad 10 mehr) und „Gute Beeren“ (1 LP für bis zu **zehn** Figuren, je eine Beere). Wer Beeren aufhebt, trägt sie als Gegenstand mit Anzahl 10 und der Notiz „heilt 1 TP“ ein; jede gegessene zählt eine ab.
- **Massen-Heilung** ist ein Vorrat von 700 LP. Unter dem Wurf stehen alle Verbündeten in Reichweite (ohne Auswahl) und die vorher ausgewählten Figuren, höchstens 20. Punkte je Figur eintippen oder mit **Gleichmäßig** bzw. **Bis voll** vorschlagen lassen, dann **Verteilen**; die Anzeige nennt den Rest. Jede Figur bekommt einmal etwas, übrige Punkte lassen sich später vergeben. Ein Schritt ist ein Eintrag im Protokoll und lässt sich als Ganzes zurücknehmen. Verteilen dürfen nur der Wirkende und die SL. Untote und Konstrukte heilt es nicht: Bei Figuren der SL verpuffen die Punkte ohne Hinweis. Eigene Zauber zählen mit der Notiz „verteilt 100 TP“.
- **Reichweite**: Steht ein Ziel zu weit weg, warnt der Eintrag („⚠ 21 m entfernt, reicht 18 m“). Das sehen nur der Wirkende und die SL, anwenden lässt es sich trotzdem. Die Reichweite kommt aus der Notiz des Zaubers; Tränke reichen bis zum Nachbarfeld.
- **↶ Zurücknehmen** am Eintrag der Heilung macht sie rückgängig; am Wurf lässt sie sich dann neu anwenden. Bei Verbündeten mit verdeckten LP sieht den Eintrag nur die SL.
- **Eigene Zauber und Tränke** zählen, wenn ihre Notiz es sagt, z. B. „heilt 1W6 TP“ oder „heilt 5 TP“. Einträge mit Schadensart, Rettungswurf oder W20 sind nie Heilung.

## Angriffe mit Ziel

1. **Ziel anklicken**, **Umschalt+Klick** nimmt weitere Ziele dazu (SL und Spieler). Spieler sehen unten rechts „🎯 Ziel: …“ mit allen Zielen. Der Server prüft jedes Ziel: Figuren, die der Spieler nicht sieht (Nebel, Dunkelheit, verborgen), lehnt er ab.
2. **Angriffs-Schnellwurf** würfeln: im Protokoll (Schnellwürfe des Bogens, mit 🎯 markiert) oder in der **Monster-Zug-Box**. Als Angriff zählt ein Schnellwurf mit W20; folgt ihm einer mit „⚔“ im Namen (z. B. „Krummsäbel“ und „Krummsäbel ⚔“), ist das sein Schaden. Monster aus dem Kompendium haben diese Paare schon, **Waffen im Inventar** (D&D 5e, Shadowdark) erzeugen sie automatisch, siehe [Charakterbögen](Charakterboegen.md#waffen-dd-5e-shadowdark).
3. Der Server vergleicht mit der **Rüstungsklasse** (Feld „Rüstungsklasse“ im verknüpften Bogen): **Treffer**, **Daneben**, natürliche 20 = **Kritisch**, natürliche 1 = immer daneben. Ohne Bogen/RK steht „RK unbekannt“.
4. Bei Treffer würfelt er gleich den **Schaden** (Krit: doppelte Würfel). Die SL wendet ihn mit **−Summe**/**½**/**+** direkt unter dem Wurf auf die getroffenen Ziele an.

Spieler sehen Treffer oder Daneben, aber nie die RK. Verborgene Figuren oder Figuren im Nebel können Spieler nicht angreifen; greift die SL sie offen an, sehen Spieler diesen Eintrag nicht.

### Licht und Sicht in den Regeln (D&D 5e)

Der Server bestimmt für jede Figur die **Lichtstufe** an ihrem Feld: **hell**, **dämmrig** (leicht verschleiert) oder **dunkel**. Grundlage ist die Dunkelheit der Szene (unter 35 % hell, ab 35 % dämmrig, ab 85 % dunkel) plus das Licht der Figuren (heller Radius, dämmrig bis doppelt so weit; Wände und geschlossene Türen halten Licht auf).

- **Dunkelsicht** (Feld „Dunkelsicht (m)“ im D&D-Bogen, setzt nur die SL; Monster aus dem Kompendium bringen sie mit): in Reichweite wird Dunkel zu Dämmrig und Dämmrig zu Hell. Der Wert landet in der verknüpften Figur (Meter → Felder der Szene). Fremde Dunkelsicht sehen Spieler nicht.
- **Blindsicht** und **Erschütterungssinn** (Felder „Blindsicht (m)“, „Erschütterungssinn (m)“): nehmen in Reichweite ohne Augen wahr. Dunkelheit, eigene Blindheit und Unsichtbarkeit des Ziels zählen dort nicht. Der Erschütterungssinn spürt nur Figuren am Boden, keine mit dem Zustand **fliegend**.
- **Wahre Sicht** (Feld „Wahre Sicht (m)“): sieht in Reichweite Unsichtbares und in jeder Dunkelheit wie bei hellem Licht; gegen eigene Blindheit hilft sie nicht.
- Alle Sinne setzt nur die SL (Bogen oder Figurenmenü), Monster aus dem Kompendium bringen sie mit. Wände und geschlossene Türen halten jeden Sinn auf. Bewusstlose, gelähmte und betäubte Figuren nehmen nichts wahr. Fremde Sinne sehen Spieler nicht.
- **Sicht** eines Beobachters: klar (hell, offen), verschleiert (dämmrig oder Dreiviertel-Deckung) oder keine (dunkel, Wand, blind, unsichtbar – außer ein Sinn oben greift).
- **Blind** und **unsichtbar** wirken nur, solange die Gegenseite wirklich nichts wahrnimmt: Ein blinder Ork mit Blindsicht greift ohne Nachteil an, gegen einen Unsichtbaren mit Wahrer Sicht hat der Angreifer keinen Vorteil.
- **Auf der Karte:** Unsichtbare SL-Figuren bekommen Spieler gar nicht erst geschickt, außer eine eigene Figur nimmt sie mit Blindsicht, Erschütterungssinn oder Wahrer Sicht wahr. Unsichtbare Gefährten (Spielerfiguren) bleiben sichtbar. Im Dunkeln zeigen Blindsicht und Wahre Sicht ihren Umkreis wie Dunkelsicht; Erschütterungssinn zeigt nur die Figuren darin, keine Karte.
- **Magische Dunkelheit** (z. B. Zauber „Dunkelheit“): Werkzeug unter **Zeichnen → Magische Dunkelheit**. Ein Klick setzt den Zauber (Radius 4,5 m), Ziehen wählt einen eigenen Radius. Konzentriert sich der gewählte Sprecher („Ich spiele als …“), hängt die Zone an dieser Konzentration und verschwindet mit ihr; sonst entfernt sie der Radierer (Spieler nur eigene). Darin ist es immer dunkel, Lichtquellen darin leuchten nicht. Dunkelsicht sieht weder hinein noch hindurch, wer drinsteht, sieht nicht hinaus. Nur Blindsicht, Erschütterungssinn (Ziele am Boden) und Wahre Sicht nehmen dort wahr. Spieler bekommen Figuren in der Zone nur mit einem dieser Sinne geschickt.
- Wirkt auf Angriffe (Tabelle unten) und Verstecken.

### Fliegen

Der Zustand **fliegend** (⇡) markiert Figuren in der Luft. Im Kampf zählt dann die Flugbewegung (D&D-Bogen: „Fliegen (m)“; Monster aus dem Kompendium bringen sie mit), sonst die normale Bewegungsrate. Erschütterungssinn spürt fliegende Figuren nicht. Steht eine fliegende Figur auf einer **Höhe** und kann sich nicht mehr halten (Zustand entfernt, liegend, festgesetzt, gelähmt, betäubt, bewusstlos, 0 TP), stürzt sie sofort ab, siehe [Absturz](#absturz). Ohne eingestellte Höhe erinnert bei **liegend** nur ein Hinweis im Menü an den Sturz.

### Absturz

- Der Server zieht 1W6 Wucht je volle 3 m ab (höchstens 20W6, im Protokoll zurücknehmbar), setzt „liegend“ und beendet das Fliegen. Unter 3 m landet die Figur einfach.
- Das gilt auch beim Absteigen in der Luft, wenn das Reittier abstürzt oder verschwindet und wenn ein Fliegender seinen Griff löst.
- Wer schweben kann (Monsterbogen: „schwebt“), fällt erst bei 0 TP oder tot. Figuren, die ohne „fliegend“ nur auf eine Höhe gestellt sind (Balkon), fallen nicht, auch nicht beim Absteigen vom Pferd. Reittiere mit Flugbewegung im Bogen gelten auf einer Höhe immer als fliegend.
- **Federfall** (🪶, Reaktion, bis zu 5 Ziele, ohne Konzentration) fängt den nächsten Sturz auf. Bis zwei Minuten nach einem Sturz gewirkt, gibt er dessen Schaden zurück, und die Figur steht wieder. Ein eingestimmter Ring des Federfalls wirkt immer.

### Vorteil und Nachteil aus Zuständen (D&D 5e)

Der Server liest beim Angriff die **Zustände** von Angreifer und Ziel und würfelt den W20 passend (2W20, höherer bzw. niedrigerer zählt). Unter dem Wurf steht, warum, z. B. „Nachteil: selbst vergiftet“.

| Wer       | Zustand                                             | Wirkung                                                     |
| --------- | --------------------------------------------------- | ----------------------------------------------------------- |
| Angreifer | vergiftet, blind, verängstigt, liegend, festgesetzt | Nachteil                                                    |
| Angreifer | unsichtbar, versteckt                               | Vorteil                                                     |
| Ziel      | blind, gelähmt, betäubt, festgesetzt, bewusstlos    | Vorteil                                                     |
| Ziel      | unsichtbar, versteckt                               | Nachteil                                                    |
| Ziel      | weicht aus (🛡 Ausweichen)                           | Nachteil                                                    |
| Ziel      | Verbündeter hilft (🤝 Helfen)                       | Vorteil                                                     |
| Ziel      | liegend                                             | Nahkampf direkt daneben Vorteil, Fernkampf/Abstand Nachteil |
| Angreifer | sieht das Ziel nicht (Dunkelheit, Wand)             | Nachteil                                                    |
| Ziel      | sieht den Angreifer nicht (Dunkelheit, Wand)        | Vorteil                                                     |
| Angreifer | Erschöpfung ab Stufe 3 (Bogen)                      | Nachteil                                                    |

- Vorteil und Nachteil **heben sich auf**, egal wie viele Gründe es gibt. Der Vorteil/Nachteil-Knopf im Protokoll zählt als weiterer Grund.
- **Treffer aus nächster Nähe** (Figuren nebeneinander) gegen **gelähmte** oder **bewusstlose** Ziele sind immer **kritisch** (doppelte Schadenswürfel).
- Zustände des Ziels zählen nur bei **einem** Ziel. Der Angreifer ist der gewählte Sprecher (Bogen bzw. Figur der SL); „daneben“ misst zwischen seiner Figur auf der aktiven Szene und dem Ziel.
- Zustände verdeckter Ziele sieht nur die SL als Grund.

### Nah- und Fernkampf, Reichweite (D&D 5e)

Angriffe kennen ihre **Reichweite** in Metern: Nahkampf (Standard 1,5 m, Stangenwaffen 3 m) und/oder Fernkampf
(normal/lang, z. B. Kurzbogen 24/96 m, Dolch als Wurfwaffe 6/18 m, Zauber nur eine Reichweite).

- **Woher:** Monsterangriffe aus dem Kompendium lesen sie aus dem Text („Nahkampf, 1,5 m“, „Fernkampf, 24/96 m“,
  „Nahkampf oder Wurf 6/18 m“). **Waffen im Inventar** lesen sie aus der Notiz (Kompendium-Kurzinfo, z. B.
  „Fernkampfwaffe · 24/96 m“), ohne Angabe = Nahkampf 1,5 m. **Zauber** mit „Fernkampf-/Nahkampf-Zauberangriff“ in der
  Notiz werden zum Angriffspaar (W20 + Zauberangriff = Zauber-SG − 8, Schaden „⚔“) mit Reichweite aus der Kurzinfo.
  Eigene Schnellwürfe mit W20 haben ein Feld **Reichweite** („Nahkampf 1,5 m“, „Fernkampf 24/96 m“; leer = keine Prüfung).
- **Prüfung beim Server** (Abstand Rand zu Rand, Felder × Meter je Feld der Szene; „ft“ wird umgerechnet):
  Ziel in Nahkampf-Reichweite = **Nahkampf** (⚔), sonst **Fernkampf** (🏹). Über der normalen Reichweite = **Nachteil**
  („lange Reichweite“), über der langen bzw. außerhalb der Nahkampf-Reichweite ohne Fernkampf = **abgelehnt**.
- **Fernkampf mit Feind direkt daneben** = Nachteil. Feind = sichtbare, handlungsfähige Figur der anderen Seite
  (Spielerfiguren gegen NSC); bewusstlose, gelähmte, betäubte oder tote Figuren zählen nicht.
- **Liegendes Ziel:** Nahkampf direkt daneben Vorteil, Fernkampf (oder Nahkampf mit 3 m Reichweite) Nachteil.
- Ohne Reichweite (frei getippter Wurf) oder ohne Figur des Angreifers auf der aktiven Szene prüft der Server nichts davon.
- Das Protokoll zeigt „⚔ Nahkampf“ bzw. „🏹 Fernkampf“ und die Gründe („Nachteil: Feind direkt daneben“).

### Deckung (D&D 5e)

| Deckung      | Wirkung                         |
| ------------ | ------------------------------- |
| halb         | RK +2                           |
| drei Viertel | RK +5                           |
| voll         | Ziel lässt sich nicht angreifen |

- **Automatisch aus Wänden** (und geschlossenen Türen, nicht aus Fenstern): Von der günstigsten Ecke der angreifenden Figur zieht der
  Server Linien zu den vier Ecken des Ziels. 1–2 verdeckt = halb, 3 = drei Viertel, alle 4 (auch die Mitte) = voll.
  Niedrige Wände zählen nicht, wenn Angreifer oder Ziel mindestens so hoch sind.
- **Von Hand:** Neben den Angriffs-Schnellwürfen sitzt die Auswahl **🧱 Deckung** (auto, keine, halb, drei Viertel). Sie
  gilt für alle Ziele des Wurfs, bis man sie zurückstellt – z. B. für Deckung durch andere Figuren, Möbel, Bäume
  oder wenn die Wände nicht passen („keine“ hebt auch volle Deckung aus Wänden auf).
- Das Protokoll zeigt „🧱 halbe Deckung (+2)“ am Ziel; die RK (nur SL) enthält den Bonus schon.

## Angriffe in Call of Cthulhu und Delta Green

Angegriffen wird mit W100 gegen die eigene **Fertigkeit**, nicht gegen eine Rüstungsklasse. Der Server liest alle Werte aus den Bögen.

1. **Genau ein Ziel** auf der Karte wählen, dann den Angriff auslösen: Waffe im Bogen, Schnellwurf oder Makro. Ohne Ziel wird nur eine Probe auf die Fertigkeit gewürfelt.
2. **Nahkampf:** Der Angriff steht als Ansage im Protokoll. Das Ziel (Besitzer der Figur oder die SL) wählt **💨 Ausweichen**, **⚔ Zurückschlagen** (mit einer Nahkampfwaffe des Bogens, sonst waffenlos) oder **Nicht wehren**. Erst dann würfelt der Server beide Seiten. Spieler bekommen dazu einen Hinweis. Bewusstlose, gelähmte und andere wehrlose Ziele werden nicht gefragt, ebenso Figuren ohne passenden Bogen.
3. **Fernkampf** wird außerhalb eines Kampfes sofort ausgewürfelt. Im Kampf darf sich das Ziel vorher **🧱 In Deckung werfen**, siehe unten.
4. Die SL wendet den Schaden mit den Knöpfen unter dem Wurf an; **Panzerung** (Feld im Bogen) ist dort schon abgezogen.

|                                            | Call of Cthulhu                                                                                             | Delta Green                                                                                          |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Vergleich                                  | besserer Erfolgsgrad; Gleichstand: Ausweichender bzw. Angreifer gewinnt                                     | kritisch schlägt normal, sonst gewinnt der höhere gelungene Wurf                                     |
| Umstände (Auswahl neben den Schnellwürfen) | bis 2 Bonus- oder Strafwürfel                                                                               | ±20 % oder ±40 %                                                                                     |
| Entfernung                                 | über der Grundreichweite schwieriger, über der doppelten extremer Erfolg nötig                              | −20 % bzw. −40 %                                                                                     |
| Rechnet der Server ein                     | nächste Nähe +1, Deckung −1, Überzahl +1 (Ziel hat sich seit seinem letzten Zug schon gewehrt)              | –                                                                                                    |
| Besonders guter Treffer                    | Extremerfolg: höchster Schaden, bei Stich- und Schusswaffen dazu ein Waffenwurf (nicht beim Zurückschlagen) | kritisch: doppelter Schaden                                                                          |
| Tödlichkeit                                | –                                                                                                           | W100 höchstens so hoch wie der Wert: tödlich (SL: **Auf 0 TP**), sonst Summe der Ziffern als Schaden |

**Liegende Ziele** trifft man aus der Ferne schwerer (1 Strafwürfel bzw. −20 %, in Cthulhu nicht aus nächster Nähe) und in Call of Cthulhu im Nahkampf leichter (1 Bonuswürfel).

Volle Deckung und mehr als die vierfache Grundreichweite verhindern den Schuss. Spieler treffen im Nahkampf nur benachbarte Figuren, die SL ist frei (Tentakel).

**Zielen 🎯** (Knopf der Figur am Zug): Der nächste Schuss im folgenden Zug bekommt 1 Bonuswürfel, in Delta Green jeder Angriff +20 %. Wer sich bewegt, Schaden nimmt oder sich wehrt, verliert den Vorteil; ungenutzt verfällt er nach diesem Zug.

**Mehrere Schüsse und Feuerstöße:** Kann die Waffe mehr als einen Schuss, steht neben den Umständen die **Feuerart**. Sie gilt für den nächsten Angriff.

| Feuerart                    | Call of Cthulhu                                                                                    | Delta Green                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 2 oder 3 Schüsse            | je ein eigener Wurf mit 1 Strafwürfel                                                              | –                                                                      |
| Feuerstoß (3 Kugeln)        | ein Wurf; die Hälfte der Kugeln trifft (abgerundet, mindestens eine), bei einem Extremerfolg alle  | Tödlichkeit 10 % statt Schaden, außer die Waffe hat einen höheren Wert |
| Langer Feuerstoß (5 Kugeln) | –                                                                                                  | wie Feuerstoß                                                          |
| Dauerfeuer, 1 bis 3 Salven  | je Salve ein Zehntel der Fertigkeit an Kugeln (mindestens 3), ab der zweiten je 1 Strafwürfel mehr | –                                                                      |

Hat die Waffe Ladungen, kostet jede Kugel eine; reicht das Magazin nicht, fällt kein Schuss. **Nachladen** füllt es im Bogen wieder auf. Panzerung zählt gegen jede treffende Kugel. Alle Kugeln gelten demselben Ziel.

**In Deckung werfen 🧱:** Wird im Kampf auf eine Figur geschossen, wählt ihr Besitzer oder die SL **In Deckung werfen** oder **Nicht wehren**. Gelingt die Ausweichen-Probe, hat der Schütze 1 Strafwürfel bzw. −20 %. Die Deckung gilt gegen alle Schützen bis zum eigenen Zug. In diesem Zug kann die Figur nicht angreifen, auch wenn die Probe misslang. Nicht gefragt werden Überraschte, Wehrlose, wer schon gesprungen ist, und wer den Schützen nicht sieht.

**Manöver** (Knöpfe der Figur am Zug, Ziel vorher auswählen): eine Nahkampfprobe statt eines Angriffs. Das Ziel weicht aus oder schlägt zurück; ein Gegenschlag richtet Schaden an.

- **⤵ Umwerfen:** Das Ziel liegt.
- **🫳 Entwaffnen:** Die zuletzt benutzte Waffe des Ziels (sonst die erste im Inventar) liegt als offene Beute neben ihm. Teilen sich mehrere NSC einen Bogen, behalten die anderen ihre. Waffen, die nur als Angriff im Bogen einer Kreatur stehen, regelt die SL.
- **🤼 Festhalten:** Das Ziel kommt nicht weg. In Call of Cthulhu hat es 1 Strafwürfel auf Angriffe und Abwehr, in Delta Green kann es weder angreifen noch sich wehren. Loslassen mit ✋.
- **🔓 Losreißen:** Nahkampfprobe gegen den, der festhält, ohne Schaden und ohne Strafwürfel.

In Call of Cthulhu zählt die **Statur** (aus Stärke und Größe): je Stufe, die das Ziel kräftiger ist, 1 Strafwürfel, ab drei Stufen geht es nicht.

**Wunden** (automatisch, sobald TP sinken; über **↶ Zurücknehmen** rückgängig):

- **Call of Cthulhu:** Mindestens die Hälfte der maximalen TP auf einmal ist eine **schwere Wunde**: liegend, und eine misslungene Konstitutionsprobe macht bewusstlos. 0 TP: bewusstlos, mit schwerer Wunde **im Sterben**. Dann würfelt der Server am Ende jedes eigenen Zugs auf Konstitution; misslingt es, ist die Figur tot. Mehr Schaden als das TP-Maximum tötet sofort. Dagegen hilft [Erste Hilfe](#erste-hilfe).
- **Delta Green:** 1 oder 2 TP: bewusstlos. 0 TP: tot.

Meldungen zu Figuren der SL liest nur die SL. Spieler sehen auch weder Fertigkeitswerte noch Panzerung ihrer Gegner, nur das Ergebnis. Forcieren und Glück gibt es bei Angriffen nicht.

## Angriffe in Mörk Borg

Es würfeln nur die Spieler; der Server liest alle Werte aus den Bögen.

1. **Spieler greift an:** ein Ziel wählen, Waffe im Bogen, Schnellwurf oder Makro auslösen. `W20` + Stärke (Nahkampf) bzw. Präsenz (Fernkampf) gegen DR 12 oder die eigene DR des Gegners.
2. **Gegner greift an:** Die SL wählt das Ziel und löst den Angriff aus. Der Spieler klickt im Protokoll auf **🎲 Abwehr würfeln** (`W20` + Gewandtheit gegen DR 12, schwere Rüstung macht es schwerer). Misslingt es, trifft der Angriff. Wehrlose trifft er immer.
3. **Schaden:** Rüstung zieht W2, W4 oder W6 ab, ein Schild 1. Die SL wendet den Rest mit den Knöpfen unter dem Wurf an. Die Rüstung ihrer Figuren sieht nur sie, die DR sehen alle.
4. **Natürliche 20 im Angriff, natürliche 1 in der Abwehr:** doppelter Schaden, und die Rüstung des Getroffenen verliert eine Stufe, sobald der Schaden angewendet ist. Der freie Gegenangriff steht als Hinweis im Protokoll.
5. **Natürliche 1 im Angriff eines Spielercharakters:** Die Waffe zerbricht. Hebt ein Omen den Patzer auf oder ist der neue Wurf besser, ist sie wieder ganz. Bei verdeckten Würfen der SL bleibt sie heil.

Solange der Schaden nicht angewendet ist, stehen unter dem letzten Angriff:

- **🛡 Schild opfern:** Der Schild ist weg, der Treffer richtet keinen Schaden an.
- **✨ Omen:** höchster Schaden, neu würfeln, 1W6 Schaden weniger, Krit oder Patzer aufheben, DR −4. Es erscheinen nur die Möglichkeiten, die gerade etwas bringen. Omen gehen auch auf Proben und Kräfte (neu würfeln oder DR −4).
- **🎁 Gaben:** mehr Schaden oder nur 1 Schaden, siehe [Charakterbögen](Charakterboegen.md#mörk-borg).

**0 TP** (nur Spielercharaktere, automatisch; **↶ Zurücknehmen** macht es rückgängig):

- **Genau 0:** Der Server würfelt 1W4. Die Figur ist ohnmächtig, bricht sich etwas oder verliert ein Auge und liegt einige Runden am Boden, verblutet in wenigen Stunden oder ist tot. Runden zählen am Ende des eigenen Zugs, außerhalb des Kampfs per Knopf im Bogen; danach steht sie mit 1W4 TP wieder auf. Verbluten läuft über die Spielzeit, Heilung stoppt es.
- **Unter 0** oder am Boden getroffen: tot.

**Moral** (nur die SL sieht den Wurf): Gegner mit Moralwert würfeln 2W6; mehr als der Wert heißt Flucht oder Aufgabe. Von selbst geschieht es, wenn ein einzelner Gegner auf ein Drittel seiner TP fällt oder die halbe Gruppe gefallen ist. Fällt der Anführer, würfelt die SL mit **🏳 Moral aller Gegner prüfen** (Kampf) oder **🏳 Moral prüfen** (Bogen).

**Initiative:** W6 + Gewandtheit.

## Inspiration und Glücksmarke

Je Charakter höchstens eine Marke: **Inspiration** (D&D 5e) oder **Glücksmarke** (Shadowdark).

- **Vergeben:** Die SL klickt im Reiter **Gruppe** am Charakter auf **✨ Inspiration** bzw. **✨ Glücksmarke** (oder kreuzt das Feld im Bogen an). Das Protokoll meldet es. Spieler können sich selbst keine Marke geben, nur eine ablegen.
- **Einsetzen:** Wer beim Würfeln eine Marke hat, sieht am letzten eigenen W20-Wurf im Protokoll **✨ … neu würfeln** (Angriff, angeforderte Probe, Rettungswurf, freier Wurf, Initiative, misslungener Todesrettungs- oder Konzentrationswurf; in Shadowdark auch Zauberprobe, Stabilisieren und Sterbeuhr). Die SL kann es für den Spieler tun. Der alte Würfel bleibt sichtbar.
- **Inspiration:** Das **bessere** Ergebnis zählt; im Regelstand 2024 (**Heldische Inspiration**) gilt das neue, bei Vorteil oder Nachteil würfelt nur der niedrigere W20 neu. **Glücksmarke:** Das **neue** Ergebnis gilt, auch wenn es schlechter ist.
- **Neu bewertet:** Treffer, kritischer Treffer und Schaden (samt Zusatzwirkung, wenn erst der neue Wurf trifft); Erfolg der Probe; beim Rettungswurf gehen Zustand, Dauerwirkung und von selbst abgezogener Schaden (Zauberfläche, Falle) zurück und werden passend neu angewendet.
- **Schon angewendeter Schaden:** Hat die SL den Schaden dieses Wurfs per Knopf angewendet, muss sie ihn erst im Protokoll **↶ Zurücknehmen**.
- **Todesrettung und Sterbeuhr:** Der alte Wurf gilt als nie gefallen, auch wenn er tödlich war. Bei der Sterbeuhr hilft nur eine natürliche 20. Nach neuem Schaden oder Heilung ist es zu spät.
- **Konzentration:** Reicht der neue Wurf, kommt der Zauber samt Wirkungen zurück. Wer schon neu konzentriert oder am Boden liegt, kann nicht mehr.
- **Initiative:** Nur vor **Kampf starten**; danach steht die Reihenfolge.
- **Nicht dabei:** Wiederholungen am Zugende, verdeckte Proben und verdeckte Würfe der SL.

### Bardische Inspiration (D&D 5e)

- **Geben:** Im Reiter **Gruppe** klickt der Spieler eines Barden (erkannt aus „Klasse & Stufe“) am anderen Charakter auf **🎵 Inspirieren (W6)** (ab Stufe 5 W8, ab 10 W10, ab 15 W12). Kostet im Kampf die Bonusaktion und eine Nutzung des Eintrags „Bardische Inspiration“ im Bogen; ohne solchen Eintrag zählt der Tisch selbst. Stehen beide auf derselben Karte, dürfen es höchstens 18 m sein.
- **Einsetzen:** Am letzten eigenen W20-Wurf **🎵 Bardische Inspiration: +W6**. Der Server addiert den Würfel und bewertet den Wurf neu wie oben. Je Wurf geht entweder die Marke oder der Würfel.
- **Verfällt** nach 10 Minuten Spielzeit oder mit der nächsten Rast; jeder hält höchstens einen. Die SL kann ihn in der Gruppe wieder nehmen.
- **Nutzungen** kommen mit der langen Rast zurück, ab Bardenstufe 5 schon mit der kurzen.

### Klassenmerkmale (D&D 5e)

Wer was kann, steht in „Klasse & Stufe“ (auch mehrere Klassen: `Barbar 3 / Schurke 2`). Knöpfe stehen im Bogen unter **Klassenmerkmale** und, solange die Figur am Zug ist, im Reiter **Kampf**. Im Kampf gehen sie nur im eigenen Zug. Nutzungen zählt der gleichnamige Eintrag im Bogen; ohne solchen Eintrag zählt der Tisch selbst.

- **🔥 Kampfrausch** (Bonusaktion, nicht in schwerer Rüstung): 10 Runden lang +2 Schaden (ab Stufe 9 +3, ab 16 +4) bei Nahkampfangriffen mit Stärke, Resistenz gegen Hieb, Stich und Wucht, Vorteil auf Proben und Rettungswürfe mit Stärke. Beendet Konzentration. Endet von selbst: am eigenen Zugende, wenn seit dem letzten weder angegriffen noch Schaden genommen wurde (ab Stufe 15 nicht mehr; der Zug, in dem er beginnt, zählt immer), bei 0 TP, mit dem Kampf oder der nächsten Rast. Im Kampfrausch gehen keine Zauber und keine Konzentration, auch nicht aus Gegenständen oder als Reaktion; Schaden schon gewirkter Zauber lässt sich weiter würfeln.
- **💢 Tollkühn** (Barbar ab 2): im eigenen Zug vor dem ersten Angriff antippen. Nahkampfangriffe mit Stärke haben in diesem Zug Vorteil, dafür haben alle Angriffe gegen die Figur Vorteil, bis sie wieder am Zug ist (Symbol 💢 in der Kampfliste).
- **Von selbst am Treffer:** **Brutaler kritischer Treffer** (Barbar ab 9, 13, 17) legt bei kritischen Nahkampftreffern 1 bis 3 Waffenwürfel dazu, die sich nicht verdoppeln. **Verbessertes Niederstrecken** (Paladin ab 11) legt an jeden Nahkampftreffer mit einer Waffe 1W8 gleißend. Beides nur bei Angriffen auf eine ausgewählte Figur; die Würfel wirft immer der Server, auch bei echten Würfeln.
- **🗡 Hinterhältiger Angriff:** Knopf am eigenen Treffer mit Finesse- oder Fernkampfwaffe, einmal je Zug. Der Server prüft: Vorteil, oder ohne Nachteil ein handlungsfähiger Gegner des Ziels direkt daneben. Würfel nach Schurkenstufe, bei kritischem Treffer doppelt.
- **✨ Göttliches Niederstrecken:** Knopf am eigenen Nahkampftreffer, je Treffer einmal. Verbraucht den gewählten Zauberplatz: 2W8 gleißend, +1W8 je Grad über 1 (höchstens 5W8), +1W8 gegen Untote und Unholde (Feld „Volk“ bzw. Art im Bogen des Ziels).
- **Zusammen anwenden:** Beides steht mit eigenen Würfeln am Angriff. Der Schadensknopf der SL zeigt die Summe, Resistenzen zählen je Schadensart. Ist der Schaden schon angewendet, erst im Protokoll zurücknehmen. Spieler verstärken nur im Zug des Angriffs, die SL darf nachtragen.
- **✋ Handauflegen** (Aktion): Betrag eintippen, **Heilen**; Ziel ist die ausgewählte Spielerfigur oder verbündete Figur direkt daneben, sonst man selbst. **Gift heilen** kostet 5 aus dem Vorrat (5 je Paladinstufe). Wirkt nicht an Untoten und Konstrukten.
- **💨 Durchatmen** (Bonusaktion): heilt 1W10 + Kämpferstufe; im Kampf auch direkt im Reiter Protokoll. **⚡ Tatendrang** (ab Stufe 2): im eigenen Zug noch eine volle Aktion.

**Kampfstile** wählt man im selben Abschnitt des Bogens, sobald die Klasse einen hat:

| Kampfstil               | Wirkung                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| Bogenschießen           | +2 auf Angriffe mit Fernkampfwaffen                                                                         |
| Verteidigung            | +1 RK in Rüstung (bei automatischer RK)                                                                     |
| Duellieren              | +2 Schaden mit einer Einhandwaffe; ob die andere Hand frei ist, achtet der Tisch                            |
| Kampf mit großen Waffen | 1 und 2 auf den Waffenwürfeln einmal neu, zweihändig (vielseitig: wenn der Bogen den großen Würfel würfelt) |
| Schutz                  | mit Schild: Knopf am Treffer gegen Verbündete direkt daneben; Reaktion, der Angriff bekommt Nachteil        |
| Kampf mit zwei Waffen   | Attributsbonus auch beim Schaden der zweiten Waffe                                                          |

**Waffenloser Schlag** steht bei allen am Ende der Schnellwürfe: Stärke und Übung zum Treffen, 1 + Stärke Schaden. **🎲 Wilder Angreifer** (Talent): Knopf am Waffentreffer, einmal je Zug die Waffenwürfel noch einmal werfen, das Bessere zählt. Die **Lanze** hat 2014 direkt neben dem Ziel Nachteil.

Wer zwei leichte Nahkampfwaffen trägt, hat dafür den Angriff **„… (BA)“** als Bonusaktion.

### Merkmale der Zauberwirkenden (D&D 5e)

Knöpfe stehen wie bei den Klassenmerkmalen im Bogen und im eigenen Zug. Den Vorrat zählt der gleichnamige Eintrag im Bogen (**Zauberpunkte**, **Ki**, **Göttliche Macht fokussieren**, **Arkane Erholung**, **Natürliche Erholung**); fehlt er, legt ihn der erste Einsatz oder der Stufenaufstieg an. Rasten füllen ihn auf.

- **Mönch:** „Waffenloser Schlag“ mit Kampfkunstwürfel steht bei den Schnellwürfen, dazu „… (BA)“ als Bonusaktion. Einfache Nahkampfwaffen (nicht zweihändig) und das Kurzschwert führt er ohne Rüstung und Schild mit Geschick, falls das besser ist, und mit dem Kampfkunstwürfel, falls der größer ist. Für 1 Ki und die Bonusaktion: **Schlaghagel** (nach einem Angriff; zwei Schläge auf ein oder zwei ausgewählte Ziele), **Geduldige Verteidigung** (ausweichen), **Schritt des Windes** (Spurt oder Lösen). Ab Stufe 5 steht **✊ Betäubender Schlag** am eigenen Nahkampftreffer: 1 Ki, Rettungswurf auf Konstitution oder für den ganzen nächsten Zug des Ziels betäubt.
- **☀ Untote vertreiben** (Kleriker ab 2) und **Unheilige vertreiben** (Paladin ab 3 mit Eid der Hingabe): Aktion. Alle sichtbaren Untoten (Paladin: auch Unholde) in 9 m würfeln auf Weisheit; wer scheitert, ist 1 Minute **vertrieben**, bis er Schaden nimmt. Ab Klerikerstufe 5 vergehen schwache Untote sofort (Herausforderungsgrad aus dem Monsterbogen). Vorteil gegen Vertreiben im Bogen des Untoten zählt mit.
- **💚 Leben bewahren** (Kleriker ab 2 mit Domäne des Lebens): Aktion, Göttliche Macht. 5 LP je Klerikerstufe im Protokoll auf Verbündete in 9 m verteilen, jede Figur höchstens bis zur **Hälfte** ihres Maximums; Verteilung wie bei der [Massen-Heilung](#heilung-mit-ziel).
- **👁 Göttliches Gespür** (Paladin ab 3, nur 2024): Bonusaktion, Göttliche Macht. Du liest im Protokoll, welche sichtbaren Himmlischen, Unholde und Untoten in 18 m stehen. Verborgene nennt der Server nur der SL; geweihte und entweihte Orte sagt sie an.
- **Jünger des Lebens** (Domäne des Lebens, 2014 ab 1, 2024 ab 3 und nur mit Zauberplatz): heilende Zauber rechnen 2 + Grad je Ziel dazu.
- **⚔ Geheiligte Waffe** (Paladin ab 3 mit Eid der Hingabe): Aktion, Göttliche Macht. Bei mehreren Waffen vorher eine auswählen. 1 Minute lang zählt der Charisma-Modifikator (mindestens +1) zu Angriffen mit ihr, und die Figur leuchtet 4 Felder weit, wenn sie nicht schon Licht trägt. Endet nach 10 Runden, bei 0 TP, mit dem Kampf oder der nächsten Rast.
- **Zauberpunkte** (Zauberer ab 2): **Umwandeln** macht aus einem Zauberplatz Punkte oder aus Punkten einen verbrauchten Platz (Grad 1–5 für 2, 3, 5, 6, 7 Punkte), Bonusaktion.
- **Metamagie** (ab 3): die Arten im Bogen wählen. Vor dem Zauber antippen, dann wirken; bezahlt wird erst, wenn der Zauber gewirkt ist.

| Metamagie    | Punkte   | Wirkung                                                                                         |
| ------------ | -------- | ----------------------------------------------------------------------------------------------- |
| Behutsam     | 1        | Verbündete unter den Zielen bestehen den Rettungswurf (so viele wie der CH-Modifikator)         |
| Weitreichend | 1        | doppelte Reichweite, Berührung 9 m                                                              |
| Verlängert   | 1        | doppelte Dauer ab 1 Minute                                                                      |
| Gesteigert   | 3        | das zuerst gewählte Ziel würfelt mit Nachteil                                                   |
| Beschleunigt | 2        | Bonusaktion statt Aktion                                                                        |
| Subtil       | 1        | kein Gegenzauber möglich                                                                        |
| Zwilling     | Grad (1) | zwei Ziele auswählen, der Zauber trifft beide                                                   |
| Verstärkt    | 1        | Knopf am Schaden im Protokoll: niedrige Würfel neu, auch echte, solange er nicht angewendet ist |

- **Arkane Erholung** (Magier) und **Natürliche Erholung** (Druide ab 2 mit Zirkel des Landes): im Bogen außerhalb des Kampfs verbrauchte Plätze antippen und **Zurückholen**, zusammen höchstens halb so viele Grade wie die Magier- bzw. Druidenstufe (aufgerundet).

### Klassenmerkmale im Regelstand 2024

Gilt nur, wenn das Abenteuer nach [2024](Spielleitung.md#regelstand-2014-oder-2024) läuft. Alles andere bleibt wie oben.

**Waffenbeherrschung** (Barbar, Kämpfer, Paladin, Schurke, Waldläufer): Im Bogen unter **Klassenmerkmale** die beherrschten Waffenarten wählen; freie Plätze füllen die Waffen im Inventar. Die Art erkennt der Tisch am Namen („Langschwert +1“, „Mondklinge (Langschwert)“), die Eigenschaft steht neben der Waffe.

| Eigenschaft  | Wirkung                                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| Auslaugen    | von selbst: nächster Angriff des Ziels mit Nachteil (💧 in der Zugleiste)                                 |
| Plagen       | von selbst: eigener nächster Angriff gegen das Ziel mit Vorteil (👁)                                       |
| Verlangsamen | von selbst: −3 m Bewegung bis zum eigenen nächsten Zug (🐌)                                               |
| Streifen     | von selbst: Fehlschlag macht Schaden in Höhe des Modifikators; die SL wendet ihn an                       |
| Einkerben    | „… (BA)“ nach der Angriffsaktion kostet keine Bonusaktion                                                 |
| Umstoßen     | Knopf am Treffer: Rettungswurf auf Konstitution, sonst liegend                                            |
| Stoßen       | Knopf am Treffer: 3 m weg, höchstens große Ziele; Wände halten auf, Gruben und Fallen wirken              |
| Spalten      | Knopf am Treffer, einmal je Zug: zweite Figur direkt daneben als Ziel auswählen, Schaden ohne Modifikator |

- **Zweite Waffe:** ein Zusatzangriff je Zug.
- **Kampfrausch:** hält bis zum Ende des nächsten Zugs, höchstens 10 Minuten. Es verlängern ein Angriff im eigenen Zug, Packen oder Stoßen oder die Bonusaktion **Rausch halten**; erlittener Schaden nicht mehr. Der Schadensbonus zählt für jeden Angriff mit Stärke.
- **Tollkühn** gilt bis zum eigenen nächsten Zug, auch für Gelegenheitsangriffe. **Brutaler Hieb** (ab 9): nach Tollkühn **Kraftvoller Hieb** oder **Schenkelhieb** antippen; der nächste Angriff verzichtet auf den Vorteil und macht dafür Zusatzschaden und die Wirkung. Ab 13 kommen **Taumelhieb** (🥴 nächster Rettungswurf mit Nachteil, 🫥 keine Gelegenheitsangriffe) und **Trümmerhieb** (🔨 +5 auf den nächsten Angriff eines anderen) dazu, ab 17 gehen zwei Wirkungen auf einmal.
- **Göttliches Niederstrecken:** Zauber mit Bonusaktion, zählt als Zauberplatz des Zugs, nicht im Kampfrausch, Würfel ohne Obergrenze. Einmal je langer Rast **ohne Platz**. **Handauflegen** ist eine Bonusaktion.
- **Raffinierter Schlag** (Schurke ab 5): neben dem Hinterhältigen Angriff Wirkungen ankreuzen, jede kostet Würfel; ab 14 auch **Irritieren**.
- **Mönch:** größere Kampfkunstwürfel; Schlaghagel auch ohne Angriff, ab 10 drei Schläge. Lösen und Spurt als Bonusaktion ohne Punkt. **Betäubender Schlag** einmal je Zug, betäubt bis zum eigenen nächsten Zug; besteht das Ziel, ist es erschüttert (💫: halbe Bewegung, nächster Angriff mit Vorteil).
- **Zauberer:** Plätze in Punkte ohne Aktion. Behutsam erspart auch den halben Schaden, Gesteigert kostet 2, Beschleunigt verträgt sich nicht mit einem Zauberplatz im selben Zug, Zwilling (1 Punkt) gibt Zaubern, die mit höherem Platz mehr Ziele treffen, ein Ziel mehr. Dazu **Verwandelt** (1 Punkt: Säure, Kälte, Feuer, Blitz, Gift oder Schall in eine andere dieser Arten) und **Zielsuchend** (1 Punkt: 🎯 am verfehlten Zauberangriff wirft den W20 neu).
- **Taktischer Meister** (Kämpfer ab 9): 🔁-Knöpfe am Treffer tauschen die Eigenschaft der Waffe gegen Stoßen, Auslaugen oder Verlangsamen, solange die eigene noch nicht genutzt ist.
- **Kleriker:** **✨ Göttlicher Funke** (ab 2): eine andere Figur in 9 m auswählen und heilen oder zur Rettung auf Konstitution zwingen. **Untote vertreiben** macht ab Stufe 5 dazu gleißenden Schaden, der das Vertreiben nicht beendet; sofort zerstört wird niemand mehr.
- **😱 Feinde einschüchtern** (Paladin ab 9): bis zu CH-Modifikator Figuren in 18 m auswählen. Wer die Rettung auf Weisheit nicht schafft, ist 1 Minute verängstigt und irritiert, bis er Schaden nimmt.
- **Irritiert** (😵): im eigenen Zug nur eines von dreien, bewegen, Aktion oder Bonusaktion.
- **⇅ Tauschen** (Talent „Wachsam“ in den Merkmalen): in der Kampfliste nach dem eigenen Wurf und vor **Kampf starten** die Initiative mit einem Verbündeten tauschen, der einverstanden ist.

**Lahmlegen** endet von selbst, sobald das Ziel anderen Schaden nimmt als den des Treffers.

### Was der Tisch bei Zaubermerkmalen nicht prüft

Darauf achtet der Tisch: nur ein Zaubertrick neben einem beschleunigten Zauber, Plätze über das Höchste hinaus, ob der Paladin die geheiligte Waffe noch in der Hand hält.

## Todesrettungswürfe (D&D 5e)

Gilt für **Spielercharaktere** mit D&D-Bogen (Felder „Todesrettung Erfolge/Misserfolge“ im Abschnitt Kampf).

- Fällt die Figur über Schaden (LP-Kasten, Knöpfe unter dem Wurf) auf **0 TP**, wird sie **bewusstlos** und die Zähler starten bei 0.
- Im Protokoll (Sprecher = der Charakter) und im Kampf-Reiter erscheint **☠ Todesrettungswurf** samt Stand „✓ / ✗“. Der Server würfelt W20: ab **10** Erfolg, darunter Misserfolg, **natürliche 1** = zwei Misserfolge, **natürliche 20** = wieder wach mit 1 TP.
- **Drei Erfolge** = stabil (bleibt bewusstlos, kein Wurf mehr). **Drei Misserfolge** = Zustand **tot**.
- **Schaden bei 0 TP** = ein Misserfolg (eine stabile Figur ringt dann wieder mit dem Tod). **Heilung** über 0 weckt die Figur und setzt beide Zähler zurück.
- **Massiver Schaden:** Bleibt nach 0 TP noch Schaden in Höhe des TP-Maximums übrig, ist die Figur sofort **tot**. Tote bleiben tot, auch nach Heilung (Zustand von Hand abnehmen).
- NSC-Bögen haben keine Todesrettungswürfe: Wann Monster sterben, entscheidet die SL.

## Erste Hilfe

Am Verletzten im Reiter **Gruppe** (🩹) wählt man, wer hilft und womit. Für Sterbende steht derselbe Knopf auch im Protokoll und im Kampf-Reiter. Spieler helfen mit eigenen Charakteren, nur Spielercharakteren und nur direkt daneben (sofern beide eine Figur auf der Karte haben). Die SL behandelt jeden: Figur auswählen, dann im Protokoll. Was Figuren der SL betrifft, liest nur sie.

| System          | Hilfe            | Wirkung                                                                                                                                                         |
| --------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D&D 5e          | Stabilisieren    | Heilkunde gegen SG 10: stabil, bleibt bewusstlos                                                                                                                |
| D&D 5e          | Heilerausrüstung | Stabil ohne Probe, kostet eine Anwendung des Gegenstands                                                                                                        |
| Call of Cthulhu | Erste Hilfe      | Sterbende: überlebt vorerst, bleibt bei 0 TP bewusstlos und braucht binnen einer Stunde Medizin (die Zeit behält die SL im Blick). Sonst +1 TP, einmal je Wunde |
| Call of Cthulhu | Medizin          | +1W3 TP, einmal je Wunde, nicht im Kampf; Sterbende brauchen vorher Erste Hilfe                                                                                 |
| Delta Green     | Erste Hilfe      | +1W4 TP, einmal je Wunde                                                                                                                                        |
| Delta Green     | Medizin          | +1W4 TP, einmal je sieben Tage Spielzeit, nicht im Kampf                                                                                                        |

In Delta Green heilt ein kritischer Erfolg doppelt, ein Patzer kostet 1W4 TP. Bei 0 TP entscheidet die SL: Nimmt sie den Zustand **tot** ab, kann Erste Hilfe noch retten. Neuer Schaden zählt als neue Wunde und bringt Versorgte bei 0 TP wieder ins Sterben. Forcieren, Glück und Inspiration gelten auch hier.

## Sterbeuhr (Shadowdark)

Gilt für **Spielercharaktere** mit Shadowdark-Bogen; setzt die SL den Zustand **im Sterben** von Hand, auch für NSC (Würfe dann nur für die SL sichtbar).

- Bei **0 TP** ist die Figur **bewusstlos** und **im Sterben**. Am Ende ihres nächsten Zugs würfelt der Server die Uhr: `1W4` + KO-Modifikator, mindestens 1 Runde.
- An jedem weiteren Zugende läuft eine Runde ab, dazu fällt ein `W20`: **natürliche 20** = wieder wach mit 1 TP. Bei 0 Runden ist sie **tot**.
- **Außerhalb des Kampfs** treibt der Knopf **Sterbeuhr würfeln** bzw. **Eine Runde vergeht** (Protokoll, Sprecher = der Charakter) die Uhr weiter.
- **Schaden im Liegen** kostet eine Runde; eine stabile Figur stirbt wieder. **Heilung** über 0 weckt sie sofort, auch von Hand an Figur oder Bogen eingetragen.
- **Stabilisieren:** Wer direkt daneben steht, sieht **„Name“ stabilisieren** im Protokoll und im Kampf-Reiter: Intelligenz gegen **SG 15**. Gelingt es, steht die Uhr still, die Figur bleibt bewusstlos. Eine Glücksmarke hilft beim misslungenen Versuch. Ohne Figur auf der Karte entfällt die Prüfung des Abstands.

## Konzentration (Shadowdark)

Zauber mit **◎** halten nur, solange die Zauberprobe gelingt (Attribut + Bonus gegen **SG 10 + Stufe**).

- **Zu Beginn jedes eigenen Zugs** im Kampf würfelt der Server die Probe von selbst, ebenso **bei Schaden**.
- **Misslungen:** Der Zauber endet samt seinen Wirkungen, ist aber nicht verloren und lässt sich neu wirken. Eine Glücksmarke hilft bis zum nächsten eigenen Zug.
- **Freiwillig beenden:** Zustand **konzentriert** abnehmen. Außerhalb des Kampfs würfelt niemand je Runde.
- Proben versteckter NSC und verdeckt gewirkter NSC-Zauber sieht nur die SL.

## Schadensarten und Resistenzen (D&D 5e)

- **Schadensart** (Hieb, Stich, Wucht, Feuer, Gift …) hängt am Schaden: Waffen und Zauber aus dem Kompendium bringen sie mit, Monsterangriffe lesen sie aus dem Text („5 (1W6+2) Hieb“). Im Bogen steht sie als Auswahl neben dem Würfelausdruck (Gegenstände, Zauber, Schnellwürfe ohne W20).
- **Abwehr** im D&D-Bogen, Abschnitt Kampf: **Resistenzen**, **Immunitäten**, **Verwundbarkeiten**, je als Text mit Komma („Feuer, Gift“; Englisch geht auch). SRD-Monster bringen ihre Werte mit (Skelett: verwundbar gegen Wucht, immun gegen Gift), im Monster-Editor sind drei Felder dafür.
- **Anwenden:** Knöpfe unter Angriff/Zauber schicken den Schaden samt Art; der Server rechnet je Ziel **resistent = halb (abgerundet)**, **immun = 0**, **verwundbar = doppelt**. Immunität schlägt alles, Resistenz und Verwundbarkeit zugleich heben sich auf. Erst danach greifen temporäre TP; Konzentrations- und Todesrettung zählen den tatsächlichen Schaden.
- Im **LP-Kasten** einer gewählten Figur lässt sich die Art vor **Schaden** ebenfalls wählen.
- **Protokoll:** Art steht beim Schaden („Schaden 1W6+2 (Hieb)“). Die SL sieht hinter jedem Ziel **🛡 resistent → 3** bzw. **⚠ verwundbar → 14**; Spieler sehen die Abwehr nicht (wie die RK).
- Wight-Resistenz gegen Hieb/Stich/Wucht gilt im SRD nur für nichtmagische Waffen: Bei magischen Waffen Feld anpassen oder Schaden ohne Art anwenden.

## Zauber mit Rettungswurf

1. **Fläche zeichnen:** Werkzeug **Kegel** oder **Explosion** in der Kartenleiste. Alle Figuren in der Fläche sind danach ausgewählt (oder Ziele per Umschalt+Klick wählen).
2. **Wirken:** im Bogen beim Zauber (D&D 5e, Zeile 🛡 mit SG) auf **Wirken**, oder ein mit 🛡 markierter Schnellwurf im Protokoll bzw. in der **Monster-Zug-Box** (z. B. Feuerball des Magiers, Feuerodem des Drachen). Der Server würfelt den **Schaden einmal** für alle.
3. **Rettungswürfe:** Im Protokoll steht jedes Ziel mit **offen**. Spieler würfeln für ihre eigenen Figuren (**🎲 Rettungswurf**), die SL für alle, gesammelt per **NSC würfeln**. Gewürfelt wird W20 + Rettungswurfbonus des verknüpften Bogens (Feld „Rettungswurf …“, sonst Attributsmodifikator) gegen den **SG**: **gerettet** oder **misslungen**.
4. **Schaden:** Hinter jedem Ziel steht sein Schaden (misslungen = voll, gerettet = halb bzw. keiner). Die SL wendet ihn per **−Betrag** je Ziel oder **Schaden anwenden** für alle an.

Spieler sehen den SG und ihre eigenen Würfe; Würfe der SL nur als Ergebnis. Verborgene Ziele erscheinen bei Spielern nicht.

### Zustände aus Zaubern

- Zauber und Fähigkeiten mit „Rettung oder Zustand“ (z. B. **Person festhalten**, **Monster festhalten**, **Blindheit/Taubheit**, **Verstricken**, **Hypnotisches Muster**) setzen bei **misslungener** Rettung den Zustand automatisch an der Figur (und am verknüpften Bogen). Im Protokoll steht dazu z. B. „bei Misserfolg: ‖ gelähmt · 10 Rd. · Wiederholung am Zugende“.
- **Im Kampf** erscheint der Zustand als Effekt mit Rundendauer am Eintrag der Initiative-Leiste (🛡 SG bei Wiederholung). 1 Minute = 10 Runden.
- **Am Ende ihres Zugs** würfelt der Server für betroffene Figuren die Rettung neu (Meldung im Protokoll). Erfolg beendet Effekt und Zustand.
- **Ablauf** der Dauer, **✕** am Effekt (SL), Entfernen aus der Leiste oder **Kampfende** nimmt den Zustand wieder ab. Ohne Dauer (z. B. liegend) oder außerhalb eines Kampfs bleibt der Zustand, bis die SL ihn entfernt.
- Im **D&D-Bogen** lässt sich je Zauber einstellen: Zustand bei Misserfolg, Runden, Wiederholung am Zugende. Aus dem Kompendium kommt das schon mit; eigene Einträge erkennen „… oder 1 Minute gelähmt; Wiederholung am Zugende“ bzw. „… or paralyzed for 1 minute; repeats the save at the end of each turn“.

### Schlaf, Wachrütteln und Genesung

- **Ende bei Schaden:** Schlaf, Hypnotisches Muster, Schlafodem und alles, was der Regeltext „bis es Schaden erleidet“ nennt, endet beim ersten Schaden, im Kampf wie außerhalb. Der Schaden desselben Zaubers zählt nicht. Wer dabei auf 0 LP fällt, bleibt bewusstlos.
- **👋 Wachrütteln:** Aktion einer Figur **direkt daneben**. Ziel auswählen, dann der Knopf bei den Standardaktionen, oder Rechtsklick bzw. langes Drücken auf die Figur. Die SL darf auch ohne Abstand.
- Im **D&D-Bogen** stehen dafür je Zauber zwei Haken neben der Wiederholung. Ältere Einträge lernen beides aus ihrer Kurzinfo.
- **Schlaf 2014** hat keinen Rettungswurf: Figuren im Umkreis auswählen, **Schlaf** würfeln. Der Wurf ist ein Vorrat und schläfert die Schwächsten zuerst ein. Untote, gegen Bezauberung Immune und Elfen bleiben wach, ebenso Figuren ohne eingetragene LP. Gelingt danach ein Gegenzauber, wachen alle wieder auf.
- **Schlaf 2024:** Der erste Misserfolg macht kampfunfähig (nur als Effekt in der Leiste), der zweite am Ende des nächsten Zugs bewusstlos. Ohne laufenden Kampf fallen beide Würfe gleich nacheinander. Wer nicht schläft (Elfen, gegen Erschöpfung Immune), besteht von selbst.
- Wer einschläft, verliert die **eigene Konzentration**.
- **🩹 Schwache und Vollständige Genesung:** Figur auswählen (ohne Auswahl die eigene); im Bogen erscheint je Zustand, den der Zauber beendet, ein Knopf: blind, gelähmt, vergiftet bzw. bezaubert oder eine Stufe Erschöpfung.
- **Heilung** und **Massen-Heilung** nehmen beim Anwenden „blind“ mit, 2024 auch „vergiftet“. **↶ Zurücknehmen** bringt beides zurück.
- Von Hand bleiben: taub, versteinert, Krankheiten und Flüche, außerdem Zauber, die bei Schaden nur einen **neuen Rettungswurf** erlauben (Person beherrschen).

### Konzentration

- Zauber mit **Konzentration** (D&D 5e) tragen im Bogen ein blaues **◎** neben Grad und +/Grad; Kompendium-Zauber bringen es mit (Person festhalten, Segen, Verstricken, Fliegen, Verwandlung …), eigene Einträge, wenn die Kurzinfo „Konzentration“ nennt. Ein Klick auf ◎ schaltet es um. Knöpfe solcher Zauber zeigen ◎.
- **Wirken** gibt dem Wirkenden den Zustand **konzentriert** (dezenter blauer Kranz an der Figur). Ein **neuer Konzentrationszauber** beendet den alten: Zustände, die er bei misslungener Rettung gesetzt hat (z. B. gelähmt), fallen samt Kampfeffekt weg. Das Protokoll meldet es.
- **Schaden** an einer konzentrierten Figur (LP-Kasten, LP im Figuren-Formular oder im Bogen) würfelt der Server sofort: KO-Rettung (W20 + Rettungswurfbonus des Bogens) gegen **SG 10 oder halben Schaden**, je nachdem was höher ist. Misslungen = Konzentration und Zauberwirkungen enden. **0 LP** beendet sie ohne Wurf.
- Den Zustand **konzentriert** von Hand abnehmen beendet den Zauber ebenfalls (ohne Meldung). Von Hand gesetzt, verlangt er bei Schaden ebenso den Wurf.
- Verdeckt gewirkte Zauber bleiben geheim: Endmeldungen sieht dann nur die SL; Würfe für NSC-Figuren, die Spieler nicht sehen, auch.

### Zauber mit Dauerwirkung (Segnen, Hast …)

Diese D&D-5e-Zauber rechnet der Server selbst ein. Alle sind Konzentrationszauber: endet die Konzentration (Schaden, 0 LP, neuer Konzentrationszauber, „konzentriert“ abgenommen), endet die Wirkung.

| Zauber                          | Wirkung                                                                                                          | Ziele                  | Dauer   |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------- | ------- |
| ✨ Segnen                       | +1W4 auf Angriffe und Rettungswürfe (auch Konzentration)                                                         | 3 (+1 je höherem Grad) | 10 Rd.  |
| 🥀 Verderben                    | −1W4 auf Angriffe und Rettungswürfe; nur bei misslungener CH-Rettung                                             | 3 (+1 je Grad)         | 10 Rd.  |
| ⚡ Hast                         | RK +2, Bewegung ×2, Vorteil auf GE-Rettung, eine Zusatzaktion je Zug                                             | 1                      | 10 Rd.  |
| 🔰 Schild des Glaubens          | RK +2 (Bonusaktion)                                                                                              | 1                      | 100 Rd. |
| 🐌 Verlangsamen                 | RK −2, halbe Bewegung, GE-Rettung −2, keine Reaktion, Aktion _oder_ Bonusaktion; nur bei misslungener WE-Rettung | 6                      | 10 Rd.  |
| 🎯 Mal des Jägers / 🔮 Verhexen | +1W6 Schaden bei Treffern des Wirkers gegen das Ziel (Bonusaktion)                                               | 1                      | 600 Rd. |

- **Wirken:** Figuren auswählen (die eigene darf dabei sein), im Bogen beim Zauber **Wirken 🎯** drücken. Der Zauber wird am Namen erkannt (deutsch oder englisch, auch „Segnen (Grad 2)“). Verderben und Verlangsamen laufen über den normalen [Rettungswurf](#zauber-mit-rettungswurf): wer scheitert, bekommt die Wirkung.
- **Anzeige:** kleines Symbol am Token, in der Initiative-Leiste mit Restrunden (✨7). Die Runden zählen zu **Beginn des Wirker-Zugs** herunter; bei 0 endet der Zauber mit Protokollmeldung. Außerhalb des Kampfs zählt nichts herunter; **Kampfende** beendet 1-Minuten-Zauber (Segnen, Hast, Verderben, Verlangsamen).
- **Würfe:** ±1W4 steht sichtbar im Wurf (`W20+5+1W4`); Rettungswürfe vom Server und Bogen-Würfe (Angriff/Rettung) bekommen ihn automatisch.
- **Sichtbarkeit:** Spieler sehen offene Wirkungen an allen sichtbaren Figuren, aber nie den Wirker. Verdeckt gewirkte Zauber sieht nur die SL.
- Vereinfachungen: Hast-Zusatzaktion ohne Auswahlbeschränkung, keine Lethargie danach; Verlangsamen ohne Wiederholungswurf (SL beendet per Konzentration); Mal des Jägers/Verhexen addieren den Schaden zum Waffenschaden und springen nicht auf ein neues Ziel.

### Zaubereffekte

Trifft ein Angriff mit Schadensart oder misslingt ein Rettungswurf gegen Schaden, zeigt die Karte unter einer Sekunde lang einen passenden Effekt auf der Figur: Funken bei Feuer, Splitter bei Kälte, ein Blitz, Blasen bei Säure und Gift, Druckwellen bei Schall und so weiter. Heilung zeigt grüne Kreuze, eine frisch gewirkte Fläche oder Aura leuchtet in ihrer Form auf. Wucht-, Hieb- und Stichschaden bleiben ohne Effekt.

Spieler sehen Effekte nur auf Figuren und Flächen, die sie ohnehin sehen. Abschalten (pro Gerät): **Würfel & Effekte → Zaubereffekte**; „Weniger Bewegung“ schaltet sie immer ab.

### Auren und bleibende Zauberflächen

Eine **Fläche** bleibt auf der Karte liegen, eine **Aura** ist ein Ring um die Figur des Wirkers und wandert mit. Im Bogen beim Zauber **Bleibende Fläche / Aura** aufklappen. Bekannte Zauber sind voreingestellt (Name deutsch oder englisch):

| Zauber            | Art    | Größe     | Trifft     | Wirkung                                                                                | Dauer      |
| ----------------- | ------ | --------- | ---------- | -------------------------------------------------------------------------------------- | ---------- |
| Geistige Wächter  | Aura   | 3 Felder  | Gegner     | WE-Rettung, 3W8 gleißend; schwieriges Gelände                                          | 100 Rd.    |
| Wolke des Todes   | Fläche | 4 Felder  | alle       | KO-Rettung, 5W8 Gift; wandert 2 Felder je Runde; Sichtsperre                           | 100 Rd.    |
| Netz              | Würfel | 4 Felder  | alle       | GE-Rettung oder festgesetzt; schwieriges Gelände                                       | 600 Rd.    |
| Mondstrahl        | Fläche | 1 Feld    | alle       | KO-Rettung, 2W10 gleißend; per Aktion bis 12 Felder versetzen                          | 10 Rd.     |
| Feuerwand         | Linie  | 12 Felder | alle       | GE-Rettung, 5W8 Feuer; Auslöser Zugende; Hitzeseite, Sichtsperre                       | 10 Rd.     |
| Nebelwolke        | Fläche | 4 Felder  | alle       | nur Sichtsperre; je höherem Grad 4 Felder mehr                                         | 600 Rd.    |
| Stinkende Wolke   | Fläche | 4 Felder  | alle       | KO-Rettung (bei Fehlschlag verliert man die Aktion, das regelt die Runde); Sichtsperre | 10 Rd.     |
| Schneesturm       | Fläche | 8 Felder  | alle       | GE-Rettung oder liegend; schwieriges Gelände, Sichtsperre                              | 10 Rd.     |
| Flammende Wolke   | Fläche | 4 Felder  | alle       | GE-Rettung, 10W8 Feuer; Auslöser Zugende; wandert 2 Felder je Runde; Sichtsperre       | 10 Rd.     |
| Windstoß          | Linie  | 12 Felder | alle       | ST-Rettung (den Stoß regelt die Runde); löst Wolken auf                                | 10 Rd.     |
| Windwand          | Linie  | 10 Felder | alle       | löst Wolken auf; Schaden beim Erscheinen über den normalen Rettungswurf                | 10 Rd.     |
| Klingenbarriere   | Linie  | 20 Felder | alle       | GE-Rettung, 6W10 Hieb; schwieriges Gelände                                             | 100 Rd.    |
| Aura des Schutzes | Aura   | 2 Felder  | Verbündete | CH-Modifikator (mind. +1) auf Rettungswürfe                                            | unbegrenzt |

- **Formen:** Kreis (Radius), Kegel (Länge, am Ende so breit wie lang), Linie/Wand (Länge und Breite), Ringwand (Radius außen und Dicke, das Innere bleibt frei; Feuerwand 2, Klingenbarriere 6 Felder) und Würfel (Kante). Eckige Formen treffen je Feld: Eine Figur steht darin, wenn die Mitte eines ihrer Felder darin liegt. Auren sind immer Kreise.
- **Setzen:** **Auf Karte setzen** drücken, dann auf die Mitte klicken (Esc bricht ab). Kegel und Linie: vom Anfang in die Richtung ziehen oder Anfang und Richtung nacheinander anklicken. Linie, Ring und Würfel rasten am Raster ein. **Würfel drehen:** Mitte drücken und ziehen, er dreht sich in 15°-Schritten. **Aura an** legt den Ring sofort um die eigene Figur. Jede andere Fähigkeit mit Rettungswurf lässt sich ebenso als Fläche oder Aura wirken; Form, Größe, Betroffene und Runden sind einstellbar.
- **Wirkung:** Beginnt eine betroffene Figur ihren Zug darin oder betritt sie die Fläche (auch im Vorbeigehen), kommt ein Rettungswurf ins Protokoll, je Fläche und Zug höchstens einmal. NSC würfeln sofort, Spieler selbst. Den Schaden zieht der Server danach ab („✓ abgezogen“). Beim Wirken und wenn eine Aura über jemanden hinwegzieht, passiert noch nichts, erst zu dessen Zugbeginn.
- **Auslöser:** je Fläche **Zugbeginn** oder **Zugende** (Feuerwand). Betreten zählt bei beiden; auch am Zugende gilt höchstens ein Treffer je Fläche und Zug.
- **Hitzeseite:** Linie und Ring können auf einer Seite 2 Felder weit mittreffen (Feuerwand; links oder rechts der gezogenen Richtung, beim Ring außen oder innen). Der blasse Streifen zeigt sie schon beim Setzen. Dort zählt nur der Auslöser, nicht das Betreten; Mauern halten die Hitze auf.
- **Sichtsperre:** Nebelwolke, Feuerwand und alle Flächen mit diesem Haken sind undurchsichtig: Spieler sehen keine fremden Figuren darin oder dahinter, Angriffe hinein, heraus und hindurch gelten als ungesehen. Blindsicht und Erschütterungssinn helfen, Dunkelsicht und Wahre Sicht nicht. Wer hoch genug darüber fliegt, sieht hinweg. Die Karte selbst und das Licht der Umgebung bleiben, nur das Licht verborgener Figuren fehlt. Verdeckt gewirkte Flächen sperren die Sicht nicht.
- **Wände halten Wolken auf:** Kreis, Würfel und Kegel reichen von ihrem Ausgangspunkt nur bis zur nächsten Wand, geschlossenen Tür oder zum geschlossenen Fenster; geht die Tür auf, strömt die Wolke hindurch. Wände, die niedriger als die Fläche sind, halten sie nicht auf. Wandernde Flächen bleiben vor der Wand stehen. Spieler sehen die Fläche nur an Wänden enden, die sie kennen. Auren und Zauberwände begrenzt nichts.
- **Versetzen:** Mondstrahl und Flächen mit „per Aktion versetzen“ bekommen im Bogen den Knopf **Versetzen**: neue Stelle anklicken, die Vorschau ist rot, wenn es zu weit ist (gemessen wie mit dem Lineal). Geht im Kampf nur im eigenen Zug und kostet die Aktion (D&D 5e); wer nicht mitkämpft, versetzt währenddessen nichts. Die SL versetzt jede Fläche beliebig weit.
- **Wandern:** Wolke des Todes zieht zu Beginn des Wirker-Zugs von seiner Figur weg. Ohne Figur des Wirkers auf der Karte bleibt sie liegen; teilen sich mehrere NSC einen Bogen, zählt die erste kämpfende Figur.
- Wen eine versetzte oder wandernde Fläche überstreicht, trifft sie erst an dessen Zugbeginn bzw. Zugende. Im Regelstand 2024 trifft eine **versetzte** Fläche (Mondstrahl, Geisterrudel) im Kampf sofort, wen sie erreicht, höchstens einmal je Zug.
- **Geisterrudel** (Tiere beschwören, nur [Regelstand 2024](Spielleitung.md#regelstand-2014-oder-2024)): Fläche mit 3 Feldern Radius, GE-Rettung oder 3W10 Hieb (je höherem Grad 1W10 mehr) beim Betreten und am Zugende. **Versetzen** kostet keine Aktion, geht aber nur einmal je Zug und bis 6 Felder. Den Vorteil auf ST-Rettungen neben dem Rudel gebt ihr von Hand.
- **Ende:** mit der Konzentration, nach Ablauf der Runden (zählen zu Beginn des Wirker-Zugs), per **Beenden** im Bogen oder mit dem Radierer (Spieler nur eigene). Das Ende der Konzentration nimmt auch Zustände des Zaubers weg. Kampfende beendet Flächen mit höchstens 10 Restrunden.
- **Höhe:** Flächen und Auren wirken als Kugel (Flächen ab dem Boden, Auren um ihren Träger), Linien und Ringe 4 Felder hoch, Würfel so hoch wie ihre Kante, Kegel halb so hoch wie lang. Wer hoch genug darüber fliegt, bleibt verschont; Steigen oder Sinken hinein löst sie aus.
- **Sichtbarkeit:** Spieler sehen Ring und Namen, keine Werte. **Verdeckt** (nur SL) zeigt sie nur der SL. Auren verdeckter Figuren und fremde Flächen ganz im Nebel sehen Spieler nicht. Spieler wirken nur Fähigkeiten, die in ihrem Bogen stehen; den SG liest der Server dort ab. Export/Import nimmt laufende Flächen nicht mit.
- **Wolken ziehen um Ecken:** Nebelwolke, Wolke des Todes, Stinkende und Flammende Wolke strömen durch offene Türen und um Wandenden, so weit der Weg um die Ecke nicht länger ist als ihr Radius. Für andere Flächen im Bogen **Wolke** wählen.
- **Wind löst Wolken auf:** Berührt ein Windstoß, eine Windwand oder eine eigene Fläche mit **Wind** eine Wolke, endet sie sofort samt Konzentration. Mauern halten den Wind auf (außer Ringen). Spieler wirken Wind nur mit Windstoß oder Windwand in deren Form und Größe. Die SL löst alle Wolken der Szene mit Rechtsklick bzw. langem Druck auf eine freie Stelle der Karte → **Wind: Wolken auflösen** auf. Trifft Wind eine Wolke der SL, steht das nur in ihrem Protokoll.
- Vereinfachungen: Liegt die Mitte genau auf einer Wand, wirkt die Fläche auf beiden Seiten. Wind löst Wolken sofort und ganz auf; Stoß und gebremste Bewegung beim Windstoß regelt die Runde.

### Beschwörungen (Vertrauter, Tiere, Spirituelle Waffe)

Beschwörungszauber setzen beim Wirken Figuren neben die Figur des Wirkers (aktive Szene). Sie gehören dem Spieler: er zieht sie, würfelt mit ihren Bögen und gibt ihren Zug weiter.

| Zauber               | Gestalten (Kompendium)                                                                      | Initiative                              | Dauer                               |
| -------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------- |
| 🦉 Vertrauten finden | Eule, Katze, Rabe, Fledermaus                                                               | eigene                                  | bis entlassen oder 0 TP             |
| 🐺 Tiere beschwören  | Wolf, Panther, Wildschwein, Riesenratte, Schwarzbär, Schreckenswolf, Braunbär, Riesenspinne | eigene, ein Gruppenwurf                 | 1 Stunde, Konzentration; 0 TP = weg |
| 🗡️ Spirituelle Waffe | erzeugte Figur ohne Bogen (Angriff über den Zauber im Bogen)                                | wie der Wirker, steht direkt hinter ihm | 1 Minute (endet auch mit dem Kampf) |

- **Wirken:** im Bogen beim Zauber Gestalt wählen, **Beschwören** drücken (verbraucht Aktion bzw. Bonusaktion und Zauberplatz). Erkennung am Namen, deutsch oder englisch.
- **Nur im Regelstand 2024**, Werte aus dem bezahlten Platz und dem Bogen des Wirkers (Zauberangriff, Zauber-SG, Zaubermodifikator); „Tiere beschwören“ ist dort eine [Fläche](#auren-und-bleibende-zauberflächen):

| Zauber                 | Gestalten                                    | Initiative     | Dauer                                                        |
| ---------------------- | -------------------------------------------- | -------------- | ------------------------------------------------------------ |
| 🐎 Reittier finden     | celestisch, Fee, Unhold; ab Grad 4 fliegt es | wie der Wirker | bis entlassen, 0 TP oder zum Tod des Wirkers                 |
| 🕷️ Rieseninsekt        | Tausendfüßler, Spinne, Wespe                 | wie der Wirker | 10 Minuten, Konzentration                                    |
| 🐉 Drachen herbeirufen | Säure, Kälte, Feuer, Blitz, Gift             | wie der Wirker | 1 Stunde, Konzentration; Wirker resistent gegen dieselbe Art |
| 🪑 Gegenstände beleben | bis mittelgroß, groß, riesig                 | wie der Wirker | 1 Minute, Konzentration                                      |

- Belebte Gegenstände: so viele wie der Zaubermodifikator, große zählen doppelt, riesige dreifach; je Wirken eine Größe. Von Hand: Lebensbindung, Heilende Berührung und Feenschritt des Reittiers, Bewegung 0 durch den Netzbolzen der Spinne.
- **Anzahl** bei Tiere beschwören (2014) nach HG: acht (≤ 1/4), vier (1/2), zwei (1), eins (2); Platz Grad 5 doppelt, Grad 7 dreifach, Grad 9 vierfach.
- **Kampf:** läuft ein Kampf, stoßen die Beschworenen sofort dazu. Ihre Runden zählen zu Beginn des Wirker-Zugs herunter.
- **Ende:** Dauer abgelaufen, Konzentration endet, 0 TP oder **Entlassen ✕** im Bogen (SL: Figur löschen). Figur, erzeugter Bogen und Kampfeintrag verschwinden mit Protokollmeldung. Neu gewirkter Vertrauter bzw. neue Waffe ersetzt den alten.
- **Sichtbarkeit:** Spieler sehen die Figuren wie andere Spielerfiguren, aber nie, wer sie beschworen hat. Die SL darf mit jedem Monster beschwören, Spieler nur die Gestalten der Liste.
- Vereinfachungen: Gestalten der Tiere stehen fest (keine Wahl der SL bei der Art), Vertraute können technisch angreifen (Regel: nur Helfen), Telepathie/Sinne teilen ohne Technik.

### Angriffe mit Zusatzwirkung

- Manche Angriffe wirken bei **Treffer** zusätzlich: **Ghul-Klauen** lähmen (KO-Rettung SG 10, 1 Minute, Wiederholung am Zugende), der **Wolfsbiss** wirft um (ST-Rettung SG 11 oder liegend), der **Biss der Riesenspinne** vergiftet (KO-Rettung SG 11, sonst 2W8 Gift, halb bei Erfolg). Solche Schnellwürfe tragen ein **✦**; der Hinweis am Knopf nennt Rettung, SG und Folge.
- Trifft der Angriff (oder hat das Ziel keine RK), erscheint im Protokoll direkt darunter eine **Rettungswurf-Zeile** wie bei Zaubern, nur für die getroffenen Ziele. Greift die SL an, **würfelt der Server NSC und Monster sofort**; Spieler würfeln für ihre eigenen Figuren per **🎲 Rettungswurf**. Greift ein Spieler einen NSC an, würfelt die SL dessen Rettung per **NSC würfeln**.
- Misserfolg setzt den Zustand wie bei [Zuständen aus Zaubern](#zustände-aus-zaubern) (im Kampf mit Dauer und Wiederholung am Zugende); Zusatzschaden wird per Klick angewendet (voll/halb).
- Verdeckte Angriffe bleiben verdeckt, auch ihre Zusatzwirkung. Ein Fehlwurf löst nichts aus.
- Einstellen im Bogen: bei **Waffen** im Inventar und bei **Schnellwürfen mit W20** (Monster) die Zeile **✦**: Rettungswurf-Attribut, **SG**, optional **Zusatzschaden** (z. B. `2W8`, halb bei Erfolg) und **Zustand** mit Runden und Wiederholung. Monster aus dem Kompendium bringen das mit; eigene Einträge erkennen „KO-Rettungswurf SG 10 oder 1 Minute gelähmt (Wiederholung am Zugende)“ bzw. „DC 11 Con save or 9 (2d8) poison (half on success)“.

## Merkmale, die von selbst zählen (D&D 5e)

Der Server liest sie aus dem Feld **Merkmale** (Monster „Name: Text“, Charaktere als Liste) oder aus einem gleichnamigen Eintrag im Bogen, deutsch oder englisch. Eigene Monster brauchen nur denselben Namen. Den Grund nennt der Wurf im Protokoll (🧬), bei Gegnern nur der Spielleitung.

| Merkmal                                            | Wirkung                                                                                                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Magieresistenz                                     | Vorteil auf Rettungswürfe gegen Zauber, magische Gegenstände und Fähigkeiten, deren Text „magisch“ sagt                                         |
| Gefahrengespür (Barbar ab 2)                       | Vorteil auf GE-Rettungswürfe, nicht kampfunfähig (2014 auch nicht blind)                                                                        |
| Feenblut, Tapferkeit, Zwergische Unverwüstlichkeit | Vorteil gegen bezaubert, verängstigt, vergiftet (2014 beim Zwerg auch gegen Giftschaden)                                                        |
| Gnomische Gerissenheit                             | Vorteil auf IN-, WE- und CH-Rettungswürfe, 2014 nur gegen Magie                                                                                 |
| Entrinnen (Mönch, Schurke ab 7)                    | GE-Rettung für halben Schaden: bei Erfolg nichts, sonst die Hälfte (2024 nicht kampfunfähig)                                                    |
| Halblingsglück                                     | eine 1 auf dem W20 wird neu gewürfelt                                                                                                           |
| Rudeltaktik                                        | Vorteil auf den Angriff, wenn ein handlungsfähiger Verbündeter direkt am Ziel steht                                                             |
| Empfindlich gegen Sonnenlicht                      | Nachteil je nach Text (Angriffe, Wahrnehmung, Proben, Rettung) in Szenen mit [Tageslicht](Spielleitung.md), tagsüber bei klarem Himmel          |
| Durchhaltevermögen, Unerbittlich (Eber)            | 1 TP statt 0, einmal je Rast. Den Zähler legt der Bogen beim ersten Einsatz an                                                                  |
| Untote Zähigkeit                                   | KO-Rettung gegen 5 + Schaden, bei Erfolg 1 TP; nicht bei gleißendem Schaden oder kritischem Treffer                                             |
| Regeneration                                       | heilt zu Beginn des eigenen Zugs; die genannte Schadensart setzt sie einmal aus. Ein Troll steht auch bei 0 TP wieder auf, sonst stirbt er dann |

- **Kritischer Treffer** und Untote Zähigkeit: Der Server weiß davon, wenn du den Schaden am Treffer anwendest, nicht bei von Hand eingetragenen TP.
- **Schaden zurücknehmen** gibt auch die Nutzung von Durchhaltevermögen zurück.
- Drinnen in einer Außenszene, unter einem Sonnenschirm: Stelle für den einen Wurf **Vorteil** ein, das hebt den Nachteil auf.
- Weiter von Hand: Unerbittlicher Kampfrausch, Mächtige Magieresistenz, magische Fallen, fließendes Wasser.

## Monster-Spezialfähigkeiten (D&D 5e)

Liest der Server aus dem Bogentext (Merkmale/Angriffe); SRD-Monster bringen alles mit, z. B. der **Ausgewachsene Rote Drache**. Eigene Monster: gleiche Schreibweise im Merkmal bzw. Aktionsnamen (Deutsch oder Englisch).

- **Mehrfachangriff** („Mehrfachangriff: Ein Biss und zwei Klauenangriffe“): In der Monster-Zug-Box würfelt **Mehrfachangriff ×3** alle Angriffe nacheinander gegen die gewählten Ziele (jeder mit Treffer, Schaden und Zusatzwirkung wie einzeln). Die Aktionsökonomie zählt die Angriffe mit.
- **Folgen eines Treffers ✦** („Das Ziel ist gepackt (SG 15 zum Befreien) und festgesetzt“, „liegend“): Trifft der Angriff, setzt der Server den Zustand selbst, auch mit Größengrenze. Befreien geht gegen den genannten SG und löst alles, was mit dem Griff kam. Folgen nach Anlauf oder bei 0 TP trägt die SL ein. Ältere Monster holen sie über [Gesetzte Monster auffrischen](Kompendium.md#gesetzte-monster-auffrischen) nach. Nennt der Werteblock eine **Höchstzahl** („von einer von zwei Scheren“, „höchstens zwei Kreaturen“), packt der Angriff kein weiteres Ziel, solange er so viele hält.
- **Aktionen nur mit Rettungswurf** (z. B. Furchterregende Präsenz) haben einen Knopf ohne Schadenswurf.
- **Aufladung** („Feuerodem (Aufladung 5–6)“, „Recharge 6“): Nach dem Einsatz ist der Knopf gesperrt (⏳). Zu Beginn jedes eigenen Zugs würfelt der Server W6; ab dem Mindestwert ist die Fähigkeit wieder bereit. Den Wurf sieht nur die SL.
- **Flächenangriffe** (Odem, Flügelangriff): Rettungswurf, SG und Schaden kommen aus dem Text. Ohne gewählte Ziele schaltet der Knopf auf die passende Schablone (**Kegel** bzw. **Explosion**, aus „Kegel 9 m“/„Kugel 3 m Radius“); aufziehen wählt alle Figuren darin, dann erneut klicken. Weiter wie bei [Zaubern mit Rettungswurf](#zauber-mit-rettungswurf).
- **Legendäre Aktionen** (Merkmal „Legendäre Aktionen (3): Entdecken; Schwanzangriff; Flügelangriff (kostet 2 Aktionen).“): Im Kampf erscheint für die SL unten links die Leiste **Legendäre Aktionen** mit Vorrat (◆ übrig, ◇ verbraucht) und einem Knopf je Option. Nur außerhalb des eigenen Zugs (gedacht: am Ende eines fremden Zugs); zu Beginn des eigenen Zugs frischt der Vorrat auf. Passt die Option zu einem Angriff oder einer Fähigkeit des Bogens („Schwanzangriff“ → „Schwanz“), wird sie gleich gewürfelt; Spieler sehen die Ankündigung im Protokoll.
- **Legendäre Resistenz** („Legendäre Resistenz (3/Tag)“): Misslingt eine von der SL gewürfelte Rettung des Monsters, gilt sie automatisch als bestanden (★ im Protokoll), solange Resistenzen übrig sind (🛡 in der Leiste). Zählt je Kampf.
- Aufladung, Vorrat und Resistenzen bleiben SL-Wissen.

### Zauber der Monster

Monster mit dem Merkmal **Zauberwirken** bringen ihre Zauber beim Setzen auf die Karte mit (SRD, eigene und aus Text eingefügte).

- **Am Zug:** In der Monster-Zug-Box klappt **🪄 Zauber** auf, daneben stehen die freien Plätze je Grad. Jeder Zauber hat seinen Knopf; Rettungswurf, Schaden, Fläche, Dauerwirkung, Konzentration, Beschwörung und Gegenzauber laufen wie bei Spielern. **Schablone** wählt Kegel oder Explosion zum Aufziehen der Ziele.
- **Vorrat:** Zauberplätze, „3/Tag“ (zählt herunter, lange Rast füllt auf) oder „beliebig oft“ (∞ im Bogen, kostet nichts). SG und Angriffsbonus kommen aus dem Merkmal, Zaubertricks wachsen mit der Zauberstufe, ohne Angabe mit dem HG.
- **Verdeckt:** Der Haken **verdeckt** gilt auch für Zauber. Aus dem Bogen einer verborgenen Figur wirkt die SL immer verdeckt. Spieler bekommen dann auch keinen Gegenzauber angeboten.
- **Schild und Gegenzauber** bekommt die SL für Monster als Reaktion angeboten, auch aus „3/Tag“.
- **Ältere Bögen:** Unter **Zauber & Fähigkeiten** liest **Zauber als Knöpfe übernehmen** das Merkmal nachträglich aus. Dort stehen auch Zauber, die das Kompendium nicht kennt. Alles andere holt [Gesetzte Monster auffrischen](Kompendium.md#gesetzte-monster-auffrischen) nach.
- **Schreibweise für eigene Monster:** „Stufe 5, Zauber-SG 13, +5 auf Zauberangriffe. Zaubertricks: Licht. Grad 1 (4): Segnen, Heiligtum. 3/Tag: Fliegen. Beliebig oft: Magie entdecken.“ Auch die Schreibweise der Bücher (2014 und 2024, deutsch oder englisch) wird gelesen.

## Initiative-Leiste

![Kampf aus Sicht der Spielleitung: Initiative-Leiste oben, Reihenfolge rechts, Zug-Fenster für Monster](bilder/kampf-sl.webp)

![Initiative-Leiste aus Spielersicht: verdeckte Gegner erscheinen nicht](bilder/kampf-spieler.webp)

Schmale Leiste über der Karte, nur während eines Kampfs:

- links „Runde {n}“, dann alle sichtbaren Einträge in Reihenfolge
- aktueller Zug hervorgehoben
- Effekte erscheinen als ✦ mit Anzahl; im Tooltip stehen Name und Restdauer
- beim Eintrag am Zug: 👣 **Restbewegung** (siehe unten)
- **▴** vor „Runde {n}“ verkürzt die Leiste auf die Figur am Zug und **Nächster Zug**, **▾** zeigt wieder alle (am Handy ist sie immer schmal)

Laufen Fortschrittsuhren, rückt die Leiste darunter.

**Freie Sicht für die SL:** Die Monster-Zug-Box steht am Rechner rechts am Rand; öffnet sich dort eine Notiz oder Beute, rückt sie nach links. **▴** klappt sie auf eine Zeile ein. Einzelne Würfel und freie Eingabe liegen auf Laptops hinter **Formel**. Was eingeklappt ist, bleibt es auf diesem Gerät, auch in der nächsten Runde und nach dem Neuladen.

## Bewegung im Kampf (D&D 5e)

Der Server zählt die Strecke der Figur am Zug mit (Felder, Diagonale wie gerade; Raster in m oder ft). Anzeige dezent in der Initiative-Leiste und im Kampf-Reiter: „👣 6/9 m“ = übrig/gesamt.

- **Bewegungsrate** aus dem Bogen (Feld „Bewegungsrate“, Monster aus dem Kompendium bringen sie mit). Ohne Wert: nur „x m bewegt“, keine Grenze.
- **🏃 Spurt**: doppelte Bewegung in diesem Zug (SL oder Besitzer der Figur schalten um).
- **liegend**: halbe Bewegung (Kriechen kostet doppelt). **gepackt**, festgesetzt, gelähmt, betäubt, bewusstlos: keine Bewegung.
- **🧍 Aufstehen** (nur liegend, am Zug): kostet die halbe Bewegungsrate, vorher Gekrochenes zählt doppelt. Reicht die Bewegung nicht, bleibt die Figur liegen (SL darf immer).
- Neuer Zug: Zähler und Spurt beginnen von vorn.
- **Spieler** können nicht weiter ziehen; die Figur springt zurück und es erscheint „Zu weit: … noch x m“. **SL darf überschreiten** (Anzeige wird rot).
- Ziehen zählt einmal vom Startpunkt bis zum Loslassen, Hin-und-her-Wackeln zählt nicht.
- **Wegpunkte**: beim Ziehen **Leertaste** oder **Rechtsklick** setzt einen Wegpunkt, **Rücktaste** nimmt ihn weg, **Esc** bricht ab. Die Linie zeigt Felder, Strecke und im Kampf „danach übrig“ (rot = zu weit). Kosten = Summe der Teilstrecken. Spieler ziehen um Wandecken: der letzte freie Punkt wird automatisch Wegpunkt; jede Teilstrecke darf keine Wand kreuzen.
- Nach dem Loslassen **gleitet die Figur die Strecke ab** (bei allen, die sie auf dem ganzen Weg sehen; „Weniger Bewegung“ springt direkt).
- **↶ Bewegung zurück** (Figur anklicken, Knopf unter dem Namen, oder **Strg+Z**): letzte Bewegung rückgängig, gezählte Strecke kommt zurück. Bis zu 10 Schritte je Figur. Spieler: eigene Figur, im Kampf nur im selben Zug; SL immer. Wurde die Figur anders versetzt, verfällt der Verlauf. Für die SL ist Strg+Z der allgemeine Rückgängig-Schritt (siehe [Spielleitung](Spielleitung.md)); eine Bewegung ist darin ein Eintrag, die Strecke kommt genauso zurück.
- Nur die Figur am Zug zählt; SL-Verschieben anderer Figuren (z. B. Stoßen) bleibt frei.

In einer [Szene ohne Karte](Spielleitung.md#szene-ohne-karte) zählen keine Meter: Wer am Zug ist, wechselt die Gruppe, die Spielleitung entscheidet, wie weit das geht. Wer sich nicht bewegen kann (gepackt, festgesetzt …), bleibt stehen. Verlässt jemand die Reichweite eines Gegners, gibt es wie gewohnt den Gelegenheitsangriff.

### Gelegenheitsangriff

Verlässt die Figur am Zug die Nahkampfreichweite eines handlungsfähigen Feindes, meldet das Protokoll „Gelegenheitsangriff möglich: {Feind} gegen {Figur}“ mit Knopf **⚔ Gelegenheitsangriff**: würfelt den ersten Nahkampfangriff aus dem Bogen des Feindes, dessen Reichweite verlassen wurde, gegen die Figur (normaler Angriff mit RK, Schaden, Zusatzwirkung).

- Darf ein Monster/NSC zuschlagen, sieht nur die SL den Hinweis (verdeckt). Darf eine Spielerfigur zuschlagen, sehen alle den Hinweis; Knopf für SL und Besitzer.
- Bleibt die Figur daneben (am Feind vorbeigehen) oder ist der Feind bewusstlos/gelähmt/betäubt/auf 0 TP: kein Hinweis.
- Der Gelegenheitsangriff verbraucht die **Reaktion** des Angreifers (siehe unten).
- **Reichweite** (D&D 5e): Jeder Angriff zählt für sich. Mit Glefe oder Peitsche (3 m) kommt der Hinweis erst beim Verlassen der 3 m, nicht beim Schritt vom Nachbarfeld; ein Drache droht mit Klaue und Biss getrennt. Sie steht in der Notiz der Waffe („Nahkampfwaffe · 3 m“ oder „weitreichend“) bzw. im Feld **Reichweite** des Schnellwurfs. Ohne Bogen oder bekannten Nahkampfangriff gilt das Nachbarfeld. Zauber aus dem Bogen drohen nicht.
- Hinter einer Wand oder geschlossenen Tür (volle Deckung) gibt es keinen Gelegenheitsangriff.
- **Beim Ziehen im Kampf** zeigt ein dünner Rahmen die Nahkampfreichweite der gezogenen Figur. Die SL sieht dazu rot die der Gegner, in deren Reichweite die Figur stand oder gerade steht. Spieler sehen nur die eigene.

## Aktionen pro Zug (D&D 5e)

Drei dezente Punkte neben dem Namen (Initiative-Leiste beim Eintrag am Zug, Kampf-Reiter bei allen): **● Aktion** (gold), **● Bonusaktion** (blau), **◆ Reaktion** (violett). Voll = frei, hohl = verbraucht, halb = Angriffsaktion läuft, weitere Angriffe übrig. Nur für Einträge mit D&D-5e-Bogen.

- **Angriff** (Waffe, Monsterangriff) verbraucht die Aktion. **Mehrfachangriff** (Monster-Merkmal, z. B. „Ein Biss und zwei Klauenangriffe“ = 3) bzw. **Zusätzlicher Angriff** (Merkmal im Bogen, = 2): so viele Angriffswürfe in einer Aktion.
- **Zauber** verbrauchen je nach Wirkzeit aus dem Kompendium: Aktion, **Bonusaktion** („Bonusaktion, 18 m“, z. B. Heilendes Wort) oder **Reaktion** (z. B. Schild). Zauberangriffe zählen als eine Aktion (kein Mehrfachangriff).
- **🏃 Spurt** verbraucht die Aktion; Spurt wieder aus = Aktion zurück.
- **Gelegenheitsangriff** verbraucht die Reaktion, auch außerhalb des eigenen Zugs. Die Reaktion erneuert sich zu Beginn des eigenen Zugs, Aktion und Bonusaktion ebenso.
- Außerhalb des eigenen Zugs zählt nur die Reaktion; Aktion/Bonusaktion bleiben unberührt.
- Fertigkeits-, Rettungs- und Schadenswürfe (⚔) kosten nichts.
- **Spieler** sind gesperrt, wenn das Kontingent verbraucht ist („… hat die Aktion in diesem Zug schon verbraucht“). **SL darf drüber.**
- Von Hand: Klick auf einen Punkt. SL schaltet frei/verbraucht, Besitzer können nur als verbraucht markieren.

## Standardaktionen (D&D 5e)

Neben 👣/🏃 der Figur am Zug (SL oder Besitzer): fünf Knöpfe. Jede verbraucht die **Aktion** (Spieler gesperrt, wenn schon verbraucht; SL darf drüber). Ohne D&D-5e-Bogen wirkt die Aktion trotzdem, nur ohne Punkte. Laufende Wirkungen stehen als kleine Symbole am Eintrag (alle sehen sie).

- **↩ Rückzug**: Bewegung löst bis Zugende keinen Hinweis „Gelegenheitsangriff möglich“ aus.
- **🛡 Ausweichen**: bis zum Beginn des nächsten eigenen Zugs haben Angriffe gegen die Figur **Nachteil**, GE-Rettungswürfe **Vorteil** (2W20, höherer zählt). Wirkt nicht, wenn die Figur gelähmt, betäubt, bewusstlos, gepackt oder festgesetzt ist.
- **🤝 Helfen**: erst das Ziel auf der Karte auswählen (muss für Spieler direkt neben der Figur stehen). Der **nächste Angriff eines Verbündeten** gegen dieses Ziel hat Vorteil, danach ist die Hilfe verbraucht; spätestens zum nächsten eigenen Zug endet sie. Der Helfer selbst bekommt keinen Vorteil.
- **🫥 Verstecken**: würfelt **Heimlichkeit** aus dem Bogen (bei NSC verdeckt für die SL) gegen die **passive Wahrnehmung** (10 + Wahrnehmung aus Bogen bzw. Monster) aller Feinde im Kampf, die die Figur wahrnehmen: andere Seite, nicht verdeckt, wach, Sicht nach Licht (siehe unten). **Sieht ein Feind die Figur klar** (helles Licht, keine Dreiviertel-Deckung), misslingt das Verstecken immer. Im **Dämmerlicht** zählt die passive Wahrnehmung **−5**; wer die Figur gar nicht sieht (Dunkelheit ohne Dunkelsicht, Wand), zählt nicht. Erreicht der Wurf jeden Wert, ist die Figur **versteckt**, sonst **bemerkt**. Spieler sehen nur das Ergebnis, Werte und Sicht der Feinde nur die SL. Versteckt = Vorteil auf eigene Angriffe, Angriffe gegen die Figur mit Nachteil. Der nächste eigene Angriff beendet das Versteck.
- **⏳ Bereithalten**: Auslöser eintippen (bis 120 Zeichen) und optional **was**: Angriff oder Zauber aus den Schnellwürfen. Steht im Protokoll (bei NSC nur für die SL; Spieler sehen nicht, dass ein NSC bereithält). Tritt der Auslöser ein: Ziele auswählen und **⏳ Auslösen** am Eintrag drücken. Das kostet die **Reaktion** (Knopf nur bei freier Reaktion). Ohne gewählten Angriff würfelt man wie bisher normal mit der Reaktion.
  - **Zauber** verbrauchen den Platz (niedrigster freier Grad) schon beim Bereithalten, die Figur **konzentriert** sich darauf. Bricht die Konzentration (Schaden, anderer Konzentrationszauber), ist der Zauber verloren. Wird er bis zum nächsten eigenen Zug nicht ausgelöst (oder endet der Kampf), verfällt er. Ein Konzentrationszauber behält beim Auslösen die Konzentration, sonst endet sie.
- **Raffinierte Aktion** (Merkmal „Raffinierte Aktion“ bzw. „Cunning Action“ im Bogen): ist die Aktion schon verbraucht, laufen Rückzug und Verstecken als **Bonusaktion**.
- Rückzug endet am Zugende; Ausweichen, Helfen und Bereithalten zu Beginn des nächsten eigenen Zugs.
- Sichtbarkeit: Hilft jemand gegen eine Figur, die ein Spieler nicht sieht, erfährt der Spieler das Ziel nicht; das Protokoll ist dann verdeckt.

## Packen und Stoßen

Neben den Standardaktionen stehen an der Figur am Zug drei weitere Knöpfe. Erst ein fremdes Ziel direkt daneben auswählen.

- **🤼 Packen**, **⤵ Umstoßen**, **⇥ Wegstoßen** ersetzen je **einen Angriff** der Angriffsaktion (mit Zusätzlichem Angriff/Mehrfachangriff bleiben die übrigen Angriffe). Der Server würfelt eine vergleichende Probe: **Athletik** des Angreifers gegen die bessere von **Athletik/Akrobatik** des Ziels; Gleichstand = misslungen. Im Regelstand 2024 würfelt nur das Ziel: Rettungswurf auf Stärke oder Geschicklichkeit (das Bessere) gegen 8 + ST-Modifikator + Übungsbonus des Angreifers. Den Wurf eines NSC sieht nur die Spielleitung, Spieler lesen den Ausgang.
- Das Ziel darf höchstens **eine Größenkategorie größer** sein (Figurengröße auf der Karte: ½ winzig, 1 klein/mittel, 2 groß, 3 riesig, 4 gigantisch).
- Erfolg: **gepackt** (Bewegungsrate 0), **liegend** bzw. **1,5 m weggestoßen** (nicht durch Wände). Wegstoßen aus der Reichweite des Packenden löst dessen Griff.
- Wer jemanden gepackt hält, bewegt sich **halb so schnell** (außer das Ziel ist zwei Kategorien kleiner); die gepackte Figur **zieht mit**. 🤼 am Eintrag zeigt, wen die Figur hält, **✋** lässt los (frei, jederzeit).
- **🔓 Befreien** (Aktion, nur wenn gepackt): Athletik/Akrobatik gegen die Athletik des Packenden, im Regelstand 2024 gegen dessen festen SG. Wurde „gepackt“ von Hand gesetzt, würfelt die Figur und die SL entscheidet.
- Kampfende löst alle Griffe. Spieler erfahren nicht, welche unsichtbaren Figuren gepackt sind.

## Reaktionen am Protokolleintrag

Nur D&D 5e, nur im laufenden Kampf. Der Server bietet die Reaktion direkt am Treffer oder Zauber an; ein Klick genügt.

### Reaktionszauber: Schild und Gegenzauber

Der Server bietet den Zauber direkt am Protokolleintrag an; Annehmen kostet die **Reaktion** und einen **Zauberplatz** (niedrigster freier, Grad 1+ bzw. 3+). Voraussetzung: Fähigkeit „Schild“/„Shield“ bzw. „Gegenzauber“/„Counterspell“ im Bogen (z. B. aus dem Kompendium), freier Platz, Reaktion frei, Figur wach (nicht bewusstlos, gelähmt, betäubt, tot). Das Angebot gilt nur in der Kampfrunde, in der es entstand.

- **🛡 Schild**: Wird die Figur von einem Angriff **getroffen**, den +5 RK abwenden würden, erscheint „🛡 Schild wirken (Name)“ am Angriff. Annehmen: der Treffer wird neu bewertet (meist **Verfehlt**, Schaden fällt weg), am Ziel steht „🛡 Schild“. Die +5 RK gelten bis zum Beginn des eigenen nächsten Zugs auch gegen weitere Angriffe. Kritische Treffer (natürliche 20) bleiben Treffer: kein Angebot.
- **✋ Gegenzauber**: Wirkt ein **Gegner** einen Zauber mit Zauberplatz (Grad 1+), bekommen Figuren der anderen Seite in **18 m** Abstand das Angebot, sofern sie den Wirker sehen (Nebel, Dunkelheit, Wände zählen). Ist der eigene Platz mindestens so hoch wie der Grad des Zaubers, gelingt er sofort, sonst würfelt der Server eine Probe **W20 + Zaubermodifikator** (Zauber-SG − 8 − Übungsbonus, sonst bester aus IN/WE/CH) gegen **SG 10 + Grad**. Gelingt er, ist der Zauber unterbrochen: Rettungswürfe sind gesperrt, Angriffe verfehlen, Konzentration darauf endet. Geht nur, solange noch niemand gegen den Zauber gerettet hat.
- **Gegenzauber im Regelstand 2024:** Statt der Probe macht der **Unterbrochene** einen KO-Rettungswurf gegen den Zauber-SG des Reagierenden, egal auf welchem Grad. Den Wurf macht der Server sofort (bei SL-Figuren sieht ihn nur die SL), legendäre Resistenz springt bei Monstern von selbst ein. Misslingt er, ist der Zauber unterbrochen und der Zauberplatz des Unterbrochenen bleibt erhalten. Spielt den Unterbrochenen jemand mit **echten Würfeln**, wartet der Zauber: Am Eintrag steht **🎲 KO-Rettung**, der Spieler trägt seine Augen ein (oder die SL lässt den Server würfeln). So lange sind Rettungswürfe und Schaden dieses Zaubers gesperrt.
- Sichtbarkeit: Spieler sehen nur Angebote für ihre eigenen Figuren, NSC-Angebote nur die SL. Den Grad des Zaubers sieht nur die SL (und der Wirker). Verdeckte Würfe der SL erzeugen keine Angebote an Spieler.
- Grenzen: Zaubertricks (ohne Platz) lösen keinen Gegenzauber aus. Hat ein Angriff schon eine Zusatzwirkung mit Rettungswurf ausgelöst, bleibt diese stehen; die SL entfernt sie ggf. von Hand.

### Reaktionen aus Merkmalen und Höllischer Tadel

Erscheint am Treffer, sobald der Bogen das Merkmal hat. Wer den Angreifer **nicht sieht**, bekommt kein Angebot (nur „Geschosse abwehren“ braucht 2014 keine Sicht). Jede kostet die **Reaktion**; danach verschwinden die übrigen Angebote der Figur.

| Reaktion                         | Wer                                                      | Wann                                                                                        | Wirkung                                                                                                                                   |
| -------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 💨 **Unglaubliches Ausweichen**  | Schurke ab 5                                             | jeder Treffer                                                                               | Schaden halbiert (abgerundet)                                                                                                             |
| ⚔ **Parieren**                   | Merkmal „Parieren“ mit Zahl („+2 RK“), auch bei Monstern | Nahkampftreffer, den der Bonus abwendet                                                     | RK steigt gegen diesen einen Angriff, er verfehlt                                                                                         |
| 🖐 **Angriff abwehren**          | Mönch ab 3                                               | 2014: Fernkampfwaffen. 2024: jeder Angriff mit Hieb, Stich oder Wucht, ab Stufe 13 jede Art | Schaden −(1W10 + GES + Mönchsstufe)                                                                                                       |
| ↩ **Umlenken**                   | dieselbe Figur, wenn der Schaden auf 0 fiel              | gehört zur selben Reaktion, kostet 1 Ki bzw. Fokuspunkt                                     | 2014: Fernkampfangriff (6/18 m) mit dem Kampfkunstwürfel. 2024: GE-Rettung des Ziels oder 2 Kampfkunstwürfel + GES (daneben bzw. in 18 m) |
| 🎵 **Schneidende Worte**         | Barde ab 3 (Kolleg des Wissens) in 18 m um den Angreifer | Treffer gegen die eigene Seite; kostet eine Bardische Inspiration                           | Würfel vom Angriffswurf **oder** vom Schaden abgezogen. 2014 ohne Wirkung auf Gegner, die gegen „bezaubert“ immun sind (kostet trotzdem)  |
| 🔥 **Höllischer Tadel** (Zauber) | Zauber im Bogen mit freiem Platz oder eigener Nutzung    | Schaden durch eine Kreatur in 18 m, auch nach einem Rettungswurf gegen ihren Schadenszauber | GE-Rettung, 2W10 Feuer, +1W10 je Grad über 1, halb bei Erfolg. Den Grad wählt man neben dem Knopf; Gegenzauber dagegen ist möglich        |

- Ziel fürs **Umlenken**: zuerst die Figur auf der Karte auswählen, dann den Knopf drücken.
- Der gesenkte Schaden steht am Ziel („halbiert → 4“), und die Knöpfe der SL wenden genau ihn an, auch beim Gruppenangriff. Resistenzen zählen danach.
- Ist der Schaden **schon angewendet**, zuerst im Protokoll zurücknehmen. Höllischer Tadel geht auch danach, solange die Figur nicht auf 0 TP ist.
- **Echte Würfel**: Abwehren, Umlenken, Schneidende Worte und Höllischer Tadel fragen nach den Augen, bevor etwas bezahlt ist.
- Angebote für Monster sieht nur die SL; Spieler erfahren nicht einmal, dass es eines gab.
- Von Hand bleibt: Schneidende Worte auf Attributsproben und auf Zauberschaden mit Rettungswurf, „Geschoss umleiten“ und „Felsen fangen“ der Riesen, Parieren des Kampfmeisters, Höllischer Tadel gegen Zauberflächen und Fallen.

## Effekte mit Rundendauer

Nur Spielleitung legt sie an: am Eintrag **+ Effekt**, Name (bis 40 Zeichen) und Dauer eingeben, dann **Hinzufügen** (bis zu 20 Effekte je Eintrag). Ohne Folgen ist der Effekt eine Marke, die spätestens mit dem Kampf endet:

- Alle sehen den Effekt als Marke „{Name} · {n} Rd.“.
- Die Dauer zählt **zu Beginn des Zugs** des Betroffenen um 1 herunter. Beispiel: „Segen“ mit 3 Runden zeigt nach dem nächsten Beginn seines Zugs „2 Rd.“, nach dem dritten Zugbeginn endet er.
- Erreicht die Dauer 0, fällt der Effekt weg und das Protokoll meldet: „Effekt „{Name}“ auf {Eintrag} endet.“
- **Effekt entfernen** (✕ an der Marke): vorzeitig löschen.
- Beim Kampfbeginn zählen die Effekte des ersten Eintrags ebenfalls herunter.

### Eigene Effekte, die mitrechnen

Unter **Folgen, die mitrechnen** bekommt ein Effekt Wirkung, ganz ohne Programmieren. Anlegen kann ihn die Spielleitung am Kampfeintrag oder jederzeit im Reiter **Szene** an der ausgewählten Figur (dort für alle ausgewählten zugleich). Er hängt an der Figur und gilt auch außerhalb des Kampfs.

| Folge                                   | Eingabe                | D&D 5e | Shadowdark | Mörk Borg       | Call of Cthulhu | Delta Green |
| --------------------------------------- | ---------------------- | ------ | ---------- | --------------- | --------------- | ----------- |
| Angriff, Schaden, Proben                | `+1W4`, `−2`, `1W6+1`  | ja     | ja         | ja              | nur Schaden     | nur Schaden |
| Rettung                                 | wie oben               | ja     | –          | –               | –               | –           |
| RK                                      | −20 bis +20            | ja     | ja         | Abwehrwurf / DR | –               | –           |
| Bewegung                                | Meter, z. B. `+3`      | ja     | –          | –               | –               | –           |
| Angriffe / Proben mit Vorteil, Nachteil | Auswahl                | ja     | ja         | –               | Bonus-/Strafw.  | ±20 %       |
| Schaden oder Heilung zu Beginn des Zugs | `1W6`, bei D&D mit Art | ja     | ja         | ja              | ja              | ja          |

- **Dauer** in Runden, Minuten, Stunden oder ohne Ende. Runden zählen am **Ende des eigenen Zugs** herunter (der laufende Zug zählt mit), außerhalb des Kampfs mit der Spielzeit. Schaden je Runde gibt es nur im Kampf; Resistenzen, Konzentration und Bewusstlosigkeit laufen wie bei jedem Schaden.
- **Symbol** an der Figur und in der Initiative-Leiste. Spieler sehen die Zahlen nur an Figuren der Gruppe, bei Gegnern nur Name, Symbol und Dauer.
- **Verdeckt:** Spieler sehen weder Effekt noch Symbol noch den Grund für Vorteil oder Nachteil. Gewürfelte Boni stehen aber im Ausdruck des Wurfs.
- **Als Vorlage speichern** legt ihn für dieses Abenteuer ab; gleicher Name ersetzt. Vorlagen und Effekte sind im Export enthalten.
- Nicht erfasst: Initiative, Schaden von Zaubern mit Rettungswurf, Ausweichen in Prozentsystemen. Figuren ohne Bogen haben keine RK und keine Bewegungsrate, auf die etwas zählen könnte.

---

← [Startseite](Home.md)
