import { z } from 'zod';
import { handShape } from './hand-schema';
import { dgOutcome } from './bonds';
import { DEATH_FAIL_KEY, deathSavesFromValues, deathState } from './deathsave';
import type { Rng } from './dice';
import { DYING } from './percentDuel';
import { percentSystem } from './percentWeapons';
import { fieldNumber } from './sheets';
import type { Character, SheetItem } from './types';
import { canUse } from './uses';

/**
 * Erste Hilfe und Behandlung am Verletzten. Call of Cthulhu: Erste Hilfe hält Sterbende am Leben
 * oder heilt 1 TP, Medizin heilt 1W3. Delta Green: beides heilt 1W4, kritisch doppelt, ein Patzer
 * schadet. D&D 5e: Heilkunde (SG 10) oder Heilerausrüstung stabilisiert.
 */

export const AID_KINDS = ['firstAid', 'medicine', 'stabilize', 'kit'] as const;
export type AidKind = (typeof AID_KINDS)[number];

const id = z.string().min(1).max(64);
export const aidMessages = [
  z.object({
    type: z.literal('aid.treat'),
    /** Bogen des Helfers. */
    as: id,
    /** Bogen des Verletzten. */
    targetId: id,
    kind: z.enum(AID_KINDS),
    advantage: z.enum(['advantage', 'normal', 'disadvantage']).optional(),
    ...handShape,
  }),
] as const;

/** Call of Cthulhu: Sterben aufgehalten, bis jemand mit Medizin hilft. */
export const STEADY = 'steady';
/** TP nach der letzten Ersten Hilfe bzw. Medizin; erst darunter gibt es wieder etwas zu tun. */
export const AID_AT = 'aidAt';
export const CARE_AT = 'careAt';
/** Delta Green: Spieltag der letzten Behandlung mit Medizin. */
export const CARE_DAY = 'careDay';
export const CARE_DAYS = 7;
export const DEATH_STABILIZE_DC = 10;

/** Neue Wunde: Alles darf noch einmal versucht werden. */
export const FRESH_WOUND: Character['values'] = { [AID_AT]: '', [CARE_AT]: '' };

type Sheet = Pick<Character, 'id' | 'templateId' | 'values' | 'items' | 'conditions'>;
export type AidProblem = 'aidNone' | 'aidDone' | 'aidFirst' | 'aidNoKit' | 'aidUnable';

const UNABLE = ['unconscious', 'paralyzed', 'stunned', 'petrified', 'incapacitated', 'dead'];
const KIT = /heilerausrüstung|heilertasche|healer['’]?s kit/i;

/** Heilerausrüstung mit Vorrat. */
export const healersKit = (c: Pick<Character, 'templateId' | 'values' | 'items'>) =>
  c.items.find(
    (it: SheetItem) => it.kind === 'item' && it.qty > 0 && KIT.test(it.name) && canUse(c, it),
  );

function percentProblem(target: Sheet, kind: AidKind): AidProblem | null {
  const hp = fieldNumber(target.values['hp']);
  const max = fieldNumber(target.values['hpMax']);
  const coc = target.templateId === 'coc7';
  if (kind !== 'firstAid' && kind !== 'medicine') return 'aidNone';
  if (coc && target.values[DYING] === true) return kind === 'firstAid' ? null : 'aidFirst';
  if (hp === null || max === null || hp >= max) return 'aidNone';
  // Delta Green: Bei 0 TP rettet höchstens Erste Hilfe, und nur, wenn die SL „tot“ abnimmt.
  if (!coc && hp <= 0 && kind === 'medicine') return 'aidNone';
  // Medizin in Delta Green zählt nach Tagen (Server).
  if (!coc && kind === 'medicine') return null;
  const at = fieldNumber(target.values[kind === 'firstAid' ? AID_AT : CARE_AT]);
  return at !== null && hp >= at ? 'aidDone' : null;
}

/** Was spricht gegen diese Hilfe? null = nichts. */
export function aidProblem(helper: Sheet, target: Sheet, kind: AidKind): AidProblem | null {
  if (helper.conditions.some((x) => UNABLE.includes(x))) return 'aidUnable';
  if (helper.templateId !== target.templateId || target.conditions.includes('dead'))
    return 'aidNone';
  if (percentSystem(target.templateId)) return percentProblem(target, kind);
  if (target.templateId !== 'dnd5e' || (kind !== 'stabilize' && kind !== 'kit')) return 'aidNone';
  const hp = fieldNumber(target.values['hp']);
  if (hp === null || hp > 0 || !Object.hasOwn(target.values, DEATH_FAIL_KEY)) return 'aidNone';
  if (deathState(deathSavesFromValues(target.values)) !== 'dying') return 'aidNone';
  return kind === 'kit' && !healersKit(helper) ? 'aidNoKit' : null;
}

/** Alles, was dieser Helfer für den Verletzten tun kann. */
export const aidChoices = (helper: Sheet, target: Sheet): AidKind[] =>
  AID_KINDS.filter((k) => aidProblem(helper, target, k) === null);

/** Liegt der Charakter im Sterben und kann ihm jemand helfen? */
export const needsAid = (target: Sheet): boolean =>
  target.templateId === 'coc7'
    ? target.values[DYING] === true
    : aidProblem({ ...target, id: '', conditions: [] }, target, 'stabilize') === null;

const HEAL_DIE = { coc7: 3, deltagreen: 4 } as const;

/** TP-Änderung nach dem Wurf (vor den Grenzen 0 und Maximum). */
export function aidHeals(
  system: keyof typeof HEAL_DIE,
  kind: AidKind,
  total: number,
  target: number,
  rng: Rng,
): number {
  if (system === 'coc7') {
    if (total !== 1 && total > target) return 0;
    return kind === 'firstAid' ? 1 : rng(HEAL_DIE.coc7);
  }
  const outcome = dgOutcome(total, target);
  if (outcome === 'fail') return 0;
  const n = rng(HEAL_DIE.deltagreen);
  return outcome === 'fumble' ? -n : outcome === 'crit' ? 2 * n : n;
}
