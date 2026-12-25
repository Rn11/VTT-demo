import { z } from 'zod';
import { damageTypeSchema } from '../damage';
import { MAX_ENCOUNTER_MONSTERS, MAX_GROUP_COUNT, encounterMonsterCount } from '../encounters';
import { LOOT_ITEMS_MAX, LOOT_NOTE_MAX, LOOT_TITLE_MAX } from '../loot';
import { PARTY_COINS_MAX, PARTY_ITEM_NAME_MAX, PARTY_QTY_MAX } from '../party';
import { REGION_NAME_MAX } from '../regions';
import { itemStatsSchema } from '../sheet-item';
import { SAVE_ABILITIES, SAVE_CONDITIONS, SAVE_MAX_ROUNDS } from '../save';

/**
 * Inhalt eines Bauplans: Fallen, Beute und Begegnungen je Feld. Beim Speichern legt der Server
 * daraus verdeckte Regionen, verborgene Beute und Begegnungen der Szene an.
 */

export const LAYOUT_MAX_ITEMS = 80;
/** Monsterarten je Begegnung im Bauplan (mehr geht danach im Reiter Kampf). */
export const ITEM_MAX_GROUPS = 4;
const ENCOUNTER_NAME_MAX = 80;

const cell = z.number().int().min(0).max(100);

export const layoutTrapSchema = z.object({
  kind: z.literal('trap'),
  x: cell,
  y: cell,
  name: z.string().trim().max(REGION_NAME_MAX),
  ability: z.enum(SAVE_ABILITIES),
  dc: z.number().int().min(1).max(40),
  damage: z.string().trim().max(60),
  damageType: damageTypeSchema.nullable(),
  condition: z.enum(SAVE_CONDITIONS).optional(),
  rounds: z.number().int().min(1).max(SAVE_MAX_ROUNDS).optional(),
});

export const layoutLootSchema = z.object({
  kind: z.literal('loot'),
  x: cell,
  y: cell,
  name: z.string().trim().max(LOOT_TITLE_MAX),
  coins: z.number().int().min(0).max(PARTY_COINS_MAX),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(PARTY_ITEM_NAME_MAX),
        qty: z.number().int().min(1).max(PARTY_QTY_MAX),
        note: z.string().trim().max(LOOT_NOTE_MAX),
        stats: itemStatsSchema.optional(),
      }),
    )
    .max(LOOT_ITEMS_MAX),
});

export const layoutEncounterSchema = z.object({
  kind: z.literal('encounter'),
  x: cell,
  y: cell,
  name: z.string().trim().max(ENCOUNTER_NAME_MAX),
  groups: z
    .array(
      z.object({
        entryId: z.string().min(1).max(64),
        count: z.number().int().min(1).max(MAX_GROUP_COUNT),
      }),
    )
    .min(1)
    .max(ITEM_MAX_GROUPS)
    .refine((g) => encounterMonsterCount(g) <= MAX_ENCOUNTER_MONSTERS),
});

export const layoutItemSchema = z.discriminatedUnion('kind', [
  layoutTrapSchema,
  layoutLootSchema,
  layoutEncounterSchema,
]);

export type LayoutTrap = z.infer<typeof layoutTrapSchema>;
export type LayoutLoot = z.infer<typeof layoutLootSchema>;
export type LayoutEncounter = z.infer<typeof layoutEncounterSchema>;
export type LayoutItem = z.infer<typeof layoutItemSchema>;
