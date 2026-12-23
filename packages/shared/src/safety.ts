import { z } from 'zod';

/**
 * Sicherheitswerkzeuge: X-Karte (Spieler melden der SL ohne Namen, dass ihnen etwas zu weit geht)
 * und die Liste „Linien und Schleier“ (`adventures.boundaries`). Kein Weg darf verraten, von wem
 * eine Karte oder ein Eintrag stammt: nicht speichern, nicht verteilen, nicht protokollieren.
 */

export const BOUNDARIES_MAX = 50;
export const BOUNDARY_TEXT_MAX = 200;

/** Linie = kommt nicht vor; Schleier = passiert, wird aber nicht ausgespielt. */
export const BOUNDARY_KINDS = ['line', 'veil'] as const;
export type BoundaryKind = (typeof BOUNDARY_KINDS)[number];

const id = z.string().min(1).max(64);
const kind = z.enum(BOUNDARY_KINDS);
const text = z.string().trim().min(1).max(BOUNDARY_TEXT_MAX);

export const boundarySchema = z.object({ id, kind, text });
export type Boundary = z.infer<typeof boundarySchema>;

const safetyCardSchema = z.object({
  /** Zeitpunkt der letzten Meldung (ms). */
  at: z.number(),
  /** Sollte das Spiel dabei anhalten? */
  pause: z.boolean(),
});
/** Offene X-Karte, bis die SL sie wegräumt. Bewusst ohne Absender und ohne Anzahl. */
export type SafetyCard = z.infer<typeof safetyCardSchema>;

export const safetyMessages = [
  /** X-Karte zeigen (Spieler). */
  z.object({ type: z.literal('safety.card'), pause: z.boolean() }),
  /** X-Karte wegräumen (nur SL). */
  z.object({ type: z.literal('safety.clear') }),
  /** Eintrag ergänzen (alle), ändern und löschen (nur SL). */
  z.object({ type: z.literal('safety.add'), kind, text }),
  z.object({ type: z.literal('safety.set'), id, text }),
  z.object({ type: z.literal('safety.remove'), id }),
] as const;

/** Aktionen, deren Absender auch im Serverprotokoll nicht stehen darf. */
export function isAnonymous(msg: unknown): boolean {
  if (typeof msg !== 'object' || msg === null || !('type' in msg)) return false;
  return typeof msg.type === 'string' && msg.type.startsWith('safety.');
}

/** Gespeicherte Liste lesen; Unbrauchbares fällt weg. */
export function normalizeBoundaries(raw: unknown): Boundary[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((x) => {
      const r = boundarySchema.safeParse(x);
      return r.success ? [r.data] : [];
    })
    .slice(0, BOUNDARIES_MAX);
}

export const normalizeSafetyCard = (raw: unknown): SafetyCard | null =>
  safetyCardSchema.safeParse(raw).data ?? null;
