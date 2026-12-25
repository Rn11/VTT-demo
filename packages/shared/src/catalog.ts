import { entryToSheetItem, fold, type CompendiumEntry, type CompendiumSystem } from './compendium';
import { inEdition } from './compendium-edition';
import { DEFAULT_EDITION, EDITIONS, type Edition } from './edition';
import { BUILTIN_ENTRIES, localizeEntry } from './compendium-i18n';
import { itemSpellOf } from './item-spell-of';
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
  /** Regelstand des Abenteuers (D&D 5e); fehlt = 2014. */
  edition?: Edition;
}

type Lang = 'de' | 'en';
type Kind = 'item' | 'spell';

const key = (s: string) => fold(s).replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const indexKey = (kind: Kind, system: CompendiumSystem, name: string) =>
  `${kind}|${system}|${key(name)}`;

type NameIndex = ReadonlyMap<string, CompendiumEntry>;

/** Gegenstände und Zauber des Regelstands nach Name (deutsch und englisch). */
function nameIndex(edition: Edition): NameIndex {
  const map = new Map<string, CompendiumEntry>();
  for (const e of BUILTIN_ENTRIES) {
    if ((e.kind !== 'item' && e.kind !== 'spell') || !inEdition(e, edition)) continue;
    for (const name of [e.name, e.nameEn]) {
      const k = indexKey(e.kind, e.system, name);
      if (name && !map.has(k)) map.set(k, e);
    }
  }
  return map;
}

const indexes = new Map<Edition, NameIndex>();
/** Beim ersten Gebrauch gebaut. */
function builtinIndex(edition: Edition): NameIndex {
  const known = indexes.get(edition);
  if (known) return known;
  const index = nameIndex(edition);
  indexes.set(edition, index);
  return index;
}

/** Eingebauter Eintrag: zuerst im Regelstand des Abenteuers, sonst im anderen. */
function builtinByName(k: string, edition: Edition): CompendiumEntry | undefined {
  const order = [edition, ...EDITIONS.filter((x) => x !== edition)];
  return order.map((x) => builtinIndex(x).get(k)).find(Boolean);
}

/** Eintrag mit genau diesem Namen (Groß-/Kleinschreibung und Umlaute egal). */
export function findEntryByName(
  kind: Kind,
  name: string,
  { custom = [], system, edition = DEFAULT_EDITION }: CatalogOptions = {},
): CompendiumEntry | null {
  const wanted = key(name);
  if (!wanted) return null;
  const own = custom.find(
    (e) => e.kind === kind && (key(e.name) === wanted || key(e.nameEn) === wanted),
  );
  return own ?? builtinByName(indexKey(kind, system ?? 'dnd5e', name), edition) ?? null;
}

const shownName = (e: CompendiumEntry, lang: Lang) =>
  lang === 'en' && e.nameEn ? e.nameEn : e.name;

/** Bogenzeile eines Eintrags in der Sprache der Oberfläche. */
function shownItem(e: CompendiumEntry, lang: Lang): SheetItem {
  const shown = localizeEntry(e, lang);
  return entryToSheetItem({ ...shown, name: shownName(shown, lang) });
}

/** „Melf's Acid Arrow“ heißt im SRD „Acid Arrow“, „Mordenkainens …“ entsprechend. */
const OWNER_NAME = /^\S+(?:['’]s?|s)\s+(?=\S)/;

/** Zauber am Namen als Bogenzeile (D&D 5e), auch mit dem Eigennamen der Bücher davor. */
export function findSpellItem(name: string, o: CatalogOptions = {}): SheetItem | null {
  const at = { ...o, system: 'dnd5e' as const };
  const entry =
    findEntryByName('spell', name, at) ??
    findEntryByName('spell', name.trim().replace(OWNER_NAME, ''), at);
  return entry?.system === 'dnd5e' ? shownItem(entry, o.lang ?? 'de') : null;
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

/** Höchstlänge der Notiz im Bogen. */
const SCROLL_NOTE_MAX = 1000;
const SCROLL_NAME = /^(?:zauber)?schriftrolle:\s*(.+)$|^(?:spell )?scroll:\s*(.+)$/i;

/** Systeme, deren Zauber es als Schriftrolle gibt (Mörk-Borg-Kräfte sind schon welche). */
export const canBeScroll = (e: Pick<CompendiumEntry, 'kind' | 'system' | 'level'>): boolean =>
  e.kind === 'spell' && e.level !== null && (e.system === 'dnd5e' || e.system === 'shadowdark');

/**
 * Zauber als Schriftrolle: in D&D 5e mit festem SG und Zauberangriff nach Grad (SRD), in Shadowdark
 * mit der Zauberprobe des Lesenden. null = Eintrag, den es nicht als Rolle gibt.
 */
export function spellScroll(spell: CompendiumEntry, lang: Lang = 'de'): SheetItem | null {
  if (!canBeScroll(spell)) return null;
  const shown = localizeEntry(spell, lang);
  const named = { ...shown, name: shownName(shown, lang) };
  const it = entryToSheetItem(named);
  const head = lang === 'en' ? 'Scroll' : 'Schriftrolle';
  const scroll = (facts: string, extra: Partial<SheetItem>): SheetItem => ({
    kind: 'item',
    name: `${head}: ${it.name}`.slice(0, PARTY_ITEM_NAME_MAX),
    qty: 1,
    note: `${head}${facts} ${it.note}`.slice(0, SCROLL_NOTE_MAX),
    roll: '',
    uses: null,
    usesMax: null,
    ...extra,
  });
  if (spell.system !== 'dnd5e')
    return scroll(
      ' –',
      spell.level! >= 1 ? { spells: [itemSpellOf(named, { cost: 1 })] } : { roll: it.roll },
    );
  const rank = SCROLL_RANKS[spell.level!];
  if (!rank) return null;
  const at = lang === 'en' ? 1 : 0;
  return scroll(` · ${ITEM_RARITIES[rank.rarity][at]}. ${scrollFacts(rank)[at]}`, {
    spells: [itemSpellOf(named, { cost: 1, dc: rank.dc, attack: rank.attack })],
  });
}

/** „Schriftrolle: Feuerball“ am Namen. */
function scrollItem(name: string, o: CatalogOptions, lang: Lang): SheetItem | null {
  const m = SCROLL_NAME.exec(name.trim());
  const spell = m ? findEntryByName('spell', (m[1] ?? m[2])!, o) : null;
  return spell && spellScroll(spell, lang);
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
