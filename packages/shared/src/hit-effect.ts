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
  /** So viele Ziele hält dieser Angriff zugleich („von einer von zwei Scheren“); fehlt = ungenannt. */
  maxHeld?: number;
}

/** Mehr Ziele hält kein Werteblock (Krake: zehn Tentakel). */
const HELD_MAX = 20;

export const hitEffectSchema = z.object({
  conditions: z.array(z.enum(HIT_CONDITIONS)).min(1).max(HIT_CONDITIONS.length),
  maxSize: z.number().int().min(1).max(SIZE_CELLS_MAX).optional(),
  until: z.enum(['source', 'target']).optional(),
  escapeDc: z.number().int().min(1).max(40).optional(),
  maxHeld: z.number().int().min(1).max(HELD_MAX).optional(),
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

const COUNTS: Readonly<Record<string, number>> = {
  ...{ two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 },
  ...{ beiden: 2, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9 },
  ...{ zehn: 10 },
};
const COUNT = `(${Object.keys(COUNTS).join('|')}|\\d{1,2})`;
/** Eine Gliedmaße je Ziel, Anzahl genannt: „from one of two pincers“, „zehn Tentakel“. */
const HELD_COUNT: readonly RegExp[] = [
  new RegExp(`\\bfrom one of (?:its |the |the \\p{L}+[’']s )?${COUNT}\\b`, 'iu'),
  new RegExp(`\\bvon eine[mrs] (?:der|seiner|ihrer|von) ${COUNT}(?!\\p{L})`, 'iu'),
  new RegExp(`\\bat most ${COUNT} (?:creatures|targets)`, 'iu'),
  new RegExp(`höchstens ${COUNT} (?:Kreaturen|Ziele)`, 'iu'),
  new RegExp(`\\bone per tentacle, ${COUNT}\\b`, 'iu'),
  new RegExp(`je Tentakel eines, ${COUNT}(?!\\p{L})`, 'iu'),
  new RegExp(`\\bhas ${COUNT} \\p{L}+, each of which can grapple`, 'iu'),
];
/** Scheren und Klauen gibt es paarweise. */
const HELD_PAIR = /je (?:Schere|Klaue) eines|\bone per (?:claw|pincer)/i;
/** Der ganze Griff gilt einem Ziel. */
const HELD_ONE =
  /\bfrom (?:both|all)\b|von (?:beiden|allen)(?!\p{L})|only that target|nur dieses Ziel|isn[’']t already constricting|niemanden umschlungen|can[’']t (?:\p{L}+ )+another (?:target|creature)|(?:kein anderes Ziel|keine andere Kreatur)/iu;

/** Höchstzahl gehaltener Ziele, wo der Text eine nennt. */
function heldOf(text: string): Pick<OnHitEffect, 'maxHeld'> {
  const word = HELD_COUNT.map((re) => re.exec(text)?.[1]).find(Boolean);
  const n = word ? (COUNTS[word.toLowerCase()] ?? Number(word)) : 0;
  if (n >= 1 && n <= HELD_MAX) return { maxHeld: n };
  if (HELD_PAIR.test(text)) return { maxHeld: 2 };
  return HELD_ONE.test(text) ? { maxHeld: 1 } : {};
}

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
      ...heldOf(rest),
    };
  }
  const prone = sentences.find((s) => PRONE.test(s));
  if (prone) return { conditions: ['prone'], ...sizeOf(prone) };
  return sentences.map(timedEffect).find((x) => x !== null) ?? null;
}
