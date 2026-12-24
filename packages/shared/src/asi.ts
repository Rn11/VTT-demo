import { z } from 'zod';
import type { Character } from './types';
import { abilityModifier, fieldNumber, getTemplate } from './sheets';
import { featPickSchema, type FeatPick } from './feats-data-2024';
import {
  ABILITY_SHORT,
  ASI_ABILITIES,
  ASI_SCORE_MAX,
  FEAT_MAX_CHARS,
  type AsiAbility,
} from './subclasses';

/**
 * Attributswerterhöhung (D&D 5e): zwei Punkte (+2 auf ein Attribut oder +1/+1), höchstens 20,
 * oder ein Talent als Freitext (2024 auch aus der Liste, feats-2024.ts). Abgeleitete Werte folgen dem neuen Modifikator: eingetragene
 * Rettungswürfe/Fertigkeiten/Initiative, Zauber-SG (wenn er zum Attribut passt) und bei KO die TP
 * rückwirkend (+1 je bisheriger Stufe und Modifikatorpunkt).
 */

export const asiChoiceSchema = z.union([
  z.object({ plus: z.tuple([z.enum(ASI_ABILITIES), z.enum(ASI_ABILITIES)]) }),
  z.object({
    feat: z
      .string()
      .trim()
      .min(1)
      .max(FEAT_MAX_CHARS)
      .regex(/^[^\n\r]+$/),
  }),
  featPickSchema,
]);
export type AsiChoice = z.infer<typeof asiChoiceSchema>;

type Values = Character['values'];
type Lang = 'de' | 'en';

export interface AbilityChange {
  key: AsiAbility;
  from: number;
  to: number;
}

export interface AsiResult {
  values: Values;
  abilities: AbilityChange[];
  /** Rückwirkender TP-Zuwachs durch höheren KO-Modifikator. */
  hpRetro: number;
  /** Text für „Merkmale“. */
  text: string;
}

const DEFAULT_SCORE = 10;
const scoreOf = (values: Values, k: AsiAbility) => fieldNumber(values[k]) ?? DEFAULT_SCORE;

export class AsiCapError extends Error {
  constructor() {
    super('levelUpAsiCap');
  }
}

/** Neue Attributswerte; wirft bei Überschreiten des Höchstwerts. */
function raise(values: Values, plus: readonly AsiAbility[], cap: number): AbilityChange[] {
  const out = new Map<AsiAbility, AbilityChange>();
  for (const k of plus) {
    const prev = out.get(k) ?? { key: k, from: scoreOf(values, k), to: scoreOf(values, k) };
    out.set(k, { ...prev, to: prev.to + 1 });
  }
  const changes = [...out.values()];
  if (changes.some((c) => c.to > cap)) throw new AsiCapError();
  return changes;
}

/** Eingetragene Boni (Rettungswürfe, Fertigkeiten, Initiative) wandern mit dem Modifikator. */
function shiftBonuses(values: Values, deltas: ReadonlyMap<string, number>): Values {
  const out: Values = {};
  for (const f of getTemplate('dnd5e').sections.flatMap((s) => s.fields)) {
    const d = f.base ? deltas.get(f.base) : undefined;
    const v = fieldNumber(values[f.key]);
    if (d && v !== null) out[f.key] = v + d;
  }
  return out;
}

export function applyAsi(
  values: Values,
  choice: Exclude<AsiChoice, FeatPick>,
  oldLevel: number,
  prof: number,
  lang: Lang,
): AsiResult {
  if ('feat' in choice) {
    const label = lang === 'en' ? 'Feat' : 'Talent';
    return { values: {}, abilities: [], hpRetro: 0, text: `${label}: ${choice.feat}` };
  }
  return applyPlus(values, choice.plus, oldLevel, prof, lang);
}

/** Attribute um je 1 erhöhen; alles Abgeleitete zieht mit. */
export function applyPlus(
  values: Values,
  plus: readonly AsiAbility[],
  oldLevel: number,
  prof: number,
  lang: Lang,
  cap: number = ASI_SCORE_MAX,
): AsiResult {
  const abilities = raise(values, plus, cap);
  const deltas = new Map(
    abilities.map((a) => [a.key, abilityModifier(a.to) - abilityModifier(a.from)] as const),
  );
  const out: Values = { ...shiftBonuses(values, deltas) };
  for (const a of abilities) out[a.key] = a.to;

  const dc = fieldNumber(values['spellDc']);
  const dcAbility = abilities.find((a) => dc === 8 + prof + abilityModifier(a.from));
  if (dc !== null && dcAbility) out['spellDc'] = dc + deltas.get(dcAbility.key)!;

  const max = fieldNumber(values['hpMax']);
  const hpRetro = max === null ? 0 : (deltas.get('con') ?? 0) * oldLevel;
  if (hpRetro) {
    const hp = fieldNumber(values['hp']);
    out['hpMax'] = max! + hpRetro;
    if (hp !== null) out['hp'] = hp + hpRetro;
  }
  const i = lang === 'en' ? 1 : 0;
  const text = abilities.map((a) => `${ABILITY_SHORT[a.key][i]} +${a.to - a.from}`).join(', ');
  return { values: out, abilities, hpRetro, text };
}
