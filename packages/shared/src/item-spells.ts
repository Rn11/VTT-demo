import { magicOf } from './magic';
import type { ItemStats } from './sheet-item';
import type { ItemSpell, ItemUse, SheetItem } from './types';

/**
 * Zauber in Gegenständen (D&D 5e): Ein Stab trägt mehrere mit eigenen Kosten in Ladungen, eine
 * Schriftrolle genau einen und verbraucht sich selbst. Die Werte stehen am Gegenstand, damit er
 * auch ohne Kompendium (weitergegeben, eigener Zauber der SL) wirkt.
 */

/** Grad, auf dem der Gegenstand den Zauber mindestens wirkt. */
export const itemSpellLevel = (s: ItemSpell): number => s.at ?? s.level;

/** Wählbarer Grad und seine Kosten in Ladungen. */
export interface ItemCast {
  level: number;
  cost: number;
}

/** Bezahlbare Grade eines Zaubers; je Grad über dem kleinsten eine Ladung mehr. */
export function itemCasts(it: SheetItem, s: ItemSpell): ItemCast[] {
  const min = itemSpellLevel(s);
  const max = Math.max(min, s.upTo ?? min);
  const left = it.qty <= 0 ? -1 : (it.uses ?? Infinity);
  return Array.from({ length: max - min + 1 }, (_, i) => ({
    level: min + i,
    cost: s.cost + i,
  })).filter((c) => c.cost <= left);
}

/** Fehlt die Einstimmung, ohne die der Gegenstand nichts wirkt? */
export const needsAttunement = (it: SheetItem): boolean =>
  !!magicOf(it)?.attune && it.attuned !== true;

/** Lässt sich der Zauber gerade wirken? */
export const canCastItemSpell = (it: SheetItem, s: ItemSpell): boolean =>
  !needsAttunement(it) && itemCasts(it, s).length > 0;

/** Verbrauchsangabe für den Server; Zaubertricks haben keinen Grad. */
export function itemSpellUse(it: SheetItem, s: ItemSpell, level = itemSpellLevel(s)): ItemUse {
  return { item: it.name, spell: s.name, ...(level >= 1 ? { slot: level } : {}) };
}

/** „Feuerball (Stab der Macht)“, „Feuerball (Schriftrolle)“: am Anfang steht der Zauber. */
export function itemSpellLabel(it: Pick<SheetItem, 'name'>, s: Pick<ItemSpell, 'name'>): string {
  const source = it.name
    .replace(s.name, '')
    .replace(/[()]/g, '')
    .replace(/[\s:]+$/, '')
    .trim()
    // Platz für „ (Grad 9)“ und „ ⚔“ lassen: Wurfnamen haben höchstens 120 Zeichen.
    .slice(0, Math.max(0, 100 - s.name.length))
    .trim();
  return source ? `${s.name} (${source})` : s.name;
}

/** Zauber als Bogenzeile, wie ihn die Zauberknöpfe und Schnellwürfe kennen. */
export function itemSpellEntry(it: SheetItem, s: ItemSpell): SheetItem {
  return {
    kind: 'ability',
    name: itemSpellLabel(it, s),
    qty: it.qty,
    note: s.note,
    roll: s.roll,
    uses: null,
    usesMax: null,
    level: s.level,
    ...(s.scale ? { scale: s.scale } : {}),
    ...(s.save ? { save: { ...s.save, ...(s.dc ? { dc: s.dc } : {}) } } : {}),
    ...(s.damageType ? { damageType: s.damageType } : {}),
    ...(s.concentration ? { concentration: true } : {}),
  };
}

/** Zauber dieses Namens an einem Gegenstand des Bogens. */
export const findItemSpell = (it: SheetItem, name: string): ItemSpell | undefined =>
  it.spells?.find((s) => s.name === name);

/** Alle Würfe eines Gegenstands samt seiner Zauber, auch der verdeckten Werte (zum Prüfen). */
export function itemRollList(stats: ItemStats | undefined): string[] {
  const real = stats?.secret?.real?.stats;
  return [stats, real]
    .flatMap((s) => [s?.roll, ...(s?.spells ?? []).map((x) => x.roll)])
    .filter((r): r is string => !!r);
}

/**
 * Bogen zum Auslösen eines bereitgehaltenen Zaubers: Die letzte Schriftrolle ist schon bezahlt und
 * fehlte sonst in den Schnellwürfen, eine zu hohen Grades verlangte noch einmal die Probe.
 */
export const withSpentScrolls = <C extends { items: SheetItem[] }>(c: C): C => ({
  ...c,
  items: c.items.map((it) => (it.spells ? { ...it, qty: Math.max(1, it.qty), read: true } : it)),
});
