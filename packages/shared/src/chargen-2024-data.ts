import type { ClassFeature, GearRow, SkillKey } from './chargen-data';
import { CHARGEN_CLASSES } from './chargen-data';
import type { InitiateList, OriginFeatKey } from './feats-data-2024';
import type { DndClassKey, Name } from './levelup-data';
import { ASI_ABILITIES, type AsiAbility } from './subclasses';

/**
 * Daten der geführten Erstellung nach SRD 5.2.1 (CC BY 4.0), Regelstand 2024: Hintergründe, Klassen
 * auf Stufe 1, Sprachen. Spezies: species-2024.ts, Talente: feats-data-2024.ts.
 */

export const BACKGROUND_2024_KEYS = ['acolyte', 'criminal', 'sage', 'soldier', 'custom'] as const;
export type Background2024Key = (typeof BACKGROUND_2024_KEYS)[number];

export interface Background2024 {
  name: Name;
  /** Attribute, auf die sich die drei Punkte verteilen. */
  abilities: readonly AsiAbility[];
  skills: readonly SkillKey[];
  freeSkills: number;
  /** Festes Herkunftstalent; null = frei wählbar. */
  feat: OriginFeatKey | null;
  list?: InitiateList;
  tool: Name | null;
  items: readonly GearRow[];
  gold: number;
}

/** Statt des Pakets: so viele Goldmünzen. */
export const BACKGROUND_GOLD = 50;

export const BACKGROUNDS_2024: Readonly<Record<Background2024Key, Background2024>> = {
  acolyte: {
    name: ['Akolyth', 'Acolyte'],
    abilities: ['int', 'wis', 'cha'],
    skills: ['insight', 'religion'],
    freeSkills: 0,
    feat: 'magicInitiate',
    list: 'cleric',
    tool: ['Kalligrafiewerkzeug', 'Calligrapher’s Supplies'],
    items: [
      ['calligraphy', 1],
      ['prayerBook', 1],
      ['holySymbol', 1],
      ['parchment', 10],
      ['robe', 1],
    ],
    gold: 8,
  },
  criminal: {
    name: ['Krimineller', 'Criminal'],
    abilities: ['dex', 'con', 'int'],
    skills: ['sleightOfHand', 'stealth'],
    freeSkills: 0,
    feat: 'alert',
    tool: ['Diebeswerkzeug', 'Thieves’ Tools'],
    items: [
      ['dagger', 2],
      ['thieves-tools', 1],
      ['crowbar', 1],
      ['pouch', 2],
      ['travelClothes', 1],
    ],
    gold: 16,
  },
  sage: {
    name: ['Weiser', 'Sage'],
    abilities: ['con', 'int', 'wis'],
    skills: ['arcana', 'history'],
    freeSkills: 0,
    feat: 'magicInitiate',
    list: 'wizard',
    tool: ['Kalligrafiewerkzeug', 'Calligrapher’s Supplies'],
    items: [
      ['quarterstaff', 1],
      ['calligraphy', 1],
      ['book', 1],
      ['parchment', 8],
      ['robe', 1],
    ],
    gold: 8,
  },
  soldier: {
    name: ['Soldat', 'Soldier'],
    abilities: ['str', 'dex', 'con'],
    skills: ['athletics', 'intimidation'],
    freeSkills: 0,
    feat: 'savageAttacker',
    tool: ['Spielset', 'Gaming Set'],
    items: [
      ['spear', 1],
      ['shortbow', 1],
      ['arrows', 20],
      ['gamingSet', 1],
      ['healers-kit', 1],
      ['quiver', 1],
      ['travelClothes', 1],
    ],
    gold: 14,
  },
  // Nicht im SRD: für Runden mit eigener Vorgeschichte.
  custom: {
    name: ['Eigener Hintergrund', 'Custom background'],
    abilities: ASI_ABILITIES,
    skills: [],
    freeSkills: 2,
    feat: null,
    tool: null,
    items: [],
    gold: BACKGROUND_GOLD,
  },
};

/** Sprachen zur Wahl neben der Gemeinsprache. */
export const LANGUAGES_2024 = {
  signLanguage: ['Gebärden-Gemeinsprache', 'Common Sign Language'],
  draconic: ['Drakonisch', 'Draconic'],
  dwarvish: ['Zwergisch', 'Dwarvish'],
  elvish: ['Elfisch', 'Elvish'],
  giant: ['Riesisch', 'Giant'],
  gnomish: ['Gnomisch', 'Gnomish'],
  goblin: ['Goblinisch', 'Goblin'],
  halfling: ['Halblingisch', 'Halfling'],
  orc: ['Orkisch', 'Orc'],
} as const satisfies Readonly<Record<string, Name>>;
export type Language2024 = keyof typeof LANGUAGES_2024;
export const LANGUAGE_2024_KEYS = Object.keys(LANGUAGES_2024) as [Language2024, ...Language2024[]];
export const COMMON: Name = ['Gemeinsprache', 'Common'];

/** Wahl der Klasse auf Stufe 1: Ordnung (Kleriker, Druide) oder Anrufung (Hexenmeister). */
export const CLASS_OPTION_KEYS = [
  'protector',
  'thaumaturge',
  'magician',
  'warden',
  'pactBlade',
  'pactChain',
  'pactTome',
  'armorOfShadows',
  'eldritchMind',
] as const;
export type ClassOptionKey = (typeof CLASS_OPTION_KEYS)[number];

export interface ClassOption {
  name: Name;
  text: Name;
  /** Zusätzliche Zaubertricks. */
  cantrips?: number;
  /** Ersetzt die Übungen der Klasse. */
  profs?: Name;
}

export const CLASS_OPTIONS: Readonly<Record<ClassOptionKey, ClassOption>> = {
  protector: {
    name: ['Beschützer', 'Protector'],
    text: ['Kriegswaffen und schwere Rüstung', 'Martial weapons and Heavy armor'],
    profs: [
      'Rüstung: alle, Schilde · Waffen: einfache, Kriegswaffen',
      'Armor: all, shields · Weapons: simple, martial',
    ],
  },
  thaumaturge: {
    name: ['Thaumaturg', 'Thaumaturge'],
    text: [
      'ein weiterer Zaubertrick; WE-Modifikator (mindestens +1) auf Arkane Kunde und Religion (selbst eintragen)',
      'one more cantrip; WIS modifier (at least +1) to Arcana and Religion (enter it yourself)',
    ],
    cantrips: 1,
  },
  magician: {
    name: ['Magier', 'Magician'],
    text: [
      'ein weiterer Zaubertrick; WE-Modifikator (mindestens +1) auf Arkane Kunde und Naturkunde (selbst eintragen)',
      'one more cantrip; WIS modifier (at least +1) to Arcana and Nature (enter it yourself)',
    ],
    cantrips: 1,
  },
  warden: {
    name: ['Wächter', 'Warden'],
    text: ['Kriegswaffen und mittelschwere Rüstung', 'Martial weapons and Medium armor'],
    profs: [
      'Rüstung: leichte, mittelschwere, Schilde · Waffen: einfache, Kriegswaffen · Werkzeug: Kräuterkundeausrüstung',
      'Armor: light, medium, shields · Weapons: simple, martial · Tools: herbalism kit',
    ],
  },
  pactBlade: {
    name: ['Pakt der Klinge', 'Pact of the Blade'],
    text: [
      'Paktwaffe als Bonusaktion; Angriff und Schaden mit CH',
      'conjure a pact weapon as a Bonus Action; attack and damage with CHA',
    ],
  },
  pactChain: {
    name: ['Pakt der Kette', 'Pact of the Chain'],
    text: [
      'Vertrauten finden ohne Zauberplatz, besondere Gestalten',
      'cast Find Familiar without a slot, special forms',
    ],
  },
  pactTome: {
    name: ['Pakt des Buches', 'Pact of the Tome'],
    text: [
      'Buch mit drei Zaubertricks und zwei Ritualen des 1. Grades (von Hand eintragen)',
      'book with three cantrips and two level 1 rituals (add by hand)',
    ],
  },
  armorOfShadows: {
    name: ['Schattenrüstung', 'Armor of Shadows'],
    text: [
      'Magierrüstung auf sich selbst ohne Zauberplatz',
      'cast Mage Armor on yourself without a slot',
    ],
  },
  eldritchMind: {
    name: ['Schauerlicher Verstand', 'Eldritch Mind'],
    text: [
      'Vorteil auf Rettungswürfe zum Halten der Konzentration',
      'Advantage on saves to maintain Concentration',
    ],
  },
};

export interface ClassPack2024 {
  items: readonly GearRow[];
  gold: number;
}

export interface ChargenClass2024 {
  skills: readonly SkillKey[] | null;
  profs: Name;
  /** Letztes Paket: nur Gold. */
  packs: readonly ClassPack2024[];
  /** Zauberattribut; fehlt = zaubert nicht. */
  spellAbility?: AsiAbility;
  options?: { label: Name; keys: readonly ClassOptionKey[] };
  /** Kampfstil auf Stufe 1. */
  style?: boolean;
  /** Zusätzliche feste Sprache und weitere zur Wahl. */
  language?: Name;
  moreLanguages?: number;
  /** Würfel und Nutzungen, die Aufstieg und Zähler nicht selbst anlegen. */
  features?: readonly ClassFeature[];
}

const ARMOR_ALL = CHARGEN_CLASSES.fighter.profs;
const SIMPLE_ONLY: Name = ['Waffen: einfache', 'Weapons: simple'];
const LIGHT_SIMPLE: Name = [
  'Rüstung: leichte · Waffen: einfache',
  'Armor: light · Weapons: simple',
];
const gold = (n: number): ClassPack2024 => ({ items: [], gold: n });
const old = (key: DndClassKey) => CHARGEN_CLASSES[key].skills ?? [];

export const CHARGEN_CLASSES_2024: Readonly<Record<DndClassKey, ChargenClass2024>> = {
  barbarian: {
    skills: old('barbarian'),
    profs: CHARGEN_CLASSES.barbarian.profs,
    packs: [
      {
        items: [
          ['greataxe', 1],
          ['handaxe', 4],
          ['explorer', 1],
        ],
        gold: 15,
      },
      gold(75),
    ],
  },
  bard: {
    skills: null,
    profs: [
      `${LIGHT_SIMPLE[0]} · Werkzeug: drei Musikinstrumente`,
      `${LIGHT_SIMPLE[1]} · Tools: three musical instruments`,
    ],
    packs: [
      {
        items: [
          ['leather', 1],
          ['dagger', 2],
          ['lute', 1],
          ['entertainer', 1],
        ],
        gold: 19,
      },
      gold(90),
    ],
    spellAbility: 'cha',
    features: CHARGEN_CLASSES.bard.features,
  },
  cleric: {
    skills: old('cleric'),
    profs: CHARGEN_CLASSES.cleric.profs,
    packs: [
      {
        items: [
          ['chain-shirt', 1],
          ['shield', 1],
          ['mace', 1],
          ['holySymbol', 1],
          ['priest', 1],
        ],
        gold: 7,
      },
      gold(110),
    ],
    spellAbility: 'wis',
    options: { label: ['Göttliche Ordnung', 'Divine Order'], keys: ['protector', 'thaumaturge'] },
  },
  druid: {
    skills: old('druid'),
    profs: [
      'Rüstung: leichte, Schilde · Waffen: einfache · Werkzeug: Kräuterkundeausrüstung',
      'Armor: light, shields · Weapons: simple · Tools: herbalism kit',
    ],
    packs: [
      {
        items: [
          ['leather', 1],
          ['shield', 1],
          ['sickle', 1],
          ['quarterstaff', 1],
          ['explorer', 1],
          ['herbalism', 1],
        ],
        gold: 9,
      },
      gold(50),
    ],
    spellAbility: 'wis',
    options: { label: ['Urtümliche Ordnung', 'Primal Order'], keys: ['magician', 'warden'] },
    language: ['Druidisch', 'Druidic'],
  },
  fighter: {
    skills: [...old('fighter'), 'persuasion'],
    profs: ARMOR_ALL,
    packs: [
      {
        items: [
          ['chain-mail', 1],
          ['greatsword', 1],
          ['flail', 1],
          ['javelin', 8],
          ['dungeoneer', 1],
        ],
        gold: 4,
      },
      {
        items: [
          ['studded-leather', 1],
          ['scimitar', 1],
          ['shortsword', 1],
          ['longbow', 1],
          ['arrows', 20],
          ['quiver', 1],
          ['dungeoneer', 1],
        ],
        gold: 11,
      },
      gold(155),
    ],
    style: true,
  },
  monk: {
    skills: old('monk'),
    profs: [
      'Waffen: einfache, leichte Kriegswaffen · Werkzeug: ein Handwerkszeug oder Musikinstrument',
      'Weapons: simple, Light martial · Tools: one artisan’s tool or musical instrument',
    ],
    packs: [
      {
        items: [
          ['spear', 1],
          ['dagger', 5],
          ['artisanTools', 1],
          ['explorer', 1],
        ],
        gold: 11,
      },
      gold(50),
    ],
    features: [
      {
        name: ['Kampfkünste (W6, Bonusaktion: waffenloser Angriff)', 'Martial Arts (d6)'],
        roll: '1d6',
      },
    ],
  },
  paladin: {
    skills: old('paladin'),
    profs: ARMOR_ALL,
    packs: [
      {
        items: [
          ['chain-mail', 1],
          ['shield', 1],
          ['longsword', 1],
          ['javelin', 6],
          ['holySymbol', 1],
          ['priest', 1],
        ],
        gold: 9,
      },
      gold(150),
    ],
    spellAbility: 'cha',
  },
  ranger: {
    skills: old('ranger'),
    profs: CHARGEN_CLASSES.barbarian.profs,
    packs: [
      {
        items: [
          ['studded-leather', 1],
          ['scimitar', 1],
          ['shortsword', 1],
          ['longbow', 1],
          ['arrows', 20],
          ['quiver', 1],
          ['druidFocus', 1],
          ['explorer', 1],
        ],
        gold: 7,
      },
      gold(150),
    ],
    spellAbility: 'wis',
  },
  rogue: {
    skills: old('rogue').filter((s) => s !== 'performance'),
    profs: [
      'Rüstung: leichte · Waffen: einfache, Kriegswaffen (Finesse oder leicht) · Werkzeug: Diebeswerkzeug',
      'Armor: light · Weapons: simple, martial (Finesse or Light) · Tools: thieves’ tools',
    ],
    packs: [
      {
        items: [
          ['leather', 1],
          ['dagger', 2],
          ['shortsword', 1],
          ['shortbow', 1],
          ['arrows', 20],
          ['quiver', 1],
          ['thieves-tools', 1],
          ['burglar', 1],
        ],
        gold: 8,
      },
      gold(100),
    ],
    features: CHARGEN_CLASSES.rogue.features,
    language: ['Diebessprache', 'Thieves’ Cant'],
    moreLanguages: 1,
  },
  sorcerer: {
    skills: old('sorcerer'),
    profs: SIMPLE_ONLY,
    packs: [
      {
        items: [
          ['spear', 1],
          ['dagger', 2],
          ['arcaneFocus', 1],
          ['dungeoneer', 1],
        ],
        gold: 28,
      },
      gold(50),
    ],
    spellAbility: 'cha',
  },
  warlock: {
    skills: old('warlock'),
    profs: LIGHT_SIMPLE,
    packs: [
      {
        items: [
          ['leather', 1],
          ['sickle', 1],
          ['dagger', 2],
          ['arcaneFocus', 1],
          ['book', 1],
          ['scholar', 1],
        ],
        gold: 15,
      },
      gold(100),
    ],
    spellAbility: 'cha',
    options: {
      label: ['Schauerliche Anrufung', 'Eldritch Invocation'],
      keys: ['pactBlade', 'pactChain', 'pactTome', 'armorOfShadows', 'eldritchMind'],
    },
  },
  wizard: {
    skills: [...old('wizard'), 'nature'],
    profs: SIMPLE_ONLY,
    packs: [
      {
        items: [
          ['dagger', 2],
          ['quarterstaff', 1],
          ['robe', 1],
          ['spellbook', 1],
          ['scholar', 1],
        ],
        gold: 5,
      },
      gold(55),
    ],
    spellAbility: 'int',
  },
};
