/** Eingefügten Text aufräumen: PDF-Trennungen, Sonderzeichen, Markdown; dann zeilenweise lesen. */

export type StatblockLang = 'de' | 'en';

export interface TextLine {
  text: string;
  /** Leerzeile davor. */
  para: boolean;
  /** Aufzählungspunkt am Anfang (schon entfernt). */
  bullet: boolean;
}

/** Längster ausgewerteter Text (ein Werteblock hat selten mehr als 8000 Zeichen). */
export const STATBLOCK_MAX_LENGTH = 30_000;

const LIGATURES: Record<string, string> = { ﬀ: 'ff', ﬁ: 'fi', ﬂ: 'fl', ﬃ: 'ffi', ﬄ: 'ffl' };
const FRACTIONS: Record<string, string> = { '½': '1/2', '¼': '1/4', '⅛': '1/8' };
const BULLET = /^[•●▪◦‣·*-]\s+/;
/** Kopfzeile der Attributstabelle von 2024 („Mod Save Mod Save“). */
const TABLE_HEAD = /^(?:(?:mod|save|rw|wert|score)\.?\s*)+$/i;

function cleanLine(raw: string): Omit<TextLine, 'para'> {
  const plain = raw
    .replace(/\|/g, ' ')
    .replace(/^[\s>]*(?:#{1,6}\s+)?/, '')
    .replace(/\*{2,}|_{2,}/g, '')
    .replace(/(?<![\p{L}\d])[*_](?=\S)|(?<=\S)[*_](?![\p{L}\d])/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const text = plain.replace(BULLET, '');
  return /^[\s:=_-]*$/.test(text) || TABLE_HEAD.test(text)
    ? { text: '', bullet: false }
    : { text, bullet: text !== plain };
}

/** Zeilen ohne Leerzeilen, Auszeichnung und Tabellenstriche. */
export function toLines(input: string): TextLine[] {
  const text = input
    .slice(0, STATBLOCK_MAX_LENGTH)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00ad\u200b-\u200d\ufeff]/g, '')
    .replace(/[ﬀﬁﬂﬃﬄ]/g, (c) => LIGATURES[c]!)
    .replace(/[½¼⅛]/g, (c) => FRACTIONS[c]!)
    .replace(/[\u2212\u2010\u2011]/g, '-')
    // Minus vor einer Zahl („(–1)“), aber nicht der Bis-Strich in „5–6“.
    .replace(/(^|[\s(])[–—](?=\d)/gm, '$1-')
    .replace(/([+-])[ \t]+(?=\d+[ \t]*(?:to hit|auf Treffer|zum Treffen))/gi, '$1');
  const out: TextLine[] = [];
  let para = false;
  for (const raw of text.split('\n')) {
    const line = cleanLine(raw);
    if (line.text) out.push({ ...line, para });
    para = !raw.trim();
  }
  return out;
}

/** Umgebrochene Zeile anhängen; Silbentrennung („Ge-“ + „schick“) fällt weg. */
export function joinWrapped(before: string, next: string): string {
  if (!before) return next;
  const cut = /(\S*)-$/.exec(before);
  if (cut && /^\p{Ll}/u.test(next) && !/^(?:und|oder|bzw|and|or)(?![\p{L}])/u.test(next)) {
    // „15-“ + „foot cone“ und „10-foot-“ + „radius“ behalten den Strich.
    const compound = /\d/.test(cut[1]!);
    return `${compound ? before : before.slice(0, -1)}${next}`;
  }
  return `${before} ${next}`;
}

/** „2W10 + 8“ → „2d10+8“. */
export const toDice = (s: string): string => s.replace(/\s/g, '').replace(/[wW]/g, 'd');

const NUMBER_WORDS: Record<string, number> = {
  ...{ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 },
  ...{ ein: 1, eine: 1, einen: 1, einem: 1, zwei: 2, zweimal: 2, drei: 3, dreimal: 3 },
  ...{ vier: 4, fünf: 5, sechs: 6 },
};
/** Zahl oder Zahlwort im Text (Muster ohne Klammergruppe). */
export const COUNT_PATTERN = `(?<![\\p{L}\\d+-])(?:[1-9]|${Object.keys(NUMBER_WORDS)
  .sort((a, b) => b.length - a.length)
  .join('|')})(?![\\p{L}\\d])`;
export const countOf = (word: string): number => NUMBER_WORDS[word.toLowerCase()] ?? Number(word);

/** Überwiegt Deutsch? (Häufige Wörter beider Sprachen zählen.) */
export function detectLang(text: string): StatblockLang {
  const count = (re: RegExp) => (text.match(re) ?? []).length;
  const de = count(
    /(?<!\p{L})(?:der|die|das|und|oder|ein|eine|einen|RK|TP|Rüstungsklasse|Treffer|SG)(?!\p{L})/giu,
  );
  const en = count(/(?<!\p{L})(?:the|and|or|of|a|an|AC|HP|Armor|Hit|DC)(?!\p{L})/giu);
  return de > en ? 'de' : 'en';
}

/** „ADULT RED DRAGON“ → „Adult Red Dragon“. */
export function titleCase(name: string): string {
  if (/\p{Ll}/u.test(name)) return name;
  return name
    .toLowerCase()
    .replace(/(?<![\p{L}’'])\p{L}/gu, (c) => c.toUpperCase())
    .replace(/ (Of|The|And|Und|Der|Des|Von|Mit)(?= )/g, (w) => w.toLowerCase());
}
