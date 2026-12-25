import {
  doorDirection,
  isSolid,
  tileAt,
  withTiles,
  type LayoutDoor,
  type MapLayout,
  type Prop,
  type PropKind,
  type TileKind,
} from './layout';
import { LAYOUT_MAX_ITEMS, type LayoutItem } from './items';

/* Werkzeuge des Map-Builders; alle liefern einen neuen Bauplan (unveränderlich). */

type Change = readonly [number, number, TileKind];

/** Quadratischer Pinsel (Breite `size` Felder) um Feld (x, y). */
export function paint(l: MapLayout, x: number, y: number, k: TileKind, size = 1): MapLayout {
  const off = Math.floor((size - 1) / 2);
  const ch: Change[] = [];
  for (let dy = 0; dy < size; dy++)
    for (let dx = 0; dx < size; dx++) ch.push([x - off + dx, y - off + dy, k]);
  return cleanup(withTiles(l, ch));
}

const box = (x0: number, y0: number, x1: number, y1: number) =>
  [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)] as const;

/** Rechteck ganz mit einer Bodenart füllen. */
export function fillRect(
  l: MapLayout,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  k: TileKind,
): MapLayout {
  const [ax, ay, bx, by] = box(x0, y0, x1, y1);
  const ch: Change[] = [];
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) ch.push([x, y, k]);
  return cleanup(withTiles(l, ch));
}

/**
 * Raum: Innenfläche mit `floor`, Rand mit `wall`. Randfelder, die schon begehbar sind
 * (Nachbarraum, Gang), bleiben offen – so verbinden sich Räume von selbst.
 */
export function room(
  l: MapLayout,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  floor: TileKind,
  wall: TileKind = 'wall',
): MapLayout {
  const [ax, ay, bx, by] = box(x0, y0, x1, y1);
  const f = isSolid(floor) ? 'stone' : floor;
  const ch: Change[] = [];
  for (let y = ay; y <= by; y++)
    for (let x = ax; x <= bx; x++) {
      const edge = x === ax || x === bx || y === ay || y === by;
      if (!edge) ch.push([x, y, f]);
      else if (isSolid(tileAt(l, x, y))) ch.push([x, y, wall]);
    }
  return cleanup(withTiles(l, ch));
}

/** Zusammenhängende Fläche gleicher Bodenart füllen (4er-Nachbarschaft). */
export function floodFill(l: MapLayout, x: number, y: number, k: TileKind): MapLayout {
  const from = tileAt(l, x, y);
  if (from === null || from === k) return l;
  const seen = new Uint8Array(l.w * l.h);
  const stack: [number, number][] = [[x, y]];
  const ch: Change[] = [];
  while (stack.length) {
    const [cx, cy] = stack.pop()!;
    if (cx < 0 || cy < 0 || cx >= l.w || cy >= l.h) continue;
    const i = cy * l.w + cx;
    if (seen[i] || tileAt(l, cx, cy) !== from) continue;
    seen[i] = 1;
    ch.push([cx, cy, k]);
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  return cleanup(withTiles(l, ch));
}

export const DOOR_STYLES = ['plain', 'locked', 'secret'] as const;
export type DoorStyle = (typeof DOOR_STYLES)[number];
type DoorLook = Omit<LayoutDoor, 'x' | 'y' | 'd'>;

/** SG für von Hand gesetzte Türen; an der fertigen Szene lassen sie sich ändern. */
const DOOR_LOOKS: Record<DoorStyle, DoorLook> = {
  plain: {},
  locked: { locked: true, pickDc: 13, forceDc: 15 },
  secret: { secret: true, findDc: 13 },
};
export const doorStyle = (d: DoorLook): DoorStyle =>
  d.secret ? 'secret' : d.locked ? 'locked' : 'plain';

/**
 * Tür auf Feld setzen; dieselbe Art noch einmal entfernt sie, eine andere ersetzt sie. Auf festen
 * Feldern: Feld wird zuerst Boden.
 */
export function toggleDoor(
  l: MapLayout,
  x: number,
  y: number,
  floor: TileKind = 'stone',
  style: DoorStyle = 'plain',
): MapLayout {
  if (tileAt(l, x, y) === null) return l;
  const known = l.doors.find((d) => d.x === x && d.y === y);
  if (known) {
    if (doorStyle(known) === style) return { ...l, doors: l.doors.filter((d) => d !== known) };
    const next = { x, y, d: known.d, ...DOOR_LOOKS[style] };
    return { ...l, doors: l.doors.map((d) => (d === known ? next : d)) };
  }
  const base = isSolid(tileAt(l, x, y))
    ? withTiles(l, [[x, y, isSolid(floor) ? 'stone' : floor]])
    : l;
  return {
    ...base,
    doors: [...base.doors, { x, y, d: doorDirection(base, x, y), ...DOOR_LOOKS[style] }],
  };
}

/** Nächstes Objekt in Reichweite (Felder) oder -1. */
export function propAt(l: MapLayout, x: number, y: number, reach = 0.5): number {
  let best = -1;
  let bestD = reach;
  l.props.forEach((p, i) => {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

export function addProp(l: MapLayout, k: PropKind, x: number, y: number, r = 0): MapLayout {
  const p: Prop = r ? { k, x, y, r } : { k, x, y };
  return { ...l, props: [...l.props, p] };
}

export function removeProp(l: MapLayout, index: number): MapLayout {
  return index < 0 ? l : { ...l, props: l.props.filter((_, i) => i !== index) };
}

/** Inhalt auf diesem Feld (der zuletzt gesetzte) oder -1. */
export const itemAt = (l: MapLayout, x: number, y: number): number =>
  (l.items ?? []).findLastIndex((i) => i.x === x && i.y === y);

/** Inhalt lässt sich hier ablegen: begehbar, noch frei und die Karte nicht voll. */
export const canPlaceItem = (l: MapLayout, x: number, y: number): boolean => {
  const k = tileAt(l, x, y);
  return (
    k !== null && !isSolid(k) && itemAt(l, x, y) < 0 && (l.items?.length ?? 0) < LAYOUT_MAX_ITEMS
  );
};

/** Neuen Inhalt ans Ende setzen; unverändert, wenn dort nichts hinpasst. */
export const addItem = (l: MapLayout, item: LayoutItem): MapLayout =>
  canPlaceItem(l, item.x, item.y) ? { ...l, items: [...(l.items ?? []), item] } : l;

/** Seite des größten freien Quadrats um das Feld (1, 3, 5 …), höchstens `max`. */
export function spaceAround(l: MapLayout, x: number, y: number, max = 7): number {
  const open = (r: number) => {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const k = tileAt(l, x + dx, y + dy);
        if (k === null || isSolid(k)) return false;
      }
    return true;
  };
  let r = 0;
  while (2 * (r + 1) + 1 <= max && open(r + 1)) r++;
  return 2 * r + 1;
}

/** Inhalt ändern oder verschieben; `null` entfernt ihn. */
export function withItem(l: MapLayout, index: number, item: LayoutItem | null): MapLayout {
  const items = l.items ?? [];
  if (!items[index]) return l;
  return { ...l, items: items.flatMap((it, i) => (i !== index ? [it] : item ? [item] : [])) };
}

/** Türen und Inhalt auf festen Feldern fallen weg (z. B. übermalt). */
function cleanup(l: MapLayout): MapLayout {
  const open = (at: { x: number; y: number }) => !isSolid(tileAt(l, at.x, at.y));
  const doors = l.doors.filter(open);
  const items = l.items?.filter(open);
  if (doors.length === l.doors.length && items?.length === l.items?.length) return l;
  return { ...l, doors, ...(items ? { items } : {}) };
}
