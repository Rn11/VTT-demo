import type { CompendiumData } from '../compendium';
import { normalizeRules } from '../statblock/actions';
import { joinWrapped, titleCase, type StatblockLang, type TextLine } from '../statblock/text';

/** Gemeinsames von Zauber und Gegenstand aus eingefügtem Text. */

/** Angaben, die im Text fehlten: im Eintrag stehen Vorgaben. */
export type EntryGap = 'name' | 'school' | 'range' | 'duration' | 'rarity';

export interface EntryTextResult {
  entry: CompendiumData;
  missing: EntryGap[];
  /** Text ohne passendes Feld bzw. über der Höchstlänge. */
  unknown: string[];
}

const NAME_MAX = 80;
const META_MAX = 120;
const TEXT_MAX = 5000;

/** Kleingeschriebene Fortsetzung oder offene Klammer: Die Zeile gehört noch zur vorigen. */
export const openParen = (s: string): boolean =>
  (s.match(/\(/g) ?? []).length > (s.match(/\)/g) ?? []).length;

/** Umbrüche aus dem PDF auflösen; Absätze und Aufzählungen bleiben eigene Zeilen. */
export function flow(lines: readonly TextLine[]): string {
  const out: string[] = [];
  for (const l of lines) {
    if (l.bullet) out.push(`• ${l.text}`);
    else if (l.para || !out.length) out.push(l.text);
    else out.push(joinWrapped(out.pop()!, l.text));
  }
  return normalizeRules(out.join('\n'));
}

type Parts = Pick<CompendiumData, 'kind' | 'meta' | 'text' | 'roll'> &
  Partial<Pick<CompendiumData, 'level' | 'uses' | 'scale' | 'system'>>;

/** Eintrag in den Grenzen des Schemas; was nicht hineinpasst, steht in `unknown`. */
export function toResult(
  names: readonly TextLine[],
  parts: Parts,
  missing: readonly EntryGap[],
): EntryTextResult {
  const [name = '', ...extra] = names.map((l) => l.text);
  const unknown = [...extra];
  // Eine zu lange Kurzinfo bleibt im Text ganz erhalten.
  const text = [...extra, ...(parts.meta.length > META_MAX ? [parts.meta] : []), parts.text]
    .filter(Boolean)
    .join('\n');
  if (text.length > TEXT_MAX) unknown.push(`… ${text.slice(TEXT_MAX)}`);
  if (name.length > NAME_MAX) unknown.push(name);
  return {
    entry: {
      ...{ level: null, uses: null, system: 'dnd5e', nameEn: '' },
      ...{ monster: null, creature: null, assetId: null },
      ...parts,
      name: titleCase(name).slice(0, NAME_MAX).trim(),
      meta: parts.meta.slice(0, META_MAX).trim(),
      text: text.slice(0, TEXT_MAX).trim(),
    },
    missing: [...(name ? [] : (['name'] as const)), ...missing],
    unknown,
  };
}

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

const DICE = String.raw`\d{1,2}\s*[dwDW]\s*\d{1,3}(?:\s*[+-]\s*\d{1,3}(?!\s*[dwDW\d]))?`;
const DAMAGE = new RegExp(
  String.raw`(?<![\d+])(${DICE})(?!\d)\)?[^.;:\n]{0,50}?(?:damage|schaden)`,
  'i',
);
const HEAL = new RegExp(
  String.raw`(?:regains?|restores?|heal\w*|equal to|heilt|heilst|zurück|erhält|erhalten|in Höhe von)[^.;\n]{0,80}?(?<![\d+])(${DICE})(?!\d)|(?<![\d+])(${DICE})(?!\d)[^.;:\n]{0,30}?(?:hit points|trefferpunkte|(?<!\p{L})TP(?!\p{L}))`,
  'iu',
);

/** „regains 1d6 + 1 expended charges“, „erhält täglich 1W4 Ladungen zurück“: kein Wurf des Eintrags. */
const RECHARGE = new RegExp(
  String.raw`(?<![\d+])${DICE}(?!\d)\s+(?:\p{L}+\s+){0,3}(?:charges?|ladung(?:en)?)(?!\p{L})`,
  'giu',
);

/** Schadens- bzw. Heilwürfel im Regeltext, die früheste Angabe zählt; keine = ''. */
export function rollOf(raw: string): string {
  const text = raw.replace(RECHARGE, '…');
  const damage = DAMAGE.exec(text);
  const heal = HEAL.exec(text);
  const first = heal && (!damage || heal.index < damage.index) ? heal : damage;
  return first ? toDiceText(first[1] ?? first[2]!) : '';
}

export const toDiceText = (s: string): string => s.replace(/\s/g, '').replace(/[wW]/g, 'd');

export const DICE_PATTERN = DICE;

/** „Name“ (und ggf. weitere Zeilen) vor der Kennzeile. */
export const headIndex = (
  lines: readonly TextLine[],
  is: (line: string) => boolean,
  within: number,
): number => lines.slice(0, within).findIndex((l) => is(l.text));

export type { StatblockLang };
