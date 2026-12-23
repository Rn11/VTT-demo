import type { MbAbility } from './mb-rules';
import type { MbGearKey } from './mb-compendium-data';
import type { Name } from './levelup-data';

/**
 * Daten für die geführte Mörk-Borg-Erstellung. Klassen, Gaben, Gebrechen und Namen sind selbst
 * ausgedacht und geschrieben (inoffiziell, kompatibel); übernommen ist nur die Mechanik (3W6 je
 * Fähigkeit, Würfel für TP, Omen, Silber, Waffe und Rüstung).
 */

export const MB_ABILITY_KEYS = [
  'strength',
  'agility',
  'presence',
  'toughness',
] as const satisfies readonly MbAbility[];
export const MB_ABILITY_NAMES: Readonly<Record<MbAbility, Name>> = {
  strength: ['Stärke', 'Strength'],
  agility: ['Gewandtheit', 'Agility'],
  presence: ['Präsenz', 'Presence'],
  toughness: ['Zähigkeit', 'Toughness'],
};

export const MB_CLASS_KEYS = [
  'nobody',
  'gravedigger',
  'gallowsbird',
  'ashmonk',
  'butcher',
  'bogwitch',
  'debtknight',
] as const;
export type MbClassKey = (typeof MB_CLASS_KEYS)[number];

/** Gabe der Klasse: Zeile im Inventar oder unter den Fähigkeiten. */
export interface MbGift {
  kind: 'item' | 'ability';
  name: Name;
  note: Name;
  roll?: string;
  uses?: number;
}

export interface MbClass {
  name: Name;
  text: Name;
  /** Aufschlag auf die Wurfsumme je Fähigkeit. */
  adjust: Partial<Record<MbAbility, number>>;
  /** Zwei frei gewählte Fähigkeiten bekommen einen Aufschlag. */
  boosts?: boolean;
  hpDie: number;
  omenDie: number;
  /** So weit reicht der Wurf auf die Waffenliste (1–10) bzw. Rüstungsliste (1–4, 1 = keine). */
  weaponDie: 4 | 6 | 8 | 10;
  armorDie: 1 | 2 | 3 | 4;
  /** Silber: so viele W6 × 10. */
  silverDice: number;
  /** Schriftrollen von Anfang an. */
  powers?: number;
  gifts: readonly MbGift[];
}

export const MB_GIFT_SIDES = 4;

export const MB_CLASSES: Readonly<Record<MbClassKey, MbClass>> = {
  nobody: {
    name: ['Niemand', 'Nobody'],
    text: [
      'Keine Klasse, keine Gabe, keine Erwartungen. Zwei Fähigkeiten deiner Wahl sind besser.',
      'No class, no gift, no expectations. Two abilities of your choice are better.',
    ],
    adjust: {},
    boosts: true,
    hpDie: 8,
    omenDie: 2,
    weaponDie: 10,
    armorDie: 4,
    silverDice: 2,
    gifts: [],
  },
  gravedigger: {
    name: ['Pestgräber', 'Plague digger'],
    text: [
      'Hat mehr Freunde unter der Erde als darüber und war bei allen dabei.',
      'Has more friends below ground than above it and was there for all of them.',
    ],
    adjust: { toughness: 2, presence: -1 },
    hpDie: 8,
    omenDie: 2,
    weaponDie: 8,
    armorDie: 3,
    silverDice: 2,
    gifts: [
      {
        kind: 'item',
        name: ['Geweihter Spaten', 'Consecrated spade'],
        note: [
          'Nahkampfwaffe · W8. Tote, die damit begraben werden, bleiben liegen.',
          'Melee weapon · d8. The dead buried with it stay down.',
        ],
        roll: '1d8',
      },
      {
        kind: 'ability',
        name: ['Seuchenfest', 'Plague-proof'],
        note: [
          'Wunden entzünden sich nicht, Krankheiten gehen vorbei.',
          'Wounds never get infected, diseases pass by.',
        ],
      },
      {
        kind: 'ability',
        name: ['Letztes Gespräch', 'Last conversation'],
        note: [
          'Einmal am Tag beantwortet ein Toter, den du berührst, eine Frage. Ungern.',
          'Once per day a dead person you touch answers one question. Reluctantly.',
        ],
        uses: 1,
      },
      {
        kind: 'item',
        name: ['Glas mit Grabmaden', 'Jar of grave maggots'],
        note: [
          'Säubern eine Wunde: heilt 1W6 TP und stoppt eine Entzündung.',
          'Clean a wound: heals 1d6 HP and stops an infection.',
        ],
        roll: '1d6',
        uses: 3,
      },
    ],
  },
  gallowsbird: {
    name: ['Galgenvogel', 'Gallows bird'],
    text: [
      'Wurde schon einmal gehenkt. Der Strick riss, das Urteil gilt weiter.',
      'Was hanged once before. The rope snapped, the sentence stands.',
    ],
    adjust: { agility: 2, toughness: -1 },
    hpDie: 6,
    omenDie: 2,
    weaponDie: 8,
    armorDie: 2,
    silverDice: 1,
    gifts: [
      {
        kind: 'item',
        name: ['Der gerissene Strick', 'The snapped rope'],
        note: [
          'Einmal am Tag gelingt damit eine Probe auf Klettern oder Entkommen von selbst.',
          'Once per day a test to climb or escape succeeds on its own.',
        ],
        uses: 1,
      },
      {
        kind: 'ability',
        name: ['Aus dem Rücken', 'From behind'],
        note: [
          'Wer dich nicht bemerkt hat, nimmt beim ersten Treffer 1W6 Schaden mehr.',
          'Anyone who has not noticed you takes 1d6 more damage from your first hit.',
        ],
        roll: '1d6',
      },
      {
        kind: 'item',
        name: ['Henkersschlüssel', 'Hangman’s key'],
        note: [
          'Öffnet einmal am Tag ein Schloss, das ein Gesetz verriegelt hat.',
          'Once per day opens a lock that was locked by law.',
        ],
        uses: 1,
      },
      {
        kind: 'ability',
        name: ['Viele Gesichter', 'Many faces'],
        note: [
          'Mit fremden Kleidern hält man dich für deren Besitzer, bis du sprichst.',
          'In someone’s clothes you pass for their owner until you speak.',
        ],
      },
    ],
  },
  ashmonk: {
    name: ['Aschenmönch', 'Ash monk'],
    text: [
      'Das Kloster brannte. Seither spricht das Feuer, und es hat gute Argumente.',
      'The abbey burned. Since then the fire speaks, and it argues well.',
    ],
    adjust: { presence: 2, strength: -1 },
    hpDie: 6,
    omenDie: 4,
    weaponDie: 6,
    armorDie: 2,
    silverDice: 2,
    powers: 1,
    gifts: [
      {
        kind: 'item',
        name: ['Brandbibel', 'Scorched bible'],
        note: [
          'Einmal am Tag vorlesen: Wer zuhört, würfelt die nächste Moral mit 2 weniger.',
          'Read aloud once per day: listeners’ next morale value counts as 2 lower.',
        ],
        uses: 1,
      },
      {
        kind: 'item',
        name: ['Weihrauchkessel', 'Censer'],
        note: [
          'Nahkampfwaffe · W6. Der Rauch vertreibt Ungeziefer und Gäste.',
          'Melee weapon · d6. The smoke drives off vermin and guests.',
        ],
        roll: '1d6',
      },
      {
        kind: 'ability',
        name: ['Glutträger', 'Ember bearer'],
        note: [
          'Du hältst glühende Kohle in der Hand, ohne dich zu verbrennen, und entzündest alles Trockene.',
          'You hold glowing coals without burning and light anything dry.',
        ],
      },
      {
        kind: 'ability',
        name: ['Schweigegelübde', 'Vow of silence'],
        note: [
          'Nach einem Tag ohne ein Wort gelingt die erste Probe auf Präsenz von selbst.',
          'After a day without a word your first Presence test succeeds on its own.',
        ],
        uses: 1,
      },
    ],
  },
  butcher: {
    name: ['Schlachtknecht', 'Slaughterhand'],
    text: [
      'Erst Vieh, dann Krieg. Der Unterschied war kleiner als erhofft.',
      'First cattle, then war. The difference was smaller than hoped.',
    ],
    adjust: { strength: 2, agility: -1, presence: -1 },
    hpDie: 10,
    omenDie: 2,
    weaponDie: 10,
    armorDie: 4,
    silverDice: 2,
    gifts: [
      {
        kind: 'item',
        name: ['Fleischerhaken', 'Meat hook'],
        note: [
          'Nahkampfwaffe · W6. Zieht einen Getroffenen direkt zu dir.',
          'Melee weapon · d6. Drags whoever it hits right up to you.',
        ],
        roll: '1d6',
      },
      {
        kind: 'ability',
        name: ['Dicke Haut', 'Thick hide'],
        note: [
          'Einmal je Kampf zählt ein Treffer gegen dich nur 1 Schaden.',
          'Once per fight a hit against you deals only 1 damage.',
        ],
        uses: 1,
      },
      {
        kind: 'ability',
        name: ['Blutrausch', 'Blood frenzy'],
        note: [
          'Hast du einen Gegner getötet, greifst du sofort noch einmal an. Einmal je Kampf.',
          'After killing an enemy you attack again at once. Once per fight.',
        ],
        uses: 1,
      },
      {
        kind: 'item',
        name: ['Namenlose Wurst', 'Nameless sausage'],
        note: [
          'Heilt 1W4 TP. Fragen nach dem Inhalt verderben die Wirkung.',
          'Heals 1d4 HP. Asking what is in it spoils the effect.',
        ],
        roll: '1d4',
        uses: 4,
      },
    ],
  },
  bogwitch: {
    name: ['Moorkundige', 'Bog-wise'],
    text: [
      'Kennt jedes Kraut beim Namen und jede Leiche im Moor beim Vornamen.',
      'Knows every herb by name and every body in the bog by first name.',
    ],
    adjust: { toughness: 1, presence: 1, strength: -2 },
    hpDie: 6,
    omenDie: 2,
    weaponDie: 6,
    armorDie: 2,
    silverDice: 1,
    gifts: [
      {
        kind: 'item',
        name: ['Bitterwurz', 'Bitterroot'],
        note: ['Heilt 1W6 TP und schmeckt nach Reue.', 'Heals 1d6 HP and tastes of regret.'],
        roll: '1d6',
        uses: 4,
      },
      {
        kind: 'item',
        name: ['Krötenschleim', 'Toad slime'],
        note: [
          'Auf eine Klinge gestrichen macht der nächste Treffer 1W6 Schaden mehr.',
          'Smeared on a blade, the next hit deals 1d6 more damage.',
        ],
        roll: '1d6',
        uses: 3,
      },
      {
        kind: 'ability',
        name: ['Irrlichtfreund', 'Friend of wisps'],
        note: [
          'Ein Irrlicht folgt dir und leuchtet wie eine Kerze. Es will nie nach Hause.',
          'A wisp follows you, shining like a candle. It never wants to go home.',
        ],
      },
      {
        kind: 'item',
        name: ['Schlafmohnpfeife', 'Poppy pipe'],
        note: [
          'Wer den Rauch einatmet, schafft Zähigkeit DR 12 oder schläft eine Stunde.',
          'Anyone breathing the smoke tests Toughness DR 12 or sleeps for an hour.',
        ],
        uses: 2,
      },
    ],
  },
  debtknight: {
    name: ['Schuldenritter', 'Debt knight'],
    text: [
      'Der Titel ist echt, das Schloss verpfändet, das Pferd aufgegessen.',
      'The title is real, the castle pawned, the horse eaten.',
    ],
    adjust: { strength: 1, presence: 1, toughness: -2 },
    hpDie: 8,
    omenDie: 2,
    weaponDie: 10,
    armorDie: 4,
    silverDice: 4,
    gifts: [
      {
        kind: 'item',
        name: ['Ahnenschwert', 'Ancestral sword'],
        note: [
          'Nahkampfwaffe · W8. Die Gläubiger suchen danach.',
          'Melee weapon · d8. The creditors are looking for it.',
        ],
        roll: '1d8',
      },
      {
        kind: 'item',
        name: ['Siegelring', 'Signet ring'],
        note: [
          'Einmal am Tag glaubt dir ein Amtsträger eine Lüge.',
          'Once per day an official believes one of your lies.',
        ],
        uses: 1,
      },
      {
        kind: 'ability',
        name: ['Treuer Knappe', 'Loyal squire'],
        note: [
          'Trägt dein Gepäck, 4 TP, unbewaffnet. Glaubt noch an dich.',
          'Carries your luggage, 4 HP, unarmed. Still believes in you.',
        ],
      },
      {
        kind: 'ability',
        name: ['Haltung bewahren', 'Keep countenance'],
        note: [
          'Einmal am Tag eine Probe gegen Furcht oder Schmerz von selbst bestehen.',
          'Once per day automatically pass a test against fear or pain.',
        ],
        uses: 1,
      },
    ],
  },
};

/** Behälter (1W6); null = nichts als die eigenen Hände. */
export const MB_CONTAINERS: readonly (MbGearKey | null)[] = [
  null,
  'sack',
  'sack',
  'backpack',
  'pannier',
  'barrow',
];
/** Ergebnis der Fundlisten: Gegenstand oder eine Schriftrolle. */
export type MbFind = MbGearKey | 'scrollBlack' | 'scrollWhite';
/** Werkzeug (1W12). */
export const MB_TOOLS: readonly MbFind[] = [
  'rope',
  'torch',
  'lantern',
  'hooks',
  'crowbar',
  'picks',
  'trap',
  'salve',
  'fire-oil',
  'shield',
  'chalk',
  'scrollBlack',
];
/** Kurioses (1W12). */
export const MB_ODDITIES: readonly MbFind[] = [
  'mirror',
  'tooth',
  'ravens-foot',
  'black-brew',
  'donkey',
  'salve',
  'chalk',
  'torch',
  'rope',
  'shield',
  'fire-oil',
  'scrollWhite',
];
/** Fackeln kommen zu mehreren. */
export const MB_TORCH_COUNT = 4;

/** Gebrechen des Körpers (1W20). */
export const MB_BODIES: readonly Name[] = [
  [
    'Ein Auge ist milchig und sieht manchmal gestern.',
    'One eye is milky and sometimes sees yesterday.',
  ],
  ['Die Haut schält sich wie Birkenrinde.', 'Your skin peels like birch bark.'],
  [
    'Zwei Finger fehlen, die Hand zählt sie trotzdem mit.',
    'Two fingers are missing; the hand still counts them.',
  ],
  ['Der Atem riecht nach nassem Keller.', 'Your breath smells of wet cellar.'],
  ['Zähne in zwei Reihen, keine davon gerade.', 'Two rows of teeth, neither of them straight.'],
  [
    'Der Rücken ist so krumm, dass du deine Knie gut kennst.',
    'Your back is so bent that you know your knees well.',
  ],
  ['Eine Wunde am Bauch schließt sich nie ganz.', 'A wound on your belly never quite closes.'],
  ['Kein einziges Haar, nicht einmal Wimpern.', 'Not a single hair, not even eyelashes.'],
  ['Die Ohren hat ein Hund gefressen. Du hörst trotzdem.', 'A dog ate your ears. You hear anyway.'],
  [
    'Ein Bein ist kürzer, der Schuh dazu geliehen.',
    'One leg is shorter, and the boot for it is borrowed.',
  ],
  [
    'Die Adern sind schwarz und treten beim Lachen hervor.',
    'Your veins are black and bulge when you laugh.',
  ],
  ['Du hustest Asche, immer nur am Morgen.', 'You cough up ash, only ever in the morning.'],
  [
    'Die Nase brach fünfmal, jedes Mal in dieselbe Richtung.',
    'Your nose broke five times, always the same way.',
  ],
  ['Die Hände zittern, außer wenn es darauf ankommt.', 'Your hands shake, except when it matters.'],
  ['Brandnarben in Form einer fremden Hand.', 'Burn scars in the shape of a stranger’s hand.'],
  ['Der Kiefer klackt bei jedem Wort.', 'Your jaw clicks with every word.'],
  ['Fliegen mögen dich mehr als andere.', 'Flies like you better than others.'],
  ['So dürr, dass Türen dich für Zugluft halten.', 'So thin that doors take you for a draught.'],
  [
    'Eine Beule am Hals, die sich gelegentlich bewegt.',
    'A lump on your neck that moves now and then.',
  ],
  ['Du wirfst einen Schatten zu viel.', 'You cast one shadow too many.'],
];

/** Makel des Wesens (1W20). */
export const MB_FLAWS: readonly Name[] = [
  ['Nachtragend bis ins dritte Glied', 'Bears grudges to the third generation'],
  ['Feige, sobald jemand zuschaut', 'Cowardly as soon as someone is watching'],
  ['Geizig, auch mit guten Nachrichten', 'Stingy, even with good news'],
  ['Hält Mitleid für eine Krankheit', 'Considers pity a disease'],
  ['Lügt ohne Not und ohne Talent', 'Lies without need and without talent'],
  ['Weiß alles besser, vor allem hinterher', 'Knows better, mostly afterwards'],
  ['Neidisch auf die Toten', 'Envious of the dead'],
  ['Traut niemandem, der lächelt', 'Trusts nobody who smiles'],
  ['Jähzornig bei schlechtem Wetter, also immer', 'Short-tempered in bad weather, so always'],
  ['Redet jede Hoffnung klein', 'Talks every hope down'],
  ['Gierig nach fremdem Essen', 'Greedy for other people’s food'],
  ['Unterwürfig nach oben, grausam nach unten', 'Servile to the strong, cruel to the weak'],
  ['Hält sich für auserwählt', 'Believes to be chosen'],
  ['Gibt bei jedem Streit dem Falschen recht', 'Sides with the wrong one in every quarrel'],
  ['Verrät Geheimnisse, um gemocht zu werden', 'Betrays secrets to be liked'],
  ['Kann nichts zu Ende bringen', 'Cannot finish anything'],
  ['Findet Gewalt langweilig und deshalb einfach', 'Finds violence boring and therefore easy'],
  ['Bereut alles, ändert nichts', 'Regrets everything, changes nothing'],
  ['Wettet auf den Tod von Freunden', 'Bets on the deaths of friends'],
  ['Glaubt jedem Propheten eine Woche lang', 'Believes every prophet for a week'],
];

/** Laster und Gewohnheiten (1W20). */
export const MB_HABITS: readonly Name[] = [
  ['Sammelt Zähne und kennt ihre Besitzer.', 'Collects teeth and remembers their owners.'],
  ['Kaut an Kerzen, wenn es still wird.', 'Chews candles when it gets quiet.'],
  [
    'Zählt Schritte und fängt bei Störung von vorn an.',
    'Counts steps and starts over when interrupted.',
  ],
  ['Schläft nur im Sitzen, mit offenen Augen.', 'Sleeps only sitting up, eyes open.'],
  ['Trinkt alles, was in Flaschen ist.', 'Drinks anything that comes in a bottle.'],
  [
    'Spricht mit einer Ratte im Ärmel. Sie antwortet nicht mehr.',
    'Talks to a rat in the sleeve. It no longer replies.',
  ],
  [
    'Ritzt für jeden Tag einen Strich in die eigene Rüstung.',
    'Scratches a mark into the armor for each day.',
  ],
  [
    'Entschuldigt sich bei Türen, bevor sie eingetreten werden.',
    'Apologises to doors before kicking them in.',
  ],
  ['Verspielt Silber, das noch nicht verdient ist.', 'Gambles away silver not yet earned.'],
  [
    'Isst Erde von jedem Ort, an dem es fast vorbei war.',
    'Eats soil from every place where it was nearly over.',
  ],
  ['Singt im Kampf Kinderlieder.', 'Sings nursery rhymes in battle.'],
  ['Stiehlt nur linke Schuhe.', 'Steals only left shoes.'],
  ['Betet zu einem Gott, dessen Namen niemand kennt.', 'Prays to a god whose name nobody knows.'],
  ['Schreibt Abschiedsbriefe und verschickt sie.', 'Writes farewell letters and sends them.'],
  ['Riecht an Klingen, bevor sie benutzt werden.', 'Sniffs blades before using them.'],
  [
    'Gräbt nachts kleine Löcher und schüttet sie wieder zu.',
    'Digs small holes at night and fills them in again.',
  ],
  ['Pflegt eine Topfpflanze, die längst tot ist.', 'Tends a potted plant that died long ago.'],
  ['Wäscht die Hände, bis das Wasser rot ist.', 'Washes hands until the water runs red.'],
  [
    'Erzählt jedem vom eigenen Tod, jedes Mal anders.',
    'Tells everyone about their own death, differently each time.',
  ],
  ['Dreht jeden Spiegel zur Wand.', 'Turns every mirror to the wall.'],
];

/** Namen (1W20), in beiden Sprachen gleich. */
export const MB_NAMES: readonly string[] = [
  'Aldrun',
  'Bruska',
  'Corvin Asch',
  'Drosta',
  'Elsgard',
  'Fenrick',
  'Gorm Ohneland',
  'Hulda',
  'Isbrand',
  'Jorunn',
  'Kettil',
  'Lodwig',
  'Merle Rabe',
  'Nott',
  'Odalrik',
  'Quist',
  'Runa',
  'Svarte',
  'Tilbert',
  'Ysra',
];
