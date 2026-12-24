import type { Character } from './types';

/**
 * Sprachen: Wer eine Sprache laut Bogen kann, versteht, was darin gesprochen wird. Gelesen wird das
 * Feld „Sprachen“ und jede Zeile „Sprachen: …“ in einem anderen Feld (ältere Bögen).
 */

export type LanguageLang = 'de' | 'en';

/** Bogenfeld mit den Sprachen, durch Komma getrennt. */
export const LANGUAGE_FIELD = 'languages';
export const LANGUAGE_MAX = 40;

/** Bekannte Sprachen: [Deutsch, Englisch, weitere Schreibweisen …]. Andere gelten, wie sie dastehen. */
const KNOWN: readonly (readonly [string, string, ...string[]])[] = [
  // Fantasy (SRD 5.1)
  ['Gemeinsprache', 'Common', 'Handelssprache', 'Common tongue'],
  ['Zwergisch', 'Dwarvish'],
  ['Elfisch', 'Elvish', 'Elbisch', 'Elven'],
  ['Riesisch', 'Giant'],
  ['Gebärden-Gemeinsprache', 'Common Sign Language'],
  ['Gnomisch', 'Gnomish'],
  ['Goblinisch', 'Goblin'],
  ['Halblingisch', 'Halfling'],
  ['Orkisch', 'Orc', 'Orcish'],
  ['Abyssisch', 'Abyssal'],
  ['Celestisch', 'Celestial', 'Himmlisch'],
  ['Drakonisch', 'Draconic'],
  ['Tiefensprache', 'Deep Speech', 'Tiefe Sprache'],
  ['Infernalisch', 'Infernal'],
  ['Urtümlich', 'Primordial'],
  ['Aqual', 'Aquan'],
  ['Aural', 'Auran'],
  ['Ignal', 'Ignan'],
  ['Terral', 'Terran'],
  ['Sylvanisch', 'Sylvan'],
  ['Gemeinsprache des Unterreichs', 'Undercommon'],
  ['Druidisch', 'Druidic'],
  ['Diebessprache', "Thieves' cant", 'Thieves’ cant'],
  // Unsere Welt
  ['Deutsch', 'German'],
  ['Englisch', 'English'],
  ['Französisch', 'French'],
  ['Spanisch', 'Spanish'],
  ['Italienisch', 'Italian'],
  ['Portugiesisch', 'Portuguese'],
  ['Russisch', 'Russian'],
  ['Polnisch', 'Polish'],
  ['Arabisch', 'Arabic'],
  ['Türkisch', 'Turkish'],
  ['Persisch', 'Persian', 'Farsi'],
  ['Hebräisch', 'Hebrew'],
  ['Chinesisch', 'Chinese', 'Mandarin'],
  ['Japanisch', 'Japanese'],
  ['Latein', 'Latin', 'Lateinisch'],
  ['Griechisch', 'Greek'],
  ['Altgriechisch', 'Ancient Greek'],
];

/** Sprachen, die nicht am Tisch vorkommen müssen, aber der SL zur Auswahl stehen (Fantasy-Runden). */
const FANTASY_COUNT = KNOWN.findIndex(([de]) => de === 'Deutsch');

const fold = (s: string): string => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

const BY_NAME = new Map(KNOWN.flatMap((names) => names.map((n) => [fold(n), names] as const)));

/** Vergleichsschlüssel: „Elvish“ und „elfisch“ sind dieselbe Sprache. */
export const languageKey = (name: string): string => fold(BY_NAME.get(fold(name))?.[0] ?? name);

/** Anzeigename in der Sprache des Betrachters. */
export function languageName(name: string, lang: LanguageLang): string {
  const known = BY_NAME.get(fold(name));
  return known ? known[lang === 'en' ? 1 : 0] : name;
}

/** Platzhalter und Beschreibungen („eine weitere“, „Telepathie 36 m“). */
const NOT_A_LANGUAGE =
  /^(?:ein|eine|zwei|drei|vier|sechs|alle|one|two|three|four|six|any|all|an? extra)\s|^(?:sprachen|the languages|telepath)|beliebige|\bany\b|^[-–—]?$/i;

/** Einzelne Sprachen aus „Gemeinsprache, Elfisch und Latein (50 %)“. */
function splitLanguages(text: string): string[] {
  return (
    text
      .replace(/\([^()\n]*\)/g, ' ')
      .split(/[,;/|•·\n]|\s(?:und|and)\s/i)
      .map((s) =>
        s
          .replace(/\([^)]*\)?/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
      )
      // Fließtext in anderen Feldern gar nicht erst weiter zerlegen.
      .filter((s) => s.length <= 2 * LANGUAGE_MAX)
      .map((s) => s.replace(/[ :]*\d+ ?%?$/, '').replace(/[. ]+$/, ''))
      // „versteht Abyssisch (spricht nicht)“: Hier zählt das Verstehen.
      .map((s) => s.replace(/^(?:versteht|understands) /i, '').replace(/ but .*$/i, ''))
      .filter((s) => s.length <= LANGUAGE_MAX && !NOT_A_LANGUAGE.test(s))
  );
}

/** Bogenteile, in denen Sprachen stehen können. */
export type LanguageSheet = Pick<Character, 'values' | 'custom'>;

/** Eigenes Feld namens „Sprachen“. */
const LANGUAGE_LABEL = /^\s*(?:fremd|mutter)?(?:sprachen?|languages?)\s*:?\s*$/i;
const LANGUAGE_LINE = /^[ \t*•–-]*(?:sprachen?|languages?)[ \t]*:(.*)$/gim;

function uniqueLanguages(names: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const name of names) {
    const key = languageKey(name);
    if (!seen.has(key)) seen.set(key, name);
  }
  return [...seen.values()];
}

/** Sprachen auf einem Bogen, ohne Doppelte. */
export function characterLanguages({ values, custom }: LanguageSheet): string[] {
  const field = values[LANGUAGE_FIELD];
  const lines = Object.entries(values).flatMap(([key, v]) =>
    key !== LANGUAGE_FIELD && typeof v === 'string'
      ? [...v.matchAll(LANGUAGE_LINE)].map((m) => m[1]!)
      : [],
  );
  // Auch im Feld selbst darf „Sprachen: …“ stehen.
  const own = typeof field === 'string' ? field.replace(LANGUAGE_LINE, '$1') : '';
  const extra = custom.filter((f) => LANGUAGE_LABEL.test(f.label)).map((f) => String(f.value));
  return uniqueLanguages([own, ...lines, ...extra].flatMap(splitLanguages));
}

export const knowsLanguage = (c: LanguageSheet, language: string): boolean => {
  const key = languageKey(language);
  return characterLanguages(c).some((l) => languageKey(l) === key);
};

/** Auswahl der SL: Sprachen der Charaktere, dazu die Fantasy-Sprachen, wenn jemand eine davon kann. */
export function languageChoices(sheets: readonly LanguageSheet[]): string[] {
  const used = uniqueLanguages(sheets.flatMap(characterLanguages));
  const fantasy = KNOWN.slice(0, FANTASY_COUNT).map(([de]) => de);
  const keys = new Set(fantasy.map(languageKey));
  return used.some((l) => keys.has(languageKey(l))) ? uniqueLanguages([...used, ...fantasy]) : used;
}

/**
 * „Tiefe Sprache Wer da?“ → Sprache und Text. Bekannte Namen (auch aus mehreren Wörtern) gehen vor,
 * sonst zählt das erste Wort oder alles in Anführungszeichen.
 */
export function splitLanguageText(
  input: string,
  own: readonly string[] = [],
): { language: string; text: string } | null {
  const rest = input.normalize('NFC').trim();
  const quoted = /^["„“]([^"“”]+)["“”]\s*([\s\S]*)$/.exec(rest);
  if (quoted) return { language: quoted[1]!.trim(), text: quoted[2]!.trim() };
  const known = [...own.map((l) => l.normalize('NFC')), ...KNOWN.flat()]
    .filter((name) => {
      const next = rest[name.length];
      const start = rest.slice(0, name.length).toLowerCase();
      return start === name.toLowerCase() && (next === undefined || /[\s:,]/.test(next));
    })
    .sort((a, b) => b.length - a.length)[0];
  const language = known ?? /^[^\s:,]+/.exec(rest)?.[0];
  if (!language) return null;
  return {
    language,
    text: rest
      .slice(language.length)
      .replace(/^\s*[:,]?\s*/, '')
      .trim(),
  };
}
