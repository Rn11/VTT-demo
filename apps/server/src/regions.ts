import {
  DiceError,
  REGIONS_MAX,
  parseDice,
  enteredRegions,
  floorsOf,
  inRegion,
  isAirborne,
  regionCenter,
  type ClientMessage,
  type Combat,
  type Message,
  type Region,
  type Rng,
  type Scene,
  type Token,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { allScenes, getOne, toScene } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError, type NewMessage } from './actions';
import { castSpell, GM_SERVER, npcTargets, rollSaves } from './save';

/**
 * Regionen bearbeiten (nur SL) und beim Bewegen auslösen: Falle (Rettungswurf + Schaden wie
 * ein Zauber), Teleport/Treppe (Figur springt in die Ziel-Region). Schwieriges Gelände zählt
 * movement.ts, Ton-Zonen spielt der Client.
 */

export type RegionMessage = Extract<ClientMessage, { type: `region.${string}` }>;

interface RegionCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

function saveRegions(ctx: RegionCtx, s: Scene, regions: Region[]): void {
  ctx.db.prepare('UPDATE scenes SET regions = ? WHERE id = ?').run(JSON.stringify(regions), s.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...s, regions });
}

/** Fallenschaden schon beim Speichern prüfen (nicht erst beim Auslösen). */
function checkDice(expr: string): void {
  try {
    parseDice(expr);
  } catch (err) {
    if (err instanceof DiceError)
      throw new ActionError('diceExpression', { ...err.params, reason: err.code });
    throw err;
  }
}

function audioAsset(ctx: RegionCtx, id: string): boolean {
  return !!ctx.db
    .prepare("SELECT 1 FROM assets WHERE id = ? AND adventure_id = ? AND kind = 'audio'")
    .get(id, ctx.advId);
}

export function handleRegion(ctx: RegionCtx & { viewer: Viewer }, msg: RegionMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const s = getOne(ctx.db, 'scenes', toScene, msg.sceneId, ctx.advId);
  if (!s) throw new ActionError('notFound', { what: 'scene' });
  if (msg.type === 'region.remove') {
    if (!s.regions.some((r) => r.id === msg.id))
      throw new ActionError('notFound', { what: 'region' });
    // Teleporte ins Leere zeigen danach nirgendwohin.
    const regions = s.regions
      .filter((r) => r.id !== msg.id)
      .map((r) => (r.targetId === msg.id ? { ...r, targetId: null } : r));
    saveRegions(ctx, s, regions);
    return;
  }
  const input = msg.region;
  const known = input.id ? s.regions.find((r) => r.id === input.id) : undefined;
  if (input.id && !known) throw new ActionError('notFound', { what: 'region' });
  if (!known && s.regions.length >= REGIONS_MAX) throw new ActionError('tooManyRegions');
  if (input.trap?.damage) checkDice(input.trap.damage);
  if (input.soundId && !audioAsset(ctx, input.soundId))
    throw new ActionError('notFound', { what: 'file' });
  const id = known?.id ?? newId();
  const targetOk =
    input.targetId && input.targetId !== id && findRegion(ctx, s, s.regions, input.targetId);
  const region: Region = {
    ...input,
    id,
    points: input.points.map(Math.round),
    targetId: targetOk ? input.targetId : null,
  };
  const regions = known ? s.regions.map((r) => (r.id === id ? region : r)) : [...s.regions, region];
  saveRegions(ctx, s, regions);
}

/** Region auf der Szene oder einem anderen Stockwerk des Gebäudes (Treppe). */
function findRegion(
  ctx: RegionCtx,
  scene: Scene,
  regions: readonly Region[],
  id: string,
): { scene: Scene; region: Region } | null {
  const here = regions.find((r) => r.id === id);
  if (here) return { scene, region: here };
  for (const floor of floorsOf(allScenes(ctx.db, ctx.advId), scene)) {
    const region = floor.id === scene.id ? undefined : floor.regions.find((r) => r.id === id);
    if (region) return { scene: floor, region };
  }
  return null;
}

type Point = { x: number; y: number };

/** Laufende Zieh-Vorgänge: Wegbeginn und zuletzt gemeldete Stelle (Regionen werten beim Loslassen aus). */
const origins = new Map<string, { origin: Point; last: Point }>();

/**
 * Anfang des Weges dieser Bewegung; beim Loslassen (drag = false) wird er vergessen. Steht die
 * Figur nicht mehr dort, wo das Ziehen zuletzt war (abgelehnt, abgebrochen, anders bewegt),
 * beginnt der Weg an ihrer jetzigen Stelle.
 */
export function moveOrigin(advId: string, t: Token, to: Point, drag: boolean): Point {
  const key = `${advId}:${t.id}`;
  const known = origins.get(key);
  const fresh = known && known.last.x === t.x && known.last.y === t.y;
  const origin = fresh ? known.origin : { x: t.x, y: t.y };
  if (drag) origins.set(key, { origin, last: { x: to.x, y: to.y } });
  else origins.delete(key);
  return origin;
}

export interface TriggerCtx extends RegionCtx {
  activeSceneId: string | null;
  combat: Combat;
  rng: Rng;
  /** Nachricht als Spielleitung ins Protokoll. */
  post(m: NewMessage): Message;
  /** Ergebnis automatischer Rettungswürfe verteilen (wie bei Zaubern). */
  finishSaves(updated: NonNullable<ReturnType<typeof rollSaves>>): void;
}

/** Falle auslösen: Rettungswurf-Nachricht wie ein Zauber; NSC würfeln sofort. */
function springTrap(ctx: TriggerCtx, r: Region, t: Token): void {
  const trap = r.trap;
  if (!trap) return;
  const saveCtx = {
    db: ctx.db,
    advId: ctx.advId,
    activeSceneId: ctx.activeSceneId,
    viewer: GM_SERVER,
    combat: ctx.combat,
  };
  const { roll, save } = castSpell(
    saveCtx,
    {
      targetIds: [t.id],
      ability: trap.ability,
      dc: trap.dc,
      half: trap.half,
      ...(trap.damage ? { damage: trap.damage } : {}),
      ...(trap.damage && trap.damageType ? { damageType: trap.damageType } : {}),
    },
    ctx.rng,
  );
  const name = r.name || 'Falle';
  const msg = ctx.post({
    kind: roll ? 'roll' : 'chat',
    text: `Falle: ${name}`,
    i18n: { key: 'logTrap', params: { name, token: t.name } },
    roll,
    save,
    hidden: t.hidden,
    about: t.id,
    characterName: null,
    target: null,
  });
  const npcs = npcTargets(saveCtx, save.targets);
  if (npcs.length === 0) return;
  const updated = rollSaves(saveCtx, msg.id, npcs, ctx.rng);
  if (updated) ctx.finishSaves(updated);
}

/** Scharfe Fallen unter `hit` auslösen; liefert den neuen Stand der Regionen. */
function springTraps(ctx: TriggerCtx, scene: Scene, t: Token, hit: readonly Region[]): Region[] {
  let regions = scene.regions;
  for (const r of hit) {
    if (r.effect !== 'trap' || !r.trap?.armed) continue;
    springTrap(ctx, r, t);
    regions = regions.map((x) =>
      x.id === r.id ? { ...x, visible: true, trap: { ...r.trap!, armed: !r.trap!.once } } : x,
    );
  }
  if (regions !== scene.regions) saveRegions(ctx, scene, regions);
  return regions;
}

/** Figur landet: Fallen an dieser Stelle lösen aus wie beim Betreten. */
export function landOnRegions(ctx: TriggerCtx, scene: Scene, t: Token): void {
  springTraps(
    ctx,
    scene,
    t,
    (scene.regions ?? []).filter((r) => inRegion(r, t.x, t.y)),
  );
}

/**
 * Wirkungen der Regionen, die die Figur auf dem Weg `path` betritt. Fallen lösen aus (einmalige
 * werden danach entschärft und sichtbar), ein Teleport setzt die Figur in die Ziel-Region.
 * Liefert Stelle und Szene nach einem Teleport, sonst null. Bodenfallen treffen nicht, was darüber fliegt.
 */
export function triggerRegions(
  ctx: TriggerCtx,
  scene: Scene,
  t: Token,
  path: readonly Point[],
): (Point & { scene: Scene }) | null {
  const entered = enteredRegions(scene.regions ?? [], path, scene.gridSize);
  if (entered.length === 0) return null;
  const regions = isAirborne(t) ? scene.regions : springTraps(ctx, scene, t, entered);
  const portal = entered.find((r) => r.effect === 'teleport' && r.targetId);
  const target = portal?.targetId ? findRegion(ctx, scene, regions, portal.targetId) : null;
  return target ? { ...regionCenter(target.region), scene: target.scene } : null;
}
