import { z } from 'zod';
import { CHARACTER_LEVEL_MAX } from './upcast';
import { levelChoiceShape } from './levelup';

export const START_HP_MODES = ['average', 'roll'] as const;
export type StartHpMode = (typeof START_HP_MODES)[number];

export const levelChoiceSchema = z.object(levelChoiceShape);
/** Entscheidungen einer Stufe über 1 (ohne TP). */
export type LevelChoice = z.infer<typeof levelChoiceSchema>;

/** Höher einsteigen (D&D 5e): je Stufe über 1 ein Eintrag, in Reihenfolge. */
export const startLevelShape = {
  levels: z
    .array(levelChoiceSchema)
    .max(CHARACTER_LEVEL_MAX - 1)
    .optional(),
  /** TP der höheren Stufen: Durchschnitt (Vorgabe) oder gewürfelt. */
  levelHp: z.enum(START_HP_MODES).optional(),
};
