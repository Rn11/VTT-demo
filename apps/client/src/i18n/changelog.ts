/** Text auf Deutsch und Englisch. */
type Both = readonly [de: string, en: string];

export interface Release {
  version: string;
  /** Tag der Veröffentlichung (ISO). */
  date: string;
  intro: Both;
  sections: readonly { title: Both; items: readonly Both[] }[];
}

/** Änderungsliste, neueste Ausgabe zuerst. Die deutsche Fassung steht auch in `CHANGELOG.md` (Test). */
export const RELEASES: readonly Release[] = [
  {
    version: '1.5.0',
    date: '2026-12-25',
    intro: [
      'Eigenes Material in jedem Abenteuer, eigene Klassen und Effekte, die mitrechnen, dazu Rudel mit einem Klick und ein Verzeichnis für Personen und Orte.',
      'Your own material in every adventure, custom classes and effects that count, packs that attack with one click and a directory of people and places.',
    ],
    sections: [
      {
        title: ['Eigenes Material und eigene Regeln', 'Your own material and rules'],
        items: [
          [
            'Eigene Monster, Zauber und Gegenstände aus anderen Abenteuern übernehmen oder als Datei sichern; Zauber und magische Gegenstände auch aus Text.',
            'Bring your own monsters, spells and items over from other adventures or save them as a file; spells and magic items also from text.',
          ],
          [
            'Eigene Klassen, Unterklassen, Völker und Hintergründe für D&D 5e, auch als Kopie aus dem SRD. Erstellung und Aufstieg bieten sie an.',
            'Custom classes, subclasses, species and backgrounds for D&D 5e, also as a copy from the SRD. Creation and level up offer them.',
          ],
          [
            'Effekte mit Folgen: Bonus, Vorteil, RK, Bewegung, Schaden oder Heilung je Runde rechnen mit und lassen sich als Vorlage speichern.',
            'Effects with consequences: bonuses, advantage, AC, speed, damage or healing per round are applied for you and can be saved as templates.',
          ],
          [
            'Eigene Bogen-Vorlagen rechnen: Felder aus anderen Feldern, Würfe mit mehreren Werten, Auswahlfelder.',
            'Custom sheet templates calculate: fields from other fields, rolls with several values, choice fields.',
          ],
        ],
      },
      {
        title: ['Kampf', 'Combat'],
        items: [
          [
            'Rudel: Gleiche Monster einer Gruppe greifen mit einem Klick an, das Protokoll fasst zusammen. TP auf Wunsch gewürfelt.',
            'Packs: identical monsters in a group attack with one click and the log sums it up. HP can be rolled.',
          ],
          [
            'Gesetzte Monster auffrischen: Änderungen am Eintrag ziehen nach, laufende TP und von Hand Geändertes bleiben.',
            'Refresh placed monsters: changes to the entry carry over, current HP and manual edits stay.',
          ],
          [
            'Figuren mit bis zu acht Bildern, umschaltbar im Kartenmenü.',
            'Tokens with up to eight images, switched from the map menu.',
          ],
          [
            'Echte Würfel auch für Wiederwürfe, Folgewürfe, Trefferwürfel und TP beim Aufstieg.',
            'Real dice also for rerolls, follow-up rolls, hit dice and HP on level up.',
          ],
        ],
      },
      {
        title: ['D&D 5e', 'D&D 5e'],
        items: [
          [
            'Weitere Kampfmerkmale wirken mit, etwa Taktischer Meister, Wilder Angreifer und Göttliche Macht; der waffenlose Schlag steht allen offen.',
            'More combat features take effect, such as Tactical Master, Savage Attacker and Channel Divinity; everyone can make an unarmed strike.',
          ],
          [
            'Aufstieg 2024 fragt alles ab, was die Stufe bringt; „Das stille Mühlrad“ gibt es auch mit Helden von 2024.',
            'The 2024 level up asks for everything the level brings; “The Silent Millwheel” also comes with 2024 heroes.',
          ],
          [
            'Beschworene Wesen mit Werten je Zaubergrad, Gegenzauber und Verwandlung nach den Regeln von 2024.',
            'Summoned creatures scale with the spell level; Counterspell and Polymorph follow the 2024 rules.',
          ],
        ],
      },
      {
        title: ['Vorbereiten', 'Preparing'],
        items: [
          [
            'Personen und Orte: ein Verzeichnis, das die Spielleitung Eintrag für Eintrag aufdeckt und alle ergänzen.',
            'People and places: a directory the game master reveals entry by entry and everyone can add to.',
          ],
          [
            'Texte aus Markdown einlesen, auch als ZIP aus Obsidian, und Notizen wieder als Markdown sichern.',
            'Read in Markdown texts, also as a ZIP from Obsidian, and save notes as Markdown again.',
          ],
          [
            'Passwort ändern, andere Geräte abmelden und ein vergessenes Passwort auf dem Server zurücksetzen.',
            'Change your password, sign out other devices and reset a forgotten password on the server.',
          ],
        ],
      },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-24',
    intro: [
      'Die Regeln von D&D 2024 als Wahl, zaubernde Monster, eigene Notizen für Spieler und Karten, die beim Hineinziehen zur Szene werden.',
      'The D&D 2024 rules as an option, spellcasting monsters, private notes for players and maps that turn into scenes when you drop them in.',
    ],
    sections: [
      {
        title: ['D&D 5e mit den Regeln von 2024', 'D&D 5e with the 2024 rules'],
        items: [
          [
            'Je Abenteuer wählbar: Regeln von 2014 oder 2024 (SRD 5.2.1), gleich beim Anlegen oder später im SL-Schirm. Bestehende Abenteuer bleiben auf 2014.',
            'Choose per adventure: 2014 or 2024 rules (SRD 5.2.1), right when you create it or later on the GM screen. Existing adventures stay on 2014.',
          ],
          [
            'Geführte Erstellung und Aufstieg mit Hintergründen, Talenten, Spezies und zwölf Klassen.',
            'Guided creation and level up with backgrounds, feats, species and twelve classes.',
          ],
          [
            'Waffenbeherrschung und die neuen Klassenmerkmale wirken im Kampf von selbst mit.',
            'Weapon mastery and the new class features take effect in combat.',
          ],
          [
            'Kompendium 2024: 330 Monster, Zauber und Ausrüstung; Begegnungen rechnen mit dem neuen EP-Budget.',
            '2024 compendium: 330 monsters, spells and equipment; encounters use the new XP budget.',
          ],
        ],
      },
      {
        title: ['Kampf', 'Combat'],
        items: [
          [
            'Monster zaubern: Jeder Zauber aus dem Werteblock hat einen Knopf mit SG, Plätzen und Tagesvorrat.',
            'Monsters cast spells: every spell in the stat block has a button with DC, slots and daily uses.',
          ],
          [
            'Monsterangriffe stoßen um, packen und setzen fest, ohne dass jemand den Zustand einträgt. Aktionen, die nur einen Rettungswurf verlangen, haben einen Knopf.',
            'Monster attacks knock prone, grapple and restrain without anyone entering the condition. Actions that only call for a saving throw have a button.',
          ],
          [
            'Liegt die Figur am Zug, steht sie per Knopf auf; das kostet die halbe Bewegungsrate.',
            'If the active creature is prone, a button makes it stand up for half its speed.',
          ],
          [
            'Waffen mit Reichweite treffen auch 3 m weit; beim Ziehen zeigt ein Rahmen, wer erreichbar ist.',
            'Reach weapons hit 10 ft away; while dragging, an outline shows who is in reach.',
          ],
          [
            'Echte Würfel gelten jetzt überall, auch für die Spielleitung.',
            'Real dice now work everywhere, for the game master too.',
          ],
        ],
      },
      {
        title: ['Vorbereiten und mitschreiben', 'Preparing and taking notes'],
        items: [
          [
            'Kartendateien auf den Tisch ziehen: Jede wird zur Szene, Raster und Wände schlägt der Spieltisch vor.',
            'Drag map files onto the table: each becomes a scene, with grid and walls suggested.',
          ],
          [
            'Eigene Notizen für Spieler: privat, auf Wunsch mit der Spielleitung geteilt.',
            'Private notes for players, shared with the game master if they like.',
          ],
        ],
      },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-24',
    intro: [
      'Am echten Tisch: Tisch-Bildschirm, eigene Würfel und Vertretung; dazu Monster aus eigenem Text und NSC im Gespräch.',
      'For the real table: a table screen, your own dice and stand-ins, plus monsters from your own text and NPCs in conversation.',
    ],
    sections: [
      {
        title: ['Am selben Tisch', 'At the same table'],
        items: [
          [
            'Tisch-Bildschirm für Fernseher oder Beamer: Felder in echter Größe für Miniaturen, Ausschnitt und Drehung steuert die Spielleitung; jedes Gerät merkt sich, von welcher Kante es lesbar ist.',
            'Table screen for a TV or projector: squares in real size for miniatures, the game master controls view and rotation; each device remembers which edge it is readable from.',
          ],
          [
            'Echte Würfel: Wer selbst würfelt, trägt die Augen ein, der Server rechnet den Rest.',
            'Real dice: roll them yourself and enter the numbers, the server does the rest.',
          ],
          [
            'Vertretung: Fehlt jemand, spielt ein Mitspieler oder die Spielleitung den Charakter mit. Es endet von selbst mit dem Abend.',
            'Stand-in: if someone is missing, another player or the game master plays the character. It ends on its own with the session.',
          ],
          [
            'NSC im Gespräch: Sprechblase über der Figur oder groß mit Porträt, dazu ein Schnellwechsel zwischen den NSC der Szene.',
            'NPCs in conversation: a speech bubble above the token or large with a portrait, plus a quick switch between the NPCs of the scene.',
          ],
        ],
      },
      {
        title: ['Regeln', 'Rules'],
        items: [
          [
            'Monster aus Text: Werteblock aus dem eigenen Buch einfügen, daraus wird ein ausgefüllter Eintrag (D&D 5e, Shadowdark).',
            'Monsters from text: paste a stat block from your own book and get a filled-in entry (D&D 5e, Shadowdark).',
          ],
          [
            'Massen-Heilung und Leben bewahren verteilen ihre Punkte frei auf die Verbündeten.',
            'Mass Heal and Preserve Life distribute their points freely among allies.',
          ],
          [
            'D&D 5e: Tollkühner Angriff, Brutaler kritischer Treffer, Verbessertes Göttliches Niederstrecken, Geheiligte Waffe und Natürliche Erholung wirken von selbst mit.',
            'D&D 5e: Reckless Attack, Brutal Critical, Improved Divine Smite, Sacred Weapon and Natural Recovery now take effect in play.',
          ],
          [
            'Proben auf eigene Fertigkeitszeilen; Schriftrollen verlangen eine Probe, wo die Regeln es wollen.',
            'Checks on your own skill lines; scrolls require a check where the rules call for it.',
          ],
        ],
      },
      {
        title: ['Karte', 'Map'],
        items: [
          [
            'Mehrere Figuren, Objekte und Lichter gemeinsam ziehen, kopieren, sperren und löschen; Kontextmenü auch für Objekte, Lichter und Türen.',
            'Move, copy, lock and delete several tokens, objects and lights together; context menu for objects, lights and doors too.',
          ],
          [
            'Sprechblasen bleiben unter der Zugleiste lesbar.',
            'Speech bubbles stay readable below the turn order.',
          ],
        ],
      },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-23',
    intro: [
      'Ein zweiter Probeabend: Heilung mit Ziel, Kampf am Handy und freie Sicht für die Spielleitung.',
      'A second test evening: healing with targets, combat on the phone and a clear view for the game master.',
    ],
    sections: [
      {
        title: ['Regeln', 'Rules'],
        items: [
          [
            'Heilzauber und Tränke merken sich ihre Ziele; ein Klick schreibt die Punkte gut, der Zaubermodifikator zählt von selbst mit.',
            'Healing spells and potions remember their targets; one click applies the points, and the spellcasting modifier is added automatically.',
          ],
          [
            'Call of Cthulhu und Delta Green: Die Belohnung verteilt Stabilität, je Kopf gewürfelt.',
            'Call of Cthulhu and Delta Green: rewards hand out Sanity, rolled for each character.',
          ],
        ],
      },
      {
        title: ['Karte', 'Map'],
        items: [
          [
            'In dunklen Szenen sehen Spieler ohne eigene Figur nur, was die Gruppe sieht.',
            'In dark scenes, players without a token of their own see only what the group sees.',
          ],
          [
            'Die Karte lädt bei wackliger Verbindung von selbst nach und bleibt nicht mehr leer.',
            'The map loads again by itself on a shaky connection and no longer stays blank.',
          ],
          [
            'Nach einem Übergang steht die Gruppe genau auf den Feldern.',
            'After a passage the group stands exactly on the grid cells.',
          ],
        ],
      },
      {
        title: ['Am Tisch', 'At the table'],
        items: [
          [
            'Am Handy erscheint der eigene Wurf kurz über der Karte, auch die eigene Abwehr und jeder Schuss einer Salve; ein Knopf springt zur eigenen Figur.',
            'On the phone your own roll appears briefly above the map, including your own defense and every shot of a series; a button jumps to your token.',
          ],
          [
            'Neues Gerät oder Browserdaten gelöscht? „Ich war schon dabei“ führt nach Bestätigung der Spielleitung zurück an den eigenen Platz.',
            'New device or cleared browser data? “I was here before” brings you back to your seat once the game master confirms.',
          ],
          [
            'Zugleiste und Gegnerzug weichen am Laptop aus und klappen ein.',
            'On laptops the turn order and the enemy’s turn make room and can be collapsed.',
          ],
          [
            'Hinweise zum Szenenwechsel nennen die richtige Szene.',
            'Notices about scene changes name the right scene.',
          ],
        ],
      },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-23',
    intro: [
      'Regeln, die am Tisch noch Handarbeit waren, und ein zweites fertiges Abenteuer.',
      'Rules that still took manual work at the table, and a second ready-made adventure.',
    ],
    sections: [
      {
        title: ['Regeln', 'Rules'],
        items: [
          [
            'D&D 5e: Klassenmerkmale im Kampf (Kampfrausch, Hinterhältiger Angriff, Niederstrecken), Kampfstile, Metamagie, Ki, Untote vertreiben und Arkane Erholung.',
            'D&D 5e: class features in combat (rage, sneak attack, smite), fighting styles, metamagic, ki, turn undead and arcane recovery.',
          ],
          [
            'Magische Gegenstände bleiben unerkannt, bis jemand sie bestimmt; Stäbe mit mehreren Zaubern, jeder Zauber auch als Schriftrolle.',
            'Magic items stay unidentified until someone identifies them; staves with several spells, and any spell as a scroll.',
          ],
          [
            'Call of Cthulhu und Delta Green: Manöver, Zielen, Feuerstöße, in Deckung werfen, Erste Hilfe, Medizin, Behandlung und Realitätsprüfung.',
            'Call of Cthulhu and Delta Green: maneuvers, aiming, bursts, diving for cover, first aid, medicine, treatment and reality checks.',
          ],
          [
            'Call of Cthulhu: weitere Fertigkeiten mit Steigerungshaken, Alter mit Folgen in der Erstellung.',
            'Call of Cthulhu: additional skills with improvement ticks, age and its effects in character creation.',
          ],
          [
            'Shadowdark: Konzentrationsprobe zu Beginn jedes eigenen Zugs.',
            'Shadowdark: focus check at the start of each of your turns.',
          ],
          [
            'Mörk Borg: Verbessern nach dem Abenteuer, Waffenbruch, Traglast und wirksame Gaben der Klassen.',
            'Mörk Borg: improving after the adventure, broken weapons, encumbrance and class gifts that take effect.',
          ],
        ],
      },
      {
        title: ['Karte und Reisen', 'Map and travel'],
        items: [
          [
            'Offene Gruben, Mauern und Balkone zum Hinunterstoßen, Druckplatten und Truhen mit eingebauter Falle.',
            'Open pits, walls and balconies to push foes off, pressure plates and chests with a built-in trap.',
          ],
          [
            'Hunger und Rationen auf Reisen, Jagen unterwegs, Tagesmarsch über mehrere Überlandkarten.',
            'Hunger and rations on journeys, hunting along the way, a day’s march across several overland maps.',
          ],
        ],
      },
      {
        title: ['Am Tisch', 'At the table'],
        items: [
          [
            'Einstiegsabenteuer für Call of Cthulhu: „Die Glocke unter dem Watt“ mit vier fertigen Ermittlern.',
            'Starter adventure for Call of Cthulhu: “The Bell Beneath the Flats” with four ready-made investigators.',
          ],
          [
            'Am Handy bleiben alle Werkzeuge der Spielleitung erreichbar, auch wenn eine Fortschrittsuhr läuft.',
            'On the phone, every game master tool stays within reach even while a progress clock is running.',
          ],
          [
            'Eine vorbereitete Begegnung nimmt die Helden gleich mit in den Kampf; wer am Boden liegt, ist für alle zu sehen.',
            'A prepared encounter brings the heroes into the fight right away; everyone can see who is down.',
          ],
          [
            'Mehr Platz für das Protokoll auf Laptops, die Karte passt neben die Werkzeuge, und Hinweise zeigen Szenenwechsel der Gruppe, Verbindung und neue Version.',
            'More room for the log on laptops, the map fits beside the tools, and notices show the party changing scenes, connection loss and a new version.',
          ],
        ],
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-23',
    intro: [
      'Die erste fertige Ausgabe: ein ganzer Spielabend mit fünf Regelwerken, am Rechner und am Handy.',
      'The first finished release: a whole evening of play with five rule systems, on desktop and phone.',
    ],
    sections: [
      {
        title: ['Karte', 'Map'],
        items: [
          [
            'Szenen mit Stockwerken, Nebel, Licht, Wänden, Türen und Sichtlinien; jeder sieht nur, was die eigene Figur sieht.',
            'Scenes with floors, fog, light, walls, doors and lines of sight; everyone sees only what their token sees.',
          ],
          [
            'Karten malen, Zufallsverliese erzeugen, Dungeondraft-Karten einlesen und Wände aus dem Kartenbild vorschlagen lassen.',
            'Paint maps, generate random dungeons, import Dungeondraft maps and get walls suggested from the map image.',
          ],
          [
            'Truhen, Fallen, Geheimtüren, Hebel und Händler zum Anfassen; Reisen über die Überlandkarte.',
            'Chests, traps, secret doors, levers and shops to interact with; journeys across the overland map.',
          ],
        ],
      },
      {
        title: ['Regeln', 'Rules'],
        items: [
          [
            'D&D 5e: Kampf, Zauber, Zustände, Rast und Stufenaufstieg laufen weitgehend von selbst; Kompendium aus dem SRD 5.1.',
            'D&D 5e: combat, spells, conditions, rests and level-ups run largely on their own; compendium from the SRD 5.1.',
          ],
          [
            'Call of Cthulhu und Delta Green: vergleichende Proben, Wunden, Stabilität, Wahnsinn, Bindungen und Zeit zwischen den Einsätzen.',
            'Call of Cthulhu and Delta Green: opposed checks, wounds, sanity, madness, bonds and downtime between missions.',
          ],
          [
            'Shadowdark: Zauberproben, Sterbeuhr, brennende Fackeln und Erkundungsrunden.',
            'Shadowdark: spellcasting checks, death timer, burning torches and crawling rounds.',
          ],
          [
            'Mörk Borg: Abwehrwürfe, Omen, Zerbrochen, Kräfte und Moral.',
            'Mörk Borg: defence rolls, omens, broken, powers and morale.',
          ],
          [
            'Geführte Charaktererstellung für alle fünf Regelwerke, eigene Bogen-Vorlagen für jedes andere.',
            'Guided character creation for all five rule systems, custom sheet templates for any other.',
          ],
        ],
      },
      {
        title: ['Am Tisch', 'At the table'],
        items: [
          [
            'Einstiegsabenteuer „Das stille Mühlrad“ mit vier fertigen Helden zum sofortigen Losspielen.',
            'Starter adventure “The Silent Millwheel” with four ready-made heroes, playable right away.',
          ],
          [
            'Handouts, Bühne, Musik, Klangbrett, Kalender, Terminplanung, zweite Spielleitung und X-Karte.',
            'Handouts, stage, music, soundboard, calendar, session planning, second game master and X-card.',
          ],
          [
            'Als App auf dem Handy, größere Schrift, hoher Kontrast; Oberfläche auf Deutsch und Englisch.',
            'As an app on the phone, larger text, high contrast; interface in German and English.',
          ],
        ],
      },
      {
        title: ['Neu beim Aktualisieren', 'New when updating'],
        items: [
          [
            'Braucht eine neue Version einen Umbau der Datenbank, legt der Server vorher von selbst eine Sicherung an.',
            'If a new version needs to change the database, the server makes a backup first, on its own.',
          ],
          [
            'Versionsnummer und diese Änderungsliste stehen in der Übersicht und im Menü „Mehr“.',
            'The version number and this list of changes are on the overview page and in the “More” menu.',
          ],
        ],
      },
    ],
  },
];
