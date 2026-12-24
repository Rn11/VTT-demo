import {
  DOOR_REACH_CELLS,
  SEARCH_REACH_CELLS,
  blockingWalls,
  breakDoor,
  checkOutcome,
  crossesWall,
  distanceToSegment,
  doorWall,
  doorWays,
  heightOf,
  normalizeDoor,
  searchableLoot,
  searchableRegions,
  swingDoor,
  withDoorSettings,
  type CheckOutcome,
  type ClientMessage,
  type Door,
  type DoorDeed,
  type Scene,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import {
  attempt,
  isUnable,
  loadScene,
  ownTokensNear,
  playedScene,
  type AttemptCtx,
  type AttemptNote,
  type ChestTrapCtx,
  type SceneCtx,
} from './attempt';
import { resettleChest } from './gadgets';
import { getAdventure, getOne, toToken } from './repo';
import { owns, standIns } from './standIn';

/**
 * Türen: öffnen, bearbeiten (SL), Schlösser knacken, aufbrechen und Geheimtüren oder Fallen suchen (Spieler).
 * Gewürfelt wird auf dem Server; SG und ob es etwas zu finden gab, verlassen ihn nicht.
 */

export type DoorMessage = Extract<ClientMessage, { type: `door.${string}` }>;
type TryMessage = Extract<DoorMessage, { type: 'door.try' }>;
type SearchMessage = Extract<DoorMessage, { type: 'door.search' }>;

const noDoor = (): never => {
  throw new ActionError('notFound', { what: 'door' });
};

function saveDoors(ctx: SceneCtx, s: Scene, changed: readonly Door[]): void {
  const doors = s.doors.map((d) => changed.find((x) => x.id === d.id) ?? d);
  ctx.db.prepare('UPDATE scenes SET doors = ? WHERE id = ?').run(JSON.stringify(doors), s.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...s, doors });
}

/** Eigene Figuren des Spielers, die an der Tür stehen. */
function tokensAt(ctx: AttemptCtx, s: Scene, door: Door): Token[] {
  const wall = doorWall(door);
  return ownTokensNear(
    ctx,
    s,
    (t) => distanceToSegment(t.x, t.y, wall) <= (DOOR_REACH_CELLS + t.size / 2) * s.gridSize,
  );
}

/** Tür, die ein Spieler bedienen will: laufende Szene, nicht geheim, eigene Figur daneben. */
function reachableDoor(
  ctx: AttemptCtx,
  sceneId: string,
  id: string,
): { scene: Scene; door: Door; near: Token[] } {
  const scene = playedScene(ctx, sceneId);
  const door = scene.doors.find((d) => d.id === id);
  // Geheimtür: für Spieler gibt es sie nicht (auch nicht, wenn sie die ID von früher kennen).
  if (!door || door.kind === 'secret') return noDoor();
  const near = tokensAt(ctx, scene, door);
  if (!near.length) throw new ActionError('doorTooFar');
  return { scene, door, near };
}

/** Spieler öffnet oder schließt; an einer verschlossenen Tür merken es alle. */
function playerToggle(ctx: AttemptCtx, sceneId: string, id: string, open: boolean): void {
  const { scene, door } = reachableDoor(ctx, sceneId, id);
  if (door.open === open) return;
  if (door.broken) throw new ActionError('doorBroken');
  if (door.kind === 'window' && !door.opens) throw new ActionError('windowFixed');
  if (door.locked) {
    if (!door.known) saveDoors(ctx, scene, [normalizeDoor({ ...door, known: true })]);
    throw new ActionError('doorLocked');
  }
  saveDoors(ctx, scene, [swingDoor(door, open)]);
}

function gmDoor(
  ctx: AttemptCtx,
  msg: Extract<DoorMessage, { type: 'door.toggle' | 'door.update' }>,
): void {
  const scene = loadScene(ctx, msg.sceneId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  const door = scene.doors.find((d) => d.id === msg.id) ?? noDoor();
  if (msg.type === 'door.toggle') {
    if (door.open !== msg.open) saveDoors(ctx, scene, [swingDoor(door, msg.open)]);
    return;
  }
  const next: Door = {
    ...door,
    kind: msg.kind ?? door.kind,
    locked: msg.locked ?? door.locked,
    top: msg.top === undefined ? door.top : (msg.top ?? undefined),
  };
  saveDoors(ctx, scene, [withDoorSettings(next, msg)]);
}

const dcOf = (door: Door, deed: DoorDeed): number | undefined =>
  deed === 'pick' ? door.pickDc : door.forceDc;

/** Gelungen: geknacktes Schloss öffnet die Tür, Gewalt macht sie kaputt. */
const openedBy = (door: Door, deed: DoorDeed): Door =>
  deed === 'force' ? breakDoor(door) : swingDoor(door, true);

function tryDoor(ctx: AttemptCtx, msg: TryMessage): void {
  const { scene, door, near } = reachableDoor(ctx, msg.sceneId, msg.id);
  if (door.open) return;
  // Erst rütteln, dann knacken: sonst verriete der Versuch, was die Tür noch nicht gezeigt hat.
  if (door.kind !== 'window' && !door.known) return playerToggle(ctx, scene.id, door.id, true);
  if (!doorWays(door).includes(msg.way)) throw new ActionError('doorNoWay');
  const token = near.find((t) => t.id === msg.tokenId) ?? near[0]!;
  const dc = dcOf(door, msg.way);
  attempt(ctx, {
    scene,
    token,
    deed: msg.way,
    mode: msg.advantage ?? 'normal',
    dc,
    at: { doorId: door.id },
    settle: (total, target) => {
      const outcome = checkOutcome(total, dc, target);
      if (outcome === 'success') saveDoors(ctx, scene, [openedBy(door, msg.way)]);
      return outcome;
    },
  });
}

/** Stellen der Tür, zu denen eine Sichtlinie frei sein muss, damit man sie absuchen kann. */
const DOOR_SPOTS = [0.25, 0.5, 0.75];
/** So kurz (Kartenpixel) vor der Tür endet die Linie: Die Wand, in der sie sitzt, zählt nicht. */
const SPOT_GAP = 2;

/** Geheimtür in Reichweite und nicht hinter einer anderen Wand? */
function searchable(s: Scene, t: Token, door: Door): boolean {
  if (door.kind !== 'secret' || door.findDc === undefined) return false;
  const reach = (SEARCH_REACH_CELLS + t.size / 2) * s.gridSize;
  if (distanceToSegment(t.x, t.y, doorWall(door)) > reach) return false;
  const others = blockingWalls(
    s.walls,
    s.doors.filter((d) => d.id !== door.id),
  );
  return DOOR_SPOTS.some((k) => {
    const dx = door.x1 + (door.x2 - door.x1) * k - t.x;
    const dy = door.y1 + (door.y2 - door.y1) * k - t.y;
    const len = Math.hypot(dx, dy);
    if (len <= SPOT_GAP) return true;
    const f = (len - SPOT_GAP) / len;
    return !crossesWall(t.x, t.y, t.x + dx * f, t.y + dy * f, others, heightOf(t));
  });
}

/** Suchwurf auswerten: Gefundene Türen werden gewöhnlich, Fallen (auch an Truhen) und Fallgruben sichtbar. Erfolg = etwas gefunden. */
function reveal(
  ctx: SceneCtx,
  s: Scene,
  t: Token,
  total: number,
  target: number | null,
): CheckOutcome {
  const found = s.doors.filter(
    (d) => searchable(s, t, d) && checkOutcome(total, d.findDc, target) === 'success',
  );
  const walls = blockingWalls(s.walls, s.doors);
  const traps = searchableRegions(s.regions, t, s.gridSize, walls)
    .filter((r) => checkOutcome(total, r.dc, target) === 'success')
    .map((r) => r.id);
  const chests = searchableLoot(s.loot, t, s.gridSize, walls)
    .filter((p) => checkOutcome(total, p.dc, target) === 'success')
    .map((p) => p.id);
  if (!found.length && !traps.length && !chests.length) return 'fail';
  const regions = s.regions.map((r) => (traps.includes(r.id) ? { ...r, visible: true } : r));
  const loot = s.loot.map((p) =>
    chests.includes(p.id) ? { ...p, found: true, rev: p.rev + 1 } : p,
  );
  if (traps.length || chests.length)
    ctx.db
      .prepare('UPDATE scenes SET regions = ?, loot = ? WHERE id = ?')
      .run(JSON.stringify(regions), JSON.stringify(loot), s.id);
  saveDoors(
    ctx,
    { ...s, regions, loot },
    found.map((d) => normalizeDoor({ ...d, kind: 'door' })),
  );
  return 'success';
}

function search(ctx: AttemptCtx, msg: SearchMessage): void {
  const token = getOne(ctx.db, 'tokens', toToken, msg.tokenId, ctx.advId);
  const mine = ctx.viewer.role === 'player' && owns(ctx.viewer, token?.ownerPlayerId);
  if (!token || !mine) throw new ActionError('notFound', { what: 'token' });
  const scene = loadScene(ctx, token.sceneId);
  if (!scene || scene.id !== ctx.activeSceneId) throw new ActionError('forbidden');
  attempt(ctx, {
    scene,
    token,
    deed: 'search',
    mode: msg.advantage ?? 'normal',
    settle: (total, target) => reveal(ctx, scene, token, total, target),
  });
}

/**
 * Wiederwurf eines misslungenen Versuchs (nur W20): bewerten und Wirkung nachholen. Nur solange die
 * Figur noch dort steht und die Tür noch zu ist; sonst wirft es, bevor die Marke verbraucht ist.
 */
export function resettleDoor(
  ctx: ChestTrapCtx,
  note: AttemptNote,
  total: number,
  dc: number | undefined,
): CheckOutcome {
  const gone = (): never => {
    throw new ActionError('rerollGone');
  };
  if (getAdventure(ctx.db, ctx.advId)?.paused) throw new ActionError('gamePaused');
  const token = getOne(ctx.db, 'tokens', toToken, note.tokenId, ctx.advId) ?? gone();
  const scene = loadScene(ctx, note.sceneId) ?? gone();
  const stayed = token.sceneId === scene.id && token.x === note.x && token.y === note.y;
  const mine =
    token.ownerPlayerId === note.playerId ||
    (!!token.ownerPlayerId &&
      standIns(ctx.db, ctx.advId).get(token.ownerPlayerId) === note.playerId);
  const here = ctx.rooms.sceneOfPlayer(ctx.advId, note.playerId) === scene.id;
  if (!stayed || !mine || !here || isUnable(token)) return gone();
  if (note.deed === 'search') return reveal(ctx, scene, token, total, null);
  if (note.lootId)
    return resettleChest(ctx, scene, token, note.lootId, note.deed, total, dc) ?? gone();
  const door = scene.doors.find((d) => d.id === note.doorId) ?? gone();
  if (note.deed === 'disarm' || door.kind === 'secret' || !doorWays(door).includes(note.deed))
    return gone();
  const outcome = checkOutcome(total, dc, null);
  if (outcome === 'success') saveDoors(ctx, scene, [openedBy(door, note.deed)]);
  return outcome;
}

export function handleDoor(ctx: AttemptCtx, msg: DoorMessage): void {
  const isGm = ctx.viewer.role === 'gm';
  switch (msg.type) {
    case 'door.toggle':
      return isGm ? gmDoor(ctx, msg) : playerToggle(ctx, msg.sceneId, msg.id, msg.open);
    case 'door.update':
      if (!isGm) throw new ActionError('forbidden');
      return gmDoor(ctx, msg);
    case 'door.try':
    case 'door.search':
      // Die SL öffnet und deckt direkt auf.
      if (isGm) throw new ActionError('forbidden');
      return msg.type === 'door.try' ? tryDoor(ctx, msg) : search(ctx, msg);
  }
}
