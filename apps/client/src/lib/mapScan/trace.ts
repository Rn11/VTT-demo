import type { Mask } from './mask';

export type Point = { x: number; y: number };
/** Linienzug zwischen zwei Knoten; bei geschlossenen Umrissen sind Anfang und Ende gleich. */
export interface Chain {
  points: Point[];
  pixels: number[];
  /** Knoten am Anfang und Ende (null = geschlossener Umriss ohne Knoten). */
  ends: [number, number] | null;
}

interface Traced {
  chains: Chain[];
  /** Wie viele Linien an jedem Knoten hängen. */
  degree: number[];
}

/** Nachbarn eines Linienpixels; schräg nur, wenn kein gerader Weg dorthin führt. */
function links({ w, h, on }: Mask, i: number): number[] {
  const x = i % w;
  const y = (i / w) | 0;
  const set = (dx: number, dy: number) =>
    x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && on[i + dy * w + dx] === 1;
  const out: number[] = [];
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const)
    if (set(dx, dy)) out.push(i + dy * w + dx);
  for (const [dx, dy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const)
    if (set(dx, dy) && !set(dx, 0) && !set(0, dy)) out.push(i + dy * w + dx);
  return out;
}

/** Ein Pixel breite Linien in Linienzüge zwischen Enden und Kreuzungen zerlegen. */
export function trace(lines: Mask): Traced {
  const { w, on } = lines;
  const next = new Map<number, number[]>();
  for (let i = 0; i < on.length; i++) if (on[i]) next.set(i, links(lines, i));
  const at = (i: number): Point => ({ x: (i % w) + 0.5, y: ((i / w) | 0) + 0.5 });

  // Nebeneinander liegende Kreuzungspixel bilden zusammen einen Knoten.
  const node = new Map<number, number>();
  const centers: Point[] = [];
  for (const [start, list] of next) {
    if (list.length === 2 || node.has(start)) continue;
    const id = centers.length;
    const members = [start];
    node.set(start, id);
    if (list.length > 2) {
      for (const i of members) {
        for (const j of next.get(i)!) {
          if (node.has(j) || next.get(j)!.length <= 2) continue;
          node.set(j, id);
          members.push(j);
        }
      }
    }
    const sum = members.map(at).reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }));
    centers.push({ x: sum.x / members.length, y: sum.y / members.length });
  }

  const chains: Chain[] = [];
  const degree = centers.map(() => 0);
  const used = new Set<number>();
  for (const [start, id] of node) {
    for (const first of next.get(start)!) {
      if (used.has(first)) continue;
      const direct = node.get(first);
      // Zwei Knoten direkt nebeneinander: nur einmal verbinden.
      if (direct !== undefined && (direct === id || direct < id)) continue;
      const pixels: number[] = [];
      let prev = start;
      let cur = first;
      while (!node.has(cur)) {
        pixels.push(cur);
        used.add(cur);
        const onward = next.get(cur)!.find((j) => j !== prev && !used.has(j) && !isBack(j, cur));
        if (onward === undefined) break;
        prev = cur;
        cur = onward;
      }
      const end = node.get(cur);
      if (end === undefined) continue;
      degree[id]!++;
      degree[end]!++;
      chains.push({
        points: [centers[id]!, ...pixels.map(at), centers[end]!],
        pixels,
        ends: [id, end],
      });
    }
  }
  /** Gleich wieder zum Startknoten zurück zählt nicht als Weg (außer als letzter Ausweg). */
  function isBack(j: number, cur: number): boolean {
    return node.has(j) && next.get(cur)!.some((k) => k !== j && !used.has(k) && !node.has(k));
  }

  for (const start of next.keys()) {
    if (node.has(start) || used.has(start)) continue;
    const pixels: number[] = [];
    let cur: number | undefined = start;
    while (cur !== undefined) {
      pixels.push(cur);
      used.add(cur);
      cur = next.get(cur)!.find((j) => !used.has(j) && !node.has(j));
    }
    if (pixels.length < 3) continue;
    chains.push({ points: [...pixels, start].map(at), pixels, ends: null });
  }
  return { chains, degree };
}

const pathLength = (p: Point[]): number =>
  p.reduce((s, b, i) => (i ? s + Math.hypot(b.x - p[i - 1]!.x, b.y - p[i - 1]!.y) : 0), 0);

/** Kurze Stummel (Ausfransungen an Ecken und Kreuzungen) abschneiden. */
export function withoutSpurs(lines: Mask, minLength: number, rounds = 2): Mask {
  let mask = lines;
  for (let r = 0; r < rounds; r++) {
    const { chains, degree } = trace(mask);
    const spurs = chains.filter(({ ends, points }) => {
      if (!ends || pathLength(points) >= minLength) return false;
      const [a, b] = [degree[ends[0]]!, degree[ends[1]]!];
      return (a === 1 && b > 1) || (b === 1 && a > 1);
    });
    if (!spurs.length) return mask;
    const on = mask.on.slice();
    for (const s of spurs) {
      for (const i of s.pixels) on[i] = 0;
      // Das lose Endpixel gehört keinem Zug an.
      const tip = degree[s.ends![0]] === 1 ? s.points[0]! : s.points.at(-1)!;
      on[Math.floor(tip.y) * mask.w + Math.floor(tip.x)] = 0;
    }
    mask = { ...mask, on };
  }
  return mask;
}

function offLine(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

/** Linienzug mit möglichst wenigen Ecken, höchstens `tolerance` neben dem Original. */
export function simplified(points: Point[], tolerance: number): Point[] {
  const first = points[0]!;
  const last = points.at(-1)!;
  const keep = new Set([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];
  // Geschlossen: am entferntesten Punkt teilen, sonst fehlt eine Grundlinie.
  if (first.x === last.x && first.y === last.y && points.length > 3) {
    const far = points.reduce(
      (best, p, i) => {
        const d = Math.hypot(p.x - first.x, p.y - first.y);
        return d > best.d ? { d, i } : best;
      },
      { d: 0, i: 1 },
    ).i;
    keep.add(far);
    stack.splice(0, 1, [0, far], [far, points.length - 1]);
  }
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = tolerance;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = offLine(points[i]!, points[a]!, points[b]!);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at < 0) continue;
    keep.add(at);
    stack.push([a, at], [at, b]);
  }
  return points.filter((_, i) => keep.has(i));
}
