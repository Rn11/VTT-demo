import { z } from 'zod';

/**
 * Hausregeln (#250): eigene Einträge der SL in der Regelhilfe, für alle oder nur auf dem SL-Schirm.
 */
export interface HouseRule {
  id: string;
  title: string;
  /** Mit Formatierung, Verweisen und Bildern. */
  body: string;
  /** Lesen sie auch die Spieler? Sonst nur auf dem SL-Schirm. */
  shown: boolean;
}

export const MAX_HOUSE_RULES = 200;
export const HOUSE_RULE_TITLE_MAX = 120;
export const HOUSE_RULE_BODY_MAX = 20_000;

const id = z.string().min(1).max(64);
export const houseRuleFields = {
  title: z.string().trim().min(1).max(HOUSE_RULE_TITLE_MAX),
  body: z.string().max(HOUSE_RULE_BODY_MAX),
  shown: z.boolean(),
};

export const houseRuleMessages = [
  z.object({ type: z.literal('houseRule.create'), ...houseRuleFields }),
  z.object({
    type: z.literal('houseRule.update'),
    id,
    ...z.object(houseRuleFields).partial().shape,
  }),
  z.object({ type: z.literal('houseRule.delete'), id }),
] as const;
