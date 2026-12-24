import {
  PROPS_MAX,
  SCENE_LIGHTS_MAX,
  liveTargets,
  remapLevers,
  type ClientMessage,
  type MapGroupPatch,
  type Scene,
  type SceneLight,
  type SceneProp,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { getOne, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';

/**
 * Figuren, Objekte und Lichter gemeinsam bearbeiten (nur SL). Figuren laufen über die Aktionen, die
 * es für sie schon gibt (Regionen, Kampfstrecke, Beschwörungen); Objekte und Lichter gehen in einem
 * Zug auf die Szene. Was Spieler davon sehen, regeln visibility.ts und sight.ts.
 */
export type MapGroupMessage = Extract<ClientMessage, { type: `mapGroup.${string}` }>;
type Placed = { id: string; x: number; y: number };
type Things = Pick<Scene, 'props' | 'lights'>;

interface GroupCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
  /** Einzelne Figuren-Aktion ausführen, ohne eigenen Schritt im Rückgängig. */
  run(msg: ClientMessage): void;
}

function sceneOf({ db, advId }: GroupCtx, id: string): Scene {
  const s = getOne(db, 'scenes', toScene, id, advId);
  if (!s) throw new ActionError('notFound', { what: 'scene' });
  return s;
}

function saveThings({ db, rooms, advId }: GroupCtx, s: Scene, { props, lights }: Things): void {
  db.prepare('UPDATE scenes SET props = ?, lights = ? WHERE id = ?').run(
    JSON.stringify(props),
    JSON.stringify(lights),
    s.id,
  );
  rooms.broadcastEntity(advId, 'scene', { ...s, props, lights });
}

/** Einträge, deren Figur auf der Szene steht; inzwischen Gelöschtes fällt weg. */
function onScene<T>(ctx: GroupCtx, sceneId: string, list: readonly T[], idOf: (x: T) => string) {
  return list.filter((x) => {
    const t = getOne(ctx.db, 'tokens', toToken, idOf(x), ctx.advId);
    return t?.sceneId === sceneId;
  });
}

/** Neue Stellen eintragen; Unbekanntes in `spots` zählt nicht. */
function placed<T extends Placed>(list: readonly T[], spots: readonly Placed[]): T[] {
  const at = new Map(spots.map((p) => [p.id, p]));
  return list.map((o) => {
    const to = at.get(o.id);
    return to ? { ...o, x: Math.round(to.x), y: Math.round(to.y) } : o;
  });
}

type Message<T extends string> = Extract<MapGroupMessage, { type: `mapGroup.${T}` }>;

function move(ctx: GroupCtx, msg: Message<'move'>): void {
  sceneOf(ctx, msg.sceneId);
  // Erst die Figuren: Reicht ihre Bewegung nicht, bleibt alles stehen.
  const moves = onScene(ctx, msg.sceneId, msg.tokens, (m) => m.id);
  if (moves.length) ctx.run({ type: 'token.moveMany', moves });
  if (!msg.props.length && !msg.lights.length) return;
  // Frisch lesen: Eine Druckplatte kann gerade Lichter geschaltet haben.
  const s = sceneOf(ctx, msg.sceneId);
  saveThings(ctx, s, {
    props: placed(s.props, msg.props),
    lights: placed(s.lights, msg.lights),
  });
}

const propPatch = ({ hidden, locked }: MapGroupPatch): Partial<SceneProp> => ({
  ...(hidden === undefined ? {} : { visible: !hidden }),
  ...(locked === undefined ? {} : { locked }),
});

function update(ctx: GroupCtx, msg: Message<'update'>): void {
  const { hidden, locked, on } = msg.patch;
  sceneOf(ctx, msg.sceneId);
  if (hidden !== undefined || locked !== undefined)
    for (const id of onScene(ctx, msg.sceneId, [...new Set(msg.tokens)], (x) => x))
      ctx.run({ type: 'token.update', id, hidden, locked });
  if (!msg.props.length && !msg.lights.length) return;
  const s = sceneOf(ctx, msg.sceneId);
  const patch = propPatch(msg.patch);
  saveThings(ctx, s, {
    props: s.props.map((p) => (msg.props.includes(p.id) ? { ...p, ...patch } : p)),
    lights:
      on === undefined
        ? s.lights
        : s.lights.map((l) => (msg.lights.includes(l.id) ? { ...l, on } : l)),
  });
}

function remove(ctx: GroupCtx, msg: Message<'delete'>): void {
  sceneOf(ctx, msg.sceneId);
  const ids = onScene(ctx, msg.sceneId, msg.tokens, (x) => x);
  if (ids.length) ctx.run({ type: 'token.deleteMany', ids });
  if (!msg.props.length && !msg.lights.length) return;
  const s = sceneOf(ctx, msg.sceneId);
  saveThings(ctx, s, {
    props: s.props.filter((p) => !msg.props.includes(p.id)),
    lights: s.lights.filter((l) => !msg.lights.includes(l.id)),
  });
}

/** Kopien an ihren Stellen, in der Reihenfolge der Vorlage (Stapel). */
function copies<T extends Placed>(list: readonly T[], spots: readonly Placed[]) {
  const at = new Map(spots.map((p) => [p.id, p]));
  return placed(
    list.filter((o) => at.has(o.id)),
    spots,
  ).map((o) => ({ from: o.id, copy: { ...o, id: newId() } }));
}

function paste(ctx: GroupCtx, msg: Message<'paste'>): void {
  const target = sceneOf(ctx, msg.sceneId);
  const source = sceneOf(ctx, msg.from);
  const props = copies(source.props, msg.props);
  const lights = copies(source.lights, msg.lights);
  // Vor den Figuren prüfen: Passt nicht alles hin, kommt nichts.
  if (target.props.length + props.length > PROPS_MAX) throw new ActionError('tooManyProps');
  if (target.lights.length + lights.length > SCENE_LIGHTS_MAX)
    throw new ActionError('tooManySceneLights');
  const known = msg.tokens.filter((c) => getOne(ctx.db, 'tokens', toToken, c.id, ctx.advId));
  if (known.length) ctx.run({ type: 'token.paste', sceneId: target.id, copies: known });
  if (!props.length && !lights.length) {
    if (!known.length) throw new ActionError('nothingToPaste');
    return;
  }

  // Der Platz im Baukasten gehört dem Original, sonst hielte ein Neubau die Kopie dafür.
  const newLights = lights.map(({ copy: { built: _built, ...light } }): SceneLight => light);
  const lightIds = new Map(lights.map((l) => [l.from, l.copy.id]));
  const stage = { ...target, lights: [...target.lights, ...newLights] };
  // Hebel samt Licht kopiert: Die Kopie schaltet die Kopie, sonst dasselbe wie das Original.
  const linked = remapLevers(
    props.map((p) => p.copy),
    (kind, old) => (kind === 'light' ? lightIds.get(old) : undefined) ?? old,
  );
  const newProps = linked.map((p): SceneProp => ({
    ...p,
    locked: false,
    ...(p.lever ? { lever: liveTargets(stage, p.lever) } : {}),
  }));
  saveThings(ctx, target, { props: [...target.props, ...newProps], lights: stage.lights });
}

export function handleMapGroup(ctx: GroupCtx, msg: MapGroupMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  switch (msg.type) {
    case 'mapGroup.move':
      return move(ctx, msg);
    case 'mapGroup.update':
      return update(ctx, msg);
    case 'mapGroup.delete':
      return remove(ctx, msg);
    case 'mapGroup.paste':
      return paste(ctx, msg);
  }
}
