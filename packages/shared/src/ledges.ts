import { heightOf, type Elevated } from './height';
import { inRegion, isActive, type Region } from './regions';
import type { Scene } from './types';

/**
 * Erhöhungen (Mauer, Balkon, Dach): Regionen mit Oberseite. Wer auf dieser Höhe darin steht, steht
 * darauf; wer die Fläche ohne zu fliegen verlässt, stürzt auf das, was darunter liegt. Wer unten
 * steht, geht unter dem Balkon hindurch.
 */

/** So genau (Felder) muss die Höhe der Figur zur Oberseite passen. */
const TOP_TOLERANCE = 0.5;

type Point = { x: number; y: number };
type Stage = Pick<Scene, 'regions'>;

const ledgesAt = (scene: Stage, p: Point): Region[] =>
  (scene.regions ?? []).filter(
    (r) => r.effect === 'ledge' && r.top !== undefined && isActive(r) && inRegion(r, p.x, p.y),
  );

/** Steht eine Figur mit dieser Höhe hier auf einer Erhöhung? */
export const standsOnLedge = (scene: Stage, p: Point, t: Elevated): boolean =>
  ledgesAt(scene, p).some((r) => Math.abs(r.top! - heightOf(t)) < TOP_TOLERANCE);

/** Höhe (Felder), auf der man hier von `height` aus landet: höchste Erhöhung darunter, sonst Boden. */
export const groundBelow = (scene: Stage, p: Point, height: number): number =>
  Math.max(
    0,
    ...ledgesAt(scene, p)
      .map((r) => r.top!)
      .filter((top) => top < height + TOP_TOLERANCE),
  );
