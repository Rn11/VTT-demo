import type { SheetItem } from './types';
import { entryToSheetItem, type CompendiumEntry } from './compendium';
import { srdKeyOf } from './compendium-edition';
import { localizeEntry } from './compendium-i18n';
import { rulesOf, type Edition } from './edition';
import { listedSpells } from './class-spells';
import type { DndClassKey } from './levelup-data';
import type { AsiAbility } from './subclasses';
import { isAlwaysPrepared, isPreparable } from './prep-flags';

/**
 * Neue Zauber beim Stufenaufstieg (D&D 5e, SRD 5.1): Zaubertricks und bekannte Zauber nach den
 * Klassentabellen, Magier +2 ins Zauberbuch. Auswahl nur aus der Klassenliste im Kompendium bis
 * zum höchsten Platzgrad der Klasse; vorbereitende Klassen bekommen nur die Anzahl als Hinweis.
 * Regelstand 2024 (SRD 5.2.1): alle Klassen haben eine feste Tabelle vorbereiteter Zauber.
 */

type Table = readonly number[];
/** Index = Klassenstufe − 1. */
const step = (a: number, b: number, c: number): Table =>
  Array.from({ length: 20 }, (_, i) => (i + 1 >= 10 ? c : i + 1 >= 4 ? b : a));

const CANTRIPS: Partial<Record<DndClassKey, Table>> = {
  bard: step(2, 3, 4),
  cleric: step(3, 4, 5),
  druid: step(2, 3, 4),
  sorcerer: step(4, 5, 6),
  warlock: step(2, 3, 4),
  wizard: step(3, 4, 5),
};

const KNOWN: Partial<Record<DndClassKey, Table>> = {
  bard: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22],
  sorcerer: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15],
  warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  ranger: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
};

const FULL_2024: Table = [
  4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22,
];
const HALF_2024: Table = [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15];
/** Vorbereitete Zauber je Klassenstufe, SRD 5.2.1. */
export const PREPARED_2024: Partial<Record<DndClassKey, Table>> = {
  bard: FULL_2024,
  cleric: FULL_2024,
  druid: FULL_2024,
  sorcerer: [2, 4, 6, ...FULL_2024.slice(3)],
  warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  wizard: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25],
  paladin: HALF_2024,
  ranger: HALF_2024,
};
const SPELL_TABLE: Readonly<Record<Edition, Partial<Record<DndClassKey, Table>>>> = {
  '2014': KNOWN,
  '2024': PREPARED_2024,
};

/** Magier: 6 Zauber auf Stufe 1, danach 2 je Stufe ins Zauberbuch. */
export const WIZARD_FIRST = 6;
const WIZARD_PER_LEVEL = 2;

/** Vorbereitende Klassen: Attributsmodifikator + Stufe (Paladin: halbe Stufe), mindestens 1. */
export const PREPARES: Partial<Record<DndClassKey, { ability: AsiAbility; half: boolean }>> = {
  cleric: { ability: 'wis', half: false },
  druid: { ability: 'wis', half: false },
  paladin: { ability: 'cha', half: true },
  wizard: { ability: 'int', half: false },
};

const at = (t: Table | undefined, level: number) => (level < 1 ? 0 : (t?.[level - 1] ?? 0));

/** Zaubertricks einer Klasse auf dieser Stufe (beide Regelstände gleich). */
export const cantripCount = (cls: DndClassKey, level: number): number => at(CANTRIPS[cls], level);

export interface SpellPicks {
  /** Neue Zaubertricks und Zauber (Grad ≥ 1), die gewählt werden dürfen. */
  cantrips: number;
  spells: number;
  /** Höchster wählbarer Grad. */
  maxLevel: number;
  /** Vorbereitbare Zauber nach dem Aufstieg; null = Klasse bereitet nicht vor. */
  prepared: number | null;
}

/** Vorbereitete Zauber einer Klasse, die nach einer langen Rast neu wählt; null = tut sie nicht. */
export function preparedCount(
  edition: Edition,
  cls: DndClassKey,
  level: number,
  mod: (a: AsiAbility) => number,
): number | null {
  if (rulesOf(edition).prepared === 'table')
    return SWAP_CLASSES[edition].has(cls) ? null : at(PREPARED_2024[cls], level) || null;
  const p = PREPARES[cls];
  return p ? Math.max(1, mod(p.ability) + (p.half ? Math.floor(level / 2) : level)) : null;
}

/** Neue Zauber für eine Klasse, die auf `level` steigt. */
export function spellPicks(
  edition: Edition,
  cls: DndClassKey,
  level: number,
  maxLevel: number,
  mod: (a: AsiAbility) => number,
): SpellPicks {
  const cantrips = at(CANTRIPS[cls], level) - at(CANTRIPS[cls], level - 1);
  const spells =
    cls === 'wizard'
      ? level === 1
        ? WIZARD_FIRST
        : WIZARD_PER_LEVEL
      : at(SPELL_TABLE[edition][cls], level) - at(SPELL_TABLE[edition][cls], level - 1);
  // Paladin/Waldläufer zaubern 2014 erst ab Klassenstufe 2.
  const prepared = maxLevel > 0 ? preparedCount(edition, cls, level, mod) : null;
  return { cantrips, spells: maxLevel > 0 ? spells : 0, maxLevel, prepared };
}

export const spellKeyOf = (e: CompendiumEntry): string => srdKeyOf(e.id);
const norm = (s: string) => s.trim().toLocaleLowerCase();

/** Magische Geheimnisse (Barde ab 10, 2024): neue Zauber auch aus diesen Listen. */
const MAGICAL_SECRETS_LEVEL = 10;
const SECRET_LISTS: Readonly<Record<Edition, readonly DndClassKey[]>> = {
  '2014': [],
  '2024': ['cleric', 'druid', 'wizard'],
};
const secretLists = (
  edition: Edition,
  cls: string | undefined,
  level: number,
): readonly DndClassKey[] =>
  cls === 'bard' && level >= MAGICAL_SECRETS_LEVEL ? SECRET_LISTS[edition] : [];

/**
 * Zauber der Klassenliste bis `maxLevel`, ohne die schon im Bogen stehenden. `classLevel` öffnet
 * weitere Listen (nur Zauber ab Grad 1).
 */
export function levelUpSpellOptions(
  edition: Edition,
  /** Klasse oder ihre Listen (`spellLists`). */
  cls: DndClassKey | readonly string[],
  maxLevel: number,
  items: readonly SheetItem[] = [],
  classLevel = 1,
  custom: readonly CompendiumEntry[] = [],
): CompendiumEntry[] {
  const have = new Set(items.map((it) => norm(it.name)));
  const lists = typeof cls === 'string' ? [cls] : cls;
  const own = new Set(listedSpells(edition, lists, custom).map((e) => e.id));
  const all = [...lists, ...secretLists(edition, lists[0], classLevel)];
  return listedSpells(edition, all, custom)
    .filter((e) => own.has(e.id) || e.level! > 0)
    .filter((e) => e.level! <= maxLevel)
    .filter((e) => !have.has(norm(e.name)) && !have.has(norm(e.nameEn || e.name)))
    .sort((a, b) => a.level! - b.level! || a.name.localeCompare(b.name));
}

/** Gewählte Zauber prüfen; `null` = ungültige Wahl. */
export function pickedSpells(
  keys: readonly string[],
  picks: SpellPicks,
  options: readonly CompendiumEntry[],
): CompendiumEntry[] | null {
  if (new Set(keys).size !== keys.length) return null;
  const chosen = keys.map((k) => options.find((e) => spellKeyOf(e) === k));
  if (chosen.some((e) => !e)) return null;
  const list = chosen as CompendiumEntry[];
  const cantrips = list.filter((e) => e.level === 0).length;
  if (cantrips > picks.cantrips || list.length - cantrips > picks.spells) return null;
  return list;
}

/** Zauber als Bogeneintrag in der Sprache des Bogens. */
export function spellItem(e: CompendiumEntry, lang: 'de' | 'en'): SheetItem {
  const local = localizeEntry(e, lang);
  return {
    ...entryToSheetItem({ ...local, name: lang === 'en' ? e.nameEn || e.name : e.name }),
    qty: 1,
  };
}

/** Klassen, die je Aufstieg einen alten Zauber (Grad ≥ 1) gegen einen neuen tauschen. */
export const SWAP_CLASSES: Readonly<Record<Edition, ReadonlySet<DndClassKey>>> = {
  '2014': new Set<DndClassKey>(['bard', 'ranger', 'sorcerer', 'warlock']),
  '2024': new Set<DndClassKey>(['bard', 'sorcerer', 'warlock']),
};

export interface SpellSwap {
  /** Name des alten Zaubers im Bogen. */
  out: string;
  /** Kompendium-Schlüssel des neuen Zaubers (ohne `srd-s-`). */
  in: string;
}

/**
 * Tauschbar: Zauber ab Grad 1, nicht immer vorbereitet. Der Bogen kennt die Klasse eines Zaubers
 * nicht; bei Mehrfachklasse achtet die Runde selbst darauf.
 */
export const isSwappable = (it: SheetItem): boolean => isPreparable(it) && !isAlwaysPrepared(it);

/** Neuer Zauber eines Tauschs; `null` = ungültig (nicht im Bogen, nicht angeboten, doppelt). */
export function swappedSpell(
  items: readonly SheetItem[],
  swap: SpellSwap,
  options: readonly CompendiumEntry[],
  chosen: readonly CompendiumEntry[],
): CompendiumEntry | null {
  if (!items.some((it) => it.name === swap.out && isSwappable(it))) return null;
  const e = options.find((o) => spellKeyOf(o) === swap.in);
  if (!e || (e.level ?? 0) < 1 || chosen.includes(e)) return null;
  return e;
}
