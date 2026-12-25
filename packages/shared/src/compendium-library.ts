import { z } from 'zod';
import { CLASS_NAME_MAX, isBuildKind } from './builds';
import { COMPENDIUM_MAX, fold, type CompendiumEntry } from './compendium';

/**
 * Eigenes Material (#228): eigene Kompendium-Einträge aus anderen Abenteuern derselben Spielleitung
 * oder aus einer Datei übernehmen. Gleichnamiges entscheidet die Spielleitung.
 */

/** Was mit gleichnamigen, aber anderen Einträgen geschieht. */
export const SAME_NAME_CHOICES = ['keep', 'replace', 'both'] as const;
export type SameNameChoice = (typeof SAME_NAME_CHOICES)[number];
export const sameNameSchema = z.enum(SAME_NAME_CHOICES);

export const libraryCompendiumSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(COMPENDIUM_MAX),
  onSame: sameNameSchema.optional(),
});

/** Eintrag eines anderen Abenteuers in der Auswahl, ohne Werte. */
export interface LibraryEntry extends Pick<
  CompendiumEntry,
  'id' | 'kind' | 'name' | 'nameEn' | 'meta' | 'system' | 'assetId'
> {
  adventureId: string;
  adventureName: string;
}

export interface MaterialResult {
  added: number;
  replaced: number;
  /** Behalten oder schon genauso vorhanden. */
  kept: number;
  /** Nicht leer = nichts übernommen: Diese Namen gibt es schon, die Wahl steht noch aus. */
  same: string[];
}

type Named = Pick<CompendiumEntry, 'kind' | 'name' | 'system'>;

/** Gleicher Schlüssel = gleichnamig (Art und System zählen mit). */
export const materialKey = (e: Named): string =>
  `${e.kind}|${e.system}|${fold(e.name).replace(/\s+/g, ' ').trim()}`;

const NAME_MAX = 80;

const LETTERS = 26;
const FIRST_LETTER = 65;
/** „ B“, „ C“ … „ Z“, „ AA“: Klammern und Zahlen trennen „Klasse & Stufe“. */
const letterSuffix = (n: number): string =>
  ` ${String.fromCharCode(FIRST_LETTER + ((n - 1) % LETTERS)).repeat(Math.ceil(n / LETTERS))}`;

/** Freier Name neben den vorhandenen: „Moorkrabbe (2)“, bei Klassen, Völkern usw. „Runenwart B“. */
export function freeName(e: Named, taken: ReadonlySet<string>): string {
  const build = isBuildKind(e.kind);
  const max = build ? CLASS_NAME_MAX : NAME_MAX;
  for (let n = 2; ; n++) {
    const suffix = build ? letterSuffix(n) : ` (${n})`;
    const name = `${e.name.slice(0, max - suffix.length).trim()}${suffix}`;
    if (!taken.has(materialKey({ ...e, name }))) return name;
  }
}
