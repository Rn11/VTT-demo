import { localizeEntry, matchesQuery, spellKeyOf, type CompendiumEntry } from '@vtt/shared';

/** Ab so vielen Zaubern zeigt die Auswahl ein Suchfeld. */
export const SPELL_FILTER_MIN = 16;

const nameIn = (e: CompendiumEntry, lang: 'de' | 'en') =>
  lang === 'en' ? e.nameEn || e.name : e.name;

/** Zauber nach Grad und Name in der Sprache der Oberfläche. */
export function sortSpells(options: readonly CompendiumEntry[], lang: 'de' | 'en') {
  return [...options].sort(
    (a, b) =>
      (a.level ?? 0) - (b.level ?? 0) || nameIn(a, lang).localeCompare(nameIn(b, lang), lang),
  );
}

/** Sortierte Auswahl zur Suche; schon gewählte Zauber bleiben immer sichtbar. */
export function visibleSpells(
  options: readonly CompendiumEntry[],
  query: string,
  picked: readonly string[],
  lang: 'de' | 'en',
): CompendiumEntry[] {
  return sortSpells(options, lang).filter(
    (e) => picked.includes(spellKeyOf(e)) || matchesQuery(localizeEntry(e, lang), query),
  );
}
