import { z } from 'zod';
import { handShape } from './hand-schema';
import {
  formatTerm,
  parseDice,
  percentileOutcome,
  rollDice,
  type Rng,
  type RollResult,
} from './dice';
import { bulletsHit, fireModeSchema, repeatedDamage, type FireMode } from './percentFire';
import { percentManeuverMessage, type PercentManeuver } from './percentManeuver';
import { fieldNumber } from './sheets';
import { tensSchema } from './percent';
import { percentSystem, type PercentSystem } from './percentWeapons';
import { coverChoiceSchema } from './cover';
import type { Character } from './types';

/**
 * Kampf in Call of Cthulhu und Delta Green: Der Angreifer würfelt gegen die eigene Fertigkeit, das
 * Ziel wählt im Nahkampf Ausweichen oder Zurückschlagen. Erst dann würfelt der Server beide
 * Seiten: Niemand entscheidet nach dem Wurf des Gegners. Dazu Schaden und Wunden.
 */

const id = z.string().min(1).max(64);
export const DEFENSE_CHOICES = ['dodge', 'fight', 'dive', 'none'] as const;
export type DefenseChoice = (typeof DEFENSE_CHOICES)[number];

export const percentDuelMessages = [
  /** Angriff mit einem Prozentangriff (Schnellwurf `label`) des eigenen Bogens auf eine Figur. */
  z.object({
    type: z.literal('percent.attack'),
    as: id,
    label: z.string().trim().min(1).max(120),
    targetId: id,
    /** Bonus- bzw. Strafwürfel (Call of Cthulhu), sonst Schritte zu 20 % (Delta Green). */
    tens: tensSchema.optional(),
    hidden: z.boolean().optional(),
    cover: coverChoiceSchema.optional(),
    /** Mehrere Schüsse, Feuerstoß, Dauerfeuer; fehlt = ein Schuss. */
    fire: fireModeSchema.optional(),
    ...handShape,
  }),
  /** Manöver der Figur am Zug: Umwerfen, Entwaffnen, Festhalten, Losreißen. */
  percentManeuverMessage,
  /** Verteidigung des Ziels wählen; danach würfelt der Server beide Seiten. */
  z.object({
    type: z.literal('percent.defend'),
    messageId: id,
    choice: z.enum(DEFENSE_CHOICES),
    /** Zurückschlagen: Nahkampfangriff des eigenen Bogens; fehlt = der erste. */
    label: z.string().trim().min(1).max(120).optional(),
    ...handShape,
  }),
] as const;

/** Erfolgsgrad: 0 misslungen, 1 normal, 2 schwierig, 3 extrem, 4 kritisch. */
export type DuelLevel = 0 | 1 | 2 | 3 | 4;
const CRITICAL: DuelLevel = 4;
const EXTREME: DuelLevel = 3;

/** Warum der Angriff leichter oder schwerer wurde. */
export type DuelReason =
  | 'outnumbered'
  | 'pointBlank'
  | 'cover'
  | 'far'
  | 'veryFar'
  | 'aimed'
  | 'effect'
  | 'held'
  | 'prone'
  | 'dive'
  | 'stronger'
  | 'shots';

export interface DuelDefense {
  choice: DefenseChoice;
  /** Zurückschlagen: womit. */
  weapon?: string;
  roll: RollResult | null;
  target: number | null;
  level: DuelLevel;
}

/** Tödlichkeitswurf (Delta Green): höchstens so hoch wie der Wert = tot, sonst Summe der Ziffern. */
export interface LethalityResult {
  rating: number;
  roll: number;
  kill: boolean;
}

/** Feuerart eines Angriffs: Kugeln je Wurf, welcher Wurf von wie vielen, treffende Kugeln. */
export interface DuelFire {
  mode: FireMode;
  /** Fehlt Spielern bei Salven der SL: verriete die Fertigkeit. */
  rounds?: number;
  shot?: number;
  of?: number;
  hits?: number;
}

export interface AttackDuel {
  system: PercentSystem;
  /** Wartet auf die Verteidigung. */
  open?: true;
  /** Bogen des Angegriffenen, solange offen (Spieler kennen die Verknüpfung der Figur nicht). */
  defender?: string;
  /** Verteidigung ohne eigenen Nahkampfangriff: nur Ausweichen. */
  melee: boolean;
  /** Nötiger Erfolgsgrad (Entfernung). */
  need?: 'hard' | 'extreme';
  reasons?: DuelReason[];
  level?: DuelLevel;
  defense?: DuelDefense;
  /** Manöver statt Schaden; gelungen, wenn das Ziel getroffen ist. */
  maneuver?: PercentManeuver;
  /** Entwaffnet: Was fallen gelassen wurde. */
  dropped?: string;
  fire?: DuelFire;
  /** Der Verteidiger hat getroffen: Schaden gilt dem Angreifer. */
  counter?: true;
  /** Call of Cthulhu: Extremerfolg mit höchstem Schaden. */
  extreme?: true;
  lethality?: LethalityResult;
  /** Spieler, dem das Ziel gehört (nur Server, SL und er selbst): Er sieht den Angriff auch im Dunkeln. */
  owner?: string;
  /** Angaben zum Auflösen (nur Server). */
  pending?: { as: string; label: string; tens: number; fire?: FireMode };
  /** Angreifer bzw. Verteidiger führt die SL: Spieler sehen Ergebnis statt Werten. */
  gmAttacker?: true;
  gmDefender?: true;
}

const DELTA_GREEN_STEP = 20;
/** Doppelziffern (11, 22 …) sind in Delta Green kritisch bzw. Patzer. */
const isDouble = (total: number): boolean => total % 11 === 0;

export function duelLevel(system: PercentSystem, total: number, target: number): DuelLevel {
  if (total === 1) return CRITICAL;
  if (system === 'deltagreen') {
    if (total >= 100 || total > target) return 0;
    return isDouble(total) ? CRITICAL : 1;
  }
  const outcome = percentileOutcome(total, target);
  return outcome === 'extreme' ? 3 : outcome === 'hard' ? 2 : outcome === 'regular' ? 1 : 0;
}

const NEED: Record<NonNullable<AttackDuel['need']>, DuelLevel> = { hard: 2, extreme: 3 };
/** Reicht der Erfolgsgrad für die Entfernung? */
export const meetsNeed = (level: DuelLevel, need: AttackDuel['need']): boolean =>
  level > 0 && (!need || level >= NEED[need]);

export interface DuelSide {
  level: DuelLevel;
  total: number;
}

/** Wer trifft? `null` = niemand. */
export function duelWinner(
  system: PercentSystem,
  attacker: DuelSide,
  defender: DuelSide | null,
  choice: DefenseChoice,
): 'attacker' | 'defender' | null {
  // In Deckung geworfen erschwert nur den Schuss.
  if (!defender || choice === 'none' || choice === 'dive')
    return attacker.level > 0 ? 'attacker' : null;
  const counter = choice === 'fight' && defender.level > 0 ? 'defender' : null;
  if (attacker.level === 0) return counter;
  if (defender.level === 0 || attacker.level > defender.level) return 'attacker';
  if (attacker.level < defender.level) return counter;
  // Gleicher Grad: Delta Green vergleicht die Würfe, Cthulhu bevorzugt Ausweichende und Angreifer.
  if (system === 'deltagreen') return attacker.total > defender.total ? 'attacker' : counter;
  return choice === 'fight' ? 'attacker' : null;
}

/** Entfernung (Meter) gegen die Reichweiten der Waffe; null = zu weit. */
export function rangeStep(range: readonly number[], dist: number): 0 | 1 | 2 | null {
  const [base = 0, hard = base * 2, extreme = base * 4] = range;
  if (dist <= base) return 0;
  if (dist <= hard) return 1;
  return dist <= extreme ? 2 : null;
}

const FT = 0.3;
/** Nächste Nähe: ein Fünftel der Geschicklichkeit in Fuß (Call of Cthulhu). */
export const pointBlankMeters = (dex: number): number => Math.max(1, Math.floor(dex / 5)) * FT;

export const modifiedTarget = (system: PercentSystem, value: number, steps: number): number =>
  system === 'deltagreen' ? Math.max(0, value + steps * DELTA_GREEN_STEP) : value;

/** Höchstes Ergebnis eines Ausdrucks. */
export function maxOf(expression: string): number {
  return parseDice(expression).reduce((sum, x) => {
    if (x.type === 'number') return sum + x.sign * x.value;
    const dice = x.keep?.count ?? x.count;
    return sum + x.sign * dice * (x.sign > 0 ? x.sides : 1) * (x.factor ?? 1);
  }, 0);
}

const doubled = (expression: string): string =>
  parseDice(expression)
    .map((x, i) =>
      formatTerm(
        x.type === 'number' ? { ...x, value: x.value * 2 } : { ...x, factor: (x.factor ?? 1) * 2 },
        i === 0,
      ),
    )
    .join('');

export interface DamageSource {
  /** Schadenswurf samt Bonus. */
  damage?: string;
  /** Nur die Waffenwürfel. */
  dice?: string;
  impale?: boolean;
  lethality?: number;
}

const DIGIT_ZERO = 10;
const digit = (n: number): number => (n === 0 ? DIGIT_ZERO : n);

/**
 * Schadenswürfel, die man zum Angriff gleich mitwirft (echte Würfel): die eines gewöhnlichen
 * Treffers. Durchbohrt der Angriff, zählen die Waffenwürfel daraus.
 */
export function duelDice(system: PercentSystem, src: DamageSource, rounds = 1): string | undefined {
  if (system === 'deltagreen') return src.lethality ? 'd100' : src.damage;
  return src.damage && repeatedDamage(src.damage, bulletsHit(rounds, false));
}

/** Schaden eines Treffers. `initiated`: eigener Angriff (Zurückschlagen kennt keinen Extremschaden). */
export function duelDamage(
  system: PercentSystem,
  src: DamageSource,
  hit: { level: DuelLevel; need?: AttackDuel['need']; initiated: boolean; rounds?: number },
  rng: Rng,
): { damage: RollResult | null; extreme?: true; lethality?: LethalityResult; hits?: number } {
  const critical = hit.level === CRITICAL;
  if (system === 'deltagreen' && src.lethality) {
    const rating = src.lethality * (critical ? 2 : 1);
    const roll = rollDice('d100', rng);
    const sum = digit(Math.floor(roll.total / 10) % 10) + digit(roll.total % 10);
    return {
      damage: { ...roll, total: sum },
      lethality: { rating, roll: roll.total, kill: roll.total <= rating },
    };
  }
  if (!src.damage) return { damage: null };
  const roll = (expression: string): RollResult => {
    const r = rollDice(expression, rng);
    return { ...r, total: Math.max(0, r.total) };
  };
  if (system === 'deltagreen') return { damage: roll(critical ? doubled(src.damage) : src.damage) };
  // Auf äußerste Entfernung zählt nur ein kritischer Erfolg als Extremerfolg.
  const extreme = hit.initiated && hit.level >= (hit.need === 'extreme' ? CRITICAL : EXTREME);
  const rounds = hit.rounds ?? 1;
  const bullets = bulletsHit(rounds, extreme);
  const hits = rounds > 1 ? { hits: bullets } : {};
  if (!extreme) return { damage: roll(repeatedDamage(src.damage, bullets)), ...hits };
  const max = Math.max(0, maxOf(src.damage)) * bullets;
  // Von mehreren Kugeln durchbohrt die Hälfte.
  const pierced = repeatedDamage(src.dice ?? src.damage, Math.max(1, Math.floor(bullets / 2)));
  return { damage: roll(src.impale ? `${max}+${pierced}` : `${max}`), extreme: true, ...hits };
}

// ---------------------------------------------------------------------------------------------
// Panzerung und Wunden

export const ARMOR_FIELD = 'armor';
export const MAJOR_WOUND = 'majorWound';
export const DYING = 'dying';

type Sheet = Pick<Character, 'templateId' | 'values'>;

/** Panzerung vom Bogen (Punkte, die Schaden schluckt). */
export const percentArmor = (c: Sheet): number =>
  percentSystem(c.templateId) ? Math.max(0, fieldNumber(c.values[ARMOR_FIELD]) ?? 0) : 0;

/** TP-Maximum: Bogenfeld, sonst aus den Werten. */
export function percentHpMax(c: Sheet): number | null {
  const own = fieldNumber(c.values['hpMax']);
  if (own !== null && own > 0) return own;
  const [con, siz, str] = ['con', 'siz', 'str'].map((k) => fieldNumber(c.values[k]));
  if (con == null) return null;
  if (c.templateId === 'coc7') return siz == null ? null : Math.floor((con + siz) / 10);
  return str == null ? null : Math.ceil((con + str) / 2);
}

/** Initiative ist die Geschicklichkeit selbst; null = Bogen ohne Wert oder anderes System. */
export const percentInitiative = (c: Sheet): number | null =>
  percentSystem(c.templateId) ? fieldNumber(c.values['dex']) : null;

export interface Wound {
  /** Neue schwere Wunde (geht zu Boden, Konstitutionsprobe gegen Ohnmacht). */
  major: boolean;
  state: 'awake' | 'unconscious' | 'dying' | 'dead';
}

const DG_UNCONSCIOUS = 2;

/** Folgen eines Treffers. `before`/`after` = TP, `damage` = Schaden nach Panzerung. */
export function woundOf(c: Sheet, before: number, after: number, damage: number): Wound {
  if (c.templateId === 'deltagreen')
    return {
      major: false,
      state: after <= 0 ? 'dead' : after <= DG_UNCONSCIOUS ? 'unconscious' : 'awake',
    };
  const max = percentHpMax(c);
  if (max !== null && damage > max) return { major: true, state: 'dead' };
  const major = max !== null && damage * 2 >= max;
  if (after > 0) return { major, state: 'awake' };
  return { major, state: major || c.values[MAJOR_WOUND] === true ? 'dying' : 'unconscious' };
}
