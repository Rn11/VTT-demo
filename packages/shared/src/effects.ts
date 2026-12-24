import { z } from 'zod';
import { withAdvantage, combineAdvantage, expressionAdvantage } from './advantage';
import type { SituationSource } from './advantage';
import { buffSpeedFactor, type TokenBuff } from './buffs';
import { DAMAGE_TYPE_TEMPLATE, damageTypeSchema } from './damage';
import { TENS_MAX, parseDice } from './dice';
import { percentSystem } from './percentWeapons';
import { allowsTens } from './percent';
import { getTemplate } from './sheets';

/**
 * Eigene Effekte der Spielleitung, die mitrechnen (Hausregeln ohne Programmieren). Sie hängen als
 * `TokenEffect` an Figuren, auch außerhalb des Kampfs, und laufen durch dieselben Stellen wie die
 * Zauber aus buffs.ts. Vorlagen liegen je Abenteuer (`adventures.effect_templates`, nur SL).
 */

export const EFFECT_ICONS = [
  '🌀',
  '💪',
  '🛡️',
  '⚔️',
  '🔥',
  '❄️',
  '☠️',
  '🩸',
  '💚',
  '🍀',
  '👁️',
  '💨',
  '🕸️',
  '🎵',
  '😱',
  '🍺',
  '🌙',
  '☀️',
] as const;

export const EFFECTS_PER_TOKEN = 20;
export const EFFECT_TEMPLATES_MAX = 100;
export const EFFECT_NAME_MAX = 40;
export const EFFECT_ROUNDS_MAX = 14_400;
const EFFECT_TARGETS_MAX = 50;
const AC_MAX = 20;
/** Meter. */
const SPEED_MAX = 60;
/** Delta Green: Vorteil bzw. Nachteil auf Proben verschiebt den Zielwert. */
const DELTA_GREEN_STEP = 20;
const PERCENT_MAX = 99;

const TERM = String.raw`(?:\d{1,2}[dw]\d{1,3}|\d{1,3})`;
const DICE = new RegExp(`^${TERM}(?:[+-]${TERM}){0,3}$`, 'i');
const BONUS = new RegExp(`^[+-]?${TERM}(?:[+-]${TERM}){0,3}$`, 'i');

const rollable = (expression: string): boolean => {
  try {
    parseDice(expression);
    return true;
  } catch {
    return false;
  }
};

const plain = (s: string): string => s.replace(/\s/g, '').replace(/−/g, '-').toLowerCase();
const signed = (s: string): string => (/^[+-]/.test(s) ? s : `+${s}`);

/** Zuschlag wie „+1W4“, „-2“ oder „1W6+1“; gespeichert immer mit Vorzeichen. */
export const effectBonusSchema = z
  .string()
  .max(30)
  .transform(plain)
  .refine((s) => BONUS.test(s) && rollable(`1d20${signed(s)}`))
  .transform((s) => signed(s).replace(/w/g, 'd'));

/** Würfel für Schaden bzw. Heilung je Runde. */
export const effectDiceSchema = z
  .string()
  .max(30)
  .transform(plain)
  .refine((s) => DICE.test(s) && rollable(s))
  .transform((s) => s.replace(/w/g, 'd'));

const modeSchema = z.enum(['advantage', 'disadvantage']);

export const effectModsSchema = z.object({
  attack: effectBonusSchema.optional(),
  damage: effectBonusSchema.optional(),
  save: effectBonusSchema.optional(),
  check: effectBonusSchema.optional(),
  ac: z.number().int().min(-AC_MAX).max(AC_MAX).optional(),
  /** Meter je Zug. */
  speed: z.number().min(-SPEED_MAX).max(SPEED_MAX).optional(),
  attackMode: modeSchema.optional(),
  saveMode: modeSchema.optional(),
  checkMode: modeSchema.optional(),
  /** Zu Beginn jedes eigenen Zugs; die Dauer zählt an dessen Ende herunter. */
  turn: z
    .object({
      kind: z.enum(['damage', 'heal']),
      roll: effectDiceSchema,
      damageType: damageTypeSchema.optional(),
    })
    .optional(),
});
export type EffectMods = z.infer<typeof effectModsSchema>;
export type EffectField = keyof EffectMods;

const id = z.string().min(1).max(64);
const effectShape = {
  name: z.string().trim().min(1).max(EFFECT_NAME_MAX),
  icon: z.enum(EFFECT_ICONS),
  /** Runden; null = bis die SL ihn entfernt. */
  rounds: z.number().int().min(1).max(EFFECT_ROUNDS_MAX).nullable(),
  /** Verdeckt: Spieler sehen den Effekt nicht. */
  hidden: z.boolean().optional(),
  mods: effectModsSchema,
};

export const tokenEffectSchema = z.object({ id, ...effectShape });
/** Eigener Effekt an einer Figur. Bei NSC sehen Spieler nur Name, Symbol und Runden. */
export type TokenEffect = z.infer<typeof tokenEffectSchema>;
/** Gespeicherte Vorlage der SL. */
export type EffectTemplate = TokenEffect;

export const effectMessages = [
  z.object({
    type: z.literal('effect.add'),
    tokenIds: z.array(id).min(1).max(EFFECT_TARGETS_MAX),
    ...effectShape,
  }),
  z.object({ type: z.literal('effect.remove'), tokenId: id, effectId: id }),
  /** Vorlage anlegen; eine gleichnamige wird ersetzt. */
  z.object({ type: z.literal('effect.template.save'), ...effectShape }),
  z.object({ type: z.literal('effect.template.remove'), id }),
] as const;

/** Gespeicherte Liste lesen; Unbrauchbares fällt weg. */
export function normalizeEffects(raw: unknown, max = EFFECTS_PER_TOKEN): TokenEffect[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((x) => {
      const r = tokenEffectSchema.safeParse(x);
      return r.success ? [r.data] : [];
    })
    .slice(0, max);
}

type Effects = readonly TokenEffect[] | undefined;
/** Worauf ein Bonus zählt. */
export type EffectRoll = 'attack' | 'save' | 'check';

/** Zusatz zum Ausdruck („+1d4-2“); leer = keiner. */
export const effectTerm = (effects: Effects, field: EffectRoll | 'damage'): string =>
  (effects ?? []).map((e) => e.mods[field] ?? '').join('');

/** Zusatz mit umgekehrten Vorzeichen: Was dem Angreifer hilft, erschwert die Abwehr. */
export const opposedTerm = (term: string): string =>
  term.replace(/[+-]/g, (x) => (x === '+' ? '-' : '+'));

/** Vorteil und Nachteil aus Effekten; verdeckte sind für Spieler gekennzeichnet. */
export const effectSources = (effects: Effects, roll: EffectRoll): SituationSource[] =>
  (effects ?? []).flatMap((e) => {
    const effect = e.mods[`${roll}Mode`];
    return effect
      ? [{ reason: 'effect' as const, effect, ...(e.hidden ? { secret: true as const } : {}) }]
      : [];
  });

/** W20-Ausdruck samt Bonus und Vorteil/Nachteil aus Effekten. */
export function effectExpression(expression: string, effects: Effects, roll: EffectRoll): string {
  const sources = effectSources(effects, roll);
  const base = sources.length
    ? withAdvantage(expression, combineAdvantage(expressionAdvantage(expression), sources))
    : expression;
  return base + effectTerm(effects, roll);
}

/** +1 Vorteil, −1 Nachteil, 0 keins oder beides (Bonus-/Strafwürfel der Prozentsysteme). */
export function effectStep(effects: Effects, roll: EffectRoll): -1 | 0 | 1 {
  const mode = combineAdvantage('normal', effectSources(effects, roll));
  return mode === 'normal' ? 0 : mode === 'advantage' ? 1 : -1;
}

/** Bonuswürfel einer Prozentprobe samt Effekten (Call of Cthulhu, nie auf Stabilität). */
export function effectTens(
  templateId: string,
  field: string,
  tens: number,
  fx: Effects,
  roll: EffectRoll = 'check',
): number {
  if (!allowsTens(templateId, field)) return tens;
  return Math.max(-TENS_MAX, Math.min(TENS_MAX, tens + effectStep(fx, roll)));
}

/** Zielwert einer Prozentprobe samt Effekten (Delta Green: ±20, nie auf Stabilität). */
export function effectTarget(
  templateId: string,
  field: string,
  target: number,
  fx: Effects,
  roll: EffectRoll = 'check',
): number {
  const step = templateId === 'deltagreen' && field !== 'san' ? effectStep(fx, roll) : 0;
  return step ? Math.max(1, Math.min(PERCENT_MAX, target + step * DELTA_GREEN_STEP)) : target;
}

/** RK-Änderung (Mörk Borg: Zuschlag auf den Abwehrwurf). */
export const effectAc = (effects: Effects): number =>
  (effects ?? []).reduce((sum, e) => sum + (e.mods.ac ?? 0), 0);

/**
 * Bewegungsrate (Meter) samt Zaubern und Effekten der Figur. Wer sich gar nicht bewegen kann, bekommt
 * durch einen Bonus keine Bewegung zurück.
 */
export function boostedSpeed(
  base: number,
  t: { buffs?: readonly TokenBuff[]; effects?: readonly TokenEffect[] } | undefined,
): number {
  if (base <= 0) return base;
  const extra = (t?.effects ?? []).reduce((sum, e) => sum + (e.mods.speed ?? 0), 0);
  return Math.max(0, base * buffSpeedFactor(t?.buffs) + extra);
}

/** Effekte um `rounds` altern lassen. */
export function ageEffects(
  effects: readonly TokenEffect[],
  rounds: number,
): { effects: TokenEffect[]; expired: TokenEffect[] } {
  const over = (e: TokenEffect) => e.rounds !== null && e.rounds <= rounds;
  return {
    effects: effects
      .filter((e) => !over(e))
      .map((e) => (e.rounds === null ? e : { ...e, rounds: e.rounds - rounds })),
    expired: effects.filter(over),
  };
}

/** Effekte für Spieler: verdeckte fallen weg, Zahlen stehen nur an Figuren der Gruppe. */
export const publicEffects = (effects: readonly TokenEffect[], party: boolean): TokenEffect[] =>
  effects.filter((e) => !e.hidden).map((e) => (party ? e : { ...e, mods: {} }));

const D20_FIELDS: readonly EffectField[] = ['attack', 'attackMode', 'damage'];

/** Welche Folgen das System des Bogens kennt; ohne Bogen alle. */
export function effectFields(templateId: string | null): readonly EffectField[] {
  if (templateId && percentSystem(templateId)) return ['damage', 'attackMode', 'checkMode', 'turn'];
  if (templateId === 'morkborg') return ['attack', 'damage', 'check', 'ac', 'turn'];
  const fields = templateId ? getTemplate(templateId).sections.flatMap((s) => s.fields) : undefined;
  const has = (key: string) => !fields || fields.some((f) => f.key === key);
  const saves = !templateId || templateId === DAMAGE_TYPE_TEMPLATE;
  const checks = !fields || fields.some((f) => !!f.roll);
  return [
    ...D20_FIELDS,
    ...(saves ? (['save', 'saveMode'] as const) : []),
    ...(checks ? (['check', 'checkMode'] as const) : []),
    ...(has('ac') ? (['ac'] as const) : []),
    ...(has('speed') ? (['speed'] as const) : []),
    'turn',
  ];
}
