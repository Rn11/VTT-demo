import { computeAc } from './armor';
import { ruleLevel } from './class-features';
import { formatTerm, parseDice } from './dice';
import { rulesOf, type Edition } from './edition';
import { abilityModifier, fieldNumber, signed } from './sheets';
import type { Character, QuickRoll, SheetItem } from './types';

/**
 * Mönch (D&D 5e, SRD 5.1): waffenloser Schlag mit Kampfkunstwürfel, Ki-Aktionen und
 * Betäubender Schlag, Kampfkunst mit Mönchswaffen (weapons.ts). Ausführung: server/casterFeatures.ts.
 */

type Sheet = Pick<Character, 'templateId' | 'values'>;

/**
 * Ki-Aktionen (Bonusaktion): Schlaghagel, Geduldige Verteidigung, Schritt des Windes. 2024 gibt es
 * Rückzug und Spurt auch umsonst (`free…`), für einen Punkt kommt Ausweichen bzw. Rückzug dazu.
 */
export const KI_ACTIONS = [
  'flurry',
  'patientDefense',
  'stepDash',
  'stepDisengage',
  'freeDisengage',
  'freeDash',
] as const;
export type KiAction = (typeof KI_ACTIONS)[number];

export interface KiStep {
  cost: 0 | 1;
  dodge?: true;
  dash?: true;
  disengage?: true;
}

const STEPS: Readonly<Partial<Record<KiAction, KiStep>>> = {
  patientDefense: { cost: 1, dodge: true },
  stepDash: { cost: 1, dash: true },
  stepDisengage: { cost: 1, disengage: true },
};
const FOCUS_STEPS: Readonly<Partial<Record<KiAction, KiStep>>> = {
  freeDisengage: { cost: 0, disengage: true },
  patientDefense: { cost: 1, disengage: true, dodge: true },
  freeDash: { cost: 0, dash: true },
  stepDash: { cost: 1, disengage: true, dash: true },
};

/** Wirkung einer Ki-Aktion außer dem Schlaghagel; undefined = gibt es im Regelstand nicht. */
export const kiStepOf = (edition: Edition, action: KiAction): KiStep | undefined =>
  (rulesOf(edition).monk.freeSteps ? FOCUS_STEPS : STEPS)[action];

/** Angebotene Ki-Aktionen in Reihenfolge der Knöpfe. */
export const kiActions = (edition: Edition): KiAction[] => [
  'flurry',
  ...(Object.keys(rulesOf(edition).monk.freeSteps ? FOCUS_STEPS : STEPS) as KiAction[]),
];

/** Schläge des Schlaghagels. */
export function flurryBlows(edition: Edition, c: Sheet): number {
  const { thirdBlow } = rulesOf(edition).monk;
  return thirdBlow !== null && ruleLevel(c, 'ki') >= thirdBlow ? 3 : 2;
}

export const KI_LEVEL = 2;
export const STUN_LEVEL = 5;
/** Zählt zu Beginn jedes Zugs des Ziels herunter: deckt dessen nächsten Zug ganz ab. */
export const STUN_ROUNDS = 2;

export const monkLevel = (c: Sheet): number => ruleLevel(c, 'martialArts');

/** Kampfkunstwürfel nach Mönchsstufe. */
export function martialDie(edition: Edition, level: number): number {
  const [low, mid, high, top] = rulesOf(edition).monk.dice;
  return level >= 17 ? top : level >= 11 ? high : level >= 5 ? mid : low;
}

/** Einfache Nahkampfwaffen ohne „zweihändig“ und das Kurzschwert (SRD 5.1), auch magisch (+1). */
const MONK_WEAPON =
  /^(kurzschwert|shortsword|knüppel|club|dolch|dagger|beil|handbeil|handaxe|wurfspeer|javelin|leichter hammer|light hammer|streitkolben|mace|kampfstab|quarterstaff|sichel|sickle|speer|spear)(\s*\+\d)?$/i;
/** Leichte Kriegswaffen für den Nahkampf (2024), falls die Notiz fehlt. */
const LIGHT_MARTIAL = /^(krummsäbel|scimitar|kurzschwert|shortsword)(\s*\+\d)?$/i;
const LIGHT = /\bleicht\b|\blight\b/i;
const SIMPLE_MELEE = /einfache nahkampfwaffe|simple melee weapon/i;
const UNWIELDY = /zweihändig|two-handed|\bschwer\b|\bheavy\b/i;

export function isMonkWeapon(
  edition: Edition,
  it: Pick<SheetItem, 'name' | 'note' | 'weapon'>,
): boolean {
  if (!it.weapon || it.weapon === 'dex') return false;
  const name = it.name.trim();
  // 2024 zählen auch zweihändige einfache Waffen und jede leichte Kriegswaffe.
  if (rulesOf(edition).monk.lightMartial)
    return (
      SIMPLE_MELEE.test(it.note) ||
      LIGHT.test(it.note) ||
      MONK_WEAPON.test(name) ||
      LIGHT_MARTIAL.test(name)
    );
  return !UNWIELDY.test(it.note) && (SIMPLE_MELEE.test(it.note) || MONK_WEAPON.test(name));
}

/** Führt der Mönch diese Waffe mit Kampfkunst? Nur ohne Rüstung und Schild. */
export function usesMartialArts(
  edition: Edition,
  c: Sheet & { items?: readonly SheetItem[] },
  it: Pick<SheetItem, 'name' | 'note' | 'weapon'>,
): boolean {
  if (monkLevel(c) <= 0 || !isMonkWeapon(edition, it)) return false;
  const { armor, shield } = computeAc({ ...c, items: [...(c.items ?? [])] });
  return !armor && !shield;
}

/** Kampfkunstwürfel statt des Waffenwürfels, wenn er größer ist. */
export function martialDice(edition: Edition, c: Sheet, roll: string): string {
  const die = martialDie(edition, monkLevel(c));
  const terms = parseDice(roll);
  const at = terms.findIndex((t) => t.type === 'dice');
  return terms
    .map((t, i) =>
      formatTerm(
        i === at && t.type === 'dice' && t.count === 1 && t.sides < die ? { ...t, sides: die } : t,
        i === 0,
      ),
    )
    .join('');
}

const mod = (c: Sheet, key: string): number => abilityModifier(fieldNumber(c.values[key]) ?? 10);

/** SG des Betäubenden Schlags: 8 + Übungsbonus + Weisheit. */
export const kiDc = (c: Sheet): number => 8 + (fieldNumber(c.values['prof']) ?? 0) + mod(c, 'wis');

const NAMES = ['Waffenloser Schlag', 'Unarmed Strike'] as const;
const BONUS_SUFFIX = ' (BA)';

/** Name des Schlags in der Sprache des Bogens (Eintrag „Kampfkunst“ bzw. „Martial Arts“). */
export const unarmedName = (c: Pick<Character, 'items'>): string =>
  NAMES[c.items.some((it) => /^martial arts\b/i.test(it.name)) ? 1 : 0];

/** Bogen einer Person mit Klasse; Monster („HG 5“) haben ihre eigenen Angriffe, Gestalten auch. */
const canPunch = (c: Sheet & { form?: unknown }): boolean => {
  const cls = String(c.values['class'] ?? '').trim();
  return c.templateId === 'dnd5e' && !c.form && !!cls && !/^(?:HG|CR)(?![a-zäöü])/i.test(cls);
};

/** Waffenloser Schlag als Angriff und Schaden (ohne Kampfkunst 1 + Stärke); null = Monster. */
export function unarmedStrike(
  edition: Edition,
  c: Sheet,
): { attack: string; damage: string } | null {
  const level = monkLevel(c);
  const prof = fieldNumber(c.values['prof']) ?? 0;
  if (level <= 0) {
    if (!canPunch(c)) return null;
    const str = mod(c, 'str');
    return { attack: `d20${signed(str + prof)}`, damage: String(Math.max(0, 1 + str)) };
  }
  const best = Math.max(mod(c, 'str'), mod(c, 'dex'));
  const damage = `1d${martialDie(edition, level)}`;
  return {
    attack: `d20${signed(best + prof)}`,
    damage: best === 0 ? damage : `${damage}${signed(best)}`,
  };
}

/** Ist dieser Wurf (Angriff oder Schaden) der waffenlose Schlag des Bogens? */
export const isUnarmed = (c: Sheet, label: string | undefined): boolean => {
  const plain = label?.replace(/ ⚔$/, '');
  return (
    (monkLevel(c) > 0 || canPunch(c)) &&
    NAMES.some((n) => plain === n || plain === n + BONUS_SUFFIX)
  );
};

export const UNARMED_RANGE = { melee: 1.5 } as const;

/** Schnellwürfe: Schlag in der Angriffsaktion, bei Mönchen auch als Bonusaktion (Kampfkunst). */
export function unarmedRolls(edition: Edition, c: Sheet & Pick<Character, 'items'>): QuickRoll[] {
  const strike = unarmedStrike(edition, c);
  if (!strike) return [];
  const name = unarmedName(c);
  // Eigene Waffe gleichen Namens im Inventar geht vor.
  if (c.items.some((it: SheetItem) => it.weapon && it.name === name)) return [];
  return [
    { label: name, cost: 'attack' as const },
    ...(monkLevel(c) > 0 ? [{ label: name + BONUS_SUFFIX, cost: 'bonus' as const }] : []),
  ].flatMap(({ label, cost }): QuickRoll[] => [
    { label, expression: strike.attack, cost, range: UNARMED_RANGE },
    { label: `${label} ⚔`, expression: strike.damage, damageType: 'bludgeoning' },
  ]);
}
