import { z } from 'zod';
import { handShape } from './hand-schema';
import { classLevel, ruleLevel } from './class-features';
import { hasOwnRule, ownRuleLevel } from './own-rules';
import type { DamageType } from './damage';
import { rulesOf, type Edition } from './edition';
import type { Character, SheetItem } from './types';

/**
 * Waffenbeherrschung (D&D 5e, SRD 5.2.1): Jede Waffe hat eine Eigenschaft; wer sie beherrscht, nutzt
 * sie mit dem Angriff. Die Art erkennt der Name im Inventar („Langschwert +1“, „Schwert (Langschwert)“).
 * Gewählt im Bogen (`mastery1` …); freie Plätze füllen die Waffen im Inventar der Reihe nach.
 * Ausführung: server/weaponMastery.ts, Marken im Kampf: combat-marks.ts.
 */

export const MASTERIES = [
  'cleave',
  'graze',
  'nick',
  'push',
  'sap',
  'slow',
  'topple',
  'vex',
] as const;
export type Mastery = (typeof MASTERIES)[number];

interface Kind {
  mastery: Mastery;
  /** Deutscher Name zuerst (Anzeige), dann weitere Schreibweisen. */
  de: readonly [string, ...string[]];
  en: string;
  ranged?: boolean;
}

export const WEAPON_KINDS = {
  battleaxe: { mastery: 'topple', de: ['Streitaxt'], en: 'Battleaxe' },
  blowgun: { mastery: 'vex', de: ['Blasrohr'], en: 'Blowgun', ranged: true },
  club: { mastery: 'slow', de: ['Knüppel'], en: 'Club' },
  dagger: { mastery: 'nick', de: ['Dolch'], en: 'Dagger' },
  dart: { mastery: 'vex', de: ['Wurfpfeil'], en: 'Dart', ranged: true },
  flail: { mastery: 'sap', de: ['Flegel'], en: 'Flail' },
  glaive: { mastery: 'graze', de: ['Glefe'], en: 'Glaive' },
  greataxe: { mastery: 'cleave', de: ['Zweihandaxt'], en: 'Greataxe' },
  greatclub: { mastery: 'push', de: ['Zweihandknüppel'], en: 'Greatclub' },
  greatsword: { mastery: 'graze', de: ['Zweihandschwert', 'Zweihänder'], en: 'Greatsword' },
  halberd: { mastery: 'cleave', de: ['Hellebarde'], en: 'Halberd' },
  handCrossbow: { mastery: 'vex', de: ['Handarmbrust'], en: 'Hand Crossbow', ranged: true },
  handaxe: { mastery: 'vex', de: ['Beil', 'Handbeil'], en: 'Handaxe' },
  heavyCrossbow: { mastery: 'push', de: ['Schwere Armbrust'], en: 'Heavy Crossbow', ranged: true },
  javelin: { mastery: 'slow', de: ['Wurfspeer'], en: 'Javelin' },
  lance: { mastery: 'topple', de: ['Lanze'], en: 'Lance' },
  lightCrossbow: { mastery: 'slow', de: ['Leichte Armbrust'], en: 'Light Crossbow', ranged: true },
  lightHammer: { mastery: 'nick', de: ['Leichter Hammer'], en: 'Light Hammer' },
  longbow: { mastery: 'slow', de: ['Langbogen'], en: 'Longbow', ranged: true },
  longsword: { mastery: 'sap', de: ['Langschwert'], en: 'Longsword' },
  mace: { mastery: 'sap', de: ['Streitkolben'], en: 'Mace' },
  maul: { mastery: 'topple', de: ['Zweihandhammer'], en: 'Maul' },
  morningstar: { mastery: 'sap', de: ['Morgenstern'], en: 'Morningstar' },
  musket: { mastery: 'slow', de: ['Muskete'], en: 'Musket', ranged: true },
  pike: { mastery: 'push', de: ['Pike'], en: 'Pike' },
  pistol: { mastery: 'vex', de: ['Pistole'], en: 'Pistol', ranged: true },
  quarterstaff: { mastery: 'topple', de: ['Kampfstab'], en: 'Quarterstaff' },
  rapier: { mastery: 'vex', de: ['Rapier'], en: 'Rapier' },
  scimitar: { mastery: 'nick', de: ['Krummsäbel'], en: 'Scimitar' },
  shortbow: { mastery: 'vex', de: ['Kurzbogen'], en: 'Shortbow', ranged: true },
  shortsword: { mastery: 'vex', de: ['Kurzschwert'], en: 'Shortsword' },
  sickle: { mastery: 'nick', de: ['Sichel'], en: 'Sickle' },
  sling: { mastery: 'slow', de: ['Schleuder'], en: 'Sling', ranged: true },
  spear: { mastery: 'sap', de: ['Speer'], en: 'Spear' },
  trident: { mastery: 'topple', de: ['Dreizack'], en: 'Trident' },
  warPick: { mastery: 'sap', de: ['Kriegspicke'], en: 'War Pick' },
  warhammer: { mastery: 'push', de: ['Kriegshammer'], en: 'Warhammer' },
  whip: { mastery: 'slow', de: ['Peitsche'], en: 'Whip' },
} as const satisfies Readonly<Record<string, Kind>>;
export type WeaponKind = keyof typeof WEAPON_KINDS;

const KINDS: readonly (readonly [WeaponKind, Kind])[] = Object.entries(WEAPON_KINDS) as [
  WeaponKind,
  Kind,
][];

const BY_NAME: ReadonlyMap<string, WeaponKind> = new Map(
  KINDS.flatMap(([key, k]) => [...k.de, k.en].map((n) => [n.toLowerCase(), key] as const)),
);

/** Art der Waffe aus dem Namen: „Langschwert“, „Langschwert +1“, „Mondklinge (Langschwert)“. */
export function weaponKindOf(it: Pick<SheetItem, 'name' | 'weapon'> | null): WeaponKind | null {
  if (!it?.weapon) return null;
  const plain = it.name.trim().toLowerCase();
  const inner = /\(([^()]+)\)\s*$/.exec(plain)?.[1] ?? '';
  const names = [plain, plain.replace(/\s*\([^()]*\)\s*$/, ''), inner];
  for (const n of names) {
    const kind = BY_NAME.get(n.replace(/^\+\d\s+|[\s,]*\+\d$/g, '').trim());
    if (kind) return kind;
  }
  return null;
}

type Sheet = Pick<Character, 'templateId' | 'values'>;

export const MASTERY_KEYS = [
  'mastery1',
  'mastery2',
  'mastery3',
  'mastery4',
  'mastery5',
  'mastery6',
] as const;

const BARBARIAN = [
  [10, 4],
  [4, 3],
  [1, 2],
] as const;
const FIGHTER = [
  [16, 6],
  [10, 5],
  [4, 4],
  [1, 3],
] as const;
const steps = (table: readonly (readonly [number, number])[], level: number): number =>
  table.find(([from]) => level >= from)?.[1] ?? 0;

/** Wie viele Waffenarten der Bogen beherrscht; mehrere Klassen zählen zusammen. */
export function masterySlots(edition: Edition, c: Sheet): number {
  if (!rulesOf(edition).weaponMastery || c.templateId !== 'dnd5e') return 0;
  const two = (['paladin', 'ranger', 'rogue'] as const).filter((k) => classLevel(c, k) > 0).length;
  const all =
    steps(BARBARIAN, classLevel(c, 'barbarian')) +
    steps(FIGHTER, classLevel(c, 'fighter')) +
    steps(BARBARIAN, ownRuleLevel(c.values, 'masteryBarbarian')) +
    steps(FIGHTER, ownRuleLevel(c.values, 'masteryFighter')) +
    (two + (hasOwnRule(c.values, 'masteryTwo') ? 1 : 0)) * 2;
  return Math.min(MASTERY_KEYS.length, all);
}

/** Nur Barbar: Er beherrscht keine Fernkampfwaffen. */
const meleeOnly = (c: Sheet): boolean =>
  (['fighter', 'paladin', 'ranger', 'rogue'] as const).every((k) => classLevel(c, k) <= 0) &&
  !hasOwnRule(c.values, 'masteryFighter') &&
  !hasOwnRule(c.values, 'masteryTwo');

/** Waffenarten, die der Bogen wählen kann. */
export const masteryChoices = (c: Sheet): WeaponKind[] =>
  KINDS.filter(([, k]) => !k.ranged || !meleeOnly(c)).map(([key]) => key);

/** Beherrschte Arten: gewählte zuerst, freie Plätze füllen die Waffen im Inventar. */
export function masteredKinds(edition: Edition, c: Sheet & Pick<Character, 'items'>): WeaponKind[] {
  const slots = masterySlots(edition, c);
  if (!slots) return [];
  const allowed = new Set(masteryChoices(c));
  const chosen = MASTERY_KEYS.slice(0, slots).map((k) => c.values[k]);
  const owned = c.items.map((it) => (it.qty > 0 ? weaponKindOf(it) : null));
  const kinds = [...chosen, ...owned].filter(
    (k): k is WeaponKind => typeof k === 'string' && allowed.has(k as WeaponKind),
  );
  return [...new Set(kinds)].slice(0, slots);
}

/** Beherrschung, die dieser Bogen mit der Waffe nutzt; null = keine. */
export function masteryOf(
  edition: Edition,
  c: (Sheet & Pick<Character, 'items'>) | null,
  it: SheetItem | null,
): Mastery | null {
  const kind = weaponKindOf(it);
  return c && kind && masteredKinds(edition, c).includes(kind) ? WEAPON_KINDS[kind].mastery : null;
}

/** Stoßen: 3 m, nur bis Größe „groß“; Brutaler Hieb (Kraftvoll) 4,5 m, jede Größe. */
export const PUSH_M = 3;
export const FORCEFUL_M = 4.5;

/** Folgen, die der Angreifer am Treffer per Knopf auslöst. */
export const HIT_EFFECTS = [
  'topple',
  'push',
  'cleave',
  'forceful',
  'swapPush',
  'swapSap',
  'swapSlow',
] as const;
export type HitEffect = (typeof HIT_EFFECTS)[number];

/** Taktischer Meister (Kämpfer ab 9, 2024): ersetzt die Beherrschung der Waffe an diesem Angriff. */
export const TACTICAL_SWAPS = {
  swapPush: 'push',
  swapSap: 'sap',
  swapSlow: 'slow',
} as const satisfies Partial<Record<HitEffect, Mastery>>;
export type TacticalSwap = keyof typeof TACTICAL_SWAPS;
export const isTacticalSwap = (x: HitEffect): x is TacticalSwap => x in TACTICAL_SWAPS;

const TACTICAL_LEVEL = 9;

/** Wogegen der Kämpfer die Beherrschung `own` tauschen kann. */
export const tacticalSwaps = (edition: Edition, c: Sheet, own: Mastery): TacticalSwap[] =>
  rulesOf(edition).tacticalMaster && ruleLevel(c, 'tacticalMaster') >= TACTICAL_LEVEL
    ? (Object.keys(TACTICAL_SWAPS) as TacticalSwap[]).filter((k) => TACTICAL_SWAPS[k] !== own)
    : [];

/** Streifen: Schaden bei Fehlschlag. */
export interface Graze {
  amount: number;
  damageType?: DamageType;
}

const id = z.string().min(1).max(64);

/** Folge am Treffer auslösen. `targetId`: zweites Ziel beim Spalten. */
export const masteryMessage = z.object({
  type: z.literal('feature.mastery'),
  messageId: id,
  effect: z.enum(HIT_EFFECTS),
  targetId: id.optional(),
  ...handShape,
  lang: z.enum(['de', 'en']).optional(),
});
