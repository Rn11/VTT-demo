import type { CompendiumEntry, MonsterAction, MonsterStats } from './compendium';
import { DAMAGE_TYPE_NAMES, type DamageType } from './damage';

/**
 * Beschworene Wesen des SRD 5.2.1, deren Werte aus dem Zaubergrad und dem Bogen des Wirkers folgen:
 * Reittier finden, Rieseninsekt, Drachen herbeirufen, Gegenstände beleben (CC BY 4.0; Nennung siehe
 * srd.ts). Sie stehen nicht im Kompendium; der Server baut den Eintrag beim Wirken.
 */

type Lang = 'de' | 'en';
type Text2 = readonly [de: string, en: string];

export interface SpiritCaster {
  /** Grad, auf dem gewirkt wurde. */
  level: number;
  attack: number;
  dc: number;
  /** Zaubermodifikator. */
  mod: number;
  prof: number;
}

interface SpiritForm {
  /** Name in der Auswahl. */
  label: Text2;
  /** Belebte Gegenstände: So viele Plätze der Höchstzahl belegt einer. */
  weight?: number;
  /** Der Wirker ist gegen diese Schadensart resistent, solange das Wesen da ist. */
  shares?: DamageType;
  build: (c: SpiritCaster, l: 0 | 1) => { name: string; stats: MonsterStats };
}

const signed = (n: number): string => (n < 0 ? `${n}` : `+${n}`);
/** „2d6+7“ in der Schreibweise der Sprache. */
const shown = (dice: string, l: 0 | 1): string => (l ? dice : dice.replaceAll('d', 'W'));
const typeName = (type: DamageType, l: 0 | 1): string => DAMAGE_TYPE_NAMES[l ? 'en' : 'de'][type];

const melee = (reach: Text2, dice: string, type: DamageType, l: 0 | 1): string =>
  `${l ? 'Melee' : 'Nahkampf'}, ${reach[l]}. ${shown(dice, l)} ${typeName(type, l)}`;

/** Mehrfachangriff „halber Zaubergrad“. */
const multiattack = (level: number, attack: string, more: Text2, l: 0 | 1) => ({
  name: l ? 'Multiattack' : 'Mehrfachangriff',
  text: `${Math.floor(level / 2)}× ${attack}.${more[l]}`,
});

const STEED_KINDS = {
  celestial: {
    type: ['Großes Celestisches Wesen', 'Large Celestial'],
    damage: 'radiant',
    label: ['Celestisches Reittier', 'Celestial steed'],
  },
  fey: {
    type: ['Großes Feenwesen', 'Large Fey'],
    damage: 'psychic',
    label: ['Feenreittier', 'Fey steed'],
  },
  fiend: {
    type: ['Großer Unhold', 'Large Fiend'],
    damage: 'necrotic',
    label: ['Unholdisches Reittier', 'Fiendish steed'],
  },
} as const satisfies Record<string, { type: Text2; damage: DamageType; label: Text2 }>;

/** Gabe des Reittiers, einmal je langer Rast. */
function steedGift(
  kind: keyof typeof STEED_KINDS,
  c: SpiritCaster,
  l: 0 | 1,
): { trait?: { name: string; text: string }; action?: MonsterAction } {
  const once = l ? 'Bonus action, once per long rest.' : 'Bonusaktion, einmal je langer Rast.';
  if (kind === 'fiend')
    return {
      action: {
        name: l ? 'Fell Glare' : 'Böses Starren',
        text: l
          ? `Wisdom Saving Throw: DC ${c.dc}, one creature within 60 feet the steed can see. Failure: The target is frightened until the end of your next turn. ${once}`
          : `WE-Rettungswurf SG ${c.dc}, eine Kreatur in 18 m, die das Reittier sieht. Misserfolg: Das Ziel ist bis zum Ende deines nächsten Zugs verängstigt. ${once}`,
        hit: null,
        damage: '',
        cost: 'bonus',
      },
    };
  if (kind === 'fey')
    return {
      trait: {
        name: l ? 'Fey Step' : 'Feenschritt',
        text: l
          ? `The steed teleports with its rider up to 60 ft to an unoccupied space of your choice. ${once}`
          : `Das Reittier teleportiert sich samt Reiter bis zu 18 m in einen freien Bereich deiner Wahl. ${once}`,
      },
    };
  const heal = shown(`2d8+${c.level}`, l);
  return {
    trait: {
      name: l ? 'Healing Touch' : 'Heilende Berührung',
      text: l
        ? `One creature within 5 ft of the steed regains ${heal} HP. ${once}`
        : `Eine Kreatur in 1,5 m Nähe des Reittiers erhält ${heal} TP zurück. ${once}`,
    },
  };
}

function steed(kind: keyof typeof STEED_KINDS): SpiritForm {
  const k = STEED_KINDS[kind];
  return {
    label: k.label,
    build: (c, l) => {
      const gift = steedGift(kind, c, l);
      const dice = `1d8+${c.level}`;
      return {
        name: l ? 'Otherworldly Steed' : 'Außerweltliches Reittier',
        stats: {
          type: k.type[l],
          alignment: 'neutral',
          ac: 10 + c.level,
          hp: 5 + 10 * c.level,
          hitDice: `${c.level}d10`,
          speed: 18,
          speedNote: c.level >= 4 ? (l ? 'fly 60 ft' : 'Fliegen 18 m') : '',
          abilities: [18, 12, 14, 6, 12, 8],
          cr: '0',
          bonuses: { prof: c.prof },
          senses: '',
          languages: l
            ? 'telepathy 1 mile (only with you)'
            : 'Telepathie 1,6 Kilometer (nur mit dir)',
          traits: [
            {
              name: l ? 'Life Bond' : 'Lebensbindung',
              text: l
                ? 'When you regain HP from a spell of level 1+, the steed regains the same number if you are within 5 ft of it.'
                : 'Erhältst du durch einen Zauber ab Grad 1 TP zurück, erhält das Reittier in 1,5 m Nähe ebenso viele.',
            },
            ...(gift.trait ? [gift.trait] : []),
          ],
          actions: [
            {
              name: l ? 'Otherworldly Slam' : 'Außerweltlicher Hieb',
              text: `${melee(['1,5 m', '5 ft'], dice, k.damage, l)}.`,
              hit: c.attack,
              damage: dice,
            },
            ...(gift.action ? [gift.action] : []),
          ],
          portrait: 'beast',
        },
      };
    },
  };
}

const INSECTS = {
  centipede: ['Riesentausendfüßler', 'Giant Centipede'],
  spider: ['Riesenspinne', 'Giant Spider'],
  wasp: ['Riesenwespe', 'Giant Wasp'],
} as const satisfies Record<string, Text2>;

function insectExtra(kind: keyof typeof INSECTS, c: SpiritCaster, l: 0 | 1): MonsterAction[] {
  const bolt = `1d10+${3 + c.level}`;
  if (kind === 'spider')
    return [
      {
        name: l ? 'Web Bolt' : 'Netzbolzen',
        text: l
          ? `Ranged, 60 ft. ${bolt} bludgeoning; the target's speed is 0 until the start of the insect's next turn.`
          : `Fernkampf, 18 m. ${shown(bolt, l)} Wucht; die Bewegungsrate des Ziels beträgt bis zum Beginn des nächsten Zugs des Insekts 0.`,
        hit: c.attack,
        damage: bolt,
      },
    ];
  if (kind === 'centipede')
    return [
      {
        name: l ? 'Venomous Spew' : 'Giftspeien',
        text: l
          ? `Bonus action. Constitution Saving Throw: DC ${c.dc}, one creature within 10 feet the insect can see. Failure: The target is poisoned until the start of the insect's next turn.`
          : `Bonusaktion. KO-Rettungswurf SG ${c.dc}, eine Kreatur in 3 m, die das Insekt sieht. Misserfolg: Das Ziel ist bis zum Beginn des nächsten Zugs des Insekts vergiftet.`,
        hit: null,
        damage: '',
        cost: 'bonus',
      },
    ];
  return [];
}

const insect = (kind: keyof typeof INSECTS): SpiritForm => ({
  label: INSECTS[kind],
  build: (c, l) => {
    const jab = l ? 'Poison Jab' : 'Giftstich';
    const dice = `1d6+${3 + c.level}+1d4`;
    const fly = kind === 'wasp';
    return {
      name: INSECTS[kind][l],
      stats: {
        type: l ? 'Large Beast' : 'Großes Tier',
        alignment: l ? 'unaligned' : 'gesinnungslos',
        ac: 11 + c.level,
        hp: 30 + 10 * (c.level - 4),
        hitDice: '',
        speed: 12,
        speedNote: l
          ? `climb 40 ft${fly ? ', fly 40 ft' : ''}`
          : `Klettern 12 m${fly ? ', Fliegen 12 m' : ''}`,
        abilities: [17, 13, 15, 4, 14, 3],
        cr: '0',
        bonuses: { prof: c.prof },
        senses: l ? 'darkvision 60 ft' : 'Dunkelsicht 18 m',
        languages: l ? 'understands your languages' : 'versteht deine Sprachen',
        traits: [
          {
            name: l ? 'Spider Climb' : 'Spinnenklettern',
            text: l
              ? 'Climbs difficult surfaces, including ceilings, without a check.'
              : 'Klettert ohne Probe an schwierigen Flächen, auch an Decken.',
          },
          multiattack(
            c.level,
            jab,
            kind === 'spider'
              ? [' Netzbolzen darf Giftstiche ersetzen.', ' Web Bolt may replace jabs.']
              : ['', ''],
            l,
          ),
        ],
        actions: [
          {
            name: jab,
            text: l
              ? `Melee, 10 ft. 1d6+${3 + c.level} piercing plus 1d4 poison.`
              : `Nahkampf, 3 m. 1W6+${3 + c.level} Stich plus 1W4 Gift.`,
            hit: c.attack,
            damage: dice,
          },
          ...insectExtra(kind, c, l),
        ],
        portrait: 'beast',
      },
    };
  },
});

const DRAGON_TYPES = ['acid', 'cold', 'fire', 'lightning', 'poison'] as const;

const dragon = (type: (typeof DRAGON_TYPES)[number]): SpiritForm => ({
  label: [typeName(type, 0), typeName(type, 1)],
  shares: type,
  build: (c, l) => {
    const rend = l ? 'Rend' : 'Zerfetzen';
    const dice = `1d6+${4 + c.level}`;
    return {
      name: l ? 'Draconic Spirit' : 'Drakonischer Geist',
      stats: {
        type: l ? 'Large Dragon' : 'Großer Drache',
        alignment: 'neutral',
        ac: 14 + c.level,
        hp: 50 + 10 * (c.level - 5),
        hitDice: '',
        speed: 9,
        speedNote: l ? 'fly 60 ft, swim 30 ft' : 'Fliegen 18 m, Schwimmen 9 m',
        abilities: [19, 14, 17, 10, 14, 14],
        cr: '0',
        bonuses: { prof: c.prof },
        senses: l ? 'blindsight 30 ft, darkvision 60 ft' : 'Blindsicht 9 m, Dunkelsicht 18 m',
        languages: l
          ? 'Draconic, understands your languages'
          : 'Drakonisch, versteht deine Sprachen',
        traits: [
          {
            name: l ? 'Condition Immunities' : 'Immun gegen Zustände',
            text: l ? 'charmed, frightened, poisoned.' : 'bezaubert, verängstigt, vergiftet.',
          },
          {
            name: l ? 'Shared Resistances' : 'Gemeinsame Resistenzen',
            text: l
              ? `You have resistance to ${typeName(type, l)} damage until the spell ends.`
              : `Du bist bis zum Ende des Zaubers gegen ${typeName(type, l)} resistent.`,
          },
          multiattack(c.level, rend, [' Dazu Odemwaffe.', ' Then Breath Weapon.'], l),
        ],
        actions: [
          {
            name: rend,
            text: `${melee(['3 m', '10 ft'], dice, 'piercing', l)}.`,
            hit: c.attack,
            damage: dice,
          },
          {
            name: l ? 'Breath Weapon' : 'Odemwaffe',
            text: l
              ? `Dexterity Saving Throw: DC ${c.dc}, 30-foot cone. Failure: 2d6 ${typeName(type, l)}. Success: Half damage.`
              : `GE-Rettungswurf SG ${c.dc}, Kegel 9 m. Misserfolg: 2W6 ${typeName(type, l)}. Erfolg: Halber Schaden.`,
            hit: null,
            damage: '2d6',
            // Gehört zum Mehrfachangriff.
            cost: 'free',
          },
        ],
        portrait: 'dragon',
        resist: [...DRAGON_TYPES],
      },
    };
  },
});

const OBJECTS = {
  medium: { label: ['Bis mittelgroß', 'Up to Medium'], weight: 1, hp: 10, dice: 1, sides: 4 },
  large: { label: ['Groß', 'Large'], weight: 2, hp: 20, dice: 2, sides: 6 },
  huge: { label: ['Riesig', 'Huge'], weight: 3, hp: 40, dice: 2, sides: 12 },
} as const satisfies Record<
  string,
  { label: Text2; weight: number; hp: number; dice: number; sides: number }
>;

const OBJECT_TYPES = {
  medium: ['Mittelgroßes Konstrukt', 'Medium Construct'],
  large: ['Großes Konstrukt', 'Large Construct'],
  huge: ['Riesiges Konstrukt', 'Huge Construct'],
} as const satisfies Record<keyof typeof OBJECTS, Text2>;

const object = (size: keyof typeof OBJECTS): SpiritForm => ({
  label: OBJECTS[size].label,
  weight: OBJECTS[size].weight,
  build: (c, l) => {
    const o = OBJECTS[size];
    const bonus = 3 + (size === 'medium' ? 0 : c.mod);
    const dice = `${o.dice + c.level - 5}d${o.sides}${signed(bonus)}`;
    return {
      name: l ? 'Animated Object' : 'Belebter Gegenstand',
      stats: {
        type: OBJECT_TYPES[size][l],
        alignment: l ? 'unaligned' : 'gesinnungslos',
        ac: 15,
        hp: o.hp,
        hitDice: '',
        speed: 9,
        speedNote: '',
        abilities: [16, 10, 10, 3, 3, 1],
        cr: '0',
        bonuses: { prof: c.prof },
        senses: l ? 'blindsight 30 ft' : 'Blindsicht 9 m',
        languages: l ? 'understands your languages' : 'versteht deine Sprachen',
        traits: [
          {
            name: l ? 'Condition Immunities' : 'Immun gegen Zustände',
            text: l
              ? 'charmed, exhaustion, frightened, paralyzed, poisoned.'
              : 'bezaubert, erschöpft, verängstigt, gelähmt, vergiftet.',
          },
        ],
        actions: [
          {
            name: l ? 'Slam' : 'Hieb',
            text: `${melee(['1,5 m', '5 ft'], dice, 'force', l)}.`,
            hit: c.attack,
            damage: dice,
          },
        ],
        portrait: 'monster',
        immune: ['poison', 'psychic'],
      },
    };
  },
});

const FORMS = {
  'spirit-steed-celestial': steed('celestial'),
  'spirit-steed-fey': steed('fey'),
  'spirit-steed-fiend': steed('fiend'),
  'spirit-insect-centipede': insect('centipede'),
  'spirit-insect-spider': insect('spider'),
  'spirit-insect-wasp': insect('wasp'),
  'spirit-dragon-acid': dragon('acid'),
  'spirit-dragon-cold': dragon('cold'),
  'spirit-dragon-fire': dragon('fire'),
  'spirit-dragon-lightning': dragon('lightning'),
  'spirit-dragon-poison': dragon('poison'),
  'spirit-object-medium': object('medium'),
  'spirit-object-large': object('large'),
  'spirit-object-huge': object('huge'),
} as const satisfies Record<string, SpiritForm>;

const spiritForm = (id: string): SpiritForm | undefined =>
  Object.hasOwn(FORMS, id) ? FORMS[id as keyof typeof FORMS] : undefined;

const idsOf = (group: string): string[] =>
  Object.keys(FORMS).filter((id) => id.startsWith(`spirit-${group}-`));
export const STEED_FORMS = idsOf('steed');
export const INSECT_FORMS = idsOf('insect');
export const DRAGON_FORMS = idsOf('dragon');
export const OBJECT_FORMS = idsOf('object');

export const isSpiritForm = (id: string): boolean => spiritForm(id) !== undefined;

/** Name in der Auswahl; null = kein solches Wesen. */
export const spiritLabel = (id: string, lang: Lang): string | null =>
  spiritForm(id)?.label[lang === 'en' ? 1 : 0] ?? null;

/** Schadensart, gegen die auch der Wirker resistent ist. */
export const spiritShares = (id: string): DamageType | undefined => spiritForm(id)?.shares;

/** So viele erscheinen; belebte Gegenstände nach Zaubermodifikator und Größe (0 = keiner). */
export function spiritCount(id: string, mod: number): number {
  const weight = spiritForm(id)?.weight;
  return weight ? Math.max(0, Math.floor(mod / weight)) : 1;
}

/** Monster-Eintrag in der gewünschten Sprache; null = kein solches Wesen. */
export function spiritEntry(id: string, c: SpiritCaster, lang: Lang): CompendiumEntry | null {
  const form = spiritForm(id);
  if (!form) return null;
  const { name, stats } = form.build(c, lang === 'en' ? 1 : 0);
  return {
    id,
    kind: 'monster',
    edition: '2024',
    name,
    nameEn: name,
    meta: stats.type,
    text: '',
    roll: '',
    level: null,
    uses: null,
    monster: stats,
    system: 'dnd5e',
    creature: null,
    assetId: null,
    source: 'srd',
  };
}
