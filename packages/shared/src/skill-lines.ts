import type { Character } from './types';

/**
 * „Weitere Fertigkeiten“ (Call of Cthulhu, Delta Green): Freitext, in dem jede Zeile „Name 40 %“
 * eine würfelbare Fertigkeit ist. Ein Steigerungshaken steht als „✓“ am Zeilenende, damit er beim
 * Umbenennen und Löschen der Zeile mitgeht.
 */

/** Bogenfeld mit den Zeilen. */
export const OTHER_SKILLS = 'otherSkills';
/** Längster Feldschlüssel eines Wurfs (Bogenfeld oder Zeile). */
export const ROLL_FIELD_MAX = 80;

const KEY_PREFIX = 'line:';
const TICK = '✓';
const SKILL_LINES_MAX = 60;
/** Vorspann mit Name, Wert, Prozentzeichen, Haken. */
const SKILL_LINE = /^(\s*(\S.{0,58}?)[\s:]+)(\d{1,3})(\s?%)\s*(✓)?\s*$/;

/** Steigen nie über Haken: Finanzkraft, Mythos-Wissen, Unnatürliches. */
const NO_TICK =
  /^(finanzkraft|credit rating|(cthulhu[- ])?mythos|(das )?unnatürliche?s?|(the )?unnatural)$/i;
const COMBAT = /^(nahkampf|schusswaffen?|fighting|firearms)\b/i;

export interface SkillLine {
  /** Schlüssel für Würfe: `line:<Name>`, bei gleichem Namen ab der zweiten Zeile mit `#2` …. */
  key: string;
  name: string;
  value: number;
  /** Steigerungshaken gesetzt. */
  ticked: boolean;
}

export const skillLine = (name: string, value: number): string => `${name} ${value} %`;

export const isSkillLineKey = (field: string): boolean => field.startsWith(KEY_PREFIX);

/** Name der Fertigkeit aus dem Schlüssel. */
export const skillLineName = (key: string): string =>
  key.slice(KEY_PREFIX.length).replace(/#\d+$/, '');

export const lineCanTick = (key: string): boolean => !NO_TICK.test(skillLineName(key));
export const isCombatLine = (key: string): boolean => COMBAT.test(skillLineName(key));

/** Fertigkeiten mit der Nummer ihrer Textzeile; andere Zeilen zählen nicht. */
function indexed(text: string): (SkillLine & { row: number })[] {
  const seen = new Map<string, number>();
  return text
    .split('\n')
    .flatMap((line, row) => {
      const m = SKILL_LINE.exec(line);
      if (!m) return [];
      const name = m[2]!;
      const n = (seen.get(name) ?? 0) + 1;
      seen.set(name, n);
      const key = `${KEY_PREFIX}${name}${n > 1 ? `#${n}` : ''}`;
      return [{ key, name, value: Number(m[3]), ticked: Boolean(m[5]), row }];
    })
    .slice(0, SKILL_LINES_MAX);
}

/** Zeilen „Name 40 %“ aus dem Freitext. */
export const parseSkillLines = (text: unknown): SkillLine[] =>
  typeof text === 'string' ? indexed(text).map(({ row: _row, ...line }) => line) : [];

export const findSkillLine = (c: Pick<Character, 'values'>, key: string): SkillLine | undefined =>
  parseSkillLines(c.values[OTHER_SKILLS]).find((x) => x.key === key);

/** Wert bzw. Haken einer Zeile ändern; der übrige Text bleibt, wie er ist. */
export function updateSkillLine(
  text: string,
  key: string,
  change: Partial<Pick<SkillLine, 'value' | 'ticked'>>,
): string {
  const line = indexed(text).find((x) => x.key === key);
  if (!line) return text;
  const { value, ticked } = { ...line, ...change };
  return text
    .split('\n')
    .map((row, i) =>
      i === line.row
        ? row.replace(
            SKILL_LINE,
            (_all, start: string, _name, _value, percent: string) =>
              `${start}${value}${percent}${ticked ? ` ${TICK}` : ''}`,
          )
        : row,
    )
    .join('\n');
}
