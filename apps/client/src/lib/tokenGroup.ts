import { crossesWall, heightOf, type Token, type Wall } from '@vtt/shared';

/** Reine Rechnungen für Rahmenauswahl und Gruppenbewegung. */

export interface Point {
  x: number;
  y: number;
}

/** Mitgezogene Figur mit festem Abstand zur gegriffenen. */
export interface GroupMember {
  id: string;
  ox: number;
  oy: number;
  /** Höhe in Feldern (nur in der Luft): zieht über niedrige Wände. */
  up?: number;
}

type Placed = Pick<Token, 'id' | 'x' | 'y' | 'sceneId' | 'elevation'>;

const upOf = (t: Pick<Token, 'elevation'> | undefined): { up?: number } =>
  t && heightOf(t) > 0 ? { up: heightOf(t) } : {};

/**
 * Gruppe beim Greifen von `id`: die ganze Auswahl, wenn die Figur dazugehört, sonst nur sie.
 * Die gegriffene Figur steht vorn; nicht ziehbare und Figuren anderer Szenen bleiben stehen.
 */
export function dragGroup(
  id: string,
  selected: readonly string[],
  tokens: Readonly<Record<string, Placed>>,
  canDrag: (id: string) => boolean,
): GroupMember[] {
  const lead = tokens[id];
  const self = { id, ox: 0, oy: 0, ...upOf(lead) };
  if (!lead || !selected.includes(id)) return [self];
  const rest = selected.flatMap((x) => {
    const tok = tokens[x];
    if (!tok || x === id || tok.sceneId !== lead.sceneId || !canDrag(x)) return [];
    return [{ id: x, ox: tok.x - lead.x, oy: tok.y - lead.y, ...upOf(tok) }];
  });
  return [self, ...rest];
}

/** Kreuzt eine Figur der Gruppe auf dem Weg `a` → `b` (der gegriffenen Figur) eine Wand? */
export function groupCrossesWall(
  group: readonly GroupMember[],
  a: Point,
  b: Point,
  walls: Wall[],
): boolean {
  if (!walls.length) return false;
  return group.some((m) =>
    crossesWall(a.x + m.ox, a.y + m.oy, b.x + m.ox, b.y + m.oy, walls, m.up),
  );
}

/** Figuren, deren Mitte im Rahmen zwischen zwei Ecken liegt. */
export function insideFrame<T extends Point>(items: readonly T[], a: Point, b: Point): T[] {
  const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  return items.filter((p) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom);
}
