import {
  DiceError,
  REGIONS_MAX,
  parseDice,
  allowedLanding,
  arrivalSpot,
  enteredRegions,
  inRegion,
  isActive,
  isAirborne,
  liveTargets,
  movementWalls,
  pathCrossesWall,
  saveEffectOf,
  snapToGrid,
  type ClientMessage,
  type Combat,
  type Message,
  type Region,
  type RegionTrap,
  type Rng,
  type Scene,
  type Token,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { allScenes, getOne, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError, type NewMessage } from './actions';
import { firstThisTurn } from './areas';
import { sceneTokens } from './visibility';
import { castSpell, GM_SERVER, npcTargets, rollSaves } from './save';

/**
 * Regionen bearbeiten (nur SL) und beim Bewegen auslösen: Falle (Rettungswurf + Schaden wie
 * ein Zauber), Teleport/Treppe/Übergang (Figur springt in die Ziel-Region, auch in anderer Szene). Schwieriges Gelände zählt
 * movement.ts, Ton-Zonen spielt der Client.
 */

export type RegionMessage = Extract<ClientMessage, { type: `region.${string}` }>;

export interface RegionCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

export function saveRegions(ctx: RegionCtx, s: Scene, regions: Region[]): void {
  ctx.db.prepare('UPDATE scenes SET regions = ? WHERE id = ?').run(JSON.stringify(regions), s.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...s, regions });
}

/** Fallenschaden schon beim Speichern prüfen (nicht erst beim Auslösen). */
export function checkDice(expr: string): void {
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
  // Eine Platte schaltet nicht sich selbst.
  const lever =
    input.lever && liveTargets(s, input.lever).filter((x) => x.kind !== 'region' || x.id !== id);
  const region: Region = {
    ...input,
    id,
    points: input.points.map(Math.round),
    targetId: targetOk ? input.targetId : null,
    ...(lever ? { lever } : {}),
  };
  const regions = known ? s.regions.map((r) => (r.id === id ? region : r)) : [...s.regions, region];
  saveRegions(ctx, s, regions);
}

/** Region auf dieser oder einer anderen Szene des Abenteuers (Treppe, Übergang). */
function findRegion(
  ctx: RegionCtx,
  scene: Scene,
  regions: readonly Region[],
  id: string,
): { scene: Scene; region: Region } | null {
  const here = regions.find((r) => r.id === id);
  if (here) return { scene, region: here };
  for (const other of allScenes(ctx.db, ctx.advId)) {
    const region = other.id === scene.id ? undefined : other.regions.find((r) => r.id === id);
    if (region) return { scene: other, region };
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

/** Wird die Figur gerade gezogen und steht noch nicht fest? Bis zum Loslassen wirkt keine Region. */
export function isDragged(advId: string, t: Token): boolean {
  const known = origins.get(`${advId}:${t.id}`);
  if (!known || known.last.x !== t.x || known.last.y !== t.y) return false;
  return known.origin.x !== t.x || known.origin.y !== t.y;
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

/** Falle (Region oder Truhe) auslösen: Rettungswurf-Nachricht wie ein Zauber; NSC würfeln sofort. */
export function springTrap(
  ctx: TriggerCtx,
  r: { name: string; trap?: RegionTrap | null },
  t: Token,
): void {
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
      ...saveEffectOf(trap),
    },
    ctx.rng,
  );
  const name = r.name || 'Falle';
  const msg = ctx.post({
    kind: roll ? 'roll' : 'chat',
    text: `Falle: ${name}`,
    i18n: { key: 'logTrap', params: { name, token: t.name } },
    roll,
    save: { ...save, ...(roll && trap.auto ? { auto: true } : {}) },
    hidden: t.hidden,
    sceneId: t.sceneId,
    about: t.id,
    who: { token: t.id },
    characterName: null,
    target: null,
  });
  const npcs = npcTargets(saveCtx, save.targets);
  if (npcs.length === 0) return;
  const updated = rollSaves(saveCtx, msg.id, npcs, ctx.rng);
  if (updated) ctx.finishSaves(updated);
}

const isRecurring = (r: Region): boolean =>
  r.effect === 'trap' && !!r.trap?.everyTurn && !r.trap.once;

/** Scharfe Fallen unter `hit` auslösen; liefert den neuen Stand der Regionen. */
export function springTraps(
  ctx: TriggerCtx,
  scene: Scene,
  start: Token,
  hit: readonly Region[],
): Region[] {
  let regions = scene.regions;
  for (const r of hit) {
    if (r.effect !== 'trap' || !r.trap?.armed) continue;
    // Eine frühere Falle kann die Figur verändert oder (Beschwörung bei 0 TP) entfernt haben.
    const now = getOne(ctx.db, 'tokens', toToken, start.id, ctx.advId);
    if (!now) break;
    const t = { ...now, x: start.x, y: start.y, elevation: start.elevation };
    // Wiederkehrende Fallen treffen dieselbe Figur höchstens einmal je Zug.
    if (isRecurring(r) && !firstThisTurn(ctx.advId, ctx.combat, `${r.id}:${t.characterId ?? t.id}`))
      continue;
    springTrap(ctx, r, t);
    // Eine versteckte Figur verrät die Falle nicht.
    const visible = r.visible || !t.hidden;
    if (visible === r.visible && !r.trap.once) continue;
    regions = regions.map((x) =>
      x.id === r.id ? { ...x, visible, trap: { ...r.trap!, armed: !r.trap!.once } } : x,
    );
  }
  if (regions !== scene.regions) saveRegions(ctx, scene, regions);
  return regions;
}

/** Zugbeginn: wiederkehrende Fallen treffen, wer am Boden darin steht (Getragene nicht). */
export function turnOnRegions(ctx: TriggerCtx, scene: Scene, t: Token): void {
  if (isAirborne(t) || t.conditions.includes('dead') || t.carrier) return;
  const under = (scene.regions ?? []).filter(
    (r) => isActive(r) && isRecurring(r) && inRegion(r, t.x, t.y),
  );
  springTraps(ctx, scene, t, under);
}

/** Figur landet: Fallen an dieser Stelle lösen aus wie beim Betreten. */
export function landOnRegions(ctx: TriggerCtx, scene: Scene, t: Token): void {
  springTraps(
    ctx,
    scene,
    t,
    (scene.regions ?? []).filter((r) => isActive(r) && inRegion(r, t.x, t.y)),
  );
}

/** Was der Ankunft im Weg steht. Verborgene Figuren zählen nicht: ein ausgewichener Platz verriete sie. */
export function obstaclesOn(
  ctx: RegionCtx,
  scene: Scene,
  t: Token,
): { others: Token[]; reachable: (from: Point, to: Point) => boolean } {
  const { mapWidth, mapHeight, walls, doors } = scene;
  const blockers = movementWalls(walls, doors);
  return {
    others: sceneTokens(ctx.db, ctx.advId, scene).filter((x) => x.id !== t.id && !x.hidden),
    reachable: (from, to) =>
      to.x >= 0 &&
      to.y >= 0 &&
      to.x <= mapWidth &&
      to.y <= mapHeight &&
      !pathCrossesWall([from, to], blockers),
  };
}

/** Platz für die Figur in der Ziel-Region. */
export function arrivalAt(
  ctx: RegionCtx,
  target: { scene: Scene; region: Region },
  t: Token,
): Point {
  const { others, reachable } = obstaclesOn(ctx, target.scene, t);
  const beside = allowedLanding(target.scene, () => true);
  const snap = (p: Point) => snapToGrid(p, t.size, target.scene);
  return arrivalSpot(target.region, target.scene.gridSize, t.size, others, reachable, beside, snap);
}

/**
 * Wirkungen der Regionen, die die Figur auf dem Weg `path` betritt. Fallen lösen aus (einmalige
 * werden danach entschärft und sichtbar). Liefert das Ziel eines Teleports und ob die Gruppe
 * mitkommt, sonst null. Bodenfallen treffen nicht, was darüber fliegt.
 */
export function triggerRegions(
  ctx: TriggerCtx,
  scene: Scene,
  t: Token,
  path: readonly Point[],
): { target: { scene: Scene; region: Region }; group: boolean } | null {
  const entered = enteredRegions(scene.regions ?? [], path, scene.gridSize);
  if (entered.length === 0) return null;
  const regions = isAirborne(t) ? scene.regions : springTraps(ctx, scene, t, entered);
  const portal = entered.find((r) => r.effect === 'teleport' && r.targetId);
  const target = portal?.targetId ? findRegion(ctx, scene, regions, portal.targetId) : null;
  return target && { target, group: portal?.group ?? false };
}
