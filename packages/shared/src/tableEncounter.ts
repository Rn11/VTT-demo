import type { CompendiumEntry, CompendiumSystem } from './compendium';
import { inEdition } from './compendium-edition';
import type { Edition } from './edition';
import { MAX_ENCOUNTER_GROUPS, MAX_ENCOUNTER_MONSTERS } from './encounters';

/**
 * Vom Würfelergebnis zur Begegnung: findet Monster des Kompendiums im fertigen Text einer
 * Tabellenzeile („7 Goblins und 1 Hobgoblin“). Mehrzahl, Beugung und Zahlwörter zählen, beide
 * Sprachen; was nicht erkannt wird, bleibt Text.
 */

export interface FoundMonster {
  entryId: string;
  count: number;
}

export interface FoundEncounter {
  monsters: FoundMonster[];
  /** Teile mit Anzahl, zu denen es keinen Eintrag gibt („3 Schattenbestien“). */
  unknown: string[];
}

type Lang = 'de' | 'en';

interface NameForm {
  entryId: string;
  words: string[];
  /** Rang des Eintrags; kleiner geht vor. */
  rank: number;
  /** Name der anderen Sprache: zählt nur mit einer Anzahl davor („Rat“ ist kein Tier). */
  foreign: boolean;
  /** Deutscher Name: Das letzte Wort steht groß („Wache“, nicht „wache“). */
  noun: boolean;
}

interface Word {
  text: string;
  folded: string;
  start: number;
  end: number;
}

const WORD_RE = /[\p{L}\d][\p{L}\d'’-]*/gu;
/** Anzahl hinter dem Namen: „Goblins ×4“, „Goblins (4)“. */
const COUNT_AFTER_RE = /^\s*(?:[x×]\s*(\d{1,3})(?!\d)|\(\s*(\d{1,3})\s*[x×]?\s*\))/iu;
/** Trennt Aufzählungen: Über diese Grenze zählt keine Anzahl. */
const BREAK_RE = /[,;.:!?\n()/]/;
/** Zwischen Anzahl und Name stehen höchstens so viele Beiwörter („3 hungrige junge Wölfe“). */
const MAX_ADJECTIVES = 2;
const MAX_UNKNOWN_LENGTH = 60;

const ONE = ['ein', 'eine', 'einen', 'einem', 'einer', 'a', 'an', 'one'];
const NUMBER_WORDS: ReadonlyMap<string, number> = new Map([
  ...ONE.map((w) => [w, 1] as const),
  ...(
    [
      ['zwei', 'two'],
      ['drei', 'three'],
      ['vier', 'four'],
      ['funf', 'five'],
      ['sechs', 'six'],
      ['sieben', 'seven'],
      ['acht', 'eight'],
      ['neun', 'nine'],
      ['zehn', 'ten'],
      ['elf', 'eleven'],
      ['zwolf', 'twelve'],
    ] as const
  ).flatMap((words, i) => words.map((w) => [w, i + 2] as const)),
]);

/** Verbindet oder trennt Satzteile: Davor stehende Zahlen gehören nicht zum Namen dahinter. */
const LINKS = new Set(
  'und oder sowie mit von vom aus and or with of from plus nebst samt gegen vor'.split(' '),
);
/** Maße, Zeit und Geld sind keine Gegner. */
const UNIT_RE =
  /^(?:m|km|meter[ns]?|kilometer[ns]?|fu(?:ss|ß)|feld(?:er[ns]?)?|meilen?|feet|foot|ft|miles?|mi|stunden?|minuten?|sekunden?|tag(?:e|en)?|wochen?|runden?|hours?|minutes?|seconds?|days?|weeks?|rounds?|squares?|gm|sm|km|em|pm|gp|sp|cp|ep|pp|xp|gold\p{L}*|silber\p{L}*|kupfer\p{L}*|silver|copper|coins?|munzen?|prozent|percent|uhr|sg|dc|hg|cr)$/u;

/** Kleinschreibung ohne Umlaute: „Wölfe“ → „wolfe“. */
const fold = (s: string): string =>
  s
    .toLocaleLowerCase('de')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/['’]/g, '');

const joined = (s: string): string => fold(s).replace(/-/g, '');

const wordsOf = (text: string): Word[] =>
  [...text.matchAll(WORD_RE)].map((m) => ({
    text: m[0],
    folded: joined(m[0]),
    start: m.index,
    end: m.index + m[0].length,
  }));

const PLURALS = new Set(['', 's', 'es', 'e', 'en', 'n', 'er', 'ern', 'se', 'sen', 'nen']);
/** Wortenden, die sich in der Mehrzahl ändern statt etwas anzuhängen. */
const TURNS: readonly (readonly [end: RegExp, forms: readonly string[]])[] = [
  [/us$/, ['en', 'i']],
  [/y$/, ['ies']],
  [/fe?$/, ['ves']],
  [/man$/, ['men']],
  // Beiwörter und gebeugte Hauptwörter: „Junger Roter Drache“ → „junge rote Drachen“, „Adelige“.
  [/(?:er|es|e)$/, ['e', 'en', 'em', 'er', 'es']],
];

/** Güte, mit der ein Wort im Text auf ein Wort des Namens passt: 0 = genau, 1 = gebeugt. */
function wordFit(name: string, word: string): 0 | 1 | null {
  if (name === word) return 0;
  if (word.startsWith(name) && PLURALS.has(word.slice(name.length))) return 1;
  const bent = TURNS.some(([end, forms]) => {
    const stem = name.replace(end, '');
    return stem !== name && stem.length > 1 && forms.some((f) => word === stem + f);
  });
  return bent ? 1 : null;
}

/** Schreibweisen eines Namens: ohne Klammern, je Teil eines Schrägstrichs, mit Bindestrich als Lücke. */
const spellings = (name: string): string[] =>
  name
    .replace(/\([^)]*\)/g, ' ')
    .split('/')
    .flatMap((part) => (part.includes('-') ? [part, part.replace(/-/g, ' ')] : [part]))
    .map((part) => part.trim())
    .filter(Boolean);

function formsOf(e: CompendiumEntry, rank: number, lang: Lang): NameForm[] {
  const own = lang === 'en' && e.nameEn ? e.nameEn : e.name;
  const other = lang === 'en' ? e.name : e.nameEn;
  const form = (name: string, extra: number, foreign: boolean): NameForm[] =>
    spellings(name).map((s) => ({
      entryId: e.id,
      words: wordsOf(s).map((w) => w.folded),
      rank: rank * 2 + extra,
      foreign,
      noun: (lang === 'de') !== foreign && /^\p{Lu}/u.test(s.split(/\s+/).at(-1)!),
    }));
  return [
    ...form(own, 0, false),
    ...(e.aliases ?? []).flatMap((a) => form(a, 1, false)),
    ...(other && fold(other) !== fold(own) ? form(other, 1, true) : []),
  ].filter((f) => f.words.length > 0);
}

export interface EncounterSource {
  entries: readonly CompendiumEntry[];
  lang: Lang;
  edition: Edition;
  /** System der Runde: Nur dessen Monster und eigene Einträge zählen; null = alle. */
  system: CompendiumSystem | null;
}

/** Namen aller Monster, die in dieser Runde infrage kommen: eigene zuerst, dann D&D 5e, dann der Rest. */
export function encounterNames({ entries, lang, edition, system }: EncounterSource): NameForm[] {
  const order = (e: CompendiumEntry) =>
    e.source === 'custom' ? 0 : e.system === (system ?? 'dnd5e') ? 1 : 2;
  return entries
    .filter(
      (e) =>
        e.kind === 'monster' &&
        inEdition(e, edition) &&
        (!system || e.source === 'custom' || e.system === system),
    )
    .flatMap((e) => formsOf(e, order(e), lang));
}

interface Hit {
  form: NameForm;
  fit: number;
  first: number;
  last: number;
}

const startsUpper = (s: string): boolean => /^\p{Lu}/u.test(s);

function hitAt(
  words: readonly Word[],
  first: number,
  names: readonly NameForm[],
  counted: boolean,
): Hit | null {
  let best: Hit | null = null;
  for (const form of names) {
    const last = first + form.words.length - 1;
    if (last >= words.length || (form.foreign && !counted)) continue;
    if (form.noun && !startsUpper(words[last]!.text)) continue;
    let fit = 0;
    for (const [i, name] of form.words.entries()) {
      const f = wordFit(name, words[first + i]!.folded);
      if (f === null) {
        fit = -1;
        break;
      }
      fit += f;
    }
    if (fit < 0) continue;
    const better =
      !best ||
      last > best.last ||
      (last === best.last &&
        (Number(form.foreign) - Number(best.form.foreign) ||
          fit - best.fit ||
          form.rank - best.form.rank) < 0);
    if (better) best = { form, fit, first, last };
  }
  return best;
}

/** Zahl oder Zahlwort; „2-4“ zählt als 4. */
function numberOf(w: Word): number | null {
  const m = /^(?:\d{1,3}-)?(\d{1,3})x?$/.exec(w.text);
  return m ? Number(m[1]) : (NUMBER_WORDS.get(w.folded) ?? null);
}

/** Anzahl vor dem Wort `at`, auch über Beiwörter hinweg; null = keine genannt. */
function countBefore(text: string, words: readonly Word[], at: number, from: number) {
  for (let i = at - 1; i >= Math.max(from, at - 1 - MAX_ADJECTIVES); i--) {
    const w = words[i]!;
    if (BREAK_RE.test(text.slice(w.end, words[i + 1]!.start))) return null;
    const n = numberOf(w);
    if (n !== null) return n;
    // „4 x Goblins“
    if (w.folded === 'x') continue;
    if (startsUpper(w.text) || LINKS.has(w.folded)) return null;
  }
  return null;
}

/** Satzteile, die mit einer Anzahl beginnen und kein erkanntes Monster enthalten. */
function unknownParts(text: string, words: readonly Word[], used: ReadonlySet<number>): string[] {
  const parts: Word[][] = [];
  let part: Word[] = [];
  const close = () => {
    if (part.length > 1) parts.push(part);
    part = [];
  };
  for (const [i, w] of words.entries()) {
    const prev = words[i - 1];
    if (prev && BREAK_RE.test(text.slice(prev.end, w.start))) close();
    if (LINKS.has(w.folded)) close();
    else part.push(w);
  }
  close();
  return parts
    .filter((p) => !p.some((w) => used.has(w.start)))
    .map((p) => {
      const at = p.findIndex((w) => numberOf(w) !== null && !ONE.includes(w.folded));
      const next = p[at + 1];
      if (at < 0 || !next || UNIT_RE.test(next.folded)) return [];
      // Mitten im Satz nur vor einem Hauptwort: „dazu 2 Schattenbestien“, nicht „Zimmer 3 brennt“.
      return at === 0 || startsUpper(next.text) ? p.slice(at) : [];
    })
    .filter((p) => p.length > 0)
    .map((p) => text.slice(p[0]!.start, p.at(-1)!.end).slice(0, MAX_UNKNOWN_LENGTH));
}

/** Monster und Anzahl aus einem Ergebnistext lesen (`names` aus `encounterNames`). */
export function findEncounter(text: string, names: readonly NameForm[]): FoundEncounter {
  const words = wordsOf(text);
  const counts = new Map<string, number | null>();
  const used = new Set<number>();
  let free = 0;
  for (let i = 0; i < words.length;) {
    const before = countBefore(text, words, i, free);
    const hit = hitAt(words, i, names, before !== null);
    if (!hit) {
      i++;
      continue;
    }
    const after = COUNT_AFTER_RE.exec(text.slice(words[hit.last]!.end));
    const count = before ?? (after ? Number(after[1] ?? after[2]) : null);
    const { entryId } = hit.form;
    const known = counts.get(entryId) ?? null;
    // Ohne Anzahl noch einmal genannt („… die Goblins fliehen“): dieselben.
    counts.set(entryId, count === null ? known : (known ?? 0) + count);
    for (const w of words.slice(hit.first, hit.last + 1)) used.add(w.start);
    i = free = hit.last + 1;
  }
  let left = MAX_ENCOUNTER_MONSTERS;
  const monsters = [...counts].slice(0, MAX_ENCOUNTER_GROUPS).flatMap(([entryId, n]) => {
    const count = Math.min(n ?? 1, left);
    left -= count;
    return count > 0 ? [{ entryId, count }] : [];
  });
  return { monsters, unknown: unknownParts(text, words, used) };
}
