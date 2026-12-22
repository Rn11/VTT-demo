import { z } from 'zod';
import {
  actionCostSchema,
  attackRangeSchema,
  attackRiderSchema,
  CONDITIONS,
  damageTypeSchema,
  SHEET_ITEMS_MAX,
  sheetItemSchema,
  spellSaveSchema,
} from '@vtt/shared';

/** Charakterbogen in Dateien (Abenteuer-ZIP und einzelner Charakter), ohne IDs und Besitzer. */
export const sheetSchema = z.object({
  name: z.string().max(120),
  templateId: z.string().max(40),
  values: z.record(z.string().max(60), z.union([z.string().max(5000), z.number(), z.boolean()])),
  custom: z.array(z.object({ label: z.string().max(120), value: z.string().max(5000) })).max(100),
  quickRolls: z
    .array(
      z.object({
        label: z.string().max(40),
        expression: z.string().max(200),
        save: spellSaveSchema.optional(),
        onHit: attackRiderSchema.optional(),
        damageType: damageTypeSchema.optional(),
        range: attackRangeSchema.optional(),
        cost: actionCostSchema.optional(),
      }),
    )
    .max(30)
    .default([]),
  items: z.array(sheetItemSchema).max(SHEET_ITEMS_MAX).default([]),
  conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length).default([]),
});
