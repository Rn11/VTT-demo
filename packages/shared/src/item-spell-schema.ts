import { z } from 'zod';
import { damageTypeSchema } from './damage';
import { saveEffectShape } from './rider-schema';
import { SAVE_ABILITIES } from './save';

/** Zauber eines Gegenstands (item-spells.ts): Grenzen und Schema. */
export const ITEM_SPELLS_MAX = 20;
export const ITEM_SPELL_COST_MAX = 50;
const LEVEL_MAX = 9;
const NOTE_MAX = 200;

const level = z.number().int().min(0).max(LEVEL_MAX);

export const itemSpellSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  name: z.string().trim().min(1).max(80),
  note: z.string().max(NOTE_MAX),
  level,
  cost: z.number().int().min(0).max(ITEM_SPELL_COST_MAX),
  at: level.optional(),
  upTo: level.optional(),
  dc: z.number().int().min(1).max(40).optional(),
  attack: z.union([z.literal('own'), z.number().int().min(-10).max(30)]).optional(),
  roll: z.string().trim().max(200),
  scale: z.string().trim().min(1).max(50).optional(),
  save: z
    .object({ ability: z.enum(SAVE_ABILITIES), half: z.boolean() })
    .extend(saveEffectShape())
    .optional(),
  damageType: damageTypeSchema.optional(),
  concentration: z.boolean().optional(),
});
export const itemSpellsSchema = z.array(itemSpellSchema).max(ITEM_SPELLS_MAX);

/** Kurzinfo eines Zaubers auf die erlaubte Länge bringen. */
export const itemSpellNote = (meta: string): string => meta.slice(0, NOTE_MAX);
