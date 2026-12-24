import { distanceToSegment, inSightPiece, sightPiece, type SightPiece, type Wall } from './walls';

/**
 * Wolken ziehen um Ecken: Jeder Punkt gehört dazu, dessen kürzester Weg um die Wände herum nicht
 * länger ist als die Reichweite. Gerechnet wird von Ecke zu Ecke; jede Ecke breitet den Rest der
 * Reichweite weiter aus. Das Ergebnis sind sich überlappende Teilflächen, die erste ab dem Ursprung.
 */

type Point = { x: number; y: number };

/** Wandenden näher beieinander (Anteil eines Felds) gelten als geschlossene Ecke. */
const JOINT = 0.06;
/** So weit neben der Ecke (Anteil eines Felds) geht es weiter, damit keine Wand den Weg berührt. */
const CORNER_GAP = 0.1;
/** Kürzere Reste (Anteil eines Felds) lohnen keine weitere Ecke. */
const MIN_REST = 0.1;
const MAX_CORNERS = 32;

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Abstand zur Wand höchstens `max`? Weit entfernte scheiden ohne Rechnung aus: Es sind sehr viele. */
function nearWall(p: Point, w: Wall, max: number): boolean {
  if (p.x < Math.min(w[0], w[2]) - max || p.x > Math.max(w[0], w[2]) + max) return false;
  if (p.y < Math.min(w[1], w[3]) - max || p.y > Math.max(w[1], w[3]) + max) return false;
  return distanceToSegment(p.x, p.y, w) <= max;
}

/** Richtungen (Winkel), in die von diesem Punkt aus Wände abgehen. */
function wallAngles(p: Point, walls: readonly Wall[], joint: number): number[] {
  return walls
    .filter((w) => nearWall(p, w, joint))
    .flatMap((w) => [
      { x: w[0], y: w[1] },
      { x: w[2], y: w[3] },
    ])
    .filter((end) => dist(p, end) > joint)
    .map((end) => Math.atan2(end.y - p.y, end.x - p.x))
    .sort((a, b) => a - b);
}

/** Mitte der Öffnung von mehr als 180°, um die ein Weg biegen kann; null = nirgends. */
function openSide(angles: readonly number[]): number | null {
  const EPS = 0.02;
  for (const [i, a] of angles.entries()) {
    const next = angles[i + 1] ?? angles[0]! + 2 * Math.PI;
    if (next - a > Math.PI + EPS) return (a + next) / 2;
  }
  return null;
}

/** Ecke, um die ein Weg biegen kann: Punkt knapp daneben und die Richtungen ihrer Wände. */
interface Corner {
  at: Point;
  angles: readonly number[];
}

/** Ab hier (Sinus) liegt eine Wand deutlich links oder rechts des Wegs. */
const SIDE_MIN = 0.1;

/** Biegt der Weg von `from` an dieser Ecke wirklich ab? Zeigt sie auf ihn zu, liegt nichts im Schatten. */
function bendsAt(from: Point, c: Corner): boolean {
  const way = Math.atan2(c.at.y - from.y, c.at.x - from.x);
  const sides = c.angles.map((a) => Math.sin(a - way));
  return !(sides.some((s) => s > SIDE_MIN) && sides.some((s) => s < -SIDE_MIN));
}

/** Kleine Lücken zwischen Wandenden schließen: Ungenau gezeichnete Räume bleiben dicht. */
function sealed(walls: readonly Wall[], joint: number): Wall[] {
  const bridges = walls.flatMap((w) =>
    [
      { x: w[0], y: w[1] },
      { x: w[2], y: w[3] },
    ].flatMap((p) =>
      walls.flatMap((o): Wall[] => {
        if (o === w || !nearWall(p, o, joint) || distanceToSegment(p.x, p.y, o) <= 0) return [];
        const q = nearestOn(p, o);
        return [[p.x, p.y, q.x, q.y]];
      }),
    ),
  );
  return [...walls, ...bridges];
}

function nearestOn(p: Point, [x1, y1, x2, y2]: Wall): Point {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const len2 = dx * dx + dy * dy;
  const k = len2 ? Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / len2)) : 0;
  return { x: x1 + dx * k, y: y1 + dy * k };
}

/** Ecken und freie Wandenden, um die eine Wolke ziehen kann. */
function cornersOf(walls: readonly Wall[], gridSize: number): Corner[] {
  const joint = JOINT * gridSize;
  const seen: Point[] = [];
  return walls
    .flatMap((w) => [
      { x: w[0], y: w[1] },
      { x: w[2], y: w[3] },
    ])
    .flatMap((p) => {
      if (seen.some((s) => dist(s, p) < 1)) return [];
      seen.push(p);
      const angles = wallAngles(p, walls, joint);
      const side = openSide(angles);
      if (side === null) return [];
      const gap = CORNER_GAP * gridSize;
      return [{ at: { x: p.x + Math.cos(side) * gap, y: p.y + Math.sin(side) * gap }, angles }];
    });
}

/** Teilflächen einer Wolke ab `from`; `slack` weitet nur die erste (ihr Umriss begrenzt sie). */
export function spreadPieces(
  from: Point,
  reach: number,
  slack: number,
  open: readonly Wall[],
  gridSize: number,
): SightPiece[] {
  const walls = sealed(open, JOINT * gridSize);
  const pieces = [sightPiece(from, reach * slack, walls)];
  /** Rest der Reichweite je erreichter Ecke; die mit dem größten Rest ist endgültig. */
  let corners = cornersOf(open, gridSize).map((c) => ({ ...c, rest: 0 }));
  let source = { at: from, rest: reach };
  while (pieces.length <= MAX_CORNERS) {
    const { at, rest } = source;
    const seen = pieces.at(-1)!;
    corners = corners.map((c) => {
      const left = rest - dist(at, c.at);
      if (left <= c.rest || !bendsAt(at, c)) return c;
      if (!inSightPiece(seen, c.at.x, c.at.y)) return c;
      return { ...c, rest: left };
    });
    const best = corners.reduce<(typeof corners)[number] | null>(
      (top, c) => (c.rest > (top?.rest ?? MIN_REST * gridSize) ? c : top),
      null,
    );
    if (!best) break;
    corners = corners.filter((c) => c !== best);
    pieces.push(sightPiece(best.at, best.rest, walls));
    source = best;
  }
  return pieces;
}

/** Feinheit der Umrisslinie: Prüfpunkte je Halbmesser und Halbierungen je Randpunkt. */
const TRACE_STEPS = 40;
const TRACE_HALVINGS = 6;

/**
 * Umrisslinien [x, y, …] einer beliebigen Fläche im Umkreis `c`: außen im Uhrzeigersinn, Löcher
 * (umströmte Pfeiler) dagegen. Abgetastet, weil sich die Teilflächen einer Wolke überlappen.
 */
export function traceOutlines(
  c: Point & { r: number },
  minStep: number,
  inside: (p: Point) => boolean,
): number[][] {
  const step = Math.max(minStep, c.r / TRACE_STEPS);
  const half = Math.ceil(c.r / step) + 1;
  const width = 2 * half + 1;
  const at = (i: number, j: number): Point => ({
    x: c.x + (i - half) * step,
    y: c.y + (j - half) * step,
  });
  const mask = Array.from(
    { length: width * width },
    (_, k) =>
      dist(at(k % width, Math.floor(k / width)), c) <= c.r + 1 &&
      inside(at(k % width, Math.floor(k / width))),
  );
  const filled = (i: number, j: number): boolean => mask[j * width + i] ?? false;

  /** Randpunkt zwischen einem Punkt innen und einem außen. */
  const border = (inner: Point, outer: Point): Point => {
    let [a, b] = [inner, outer];
    for (let n = 0; n < TRACE_HALVINGS; n++) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (inside(mid)) a = mid;
      else b = mid;
    }
    return a;
  };

  // Je Kästchen: Wo der Rand im Uhrzeigersinn nach außen führt, beginnt ein Stück, das bei der
  // nächsten Rückkehr endet. Dieselbe Kante ist im Nachbarkästchen der Anfang des nächsten Stücks.
  const next = new Map<number, number>();
  const spots = new Map<number, Point>();
  for (let j = 0; j + 1 < width; j++)
    for (let i = 0; i + 1 < width; i++) {
      const corners = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ] as const;
      const on = corners.map(([x, y]) => filled(x, y));
      if (on.every((v) => v === on[0])) continue;
      const own = j * width + i;
      const edges = [2 * own, 2 * (own + 1) + 1, 2 * (own + width), 2 * own + 1];
      for (let e = 0; e < 4; e++) {
        if (!on[e] || on[(e + 1) % 4]) continue;
        const [a, b] = [corners[e]!, corners[(e + 1) % 4]!];
        spots.set(edges[e]!, border(at(...a), at(...b)));
        let back = (e + 1) % 4;
        while (on[back] || !on[(back + 1) % 4]) back = (back + 1) % 4;
        next.set(edges[e]!, edges[back]!);
      }
    }

  const loops: number[][] = [];
  while (next.size) {
    const start = next.keys().next().value!;
    const loop: number[] = [];
    for (let edge: number | undefined = start; edge !== undefined;) {
      const p = spots.get(edge);
      if (p) loop.push(p.x, p.y);
      const to: number | undefined = next.get(edge);
      next.delete(edge);
      edge = to;
    }
    if (loop.length >= 6) loops.push(loop);
  }
  return loops;
}

/** Vorzeichenbehaftete Fläche: Löcher aus `traceOutlines` sind negativ. */
export function signedArea(poly: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i += 2) {
    const k = (i + 2) % poly.length;
    sum += poly[i]! * poly[k + 1]! - poly[k]! * poly[i + 1]!;
  }
  return sum / 2;
}
