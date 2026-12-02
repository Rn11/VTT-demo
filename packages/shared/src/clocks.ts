import { z } from 'zod';

/** Fortschrittsuhr (Segment-Uhr bzw. Countdown), z. B. „Wachen schlagen Alarm“ mit 6 Feldern. */
export interface Clock {
  id: string;
  name: string;
  segments: number;
  filled: number;
  /** Für Spieler sichtbar? Sonst nur Spielleitung. */
  visible: boolean;
  /** Dürfen Spieler Felder füllen/leeren? */
  playersCanEdit: boolean;
  createdAt: number;
}

export const CLOCK_MIN_SEGMENTS = 2;
export const CLOCK_MAX_SEGMENTS = 12;
export const MAX_CLOCKS = 30;

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(80);
const segments = z.number().int().min(CLOCK_MIN_SEGMENTS).max(CLOCK_MAX_SEGMENTS);

export const clockMessages = [
  z.object({
    type: z.literal('clock.create'),
    name,
    segments,
    visible: z.boolean(),
    playersCanEdit: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('clock.update'),
    id,
    name: name.optional(),
    segments: segments.optional(),
    visible: z.boolean().optional(),
    playersCanEdit: z.boolean().optional(),
  }),
  /** Felder füllen (+) oder leeren (−); Spieler nur bei `playersCanEdit`. */
  z.object({ type: z.literal('clock.tick'), id, delta: z.number().int().min(-12).max(12) }),
  z.object({ type: z.literal('clock.delete'), id }),
] as const;

/** Füllstand innerhalb 0…segments halten. */
export function clampFilled(filled: number, segmentCount: number): number {
  return Math.max(0, Math.min(segmentCount, Math.trunc(filled)));
}
