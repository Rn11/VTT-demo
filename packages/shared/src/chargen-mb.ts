import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { rollDice, type Rng } from './dice';
import { entryToSheetItem, type CompendiumEntry } from './compendium';
import { localizeEntry } from './compendium-i18n';
import { SYSTEM_ENTRIES } from './compendium-systems';
import type { Name } from './levelup-data';
import { MB_FIELDS, mbArmorDie, type MbAbility } from './mb-rules';
import { MB_ARMORS, MB_POWERS, MB_WEAPONS } from './mb-compendium-data';
import {
  MB_ABILITY_KEYS,
  MB_BODIES,
  MB_CLASSES,
  MB_CLASS_KEYS,
  MB_CONTAINERS,
  MB_FLAWS,
  MB_GIFT_SIDES,
  MB_HABITS,
  MB_NAMES,
  MB_ODDITIES,
  MB_TOOLS,
  MB_TORCH_COUNT,
  type MbClassKey,
  type MbFind,
  type MbGift,
} from './chargen-mb-data';

export * from './chargen-mb-data';

/**
 * Geführte Charaktererstellung Mörk Borg: 3W6 je Fähigkeit, Klasse, Gebrechen, Ausrüstung. Was in
 * der Wahl `null` ist, würfelt der Server (`rollMorkBorg`); alles `null` = Held auf einen Klick.
 * `buildMorkBorg` ist rein und bekommt die Ergebnisse.
 */

type Lang = 'de' | 'en';
type Values = Character['values'];
export type MbScores = Record<MbAbility, number>;

/** 3W6 je Fähigkeit in der Reihenfolge Stärke, Gewandtheit, Präsenz, Zähigkeit. */
export const MB_ABILITY_ROLL_EXPRESSION = MB_ABILITY_KEYS.map(() => '3d6').join('+');
const SCORE_MIN = 3;
const SCORE_MAX = 18;
/** Ohne Klasse: Aufschlag auf zwei Fähigkeiten. */
export const MB_BOOST = 2;
const BOOST_COUNT = 2;
/** Wer eine Schriftrolle besitzt, würfelt schwächere Waffen und Rüstung. */
const SCROLL_WEAPON_DIE = 6;
const SCROLL_ARMOR_DIE = 2;
const POWER_DIE = 4;
const FOOD_DIE = 4;
const SILVER_UNIT = 10;
/** Rüstungsliste: keine, dann Stufe 1–3. */
export const MB_ARMOR_SIDES = MB_ARMORS.length + 1;

const score = z.number().int().min(SCORE_MIN).max(SCORE_MAX);
/** Platz (ab 0) in einer Liste; null = der Server würfelt. */
const index = (length: number) =>
  z
    .number()
    .int()
    .min(0)
    .max(length - 1)
    .nullable();

export const mbChoiceSchema = z.object({
  scores: z
    .object({ strength: score, agility: score, presence: score, toughness: score })
    .nullable(),
  cls: z.enum(MB_CLASS_KEYS).nullable(),
  /** Nur ohne Klasse: zwei verschiedene Fähigkeiten. */
  boosts: z.array(z.enum(MB_ABILITY_KEYS)).length(BOOST_COUNT).nullable(),
  gift: index(MB_GIFT_SIDES),
  body: index(MB_BODIES.length),
  flaw: index(MB_FLAWS.length),
  habit: index(MB_HABITS.length),
  weapon: index(MB_WEAPONS.length),
  armor: index(MB_ARMOR_SIDES),
  container: index(MB_CONTAINERS.length),
  tool: index(MB_TOOLS.length),
  oddity: index(MB_ODDITIES.length),
});
export type MbChoice = z.infer<typeof mbChoiceSchema>;

/** Alles dem Server überlassen. */
export const MB_RANDOM_CHOICE: MbChoice = {
  scores: null,
  cls: null,
  boosts: null,
  gift: null,
  body: null,
  flaw: null,
  habit: null,
  weapon: null,
  armor: null,
  container: null,
  tool: null,
  oddity: null,
};

export const mbChargenMessages = [
  /** Fertigen Mörk-Borg-Bogen anlegen; Spieler nur für sich selbst. Ohne Namen wird er gewürfelt. */
  z.object({
    type: z.literal('character.buildMorkBorg'),
    name: z.string().trim().min(1).max(120).nullable(),
    ownerPlayerId: z.string().min(1).max(64).nullable(),
    choice: mbChoiceSchema,
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

export class MbChargenError extends Error {
  constructor(public readonly code: 'chargenChoice') {
    super(code);
  }
}

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];

/** Fähigkeitswert aus der Wurfsumme samt Aufschlag der Klasse. */
export function mbAbilityValue(sum: number): number {
  if (sum <= 4) return -3;
  if (sum <= 6) return -2;
  if (sum <= 8) return -1;
  if (sum <= 12) return 0;
  if (sum <= 14) return 1;
  if (sum <= 16) return 2;
  return 3;
}

export function mbAbilities(
  scores: MbScores,
  cls: MbClassKey,
  boosts: readonly MbAbility[],
): MbScores {
  const c = MB_CLASSES[cls];
  const value = (k: MbAbility) =>
    mbAbilityValue(
      scores[k] + (c.adjust[k] ?? 0) + (c.boosts && boosts.includes(k) ? MB_BOOST : 0),
    );
  return {
    strength: value('strength'),
    agility: value('agility'),
    presence: value('presence'),
    toughness: value('toughness'),
  };
}

/** Bringt die Wahl sicher eine Schriftrolle mit? */
export const mbHasScroll = (c: Pick<MbChoice, 'cls' | 'tool' | 'oddity'>): boolean =>
  (c.cls !== null && !!MB_CLASSES[c.cls].powers) ||
  isScroll(c.tool === null ? null : MB_TOOLS[c.tool]) ||
  isScroll(c.oddity === null ? null : MB_ODDITIES[c.oddity]);

const isScroll = (f: MbFind | null | undefined): boolean =>
  f === 'scrollBlack' || f === 'scrollWhite';

/** Wie weit Waffen- und Rüstungsliste reichen. */
export function mbGearDice(cls: MbClassKey, scroll: boolean): { weapon: number; armor: number } {
  const { weaponDie, armorDie } = MB_CLASSES[cls];
  return {
    weapon: scroll ? Math.min(weaponDie, SCROLL_WEAPON_DIE) : weaponDie,
    armor: scroll ? Math.min(armorDie, SCROLL_ARMOR_DIE) : armorDie,
  };
}

/** Wirft MbChargenError, wenn die Wahl nicht passt. Klasse offen → nur, was jede Klasse darf. */
export function validateMbChoice(c: MbChoice): void {
  const fail = () => {
    throw new MbChargenError('chargenChoice');
  };
  if (c.boosts && (c.cls === null || !MB_CLASSES[c.cls].boosts)) fail();
  if (c.boosts && new Set(c.boosts).size !== c.boosts.length) fail();
  if (c.cls === null) {
    if (c.gift !== null || c.weapon !== null || c.armor !== null) fail();
    return;
  }
  if (c.gift !== null && c.gift >= MB_CLASSES[c.cls].gifts.length) fail();
  const dice = mbGearDice(c.cls, mbHasScroll(c));
  if (c.weapon !== null && c.weapon >= dice.weapon) fail();
  if (c.armor !== null && c.armor >= dice.armor) fail();
}

/** Vollständige Wahl samt aller Würfe. */
export interface MbRolled {
  scores: MbScores;
  cls: MbClassKey;
  boosts: MbAbility[];
  gift: number | null;
  body: number;
  flaw: number;
  habit: number;
  weapon: number;
  armor: number;
  container: number;
  tool: number;
  oddity: number;
  /** Schlüssel der Kräfte (Klasse und Funde). */
  powers: string[];
  /** Würfel ohne Zähigkeit bzw. Präsenz. */
  hp: number;
  powersLeft: number;
  omens: number;
  silver: number;
  food: number;
}

function drawTwo(rng: Rng): MbAbility[] {
  const first = rng(MB_ABILITY_KEYS.length) - 1;
  const step = rng(MB_ABILITY_KEYS.length - 1);
  return [first, (first + step) % MB_ABILITY_KEYS.length].map((i) => MB_ABILITY_KEYS[i]!);
}

/** Zieht Kräfte ohne Wiederholung; `null` = beliebige Farbe. */
function drawPowers(sides: readonly ('black' | 'white' | null)[], rng: Rng): string[] {
  return sides.reduce<string[]>((got, side) => {
    const left = MB_POWERS.filter((p) => (!side || p.side === side) && !got.includes(p.key));
    return [...got, left[rng(left.length) - 1]!.key];
  }, []);
}

const SCROLL_SIDE: Partial<Record<MbFind, 'black' | 'white'>> = {
  scrollBlack: 'black',
  scrollWhite: 'white',
};

/** Hat jemand schwerere Waffen oder Rüstung gewählt, als eine Schriftrolle erlaubt? */
const tooHeavyForScroll = (c: Pick<MbChoice, 'weapon' | 'armor'>): boolean =>
  (c.weapon ?? 0) >= SCROLL_WEAPON_DIE || (c.armor ?? 0) >= SCROLL_ARMOR_DIE;

/** Fund aus einer Liste; `noScroll` lässt Schriftrollen aus, damit das Schriftrollen-Limit gilt. */
function drawFind(list: readonly MbFind[], noScroll: boolean, rng: Rng): number {
  const open = list.flatMap((f, i) => (noScroll && isScroll(f) ? [] : [i]));
  return open[rng(open.length) - 1]!;
}

/** Alles Offene auswürfeln (nur Server); prüft die Wahl vorher. */
export function rollMorkBorg(c: MbChoice, rng: Rng): MbRolled {
  validateMbChoice(c);
  const pick = (chosen: number | null, sides: number) => chosen ?? rng(sides) - 1;
  const sum = () => rollDice('3d6', rng).total;
  const scores = c.scores ?? {
    strength: sum(),
    agility: sum(),
    presence: sum(),
    toughness: sum(),
  };
  const key = c.cls ?? MB_CLASS_KEYS[rng(MB_CLASS_KEYS.length) - 1]!;
  const cls = MB_CLASSES[key];
  const container = pick(c.container, MB_CONTAINERS.length);
  const noScroll = tooHeavyForScroll(c);
  const tool = c.tool ?? drawFind(MB_TOOLS, noScroll, rng);
  const oddity = c.oddity ?? drawFind(MB_ODDITIES, noScroll, rng);
  const found = [MB_TOOLS[tool]!, MB_ODDITIES[oddity]!].flatMap((f) => SCROLL_SIDE[f] ?? []);
  const powers = drawPowers([...found, ...Array<null>(cls.powers ?? 0).fill(null)], rng);
  const dice = mbGearDice(key, powers.length > 0);
  return {
    scores,
    cls: key,
    boosts: cls.boosts ? [...(c.boosts ?? drawTwo(rng))] : [],
    gift: cls.gifts.length ? pick(c.gift, cls.gifts.length) : null,
    body: pick(c.body, MB_BODIES.length),
    flaw: pick(c.flaw, MB_FLAWS.length),
    habit: pick(c.habit, MB_HABITS.length),
    weapon: pick(c.weapon, dice.weapon),
    armor: pick(c.armor, dice.armor),
    container,
    tool,
    oddity,
    powers,
    hp: rng(cls.hpDie),
    powersLeft: rng(POWER_DIE),
    omens: rng(cls.omenDie),
    silver: rollDice(`${cls.silverDice}d6`, rng).total * SILVER_UNIT,
    food: rng(FOOD_DIE),
  };
}

/** Zufälliger Name (nur Server). */
export const rollMbName = (rng: Rng): string => MB_NAMES[rng(MB_NAMES.length) - 1]!;

export const mbEntryOf = (kind: 'i' | 's', key: string): CompendiumEntry =>
  SYSTEM_ENTRIES.find((e) => e.id === `mb-${kind}-${key}`)!;

export function mbEntryItem(e: CompendiumEntry, qty: number, lang: Lang): SheetItem {
  const local = localizeEntry(e, lang);
  const it = entryToSheetItem({ ...local, name: lang === 'en' ? e.nameEn : e.name });
  // Doppelter Fund: Die Zeile zählt die Anwendungen aller Stücke.
  const uses = it.uses === null ? null : it.uses * qty;
  return { ...it, qty, uses, usesMax: uses };
}

const giftItem = (g: MbGift, lang: Lang): SheetItem => ({
  kind: g.kind,
  name: tr(g.name, lang),
  qty: 1,
  note: tr(g.note, lang),
  roll: g.roll ?? '',
  uses: g.uses ?? null,
  usesMax: g.uses ?? null,
});

export interface MbBuilt {
  values: Values;
  items: SheetItem[];
}

/** Fertiger Bogen aus Wahl und Server-Würfen. */
export function buildMorkBorg(r: MbRolled, lang: Lang = 'de'): MbBuilt {
  const cls = MB_CLASSES[r.cls];
  const abilities = mbAbilities(r.scores, r.cls, r.boosts);
  const hp = Math.max(1, r.hp + abilities.toughness);
  const armor = r.armor > 0 ? MB_ARMORS[r.armor - 1]! : null;
  const finds = [MB_TOOLS[r.tool]!, MB_ODDITIES[r.oddity]!].filter((f) => !isScroll(f));
  const shield = finds.includes('shield');
  const gift = r.gift === null ? undefined : cls.gifts[r.gift];
  const container = MB_CONTAINERS[r.container];

  const values: Values = {
    class: tr(cls.name, lang),
    traits: [MB_FLAWS[r.flaw]!, MB_BODIES[r.body]!, MB_HABITS[r.habit]!, cls.text]
      .map((n) => tr(n, lang))
      .join('\n'),
    ...abilities,
    hpMax: hp,
    hp,
    [MB_FIELDS.omens]: r.omens,
    [MB_FIELDS.omenDie]: cls.omenDie,
    [MB_FIELDS.powersLeft]: Math.max(0, r.powersLeft + abilities.presence),
    silver: r.silver,
    [MB_FIELDS.tier]: armor?.tier ?? 0,
    [MB_FIELDS.shield]: shield,
    ...(armor
      ? {
          [MB_FIELDS.armorText]: `${tr(armor.name, lang)} (−${lang === 'en' ? 'd' : 'W'}${mbArmorDie(armor.tier)})`,
        }
      : {}),
  };

  // Rüstung und Schild stehen in ihren Feldern; gleiche Funde zählen zusammen.
  const gear = new Map<string, number>();
  const add = (key: string, n: number) => gear.set(key, (gear.get(key) ?? 0) + n);
  if (container) add(container, 1);
  add('waterskin', 1);
  add('rations', r.food);
  for (const f of finds) if (f !== 'shield') add(f, f === 'torch' ? MB_TORCH_COUNT : 1);
  return {
    values,
    items: [
      mbEntryItem(mbEntryOf('i', MB_WEAPONS[r.weapon]!.key), 1, lang),
      ...[...gear].map(([key, n]) => mbEntryItem(mbEntryOf('i', key), n, lang)),
      ...(gift ? [giftItem(gift, lang)] : []),
      ...r.powers.map((key) => mbEntryItem(mbEntryOf('s', key), 1, lang)),
    ],
  };
}

/** Werte in Wurfreihenfolge aus einem Wurf mit MB_ABILITY_ROLL_EXPRESSION. */
export function mbScoresFromValues(values: readonly number[]): MbScores | null {
  const [strength, agility, presence, toughness] = values;
  if (values.length !== MB_ABILITY_KEYS.length) return null;
  return { strength: strength!, agility: agility!, presence: presence!, toughness: toughness! };
}
