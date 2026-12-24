import type { CompendiumEntry } from '../compendium';
import { fold } from '../compendium';
import { BUILTIN_ENTRIES, localizeEntry } from '../compendium-i18n';
import { detectLang, joinWrapped, toLines } from '../statblock/text';
import {
  capital,
  flow,
  headIndex,
  openParen,
  rollOf,
  toResult,
  type EntryTextResult,
  type StatblockLang,
} from './result';

/**
 * Gegenstand aus eingefügtem Text (D&D 5e, deutsch oder englisch): Kennzeile „Waffe (Langschwert),
 * selten (erfordert Einstimmung)“. Grundwaffe und Grundrüstung kommen aus dem Kompendium, damit
 * Schaden bzw. RK stimmen; Boni und Rettungswürfe liest das Programm aus dem Text.
 */

const TYPES =
  'weapon|armou?r|wondrous item|potion|ring|rod|staff|wand|scroll|waffe|rüstung|schild|wundersamer gegenstand|wunderbarer gegenstand|trank|zepter|rute|stab|zauberstab|schriftrolle|zauberschriftrolle';
/** Reihenfolge zählt: „uncommon“ vor „common“, „sehr selten“ vor „selten“. */
const RARITY =
  '(?:very rare|uncommon|common|rare|legendary|artifact|rarity varies|unique|sehr selten|ungewöhnlich|gewöhnlich|selten|legendär|artefakt|seltenheit (?:variiert|unterschiedlich|verschieden)|einzigartig)(?!\\p{L})';
const KIND_LINE = new RegExp(
  `^(${TYPES})\\s*(?:\\(([^)]*)\\))?\\s*,\\s*(.*?${RARITY}[^(]*)(?:\\(([^)]*)\\)?)?$`,
  'iu',
);
const ATTUNE = /attunement|einstimmung/i;
const CHARGES = /(?<![\d+])(\d{1,2})\s+(?:charges|ladungen)(?!\p{L})/iu;
const USES_MAX = 99;

/** Grundwaffe bzw. -rüstung („longsword“, „Plattenpanzer“) aus dem Kompendium. */
function baseItem(name: string): CompendiumEntry | null {
  const wanted = fold(name.trim());
  if (!wanted) return null;
  const plain = (e: CompendiumEntry) =>
    e.kind === 'item' &&
    e.system === 'dnd5e' &&
    e.edition !== '2024' &&
    /waffe|rüstung · RK|^Schild · \+2/i.test(e.meta) &&
    !/selten|gewöhnlich|legendär|artefakt/i.test(e.meta);
  return (
    BUILTIN_ENTRIES.find(
      (e) => plain(e) && [e.name, e.nameEn].some((n) => fold(n).split(',')[0] === wanted),
    ) ?? null
  );
}

/** Schreibweise der Automatik („+1 auf RK“). */
const shortAc = (text: string): string =>
  text.replace(/(?:(?:deine|die) )?Rüstungsklasse/g, 'RK').replace(/(?:your )?Armor Class/gi, 'AC');
const AC_BONUS = /\+([1-3])\s+(?:bonus\s+)?(?:auf|to)\s+(?:deine |die |your |the )?(?:RK|AC)\b/i;

/** RK der Grundrüstung samt magischem Bonus: Der Bogen liest sie aus der Kurzinfo. */
const raiseAc = (meta: string, bonus: number): string =>
  meta.replace(/(?<=(?:RK|AC) )\d+|(?<=\+)\d+(?= (?:RK|AC))/, (n) => String(Number(n) + bonus));

/** „requires attunement by a paladin“ → „attunement by a paladin“. */
function attunement(text: string, lang: StatblockLang): string {
  if (!ATTUNE.test(text)) return '';
  const who =
    lang === 'de'
      ? /einstimmung\s+(?:durch|mit|von)\s+(.+?)(?:\s+(?:erforderlich|nötig))?$/i.exec(text.trim())
      : /attunement\s+by\s+(.+)$/i.exec(text.trim());
  if (lang === 'de')
    return who ? ` (Einstimmung: ${who[1]!.replace(/^einen? /i, '')})` : ' (Einstimmung)';
  return who ? ` (attunement by ${who[1]})` : ' (attunement)';
}

interface KindLine {
  type: string;
  base: string;
  rarity: string;
  /** Was in der zweiten Klammer steht. */
  note: string;
}

function readKind(line: string): KindLine | null {
  const m = KIND_LINE.exec(line);
  if (!m) return null;
  return { type: m[1]!, base: m[2] ?? '', rarity: m[3]!.trim(), note: m[4] ?? '' };
}

/** So viele Zeilen kann die Kennzeile im PDF umgebrochen sein. */
const KIND_LINES_MAX = 3;

export function parseItemText(input: string): EntryTextResult | null {
  const lines = toLines(input);
  const lang = detectLang(lines.map((l) => l.text).join('\n'));
  const start = headIndex(lines, (s) => new RegExp(`^(?:${TYPES})(?!\\p{L})`, 'iu').test(s), 5);
  if (start < 0) return null;
  // Die erste Zeile ist der Name, auch wenn er mit „Ring“ oder „Stab“ beginnt.
  for (const at of [Math.max(start, 1), start, start + 1, start + 2]) {
    let line = '';
    for (let n = 0; n < KIND_LINES_MAX && lines[at + n]; n++) {
      line = joinWrapped(line, lines[at + n]!.text);
      const kind = openParen(line) ? null : readKind(line);
      if (kind)
        return itemOf(lines.slice(0, at), kind, shortAc(flow(lines.slice(at + n + 1))), lang);
    }
  }
  return null;
}

function itemOf(
  names: Parameters<typeof toResult>[0],
  { type, base, rarity, note }: KindLine,
  body: string,
  lang: StatblockLang,
): EntryTextResult {
  const found = /^(?:weapon|waffe|armou?r|rüstung|schild)$/i.test(type)
    ? baseItem(base || (/^schild$/i.test(type) ? type : ''))
    : null;
  const own = found && localizeEntry(found, lang);
  const armor = !!own && !own.roll;
  const ac = armor ? Number(AC_BONUS.exec(body)?.[1] ?? 0) : 0;
  const [first = '', ...props] = (own?.meta ?? '').split(' · ');
  const kind = own
    ? armor
      ? raiseAc(own.meta, ac)
      : [`${first} (${base})`, ...props].join(' · ')
    : `${capital(type.toLowerCase().replace(/ gegenstand$/, ' Gegenstand'))}${base ? ` (${base})` : ''}`;
  const uses = CHARGES.exec(body)?.[1];
  const acNote = lang === 'de' ? `RK oben schon mit Bonus ${ac}.` : `AC above includes the +${ac}.`;
  const other = note && !ATTUNE.test(note) ? `(${note})` : '';
  return toResult(
    names,
    {
      kind: 'item',
      meta: `${kind} · ${rarity.toLowerCase().replace(/^arte/, 'Arte')}${attunement(note, lang)}`,
      text: [own?.roll ? own.text : '', body, ac ? acNote : '', other].filter(Boolean).join('\n'),
      roll: own?.roll || (own ? '' : rollOf(body)),
      uses: uses ? Math.min(Number(uses), USES_MAX) : null,
    },
    [],
  );
}
