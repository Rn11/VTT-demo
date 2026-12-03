import type { Character, ItemUse, SheetItem } from './types';

/**
 * Verbrauch beim Würfeln/Wirken und Auffrischen bei Rast.
 * Zauberplätze liegen in `values` (`slot1` … `slot9` übrig, `slotMax1` … `slotMax9` maximal).
 */

export const SPELL_LEVEL_MAX = 9;
/** Vorlagen mit Zauberplätzen im Bogen. */
export const SLOT_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e']);
/** Vorlagen, in denen die lange Rast die Trefferpunkte auffüllt. */
export const REST_HEAL_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e', 'shadowdark']);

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

/** Verbrauchsgüter ohne Ladungen: Tränke, Schriftrollen, Bomben, Gifte … */
const CONSUMABLE =
  /trank|potion|elixier|elixir|schriftrolle|\bscroll\b(?! case)|granate|grenade|bombe\b|\bbomb\b|alchemistenfeuer|alchemist's fire|weihwasser|holy water|\bgift\b|\bpoison\b|phiole|\bvial\b|verbrauch|consumable/i;

/** Verbrauchsgut: Name oder Kurzinfo (Notiz bis „ – “, vom Kompendium) passt. */
export function isConsumable(it: SheetItem): boolean {
  return CONSUMABLE.test(`${it.name} ${it.note.split(' – ')[0] ?? ''}`);
}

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
  | { kind: 'uses' }
  | { kind: 'qty' }
  | { kind: 'ammo'; index: number }
  | { kind: 'slot'; min: number };

/**
 * Kosten eines Wurfs: Ladungen/Nutzungen zuerst, dann Zauberplatz (Zauber ab Grad 1, wenn der
 * Bogen Plätze führt), Munition (Fernkampfwaffe mit Munition im Inventar), Anzahl (Verbrauchsgut).
 */
export function useCost(c: Sheet, it: SheetItem): UseCost | null {
  if (it.uses !== null && !it.weapon) return { kind: 'uses' };
  if (it.kind === 'ability') {
    const level = it.level ?? 0;
    return level >= 1 && SLOT_TEMPLATES.has(c.templateId) && spellSlots(c.values).length
      ? { kind: 'slot', min: level }
      : null;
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
    case 'uses':
      return (it.uses ?? 0) > 0;
    case 'qty':
      return it.qty > 0;
    case 'ammo':
      return (c.items[cost.index]?.qty ?? 0) > 0;
    case 'slot':
      return freeSlots(c.values, cost.min).length > 0;
  }
}

export class UseError extends Error {
  constructor(readonly code: 'noUses' | 'noAmmo' | 'noSpellSlot') {
    super(code);
  }
}

export interface Spent {
  items: SheetItem[];
  values: Values;
  /** Verbrauchter Zauberplatz (Grad). */
  slot?: number;
}

/**
 * Wurf bezahlen: gibt neuen Inventar-/Wertestand zurück (unverändert, wenn nichts kostet).
 * `slot` wählt den Grad (≥ Zaubergrad), sonst der niedrigste freie. Wirft `UseError`.
 */
export function spendUse(c: Sheet, use: ItemUse): Spent {
  const idx = findItem(c.items, use.item);
  if (idx < 0) throw new UseError('noUses');
  const it = c.items[idx]!;
  const cost = useCost(c, it);
  const set = (i: number, p: Partial<SheetItem>) =>
    c.items.map((x, j) => (j === i ? { ...x, ...p } : x));
  if (!cost) return { items: c.items, values: c.values };
  switch (cost.kind) {
    case 'uses':
      if ((it.uses ?? 0) <= 0) throw new UseError('noUses');
      return { items: set(idx, { uses: it.uses! - 1 }), values: c.values };
    case 'qty':
      if (it.qty <= 0) throw new UseError('noUses');
      return { items: set(idx, { qty: it.qty - 1 }), values: c.values };
    case 'ammo': {
      const ammo = c.items[cost.index]!;
      if (ammo.qty <= 0) throw new UseError('noAmmo');
      return { items: set(cost.index, { qty: ammo.qty - 1 }), values: c.values };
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

/** Eintrag mit diesem Namen, bevorzugt einer mit Vorrat. */
function findItem(items: readonly SheetItem[], name: string): number {
  const stocked = items.findIndex((it) => it.name === name && it.qty > 0 && it.uses !== 0);
  return stocked >= 0 ? stocked : items.findIndex((it) => it.name === name);
}

export type RestKind = 'short' | 'long';

/** Fähigkeiten, die schon eine kurze Rast auffrischt (Text in der Notiz). */
const SHORT_REST = /kurze[nr]? rast|short rest/i;

/**
 * Rast: lange füllt alle Nutzungen mit Maximum, Zauberplätze und (D&D, Shadowdark) die TP,
 * temporäre TP verfallen; kurze nur Nutzungen mit „kurze Rast“ in der Notiz.
 */
export function restSheet(c: Sheet, kind: RestKind): { items: SheetItem[]; values: Values } {
  const items = c.items.map((it) =>
    it.usesMax !== null && it.uses !== it.usesMax && (kind === 'long' || SHORT_REST.test(it.note))
      ? { ...it, uses: it.usesMax }
      : it,
  );
  if (kind === 'short') return { items, values: c.values };
  const values: Values = { ...c.values };
  for (const s of spellSlots(c.values)) values[slotKey(s.level)] = s.max;
  if (REST_HEAL_TEMPLATES.has(c.templateId)) {
    const hpMax = count(c.values['hpMax']);
    if (hpMax !== null && hpMax > 0) values['hp'] = hpMax;
    if (count(c.values['hpTemp'])) values['hpTemp'] = 0;
  }
  return { items, values };
}
