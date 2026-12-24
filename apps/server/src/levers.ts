import {
  blockingWalls,
  canTouch,
  hasUse,
  inRegion,
  isActive,
  isAirborne,
  liveProps,
  nearestOnProp,
  openingsOf,
  plateTargets,
  pullLever,
  standsOnLedge,
  type ClientMessage,
  type LeverStage,
  type Region,
  type Scene,
  type SceneProp,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { stepOff } from './airfall';
import {
  isUnable,
  loadScene,
  ownTokensNear,
  playedScene,
  type AttemptCtx,
  type SceneCtx,
} from './attempt';
import { fallThrough, type PassageCtx } from './passages';
import { isDragged } from './regions';
import { playerSight } from './sight';
import { eyesOf, sceneTokens } from './visibility';

/**
 * Karte zum Anfassen: Objekte, Schalter und feste Lichter mit einem Klick bedienen. Spieler nur, was
 * die SL freigegeben hat, was sie sehen oder ertasten und was neben ihrer Figur ist. Für alles
 * andere gibt es dieselbe Antwort wie bei einer unbekannten ID. Druckplatten schalten dasselbe, sobald
 * jemand darauf tritt.
 */

export type UseMessage = Extract<ClientMessage, { type: 'prop.use' | 'light.use' }>;

export interface UseCtx extends AttemptCtx {
  /** Stürze und Protokoll im Namen der Spielleitung. */
  passage(scene: Scene): PassageCtx;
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
    ? playerSight(s, sceneTokens(ctx.db, ctx.advId, s), eyesOf(ctx.viewer))
    : null;

function save(ctx: SceneCtx, before: Scene, next: LeverStage & Pick<Scene, 'props'>): Scene {
  const { doors, lights, regions, props } = next;
  ctx.db
    .prepare('UPDATE scenes SET doors = ?, lights = ?, regions = ?, props = ? WHERE id = ?')
    .run(...[doors, lights, regions, props].map((x) => JSON.stringify(x)), before.id);
  const scene = { ...before, doors, lights, regions, props };
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', scene);
  return scene;
}

/**
 * Boden unter Figuren weg (Falltür offen, Balkon fort): Wer dort steht, stürzt ohne Rettungswurf,
 * Getragene mit ihrem Träger. Liefert, wen es traf.
 */
function dropThrough(ctx: PassageCtx, before: Scene, after: Scene): Set<string> {
  const old = new Set(openingsOf(before, false).map((r) => r.id));
  const fresh = openingsOf(after, false).filter((r) => r.fall !== undefined && !old.has(r.id));
  const fell = new Set<string>();
  for (const t of sceneTokens(ctx.db, ctx.advId, after)) {
    if (t.carrier) continue;
    if (isAirborne(t)) {
      if (standsOnLedge(before, t, t) && stepOff(ctx, after, t.id)) fell.add(t.id);
    } else if (fresh.some((r) => inRegion(r, t.x, t.y))) {
      fallThrough(ctx, after, t.id);
      fell.add(t.id);
    }
  }
  return fell;
}

/** Eine Platte unter der Figur drücken; liefert, ob es ihr selbst den Boden genommen hat. */
function pressPlate(ctx: PassageCtx, before: Scene, t: Token, plate: Region): boolean {
  const lever = plateTargets(before, plate);
  if (!lever.length) return false;
  const stage = pullLever(before, lever);
  // Eine versteckte Figur verrät die Platte nicht.
  const used = { visible: plate.visible || !t.hidden, ...(plate.once ? { off: true } : {}) };
  const regions = stage.regions.map((r) => (r.id === plate.id ? { ...r, ...used } : r));
  const after = save(ctx, before, { ...stage, regions, props: before.props });
  const name = plate.name || 'Druckplatte';
  ctx.post({
    kind: 'system',
    text: `Druckplatte ausgelöst: ${name} (${t.name})`,
    i18n: { key: 'logPlate', params: { name, token: t.name } },
    roll: null,
    hidden: t.hidden,
    sceneId: before.id,
    about: t.id,
    who: { token: t.id },
    characterName: null,
    target: null,
  });
  return dropThrough(ctx, before, after).has(t.id);
}

/** Betretene Druckplatten umlegen; true = die Figur ist dadurch selbst gestürzt. */
export function pressPlates(
  ctx: PassageCtx,
  sceneId: string,
  t: Token,
  entered: readonly Region[],
): boolean {
  if (isAirborne(t)) return false;
  return entered
    .filter((r) => r.effect === 'plate')
    .some(({ id }) => {
      // Jede Platte kann die Szene verändert haben, auch die nächste Platte.
      const scene = loadScene(ctx, sceneId);
      const plate = scene?.regions.find((r) => r.id === id);
      return !!scene && !!plate && isActive(plate) && pressPlate(ctx, scene, t, plate);
    });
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
  dropThrough(ctx.passage(s), s, save(ctx, s, { ...stage, props }));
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
