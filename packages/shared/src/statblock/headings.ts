/** Überschriften im Werteblock: Abschnitte („Aktionen“) und Namen von Fähigkeiten („Biss. …“). */

export type StatblockSection =
  'traits' | 'actions' | 'bonus' | 'reactions' | 'legendary' | 'lair' | 'other';

const SECTIONS: readonly [StatblockSection, RegExp][] = [
  ['traits', /^(?:traits|abilities|merkmale|eigenschaften|besondere merkmale)$/i],
  ['actions', /^(?:actions|aktionen)$/i],
  ['bonus', /^(?:bonus actions|bonusaktionen)$/i],
  ['reactions', /^(?:reactions|reaktionen)$/i],
  ['legendary', /^(?:legendary actions|legendäre aktionen)$/i],
  ['lair', /^(?:lair actions|hortaktionen)$/i],
  [
    'other',
    /^(?:mythic actions|mythische aktionen|regional effects|regionale (?:effekte|auswirkungen))$/i,
  ],
];

/** Abschnitt, wenn die Zeile nur aus dessen Überschrift besteht. */
export function sectionOf(line: string): StatblockSection | null {
  const plain = line
    .replace(/\([^)]*\)/g, '')
    .replace(/[:.]\s*$/, '')
    .trim();
  return SECTIONS.find(([, re]) => re.test(plain))?.[0] ?? null;
}

/** Klein geschriebene Wörter in englischen Namen. */
const SMALL = /^(?:of|the|and|in|with|to|on|for|a|an|from|or|by|at|into|vs)$/;
/** Satzanfänge, die nie ein Name sind (umgebrochene Zeile beginnt mit neuem Satz). */
const SENTENCE_START =
  /^(?:the|if|when|while|each|any|until|it|its|this|that|they|hit|miss|failure|success|trigger|response|on|once|as|otherwise|der|die|das|den|dem|ein|eine|einen|wenn|falls|jede[rs]?|es|er|sie|sein|seine|ihr|ihre|bei|nach|ist|sobald|solange|danach|außerdem|dann|treffer|fehlschlag|misserfolg|erfolg|auslöser|dieser?|dieses|andernfalls|ansonsten|während|bis)(?![\p{L}])/iu;
/** Regelangabe mit Doppelpunkt statt Name. */
const RULE_LABEL =
  /(?:weapon|spell)\s+attack|attack roll|saving throw|(?:waffen|zauber)angriff|angriffswurf|rettungsw|^legend/i;
/** Zeile einer Zauberliste: „Cantrips (at will): …“, „3/Tag je: …“, „1. Grad (4 Plätze): …“. */
const SPELL_LINE =
  /^(?:cantrips?|at will|constant|zaubertricks?|beliebig oft|nach belieben|\d+\s*(?:\/|st|nd|rd|th|\.\s*grad|-mal|mal|x|×)).{0,60}:/i;

export const isSpellLine = (line: string): boolean => SPELL_LINE.test(line);

export interface Heading {
  name: string;
  rest: string;
}

const PERIOD = /^(\p{Lu}[^.!?:;]{1,70}?(?:\s*\([^)]{1,80}\))?)\.(?:\s+(.*))?$/u;
const COLON = /^(\p{Lu}[^.!?:;]{1,70}?(?:\s*\([^)]{1,80}\))?):\s+(.*)$/u;
const MAX_WORDS = 8;

function isName(name: string, lang: 'de' | 'en'): boolean {
  const base = name.replace(/\([^)]*\)/g, '').trim();
  if (!base || base.includes(',') || SENTENCE_START.test(base)) return false;
  const words = base.split(/\s+/);
  if (words.length > MAX_WORDS) return false;
  if (lang === 'de') return words.length <= 3 || words.slice(1).some((w) => /^\p{Lu}/u.test(w));
  // Englische Namen schreiben alle tragenden Wörter groß.
  return words.every((w) => /^[^\p{L}]*(?:\p{Lu}|\d)/u.test(w) || SMALL.test(w));
}

/** „Biss. Nahkampf…“ → Name und Text; null = gewöhnlicher Satz. */
export function headingOf(line: string, lang: 'de' | 'en'): Heading | null {
  const period = PERIOD.exec(line);
  if (period && isName(period[1]!, lang)) return { name: period[1]!.trim(), rest: period[2] ?? '' };
  if (isSpellLine(line)) return null;
  const colon = COLON.exec(line);
  if (colon && isName(colon[1]!, lang) && !RULE_LABEL.test(colon[1]!))
    return { name: colon[1]!.trim(), rest: colon[2]! };
  return null;
}
