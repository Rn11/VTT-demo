import {
  blockingWalls,
  canTouch,
  hasUse,
  inRegion,
  liveProps,
  nearestOnProp,
  openingsOf,
  pullLever,
  type ClientMessage,
  type LeverStage,
  type Region,
  type Scene,
  type SceneProp,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { isUnable, loadScene, ownTokensNear, playedScene, type AttemptCtx } from './attempt';
import { isDragged } from './regions';
import { playerSight } from './sight';
import { sceneTokens } from './visibility';

/**
 * Karte zum Anfassen: Objekte, Schalter und feste Lichter mit einem Klick bedienen. Spieler nur, was
 * die SL freigegeben hat, was sie sehen oder ertasten und was neben ihrer Figur ist. Für alles
 * andere gibt es dieselbe Antwort wie bei einer unbekannten ID.
 */

export type UseMessage = Extract<ClientMessage, { type: 'prop.use' | 'light.use' }>;

export interface UseCtx extends AttemptCtx {
  /** Boden unter der Figur ist weg: Sturz auswerten. */
  drop(scene: Scene, tokenId: string, hatch: Region): void;
}

type Point = { x: number; y: number };

/** Steht eine eigene, handlungsfähige Figur daneben? Wirft sonst. */
function requireHand(ctx: UseCtx, s: Scene, spotFor: (t: Token) => Point): void {
  const walls = blockingWalls(s.walls, s.doors);
  const near = ownTokensNear(ctx, s, (t) => canTouch(t, spotFor(t), s.gridSize, walls));
  if (!near.length) throw new ActionError('thingTooFar');
  const able = near.filter((t) => !isUnable(t));
  if (!able.length) throw new ActionError('forbidden');
  // Sonst ließe sich im Vorbeiziehen schalten, ohne je dort zu stehen.
  if (able.every((t) => isDragged(ctx.advId, t))) throw new ActionError('tokenMoving');
}

const sightOf = (ctx: UseCtx, s: Scene) =>
  ctx.viewer.role === 'player'
    ? playerSight(s, sceneTokens(ctx.db, ctx.advId, s), ctx.viewer.playerId)
    : null;

function save(ctx: UseCtx, before: Scene, next: LeverStage & Pick<Scene, 'props'>): Scene {
  const { doors, lights, regions, props } = next;
  ctx.db
    .prepare('UPDATE scenes SET doors = ?, lights = ?, regions = ?, props = ? WHERE id = ?')
    .run(...[doors, lights, regions, props].map((x) => JSON.stringify(x)), before.id);
  const scene = { ...before, doors, lights, regions, props };
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', scene);
  return scene;
}

/** Frisch geöffnete Falltüren: Wer darauf steht, stürzt (Getragene fallen mit ihrem Träger). */
function dropThrough(ctx: UseCtx, before: Scene, after: Scene): void {
  const old = new Set(openingsOf(before, false).map((r) => r.id));
  const fresh = openingsOf(after, false).filter((r) => r.fall !== undefined && !old.has(r.id));
  if (!fresh.length) return;
  for (const t of sceneTokens(ctx.db, ctx.advId, after)) {
    const hatch = t.carrier ? undefined : fresh.find((r) => inRegion(r, t.x, t.y));
    if (hatch) ctx.drop(after, t.id, hatch);
  }
}

function useProp(ctx: UseCtx, s: Scene, prop: SceneProp | undefined): void {
  const sight = sightOf(ctx, s);
  const known = prop && (!sight || (prop.visible && prop.usable && sight.seesProp(prop)));
  if (!known || !hasUse(prop)) throw new ActionError('notFound', { what: 'prop' });
  if (sight) requireHand(ctx, s, (t) => nearestOnProp(t, prop));
  const stage = pullLever(s, prop.lever ?? []);
  const used: SceneProp = {
    ...prop,
    swapped: prop.altId !== null && !prop.swapped,
  };
  const props = s.props.map((p) => (p.id === prop.id ? used : p));
  dropThrough(ctx, s, save(ctx, s, { ...stage, props }));
}

function useLight(ctx: UseCtx, s: Scene, id: string, on: boolean): void {
  const light = s.lights.find((l) => l.id === id);
  const sight = sightOf(ctx, s);
  if (!light || (sight && !(light.usable && sight.seesLight(light))))
    throw new ActionError('notFound', { what: 'light' });
  if (sight) requireHand(ctx, s, () => light);
  if (light.on === on) return;
  save(ctx, s, { ...s, lights: s.lights.map((l) => (l.id === id ? { ...l, on } : l)) });
}

export function handleUse(ctx: UseCtx, msg: UseMessage): void {
  const scene =
    ctx.viewer.role === 'gm' ? loadScene(ctx, msg.sceneId) : playedScene(ctx, msg.sceneId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  if (msg.type === 'light.use') return useLight(ctx, scene, msg.id, msg.on);
  return useProp(
    ctx,
    scene,
    liveProps(scene, scene.props).find((p) => p.id === msg.id),
  );
}
