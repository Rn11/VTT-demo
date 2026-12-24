import { z } from 'zod';
import type { Player } from './types';

/**
 * Vertretung (#209): Fehlt jemand, spielt ein Mitspieler oder die SL seine Charaktere und Figuren mit.
 * Der Platz bleibt beim Besitzer: `ownerPlayerId` ändert sich nie, der Vertreter handelt nur daneben.
 * `players.absence`: fehlt = ist da, `out` = heute nicht dabei, `gm` = die SL spielt mit, sonst die
 * Spieler-ID des Vertreters (IDs sind länger, keine Verwechslung).
 */
export const ABSENT = 'out';
export const GM_STANDS_IN = 'gm';

export const standInMessages = [
  /** SL: alles; Spieler nur beenden: der Besitzer mit `null`, sein Vertreter mit `out`. */
  z.object({
    type: z.literal('player.absence'),
    id: z.string().min(1).max(64),
    absence: z.string().min(1).max(64).nullable(),
  }),
] as const;

type Seat = Pick<Player, 'id' | 'absence'>;

/** Spieler-ID des Vertreters (null = niemand oder die SL). */
export const standInOf = (p: Pick<Player, 'absence'> | null | undefined): string | null =>
  p?.absence && p.absence !== ABSENT && p.absence !== GM_STANDS_IN ? p.absence : null;

/** Für wen dieser Spieler gerade mitspielt (IDs der Besitzer). */
export const standsFor = (players: Iterable<Seat>, playerId: string): string[] =>
  [...players].filter((p) => p.id !== playerId && standInOf(p) === playerId).map((p) => p.id);

/** Besitzer, deren Charaktere heute niemand spielt: Aufrufe an die ganze Gruppe übergehen sie. */
export const absentOwners = (players: Iterable<Seat>): ReadonlySet<string> =>
  new Set([...players].filter((p) => p.absence === ABSENT).map((p) => p.id));
