import { z } from 'zod';
import { SAVE_CONDITIONS, parseSave, type SaveCondition } from './save';

/**
 * Folgen eines Treffers ohne Rettungswurf (Monster des Regelstands 2024, Griffe auch 2014): „… wird
 * es umgestoßen“, „… gepackt (Flucht-SG 14)“, „… bis zum Beginn des nächsten Zugs … vergiftet“.
 */

export const HIT_CONDITIONS = [...SAVE_CONDITIONS, 'grappled'] as const;
export type HitCondition = SaveCondition | 'grappled';

/** Höchste betroffene Größe als Feldzahl: 1 mittelgroß, 2 groß, 3 riesig. */
const SIZE_CELLS_MAX = 3;

export interface OnHitEffect {
  conditions: HitCondition[];
  /** Größte Figur (in Feldern), die es trifft; fehlt = jede. */
  maxSize?: number;
  /** Endet mit dem nächsten Zug des Angreifers (`source`) bzw. des Ziels (`target`); fehlt = bleibt. */
  until?: 'source' | 'target';
  /** SG zum Befreien aus dem Griff. */
  escapeDc?: number;
}

export const hitEffectSchema = z.object({
  conditions: z.array(z.enum(HIT_CONDITIONS)).min(1).max(HIT_CONDITIONS.length),
  maxSize: z.number().int().min(1).max(SIZE_CELLS_MAX).optional(),
  until: z.enum(['source', 'target']).optional(),
  escapeDc: z.number().int().min(1).max(40).optional(),
});

/** Klammern außer dem SG zum Befreien („im Vorteil, wenn das Ziel … gepackt wurde“). */
const ASIDE = /\((?![^()]*(?:Flucht|Entkommen|escape))[^()]*\)/gi;
/** Bedingungen, die der Tisch nicht kennt: Anlauf, Ziel fällt auf 0 TP, Wahl des Angreifers. */
const UNKNOWN_CASE =
  /bewegt hat|\bmoved\b|(?<!\d)0 (?:sinken|sinkt|TP|Trefferpunkte|Hit Points)|\bto 0\b|\bcan give\b/i;
const GRIP =
  /gepackt \((?:Flucht-SG|Entkommen SG) (\d{1,2})\)|grappled(?: condition)? \(escape DC (\d{1,2})/i;
const GRIP_ALSO: readonly [RegExp, SaveCondition][] = [
  [/festgesetzt|\brestrained/i, 'restrained'],
  [/vergiftet|\bpoisoned/i, 'poisoned'],
];
const PRONE = /umgestoßen|Zustand Liegend|\bprone\b/i;
const TIMED: readonly [string, SaveCondition][] = [
  ['vergiftet|poisoned', 'poisoned'],
  ['verängstigt|frightened', 'frightened'],
  ['gelähmt|paralyzed', 'paralyzed'],
  ['betäubt|stunned', 'stunned'],
  ['bezaubert|charmed', 'charmed'],
  ['festgesetzt|restrained', 'restrained'],
  ['blind|blinded', 'blinded'],
];
const TURN_DE = /bis zum (?:Beginn|Ende) (des|der|seines|ihres) nächsten Zugs/i;
const TURN_EN = /until the (?:start|end) of (its|their|the) [^.]*?next turn/i;

const SIZES: readonly [RegExp, number][] = [
  [/höchstens mittelgroßer|bis mittelgroß|\bMedium or smaller|\bup to Medium/i, 1],
  [/höchstens großer|bis groß|\bLarge or smaller|\bup to Large/i, 2],
  [/höchstens riesiger|bis riesig|\bHuge or smaller|\bup to Huge/i, 3],
];

/** Sätze bis zum ersten Rettungswurf: Alles danach regelt die Rettung. */
function plainSentences(text: string): string[] {
  const all = text.replace(ASIDE, '').split(/(?<=\.)\s+(?=\p{Lu})/u);
  const save = all.findIndex((s) => parseSave(s) !== null);
  return (save < 0 ? all : all.slice(0, save)).filter((s) => !UNKNOWN_CASE.test(s));
}

const sizeOf = (s: string): Pick<OnHitEffect, 'maxSize'> => {
  const maxSize = SIZES.find(([re]) => re.test(s))?.[1];
  return maxSize ? { maxSize } : {};
};

function timedEffect(sentence: string): OnHitEffect | null {
  const de = TURN_DE.exec(sentence);
  const en = TURN_EN.exec(sentence);
  if (!de && !en) return null;
  const words = TIMED.filter(([w]) =>
    new RegExp(`(?<!\\p{L})(?:${w})(?!\\p{L})`, 'iu').test(sentence),
  );
  if (!words.length) return null;
  const own = /seines|ihres|its|their/i.test((de ?? en)![1]!);
  return {
    conditions: words.map(([, c]) => c),
    ...sizeOf(sentence),
    until: own ? 'target' : 'source',
  };
}

/** Folge eines Treffers aus dem Text eines Angriffs; null = keine, die ohne Rettung sicher eintritt. */
export function parseHitEffect(text: string): OnHitEffect | null {
  const sentences = plainSentences(text);
  const gripAt = sentences.findIndex((s) => GRIP.test(s));
  if (gripAt >= 0) {
    const m = GRIP.exec(sentences[gripAt]!)!;
    const rest = sentences.slice(gripAt).join(' ');
    return {
      conditions: ['grappled', ...GRIP_ALSO.filter(([re]) => re.test(rest)).map(([, c]) => c)],
      ...sizeOf(sentences[gripAt]!),
      escapeDc: Number(m[1] ?? m[2]),
    };
  }
  const prone = sentences.find((s) => PRONE.test(s));
  if (prone) return { conditions: ['prone'], ...sizeOf(prone) };
  return sentences.map(timedEffect).find((x) => x !== null) ?? null;
}
