import type { Name } from './levelup-data';
import type { AsiAbility } from './subclasses';
import type { WeaponAbility } from './types';

/**
 * Daten für die geführte Shadowdark-Erstellung (Stufe 1). Alle Texte und Tabellen sind
 * selbst geschrieben (inoffiziell, kompatibel); nur allgemeine Spielmechanik wie 3W6,
 * Trefferwürfel und Attributsmodifikator ist übernommen.
 */

export const SD_ANCESTRY_KEYS = ['human', 'elf', 'dwarf', 'halfling', 'goblin', 'halforc'] as const;
export type SdAncestryKey = (typeof SD_ANCESTRY_KEYS)[number];

export interface SdAncestry {
  name: Name;
  trait: Name;
  languages: Name;
  /** Fester TP-Bonus auf Stufe 1. */
  hpBonus?: number;
  /** TP-Wurf mit Vorteil (zwei Würfel, höherer zählt). */
  hpAdvantage?: boolean;
  /** Zusätzlicher Talentwurf. */
  extraTalent?: boolean;
  /** Fähigkeit mit Nutzungen je Tag als Bogeneintrag. */
  daily?: Name;
}

export const SD_ANCESTRIES: Readonly<Record<SdAncestryKey, SdAncestry>> = {
  human: {
    name: ['Mensch', 'Human'],
    trait: ['Vielseitig: ein zusätzlicher Talentwurf.', 'Versatile: one extra talent roll.'],
    languages: ['Gemeinsprache und eine weitere', 'Common and one more'],
    extraTalent: true,
  },
  elf: {
    name: ['Elf', 'Elf'],
    trait: [
      'Scharfes Auge: +1 auf Fernkampfangriffe oder auf Zauberproben (einmal festlegen).',
      'Keen eye: +1 to ranged attacks or to spellcasting checks (choose once).',
    ],
    languages: ['Gemeinsprache, Elfisch', 'Common, Elvish'],
  },
  dwarf: {
    name: ['Zwerg', 'Dwarf'],
    trait: [
      'Zäh wie Fels: +2 TP, TP-Würfe mit Vorteil.',
      'Tough as stone: +2 HP, hit point rolls with advantage.',
    ],
    languages: ['Gemeinsprache, Zwergisch', 'Common, Dwarvish'],
    hpBonus: 2,
    hpAdvantage: true,
  },
  halfling: {
    name: ['Halbling', 'Halfling'],
    trait: [
      'Unscheinbar: einmal am Tag für 3 Runden unsichtbar.',
      'Unseen: once per day, invisible for 3 rounds.',
    ],
    languages: ['Gemeinsprache', 'Common'],
    daily: ['Unscheinbar', 'Unseen'],
  },
  goblin: {
    name: ['Goblin', 'Goblin'],
    trait: ['Wachsam: kann nicht überrascht werden.', 'Alert: cannot be surprised.'],
    languages: ['Gemeinsprache, Goblinisch', 'Common, Goblin'],
  },
  halforc: {
    name: ['Halbork', 'Half-orc'],
    trait: [
      'Wucht: +1 auf Angriff und Schaden mit Nahkampfwaffen.',
      'Brute force: +1 to attack and damage with melee weapons.',
    ],
    languages: ['Gemeinsprache, Orkisch', 'Common, Orcish'],
  },
};

export const SD_CLASS_KEYS = ['fighter', 'priest', 'thief', 'wizard'] as const;
export type SdClassKey = (typeof SD_CLASS_KEYS)[number];

/** Wirkung eines Talents: nur Text oder zusätzlich +2 Attribut, RK, TP. */
export interface SdTalent {
  text: Name;
  stat?: AsiAbility;
  ac?: number;
  hp?: number;
  /** Bonus auf Zauberproben. */
  cast?: number;
}

/** Talenttabelle 2W6: [2], [3–6], [7–9], [10–11], [12]. */
export type SdTalentTable = readonly [SdTalent, SdTalent, SdTalent, SdTalent, SdTalent];

export type SdGearKey =
  | 'longsword'
  | 'mace'
  | 'dagger'
  | 'staff'
  | 'shortbow'
  | 'arrows'
  | 'leather'
  | 'chainmail'
  | 'shield'
  | 'holySymbol'
  | 'torch'
  | 'rations'
  | 'rope'
  | 'flint'
  | 'backpack'
  | 'lockpicks';

export interface SdClass {
  name: Name;
  die: 4 | 6 | 8;
  primary: AsiAbility;
  /** Zauberwirker: Attribut der Zauberprobe und Zauber Stufe 1 (Anzahl: SD_SPELLS_KNOWN). */
  spells?: { ability: AsiAbility; list: readonly string[] };
  features: readonly Name[];
  talents: SdTalentTable;
  gear: readonly (readonly [SdGearKey, number])[];
}

const CASTER: Name = [
  'Zauberwirker: Zauberprobe W20 + Modifikator gegen SG 10 + Zauberstufe.',
  'Spellcaster: spellcasting check d20 + modifier vs DC 10 + spell tier.',
];

export const SD_CLASSES: Readonly<Record<SdClassKey, SdClass>> = {
  fighter: {
    name: ['Kämpfer', 'Fighter'],
    die: 8,
    primary: 'str',
    features: [
      [
        'Waffenfokus: +1 auf Angriff und Schaden mit einer gewählten Waffenart.',
        'Weapon focus: +1 to attack and damage with one chosen weapon type.',
      ],
      [
        'Standhaft: Vorteil auf Proben gegen Furcht.',
        'Steadfast: advantage on checks against fear.',
      ],
      ['Alle Waffen und Rüstungen, Schilde.', 'All weapons and armor, shields.'],
    ],
    talents: [
      {
        text: [
          'Schlachtruf: einmal am Tag haben alle Verbündeten in der Nähe Vorteil auf den nächsten Angriff.',
          'Battle cry: once per day, all nearby allies have advantage on their next attack.',
        ],
      },
      { text: ['+1 auf Nahkampfangriffe.', '+1 to melee attacks.'] },
      { text: ['+2 Stärke.', '+2 Strength.'], stat: 'str' },
      { text: ['+1 RK.', '+1 AC.'], ac: 1 },
      { text: ['Unverwüstlich: +4 TP.', 'Indestructible: +4 HP.'], hp: 4 },
    ],
    gear: [
      ['longsword', 1],
      ['chainmail', 1],
      ['shield', 1],
    ],
  },
  priest: {
    name: ['Priester', 'Priest'],
    die: 6,
    primary: 'wis',
    spells: {
      ability: 'wis',
      list: ['light', 'mend', 'blessing', 'warding-circle', 'true-word'],
    },
    features: [
      CASTER,
      [
        'Untote bannen: Zauberprobe SG 11 vertreibt schwache Untote in der Nähe.',
        'Banish undead: a DC 11 spellcasting check drives off weak undead nearby.',
      ],
      ['Alle Rüstungen, Schilde, Keulen und Streitkolben.', 'All armor, shields, clubs and maces.'],
    ],
    talents: [
      {
        text: [
          'Wunder: einmal am Tag gelingt eine Zauberprobe von selbst.',
          'Miracle: once per day, a spellcasting check succeeds automatically.',
        ],
      },
      { text: ['+1 auf Zauberproben.', '+1 to spellcasting checks.'], cast: 1 },
      { text: ['+2 Weisheit.', '+2 Wisdom.'], stat: 'wis' },
      { text: ['+1 auf Nahkampfangriffe.', '+1 to melee attacks.'] },
      { text: ['Göttlicher Schutz: +1 RK.', 'Divine shield: +1 AC.'], ac: 1 },
    ],
    gear: [
      ['mace', 1],
      ['leather', 1],
      ['shield', 1],
      ['holySymbol', 1],
    ],
  },
  thief: {
    name: ['Dieb', 'Thief'],
    die: 4,
    primary: 'dex',
    features: [
      [
        'Hinterhalt: trifft dein Angriff ein ahnungsloses Ziel, würfle einen zusätzlichen Waffenwürfel.',
        'Ambush: when you hit an unaware target, roll one extra weapon die.',
      ],
      [
        'Fingerfertig: Vorteil beim Schleichen, Schlösseröffnen, Fallenentschärfen und Stehlen.',
        'Nimble fingers: advantage on sneaking, picking locks, disarming traps and stealing.',
      ],
      ['Leichte Waffen, Bögen, Lederrüstung.', 'Light weapons, bows, leather armor.'],
    ],
    talents: [
      {
        text: [
          'Glückspilz: du beginnst jede Sitzung mit einer Glücksmarke.',
          'Lucky one: you start each session with a luck token.',
        ],
      },
      { text: ['+1 auf Angriffe aus dem Hinterhalt.', '+1 to ambush attacks.'] },
      { text: ['+2 Geschicklichkeit.', '+2 Dexterity.'], stat: 'dex' },
      { text: ['Flink: +1 RK.', 'Quick: +1 AC.'], ac: 1 },
      {
        text: [
          'Schattenschritt: einmal am Tag nach einem Angriff unbemerkt in Deckung huschen.',
          'Shadow step: once per day, slip unseen into cover after an attack.',
        ],
      },
    ],
    gear: [
      ['dagger', 2],
      ['shortbow', 1],
      ['arrows', 20],
      ['leather', 1],
      ['lockpicks', 1],
    ],
  },
  wizard: {
    name: ['Magier', 'Wizard'],
    die: 4,
    primary: 'int',
    spells: {
      ability: 'int',
      list: ['light', 'frost-dart', 'slumber-mist', 'feather-step', 'sense-magic', 'arcane-skin'],
    },
    features: [
      CASTER,
      ['Gelehrt: zwei zusätzliche Sprachen.', 'Learned: two extra languages.'],
      ['Dolche und Kampfstäbe, keine Rüstung.', 'Daggers and staves, no armor.'],
    ],
    talents: [
      {
        text: [
          'Fundstück: ein kleiner magischer Gegenstand (mit der SL festlegen).',
          'Lucky find: a minor magic item (decide with the GM).',
        ],
      },
      { text: ['+1 auf Zauberproben.', '+1 to spellcasting checks.'], cast: 1 },
      { text: ['+2 Intelligenz.', '+2 Intelligence.'], stat: 'int' },
      {
        text: [
          'Ein weiterer Zauber Stufe 1 (mit der SL wählen).',
          'One more tier 1 spell (choose with the GM).',
        ],
      },
      {
        text: [
          'Zauberfokus: einmal am Tag eine misslungene Zauberprobe wiederholen.',
          'Spell focus: once per day, reroll a failed spellcasting check.',
        ],
      },
    ],
    gear: [
      ['staff', 1],
      ['dagger', 1],
    ],
  },
};

export interface SdGear {
  name: Name;
  note: Name;
  roll?: string;
  weapon?: WeaponAbility;
  /** Rüstung: Grund-RK (+ GE-Modifikator); Schild: Bonus. */
  armor?: number;
  shield?: number;
}

const melee = (name: Name, roll: string, weapon: WeaponAbility = 'str'): SdGear => ({
  name,
  note: weapon === 'finesse' ? ['Nahkampf · Finesse', 'Melee · finesse'] : ['Nahkampf', 'Melee'],
  roll,
  weapon,
});
const gear = (name: Name, note: Name = ['Ausrüstung', 'Gear']): SdGear => ({ name, note });

export const SD_GEAR: Readonly<Record<SdGearKey, SdGear>> = {
  longsword: melee(['Langschwert', 'Longsword'], '1d8'),
  mace: melee(['Streitkolben', 'Mace'], '1d6'),
  dagger: melee(['Dolch', 'Dagger'], '1d4', 'finesse'),
  staff: melee(['Kampfstab', 'Staff'], '1d4'),
  shortbow: {
    name: ['Kurzbogen', 'Shortbow'],
    note: ['Fernkampf · weit · zweihändig', 'Ranged · far · two-handed'],
    roll: '1d4',
    weapon: 'dex',
  },
  arrows: gear(['Pfeile', 'Arrows'], ['Munition', 'Ammunition']),
  leather: {
    name: ['Lederrüstung', 'Leather armor'],
    note: ['Rüstung · RK 11 + GE', 'Armor · AC 11 + DEX'],
    armor: 11,
  },
  chainmail: {
    name: ['Kettenhemd', 'Chainmail'],
    note: [
      'Rüstung · RK 13 + GE · Nachteil auf Heimlichkeit und Schwimmen',
      'Armor · AC 13 + DEX · disadvantage on stealth and swimming',
    ],
    armor: 13,
  },
  shield: { name: ['Schild', 'Shield'], note: ['Schild · +2 RK', 'Shield · +2 AC'], shield: 2 },
  holySymbol: gear(['Heiliges Symbol', 'Holy symbol']),
  torch: gear(['Fackel', 'Torch'], ['Licht 9 m · 1 Stunde', 'Light 30 ft · 1 hour']),
  rations: gear(['Rationen (1 Tag)', 'Rations (1 day)']),
  rope: gear(['Seil (18 m)', 'Rope (60 ft)']),
  flint: gear(['Feuerstein und Stahl', 'Flint and steel']),
  backpack: gear(['Rucksack', 'Backpack']),
  lockpicks: gear(['Dietriche', 'Lockpicks']),
};

/** Grundausstattung für alle Klassen. */
export const SD_KIT: readonly (readonly [SdGearKey, number])[] = [
  ['backpack', 1],
  ['torch', 2],
  ['rations', 3],
  ['rope', 1],
  ['flint', 1],
];

export const SD_ALIGNMENT_KEYS = ['lawful', 'neutral', 'chaotic'] as const;
export type SdAlignmentKey = (typeof SD_ALIGNMENT_KEYS)[number];
export const SD_ALIGNMENTS: Readonly<Record<SdAlignmentKey, Name>> = {
  lawful: ['Rechtschaffen', 'Lawful'],
  neutral: ['Neutral', 'Neutral'],
  chaotic: ['Chaotisch', 'Chaotic'],
};

export const SD_BACKGROUND_KEYS = [
  'urchin',
  'mercenary',
  'acolyte',
  'scribe',
  'hunter',
  'smith',
  'sailor',
  'merchant',
  'farmer',
  'performer',
  'graverobber',
  'noble',
  'custom',
] as const;
export type SdBackgroundKey = (typeof SD_BACKGROUND_KEYS)[number];
export const SD_BACKGROUNDS: Readonly<Record<Exclude<SdBackgroundKey, 'custom'>, Name>> = {
  urchin: ['Straßenkind', 'Street urchin'],
  mercenary: ['Söldner', 'Mercenary'],
  acolyte: ['Tempelschüler', 'Temple student'],
  scribe: ['Schreiber', 'Scribe'],
  hunter: ['Jäger', 'Hunter'],
  smith: ['Schmied', 'Smith'],
  sailor: ['Seefahrer', 'Sailor'],
  merchant: ['Händler', 'Merchant'],
  farmer: ['Bauer', 'Farmer'],
  performer: ['Gaukler', 'Performer'],
  graverobber: ['Grabräuber', 'Grave robber'],
  noble: ['Adelsspross', 'Noble scion'],
};

/** Bekannte Zauber je Charakterstufe (Index 0 = Stufe 1) und Zauberstufe 1–5. */
export const SD_SPELLS_KNOWN: Partial<Record<SdClassKey, readonly (readonly number[])[]>> = {
  priest: [
    [2],
    [3],
    [3, 1],
    [3, 2],
    [3, 2, 1],
    [3, 2, 2],
    [3, 3, 2, 1],
    [3, 3, 2, 2],
    [3, 3, 2, 2, 1],
    [3, 3, 3, 2, 2],
  ],
  wizard: [
    [3],
    [4],
    [4, 1],
    [4, 2],
    [4, 2, 1],
    [4, 3, 2],
    [4, 3, 2, 1],
    [4, 4, 2, 2],
    [4, 4, 3, 2, 1],
    [4, 4, 4, 2, 2],
  ],
};
