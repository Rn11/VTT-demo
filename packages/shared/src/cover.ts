import { z } from 'zod';
import type { Footprint } from './advantage';
import { sightHeight, type Elevated } from './height';
import { crossesWall, wallsAbove, type Wall } from './walls';

/**
 * Deckung (D&D 5e): halb +2 RK, drei Viertel +5 RK, voll = nicht anvisierbar.
 * Aus Wänden: von der günstigsten Ecke des Angreifers Linien zu den vier Ecken des Ziels
 * ziehen (Raster-Variante des Spielleiterhandbuchs). 1–2 verdeckt = halb, 3 = drei Viertel,
 * 4 = voll (Mitte frei = drei Viertel).
 */
export const COVERS = ['none', 'half', 'threeQuarters', 'total'] as const;
export type Cover = (typeof COVERS)[number];

/** Manuell gewählte Deckung; `auto` = aus Wänden. */
export const COVER_CHOICES = ['auto', 'none', 'half', 'threeQuarters'] as const;
export type CoverChoice = (typeof COVER_CHOICES)[number];
export const coverChoiceSchema = z.enum(COVER_CHOICES);

/** RK-Bonus je Deckung. */
export const COVER_AC: Record<Exclude<Cover, 'total'>, number> = {
  none: 0,
  half: 2,
  threeQuarters: 5,
};

/** Ecken knapp innerhalb der Figur: Wände auf der Rasterlinie zählen nicht als „davor“. */
const INSET = 0.05;

function corners(f: Footprint, gridSize: number): [number, number][] {
  const h = (f.size * gridSize) / 2 - Math.max(1, INSET * gridSize);
  return [
    [f.x - h, f.y - h],
    [f.x + h, f.y - h],
    [f.x + h, f.y + h],
    [f.x - h, f.y + h],
  ];
}

/** Deckung des Ziels gegen den Angreifer aus Wänden (und geschlossenen Türen). */
export function wallCover(
  attacker: Footprint & Elevated,
  target: Footprint & Elevated,
  gridSize: number,
  allWalls: readonly Wall[],
): Cover {
  // Wer über eine niedrige Wand ragt, schießt darüber hinweg.
  const walls = wallsAbove(allWalls, sightHeight(attacker, target));
  if (!walls.length) return 'none';
  const to = corners(target, gridSize);
  let best = to.length;
  for (const [ax, ay] of corners(attacker, gridSize)) {
    const blocked = to.filter(([tx, ty]) => crossesWall(ax, ay, tx, ty, walls)).length;
    best = Math.min(best, blocked);
    if (best === 0) return 'none';
  }
  if (best <= 2) return 'half';
  if (best === 3) return 'threeQuarters';
  return crossesWall(attacker.x, attacker.y, target.x, target.y, walls) ? 'total' : 'threeQuarters';
}

/** Bessere Deckung zählt (z. B. mehrere Figuren desselben Bogens: die günstigste für den Angreifer). */
export function minCover(a: Cover, b: Cover): Cover {
  return COVERS.indexOf(a) <= COVERS.indexOf(b) ? a : b;
}
