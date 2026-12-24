import { canCastItemSpell, findItemSpell, itemCasts, needsAttunement } from './item-spells';
import type { Character, ItemUse, SheetItem } from './types';

/**
 * Verbrauch beim Würfeln/Wirken und Auffrischen bei Rast.
 * Zauberplätze liegen in `values` (`slot1` … `slot9` übrig, `slotMax1` … `slotMax9` maximal).
 */

export const SPELL_LEVEL_MAX = 9;
/** Vorlagen mit Zauberplätzen im Bogen. */
export const SLOT_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e']);

export const slotKey = (level: number): string => `slot${level}`;
export const slotMaxKey = (level: number): string => `slotMax${level}`;

export interface SpellSlot {
  level: number;
  left: number;
  max: number;
}

type Values = Character['values'];
type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;

function count(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : null;
}

/** Zauberplätze mit Maximum > 0; fehlender Stand = voll. */
export function spellSlots(values: Values): SpellSlot[] {
  const out: SpellSlot[] = [];
  for (let level = 1; level <= SPELL_LEVEL_MAX; level++) {
    const max = count(values[slotMaxKey(level)]) ?? 0;
    if (max <= 0) continue;
    const left = Math.min(count(values[slotKey(level)]) ?? max, max);
    out.push({ level, left, max });
  }
  return out;
}

/** Freie Zauberplätze ab Grad `min`, aufsteigend. */
export function freeSlots(values: Values, min: number): SpellSlot[] {
  return spellSlots(values).filter((s) => s.level >= min && s.left > 0);
}

/** Höchste Kosten eines Einsatzes in Ladungen. */
export const USES_COST_MAX = 50;

/** Ladungen je Einsatz aus dem Text („Feuerball kostet 3 Ladungen“); erste Angabe gilt. */
export function parseUsesCost(text: string): number | undefined {
  const m = /\bkostet (\d{1,2}) Ladungen|\bcosts (\d{1,2}) charges/i.exec(text);
  const n = m ? Number(m[1] ?? m[2]) : 0;
  return n > 1 && n <= USES_COST_MAX ? n : undefined;
}

/** Verbrauchsgüter ohne Ladungen: Tränke, Schriftrollen, Bomben, Gifte … */
const CONSUMABLE =
  /trank|potion|elixier|elixir|schriftrolle|\bscroll\b(?! case)|granate|grenade|bombe\b|\bbomb\b|alchemistenfeuer|alchemist's fire|weihwasser|holy water|\bgift\b|\bpoison\b|phiole|\bvial\b|verbrauch|consumable/i;

/** Verbrauchsgut: Name oder Kurzinfo (Notiz bis „ – “, vom Kompendium) passt. */
export function isConsumable(it: SheetItem): boolean {
  return CONSUMABLE.test(`${it.name} ${it.note.split(' – ')[0] ?? ''}`);
}

/** Verborgener Bogenwert: Zug, in dem zuletzt ein Zauberplatz verbraucht wurde (Regelstand 2024). */
export const SLOT_TURN_KEY = 'slotTurn';

/** Trank (Name oder Art aus der Kurzinfo): Trinken und Verabreichen kosten 2024 die Bonusaktion. */
export const isPotion = (it: Pick<SheetItem, 'kind' | 'name' | 'note'>): boolean =>
  it.kind === 'item' &&
  /trank\b|potion|elixier|elixir/i.test(`${it.name} ${it.note.split(' – ')[0] ?? ''}`);

/** Fernkampfwaffe → passende Munition (Name des Gegenstands). Armbrust vor Bogen (crossbow ⊃ bow). */
const AMMO: readonly [RegExp, RegExp][] = [
  [/armbrust|crossbow/i, /bolzen|bolt/i],
  [/bogen|(?<!el)bow\b/i, /pfeil|arrow/i],
  [/schleuder|sling/i, /kugel|bullet|schleuderstein|sling stone/i],
  [/blasrohr|blowgun/i, /nadel|needle/i],
];

/** Index der Munition einer Fernkampfwaffe im Inventar (erst mit Vorrat), sonst -1. */
export function ammoIndex(items: readonly SheetItem[], weapon: SheetItem): number {
  if (weapon.weapon !== 'dex') return -1;
  const ammo = AMMO.find(([w]) => w.test(weapon.name))?.[1];
  if (!ammo) return -1;
  const match = (it: SheetItem) => it.kind === 'item' && !it.weapon && ammo.test(it.name);
  const stocked = items.findIndex((it) => match(it) && it.qty > 0);
  return stocked >= 0 ? stocked : items.findIndex(match);
}

/** Was ein Wurf dieses Eintrags verbraucht. */
export type UseCost =
  /** Beliebig oft (Monster): kostet nichts, der Server kennt trotzdem den Grad. */
  | { kind: 'free' }
  | { kind: 'uses'; n: number }
  | { kind: 'qty' }
  | { kind: 'ammo'; index: number }
  | { kind: 'slot'; min: number };

/**
 * Kosten eines Wurfs: Ladungen/Nutzungen zuerst (immer vorbereitete Zauber ohne freien Einsatz nehmen
 * einen Zauberplatz, falls der Bogen Plätze führt), dann Zauberplatz (Zauber ab Grad 1, wenn der
 * Bogen Plätze führt), Munition (Fernkampfwaffe mit Munition im Inventar), Anzahl (Verbrauchsgut).
 */
export function useCost(c: Sheet, it: SheetItem): UseCost | null {
  const hasSlots = SLOT_TEMPLATES.has(c.templateId) && spellSlots(c.values).length > 0;
  const spent = hasSlots && it.alwaysPrepared === true && (it.level ?? 0) >= 1 && it.uses === 0;
  if (it.uses !== null && !it.weapon && !spent) return { kind: 'uses', n: it.usesCost ?? 1 };
  if (it.kind === 'ability') {
    const level = it.level ?? 0;
    if (it.atWill && level >= 1) return { kind: 'free' };
    return level >= 1 && hasSlots ? { kind: 'slot', min: level } : null;
  }
  if (it.weapon) {
    const index = ammoIndex(c.items, it);
    return index >= 0 ? { kind: 'ammo', index } : null;
  }
  return isConsumable(it) ? { kind: 'qty' } : null;
}

/** Verbrauchsangabe für einen Schnellwurf; null = kostet nichts. */
export function itemUse(c: Sheet, it: SheetItem): ItemUse | null {
  const cost = useCost(c, it);
  if (!cost) return null;
  return cost.kind === 'slot' ? { item: it.name, slot: cost.min } : { item: it.name };
}

/** Ist der Wurf möglich (Vorrat, Munition, freier Platz)? */
export function canUse(c: Sheet, it: SheetItem): boolean {
  const cost = useCost(c, it);
  if (!cost) return true;
  switch (cost.kind) {
    case 'free':
      return true;
    case 'uses':
      return (it.uses ?? 0) >= cost.n;
    case 'qty':
      return it.qty > 0;
    case 'ammo':
      return (c.items[cost.index]?.qty ?? 0) > 0;
    case 'slot':
      return freeSlots(c.values, cost.min).length > 0;
  }
}

export class UseError extends Error {
  constructor(readonly code: 'notAttuned' | 'noUses' | 'noAmmo' | 'noSpellSlot') {
    super(code);
  }
}

export interface Spent {
  items: SheetItem[];
  values: Values;
  /** Grad des gewirkten Zaubers (Zauberplatz oder Zauber eines Gegenstands). */
  slot?: number;
}

/**
 * Wurf bezahlen: gibt neuen Inventar-/Wertestand zurück (unverändert, wenn nichts kostet).
 * `slot` wählt den Grad (≥ Zaubergrad), sonst der niedrigste freie. Wirft `UseError`.
 */
export function spendUse(c: Sheet, use: ItemUse): Spent {
  if (use.spell !== undefined) return spendItemSpell(c, { ...use, spell: use.spell });
  const idx = findItem(c.items, use.item);
  if (idx < 0) throw new UseError('noUses');
  const it = c.items[idx]!;
  const times = use.times ?? 1;
  const cost = useCost(c, it);
  const set = (i: number, p: Partial<SheetItem>) =>
    c.items.map((x, j) => (j === i ? { ...x, ...p } : x));
  if (!cost) return { items: c.items, values: c.values };
  // Ohne Zauberplatz gewirkt („beliebig oft“, „3/Tag“): Für Gegenzauber zählt der Zaubergrad.
  const cast = it.kind === 'ability' && it.level ? { slot: it.level } : {};
  switch (cost.kind) {
    case 'free':
      return { items: c.items, values: c.values, ...cast };
    case 'uses':
      if ((it.uses ?? 0) < cost.n * times) throw new UseError('noUses');
      return { items: set(idx, { uses: it.uses! - cost.n * times }), values: c.values, ...cast };
    case 'qty':
      if (it.qty < times) throw new UseError('noUses');
      return { items: set(idx, { qty: it.qty - times }), values: c.values };
    case 'ammo': {
      const ammo = c.items[cost.index]!;
      if (ammo.qty < times) throw new UseError('noAmmo');
      return { items: set(cost.index, { qty: ammo.qty - times }), values: c.values };
    }
    case 'slot': {
      const free = freeSlots(c.values, cost.min);
      // Gewählter Grad, sonst (schon verbraucht/zu niedrig) der niedrigste freie.
      const pick = free.find((s) => s.level === use.slot) ?? free[0];
      if (!pick) throw new UseError('noSpellSlot');
      return {
        items: c.items,
        values: { ...c.values, [slotKey(pick.level)]: pick.left - 1 },
        slot: pick.level,
      };
    }
  }
}

/**
 * Zauber eines Gegenstands bezahlen: Ladungen nach Grad, Verbrauchsgüter (Schriftrolle) ein Stück,
 * sonst nichts. Gleichnamige Gegenstände: der erste, der es noch hergibt.
 */
function spendItemSpell(c: Sheet, use: ItemUse & { spell: string }): Spent {
  const holders = c.items.flatMap((it, index) => {
    const spell = it.name === use.item ? findItemSpell(it, use.spell) : undefined;
    return spell ? [{ it, index, spell }] : [];
  });
  const ready = holders.filter((h) => canCastItemSpell(h.it, h.spell));
  const found = ready.find((h) => h.it.read) ?? ready[0];
  if (!found)
    throw new UseError(holders.some((h) => needsAttunement(h.it)) ? 'notAttuned' : 'noUses');
  const { it, index, spell } = found;
  const casts = itemCasts(it, spell);
  const cast = use.slot === undefined ? casts[0] : casts.find((x) => x.level === use.slot);
  if (!cast) throw new UseError('noUses');
  const paid: Partial<SheetItem> =
    it.uses !== null ? { uses: it.uses - cast.cost } : isConsumable(it) ? { qty: it.qty - 1 } : {};
  const { read: _read, ...left } = it;
  return {
    items: c.items.map((x, i) => (i === index ? { ...left, ...paid } : x)),
    values: c.values,
    ...(cast.level >= 1 ? { slot: cast.level } : {}),
  };
}

/** Eintrag mit diesem Namen, bevorzugt einer mit Vorrat. */
function findItem(items: readonly SheetItem[], name: string): number {
  const stocked = items.findIndex((it) => it.name === name && it.qty > 0 && it.uses !== 0);
  return stocked >= 0 ? stocked : items.findIndex((it) => it.name === name);
}
