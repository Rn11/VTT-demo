import { z } from 'zod';
import { handShape } from './hand-schema';
import { fieldNumber } from './sheets';
import type { Combatant } from './combat';
import type { Character } from './types';

/**
 * Manöver in Call of Cthulhu und Delta Green: Umwerfen, Entwaffnen, Festhalten und Losreißen als
 * vergleichende Nahkampfprobe. Dazu die Folgen von Zielen und In-Deckung-Werfen am Kampfeintrag.
 */

export const PERCENT_MANEUVERS = ['prone', 'disarm', 'hold', 'escape'] as const;
export type PercentManeuver = (typeof PERCENT_MANEUVERS)[number];

export const percentManeuverMessage = z.object({
  type: z.literal('percent.maneuver'),
  maneuver: z.enum(PERCENT_MANEUVERS),
  /** Fehlt nur beim Losreißen. */
  targetId: z.string().min(1).max(64).optional(),
  ...handShape,
});

/** Statur (Call of Cthulhu) aus Stärke + Größe; ohne Werte Durchschnitt. */
export function cocBuild(c: Pick<Character, 'values'> | null | undefined): number {
  const str = fieldNumber(c?.values['str']);
  const siz = fieldNumber(c?.values['siz']);
  if (str === null || siz === null) return 0;
  const sum = str + siz;
  if (sum <= 64) return -2;
  if (sum <= 84) return -1;
  if (sum <= 124) return 0;
  if (sum <= 164) return 1;
  return 2 + Math.max(0, Math.ceil((sum - 204) / 80));
}

const BUILD_IMPOSSIBLE = 3;
/** Strafwürfel gegen kräftigere Ziele; null = aussichtslos. */
export function buildPenalty(own: number, target: number): number | null {
  const diff = Math.max(0, target - own);
  return diff >= BUILD_IMPOSSIBLE ? null : diff;
}

/** Zielen endet: geschossen, bewegt, verletzt oder gewehrt. */
export function loseAim(c: Combatant): Combatant {
  if (!c.aim) return c;
  const { aim: _a, ...rest } = c;
  return rest;
}

/**
 * Neuer eigener Zug: Zielen aus dem letzten Zug wirkt jetzt (und verfällt danach); wer sich in
 * Deckung geworfen hat, greift in diesem Zug nicht an.
 */
export function percentTurn(c: Combatant): Combatant {
  const { aim, dive, dove: _d, ...rest } = c;
  return {
    ...rest,
    ...(aim === 'set' ? { aim: 'ready' as const } : {}),
    ...(dive ? { dove: true } : {}),
  };
}
