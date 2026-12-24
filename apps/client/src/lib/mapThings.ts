import { inProp, lightNear, propAt, type Door, type Scene } from '@vtt/shared';

/** Objekte und feste Lichter in der Auswahl der SL (neben den Figuren). */

export type ThingKind = 'props' | 'lights';
export type ThingRef = { kind: ThingKind; id: string };
export interface Things {
  readonly props: readonly string[];
  readonly lights: readonly string[];
}
/** Auswahl samt Szene: Auf einer anderen Karte gilt sie nicht. */
export interface Picks extends Things {
  readonly sceneId: string;
}

type Point = { x: number; y: number };
type Stage = Pick<Scene, 'props' | 'lights'>;

export const NO_THINGS: Things = { props: [], lights: [] };

export const countThings = (t: Things): number => t.props.length + t.lights.length;

export const hasThing = (t: Things, ref: ThingRef): boolean => t[ref.kind].includes(ref.id);

export const onlyThing = (ref: ThingRef): Things => ({ ...NO_THINGS, [ref.kind]: [ref.id] });

/** Noch Vorhandenes der Auswahl auf dieser Szene. */
export function liveThings(picks: Picks | null, scene: Scene | null | undefined): Things {
  if (!picks || !scene || picks.sceneId !== scene.id) return NO_THINGS;
  return {
    props: picks.props.filter((id) => scene.props.some((p) => p.id === id)),
    lights: picks.lights.filter((id) => scene.lights.some((l) => l.id === id)),
  };
}

export const mergeThings = (a: Things, b: Things): Things => ({
  props: [...new Set([...a.props, ...b.props])],
  lights: [...new Set([...a.lights, ...b.lights])],
});

/** Dazunehmen oder wieder herausnehmen. */
export const toggleThing = (t: Things, ref: ThingRef): Things =>
  hasThing(t, ref)
    ? { ...t, [ref.kind]: t[ref.kind].filter((id) => id !== ref.id) }
    : mergeThings(t, onlyThing(ref));

/** Licht in Reichweite, sonst oberstes Objekt unter dem Punkt. */
export function thingAt(scene: Stage, p: Point, reach: number): ThingRef | null {
  const light = lightNear(scene.lights, p, reach);
  if (light) return { kind: 'lights', id: light.id };
  const prop = propAt(scene.props, p);
  return prop && { kind: 'props', id: prop.id };
}

/** Wie `thingAt`, aber nur Ausgewähltes, das sich ziehen lässt. */
export function pickedAt(scene: Stage, picked: Things, p: Point, reach: number): ThingRef | null {
  const { props, lights } = movable(scene, picked);
  const light = lightNear(lights, p, reach);
  if (light) return { kind: 'lights', id: light.id };
  const prop = props.findLast((o) => inProp(p, o));
  return prop ? { kind: 'props', id: prop.id } : null;
}

/** Ausgewähltes samt Lage; gesperrte Objekte bleiben stehen. */
export const movable = (scene: Stage, picked: Things): Stage => ({
  props: scene.props.filter((p) => !p.locked && picked.props.includes(p.id)),
  lights: scene.lights.filter((l) => picked.lights.includes(l.id)),
});

/** Tür, deren Griff (Mitte) in Reichweite liegt. */
export const doorNear = (doors: readonly Door[], p: Point, reach: number): Door | null =>
  lightNear(
    doors.map((door) => ({ door, x: (door.x1 + door.x2) / 2, y: (door.y1 + door.y2) / 2 })),
    p,
    reach,
  )?.door ?? null;
