import { z } from 'zod';
import {
  actionCostSchema,
  attackRangeSchema,
  attackRiderSchema,
  hitEffectSchema,
  percentAttackSchema,
  CONDITIONS,
  damageTypeSchema,
  DOOR_KINDS,
  doorDcSchema,
  DRAWING_KINDS,
  DRAWING_MAX_POINTS,
  FOG_ALL,
  HEIGHT_MAX,
  HEIGHT_MIN,
  LIGHT_MAX,
  lootSchema,
  parseDice,
  regionSchema,
  SHEET_ITEMS_MAX,
  sheetItemSchema,
  spellSaveSchema,
  STANCES,
  tokenBurnSchema,
  tokenLooksSchema,
  knowledgePatch,
  wallTopSchema,
} from '@vtt/shared';

/*
 * Figur, Bogen, Zeichnung, Region, Wand und Tür, wie sie im Export (exporter.ts) und in Bausteinen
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
  looks: tokenLooksSchema.optional(),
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

const exportQuickRoll = z.object({
  label: z.string().max(40),
  expression: z.string().max(200),
  save: spellSaveSchema.optional(),
  onHit: attackRiderSchema.optional(),
  hitEffect: hitEffectSchema.optional(),
  damageType: damageTypeSchema.optional(),
  range: attackRangeSchema.optional(),
  percent: percentAttackSchema.optional(),
  cost: actionCostSchema.optional(),
});

export const exportCharacter = z.object({
  name: z.string().max(120),
  templateId: z.string().max(40),
  values: z.record(z.string().max(60), z.union([z.string().max(5000), z.number(), z.boolean()])),
  custom: z.array(z.object({ label: z.string().max(120), value: z.string().max(5000) })).max(100),
  quickRolls: z.array(exportQuickRoll).max(30).default([]),
  items: z.array(sheetItemSchema).max(SHEET_ITEMS_MAX).default([]),
  conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length).default([]),
  /** Eigenes Porträt (ältere Exporte ohne). */
  portrait: idS.optional(),
});

/** Herkunft eines Monsterbogens: Eintrag und Stand beim Setzen (refresh.ts). */
export const exportOrigin = z.object({
  entryId: idS,
  lang: z.enum(['de', 'en']),
  guessed: z.literal(true).optional(),
  base: z.object({
    values: exportCharacter.shape.values,
    // Geratene Stände nennen je Zeile nur, was übereinstimmte.
    items: z.array(sheetItemSchema.partial()).max(SHEET_ITEMS_MAX),
    quickRolls: z.array(exportQuickRoll.partial()).max(30),
  }),
});

export const exportRegion = regionSchema
  .extend({ id: idS })
  .refine((r) => !r.trap?.damage || validDice(r.trap.damage));

/** Beute samt eingebauter Falle; deren Schaden muss würfelbar sein. */
export const exportLoot = lootSchema.refine((p) => !p.trap?.damage || validDice(p.trap.damage));

const wallCoord = z.number().min(-FOG_ALL).max(FOG_ALL);
export const exportWall = z.tuple([
  wallCoord,
  wallCoord,
  wallCoord,
  wallCoord,
  wallTopSchema.optional(),
]);

export const exportDoor = z.object({
  id: z.string().max(64).optional(),
  x1: wallCoord,
  y1: wallCoord,
  x2: wallCoord,
  y2: wallCoord,
  open: z.boolean(),
  kind: z.enum(DOOR_KINDS).optional(),
  locked: z.boolean().optional(),
  pickDc: doorDcSchema.optional(),
  forceDc: doorDcSchema.optional(),
  findDc: doorDcSchema.optional(),
  known: z.boolean().optional(),
  opens: z.boolean().optional(),
  broken: z.boolean().optional(),
  relock: z.boolean().optional(),
  top: wallTopSchema.optional(),
});
