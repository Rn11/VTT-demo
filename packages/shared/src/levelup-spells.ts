import type { SheetItem } from './types';
import { SRD_ENTRIES } from './srd';
import { entryToSheetItem, type CompendiumEntry } from './compendium';
import { localizeEntry } from './compendium-i18n';
import { CHARGEN_CLASSES } from './chargen-data';
import type { DndClassKey } from './levelup-data';
import type { AsiAbility } from './subclasses';
import { isAlwaysPrepared, isPreparable } from './prep-flags';

/**
 * Neue Zauber beim Stufenaufstieg (D&D 5e, SRD 5.1): Zaubertricks und bekannte Zauber nach den
 * Klassentabellen, Magier +2 ins Zauberbuch. Auswahl nur aus der Klassenliste im Kompendium bis
 * zum höchsten Platzgrad der Klasse; vorbereitende Klassen bekommen nur die Anzahl als Hinweis.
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

/** Magier: 6 Zauber auf Stufe 1, danach 2 je Stufe ins Zauberbuch. */
const WIZARD_FIRST = 6;
const WIZARD_PER_LEVEL = 2;

/** Vorbereitende Klassen: Attributsmodifikator + Stufe (Paladin: halbe Stufe), mindestens 1. */
export const PREPARES: Partial<Record<DndClassKey, { ability: AsiAbility; half: boolean }>> = {
  cleric: { ability: 'wis', half: false },
  druid: { ability: 'wis', half: false },
  paladin: { ability: 'cha', half: true },
  wizard: { ability: 'int', half: false },
};

/** Weitere Kompendiumzauber (v. a. Grad 2–5) mit ihren Klassen (SRD 5.1). */
const HIGHER: Readonly<Record<string, readonly DndClassKey[]>> = {
  'misty-step': ['sorcerer', 'warlock', 'wizard'],
  'blindness-deafness': ['bard', 'cleric', 'sorcerer', 'wizard'],
  'hold-person': ['bard', 'cleric', 'druid', 'sorcerer', 'warlock', 'wizard'],
  darkness: ['sorcerer', 'warlock', 'wizard'],
  'scorching-ray': ['sorcerer', 'wizard'],
  'spiritual-weapon': ['cleric'],
  'hypnotic-pattern': ['bard', 'sorcerer', 'warlock', 'wizard'],
  fireball: ['sorcerer', 'wizard'],
  'lightning-bolt': ['sorcerer', 'wizard'],
  counterspell: ['sorcerer', 'warlock', 'wizard'],
  haste: ['sorcerer', 'wizard'],
  slow: ['sorcerer', 'wizard'],
  'dispel-magic': ['bard', 'cleric', 'druid', 'paladin', 'sorcerer', 'warlock', 'wizard'],
  fly: ['sorcerer', 'warlock', 'wizard'],
  revivify: ['cleric', 'paladin'],
  'conjure-animals': ['druid', 'ranger'],
  'ice-storm': ['druid', 'sorcerer', 'wizard'],
  polymorph: ['bard', 'druid', 'sorcerer', 'wizard'],
  'hold-monster': ['bard', 'sorcerer', 'warlock', 'wizard'],
  'cone-of-cold': ['sorcerer', 'wizard'],
  'protection-from-evil-and-good': ['cleric', 'paladin', 'warlock', 'wizard'],
  sanctuary: ['cleric'],
  'lesser-restoration': ['bard', 'cleric', 'druid', 'paladin', 'ranger'],
  'zone-of-truth': ['bard', 'cleric', 'paladin'],
  'beacon-of-hope': ['cleric'],
  'death-ward': ['cleric', 'paladin'],
  'guardian-of-faith': ['cleric'],
  'freedom-of-movement': ['bard', 'cleric', 'druid', 'ranger'],
  'mass-cure-wounds': ['bard', 'cleric', 'druid'],
  'raise-dead': ['bard', 'cleric', 'paladin'],
  commune: ['cleric', 'paladin'],
  'flame-strike': ['cleric'],
  web: ['sorcerer', 'wizard'],
  moonbeam: ['druid'],
  'spirit-guardians': ['cleric'],
  cloudkill: ['sorcerer', 'wizard'],
  'wall-of-fire': ['druid', 'sorcerer', 'wizard'],
  'wind-wall': ['druid', 'ranger'],
};

/** Grad-1-Zauber für Halbzauberer ohne Startliste (SRD 5.1). */
const HALF_FIRST: Partial<Record<DndClassKey, readonly string[]>> = {
  ranger: ['cure-wounds', 'detect-magic'],
  paladin: ['bless', 'cure-wounds', 'detect-magic', 'shield-of-faith'],
};

const at = (t: Table | undefined, level: number) => (level < 1 ? 0 : (t?.[level - 1] ?? 0));

export interface SpellPicks {
  /** Neue Zaubertricks und Zauber (Grad ≥ 1), die gewählt werden dürfen. */
  cantrips: number;
  spells: number;
  /** Höchster wählbarer Grad. */
  maxLevel: number;
  /** Vorbereitbare Zauber nach dem Aufstieg; null = Klasse bereitet nicht vor. */
  prepared: number | null;
}

/** Neue Zauber für eine Klasse, die auf `level` steigt. */
export function spellPicks(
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
      : at(KNOWN[cls], level) - at(KNOWN[cls], level - 1);
  const p = PREPARES[cls];
  // Paladin/Waldläufer zaubern erst ab Klassenstufe 2.
  const prepared =
    p && maxLevel > 0
      ? Math.max(1, mod(p.ability) + (p.half ? Math.floor(level / 2) : level))
      : null;
  return { cantrips, spells: maxLevel > 0 ? spells : 0, maxLevel, prepared };
}

export const spellEntry = (key: string): CompendiumEntry | undefined =>
  SRD_ENTRIES.find((e) => e.id === `srd-s-${key}`);
export const spellKeyOf = (e: CompendiumEntry): string => e.id.replace(/^srd-s-/, '');
const norm = (s: string) => s.trim().toLocaleLowerCase();

/** Zauber der Klassenliste bis `maxLevel`, ohne die schon im Bogen stehenden. */
export function levelUpSpellOptions(
  cls: DndClassKey,
  maxLevel: number,
  items: readonly SheetItem[] = [],
): CompendiumEntry[] {
  const keys = [
    ...(CHARGEN_CLASSES[cls].spells?.list ?? []),
    ...(HALF_FIRST[cls] ?? []),
    ...Object.keys(HIGHER).filter((k) => HIGHER[k]!.includes(cls)),
  ];
  const have = new Set(items.map((it) => norm(it.name)));
  return [...new Set(keys)]
    .map(spellEntry)
    .filter((e): e is CompendiumEntry => e !== undefined && e.level !== null)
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

/** Klassen mit bekannten Zaubern: je Aufstieg einen alten (Grad ≥ 1) gegen einen neuen tauschen. */
export const SWAP_CLASSES: ReadonlySet<DndClassKey> = new Set([
  'bard',
  'ranger',
  'sorcerer',
  'warlock',
]);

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
