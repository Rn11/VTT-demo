import {
  normalizeAngle,
  turnPoint,
  turnedCorners,
  unionBounds,
  pointBounds,
  withTop,
} from '@vtt/shared';
import type { PrefabData } from './prefabData';

type SavedDrawing = PrefabData['drawings'][number];

/** Baustein im Uhrzeigersinn um die Setzstelle drehen. Figuren und Texte bleiben aufrecht. */
export function turnPrefab(data: PrefabData, deg: number): PrefabData {
  if (deg === 0) return data;
  const line = (list: readonly number[]): number[] =>
    list.flatMap((x, i) => {
      if (i % 2 === 1) return [];
      const p = turnPoint({ x, y: list[i + 1]! }, deg);
      return [p.x, p.y];
    });
  const at = <T extends { x: number; y: number }>(o: T): T => ({ ...o, ...turnPoint(o, deg) });
  const segment = (x1: number, y1: number, x2: number, y2: number) =>
    line([x1, y1, x2, y2]) as [number, number, number, number];
  /** Rechtecke stehen als zwei Ecken da: Schräg gedreht wird daraus ein Linienzug. */
  const drawing = (d: SavedDrawing): SavedDrawing => {
    const [x0, y0, x1, y1] = d.points;
    if (d.kind !== 'rect' || deg % 90 === 0 || y1 === undefined)
      return { ...d, points: line(d.points) };
    return { ...d, kind: 'free', points: line([x0!, y0!, x1!, y0!, x1!, y1, x0!, y1, x0!, y0!]) };
  };
  const box = unionBounds(turnedCorners(data.box, deg).map((p) => pointBounds([p.x, p.y])));
  return {
    ...data,
    box: { x: box.left, y: box.top, w: box.right - box.left, h: box.bottom - box.top },
    tokens: data.tokens.map(at),
    drawings: data.drawings.map(drawing),
    regions: data.regions.map((r) => ({ ...r, points: line(r.points) })),
    props: data.props.map((p) => ({ ...at(p), angle: normalizeAngle(p.angle + deg) })),
    lights: data.lights.map(at),
    walls: data.walls.map(([x1, y1, x2, y2, top]) => withTop(segment(x1, y1, x2, y2), top)),
    doors: data.doors.map((d) => {
      const [x1, y1, x2, y2] = segment(d.x1, d.y1, d.x2, d.y2);
      return { ...d, x1, y1, x2, y2 };
    }),
    pins: data.pins.map(at),
    loot: data.loot.map(at),
  };
}
