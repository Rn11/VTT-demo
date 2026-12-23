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
