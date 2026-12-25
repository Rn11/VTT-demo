import { ANCESTRIES, ANCESTRY_KEYS, SPECIES, type SkillKey } from './chargen-data';
import { srdEntry } from './compendium-i18n';
import { DAMAGE_TYPE_NAMES, type DamageType } from './damage';
import type { Edition } from './edition';
import { freeSpell } from './feats-2024';
import type { Name } from './levelup-data';
import { spellItem } from './levelup-spells';
import { abilityModifier, fieldNumber } from './sheets';
import type { Character, SheetItem } from './types';

/**
 * Spezies nach SRD 5.2.1 (CC BY 4.0), Regelstand 2024: Merkmale, Abstammungen und was mit der
 * Charakterstufe dazukommt (Zauber ab 3 und 5, Odem, Nutzungen nach Übungsbonus). Der Aufstieg
 * erkennt Spezies und Abstammung am Bogenfeld „Volk“, z. B. „Elf (Hochelf)“.
 */

export const SPECIES_2024_KEYS = [
  'dragonborn',
  'dwarf',
  'elf',
  'gnome',
  'goliath',
  'halfling',
  'human',
  'orc',
  'tiefling',
] as const;
export type Species2024Key = (typeof SPECIES_2024_KEYS)[number];

export interface SpeciesFeature {
  name: Name;
  note: Name;
  /** Nutzungen: fest oder so viele wie der Übungsbonus. */
  uses: number | 'prof';
  roll?: string;
  damageType?: DamageType;
  /** Ab dieser Charakterstufe. */
  level?: number;
}

export interface Lineage {
  name: Name;
  speed?: number;
  darkvision?: number;
  resist?: DamageType;
  cantrips?: readonly string[];
  /** Immer vorbereitete Zauber: ab Charakterstufe, einmal je langer Rast frei. */
  spells?: readonly (readonly [level: number, key: string])[];
  /** Freie Einsätze dieser Zauber nach Übungsbonus statt einmal. */
  spellsPerProf?: boolean;
  feature?: SpeciesFeature;
}

export interface Species2024 {
  name: Name;
  speed: number;
  darkvision: number;
  resist?: DamageType;
  hpPerLevel?: number;
  /** Überschrift der Abstammungswahl. */
  lineageLabel?: Name;
  lineages?: Readonly<Record<string, Lineage>>;
  /** Feste Fertigkeiten (nur eigene Spezies). */
  skills?: readonly SkillKey[];
  /** Fertigkeit zur Wahl; `null` = jede. */
  skill?: readonly SkillKey[] | null;
  /** Mensch: weiteres Herkunftstalent. */
  originFeat?: boolean;
  traits: readonly Name[];
  features?: readonly SpeciesFeature[];
}

const DARK = 18;
const SUPERIOR_DARK = 36;
export const BREATH_NAME: Name = ['Odemwaffe', 'Breath Weapon'];
const DARKVISION: Name = ['Dunkelsicht 18 m', 'Darkvision 60 ft'];
const SUPERIOR: Name = ['Dunkelsicht 36 m', 'Darkvision 120 ft'];
const LONG: Name = ['1× je langer Rast', 'once per Long Rest'];

const DRAGONS: Readonly<Record<string, Lineage>> = Object.fromEntries(
  ANCESTRY_KEYS.map((k) => [k, { name: ANCESTRIES[k].name, resist: ANCESTRIES[k].type }]),
);

export const SPECIES_2024: Readonly<Record<Species2024Key, Species2024>> = {
  dragonborn: {
    name: ['Drachenblütiger', 'Dragonborn'],
    speed: 9,
    darkvision: DARK,
    lineageLabel: ['Drakonische Ahnen', 'Draconic Ancestry'],
    lineages: DRAGONS,
    traits: [
      ['Drakonische Ahnen (Resistenz)', 'Draconic Ancestry (Resistance)'],
      BREATH_NAME,
      DARKVISION,
      ['Drakonischer Flug (ab Stufe 5)', 'Draconic Flight (from level 5)'],
    ],
    features: [
      {
        name: ['Drakonischer Flug', 'Draconic Flight'],
        note: [
          `Bonusaktion: 10 Minuten Flugrate in Höhe der Bewegungsrate; ${LONG[0]}.`,
          `Bonus Action: Fly Speed equal to your Speed for 10 minutes; ${LONG[1]}.`,
        ],
        uses: 1,
        level: 5,
      },
    ],
  },
  dwarf: {
    name: ['Zwerg', 'Dwarf'],
    speed: 9,
    darkvision: SUPERIOR_DARK,
    resist: 'poison',
    hpPerLevel: 1,
    traits: [
      SUPERIOR,
      [
        'Zwergische Unverwüstlichkeit (Giftresistenz, Vorteil gegen vergiftet)',
        'Dwarven Resilience (Poison Resistance, Advantage vs. Poisoned)',
      ],
      ['Zwergische Zähigkeit (+1 TP je Stufe)', 'Dwarven Toughness (+1 HP per level)'],
      ['Steingespür', 'Stonecunning'],
    ],
    features: [
      {
        name: ['Steingespür', 'Stonecunning'],
        note: [
          'Bonusaktion auf Stein: 10 Minuten Erschütterungssinn 18 m.',
          'Bonus Action on stone: Tremorsense 60 feet for 10 minutes.',
        ],
        uses: 'prof',
      },
    ],
  },
  elf: {
    name: ['Elf', 'Elf'],
    speed: 9,
    darkvision: DARK,
    lineageLabel: ['Elfische Abstammung', 'Elven Lineage'],
    lineages: {
      drow: {
        name: ['Drow', 'Drow'],
        darkvision: SUPERIOR_DARK,
        cantrips: ['dancing-lights'],
        spells: [
          [3, 'faerie-fire'],
          [5, 'darkness'],
        ],
      },
      highElf: {
        name: ['Hochelf', 'High Elf'],
        cantrips: ['prestidigitation'],
        spells: [
          [3, 'detect-magic'],
          [5, 'misty-step'],
        ],
      },
      woodElf: {
        name: ['Waldelf', 'Wood Elf'],
        speed: 10.5,
        cantrips: ['druidcraft'],
        spells: [
          [3, 'longstrider'],
          [5, 'pass-without-trace'],
        ],
      },
    },
    skill: ['insight', 'perception', 'survival'],
    traits: [
      ['Dunkelsicht', 'Darkvision'],
      ['Elfische Abstammung', 'Elven Lineage'],
      ['Feenblut (Vorteil gegen bezaubert)', 'Fey Ancestry (Advantage vs. Charmed)'],
      ['Scharfe Sinne', 'Keen Senses'],
      ['Trance (lange Rast in 4 Stunden)', 'Trance (Long Rest in 4 hours)'],
    ],
  },
  gnome: {
    name: ['Gnom', 'Gnome'],
    speed: 9,
    darkvision: DARK,
    lineageLabel: ['Gnomische Abstammung', 'Gnomish Lineage'],
    lineages: {
      forest: {
        name: ['Waldgnom', 'Forest Gnome'],
        cantrips: ['minor-illusion'],
        spells: [[1, 'speak-with-animals']],
        spellsPerProf: true,
      },
      rock: { name: ['Felsengnom', 'Rock Gnome'], cantrips: ['mending', 'prestidigitation'] },
    },
    traits: [
      DARKVISION,
      [
        'Gnomische Gerissenheit (Vorteil auf IN-, WE-, CH-Rettungswürfe)',
        'Gnomish Cunning (Advantage on INT, WIS, CHA saves)',
      ],
      ['Gnomische Abstammung', 'Gnomish Lineage'],
    ],
  },
  goliath: {
    name: ['Goliath', 'Goliath'],
    speed: 10.5,
    darkvision: 0,
    lineageLabel: ['Riesenabstammung', 'Giant Ancestry'],
    lineages: {
      cloud: {
        name: ['Wolkenriese', 'Cloud Giant'],
        feature: {
          name: ['Wolkensprung', 'Cloud’s Jaunt'],
          note: ['Bonusaktion: bis 9 m teleportieren.', 'Bonus Action: teleport up to 30 feet.'],
          uses: 'prof',
        },
      },
      fire: {
        name: ['Feuerriese', 'Fire Giant'],
        feature: {
          name: ['Feuersbrunst', 'Fire’s Burn'],
          note: ['Zusatzschaden bei einem Treffer.', 'Extra damage on a hit.'],
          uses: 'prof',
          roll: '1d10',
          damageType: 'fire',
        },
      },
      frost: {
        name: ['Frostriese', 'Frost Giant'],
        feature: {
          name: ['Eiseskälte', 'Frost’s Chill'],
          note: [
            'Zusatzschaden bei einem Treffer; Ziel bis zu deinem nächsten Zug 3 m langsamer.',
            'Extra damage on a hit; target’s Speed −10 feet until your next turn.',
          ],
          uses: 'prof',
          roll: '1d6',
          damageType: 'cold',
        },
      },
      hill: {
        name: ['Hügelriese', 'Hill Giant'],
        feature: {
          name: ['Hügelsturz', 'Hill’s Tumble'],
          note: [
            'Bei einem Treffer: Ziel (höchstens groß) liegt.',
            'On a hit: a Large or smaller target is Prone.',
          ],
          uses: 'prof',
        },
      },
      stone: {
        name: ['Steinriese', 'Stone Giant'],
        feature: {
          name: ['Felsenfestigkeit', 'Stone’s Endurance'],
          note: [
            'Reaktion: erlittenen Schaden um Wurf + KO-Modifikator senken.',
            'Reaction: reduce damage taken by the roll + CON modifier.',
          ],
          uses: 'prof',
          roll: '1d12',
        },
      },
      storm: {
        name: ['Sturmriese', 'Storm Giant'],
        feature: {
          name: ['Sturmdonner', 'Storm’s Thunder'],
          note: [
            'Reaktion auf erlittenen Schaden: Schaden an der Kreatur innerhalb von 18 m.',
            'Reaction to taking damage: damage the creature within 60 feet.',
          ],
          uses: 'prof',
          roll: '1d8',
          damageType: 'thunder',
        },
      },
    },
    traits: [
      ['Riesenabstammung', 'Giant Ancestry'],
      ['Große Gestalt (ab Stufe 5)', 'Large Form (from level 5)'],
      [
        'Kräftiger Körperbau (Vorteil beim Befreien, zählt beim Tragen größer)',
        'Powerful Build (Advantage to end Grappled, carries as one size larger)',
      ],
    ],
    features: [
      {
        name: ['Große Gestalt', 'Large Form'],
        note: [
          `Bonusaktion: 10 Minuten groß, Vorteil auf ST-Proben, Bewegungsrate +3 m; ${LONG[0]}.`,
          `Bonus Action: Large for 10 minutes, Advantage on STR checks, Speed +10 feet; ${LONG[1]}.`,
        ],
        uses: 1,
        level: 5,
      },
    ],
  },
  halfling: {
    name: ['Halbling', 'Halfling'],
    speed: 9,
    darkvision: 0,
    traits: [
      ['Tapferkeit (Vorteil gegen verängstigt)', 'Brave (Advantage vs. Frightened)'],
      ['Halblingsgewandtheit', 'Halfling Nimbleness'],
      ['Glück (1 auf dem W20 neu würfeln)', 'Luck (reroll a 1 on the d20)'],
      ['Angeborene Verstohlenheit', 'Naturally Stealthy'],
    ],
  },
  human: {
    name: ['Mensch', 'Human'],
    speed: 9,
    darkvision: 0,
    skill: null,
    originFeat: true,
    traits: [
      [
        'Einfallsreich (Heldische Inspiration nach jeder langen Rast)',
        'Resourceful (Heroic Inspiration after each Long Rest)',
      ],
      ['Geschickt (eine Fertigkeit)', 'Skillful (one skill)'],
      ['Vielseitig (Herkunftstalent)', 'Versatile (Origin feat)'],
    ],
  },
  orc: {
    name: ['Ork', 'Orc'],
    speed: 9,
    darkvision: SUPERIOR_DARK,
    traits: [
      ['Adrenalinrausch', 'Adrenaline Rush'],
      SUPERIOR,
      ['Durchhaltevermögen', 'Relentless Endurance'],
    ],
    features: [
      {
        name: ['Adrenalinrausch', 'Adrenaline Rush'],
        note: [
          'Spurt als Bonusaktion, temporäre TP in Höhe des Übungsbonus; kurze Rast oder lange Rast.',
          'Dash as a Bonus Action, Temporary HP equal to Proficiency Bonus; Short Rest or Long Rest.',
        ],
        uses: 'prof',
      },
      {
        name: ['Durchhaltevermögen', 'Relentless Endurance'],
        note: [`Bei 0 TP stattdessen 1 TP; ${LONG[0]}.`, `Drop to 1 HP instead of 0; ${LONG[1]}.`],
        uses: 1,
      },
    ],
  },
  tiefling: {
    name: ['Tiefling', 'Tiefling'],
    speed: 9,
    darkvision: DARK,
    lineageLabel: ['Unholdvermächtnis', 'Fiendish Legacy'],
    lineages: {
      abyssal: {
        name: ['Abyssisch', 'Abyssal'],
        resist: 'poison',
        cantrips: ['thaumaturgy', 'poison-spray'],
        spells: [
          [3, 'ray-of-sickness'],
          [5, 'hold-person'],
        ],
      },
      chthonic: {
        name: ['Chthonisch', 'Chthonic'],
        resist: 'necrotic',
        cantrips: ['thaumaturgy', 'chill-touch'],
        spells: [
          [3, 'false-life'],
          [5, 'ray-of-enfeeblement'],
        ],
      },
      infernal: {
        name: ['Infernalisch', 'Infernal'],
        resist: 'fire',
        cantrips: ['thaumaturgy', 'fire-bolt'],
        spells: [
          [3, 'hellish-rebuke'],
          [5, 'darkness'],
        ],
      },
    },
    traits: [
      DARKVISION,
      ['Unholdvermächtnis (Resistenz, Zauber)', 'Fiendish Legacy (Resistance, spells)'],
      ['Jenseitige Präsenz (Thaumaturgie)', 'Otherworldly Presence (Thaumaturgy)'],
    ],
  },
};

type Lang = 'de' | 'en';
type Values = Character['values'];
const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];

export const lineagesOf = (key: Species2024Key): Readonly<Record<string, Lineage>> =>
  SPECIES_2024[key].lineages ?? {};

/** Bezeichnung im Bogenfeld „Volk“. */
export function speciesLabel2024(key: Species2024Key, lineage: string | undefined, lang: Lang) {
  const own = lineage ? lineagesOf(key)[lineage] : undefined;
  const name = tr(SPECIES_2024[key].name, lang);
  return own ? `${name} (${tr(own.name, lang)})` : name;
}

/** Spezies und Abstammung aus dem Bogenfeld; null = keine des SRD 5.2.1. */
export function speciesOf2024(
  values: Values,
): { key: Species2024Key; lineage: Lineage | null } | null {
  const text = String(values['species'] ?? '').trim();
  for (const key of SPECIES_2024_KEYS) {
    if (SPECIES_2024[key].name.includes(text)) return { key, lineage: null };
    for (const [id, lineage] of Object.entries(lineagesOf(key)))
      if (text === speciesLabel2024(key, id, 'de') || text === speciesLabel2024(key, id, 'en'))
        return { key, lineage };
  }
  return null;
}

/** Odem: 1W10, ab 5/11/17 je einer mehr. */
export const breathDice = (level: number): string =>
  `${level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1}d10`;
const breathDc = (values: Values, prof: number): number =>
  8 + abilityModifier(fieldNumber(values['con']) ?? 10) + prof;

export function breathNote(values: Values, prof: number, lang: Lang): string {
  const dc = breathDc(values, prof);
  return lang === 'en'
    ? `Replaces one attack: 15-foot Cone or 30 by 5-foot Line, Dex save DC ${dc}, half on success.`
    : `Ersetzt einen Angriff: Kegel 4,5 m oder Linie 9 × 1,5 m, GE-Rettungswurf SG ${dc}, halb bei Erfolg.`;
}

const ability = (
  p: Pick<SheetItem, 'name' | 'note' | 'roll' | 'damageType'>,
  uses: number,
): SheetItem => ({
  kind: 'ability',
  name: p.name,
  qty: 1,
  note: p.note,
  roll: p.roll,
  uses,
  usesMax: uses,
  ...(p.damageType ? { damageType: p.damageType } : {}),
});

const featureItem = (f: SpeciesFeature, prof: number, lang: Lang): SheetItem =>
  ability(
    {
      name: tr(f.name, lang),
      note: tr(f.note, lang),
      roll: f.roll ?? '',
      damageType: f.damageType,
    },
    f.uses === 'prof' ? prof : f.uses,
  );

const featuresOf = (s: { key: Species2024Key; lineage: Lineage | null }): SpeciesFeature[] => [
  ...(SPECIES_2024[s.key].features ?? []),
  ...(s.lineage?.feature ? [s.lineage.feature] : []),
];

/** Einträge, die der Bogen durch die Spezies zwischen den Charakterstufen `from` und `to` bekommt. */
export function speciesItems(
  values: Values,
  from: number,
  to: number,
  prof: number,
  lang: Lang,
): SheetItem[] {
  const s = speciesOf2024(values);
  if (!s) return [];
  const now = (level: number) => level > from && level <= to;
  const spell = (key: string) => srdEntry('s', key, '2024')!;
  const { lineage } = s;
  const breath: SheetItem[] =
    s.key === 'dragonborn' && lineage?.resist && now(1)
      ? [
          ability(
            {
              name: tr(BREATH_NAME, lang),
              note: breathNote(values, prof, lang),
              roll: breathDice(to),
              damageType: lineage.resist,
            },
            prof,
          ),
        ]
      : [];
  return [
    ...breath,
    ...featuresOf(s)
      .filter((f) => now(f.level ?? 1))
      .map((f) => featureItem(f, prof, lang)),
    ...(now(1) ? (lineage?.cantrips ?? []) : []).map((k) => spellItem(spell(k), lang)),
    ...(lineage?.spells ?? [])
      .filter(([level]) => now(level))
      .map(([, k]) => freeSpell(spell(k), lang, lineage?.spellsPerProf ? prof : 1)),
  ];
}

const isNamed = (it: SheetItem, n: Name) => it.kind === 'ability' && n.includes(it.name);

/** Vorhandene Einträge der Spezies an Stufe, Übungsbonus und Konstitution anpassen. */
function scaleItem(
  it: SheetItem,
  s: NonNullable<ReturnType<typeof speciesOf2024>>,
  before: { values: Values; level: number; prof: number },
  after: { values: Values; level: number; prof: number },
): SheetItem {
  const breath = s.key === 'dragonborn' && isNamed(it, BREATH_NAME);
  const spells = s.lineage?.spellsPerProf ? (s.lineage.spells ?? []) : [];
  const perProf =
    breath ||
    featuresOf(s).some((f) => f.uses === 'prof' && isNamed(it, f.name)) ||
    spells.some(([, k]) => {
      const e = srdEntry('s', k, '2024');
      return !!e && isNamed(it, [e.name, e.nameEn || e.name]);
    });
  // Von Hand geänderte Höchstzahlen und Würfel bleiben.
  const grown =
    perProf && it.usesMax === before.prof
      ? {
          ...it,
          usesMax: after.prof,
          uses: (it.uses ?? 0) + after.prof - before.prof,
        }
      : it;
  if (!breath) return grown;
  return {
    ...grown,
    roll: it.roll === breathDice(before.level) ? breathDice(after.level) : it.roll,
    note: it.note.replace(
      new RegExp(`\\b(SG|DC) ${breathDc(before.values, before.prof)}\\b`),
      `$1 ${breathDc(after.values, after.prof)}`,
    ),
  };
}

/** Steht der Zauber der Spezies schon im Bogen, bekommt er den freien Einsatz dazu. */
const withFree = (it: SheetItem, free: SheetItem | undefined): SheetItem =>
  free?.alwaysPrepared && it.usesMax === null
    ? { ...it, prepared: true, alwaysPrepared: true, uses: free.uses, usesMax: free.usesMax }
    : it;

type Step = { values: Values; level: number; prof: number };

/** Zähigkeit der Zwerge (SRD 5.1: Hügelzwerg), erkannt am Bogenfeld „Volk“. */
function hpPerLevel2014(values: Values): number {
  const text = String(values['species'] ?? '').trim();
  return Object.values(SPECIES).find((s) => s.name.includes(text))?.hpPerLevel ?? 0;
}

/** Was die Spezies beim Aufstieg ändert. Bögen von 2014 behalten ihre Merkmale. */
interface SpeciesRules {
  hpPerLevel: (values: Values) => number;
  items: (items: readonly SheetItem[], before: Step, after: Step, lang: Lang) => SheetItem[];
}

export const SPECIES_LEVELS: Readonly<Record<Edition, SpeciesRules>> = {
  '2014': { hpPerLevel: hpPerLevel2014, items: (items) => [...items] },
  '2024': {
    hpPerLevel: (values) => {
      const s = speciesOf2024(values);
      return s ? (SPECIES_2024[s.key].hpPerLevel ?? 0) : 0;
    },
    items: (items, before, after, lang) => {
      const s = speciesOf2024(after.values);
      if (!s) return [...items];
      const have = new Set(items.map((it) => it.name));
      const fresh = speciesItems(after.values, before.level, after.level, after.prof, lang);
      return [
        ...items.map((it) =>
          withFree(
            scaleItem(it, s, before, after),
            fresh.find((f) => f.name === it.name),
          ),
        ),
        ...fresh.filter((it) => !have.has(it.name)),
      ];
    },
  },
};

/** Resistenz der Spezies als Bogentext. */
export const resistText = (type: DamageType | undefined, lang: Lang): string | null =>
  type ? DAMAGE_TYPE_NAMES[lang][type] : null;
