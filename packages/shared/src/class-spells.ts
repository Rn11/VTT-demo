import type { CompendiumEntry } from './compendium';
import { srdKeyOf } from './compendium-edition';
import { srdEntry } from './compendium-i18n';
import type { Edition } from './edition';
import { DND_CLASS_KEYS, type DndClassKey } from './levelup-data';
import { OWN_CLASS_PREFIX } from './builds';
import type { BookClass } from './rulebook';
import { classSpells } from './spell-classes-2024';

/**
 * Zauberlisten samt eigenen Zaubern (#253, D&D 5e): Ein eigener Zauber nennt in `classes` die Klassen,
 * auf deren Liste er steht, SRD-Klassen mit Schlüssel, eigene mit `own:<Name>`.
 */

const fold = (s: string): string => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
const namesOf = (e: CompendiumEntry | undefined): string[] =>
  e ? [e.name, e.nameEn].filter(Boolean).map(fold) : [];

/** Listen, aus denen eine Klasse wählt: die ihres Vorbilds und bei eigenen dazu die eigene. */
export const spellLists = (cls: BookClass): string[] =>
  cls.cast
    ? [cls.cast.list, ...(cls.srd ? [] : cls.name.map((n) => `${OWN_CLASS_PREFIX}${n}`))]
    : [];

const ownOn = (custom: readonly CompendiumEntry[], lists: readonly string[]) => {
  const wanted = new Set(lists.map(fold));
  return custom.filter(
    (e) =>
      e.kind === 'spell' &&
      e.system === 'dnd5e' &&
      e.level !== null &&
      (e.classes ?? []).some((c) => wanted.has(fold(c))),
  );
};

const isSrdList = (list: string): list is DndClassKey =>
  (DND_CLASS_KEYS as readonly string[]).includes(list);

/** Zauber dieser Listen; ein eigener ersetzt den gleichnamigen des SRD. */
export function listedSpells(
  edition: Edition,
  lists: readonly string[],
  custom: readonly CompendiumEntry[] = [],
): CompendiumEntry[] {
  const own = ownOn(custom, lists);
  const taken = new Set(own.flatMap(namesOf));
  const keys = new Set(lists.filter(isSrdList).flatMap((k) => classSpells(edition, k)));
  const srd = [...keys]
    .map((key) => srdEntry('s', key, edition))
    .filter((e): e is CompendiumEntry => e !== undefined && e.level !== null)
    .filter((e) => !namesOf(e).some((n) => taken.has(n)));
  return [...srd, ...own];
}

/** Schlüssel samt denen eigener Zauber gleichen Namens: Wer den einen hat, braucht den anderen nicht. */
export function withNamesakes(
  edition: Edition,
  keys: readonly string[],
  custom: readonly CompendiumEntry[],
): string[] {
  const names = new Set(keys.flatMap((k) => namesOf(spellByKey(edition, k, custom))));
  const same = custom.filter((e) => e.kind === 'spell' && namesOf(e).some((n) => names.has(n)));
  return [...new Set([...keys, ...same.map((e) => e.id)])];
}

/** SRD-Klassen, auf deren Liste ein eingebauter Zauber steht (Vorgabe für seine Kopie). */
export const srdClassesOf = (edition: Edition, e: CompendiumEntry): DndClassKey[] =>
  e.kind === 'spell' && e.source === 'srd'
    ? DND_CLASS_KEYS.filter((k) => classSpells(edition, k).includes(srdKeyOf(e.id)))
    : [];

/** Gewählter Zauber: Schlüssel des SRD oder Kennung eines eigenen Eintrags. */
export const spellByKey = (
  edition: Edition,
  key: string,
  custom: readonly CompendiumEntry[] = [],
): CompendiumEntry | undefined =>
  srdEntry('s', key, edition) ?? custom.find((e) => e.id === key && e.kind === 'spell');
