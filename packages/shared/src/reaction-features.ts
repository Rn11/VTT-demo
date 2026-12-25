import type { AttackResult, AttackTarget } from './attack';
import { bardLevel, bardicDieAt, bardicUses } from './bardic';
import { hasSubclass, poolLeft } from './caster-features';
import { damageParts, ruleLevel, type DamagePart } from './class-features';
import type { DamageType } from './damage';
import { sumTerms, type RolledTerm, type RollResult } from './dice';
import { rulesOf, type Edition } from './edition';
import { kiDc, martialDie, monkLevel } from './monk';
import { hasOwnRule } from './own-rules';
import type { ReactionSpell } from './reactions';
import { abilityModifier, fieldNumber, signed } from './sheets';
import type { Character } from './types';

/**
 * Reaktionen aus Merkmalen (D&D 5e, SRD 5.1 und 5.2.1), direkt am Treffer angeboten: Unglaubliches
 * Ausweichen, Parieren, Geschosse abwehren bzw. Angriffe umleiten, Schneidende Worte. Hier steht, wer
 * was kann und was es am Schaden ändert; angeboten und gebucht wird auf dem Server
 * (server/reactionFeatures.ts).
 */

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'> & Partial<Pick<Character, 'form'>>;

const DODGE_LEVEL = 5;
const DEFLECT_LEVEL = 3;
const LORE_LEVEL = 3;
/** Reichweite von Schneidende Worte und Höllischer Tadel (60 Fuß). */
export const CUT_RANGE_M = 18;
export const REBUKE_RANGE_M = 18;
/** Zurückgeworfenes Geschoss: normale und weite Reichweite (20/60 Fuß). */
export const THROWN_BACK = { normal: 6, long: 18 } as const;

/** Name am Zeilenanfang der Merkmale (Monster) oder als Eintrag des Bogens. */
const named = (c: Sheet, names: string): boolean =>
  new RegExp(`(?:^|\\n|[:,;]\\s)[\\s*_•-]*(?:${names})(?=\\s*(?:$|[\\n:.,;(*_]))`, 'iu').test(
    String(c.values['features'] ?? ''),
  ) ||
  c.items.some(
    (it) =>
      it.kind === 'ability' &&
      it.level === undefined &&
      new RegExp(`^(?:${names})\\s*(?:$|\\()`, 'iu').test(it.name),
  );

const isDnd = (c: Sheet): boolean => c.templateId === 'dnd5e';

/** Unglaubliches Ausweichen: Schurke ab Stufe 5 oder so benannt. */
export const hasUncannyDodge = (c: Sheet): boolean =>
  isDnd(c) &&
  (ruleLevel(c, 'uncannyDodge') >= DODGE_LEVEL ||
    named(c, 'Unglaubliches Ausweichen|Uncanny Dodge'));

const deflectLevel = (c: Sheet): number => ruleLevel(c, 'deflect');

/** Geschosse abwehren (2014), Angriffe umleiten (2024): Der Abzug hängt an der Mönchsstufe. */
export const canDeflect = (c: Sheet): boolean => isDnd(c) && deflectLevel(c) >= DEFLECT_LEVEL;

/** Schneidende Worte: Barde ab Stufe 3 mit dem Kolleg des Wissens, solange Inspiration übrig ist. */
export const canCut = (c: Sheet): boolean =>
  isDnd(c) &&
  (hasOwnRule(c.values, 'cuttingWords')
    ? bardLevel(c) > 0
    : bardLevel(c) >= LORE_LEVEL &&
      (hasSubclass(c, 'bard', LORE_LEVEL) || named(c, 'Schneidende Worte|Cutting Words'))) &&
  bardicUses(c) !== 0;

export const cutDice = (c: Sheet): string => `1d${bardicDieAt(bardLevel(c))}`;

const PARRY = /^[ \t*_•-]*(?:Reaktion:\s*|Reaction:\s*)?(?:Parieren|Parry)\b([^\n]*)/imu;
/** „+3 RK gegen …“, „fügt seiner RK gegen diesen Angriff 3 hinzu“, „adds 3 to its AC“. */
const PARRY_BONUS = [
  /\+\s*(\d{1,2})\s*(?:auf (?:die|seine|ihre) )?(?:RK|AC|Rüstungsklasse)/iu,
  /(?:RK|Rüstungsklasse)[^.\d]{0,60}(\d{1,2})\s+hinzu/iu,
  /adds\s+(\d{1,2})\s+to\s+(?:its|his|her|their)\s+AC/iu,
];
const PARRY_MAX = 10;

/** Parieren aus dem Merkmalstext: Bonus auf die RK gegen einen Nahkampftreffer; null = kann es nicht. */
export function parryBonus(c: Sheet): number | null {
  if (!isDnd(c)) return null;
  const entry = c.items.find(
    (it) => it.kind === 'ability' && /^(?:Parieren|Parry)\b/i.test(it.name),
  );
  const text = PARRY.exec(String(c.values['features'] ?? ''))?.[1] ?? entry?.note ?? '';
  const hit = PARRY_BONUS.map((re) => re.exec(text)?.[1]).find((n) => n !== undefined);
  const n = Number(hit ?? 0);
  return n > 0 && n <= PARRY_MAX ? n : null;
}

export const IMMUNE_CHARMED =
  /^[ \t*_•-]*(?:Immun gegen Zustände|Zustandsimmunität(?:en)?|Immunität(?:en)?|Condition Immunit(?:y|ies)|Immunities)\b[^\n]*(?:bezaubert|charmed)/imu;

/** Regelstand 2014: Wer gegen Bezauberung immun ist, den lassen Schneidende Worte kalt. */
export const ignoresWords = (edition: Edition, c: Sheet | null): boolean =>
  rulesOf(edition).reactions.wordsCharm &&
  !!c &&
  IMMUNE_CHARMED.test(String(c.values['features'] ?? ''));

const mod = (c: Sheet, key: string): number => abilityModifier(fieldNumber(c.values[key]) ?? 10);

/** Um so viel senkt der Mönch den Schaden. */
export const deflectDice = (c: Sheet): string => `1d10${signed(mod(c, 'dex') + deflectLevel(c))}`;

const PHYSICAL: readonly DamageType[] = ['bludgeoning', 'piercing', 'slashing'];

/** Lässt sich dieser Treffer abwehren? `spell`: Der Angriff ist ein Zauber. */
export function deflectable(
  edition: Edition,
  c: Sheet,
  attack: Pick<AttackResult, 'kind' | 'damageType' | 'extras'>,
  spell: boolean,
): boolean {
  const { deflect } = rulesOf(edition).reactions;
  if (deflect === 'missiles') return attack.kind === 'ranged' && !spell;
  if (deflectLevel(c) >= deflect.anyTypeFrom) return true;
  const types = [attack.damageType, ...(attack.extras ?? []).map((x) => x.damageType)];
  // Ohne Angabe entscheidet der Tisch.
  return !attack.damageType || types.some((x) => !!x && PHYSICAL.includes(x));
}

/** Zurückwerfen kostet einen Punkt aus dem Vorrat. */
export const canRedirect = (c: Sheet): boolean => canDeflect(c) && poolLeft(c, 'ki') > 0;

export interface Redirect {
  /** 2014: Fernkampfangriff; 2024: Geschicklichkeitsrettung des Ziels. */
  attack?: string;
  dc?: number;
  damage: string;
}

/** Abgewehrten Angriff auf ein anderes Ziel lenken. */
export function redirectOf(edition: Edition, c: Sheet): Redirect {
  const die = martialDie(edition, Math.max(monkLevel(c), deflectLevel(c)));
  const dex = mod(c, 'dex');
  const plus = dex === 0 ? '' : signed(dex);
  if (rulesOf(edition).reactions.redirect === 'save')
    return { dc: kiDc(c), damage: `2d${die}${plus}` };
  const prof = fieldNumber(c.values['prof']) ?? 0;
  return { attack: `1d20${signed(dex + prof)}`, damage: `1d${die}${plus}` };
}

/** Höllischer Tadel: 2W10 Feuer, +1W10 je Grad über 1. */
export const rebukeDice = (slot: number): string => `${1 + Math.max(1, slot)}d10`;

// ---- Schaden ----

/** Was Reaktionen am Schaden eines Ziels ändern: erst der Abzug, dann die Hälfte. */
export interface DamageCut {
  less?: number;
  half?: true;
}

function minus(parts: readonly DamagePart[], less: number): DamagePart[] {
  let left = less;
  return parts.map((p) => {
    const off = Math.min(left, p.amount);
    left -= off;
    return { ...p, amount: p.amount - off };
  });
}

/** Halbiert die Summe (abgerundet), auf die Teile verteilt. */
function halve(parts: readonly DamagePart[]): DamagePart[] {
  let before = 0;
  return parts.map((p) => {
    const after = before + p.amount;
    const amount = Math.floor(after / 2) - Math.floor(before / 2);
    before = after;
    return { ...p, amount };
  });
}

/**
 * Schaden eines Angriffs an einem Ziel je Schadensart, nach dessen Reaktionen und vor seiner Abwehr
 * (Resistenz …). Leer = nichts kommt an. Einzige Stelle, die das rechnet: Protokoll, Gruppenangriff
 * und Server fragen alle hier.
 */
export function targetParts(
  attack: Pick<AttackResult, 'damage' | 'damageType' | 'extras'>,
  target?: Pick<AttackTarget, 'cut'>,
  /** Grundschaden, falls schon etwas abgezogen ist (Panzerung). */
  amount = attack.damage?.total ?? 0,
): DamagePart[] {
  const { damageType, extras } = attack;
  const parts = damageParts({ amount, ...(damageType ? { damageType } : {}) }, extras);
  const cut = target?.cut;
  if (!cut) return parts;
  const less = minus(parts, cut.less ?? 0);
  return (cut.half ? halve(less) : less).filter((p) => p.amount > 0);
}

export const partsTotal = (parts: readonly DamagePart[]): number =>
  parts.reduce((sum, p) => sum + p.amount, 0);

/** Ergebnis eines Würfels von einem anderen Wurf abziehen (Schneidende Worte). */
export function subtractRoll(roll: RollResult, by: RollResult): RollResult {
  const less = by.terms.map((x): RolledTerm => ({ ...x, sign: x.sign === 1 ? -1 : 1 }));
  const terms = [...roll.terms, ...less];
  return {
    ...roll,
    expression: `${roll.expression}-${by.expression}`,
    terms,
    total: sumTerms(terms),
  };
}

/** Ändert diese Reaktion noch etwas am Schaden dieser Nachricht? */
export const changesDamage = (spell: ReactionSpell): boolean =>
  spell !== 'rebuke' && spell !== 'redirect';
