import { z } from 'zod';
import {
  actionCostSchema,
  attackRangeSchema,
  attackRiderSchema,
  percentAttackSchema,
  CONDITIONS,
  damageTypeSchema,
  DRAWING_KINDS,
  DRAWING_MAX_POINTS,
  HEIGHT_MAX,
  HEIGHT_MIN,
  LIGHT_MAX,
  parseDice,
  regionSchema,
  SHEET_ITEMS_MAX,
  sheetItemSchema,
  spellSaveSchema,
  STANCES,
  tokenBurnSchema,
  knowledgePatch,
} from '@vtt/shared';

/*
 * Figur, Bogen, Zeichnung und Region, wie sie im Export (exporter.ts) und in Bausteinen
 * (prefabData.ts) stehen: ohne Spieler, Szene und laufende Zauber.
 */

const idS = z.string().min(1).max(64);

/** Würfelausdruck gültig (Fallenschaden aus Importdateien)? */
function validDice(expr: string): boolean {
  try {
    parseDice(expr);
    return true;
  } catch {
    return false;
  }
}

export const exportToken = z.object({
  name: z.string().max(120),
  assetId: idS.nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  x: z.number().finite(),
  y: z.number().finite(),
  stance: z.enum(STANCES).optional(),
  size: z.number().min(0.25).max(20),
  elevation: z.number().min(HEIGHT_MIN).max(HEIGHT_MAX).optional(),
  hidden: z.boolean(),
  hp: z.number().int().nullable().optional(),
  hpMax: z.number().int().nullable().optional(),
  hpTemp: z.number().int().min(0).nullable().optional(),
  hpVisible: z.boolean().optional(),
  knowledge: knowledgePatch.optional(),
  conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length).optional(),
  locked: z.boolean().optional(),
  rideable: z.boolean().optional(),
  light: z.number().min(0).max(LIGHT_MAX).optional(),
  burn: tokenBurnSchema.optional(),
  darkvision: z.number().min(0).max(LIGHT_MAX).optional(),
  blindsight: z.number().min(0).max(LIGHT_MAX).optional(),
  tremorsense: z.number().min(0).max(LIGHT_MAX).optional(),
  truesight: z.number().min(0).max(LIGHT_MAX).optional(),
});

export const exportDrawing = z.object({
  kind: z.enum(DRAWING_KINDS),
  points: z.array(z.number().finite().min(-100_000).max(100_000)).max(DRAWING_MAX_POINTS * 2),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  width: z.number().min(1).max(40),
  text: z.string().max(200),
  gmOnly: z.boolean(),
});

export const exportCharacter = z.object({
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
        percent: percentAttackSchema.optional(),
        cost: actionCostSchema.optional(),
      }),
    )
    .max(30)
    .default([]),
  items: z.array(sheetItemSchema).max(SHEET_ITEMS_MAX).default([]),
  conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length).default([]),
  /** Eigenes Porträt (ältere Exporte ohne). */
  portrait: idS.optional(),
});

export const exportRegion = regionSchema
  .extend({ id: idS })
  .refine((r) => !r.trap?.damage || validDice(r.trap.damage));
