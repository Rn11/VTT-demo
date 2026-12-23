import { parseDice } from './dice';
import { mbGiftRule } from './mb-gifts';
import { restsHungry } from './hunger';
import { RANGED_WORDS } from './percentWeapons';
import { fieldNumber, signed } from './sheets';
import type { Character, QuickRoll, SheetItem } from './types';

/**
 * Mörk Borg: Werte vom Bogen (Rüstung, Omen, Kräfte, Waffen), Zusammenbruch, Rast und Moral.
 * Nur die Mechanik; alle Texte und Tabellen sind selbst geschrieben. Angriffe: mb-attack.ts.
 */

export const MB_TEMPLATE = 'morkborg';
export const MB_DR = 12;

/** Bogenfelder. */
export const MB_FIELDS = {
  tier: 'armorTier',
  armorText: 'armor',
  shield: 'shield',
  omens: 'omens',
  omenDie: 'omenDie',
  powersLeft: 'powersLeft',
  dizzy: 'dizzy',
  infected: 'infected',
  brokenRounds: 'brokenRounds',
  morale: 'morale',
  attackDr: 'attackDr',
  defenseDr: 'defenseDr',
  weapon: 'weapon',
  /** Ohne Feld in der Vorlage: Spielzeit (Sekunden), bis zu der die Benommenheit anhält. */
  dizzyUntil: 'dizzyUntil',
  /** Ohne Feld in der Vorlage: Spielzeit (Sekunden), zu der die Figur verblutet ist. */
  bleedUntil: 'bleedUntil',
  /** Ohne Feld in der Vorlage: Abzug auf den Moralwert beim nächsten Moralwurf. */
  cowed: 'cowed',
} as const;

type Sheet = Pick<Character, 'templateId' | 'values'>;
type Values = Character['values'];

export const isMb = (c: Pick<Character, 'templateId'>): boolean => c.templateId === MB_TEMPLATE;
export const mbNumber = (c: Sheet, key: string): number => fieldNumber(c.values[key]) ?? 0;

// ---------------------------------------------------------------------------------------------
// Rüstung

export const MB_TIER_MAX = 3;
/** Schadenswürfel je Rüstungsstufe (Stufe 0 = keiner). */
const TIER_DIE = [0, 2, 4, 6] as const;
const ARMOR_DIE = /(?:^|[^\d])1?[dw]\s*([246])(?!\d)/i;
const ARMOR_WORDS: readonly (readonly [RegExp, number])[] = [
  [/schwer|heavy|platte|plate/i, 3],
  [/mittel|medium|kette|chain|mail/i, 2],
  [/leicht|light|leder|leather/i, 1],
];

/** Rüstungsstufe: eigenes Feld, sonst aus dem Text („Leder −W2“). */
export function mbArmorTier(c: Sheet): number {
  const own = fieldNumber(c.values[MB_FIELDS.tier]);
  if (own !== null) return Math.max(0, Math.min(MB_TIER_MAX, own));
  const text = String(c.values[MB_FIELDS.armorText] ?? '');
  const die = Number(ARMOR_DIE.exec(text)?.[1] ?? 0);
  if (die) return die / 2;
  return ARMOR_WORDS.find(([re]) => re.test(text))?.[1] ?? 0;
}

/** Würfelgröße der Rüstung, 0 = keine. */
export const mbArmorDie = (tier: number): number => TIER_DIE[tier] ?? 0;
export const mbShield = (c: Sheet): boolean => c.values[MB_FIELDS.shield] === true;

/** Aufschlag auf die DR: mittlere und schwere Rüstung macht unbeweglich. */
export const mbDefensePenalty = (tier: number): number => (tier >= 2 ? 2 : 0);
export const mbAgilityPenalty = (tier: number): number => (tier === 2 ? 2 : tier >= 3 ? 4 : 0);

/** Eigene DR eines Gegners (Feld), sonst 12. */
const drOf = (c: Sheet | null, key: string): number => {
  const own = c ? fieldNumber(c.values[key]) : null;
  return own !== null && own > 0 ? own : MB_DR;
};
/** DR, um diese Figur zu treffen. */
export const mbAttackDr = (target: Sheet | null): number => drOf(target, MB_FIELDS.attackDr);
/** DR, um diesen Gegner abzuwehren, samt Rüstung des Verteidigers. */
export const mbDefenseDr = (attacker: Sheet | null, defender: Sheet): number =>
  drOf(attacker, MB_FIELDS.defenseDr) + mbDefensePenalty(mbArmorTier(defender));

export type MbAbility = 'strength' | 'agility' | 'presence' | 'toughness';
/** `d20` + Fähigkeit. */
export function mbTest(c: Sheet, ability: MbAbility): string {
  const n = mbNumber(c, ability);
  return n ? `d20${signed(n)}` : 'd20';
}

// ---------------------------------------------------------------------------------------------
// Waffen

const hasDice = (expression: string): boolean => {
  try {
    return parseDice(expression).some((x) => x.type === 'dice');
  } catch {
    // Freitext statt Würfeln: keine Waffe.
    return false;
  }
};

const WEAPON_WORDS = /waffe|weapon|nahkampf|melee|fernkampf|ranged/i;

/** Nah- oder Fernkampfwaffe; null = keine Waffe. Gewählte Art geht vor, sonst Kurzinfo. */
export function mbWeaponOf(
  c: Pick<Character, 'templateId'>,
  it: Pick<SheetItem, 'kind' | 'roll' | 'weapon' | 'note' | 'name'>,
): { melee: boolean } | null {
  if (!isMb(c) || it.kind !== 'item' || !hasDice(it.roll)) return null;
  if (it.weapon) return { melee: it.weapon !== 'dex' };
  return WEAPON_WORDS.test(it.note) ? { melee: !RANGED_WORDS.test(`${it.name} ${it.note}`) } : null;
}

function weaponPair(
  c: Sheet,
  name: string,
  melee: boolean,
  damage: string,
  extra: Partial<QuickRoll> = {},
): QuickRoll[] {
  return [
    {
      label: name,
      expression: mbTest(c, melee ? 'strength' : 'presence'),
      cost: 'attack',
      mb: { melee },
      ...extra,
    },
    { label: `${name} ⚔`, expression: damage },
  ];
}

/** Vor dem Text im Waffenfeld: zerbrochen. */
const BROKEN_MARK = '✗';
const FIELD_DAMAGE = /(\d*)\s*[wd]\s*(\d+)(?:\s*([+-])\s*(\d+))?/i;

/** Waffe aus dem Textfeld des Bogens („Flegel W8“). */
function fieldWeapon(c: Sheet): { name: string; damage: string } | null {
  const text = String(c.values[MB_FIELDS.weapon] ?? '');
  const m = text.startsWith(BROKEN_MARK) ? null : FIELD_DAMAGE.exec(text);
  if (!m) return null;
  const damage = `${m[1] || 1}d${m[2]}${m[3] ? `${m[3]}${m[4]}` : ''}`;
  if (!hasDice(damage)) return null;
  const name = text
    .replace(m[0], '')
    .replace(/[([]\s*[)\]]/g, '')
    .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '');
  return { name: (name || 'Waffe').slice(0, 80), damage };
}

/** Angriffspaare („Flegel“, „Flegel ⚔“) aus Inventar und Waffenfeld. */
export function mbWeaponRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  useOf: (it: SheetItem) => Partial<QuickRoll>,
): QuickRoll[] {
  if (!isMb(c)) return [];
  const own = c.items.flatMap((it) => {
    const w = it.qty > 0 ? mbWeaponOf(c, it) : null;
    return w ? weaponPair(c, it.name, w.melee, it.roll, useOf(it)) : [];
  });
  const field = fieldWeapon(c);
  if (!field || own.some((q) => q.label === field.name)) return own;
  return [...weaponPair(c, field.name, !RANGED_WORDS.test(field.name), field.damage), ...own];
}

const TWO_HANDS = /zweih[aä]nd|(?:beide|zwei) hände|two[- ]hand|both hands/i;

/** Waffe für beide Hände? */
export const mbTwoHanded = (
  c: Pick<Character, 'templateId'>,
  it: Pick<SheetItem, 'kind' | 'roll' | 'weapon' | 'note' | 'name'>,
): boolean => TWO_HANDS.test(`${it.name} ${it.note}`) && mbWeaponOf(c, it) !== null;

/**
 * Hält die Figur einen Zweihänder? Im Inventar gilt er als gezogen, bis man ihn wegsteckt; das
 * Waffenfeld nennt immer die gezogene Waffe, außer sie steht auch im Inventar.
 */
export function mbHandsFull(c: Pick<Character, 'templateId' | 'values' | 'items'>): boolean {
  if (!isMb(c)) return false;
  if (c.items.some((it) => it.qty > 0 && it.equipped !== false && mbTwoHanded(c, it))) return true;
  const field = fieldWeapon(c);
  return (
    field !== null &&
    TWO_HANDS.test(String(c.values[MB_FIELDS.weapon])) &&
    !c.items.some((it) => it.name === field.name && mbTwoHanded(c, it))
  );
}

/** Was beim Patzer zerbrach: verbliebene Stücke im Inventar bzw. das Waffenfeld. */
export type MbBreak = { qty: number } | { field: true };
type Armed = Pick<Character, 'templateId' | 'values' | 'items'>;
type Rearmed = Partial<Pick<Character, 'values' | 'items'>>;

const setQty = (c: Armed, at: number, qty: number): Rearmed => ({
  items: c.items.map((it, i) => (i === at ? { ...it, qty } : it)),
});

/** Waffe eines Angriffs zerbrechen; null = nichts, was zerbrechen kann (Klauen, Fäuste). */
export function mbBreakWeapon(c: Armed, label: string): (Rearmed & { broke: MbBreak }) | null {
  const at = c.items.findIndex((it) => it.name === label && it.qty > 0 && mbWeaponOf(c, it));
  if (at >= 0) {
    const qty = c.items[at]!.qty - 1;
    return { ...setQty(c, at, qty), broke: { qty } };
  }
  if (fieldWeapon(c)?.name !== label) return null;
  const text = `${BROKEN_MARK} ${String(c.values[MB_FIELDS.weapon])}`;
  return { values: { ...c.values, [MB_FIELDS.weapon]: text }, broke: { field: true } };
}

/** Patzer aufgehoben: Die Waffe ist wieder ganz, falls sie seither niemand ersetzt hat. */
export function mbMendWeapon(c: Armed, label: string, broke: MbBreak): Rearmed | null {
  if ('field' in broke) {
    const text = String(c.values[MB_FIELDS.weapon] ?? '');
    if (!text.startsWith(BROKEN_MARK)) return null;
    const whole = text.slice(BROKEN_MARK.length).trimStart();
    return { values: { ...c.values, [MB_FIELDS.weapon]: whole } };
  }
  const at = c.items.findIndex((it) => it.name === label && it.qty === broke.qty);
  return at < 0 ? null : setQty(c, at, broke.qty + 1);
}

/** Kreaturbögen legen nur den Schaden ab („Biss ⚔“): Der Angriff dazu kommt hier. */
export function withMbAttacks(c: Sheet, rolls: readonly QuickRoll[]): QuickRoll[] {
  if (!isMb(c)) return [...rolls];
  return rolls.flatMap((q, i) => {
    const name = q.label.endsWith(' ⚔') ? q.label.slice(0, -2) : null;
    if (!name || rolls[i - 1]?.label === name) return [q];
    const [attack] = weaponPair(c, name, !RANGED_WORDS.test(name), q.expression);
    return [attack!, q];
  });
}

// ---------------------------------------------------------------------------------------------
// Kräfte

const POWER_WORDS = /schriftrolle|scroll|\bkraft\b|\bpower\b/i;
/** Schwerste Rüstung, in der Kräfte noch wirken (leicht). */
const POWER_TIER_MAX = 1;

/** Kraft aus einer Schriftrolle (Zauber mit Stufe oder so benannt)? */
export const isMbPower = (
  c: Pick<Character, 'templateId'>,
  it: Pick<SheetItem, 'kind' | 'level' | 'note' | 'name'>,
): boolean =>
  isMb(c) &&
  it.kind === 'ability' &&
  (it.level !== undefined || POWER_WORDS.test(`${it.name} ${it.note}`));

/** Warum gerade keine Kraft wirkt; null = geht. */
export function mbPowerBlock(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
): 'armor' | 'hands' | 'spent' | null {
  if (mbArmorTier(c) > POWER_TIER_MAX) return 'armor';
  if (mbHandsFull(c)) return 'hands';
  return mbNumber(c, MB_FIELDS.powersLeft) > 0 ? null : 'spent';
}

export function findMbPower(
  c: Pick<Character, 'templateId' | 'items'>,
  name: string,
): SheetItem | null {
  return c.items.find((it) => it.name === name && isMbPower(c, it)) ?? null;
}

type Bi = readonly [string, string];
/** Katastrophen (1W10), eigene Texte. */
const CATASTROPHES: readonly Bi[] = [
  [
    'Deine Zähne werden schwarz und flüstern im Schlaf deine Geheimnisse.',
    'Your teeth turn black and whisper your secrets while you sleep.',
  ],
  [
    'Alles Essen und Wasser der Gruppe ist auf der Stelle verdorben.',
    'All of the party’s food and water spoils on the spot.',
  ],
  [
    'Ein Doppelgänger von dir kriecht aus dem nächsten Schatten. Er hält sich für das Original.',
    'A double of you crawls out of the nearest shadow. It believes it is the original.',
  ],
  [
    'Dein Blut kocht: Jeder in deiner Nähe, auch du, nimmt 1W6 Schaden.',
    'Your blood boils: everyone near you, including you, takes 1d6 damage.',
  ],
  [
    'Die Kraft trifft statt des Ziels den Gefährten, der dir am nächsten steht.',
    'The power strikes your closest companion instead of its target.',
  ],
  [
    'Ein Auge wandert auf deinen Handrücken. Es blinzelt, sobald jemand lügt, auch du.',
    'One of your eyes moves to the back of your hand. It blinks whenever anyone lies, you included.',
  ],
  [
    'Glocken läuten, wo keine sind. Alles Feindselige im Umkreis weiß jetzt, wo ihr seid.',
    'Bells toll where there are none. Every hostile thing around now knows where you are.',
  ],
  [
    'Die Schriftrolle zerfällt zu Asche und kriecht dir in die Lunge: Die Kraft ist für immer verloren.',
    'The scroll crumbles to ash and crawls into your lungs: the power is lost for good.',
  ],
  [
    'Deine Toten holen dich ein: Bis zum Morgen folgt dir jemand, den du sterben ließest.',
    'Your dead catch up: until dawn someone you let die follows you around.',
  ],
  [
    'Die Sonne wird für einen Tag kleiner. Niemand außer dir scheint es zu bemerken.',
    'The sun shrinks for a day. Nobody but you seems to notice.',
  ],
];
export const MB_CATASTROPHE_SIDES = CATASTROPHES.length;
export const mbCatastropheText = (n: number, lang: 'de' | 'en'): string =>
  CATASTROPHES[n - 1]?.[lang === 'en' ? 1 : 0] ?? '';

/** Ergebnis einer Kraft (steht an der Probe im Protokoll). */
export interface MbPowerResult {
  name: string;
  /** Natürliche 20: Würfel verdoppelt. */
  crit?: true;
  /** Misslungen: verlorene TP, eine Stunde benommen. */
  loss?: number;
  /** Augenzahl der Katastrophentabelle. */
  catastrophe?: number;
}

// ---------------------------------------------------------------------------------------------
// Zusammenbruch, Rast, Moral

export type MbBroken = 'out' | 'limb' | 'eye' | 'bleed' | 'dead';
type Roll = (sides: number) => number;

/** Genau 0 TP: 1W4 entscheidet. `rounds` = Runden bis zum Aufstehen, `hours` = Stunden bis zum Tod. */
export function rollBroken(rng: Roll): {
  n: number;
  kind: MbBroken;
  rounds?: number;
  hours?: number;
} {
  const n = rng(4);
  if (n === 1) return { n, kind: 'out', rounds: rng(4) };
  if (n === 2) return { n, kind: rng(6) === 6 ? 'eye' : 'limb', rounds: rng(4) };
  if (n === 3) return { n, kind: 'bleed', hours: rng(2) };
  return { n, kind: 'dead' };
}

/** Liegt die Figur zerbrochen am Boden (steht nach Runden wieder auf oder verblutet)? */
export const mbDown = (c: Sheet): boolean =>
  isMb(c) && (mbNumber(c, MB_FIELDS.brokenRounds) > 0 || mbNumber(c, MB_FIELDS.bleedUntil) > 0);

const REST_DIE = { short: 4, long: 6 } as const;
const OMEN_DIE = 2;
const POWER_DIE = 4;

export interface MbRest {
  values: Values;
  /** Geheilte TP; negativ = Entzündung zehrt. */
  hp: number;
  /** Neu gewürfelt (nur nach einer Nacht). */
  powers?: number;
  omens?: number;
}

/**
 * Durchatmen heilt 1W4, eine Nacht 1W6. Nach der Nacht neue Kräfte (Präsenz + 1W4) und, wenn alle
 * Omen verbraucht sind, neue Omen. Mit Entzündung heilt nichts, die Nacht kostet 1W6 TP.
 */
export function mbRest(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  kind: 'short' | 'long',
  rng: Roll,
): MbRest {
  const hp = mbNumber(c, 'hp');
  const max = fieldNumber(c.values['hpMax']);
  const roll = rng(REST_DIE[kind]);
  const infected =
    c.values[MB_FIELDS.infected] === true && !c.items.some((it) => mbGiftRule(c, it).immune);
  const healed = max !== null && max > 0 ? Math.max(0, Math.min(max - hp, roll)) : roll;
  // Hungrig bringt die Rast keine TP.
  const rested = restsHungry(c) ? 0 : healed;
  const gain = infected ? (kind === 'long' ? -Math.min(roll, hp) : 0) : rested;
  const values: Values = { ...c.values, hp: hp + gain };
  if (kind === 'short') return { values, hp: gain };
  const powers = Math.max(0, mbNumber(c, 'presence') + rng(POWER_DIE));
  const omens =
    mbNumber(c, MB_FIELDS.omens) > 0
      ? undefined
      : rng(Math.max(1, fieldNumber(c.values[MB_FIELDS.omenDie]) ?? OMEN_DIE));
  return {
    values: {
      ...values,
      [MB_FIELDS.powersLeft]: powers,
      [MB_FIELDS.dizzy]: false,
      [MB_FIELDS.dizzyUntil]: '',
      ...(omens === undefined ? {} : { [MB_FIELDS.omens]: omens }),
    },
    hp: gain,
    powers,
    ...(omens === undefined ? {} : { omens }),
  };
}

export type MbMorale = 'holds' | 'flees' | 'yields';
/** Moralwurf 2W6: über dem Wert bricht der Mut; 1W6 entscheidet zwischen Flucht und Aufgabe. */
export const mbMoraleOutcome = (total: number, morale: number, rng: Roll): MbMorale =>
  total <= morale ? 'holds' : rng(6) <= 3 ? 'flees' : 'yields';

/** Fällt ein einzelner Gegner mit diesem Treffer auf ein Drittel seiner TP? */
export const mbMoraleShaken = (before: number, after: number, max: number): boolean =>
  after > 0 && after * 3 <= max && before * 3 > max;
