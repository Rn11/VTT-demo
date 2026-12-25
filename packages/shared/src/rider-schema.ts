import { z } from 'zod';
import { damageTypeSchema } from './damage';
import { SAVE_ABILITIES, SAVE_CONDITIONS, SAVE_MAX_ROUNDS } from './save';

/** Zustand bei misslungener Rettung (Dauer in Runden, Wiederholung am Zugende, Ende bei Schaden oder Wachrütteln). */
export function saveEffectShape() {
  return {
    condition: z.enum(SAVE_CONDITIONS).optional(),
    rounds: z.number().int().min(1).max(SAVE_MAX_ROUNDS).optional(),
    repeat: z.boolean().optional(),
    fragile: z.boolean().optional(),
    shake: z.boolean().optional(),
    deepen: z.boolean().optional(),
  };
}

/** Zusatzwirkung eines Angriffs bei Treffer. */
export const attackRiderSchema = z
  .object({
    ability: z.enum(SAVE_ABILITIES),
    dc: z.number().int().min(1).max(40),
    half: z.boolean(),
    damage: z.string().trim().min(1).max(200).optional(),
    damageType: damageTypeSchema.optional(),
  })
  .extend(saveEffectShape());
