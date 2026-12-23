import { z } from 'zod';

/** Was Hebel (levers.ts) und Druckplatten (regions.ts) umschalten: Dinge derselben Szene. */
export const LEVER_KINDS = ['door', 'light', 'region'] as const;
export type LeverKind = (typeof LEVER_KINDS)[number];

export interface LeverTarget {
  kind: LeverKind;
  id: string;
}

/** Höchstzahl Dinge an einem Hebel. */
export const LEVER_MAX = 12;

export const leverSchema = z
  .array(
    z.object({
      kind: z.enum(LEVER_KINDS),
      id: z.string().min(1).max(64),
    }),
  )
  .max(LEVER_MAX);
