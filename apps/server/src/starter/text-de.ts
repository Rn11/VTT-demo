import type { StarterTexts } from './texts';

/** Einstiegsabenteuer, selbst geschrieben. `[[Name]]` springt zum Ziel, `>` ist Vorlesetext. */
export const STARTER_DE: StarterTexts = {
  name: 'Das stille Mühlrad',
  scenes: {
    inn: 'Gasthaus Zur Erle',
    mill: 'Die Mühle am Bach',
    shrine: 'Schrein der Bachmutter',
  },
  images: { sketch: 'Joruns Skizze' },
  npcs: { host: 'Marta Krug', merchant: 'Vester Krahl', miller: 'Jorun Halm' },
  heroes: {
    fighter: {
      name: 'Hadrik Grauwacke',
      background: 'Karawanenwache',
      why: 'Jorun hat dich im letzten Winter eine Woche lang durchgefüttert. Du schuldest ihm etwas.',
    },
    cleric: {
      name: 'Selma Ahrens',
      background: 'Wanderpredigerin',
      why: 'Alte Leute im Dorf stellen noch immer Milch an den Bach. Du willst wissen, für wen.',
    },
    rogue: {
      name: 'Pip Haferkorn',
      background: 'Botenläufer',
      why: 'Du bringst Vester Krahl seit Monaten Briefe. Beim letzten war das Siegel schlecht geklebt.',
    },
    wizard: {
      name: 'Ilvaine',
      background: 'Kartenzeichnerin',
      why: 'Auf einer alten Karte steht an Stelle der Mühle ein Zeichen, das du nicht kennst.',
    },
  },
  whyLabel: 'Warum du hier bist',
  heroFolder: 'Helden',
  handouts: {
    welcome: {
      title: 'Willkommen in Erlengrund',
      body: `> Drei Straßen, ein Bach, ein Gasthaus. Wer nach Erlengrund kommt, hört zuerst das Mühlrad. Heute hört ihr nichts.

Es ist später Nachmittag. Regen zieht auf, und ihr sitzt im Gasthaus Zur Erle, das nach Zwiebeln und nassem Hund riecht.

**So geht es los**

- Dein Held liegt im Reiter *Charaktere*. Unten im Bogen steht, warum er hier ist.
- Zieh deine Figur auf der Karte, um dich zu bewegen.
- Werte im Bogen lassen sich anklicken: Der Server würfelt für alle sichtbar.`,
    },
    slip: {
      title: 'Zettel aus der Mühle',
      body: `*Hastig geschrieben, mit Mehl verschmiert:*

> Marta, falls ich nicht zurück bin: Ich habe etwas genommen, das nicht mir gehört. Seitdem steht das Rad. Ich bringe es zurück. Die Stufen liegen unter den Säcken. **Lass Krahl nicht hinunter.**
>
> J. H.`,
    },
    debt: {
      title: 'Krahls Schuldschein',
      body: `Der Müller Jorun Halm schuldet dem Kornhändler Vester Krahl **40 GM**, zahlbar bis zum Neumond.

Zahlt er nicht, fallen Mühle, Rad und *alles, was darunter liegt*, an den Gläubiger.

Die letzten Worte sind in anderer Tinte nachgetragen.`,
    },
    sketch: {
      title: 'Joruns Skizze',
      body: 'Eine Kohlezeichnung der Räume unter der Mühle. Der runde Kringel in der Mitte ist wohl Wasser. An der Wand darunter hat jemand ein Fragezeichen gemalt.',
    },
  },
  notes: {
    start: {
      title: 'Erste Schritte',
      body: `Ein kurzer Abend für **vier Helden der Stufe 1** (D&D 5e), etwa drei Stunden. Alles darf geändert werden.

**Vor dem Spiel**

1. Reiter *Spieler*: Einladungslink kopieren und verschicken.
2. Sind alle da: Reiter *Charaktere*, Bogen öffnen, oben bei *Gehört zu* den Spieler wählen. Die Figur auf der Karte gehört dann auch ihm.
3. Weniger als vier? Übrige Figuren löschen und in **Die Ertrunkenen** einen Zombie streichen.

**Im Spiel**

- Oben in diesem Reiter steht der **Ablaufplan**. Ein Klick zeigt die Szene, gibt das Handout frei oder beginnt den Kampf.
- Symbole auf der Karte sind deine Kartennotizen. Spieler sehen sie nicht.
- Wechselt die Gruppe die Szene, zieht ein Spieler seine Figur auf den Ausgang: Alle kommen mit.

**Worum es geht**

Müller [[Jorun Halm]] fand unter der Mühle den Schrein der Bachmutter und nahm eine Silberschale mit, um seine Schulden bei [[Vester Krahl]] zu bezahlen. Seitdem hält die Bachmutter das Rad an, und die Toten im Schrein wachen auf. Jorun ging zurück, um die Schale hinzustellen, und sitzt nun fest.

Weiter mit [[Im Gasthaus]].`,
    },
    inn: {
      title: 'Im Gasthaus',
      body: `> Am Tresen wischt eine breite Frau immer dieselbe Stelle. „Drei Nächte“, sagt sie, ohne aufzusehen. „Drei Nächte kein Rad. Und der Bach läuft über.“

- **Marta Krug**, Wirtin, zahlt jedem 10 GM, wenn Jorun heimkommt. Bei ihr gibt es Fackeln und Heiltränke: Händler *Martas Vorrat* im Reiter *Gruppe* öffnen.
- **Vester Krahl**, Kornhändler, sitzt allein in der Ecke und hört zu. Er behauptet, Jorun sei vor seinen Schulden geflohen. [[1W20+2|Krahl lügt (Täuschen)]] gegen Motiv erkennen.
- Wer sich umhört, bekommt ein Gerücht: [[Gerüchte im Gasthaus]].

Krahl hat drei Schläger in die Mühle geschickt. Drängt die Gruppe ihn, wird er blass und geht.

Weiter mit [[An der Mühle]].`,
    },
    mill: {
      title: 'An der Mühle',
      body: `> Der Bach steht bis an die Böschung, aber am Rad teilt sich das Wasser, als stünde dort jemand. Aus der Mühle poltert es.

- Drinnen durchwühlen drei Schläger die Säcke: **Krahls Schläger**. Sie sind für Geld hier und fliehen, sobald zwei am Boden liegen. Wer redet, erfährt den Auftrag.
- Auf dem Mahltisch liegt der [[Zettel aus der Mühle]].
- Die Kammer ist verschlossen (knacken SG 12, aufbrechen SG 14). In der Truhe darin steckt [[Krahls Schuldschein]].
- Unter den Säcken führen Stufen hinab. Ein Spieler zieht seine Figur darauf, dann steht die Gruppe im Schrein.

Weiter mit [[Im Schrein]].`,
    },
    shrine: {
      title: 'Im Schrein',
      body: `> Die Stufen sind nass und älter als die Mühle. Unten brennen Fackeln, die niemand angezündet haben kann. Irgendwo tropft es, zu langsam.

Hier ist es dunkel: Spieler sehen nur, was ihre Figuren sehen. Wer weder Dunkelsicht noch Fackel hat, tappt.

- **Grabkammer:** Zwei Skelette erheben sich: **Wächter der Grabkammer**.
- **Gang:** Speerfalle auf halbem Weg (finden und entschärfen SG 12). Sie löst von selbst aus.
- **Brunnenraum:** Wasser ist schwieriges Gelände. In der Südwand eine Geheimtür (SG 12); die [[Joruns Skizze]] verrät sie. Dahinter Jorun und der *Opferkasten*: beide beim Öffnen aufdecken.
- **Versteck:** Hier sitzt [[Jorun Halm]] mit der Schale und dem Schlüssel zur Altarkammer. Figur sichtbar schalten.
- **Altarkammer:** verschlossen (knacken SG 13, aufbrechen SG 15).

**Trödelt die Gruppe**, fülle ein Feld der Uhr *Das Wasser steigt* oder nutze Erkundungsrunden; die Szene würfelt dann auf [[Unruhe im Schrein]]. Wer im Schutt wühlt: [[Fund im Schutt]].

Weiter mit [[Das Ende]].`,
    },
    ending: {
      title: 'Das Ende',
      body: `> Der Altar ist ein einziger glatter Stein. In der Mitte ein Ring aus Staub, genau so groß wie eine Schale.

**Die Schale zurückstellen** ist die Lösung. Wer sie auf den Altar stellt, beendet alles: Die Toten legen sich hin, oben ächzt das Rad.

Vorher stehen **Die Ertrunkenen** im Weg. Zwei Zombies sofort, ab Runde 3 kommt ein Skelett dazu. Wer im Kampf mit einer Aktion die Schale abstellt, gewinnt sofort.

**Danach**

- Auf dem Altar liegt eine *Gabe der Bachmutter*: Beute aufdecken.
- Aufgaben im Reiter *Tagebuch* abhaken, Belohnung nach dem Kampf verteilen.
- Und Krahl? Er weiß jetzt, dass es unter der Mühle Silber gibt. Ein guter Anfang für den nächsten Abend.`,
    },
  },
  tables: {
    rumours: {
      name: 'Gerüchte im Gasthaus',
      rows: [
        '„Jorun hatte plötzlich Silber. Der, der sonst mit Mehl bezahlt.“ (wahr)',
        '„Meine Großmutter goss jeden Neumond Milch in den Bach. Für die Mutter, sagte sie.“ (wahr)',
        '„Krahl hat Fremde angeheuert. Drei Kerle, keiner grüßt.“ (wahr)',
        '„In der Mühle spukt es seit dem Brand.“ (falsch, es gab nie einen Brand)',
        '„Nachts hört man es unter der Mühle klopfen.“ (wahr: Das ist Jorun)',
        '„Der Müller ist mit der Schmiedin durchgebrannt.“ (falsch, sie sitzt am Nebentisch)',
      ],
    },
    unrest: {
      name: 'Unruhe im Schrein',
      rows: [
        '1–2: Eine Welle schwappt durch die Räume. Jede Fackel in der Hand flackert, das Wasser steigt.',
        '3: [Fund im Schutt]',
        '4: Es klopft hinter der Wand, dreimal, dann Stille.',
        '5: 1W4 Riesenratten fliehen vor dem Wasser. Sie beißen nur, wenn man sie bedrängt.',
        '6: Ein Sargdeckel schiebt sich auf. Ein Skelett setzt sich auf und lauscht.',
      ],
    },
    debris: {
      name: 'Fund im Schutt',
      rows: [
        '2W6 GM',
        'Tonfigur einer Frau mit Fischschwanz (alt, 5 GM wert)',
        '2× Kerze',
        'Rostiger Schlüssel (passt nirgends)',
        '–',
        'Heiltrank (2W4+2 TP)',
      ],
    },
  },
  encounters: {
    thugs: 'Krahls Schläger',
    guards: 'Wächter der Grabkammer',
    drowned: 'Die Ertrunkenen',
  },
  quests: {
    miller: {
      title: 'Den Müller finden',
      body: 'Jorun Halm ist seit drei Nächten fort. Marta zahlt jedem von euch 10 GM, wenn er heimkommt.',
    },
    bowl: {
      title: 'Die Schale zurückbringen',
      body: 'Die Silberschale gehört auf den Altar unter der Mühle.',
    },
  },
  clock: 'Das Wasser steigt',
  shop: 'Martas Vorrat',
  pins: {
    host: {
      title: 'Marta Krug',
      body: 'Wirtin. Freundlich, aber müde. Bietet 10 GM je Held. Weiß, dass Jorun Schulden hatte. Siehe [[Im Gasthaus]].',
    },
    merchant: {
      title: 'Vester Krahl',
      body: 'Kornhändler. Feine Handschuhe, dreckige Stiefel: Er war heute schon an der Mühle.',
    },
    wheel: {
      title: 'Mühlrad',
      body: 'Kein Holz verklemmt, kein Schaden. *Magie entdecken* zeigt Beschwörung. Wer die Hand ins Wasser hält, spürt einen Griff, nicht böse, nur fest.',
    },
    grinding: {
      title: 'Mahlstube',
      body: 'Auf dem Mahltisch: [[Zettel aus der Mühle]]. Unter umgeworfenen Säcken die Stufen zum Schrein.',
    },
    chamber: {
      title: 'Joruns Kammer',
      body: 'Verschlossen: knacken SG 12, aufbrechen SG 14. In der Truhe Joruns Tagebuch, darin [[Krahls Schuldschein]] und [[Joruns Skizze]].',
    },
    tomb: {
      title: 'Grabkammer',
      body: 'Zwei Särge, die Deckel verschoben. Beim ersten lauten Schritt: **Wächter der Grabkammer**.',
    },
    well: {
      title: 'Brunnenraum',
      body: 'Das Wasser steht still, obwohl es fließen müsste. In der Südwand die Geheimtür (SG 12). Wer klopft, hört ein Klopfen zurück.',
    },
    hideout: {
      title: 'Jorun Halm',
      body: 'Müller, durchgefroren, die Schale im Arm. Er gibt sie und den Schlüssel gern her. Dann die Aufgabe *Die Schale zurückbringen* freigeben.',
    },
    altar: {
      title: 'Altar',
      body: 'Wer die Schale abstellt, beendet den Spuk. Siehe [[Das Ende]].',
    },
  },
  regions: {
    leaveInn: 'Zur Mühle',
    toInn: 'Zum Gasthaus',
    toShrine: 'Stufen hinab',
    toMill: 'Stufen hinauf',
    trap: 'Speerfalle',
    brook: 'Reißender Bach',
    pool: 'Knietiefes Wasser',
  },
  loot: {
    chest: {
      title: 'Joruns Truhe',
      diary: 'Joruns Tagebuch',
      diaryNote: 'Zwischen den Seiten stecken ein Schuldschein und eine Skizze.',
    },
    niche: {
      title: 'Opferkasten',
      brooch: 'Silberne Fischbrosche',
      broochNote: 'Alte Opfergabe, 15 GM wert.',
    },
    gift: 'Gabe der Bachmutter',
  },
  plan: {
    assign: 'Bögen den Spielern zuweisen (Charaktere → Gehört zu)',
    inn: 'Hier beginnt der Abend',
    welcome: 'Vorlesen und die Helden vorstellen lassen',
    rumours: 'Je Held, der sich umhört, ein Gerücht',
    leave: 'Gruppe geht: Figur auf den Weg vor der Tür ziehen, alle kommen mit',
    mill: 'Für alle zeigen, sobald die Gruppe dort ist',
    thugs: 'Wenn die Tür aufgeht',
    slip: 'Liegt auf dem Mahltisch',
    debt: 'Aus der Truhe in der Kammer',
    shrine: 'Für alle zeigen, sobald die Gruppe unten ist',
    guards: 'Beim Betreten der Grabkammer',
    sketch: 'Falls die Geheimtür niemand findet',
    drowned: 'Vor dem Altar',
    ending: 'Schale, Belohnung, Ausblick',
  },
};
