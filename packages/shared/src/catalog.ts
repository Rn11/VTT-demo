import { entryToSheetItem, fold, type CompendiumEntry, type CompendiumSystem } from './compendium';
import { BUILTIN_ENTRIES, localizeEntry } from './compendium-i18n';
import { LOOT_NOTE_MAX, type LootInput } from './loot';
import { PARTY_ITEM_NAME_MAX } from './party';
import { itemStats, statsField } from './sheet-item';
import { ITEM_RARITIES, SCROLL_RANKS, scrollFacts } from './srd-items';
import type { SheetItem } from './types';

/**
 * Gegenstände am Namen finden (Beutetabellen, Zufallsverlies): Kompendium-Eintrag, „Langschwert +1“
 * (Grundwaffe bzw. Rüstung mit Bonus) oder „Schriftrolle: Feuerball“. So bringt Beute Text, Ladungen,
 * Einstimmung und Boni mit in den Bogen.
 */

export interface CatalogOptions {
  /** Eigene Einträge der SL; gehen eingebauten vor. */
  custom?: readonly CompendiumEntry[];
  /** System des Abenteuers; null = D&D 5e. */
  system?: CompendiumSystem | null;
  lang?: 'de' | 'en';
}

type Lang = 'de' | 'en';
type Kind = 'item' | 'spell';

const key = (s: string) => fold(s).replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const indexKey = (kind: Kind, system: CompendiumSystem, name: string) =>
  `${kind}|${system}|${key(name)}`;

let builtin: ReadonlyMap<string, CompendiumEntry> | null = null;
/** Eingebaute Gegenstände und Zauber nach Name (deutsch und englisch); beim ersten Gebrauch gebaut. */
function builtinIndex(): ReadonlyMap<string, CompendiumEntry> {
  if (builtin) return builtin;
  const map = new Map<string, CompendiumEntry>();
  for (const e of BUILTIN_ENTRIES) {
    if (e.kind === 'monster') continue;
    for (const name of [e.name, e.nameEn]) {
      const k = indexKey(e.kind, e.system, name);
      if (name && !map.has(k)) map.set(k, e);
    }
  }
  builtin = map;
  return map;
}

/** Eintrag mit genau diesem Namen (Groß-/Kleinschreibung und Umlaute egal). */
export function findEntryByName(
  kind: Kind,
  name: string,
  { custom = [], system }: CatalogOptions = {},
): CompendiumEntry | null {
  const wanted = key(name);
  if (!wanted) return null;
  const own = custom.find(
    (e) => e.kind === kind && (key(e.name) === wanted || key(e.nameEn) === wanted),
  );
  return own ?? builtinIndex().get(indexKey(kind, system ?? 'dnd5e', name)) ?? null;
}

const shownName = (e: CompendiumEntry, lang: Lang) =>
  lang === 'en' && e.nameEn ? e.nameEn : e.name;

/** Bogenzeile eines Eintrags in der Sprache der Oberfläche. */
function shownItem(e: CompendiumEntry, lang: Lang): SheetItem {
  const shown = localizeEntry(e, lang);
  return entryToSheetItem({ ...shown, name: shownName(shown, lang) });
}

const PLUS_NAME = /^(.+?)\s*\+([1-3])$/;
const PLUS_RARITY = {
  weapon: ['uncommon', 'rare', 'veryRare'],
  shield: ['uncommon', 'rare', 'veryRare'],
  armor: ['rare', 'veryRare', 'legendary'],
} as const;

/** „Langschwert +1“, „Plattenpanzer +2“: Grundgegenstand mit magischem Bonus (D&D 5e). */
function plusItem(name: string, o: CatalogOptions, lang: Lang): SheetItem | null {
  const m = PLUS_NAME.exec(name.trim());
  const base = m ? findEntryByName('item', m[1]!, o) : null;
  if (!m || !base || base.system !== 'dnd5e') return null;
  const n = Number(m[2]);
  const shown = localizeEntry(base, lang);
  const it = entryToSheetItem({
    ...shown,
    name: `${shownName(shown, lang)} +${n}`,
    nameEn: base.nameEn && `${base.nameEn} +${n}`,
  });
  const plain = entryToSheetItem(base);
  // Schon magische Grundlage („Flammenzunge +1“) oder weder Waffe noch Rüstung: unbekannt.
  if (plain.magic || !(it.weapon || it.armor)) return null;
  const kind = it.weapon ? 'weapon' : it.armor?.category === 'shield' ? 'shield' : 'armor';
  const rarity = ITEM_RARITIES[PLUS_RARITY[kind][n - 1]!][lang === 'en' ? 1 : 0];
  const what = {
    de: it.weapon ? `+${n} auf Angriffs- und Schadenswürfe.` : `+${n} auf RK (eingerechnet).`,
    en: it.weapon ? `+${n} to attack and damage rolls.` : `+${n} to AC (included).`,
  }[lang];
  return {
    ...it,
    note: `${it.note} – ${rarity}. ${what}`,
    ...(it.weapon ? { magic: { bonus: n } } : {}),
  };
}

const SCROLL_NAME = /^(?:zauber)?schriftrolle:\s*(.+)$|^(?:spell )?scroll:\s*(.+)$/i;

/** „Schriftrolle: Feuerball“: Zauber als Verbrauchsgut mit festem SG nach Grad (SRD). */
function scrollItem(name: string, o: CatalogOptions, lang: Lang): SheetItem | null {
  const m = SCROLL_NAME.exec(name.trim());
  const spell = m ? findEntryByName('spell', (m[1] ?? m[2])!, o) : null;
  if (!spell || spell.system !== 'dnd5e' || spell.level === null) return null;
  const rank = SCROLL_RANKS[spell.level];
  if (!rank) return null;
  const { level: _level, scale: _scale, ...it } = shownItem(spell, lang);
  const head = lang === 'en' ? 'Scroll' : 'Schriftrolle';
  const rarity = ITEM_RARITIES[rank.rarity][lang === 'en' ? 1 : 0];
  return {
    ...it,
    kind: 'item',
    name: `${head}: ${it.name}`.slice(0, PARTY_ITEM_NAME_MAX),
    note: `${head} · ${rarity}. ${scrollFacts(rank)[lang === 'en' ? 1 : 0]} ${it.note}`,
    ...(it.save ? { save: { ...it.save, dc: rank.dc } } : {}),
  };
}

/** Bogenzeile zu einem Gegenstandsnamen; null = nicht im Kompendium. */
export function catalogItem(name: string, o: CatalogOptions = {}): SheetItem | null {
  const lang = o.lang ?? 'de';
  const entry = findEntryByName('item', name, o);
  if (entry) return shownItem(entry, lang);
  return plusItem(name, o, lang) ?? scrollItem(name, o, lang);
}

/** Beute um Text und Werte aus dem Kompendium ergänzen; Unbekanntes bleibt, wie es ist. */
export function lootWithStats<T extends Pick<LootInput, 'items'>>(loot: T, o: CatalogOptions): T {
  const items = loot.items.map((row) => {
    if (row.stats) return row;
    // „Öl (Flasche)“: Die Klammer kann zum Namen gehören.
    const full = row.note ? catalogItem(`${row.name} (${row.note})`, o) : null;
    const it = full ?? catalogItem(row.name, o);
    if (!it) return row;
    const extra = full ? '' : row.note;
    const room = LOOT_NOTE_MAX - (extra ? extra.length + 3 : 0);
    const text = it.note.slice(0, Math.max(0, room)).trim();
    return {
      ...row,
      name: it.name,
      note: [text, extra].filter(Boolean).join(' – '),
      ...statsField(itemStats(it)),
    };
  });
  return { ...loot, items };
}
