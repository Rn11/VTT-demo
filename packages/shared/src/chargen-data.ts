import type { DamageType } from './damage';
import type { DndClassKey, Name } from './levelup-data';
import type { AsiAbility } from './subclasses';

/**
 * Daten der geführten Charaktererstellung D&D 5e nach SRD 5.1 (CC BY 4.0): Völker, Klassen
 * (Rettungswürfe, Fertigkeiten, Übungen, Startausrüstung, Zauber auf Stufe 1) und Hintergrund.
 * Ausrüstungspakete sind je Klasse zwei feste Varianten aus den SRD-Wahlmöglichkeiten.
 */

export const SKILL_KEYS = [
  'acrobatics',
  'animalHandling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleightOfHand',
  'stealth',
  'survival',
] as const;
export type SkillKey = (typeof SKILL_KEYS)[number];

export const SKILL_ABILITY: Readonly<Record<SkillKey, AsiAbility>> = {
  acrobatics: 'dex',
  animalHandling: 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  sleightOfHand: 'dex',
  stealth: 'dex',
  survival: 'wis',
};

export const SKILL_NAMES: Readonly<Record<SkillKey, Name>> = {
  acrobatics: ['Akrobatik', 'Acrobatics'],
  animalHandling: ['Mit Tieren umgehen', 'Animal Handling'],
  arcana: ['Arkane Kunde', 'Arcana'],
  athletics: ['Athletik', 'Athletics'],
  deception: ['Täuschen', 'Deception'],
  history: ['Geschichte', 'History'],
  insight: ['Motiv erkennen', 'Insight'],
  intimidation: ['Einschüchtern', 'Intimidation'],
  investigation: ['Nachforschungen', 'Investigation'],
  medicine: ['Heilkunde', 'Medicine'],
  nature: ['Naturkunde', 'Nature'],
  perception: ['Wahrnehmung', 'Perception'],
  performance: ['Auftreten', 'Performance'],
  persuasion: ['Überzeugen', 'Persuasion'],
  religion: ['Religion', 'Religion'],
  sleightOfHand: ['Fingerfertigkeit', 'Sleight of Hand'],
  stealth: ['Heimlichkeit', 'Stealth'],
  survival: ['Überlebenskunst', 'Survival'],
};

export const SAVE_FIELD: Readonly<Record<AsiAbility, string>> = {
  str: 'saveStr',
  dex: 'saveDex',
  con: 'saveCon',
  int: 'saveInt',
  wis: 'saveWis',
  cha: 'saveCha',
};

// ---------------------------------------------------------------------------------------------
// Völker

export const SPECIES_KEYS = [
  'hillDwarf',
  'highElf',
  'lightfootHalfling',
  'human',
  'dragonborn',
  'rockGnome',
  'halfElf',
  'halfOrc',
  'tiefling',
] as const;
export type SpeciesKey = (typeof SPECIES_KEYS)[number];

export interface Species {
  name: Name;
  /** Feste Attributsboni. */
  bonus: Partial<Record<AsiAbility, number>>;
  /** Frei wählbare +1-Boni (Halbelf: zwei, nicht CH). */
  freeBonus?: number;
  /** Bewegungsrate in Metern. */
  speed: number;
  darkvision: number;
  /** Feste Fertigkeiten. */
  skills?: readonly SkillKey[];
  /** Zusätzlich frei wählbare Fertigkeiten. */
  freeSkills?: number;
  resist?: DamageType;
  /** Zusätzliche TP je Stufe (Hügelzwerg). */
  hpPerLevel?: number;
  /** Fester Zaubertrick (Tiefling) bzw. ein Zaubertrick aus der Magierliste (Hochelf). */
  cantrip?: string;
  wizardCantrip?: boolean;
  /** Drachenblütige: Wahl der Abstammung. */
  ancestry?: boolean;
  languages: Name;
  traits: readonly Name[];
}

const DARK = 18;

export const SPECIES: Readonly<Record<SpeciesKey, Species>> = {
  hillDwarf: {
    name: ['Hügelzwerg', 'Hill Dwarf'],
    bonus: { con: 2, wis: 1 },
    speed: 7.5,
    darkvision: DARK,
    resist: 'poison',
    hpPerLevel: 1,
    languages: ['Gemeinsprache, Zwergisch', 'Common, Dwarvish'],
    traits: [
      [
        'Zwergische Unverwüstlichkeit (Vorteil gegen Gift)',
        'Dwarven Resilience (advantage vs. poison)',
      ],
      ['Steingespür', 'Stonecunning'],
      ['Zwergische Zähigkeit (+1 TP je Stufe)', 'Dwarven Toughness (+1 HP per level)'],
      ['Schwere Rüstung senkt die Bewegung nicht', 'Speed not reduced by heavy armor'],
    ],
  },
  highElf: {
    name: ['Hochelf', 'High Elf'],
    bonus: { dex: 2, int: 1 },
    speed: 9,
    darkvision: DARK,
    skills: ['perception'],
    wizardCantrip: true,
    languages: ['Gemeinsprache, Elfisch, eine weitere', 'Common, Elvish, one extra'],
    traits: [
      ['Feenabstammung (Vorteil gegen Bezauberung, kein magischer Schlaf)', 'Fey Ancestry'],
      ['Trance (4 Stunden statt Schlaf)', 'Trance'],
      ['Elfische Waffenübung (Langschwert, Kurzschwert, Kurz-/Langbogen)', 'Elf Weapon Training'],
    ],
  },
  lightfootHalfling: {
    name: ['Leichtfuß-Halbling', 'Lightfoot Halfling'],
    bonus: { dex: 2, cha: 1 },
    speed: 7.5,
    darkvision: 0,
    languages: ['Gemeinsprache, Halblingisch', 'Common, Halfling'],
    traits: [
      ['Glückspilz (eine 1 auf W20 neu würfeln)', 'Lucky'],
      ['Tapfer (Vorteil gegen Furcht)', 'Brave'],
      ['Halblingsflinkheit', 'Halfling Nimbleness'],
      ['Natürlich verstohlen', 'Naturally Stealthy'],
    ],
  },
  human: {
    name: ['Mensch', 'Human'],
    bonus: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
    speed: 9,
    darkvision: 0,
    languages: ['Gemeinsprache, eine weitere', 'Common, one extra'],
    traits: [],
  },
  dragonborn: {
    name: ['Drachenblütiger', 'Dragonborn'],
    bonus: { str: 2, cha: 1 },
    speed: 9,
    darkvision: 0,
    ancestry: true,
    languages: ['Gemeinsprache, Drakonisch', 'Common, Draconic'],
    traits: [['Drachenabstammung', 'Draconic Ancestry']],
  },
  rockGnome: {
    name: ['Felsgnom', 'Rock Gnome'],
    bonus: { int: 2, con: 1 },
    speed: 7.5,
    darkvision: DARK,
    languages: ['Gemeinsprache, Gnomisch', 'Common, Gnomish'],
    traits: [
      ['Gnomische Gerissenheit (Vorteil auf IN/WE/CH-Rettung gegen Magie)', 'Gnome Cunning'],
      ['Wissen des Kunsthandwerkers', "Artificer's Lore"],
      ['Tüftler', 'Tinker'],
    ],
  },
  halfElf: {
    name: ['Halbelf', 'Half-Elf'],
    bonus: { cha: 2 },
    freeBonus: 2,
    speed: 9,
    darkvision: DARK,
    freeSkills: 2,
    languages: ['Gemeinsprache, Elfisch, eine weitere', 'Common, Elvish, one extra'],
    traits: [['Feenabstammung (Vorteil gegen Bezauberung, kein magischer Schlaf)', 'Fey Ancestry']],
  },
  halfOrc: {
    name: ['Halbork', 'Half-Orc'],
    bonus: { str: 2, con: 1 },
    speed: 9,
    darkvision: DARK,
    skills: ['intimidation'],
    languages: ['Gemeinsprache, Orkisch', 'Common, Orc'],
    traits: [
      ['Unerbittliche Ausdauer (1/lange Rast mit 1 TP stehen bleiben)', 'Relentless Endurance'],
      ['Wilde Angriffe (+1 Waffenwürfel bei Krit)', 'Savage Attacks'],
    ],
  },
  tiefling: {
    name: ['Tiefling', 'Tiefling'],
    bonus: { cha: 2, int: 1 },
    speed: 9,
    darkvision: DARK,
    resist: 'fire',
    cantrip: 'thaumaturgy',
    languages: ['Gemeinsprache, Infernalisch', 'Common, Infernal'],
    traits: [['Höllisches Erbe (Thaumaturgie)', 'Infernal Legacy (Thaumaturgy)']],
  },
};

/** Drachenabstammung: Schadensart und Form der Odemwaffe (Rettungswurf GE bzw. KO). */
export const ANCESTRY_KEYS = [
  'black',
  'blue',
  'brass',
  'bronze',
  'copper',
  'gold',
  'green',
  'red',
  'silver',
  'white',
] as const;
export type AncestryKey = (typeof ANCESTRY_KEYS)[number];

export const ANCESTRIES: Readonly<
  Record<AncestryKey, { name: Name; type: DamageType; save: 'dex' | 'con'; area: Name }>
> = {
  black: {
    name: ['Schwarz', 'Black'],
    type: 'acid',
    save: 'dex',
    area: ['Linie 1,5 × 9 m', '5 by 30 ft line'],
  },
  blue: {
    name: ['Blau', 'Blue'],
    type: 'lightning',
    save: 'dex',
    area: ['Linie 1,5 × 9 m', '5 by 30 ft line'],
  },
  brass: {
    name: ['Messing', 'Brass'],
    type: 'fire',
    save: 'dex',
    area: ['Linie 1,5 × 9 m', '5 by 30 ft line'],
  },
  bronze: {
    name: ['Bronze', 'Bronze'],
    type: 'lightning',
    save: 'dex',
    area: ['Linie 1,5 × 9 m', '5 by 30 ft line'],
  },
  copper: {
    name: ['Kupfer', 'Copper'],
    type: 'acid',
    save: 'dex',
    area: ['Linie 1,5 × 9 m', '5 by 30 ft line'],
  },
  gold: { name: ['Gold', 'Gold'], type: 'fire', save: 'dex', area: ['Kegel 4,5 m', '15 ft cone'] },
  green: {
    name: ['Grün', 'Green'],
    type: 'poison',
    save: 'con',
    area: ['Kegel 4,5 m', '15 ft cone'],
  },
  red: { name: ['Rot', 'Red'], type: 'fire', save: 'dex', area: ['Kegel 4,5 m', '15 ft cone'] },
  silver: {
    name: ['Silber', 'Silver'],
    type: 'cold',
    save: 'con',
    area: ['Kegel 4,5 m', '15 ft cone'],
  },
  white: {
    name: ['Weiß', 'White'],
    type: 'cold',
    save: 'con',
    area: ['Kegel 4,5 m', '15 ft cone'],
  },
};

// ---------------------------------------------------------------------------------------------
// Ausrüstung

/** Ausrüstung ohne Kompendium-Eintrag (Pakete, Munition, Fokus). */
export const GEAR: Readonly<Record<string, Name>> = {
  arrows: ['Pfeile', 'Arrows'],
  bolts: ['Armbrustbolzen', 'Crossbow bolts'],
  explorer: ['Entdeckerausrüstung', "Explorer's pack"],
  dungeoneer: ['Gewölbeforscherausrüstung', "Dungeoneer's pack"],
  priest: ['Priesterausrüstung', "Priest's pack"],
  scholar: ['Gelehrtenausrüstung', "Scholar's pack"],
  burglar: ['Einbrecherausrüstung', "Burglar's pack"],
  diplomat: ['Diplomatenausrüstung', "Diplomat's pack"],
  entertainer: ['Unterhaltungskünstlerausrüstung', "Entertainer's pack"],
  lute: ['Laute', 'Lute'],
  holySymbol: ['Heiliges Symbol', 'Holy symbol'],
  druidFocus: ['Druidenfokus', 'Druidic focus'],
  arcaneFocus: ['Arkaner Fokus', 'Arcane focus'],
  componentPouch: ['Komponentenbeutel', 'Component pouch'],
  spellbook: ['Zauberbuch', 'Spellbook'],
  prayerBook: ['Gebetbuch', 'Prayer book'],
  incense: ['Räucherstäbchen', 'Sticks of incense'],
  vestments: ['Gewänder', 'Vestments'],
  clothes: ['Gewöhnliche Kleidung', 'Common clothes'],
};

/** Ausrüstungszeile: Kompendium-Schlüssel (`srd-i-…`) bzw. GEAR-Schlüssel, Anzahl. */
export type GearRow = readonly [string, number];

export interface EquipmentPack {
  items: readonly GearRow[];
}

// ---------------------------------------------------------------------------------------------
// Klassen

export type SpellPrep = 'known' | 'prepared' | 'book';

export interface ClassSpells {
  ability: AsiAbility;
  cantrips: number;
  /** Bekannte Zauber; bei `prepared` = Attributsmodifikator + 1 (mindestens 1). */
  spells: number;
  prep: SpellPrep;
  /** Zauber der Klasse (Kompendium-Schlüssel ohne `srd-s-`). */
  list: readonly string[];
}

export interface ClassFeature {
  name: Name;
  /** Würfel für eine Fähigkeit (z. B. Zweiter Wind). */
  roll?: string;
  /** Nutzungen (Zahl) bzw. Attributsmodifikator + Zahl. */
  uses?: number | { ability: AsiAbility; plus: number; min: number };
}

export interface ChargenClass {
  saves: readonly [AsiAbility, AsiAbility];
  skillCount: number;
  /** null = beliebige Fertigkeiten (Barde). */
  skills: readonly SkillKey[] | null;
  /** Schurke: zwei Fertigkeiten mit Expertise. */
  expertise?: number;
  profs: Name;
  packs: readonly [EquipmentPack, EquipmentPack];
  features: readonly ClassFeature[];
  spells?: ClassSpells;
  /** Wichtigste Attribute (für die Vorschlagsverteilung). */
  primary: readonly AsiAbility[];
}

const ARMOR_ALL: Name = [
  'Rüstung: alle, Schilde · Waffen: einfache, Kriegswaffen',
  'Armor: all, shields · Weapons: simple, martial',
];
const CANTRIPS_ARCANE = [
  'fire-bolt',
  'ray-of-frost',
  'light',
  'mage-hand',
  'chill-touch',
  'poison-spray',
  'minor-illusion',
  'prestidigitation',
] as const;

export const CHARGEN_CLASSES: Readonly<Record<DndClassKey, ChargenClass>> = {
  barbarian: {
    saves: ['str', 'con'],
    skillCount: 2,
    skills: ['animalHandling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'],
    profs: [
      'Rüstung: leichte, mittelschwere, Schilde · Waffen: einfache, Kriegswaffen',
      'Armor: light, medium, shields · Weapons: simple, martial',
    ],
    packs: [
      {
        items: [
          ['greataxe', 1],
          ['handaxe', 2],
          ['javelin', 4],
          ['explorer', 1],
        ],
      },
      {
        items: [
          ['greatsword', 1],
          ['handaxe', 2],
          ['javelin', 4],
          ['explorer', 1],
        ],
      },
    ],
    features: [
      { name: ['Kampfrausch (Bonusaktion, +2 Schaden, Resistenz)', 'Rage'], uses: 2 },
      { name: ['Ungerüstete Verteidigung (10 + GE + KO)', 'Unarmored Defense'] },
    ],
    primary: ['str', 'con', 'dex'],
  },
  bard: {
    saves: ['dex', 'cha'],
    skillCount: 3,
    skills: null,
    profs: [
      'Rüstung: leichte · Waffen: einfache, Handarmbrust, Langschwert, Rapier, Kurzschwert · Werkzeug: drei Musikinstrumente',
      'Armor: light · Weapons: simple, hand crossbow, longsword, rapier, shortsword · Tools: three musical instruments',
    ],
    packs: [
      {
        items: [
          ['rapier', 1],
          ['diplomat', 1],
          ['lute', 1],
          ['leather', 1],
          ['dagger', 1],
        ],
      },
      {
        items: [
          ['longsword', 1],
          ['entertainer', 1],
          ['lute', 1],
          ['leather', 1],
          ['dagger', 1],
        ],
      },
    ],
    features: [
      {
        name: ['Bardische Inspiration (W6)', 'Bardic Inspiration (d6)'],
        roll: '1d6',
        uses: { ability: 'cha', plus: 0, min: 1 },
      },
    ],
    spells: {
      ability: 'cha',
      cantrips: 2,
      spells: 4,
      prep: 'known',
      list: [
        'light',
        'mage-hand',
        'vicious-mockery',
        'minor-illusion',
        'prestidigitation',
        'cure-wounds',
        'healing-word',
        'thunderwave',
        'sleep',
        'charm-person',
        'detect-magic',
        'faerie-fire',
      ],
    },
    primary: ['cha', 'dex', 'con'],
  },
  cleric: {
    saves: ['wis', 'cha'],
    skillCount: 2,
    skills: ['history', 'insight', 'medicine', 'persuasion', 'religion'],
    profs: [
      'Rüstung: leichte, mittelschwere, Schilde · Waffen: einfache',
      'Armor: light, medium, shields · Weapons: simple',
    ],
    packs: [
      {
        items: [
          ['mace', 1],
          ['scale-mail', 1],
          ['light-crossbow', 1],
          ['bolts', 20],
          ['priest', 1],
          ['shield', 1],
          ['holySymbol', 1],
        ],
      },
      {
        items: [
          ['mace', 1],
          ['leather', 1],
          ['spear', 1],
          ['explorer', 1],
          ['shield', 1],
          ['holySymbol', 1],
        ],
      },
    ],
    features: [],
    spells: {
      ability: 'wis',
      cantrips: 3,
      spells: 1,
      prep: 'prepared',
      list: [
        'sacred-flame',
        'light',
        'guidance',
        'thaumaturgy',
        'cure-wounds',
        'healing-word',
        'bless',
        'guiding-bolt',
        'shield-of-faith',
        'inflict-wounds',
        'detect-magic',
      ],
    },
    primary: ['wis', 'con', 'str'],
  },
  druid: {
    saves: ['int', 'wis'],
    skillCount: 2,
    skills: [
      'arcana',
      'animalHandling',
      'insight',
      'medicine',
      'nature',
      'perception',
      'religion',
      'survival',
    ],
    profs: [
      'Rüstung: leichte, mittelschwere, Schilde (kein Metall) · Waffen: Knüppel, Dolch, Wurfpfeil, Wurfspeer, Streitkolben, Kampfstab, Krummsäbel, Sichel, Schleuder, Speer · Werkzeug: Kräuterkundeausrüstung',
      'Armor: light, medium, shields (no metal) · Weapons: club, dagger, dart, javelin, mace, quarterstaff, scimitar, sickle, sling, spear · Tools: herbalism kit',
    ],
    packs: [
      {
        items: [
          ['shield', 1],
          ['scimitar', 1],
          ['leather', 1],
          ['explorer', 1],
          ['druidFocus', 1],
        ],
      },
      {
        items: [
          ['quarterstaff', 1],
          ['spear', 1],
          ['leather', 1],
          ['explorer', 1],
          ['druidFocus', 1],
        ],
      },
    ],
    features: [{ name: ['Druidisch (Geheimsprache)', 'Druidic'] }],
    spells: {
      ability: 'wis',
      cantrips: 2,
      spells: 1,
      prep: 'prepared',
      list: [
        'guidance',
        'poison-spray',
        'produce-flame',
        'shillelagh',
        'druidcraft',
        'cure-wounds',
        'healing-word',
        'thunderwave',
        'entangle',
        'charm-person',
        'detect-magic',
        'faerie-fire',
      ],
    },
    primary: ['wis', 'con', 'dex'],
  },
  fighter: {
    saves: ['str', 'con'],
    skillCount: 2,
    skills: [
      'acrobatics',
      'animalHandling',
      'athletics',
      'history',
      'insight',
      'intimidation',
      'perception',
      'survival',
    ],
    profs: ARMOR_ALL,
    packs: [
      {
        items: [
          ['chain-mail', 1],
          ['longsword', 1],
          ['shield', 1],
          ['light-crossbow', 1],
          ['bolts', 20],
          ['dungeoneer', 1],
        ],
      },
      {
        items: [
          ['leather', 1],
          ['longbow', 1],
          ['arrows', 20],
          ['shortsword', 2],
          ['handaxe', 2],
          ['explorer', 1],
        ],
      },
    ],
    features: [
      { name: ['Kampfstil', 'Fighting Style'] },
      { name: ['Zweiter Wind (Bonusaktion)', 'Second Wind'], roll: '1d10+1', uses: 1 },
    ],
    primary: ['str', 'con', 'dex'],
  },
  monk: {
    saves: ['str', 'dex'],
    skillCount: 2,
    skills: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'],
    profs: [
      'Waffen: einfache, Kurzschwert · Werkzeug: ein Handwerkszeug oder Musikinstrument',
      "Weapons: simple, shortsword · Tools: one artisan's tool or musical instrument",
    ],
    packs: [
      {
        items: [
          ['shortsword', 1],
          ['dungeoneer', 1],
          ['dart', 10],
        ],
      },
      {
        items: [
          ['spear', 1],
          ['explorer', 1],
          ['dart', 10],
        ],
      },
    ],
    features: [
      { name: ['Ungerüstete Verteidigung (10 + GE + WE)', 'Unarmored Defense'] },
      {
        name: ['Kampfkunst (W4, Bonusaktion-Waffenloser Schlag)', 'Martial Arts (d4)'],
        roll: '1d4',
      },
    ],
    primary: ['dex', 'wis', 'con'],
  },
  paladin: {
    saves: ['wis', 'cha'],
    skillCount: 2,
    skills: ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'],
    profs: ARMOR_ALL,
    packs: [
      {
        items: [
          ['longsword', 1],
          ['shield', 1],
          ['javelin', 5],
          ['priest', 1],
          ['chain-mail', 1],
          ['holySymbol', 1],
        ],
      },
      {
        items: [
          ['greatsword', 1],
          ['javelin', 5],
          ['explorer', 1],
          ['chain-mail', 1],
          ['holySymbol', 1],
        ],
      },
    ],
    features: [
      { name: ['Göttliches Gespür', 'Divine Sense'], uses: { ability: 'cha', plus: 1, min: 1 } },
      { name: ['Handauflegen (Heilungsvorrat 5)', 'Lay on Hands (pool 5)'], uses: 5 },
    ],
    primary: ['str', 'cha', 'con'],
  },
  ranger: {
    saves: ['str', 'dex'],
    skillCount: 3,
    skills: [
      'animalHandling',
      'athletics',
      'insight',
      'investigation',
      'nature',
      'perception',
      'stealth',
      'survival',
    ],
    profs: [
      'Rüstung: leichte, mittelschwere, Schilde · Waffen: einfache, Kriegswaffen',
      'Armor: light, medium, shields · Weapons: simple, martial',
    ],
    packs: [
      {
        items: [
          ['scale-mail', 1],
          ['shortsword', 2],
          ['dungeoneer', 1],
          ['longbow', 1],
          ['arrows', 20],
        ],
      },
      {
        items: [
          ['leather', 1],
          ['shortsword', 2],
          ['explorer', 1],
          ['longbow', 1],
          ['arrows', 20],
        ],
      },
    ],
    features: [
      { name: ['Erzfeind', 'Favored Enemy'] },
      { name: ['Erfahrener Entdecker', 'Natural Explorer'] },
    ],
    primary: ['dex', 'wis', 'con'],
  },
  rogue: {
    saves: ['dex', 'int'],
    skillCount: 4,
    skills: [
      'acrobatics',
      'athletics',
      'deception',
      'insight',
      'intimidation',
      'investigation',
      'perception',
      'performance',
      'persuasion',
      'sleightOfHand',
      'stealth',
    ],
    expertise: 2,
    profs: [
      'Rüstung: leichte · Waffen: einfache, Handarmbrust, Langschwert, Rapier, Kurzschwert · Werkzeug: Diebeswerkzeug',
      "Armor: light · Weapons: simple, hand crossbow, longsword, rapier, shortsword · Tools: thieves' tools",
    ],
    packs: [
      {
        items: [
          ['rapier', 1],
          ['shortbow', 1],
          ['arrows', 20],
          ['burglar', 1],
          ['leather', 1],
          ['dagger', 2],
          ['thieves-tools', 1],
        ],
      },
      {
        items: [
          ['shortsword', 2],
          ['dungeoneer', 1],
          ['leather', 1],
          ['dagger', 2],
          ['thieves-tools', 1],
        ],
      },
    ],
    features: [
      { name: ['Hinterhältiger Angriff (1W6)', 'Sneak Attack (1d6)'], roll: '1d6' },
      { name: ['Diebessprache', "Thieves' Cant"] },
    ],
    primary: ['dex', 'con', 'int'],
  },
  sorcerer: {
    saves: ['con', 'cha'],
    skillCount: 2,
    skills: ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'],
    profs: [
      'Waffen: Dolch, Wurfpfeil, Schleuder, Kampfstab, leichte Armbrust',
      'Weapons: dagger, dart, sling, quarterstaff, light crossbow',
    ],
    packs: [
      {
        items: [
          ['light-crossbow', 1],
          ['bolts', 20],
          ['arcaneFocus', 1],
          ['dungeoneer', 1],
          ['dagger', 2],
        ],
      },
      {
        items: [
          ['quarterstaff', 1],
          ['componentPouch', 1],
          ['explorer', 1],
          ['dagger', 2],
        ],
      },
    ],
    features: [],
    spells: {
      ability: 'cha',
      cantrips: 4,
      spells: 2,
      prep: 'known',
      list: [
        ...CANTRIPS_ARCANE,
        'magic-missile',
        'shield',
        'burning-hands',
        'thunderwave',
        'sleep',
        'mage-armor',
        'detect-magic',
        'charm-person',
        'expeditious-retreat',
      ],
    },
    primary: ['cha', 'con', 'dex'],
  },
  warlock: {
    saves: ['wis', 'cha'],
    skillCount: 2,
    skills: [
      'arcana',
      'deception',
      'history',
      'intimidation',
      'investigation',
      'nature',
      'religion',
    ],
    profs: ['Rüstung: leichte · Waffen: einfache', 'Armor: light · Weapons: simple'],
    packs: [
      {
        items: [
          ['light-crossbow', 1],
          ['bolts', 20],
          ['arcaneFocus', 1],
          ['scholar', 1],
          ['leather', 1],
          ['quarterstaff', 1],
          ['dagger', 2],
        ],
      },
      {
        items: [
          ['quarterstaff', 1],
          ['componentPouch', 1],
          ['dungeoneer', 1],
          ['leather', 1],
          ['spear', 1],
          ['dagger', 2],
        ],
      },
    ],
    features: [{ name: ['Anderweltlicher Schutzherr', 'Otherworldly Patron'] }],
    spells: {
      ability: 'cha',
      cantrips: 2,
      spells: 2,
      prep: 'known',
      list: [
        'eldritch-blast',
        'chill-touch',
        'mage-hand',
        'minor-illusion',
        'poison-spray',
        'prestidigitation',
        'charm-person',
        'hellish-rebuke',
        'expeditious-retreat',
      ],
    },
    primary: ['cha', 'con', 'dex'],
  },
  wizard: {
    saves: ['int', 'wis'],
    skillCount: 2,
    skills: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'religion'],
    profs: [
      'Waffen: Dolch, Wurfpfeil, Schleuder, Kampfstab, leichte Armbrust',
      'Weapons: dagger, dart, sling, quarterstaff, light crossbow',
    ],
    packs: [
      {
        items: [
          ['quarterstaff', 1],
          ['componentPouch', 1],
          ['scholar', 1],
          ['spellbook', 1],
        ],
      },
      {
        items: [
          ['dagger', 1],
          ['arcaneFocus', 1],
          ['explorer', 1],
          ['spellbook', 1],
        ],
      },
    ],
    features: [{ name: ['Arkane Erholung', 'Arcane Recovery'], uses: 1 }],
    spells: {
      ability: 'int',
      cantrips: 3,
      spells: 6,
      prep: 'book',
      list: [
        ...CANTRIPS_ARCANE,
        'magic-missile',
        'shield',
        'burning-hands',
        'thunderwave',
        'sleep',
        'mage-armor',
        'detect-magic',
        'charm-person',
        'expeditious-retreat',
      ],
    },
    primary: ['int', 'con', 'dex'],
  },
};

// ---------------------------------------------------------------------------------------------
// Hintergründe (SRD 5.1 enthält nur den Tempeldiener; „eigener“ mit zwei freien Fertigkeiten)

export const BACKGROUND_KEYS = ['acolyte', 'custom'] as const;
export type BackgroundKey = (typeof BACKGROUND_KEYS)[number];

export interface Background {
  name: Name;
  skills: readonly SkillKey[];
  /** Frei wählbare Fertigkeiten (eigener Hintergrund). */
  freeSkills: number;
  feature: Name | null;
  languages: Name | null;
  items: readonly GearRow[];
  gold: number;
}

export const BACKGROUNDS: Readonly<Record<BackgroundKey, Background>> = {
  acolyte: {
    name: ['Tempeldiener', 'Acolyte'],
    skills: ['insight', 'religion'],
    freeSkills: 0,
    feature: ['Unterkunft der Gläubigen', 'Shelter of the Faithful'],
    languages: ['zwei weitere Sprachen', 'two extra languages'],
    items: [
      ['holySymbol', 1],
      ['prayerBook', 1],
      ['incense', 5],
      ['vestments', 1],
      ['clothes', 1],
    ],
    gold: 15,
  },
  custom: {
    name: ['Eigener Hintergrund', 'Custom background'],
    skills: [],
    freeSkills: 2,
    feature: null,
    languages: null,
    items: [['clothes', 1]],
    gold: 10,
  },
};

export const ALIGNMENTS: readonly Name[] = [
  ['Rechtschaffen gut', 'Lawful good'],
  ['Neutral gut', 'Neutral good'],
  ['Chaotisch gut', 'Chaotic good'],
  ['Rechtschaffen neutral', 'Lawful neutral'],
  ['Neutral', 'Neutral'],
  ['Chaotisch neutral', 'Chaotic neutral'],
  ['Rechtschaffen böse', 'Lawful evil'],
  ['Neutral böse', 'Neutral evil'],
  ['Chaotisch böse', 'Chaotic evil'],
];
