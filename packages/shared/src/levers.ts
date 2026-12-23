import { z } from 'zod';
import { swingDoor, normalizeDoor } from './doors';
import { heightOf } from './height';
import type { Region } from './regions';
import type { Scene, Token } from './types';
import { DOOR_REACH_CELLS, crossesWall, type Door, type Wall } from './walls';

/**
 * Hebel und Schalter (Foundry Interactable Objects): Ein Objekt der Karte schaltet beim Bedienen
 * Türen, feste Lichter und Regionen derselben Szene um. Woran es hängt, weiß nur die SL.
 */
export const LEVER_KINDS = ['door', 'light', 'region'] as const;
export type LeverKind = (typeof LEVER_KINDS)[number];

export interface LeverTarget {
  kind: LeverKind;
  id: string;
}

/** Höchstzahl Dinge an einem Hebel. */
export const LEVER_MAX = 12;

export const leverSchema = z
  .array(
    z.object({
      kind: z.enum(LEVER_KINDS),
      id: z.string().min(1).max(64),
    }),
  )
  .max(LEVER_MAX);

/** Was ein Hebel bewegen kann. */
export type LeverStage = Pick<Scene, 'doors' | 'lights' | 'regions'>;

const listOf = (s: LeverStage, kind: LeverKind): readonly { id: string }[] =>
  ({ door: s.doors, light: s.lights, region: s.regions })[kind];

export const sameTarget = (a: LeverTarget, b: LeverTarget): boolean =>
  a.kind === b.kind && a.id === b.id;

/** Ziele, die es auf der Szene (noch) gibt, jedes einmal. */
export const liveTargets = (s: LeverStage, lever: readonly LeverTarget[]): LeverTarget[] =>
  lever.filter(
    (x, i) =>
      listOf(s, x.kind).some((o) => o.id === x.id) &&
      lever.findIndex((y) => sameTarget(x, y)) === i,
  );

/** Objekte der Szene, deren Hebel nur noch an Vorhandenem hängen. */
export const liveProps = <T extends { lever?: LeverTarget[] }>(
  s: LeverStage,
  props: readonly T[],
): T[] => props.map((p) => (p.lever ? { ...p, lever: liveTargets(s, p.lever) } : p));

/**
 * Tür umlegen; Aufgebrochenes bewegt sich nicht mehr. Dass sie verschlossen war, merkt sich die Tür
 * selbst: So verriegelt sie jeder Hebel beim Schließen wieder.
 */
function pullDoor(door: Door): Door {
  if (door.broken) return door;
  if (door.open) return normalizeDoor({ ...door, open: false, locked: door.relock ?? door.locked });
  const relock = door.locked || door.relock;
  return normalizeDoor({ ...swingDoor(door, true), ...(relock ? { relock } : {}) });
}

/** Region umlegen: Falle scharf/entschärft, Fallgrube auf/zu, alles andere wirkt oder ruht. */
export function switchRegion(r: Region): Region {
  if (r.effect === 'trap') return r.trap ? { ...r, trap: { ...r.trap, armed: !r.trap.armed } } : r;
  if (r.effect === 'opening' && r.pit) return { ...r, visible: !r.visible };
  const { off, ...rest } = r;
  return off ? rest : { ...rest, off: true };
}

/** Hebel ziehen: neuer Stand der Szene. */
export function pullLever(s: LeverStage, lever: readonly LeverTarget[]): LeverStage {
  const hit = (kind: LeverKind, id: string) => lever.some((x) => x.kind === kind && x.id === id);
  return {
    doors: s.doors.map((d) => (hit('door', d.id) ? pullDoor(d) : d)),
    lights: s.lights.map((l) => (hit('light', l.id) ? { ...l, on: !l.on } : l)),
    regions: s.regions.map((r) => (hit('region', r.id) ? switchRegion(r) : r)),
  };
}

/** Kopie, Import, Baustein: Ziele auf die neuen IDs umschreiben, nicht Mitgekommenes fällt weg. */
export function remapLevers<T extends { lever?: LeverTarget[] }>(
  props: readonly T[],
  idOf: (kind: LeverKind, old: string) => string | null | undefined,
): T[] {
  return props.map((p) => {
    if (!p.lever) return p;
    const lever = p.lever.flatMap((x) => {
      const id = idOf(x.kind, x.id);
      return id ? [{ ...x, id }] : [];
    });
    return { ...p, lever };
  });
}

type Point = { x: number; y: number };

/** So kurz (Kartenpixel) davor endet der Griff: Wandfackel und Hebel sitzen oft genau auf der Wand. */
const TOUCH_GAP = 4;

/** Kann die Figur diese Stelle anfassen (nah genug, keine Wand dazwischen)? */
export function canTouch(
  t: Pick<Token, 'x' | 'y' | 'size' | 'elevation'>,
  p: Point,
  gridSize: number,
  walls: readonly Wall[],
): boolean {
  const [dx, dy] = [p.x - t.x, p.y - t.y];
  const len = Math.hypot(dx, dy);
  if (len > (DOOR_REACH_CELLS + t.size / 2) * gridSize) return false;
  if (len <= TOUCH_GAP) return true;
  const f = (len - TOUCH_GAP) / len;
  return !crossesWall(t.x, t.y, t.x + dx * f, t.y + dy * f, walls, heightOf(t));
}
