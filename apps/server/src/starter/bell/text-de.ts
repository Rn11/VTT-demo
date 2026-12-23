import type { BellTexts } from './texts';

/** „Die Glocke unter dem Watt“, selbst geschrieben. `[[Name]]` springt zum Ziel, `>` ist Vorlesetext. */
export const BELL_DE: BellTexts = {
  name: 'Die Glocke unter dem Watt',
  scenes: {
    inn: 'Gasthof Zur Möwe',
    chapel: 'Die Kapelle am Deich',
    crypt: 'Die Gruft unter der Kapelle',
  },
  images: { sketch: 'Wiebkes Zeichnung' },
  npcs: {
    landlady: 'Gesche Ohlsen',
    teacher: 'Wiebke Thomsen',
    sexton: 'Harm Petersen',
    bell: 'Die Glocke',
  },
  investigators: {
    doctor: {
      name: 'Dr. Alma Reinke',
      occupation: 'Ärztin',
      residence: 'Hamburg',
      why: 'Wiebke war im Krieg deine beste Schwester im Lazarett. Sie hat nie um Hilfe gebeten. Bis jetzt.',
    },
    journalist: {
      name: 'Julius Brandt',
      occupation: 'Zeitungsreporter',
      residence: 'Altona',
      why: 'Deine Cousine Wiebke schreibt sonst über Schulkinder und Schafe. Ihr letzter Brief klang nach Angst.',
    },
    mechanic: {
      name: 'Käthe Lorenz',
      occupation: 'Bootsmechanikerin',
      residence: 'Husum',
      why: 'Du wartest den Motor der Fähre nach Grauhörn. Wiebke hat dich gebeten, Werkzeug für „etwas Schweres“ mitzubringen.',
    },
    scholar: {
      name: 'Prof. Emil Sander',
      occupation: 'Historiker',
      residence: 'Kiel',
      why: 'Wiebke hat dir eine Abschrift aus einer alten Chronik geschickt. Sie bricht mitten im Satz ab. Den Rest, schreibt sie, müsstest du selbst sehen.',
    },
  },
  whyLabel: 'Warum du hier bist',
  folder: 'Ermittler',
  calendar: {
    months: [
      ...['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August'],
      ...['September', 'Oktober', 'November', 'Dezember'],
    ],
    weekdays: [
      ...['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
    ],
    moon: 'Mond',
  },
  creatures: {
    drowned: {
      name: 'Ertrunkener',
      occupation: 'Wasserleiche',
      meta: 'Kreatur · TP 13 · Stabilitätsverlust 0/1W6',
      body: 'Aus dem Watt gestiegen, das Haar voller Tang. Er sucht nicht nach Beute, er folgt einem Ton.',
      notes:
        'Langsam und taub für Worte. Spürt keinen Schmerz: Schwere Wunden halten ihn nicht auf. Schweigt die Glocke für immer, fällt er in sich zusammen.',
      attacks: [
        { name: 'Kalte Hände', text: 'Nahkampf. 1W6, würgt und zieht zum Wasser.' },
        { name: 'Schwall Seewasser', text: 'Nahkampf. 1W4, das Opfer hustet und ringt nach Luft.' },
      ],
    },
    sexton: {
      name: 'Küster',
      occupation: 'Küster',
      meta: 'Kreatur · TP 12 · Stabilitätsverlust 0',
      body: 'Ein alter Mann, der seit zwölf Nächten nicht geschlafen hat.',
      notes:
        'Kämpft nur, um weiterzuläuten, und will niemanden töten. Gibt auf, sobald er begreift, dass die Stimme nicht sein Sohn ist.',
      attacks: [
        { name: 'Bootshaken', text: 'Nahkampf. 1W8 + Schadensbonus.' },
        { name: 'Faustschlag', text: 'Nahkampf. 1W3 + Schadensbonus.' },
      ],
    },
  },
  handouts: {
    welcome: {
      title: 'Ankunft auf Grauhörn',
      body: `> Freitag, 19. November 1926. Die letzte Fähre legt ab, kaum dass ihr an Land seid. Vor euch: ein Deich, elf Dächer, eine Kapelle. Nebel zieht vom Watt herauf, und die Möwen sitzen am Boden.

Ihr habt euch auf der Überfahrt kennengelernt. Alle vier habt ihr denselben Brief bekommen. Am Anleger sollte Wiebke Thomsen stehen, aber da ist niemand. Die nächste Fähre geht morgen früh.

**So geht es los**

- Dein Ermittler liegt im Reiter *Charaktere*. Unten im Bogen steht, warum er hier ist.
- Zieh deine Figur auf der Karte, um dich zu bewegen.
- Werte im Bogen lassen sich anklicken: gewürfelt wird mit W100, niedrig ist gut.`,
    },
    letter: {
      title: 'Wiebkes Brief',
      body: `Grauhörn, den 14. November

> Ich weiß, wie das klingt, darum schreibe ich es nur einmal: Hier läutet nachts eine Glocke, und unsere Kapelle hat keine.
>
> Seit einer Woche zähle ich mit. Jede Nacht um zwölf **ein Schlag mehr**. Die Leute sagen, es sei der Wind, und sehen mich dabei nicht an.
>
> Kommt bitte mit der Fähre am Freitag. Nicht später. Ich wohne in der *Möwe*, das kleine Zimmer hinten.
>
> Eure Wiebke`,
    },
    chronicle: {
      title: 'Aus der Inselchronik',
      body: `*Abschrift, die Tinte ist an den Rändern ausgelaufen:*

> In der Weihnachtsflut Anno 1717 ging die alte Kirche unter, nicht aber ihre Glocke. Die hatte Pastor Lüders aus einem Stein gießen lassen, der **vom Himmel ins Watt** gefallen war.
>
> Wer sie hörte, dem antworteten seine Toten. Zwölf Nächte läutete er, und in jeder kamen mehr von ihnen über den Schlick.
>
> Vor der dreizehnten nahm ihr die Gemeinde den Klöppel und mauerte sie ein, wo sie hing. *Denn unter dem Watt liegt einer und horcht. Dreizehn Mal muss man ihn rufen.*`,
    },
    diary: {
      title: 'Wiebkes Tagebuch',
      body: `**7. Nov.** Ein Schlag, um Mitternacht. Kein Echo.

**10. Nov.** Vier Schläge. Der kleine Ole sagt, sein Opa sei am Fenster gewesen. Der liegt seit acht Jahren auf dem Friedhof.

**13. Nov.** Sieben. Harm Petersen hat Schlamm an den Stiefeln und lächelt. Ich habe ihn seit dem Tod seines Sohnes nicht lächeln sehen.

**16. Nov.** Zehn. In der Sakristei führt eine Treppe hinab, die auf keinem Plan steht.

**18. Nov.** Heute zwölf. Morgen ist Vollmond und Springflut. *Ich warte nicht auf die anderen. Ich hole mir den Klöppel.*`,
    },
    sketch: {
      title: 'Wiebkes Zeichnung',
      body: 'Eine Bleistiftzeichnung auf Schulpapier: eine Glocke mit fremden Zeichen. Darunter Wellen, und unter den Wellen ein Auge. Oben zwölf Striche und ein Fragezeichen.',
    },
    farewell: {
      title: 'Brief an Jan',
      body: `*Nie abgeschickt. Das Papier ist weich vom vielen Falten:*

> Mein Junge, im März hat dich die See geholt, und ich habe dir das letzte Wort im Zorn gesagt.
>
> Nun höre ich dich jede Nacht, wenn ich läute. „Vater“, sagst du, „noch einmal.“ Ich läute, bis du vor mir stehst.
>
> Nur eines will mir nicht in den Kopf. Du hast mich nie Vater genannt. Immer nur **Oller**, dein Leben lang.`,
    },
  },
  notes: {
    start: {
      title: 'Erste Schritte',
      body: `Ein kurzer Abend für **vier Ermittler** (Call of Cthulhu, 1920er), etwa drei bis vier Stunden. Alles darf geändert werden. Es geht um Trauer, Ertrinken und Wasserleichen: Sprich vorher kurz darüber (Reiter *Spieler*, Linien und Schleier).

**Vor dem Spiel**

1. Reiter *Spieler*: Einladungslink kopieren und verschicken.
2. Sind alle da: Reiter *Charaktere*, Bogen öffnen, oben bei *Gehört zu* den Spieler wählen. Die Figur auf der Karte gehört dann auch ihm.
3. Weniger als vier? Übrige Figuren löschen und in **Was die Glocke rief** einen Ertrunkenen streichen.

**Im Spiel**

- Oben in diesem Reiter steht der **Ablaufplan**. Ein Klick zeigt die Szene, gibt das Handout frei oder beginnt den Kampf.
- Unten in der **Makroleiste** liegen fertige Stabilitätswürfe und Proben für die ganze Gruppe.
- Wechselt die Gruppe die Szene, zieht ein Spieler seine Figur auf den Ausgang: Alle kommen mit.

**Worum es geht**

Küster [[Harm Petersen]] verlor im März seinen Sohn Jan an die See. Im November fand er unter der Kapelle eine eingemauerte Glocke und ihren Klöppel. Seit er läutet, hört er Jans Stimme. Es ist nicht Jan. Es ist **der Horcher**, etwas Uraltes unter dem Watt, das mit jeder Nacht näher kommt und Ertrunkene vorausschickt. Heute um Mitternacht schlägt es dreizehn.

Lehrerin [[Wiebke Thomsen]] wollte den Klöppel stehlen. Petersen hat sie eingesperrt, nicht verletzt.

Weiter mit [[In der Möwe]]. Regeln in Kürze: [[Würfeln an diesem Abend]].`,
    },
    rules: {
      title: 'Würfeln an diesem Abend',
      body: `**Hinweise gehen nie verloren.** Was die Gruppe zum Weiterkommen braucht, findet sie ohne Wurf. Eine gelungene Probe bringt mehr: schneller, leiser, mit einer Einzelheit dazu.

**Misslungen?** Der Spieler darf den Wurf forcieren, wenn er sagt, was er anders macht. Geht das schief, wird es schlimmer: Rück die Uhr *Bis zum dreizehnten Schlag* ein Feld vor. Mehr dazu: [[Forcierter Wurf]].

**Stabilität** (Makroleiste, die Knöpfe fragen alle Spieler auf einmal):

- Leeres Grab: 0/1W3
- Ein Ertrunkener: 0/1W6, nur beim ersten
- Die Glocke schlägt: 1/1W4+1
- Der Horcher: 1W3/1W10

Wer 5 oder mehr auf einmal verliert, dem droht ein Anfall; der Spieltisch fragt danach. Siehe [[Stabilität verlieren]].

**Verletzte** versorgt Dr. Reinke: im Reiter *Gruppe* oder direkt im Protokoll. Siehe [[Wunden und Heilung]].`,
    },
    inn: {
      title: 'In der Möwe',
      body: `> Es riecht nach Torf und Grog. Fünf Gäste, und keiner redet. Die Wirtin stellt Gläser hin, bevor ihr bestellt habt. „Fräulein Thomsen? Die ist nicht da.“ Sie sieht dabei zur Uhr, nicht zu euch.

- **Gesche Ohlsen**, Wirtin, hat Angst und schämt sich dafür. Wiebke ging gestern Abend mit einer Laterne zur Kapelle und kam nicht zurück. Mit *Psychologie* merkt man: Sie wollte ihr nachgehen und hat sich nicht getraut.
- Wer nett bleibt oder *Überreden* schafft, bekommt den Zimmerschlüssel. Sonst: Tür knacken (GE) oder aufbrechen (ST).
- Wer mit den Gästen redet, hört ein Gerücht: [[Gerüchte in der Möwe]]. Falsch sind nur zwei: Wiebkes Truhe steht noch im Zimmer, und die Boje liegt seit Oktober im Hafen. Die Glocke hängt unter der Kapelle.
- **Wiebkes Zimmer**, hinten: Auf dem Tisch liegen [[Aus der Inselchronik]] und [[Wiebkes Tagebuch]]. Mit *Bibliotheksnutzung* fällt auf: Am Rand der Chronik ist neben der dreizehnten Nacht ein voller Mond gezeichnet. Heute ist Vollmond.
- Erzählt die Gruppe Gesche die Wahrheit, holt sie die Flinte ihres Mannes vom Haken: Beute *Flinte über dem Tresen* aufdecken.

Trödelt die Gruppe, rückt die Uhr vor. Bei drei Feldern sitzen die Gäste stumm am Fenster und sehen zur Kapelle.

Weiter mit [[Am Deich]].`,
    },
    chapel: {
      title: 'Am Deich',
      body: `> Der Mond steht rund hinter dem Nebel. Bei Flut müsste das Wasser rauschen. Es ist still, als hielte jemand den Atem an. Dann knirscht Kies.

Es ist Nacht: Stelle die Spielzeit (oben) auf etwa 22 Uhr, dann wird auch die Karte dunkel.

- **Friedhof:** Ein Grab ist offen, die Erde *von innen* aufgeworfen. Stabilitätswurf 0/1W3. *Verborgenes erkennen*: nasse Spuren führen zur Kapelle. Danach steigt ein Ertrunkener zwischen den Steinen auf: **Einer kommt über den Schlick**. Wegrennen ist klug, er ist langsam.
- **Küsterhaus:** unverschlossen, der Ofen kalt. Zwei Teller auf dem Tisch. Unter dem Kopfkissen der [[Brief an Jan]]. In der Seekiste liegt der Zweitschlüssel zur Kapelle.
- **Kapelle:** verschlossen, Petersen hat hinter sich abgesperrt. Zweitschlüssel, knacken (GE) oder aufbrechen (ST). Aufbrechen hört Petersen. Auf einer Bank liegt [[Wiebkes Zeichnung]].
- **Sakristei:** Neben einem abgerückten Schrank führt eine Treppe hinab, die auf keinem Plan steht. Ein Spieler zieht seine Figur darauf, dann steht die Gruppe in der Gruft.

Weiter mit [[Unter der Kapelle]].`,
    },
    crypt: {
      title: 'Unter der Kapelle',
      body: `> Die Stufen sind nass und nicht von Menschenfüßen ausgetreten. Unten hängt ein Ton in der Luft, zu tief, um ihn zu hören. Ihr spürt ihn in den Zähnen.

Petersen hat vorne Fackeln in die Wände gesteckt, dahinter ist es dunkel. Die Ermittler haben Taschenlampen, ihre Figuren leuchten schon.

- **Beinhaus:** Särge aus der alten Kirche. *Okkultismus* oder *Geschichte*: Alle Toten liegen mit dem Gesicht nach unten, damit sie nichts hören.
- **Gang:** knietiefes Wasser, schwieriges Gelände. Es steigt.
- **Verschlag:** verschlossen. Drinnen [[Wiebke Thomsen]], durchgefroren, bei Verstand. Figur sichtbar schalten. Sie weiß: *Der Klöppel hängt an einem Bolzen. Ohne ihn ist die Glocke stumm.*
- **Glockenhöhle:** Die Glocke hängt über schwarzem Wasser. Davor [[Harm Petersen]], das Seil in der Hand.

Nutze Erkundungsrunden: Die Szene würfelt dann auf [[Unruhe in der Gruft]]. Schlägt die Glocke, zeigt sie jedem etwas anderes: [[Was die Glocke zeigt]], dazu Stabilitätswurf 1/1W4+1.

Weiter mit [[Dreizehn Schläge]].`,
    },
    ending: {
      title: 'Dreizehn Schläge',
      body: `> „Noch einmal“, sagt der alte Mann, und seine Stimme bricht. „Dann ist er da.“ Hinter ihm bewegt sich das Wasser. Nicht wie Wellen. Wie ein Lid.

Sobald die Gruppe eingreift oder zögert, kommt **Was die Glocke rief**: zwei Ertrunkene sofort, ein dritter ab Runde 3. Petersen läutet weiter, **ein Schlag je Runde**; rück dafür die Uhr vor.

**Drei Wege, es zu beenden**

1. **Petersen erreichen.** *Überreden* gegen ihn. Wer den [[Brief an Jan]] kennt und fragt, wie Jan ihn genannt hat, bekommt einen Bonuswürfel oder schafft es ohne Wurf. Er lässt das Seil los und hilft.
2. **Den Klöppel lösen.** Durchs Wasser zur Glocke, dann *Mechanik* oder eine Probe auf Stärke. Käthes Werkzeug gibt einen Bonuswürfel.
3. **Petersen überwältigen.** Dann schwingt die Glocke noch zwei Runden nach, bis jemand das Seil hält.

Schweigt die Glocke, fallen die Ertrunkenen um, und das Wasser läuft ab.

**Ist die Uhr voll**, schlägt es dreizehn. Der Horcher öffnet das Auge: Stabilitätswurf 1W3/1W10. Die Höhle läuft voll, die Gruppe hat drei Runden bis zur Treppe. Wer den Klöppel jetzt noch löst, schließt das Auge wieder. Sonst ist Grauhörn am Morgen leer.

**Danach**

- Wiebke lebt: 1W6 Stabilität für alle. Die Glocke ist stumm: noch einmal 1W6. Petersen lebt: 1W3. Zusammen eintragen unter *Kampf → Belohnung verteilen*, zum Beispiel 2W6+1W3.
- Aufgaben im Reiter *Tagebuch* abhaken. Haken an Fertigkeiten steigern: [[Steigerungsphase]].
- Wohin mit dem Klöppel? Er ist warm und summt, wenn man ihn ans Ohr hält. Ein guter Anfang für den nächsten Abend.`,
    },
  },
  tables: {
    rumours: {
      name: 'Gerüchte in der Möwe',
      rows: [
        '„Der Küster kauft Lampenöl für drei. Dabei wohnt er allein, seit Jan fort ist.“',
        '„Meine Großmutter hat uns nachts Wachs in die Ohren getan. Nur bei Springflut.“',
        '„Das Fräulein ist mit einem vom Festland durchgebrannt.“',
        '„In der Kapelle war nie eine Glocke. Da ist ja nicht mal ein Turm.“',
        '„Das ist die Boje vor der Sandbank, die läutet so.“',
        '„Gestern stand einer am Deich. Triefnass. Ich habe ihn erkannt und bin gelaufen.“',
      ],
    },
    unrest: {
      name: 'Unruhe in der Gruft',
      rows: [
        '1–2: Das Wasser steigt eine Handbreit. Rück die Uhr ein Feld vor.',
        '3: Ein einzelner Glockenschlag, ganz nah. Eine Taschenlampe flackert und geht erst nach einem Klaps wieder an.',
        '4: Jemand flüstert den Namen eines Ermittlers. Die Stimme gehört einem Toten, den er kannte.',
        '5: Kratzen in einem Sarg. Es hört auf, sobald jemand hinhört.',
        '6: Eine nasse Hand hinterlässt ihren Abdruck an der Wand. Niemand steht dort.',
      ],
    },
    visions: {
      name: 'Was die Glocke zeigt',
      rows: [
        'Du stehst auf dem Meeresgrund und kannst atmen. Es kommt dir ganz richtig vor.',
        'Jemand, den du verloren hast, sitzt neben dir und hält dir den Platz frei.',
        'Der Himmel über dem Watt, vor den Menschen. Etwas fällt, und es fällt mit Absicht.',
        'Du siehst dich selbst von unten, durch schwarzes Wasser. Du bist sehr klein.',
        'Alle Gäste der Möwe stehen auf dem Deich und winken. Sie sind nass.',
        'Nichts. Nur Stille, und das sichere Wissen, dass jemand zuhört.',
      ],
    },
  },
  encounters: { grave: 'Einer kommt über den Schlick', finale: 'Was die Glocke rief' },
  quests: {
    teacher: {
      title: 'Wiebke finden',
      body: 'Wiebke Thomsen hat euch gerufen und ist seit gestern Abend verschwunden. Zuletzt ging sie zur Kapelle.',
    },
    bell: {
      title: 'Die Glocke zum Schweigen bringen',
      body: 'Heute um Mitternacht darf sie nicht dreizehn Mal schlagen.',
    },
  },
  clock: 'Bis zum dreizehnten Schlag',
  pins: {
    landlady: {
      title: 'Gesche Ohlsen',
      body: 'Wirtin, Mitte sechzig. Raue Schale, schlechtes Gewissen. Siehe [[In der Möwe]].',
    },
    room: {
      title: 'Wiebkes Zimmer',
      body: 'Verschlossen: Schlüssel von Gesche, knacken (GE) oder aufbrechen (ST). Auf dem Tisch [[Aus der Inselchronik]] und [[Wiebkes Tagebuch]]. Das Bett ist unberührt.',
    },
    grave: {
      title: 'Offenes Grab',
      body: 'Der Stein trägt den Namen von Oles Großvater. Die Erde ist von innen aufgeworfen. Stabilitätswurf 0/1W3, dann **Einer kommt über den Schlick**.',
    },
    chapel: {
      title: 'Kapelle',
      body: 'Kalt, ordentlich, kein Turm. Auf einer Bank [[Wiebkes Zeichnung]]. *Horchen*: Unter dem Boden schwappt Wasser.',
    },
    hut: {
      title: 'Küsterhaus',
      body: 'Zwei Teller, zwei Tassen, eine davon voller Seewasser. Unter dem Kopfkissen der [[Brief an Jan]].',
    },
    ossuary: {
      title: 'Beinhaus',
      body: 'Särge aus der versunkenen Kirche. Die Toten liegen mit dem Gesicht nach unten.',
    },
    cell: {
      title: 'Wiebke Thomsen',
      body: 'Sitzt im verschlossenen Verschlag: Figur sichtbar schalten. Sie braucht eine Decke und etwas Warmes, dann will sie mit.',
    },
    bell: {
      title: 'Glocke',
      body: 'Kein Rost, keine Naht. Die Zeichen bewegen sich, wenn man wegsieht. Der Klöppel hängt an einem Bolzen. Siehe [[Dreizehn Schläge]].',
    },
    sexton: {
      title: 'Harm Petersen',
      body: 'Er will niemandem etwas tun. Er will seinen Sohn. Schlüssel zum Verschlag am Gürtel. Kämpft er doch: Figur anklicken und in den Kampf aufnehmen.',
    },
  },
  regions: {
    leaveInn: 'Zur Kapelle',
    toInn: 'Zum Gasthof',
    toCrypt: 'Treppe hinab',
    toChapel: 'Treppe hinauf',
    surf: 'Brandung',
    flooded: 'Knietiefes Wasser',
    lake: 'Schwarzes Wasser',
  },
  loot: {
    shotgun: {
      title: 'Flinte über dem Tresen',
      items: [{ name: 'Schachtel Schrotpatronen', note: 'Zehn Stück, zwei davon feucht.' }],
    },
    chest: {
      title: 'Reisetruhe',
      items: [
        { name: 'Wachspfropfen', note: 'Für die Ohren. Ein Bonuswürfel gegen den Ton der Glocke.' },
        { name: 'Wolldecke', note: 'Kratzig, aber warm.' },
      ],
    },
    seaChest: {
      title: 'Seekiste',
      items: [
        { name: 'Zweitschlüssel zur Kapelle', note: 'Groß, schwarz, gut geölt.' },
        {
          name: 'Foto von Jan',
          note: 'Ein junger Mann lacht in die Kamera. Hinten steht: „Für den Ollen“.',
        },
      ],
    },
  },
  macros: {
    grave: 'Grab (Stabilität)',
    drowned: 'Ertrunkener (Stabilität)',
    bell: 'Schlag (Stabilität)',
    listener: 'Horcher (Stabilität)',
    spot: 'Verborgenes erkennen',
    listen: 'Horchen',
    library: 'Bibliotheksnutzung',
    psychology: 'Psychologie (verdeckt)',
    luck: 'Glück',
    unrest: 'Unruhe in der Gruft',
  },
  plan: {
    assign: 'Bögen den Spielern zuweisen (Charaktere → Gehört zu)',
    inn: 'Hier beginnt der Abend',
    welcome: 'Vorlesen und die Ermittler vorstellen lassen',
    letter: 'Den Brief haben alle dabei',
    rumours: 'Je Ermittler, der sich umhört, ein Gerücht',
    chronicle: 'Liegt in Wiebkes Zimmer',
    diary: 'Liegt daneben',
    chapel: 'Für alle zeigen, sobald die Gruppe am Deich ist',
    grave: 'Nach dem offenen Grab, erst Stabilität würfeln',
    farewell: 'Unter dem Kopfkissen im Küsterhaus',
    sketch: 'Auf einer Bank in der Kapelle',
    crypt: 'Für alle zeigen, sobald die Gruppe unten ist',
    visions: 'Beim Glockenschlag, je Ermittler eine Vision',
    finale: 'Wenn die Gruppe Petersen aufhalten will',
    ending: 'Drei Wege, Belohnung, Ausblick',
  },
};
