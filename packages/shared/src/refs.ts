import { fold } from './compendium';
import { parseDice } from './dice';

/**
 * Verweise in Texten: `[[Name]]` springt zu Szene, Handout, Bogen …, `[[2W6+3]]` würfelt.
 * Hinter `|` steht auf Wunsch der angezeigte Text. Der Client löst Namen nur gegen das auf, was er
 * kennt; der Server entfernt vorher Verweise auf alles, was der Leser nicht sehen darf (refs.ts).
 */

export const REF_NAME_MAX = 120;
const REF = `\\[\\[([^[\\]|\\n]{1,${REF_NAME_MAX}})(?:\\|([^[\\]|\\n]{0,${REF_NAME_MAX}}))?\\]\\]`;
const REF_AT = new RegExp(REF, 'y');
/** Verunglückter Verweis mit Beschriftung (`[[Name|die [alte] Tür]]`): Der Name davor bleibt geheim. */
const BROKEN = `\\[\\[([^[\\]|\\n]{1,${REF_NAME_MAX}})\\|`;
const REF_OR_BROKEN = new RegExp(`${REF}|${BROKEN}`, 'g');

export type TextRef = {
  /** Länge samt Klammern. */
  length: number;
  /** Angezeigter Text, `null` = Name bzw. Ausdruck. */
  label: string | null;
} & ({ kind: 'link'; name: string } | { kind: 'roll'; expression: string });

/** Name zum Vergleichen: ohne Groß-/Kleinschreibung, Akzente und doppelte Leerzeichen. */
export const refKey = (name: string): string => fold(name).trim().replace(/\s+/g, ' ');

export const hasRefs = (text: string): boolean => text.includes('[[');

function isRoll(name: string): boolean {
  try {
    return parseDice(name).some((term) => term.type === 'dice');
  } catch {
    // Kein Würfelausdruck, also ein Name.
    return false;
  }
}

function toRef(length: number, rawName: string, rawLabel: string | undefined): TextRef | null {
  const name = rawName.trim();
  if (!name) return null;
  const label = rawLabel?.trim() || null;
  return isRoll(name)
    ? { kind: 'roll', expression: name, label, length }
    : { kind: 'link', name, label, length };
}

/** Lässt sich dieser Name als Verweis schreiben (ohne Klammern und Strich, kein Würfelausdruck)? */
export const isRefName = (name: string): boolean =>
  !name.includes('|') && refAt(`[[${name}]]`, 0)?.kind === 'link';

/** Verweis genau ab Stelle `at`, sonst `null`. */
export function refAt(text: string, at: number): TextRef | null {
  if (!text.startsWith('[[', at)) return null;
  REF_AT.lastIndex = at;
  const m = REF_AT.exec(text);
  return m && toRef(m[0].length, m[1]!, m[2]);
}

/** Zeichen maskieren, die als Formatierung gälten: Der Text bleibt wörtlich, wie im Verweis. */
export const literal = (s: string): string =>
  s
    .replace(/[\\*_[|]/g, '\\$&')
    .replace(/^[#>-]/, '\\$&')
    .replace(/^(\d+)([.)])/, '$1\\$2');

/**
 * Verweise, deren Name nicht passt, durch ihren angezeigten Text ersetzen; Würfel bleiben.
 * `labelled`: Der Leser sieht den Namen nicht, weil ein anderer Text davor steht.
 * `plain`: Text ohne Formatierung (Chat), nichts zu maskieren.
 */
export function stripRefs(
  text: string,
  keep: (key: string, labelled: boolean) => boolean,
  plain = false,
): string {
  if (!hasRefs(text)) return text;
  return text.replace(
    REF_OR_BROKEN,
    (raw: string, name: string | undefined, label?: string, broken?: string) => {
      const ref = toRef(raw.length, name ?? broken ?? '', label);
      if (!ref || ref.kind === 'roll') return raw;
      if (keep(refKey(ref.name), ref.label !== null || broken !== undefined)) return raw;
      if (broken !== undefined) return '';
      const shown = ref.label ?? ref.name;
      return plain ? shown : literal(shown);
    },
  );
}

/**
 * Umbenanntes Ziel: Verweise auf `from` zeigen auf `to`. `keepShown`: Der bisher lesbare Name bleibt
 * als Beschriftung stehen, der neue erscheint nicht im Text.
 */
export function renameRefs(text: string, from: string, to: string, keepShown: boolean): string {
  if (!hasRefs(text)) return text;
  const key = refKey(from);
  return text.replace(new RegExp(REF, 'g'), (raw: string, name: string, label?: string) => {
    const ref = toRef(raw.length, name, label);
    if (ref?.kind !== 'link' || refKey(ref.name) !== key) return raw;
    const shown = ref.label ?? (keepShown ? ref.name : to);
    return shown === to ? `[[${to}]]` : `[[${to}|${shown}]]`;
  });
}

/** Text ohne Formatierung (Chat) in Stücke zerlegen: Klartext und Verweise. */
export function splitRefs(text: string): (string | TextRef)[] {
  const out: (string | TextRef)[] = [];
  let from = 0;
  for (let at = text.indexOf('[['); at >= 0; at = text.indexOf('[[', at)) {
    const ref = refAt(text, at);
    if (!ref) {
      at += 1;
      continue;
    }
    if (at > from) out.push(text.slice(from, at));
    out.push(ref);
    at += ref.length;
    from = at;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
