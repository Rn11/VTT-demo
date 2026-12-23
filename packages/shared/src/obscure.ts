import { placedAreas, circleAtHeight, type PlacedArea } from './areas';
import { inCircle, stepsNear } from './area-shapes';
import { heightOf, type Elevated } from './height';
import type { Scene } from './types';

/**
 * Undurchsichtige Zauberflächen (Nebelwolke, Feuerwand; `SpellArea.obscures`): Augen, Dunkelsicht und
 * Wahre Sicht sehen weder hinein noch hindurch, nur Blindsicht und Erschütterungssinn. Anders als
 * magische Dunkelheit löschen sie kein Licht. Verdeckte Flächen zählen nicht, sonst verrieten sie sich.
 */

type ObscureScene = Pick<Scene, 'id' | 'gridSize'> &
  Partial<Pick<Scene, 'areas' | 'walls' | 'doors'>>;
type Spot = Elevated & { x: number; y: number };

export const hasObscurers = (scene: Partial<Pick<Scene, 'areas'>>): boolean =>
  (scene.areas ?? []).some((a) => a.obscures && !a.hidden);

/** Sichtsperren der Szene, von Wänden begrenzt. */
export function obscurers(scene: ObscureScene): PlacedArea[] {
  if (!hasObscurers(scene)) return [];
  const areas = scene.areas!.filter((a) => a.obscures && !a.hidden);
  return placedAreas({ ...scene, areas }, []);
}

const covers = (p: PlacedArea, at: Spot, gridSize: number): boolean => {
  const c = circleAtHeight(p, at, gridSize);
  return !!c && inCircle(c, at);
};

/** Steht der Punkt in einer Sichtsperre? */
export const inObscurer = (list: readonly PlacedArea[], at: Spot, gridSize: number): boolean =>
  list.some((p) => covers(p, at, gridSize));

/** Trennt eine Sichtsperre zwei Punkte (einer steht darin, oder die Linie führt hindurch)? */
export function obscuredBetween(
  list: readonly PlacedArea[],
  a: Spot,
  b: Spot,
  gridSize: number,
): boolean {
  const mix = (from: number, to: number, k: number) => from + (to - from) * k;
  return list.some((p) =>
    stepsNear(p.circle, a, b, gridSize / 8).some((k) =>
      covers(
        p,
        {
          x: mix(a.x, b.x, k),
          y: mix(a.y, b.y, k),
          elevation: mix(heightOf(a), heightOf(b), k),
        },
        gridSize,
      ),
    ),
  );
}
