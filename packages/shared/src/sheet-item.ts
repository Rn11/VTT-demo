import { z } from 'zod';
import type { SheetItem } from './types';
import { refreshSchema } from './rest-kinds';
import { OWN_RULES } from './own-rules';
import { armorStatsSchema } from './armor';
import { damageTypeSchema } from './damage';
import { magicSchema } from './magic';
import { attackRiderSchema, saveEffectShape } from './rider-schema';
import { percentWeaponSchema } from './percentWeapons';
import { itemSpellsSchema } from './item-spell-schema';
import { lostSpellSchema } from './sd-magic';
import { LENDERS } from './prep-flags';
import { SAVE_ABILITIES } from './save';
import { SCALE_MAX_LENGTH } from './upcast';
import { SPELL_LEVEL_MAX, USES_COST_MAX } from './uses';

/** Höchstzahl an Inventar-/Fähigkeitseinträgen je Bogen. */
export const SHEET_ITEMS_MAX = 200;
const usesValue = z.number().int().min(0).max(999).nullable();
/** Felder, die beim Weitergeben nicht zu den Werten zählen: benannt oder an den Träger gebunden. */
const CARRIER_FIELDS = {
  kind: true,
  name: true,
  qty: true,
  note: true,
  equipped: true,
  attuned: true,
  prepared: true,
  alwaysPrepared: true,
  lost: true,
  lent: true,
  read: true,
} as const;

/** Herkunft eines Zaubers, der wieder wechselt (lent-spells.ts); `had` = stand schon da, war er bereit? */
const lentSchema = z.object({
  by: z.enum(LENDERS),
  had: z.boolean().optional(),
});

const openItemSchema = z.object({
  kind: z.enum(['item', 'ability']),
  name: z.string().trim().min(1).max(80),
  qty: z.number().int().min(0).max(99_999),
  note: z.string().max(1000),
  roll: z.string().trim().max(200),
  uses: usesValue,
  usesMax: usesValue,
  refresh: refreshSchema.optional(),
  rule: z.enum(OWN_RULES).optional(),
  usesCost: z.number().int().min(1).max(USES_COST_MAX).optional(),
  weapon: z.enum(['str', 'dex', 'finesse']).optional(),
  percent: percentWeaponSchema.optional(),
  save: z
    .object({
      ability: z.enum(SAVE_ABILITIES),
      half: z.boolean(),
      dc: z.number().int().min(1).max(40).optional(),
    })
    .extend(saveEffectShape())
    .optional(),
  onHit: attackRiderSchema.optional(),
  level: z.number().int().min(0).max(SPELL_LEVEL_MAX).optional(),
  atWill: z.boolean().optional(),
  scale: z.string().trim().min(1).max(SCALE_MAX_LENGTH).optional(),
  concentration: z.boolean().optional(),
  damageType: damageTypeSchema.optional(),
  armor: armorStatsSchema.optional(),
  equipped: z.boolean().optional(),
  magic: magicSchema.optional(),
  attuned: z.boolean().optional(),
  prepared: z.boolean().optional(),
  alwaysPrepared: z.boolean().optional(),
  lent: lentSchema.optional(),
  lost: lostSpellSchema.optional(),
  read: z.boolean().optional(),
  spells: itemSpellsSchema.optional(),
});

/**
 * Unerkannter Gegenstand (unidentified.ts): Name, Notiz und Werte daneben sind der Deckname,
 * `real` ist die Wahrheit und verlässt den Server nur Richtung SL. Spieler bekommen nur `id`.
 */
export const itemSecretSchema = z.object({
  id: z.string().min(1).max(64),
  real: z
    .object({
      name: z.string().trim().min(1).max(80),
      note: z.string().max(1000),
      stats: openItemSchema.omit(CARRIER_FIELDS).partial().optional(),
      /** Notiz beim Verdecken: Was darüber hinaus dasteht, haben Spieler ergänzt. */
      shown: z.string().max(1000).optional(),
    })
    .optional(),
});
export type ItemSecret = z.infer<typeof itemSecretSchema>;

/** Inventar- oder Fähigkeitseintrag im Charakterbogen. */
export const sheetItemSchema = openItemSchema.extend({ secret: itemSecretSchema.optional() });

/**
 * Werte eines Gegenstands, die beim Weitergeben mitwandern (Waffe, Rüstung, Magie, Zauber,
 * Ladungen). Angelegt, eingestimmt und vorbereitet gehören zum Träger und bleiben zurück.
 */
export const itemStatsSchema = sheetItemSchema.omit(CARRIER_FIELDS).partial();
export type ItemStats = z.infer<typeof itemStatsSchema>;

/** Werte eines Bogeneintrags; leer = einfacher Gegenstand. */
export function itemStats(it: SheetItem): ItemStats {
  const {
    kind: _kind,
    name: _name,
    qty: _qty,
    note: _note,
    equipped: _equipped,
    attuned: _attuned,
    prepared: _prepared,
    alwaysPrepared: _always,
    lent: _lent,
    lost: _lost,
    read: _read,
    ...stats
  } = it;
  return Object.fromEntries(
    Object.entries(stats).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  );
}

/** `{ stats }` zum Einstreuen, ohne Feld bei einfachen Gegenständen. */
export function statsField(stats: ItemStats | undefined): { stats?: ItemStats } {
  return stats && Object.keys(stats).length > 0 ? { stats } : {};
}

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v === null || typeof v !== 'object') return v;
  return Object.entries(v)
    .filter(([, x]) => x !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, x]) => [k, k === 'secret' ? (x as ItemSecret).id : canonical(x)]);
}

/**
 * Gleiche Werte, unabhängig von der Reihenfolge der Felder. Unerkannte vergleicht nur ihre Kennung:
 * Spieler kennen nicht mehr.
 */
export const sameStats = (a: ItemStats = {}, b: ItemStats = {}): boolean =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/**
 * Ladungen gehören zum einzelnen Stück: solche Gegenstände stapeln nie. Unerkannte auch nicht,
 * gleich ob geladen: Sonst teilten sie sich später die Ladungen, oder ihr Verhalten verriete sie.
 */
export const hasCharges = (s: ItemStats | undefined): boolean =>
  s?.secret !== undefined || (s?.uses ?? null) !== null || (s?.usesMax ?? null) !== null;
