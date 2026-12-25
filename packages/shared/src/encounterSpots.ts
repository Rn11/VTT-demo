import { cellAt, cellCenter, cellKey, cellSpec, cellSteps, cellsAround, type Cell } from './cells';
import type { Rng } from './dice';
import { allowedLanding } from './fall';
import { snapToGrid } from './grid';
import type { Scene } from './types';
import { crossesWall, movementWalls } from './walls';

/**
 * Plätze für eine ausgewürfelte Begegnung: beieinander, ein paar Felder von der Gruppe entfernt und
 * nicht hinter Wänden oder geschlossenen Türen.
 */

type Point = { x: number; y: number };
type Placed = Point & { size: number };

export type SpotScene = Pick<
  Scene,
  | 'gridSize'
  | 'gridType'
  | 'gridVisible'
  | 'gridOffsetX'
  | 'gridOffsetY'
  | 'mapWidth'
  | 'mapHeight'
  | 'walls'
  | 'doors'
  | 'regions'
>;

/** So weit (in Feldern) von der Gruppe entfernt taucht die Begegnung auf: 9 m. */
export const AMBUSH_CELLS = 6;
/** Mindestens so weit bleibt jede Figur von der Gruppe weg, solange Platz ist. */
const KEEP_AWAY = 2;
/** So weit wird um die Gruppe gesucht. */
const SEARCH_CELLS = 14;
/** Rundung beim Vergleich zweier Figuren. */
const TOLERANCE = 0.95;

const inMap = (s: SpotScene, p: Point): boolean =>
  p.x >= 0 && p.y >= 0 && p.x <= s.mapWidth && p.y <= s.mapHeight;

/** Felder, die man von `start` aus zu Fuß erreicht, mit der Zahl der Schritte. */
function reach(scene: SpotScene, start: readonly Cell[]): Map<string, { cell: Cell; n: number }> {
  const spec = cellSpec(scene);
  const walls = movementWalls(scene.walls, scene.doors);
  const allowed = allowedLanding(scene, (p) => inMap(scene, p));
  const found = new Map(start.map((cell) => [cellKey(cell), { cell, n: 0 }]));
  let edge = [...found.values()];
  for (let n = 1; n <= SEARCH_CELLS && edge.length > 0; n++) {
    const next: typeof edge = [];
    for (const { cell } of edge) {
      const from = cellCenter(cell, spec);
      for (const c of cellsAround(cell, 1, spec.type)) {
        const key = cellKey(c);
        const to = cellCenter(c, spec);
        if (found.has(key) || !allowed(to)) continue;
        if (crossesWall(from.x, from.y, to.x, to.y, walls)) continue;
        const step = { cell: c, n };
        found.set(key, step);
        next.push(step);
      }
    }
    edge = next;
  }
  return found;
}

/** Felder unter einer Figur dieser Größe. */
function footprint(scene: SpotScene, at: Point, size: number): Cell[] {
  const spec = cellSpec(scene);
  if (size <= 1) return [cellAt(at, spec)];
  if (spec.type === 'hex') return cellsAround(cellAt(at, spec), Math.floor(size / 2), 'hex');
  const first = (v: number) => v - ((size - 1) / 2) * spec.size;
  const steps = Array.from({ length: Math.round(size) }, (_, i) => i * spec.size);
  return steps.flatMap((dx) =>
    steps.map((dy) => cellAt({ x: first(at.x) + dx, y: first(at.y) + dy }, spec)),
  );
}

/**
 * Platz je Figur (`sizes` in Feldern) nahe der Gruppe `party`; ohne Gruppe um `center`. `others` =
 * wer sonst auf der Szene steht.
 */
export function encounterSpots(
  scene: SpotScene,
  sizes: readonly number[],
  { party, others, center }: { party: readonly Placed[]; others: readonly Placed[]; center: Point },
  rng: Rng,
): Point[] {
  const spec = cellSpec(scene);
  const start = (party.length ? party : [center]).map((p) => cellAt(p, spec));
  const field = reach(scene, start);
  const cells = [...field.values()];
  // Ohne Gruppe steht die Begegnung selbst in der Mitte.
  const target = party.length ? AMBUSH_CELLS : 0;
  const off = Math.min(...cells.map((c) => Math.abs(c.n - target)));
  const anchors = cells.filter((c) => Math.abs(c.n - target) === off);
  const anchor = anchors[rng(anchors.length) - 1]!.cell;
  const middle = cellCenter(anchor, spec);

  const near = (list: readonly Cell[]): Point[] =>
    list
      .map((cell) => ({ cell, p: cellCenter(cell, spec) }))
      .map(({ cell, p }) => ({
        p,
        steps: cellSteps(anchor, cell, spec.type),
        far: Math.hypot(p.x - middle.x, p.y - middle.y),
      }))
      .sort((a, b) => a.steps - b.steps || a.far - b.far)
      .map(({ p }) => p);
  const walkable = near(cells.map((c) => c.cell));
  // Der Raum ist zu klein: Der Rest wartet nebenan.
  const anywhere = near(cellsAround(anchor, SEARCH_CELLS, spec.type)).filter(
    allowedLanding(scene, (p) => inMap(scene, p)),
  );

  const placed: Placed[] = [];
  const apart = (p: Point, size: number, list: readonly Placed[], gap: number) =>
    list.every(
      (o) =>
        Math.max(Math.abs(o.x - p.x), Math.abs(o.y - p.y)) >=
        ((o.size + size) / 2 + gap) * scene.gridSize * TOLERANCE,
    );
  const fits = (p: Point, size: number) =>
    footprint(scene, p, size).every((c) => field.has(cellKey(c)));

  return sizes.map((size) => {
    const free = (p: Point) => inMap(scene, p) && apart(p, size, [...others, ...placed], 0);
    const snapped = (list: readonly Point[]) => list.map((p) => snapToGrid(p, size, scene));
    const inside = snapped(walkable);
    const spot =
      inside.find((p) => free(p) && fits(p, size) && apart(p, size, party, KEEP_AWAY - 1)) ??
      inside.find((p) => free(p) && fits(p, size) && apart(p, size, party, 0)) ??
      snapped(anywhere).find((p) => free(p) && apart(p, size, party, 0)) ??
      snapToGrid(middle, size, scene);
    placed.push({ ...spot, size });
    return spot;
  });
}
