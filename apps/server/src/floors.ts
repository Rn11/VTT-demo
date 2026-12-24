import {
  FLOOR_MAX,
  FLOOR_MIN,
  floorsOf,
  gridTransfer,
  sameBuilding,
  type ClientMessage,
  type Scene,
  type SceneLevel,
  type Token,
} from '@vtt/shared';
import { refreshSceneAudio } from './audio';
import { newId, tx, type Db } from './db';
import { allScenes, getAdventure, getOne, toCharacter, toPlayer, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';
import { forgetMoves } from './moveHistory';
import { carriedTo, ridersOn } from './carry';
import { standIns } from './standIn';

/**
 * Stockwerke: Szenen eines Gebäudes verwalten (nur SL) und Figuren zwischen ihnen versetzen
 * (SL direkt, alle über Treppen-Regionen). Der Spieler folgt seiner Figur auf das Stockwerk
 * wie bei einer aufgeteilten Gruppe (`players.scene_id`).
 */

export type FloorMessage = Extract<ClientMessage, { type: `floor.${string}` }>;

interface FloorCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

type Point = { x: number; y: number };

function setLevel(ctx: FloorCtx, sceneId: string, level: SceneLevel | null): void {
  ctx.db
    .prepare('UPDATE scenes SET building = ?, floor = ? WHERE id = ? AND adventure_id = ?')
    .run(level?.building ?? null, level?.floor ?? 0, sceneId, ctx.advId);
}

function announce(ctx: FloorCtx, ids: readonly string[]): void {
  for (const id of ids) {
    const s = getOne(ctx.db, 'scenes', toScene, id, ctx.advId);
    if (s) ctx.rooms.broadcastEntity(ctx.advId, 'scene', s);
  }
}

/** Gebäude der Szene; eine eigenständige Szene wird sein Erdgeschoss (`changed` = neu angelegt). */
function buildingOf(
  ctx: FloorCtx,
  s: Scene,
): { floors: Scene[]; building: string; isNew: boolean } {
  if (s.level)
    return {
      floors: floorsOf(allScenes(ctx.db, ctx.advId), s),
      building: s.level.building,
      isNew: false,
    };
  const level = { building: newId(), floor: 0 };
  setLevel(ctx, s.id, level);
  return { floors: [{ ...s, level }], building: level.building, isNew: true };
}

/** Bleibt nur ein Stockwerk übrig, ist es wieder eine eigenständige Szene. */
export function dissolveSingleFloor(ctx: FloorCtx, level: SceneLevel | undefined): void {
  if (!level) return;
  const rest = floorsOf(allScenes(ctx.db, ctx.advId), { level });
  if (rest.length !== 1) return;
  setLevel(ctx, rest[0]!.id, null);
  announce(ctx, [rest[0]!.id]);
}

function addFloor(ctx: FloorCtx, s: Scene, where: 'above' | 'below', name: string): void {
  const id = newId();
  const { isNew } = tx(ctx.db, () => {
    const b = buildingOf(ctx, s);
    const floor =
      where === 'above' ? b.floors[0]!.level!.floor + 1 : b.floors.at(-1)!.level!.floor - 1;
    if (floor > FLOOR_MAX || floor < FLOOR_MIN) throw new ActionError('tooManyFloors');
    const max = ctx.db
      .prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM scenes WHERE adventure_id = ?')
      .get(ctx.advId) as { m: number };
    // Raster, Maße und Dunkelheit wie das Stockwerk, von dem aus angelegt wird.
    ctx.db
      .prepare(
        `INSERT INTO scenes (id, adventure_id, name, sort, building, floor, map_width, map_height,
           grid_size, grid_offset_x, grid_offset_y, grid_visible, grid_type, grid_distance, grid_unit,
           darkness)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        ctx.advId,
        name,
        Number(max.m) + 1,
        b.building,
        floor,
        s.mapWidth,
        s.mapHeight,
        s.gridSize,
        s.gridOffsetX,
        s.gridOffsetY,
        s.gridVisible ? 1 : 0,
        s.gridType,
        s.gridDistance,
        s.gridUnit,
        s.darkness,
      );
    return b;
  });
  announce(ctx, isNew ? [s.id, id] : [id]);
}

function linkFloor(ctx: FloorCtx, s: Scene, to: Scene | null): void {
  if (to && (to.id === s.id || sameBuilding(s, to))) return;
  if (!to && !s.level) return;
  const isNew = tx(ctx.db, () => {
    if (!to) {
      setLevel(ctx, s.id, null);
      return false;
    }
    const b = buildingOf(ctx, to);
    const floor = b.floors[0]!.level!.floor + 1;
    if (floor > FLOOR_MAX) throw new ActionError('tooManyFloors');
    setLevel(ctx, s.id, { building: b.building, floor });
    return b.isNew;
  });
  announce(ctx, to && isNew ? [to.id, s.id] : [s.id]);
  dissolveSingleFloor(ctx, s.level);
}

function shiftFloor(ctx: FloorCtx, s: Scene, dir: 'up' | 'down'): void {
  const floors = floorsOf(allScenes(ctx.db, ctx.advId), s);
  const i = floors.findIndex((f) => f.id === s.id);
  const other = floors[dir === 'up' ? i - 1 : i + 1];
  if (i < 0 || !other) return;
  tx(ctx.db, () => {
    setLevel(ctx, s.id, other.level!);
    setLevel(ctx, other.id, s.level!);
  });
  announce(ctx, [s.id, other.id]);
}

/** Vertrauter, Beschworenes oder Begleiter: der Spieler folgt lieber seiner Hauptfigur. */
function isSidekick(ctx: FloorCtx, t: Token): boolean {
  if (t.summon) return true;
  const sheet = t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
    : null;
  return !!sheet?.companionOf;
}

/** Steht auf der Szene noch eine Figur, die der Spieler als Vertreter führt? */
const leadsForOthers = (ctx: FloorCtx, playerId: string, sceneId: string): boolean =>
  ctx.db
    .prepare(
      `SELECT 1 FROM tokens JOIN players ON players.id = tokens.owner_player_id
       WHERE tokens.scene_id = ? AND tokens.hidden = 0 AND players.absence = ?`,
    )
    .get(sceneId, playerId) !== undefined;

/** Folgt der Spieler dieser Figur auf ihre neue Szene? */
function followsToken(ctx: FloorCtx, playerId: string, before: Token): boolean {
  if (before.hidden || ctx.rooms.sceneOfPlayer(ctx.advId, playerId) !== before.sceneId)
    return false;
  // Führt er auf der alten Szene noch eine vertretene Figur, bleibt er, bis auch sie gegangen ist.
  if (leadsForOthers(ctx, playerId, before.sceneId)) return false;
  if (!isSidekick(ctx, before)) return true;
  const left = ctx.db
    .prepare('SELECT 1 FROM tokens WHERE scene_id = ? AND owner_player_id = ? AND hidden = 0')
    .get(before.sceneId, playerId);
  return !left;
}

/** Ein Vertreter geht erst mit, wenn auf der alten Szene keine Figur mehr steht, die er führt. */
function standInFollows(ctx: FloorCtx, by: string, before: Token): boolean {
  if (before.hidden || ctx.rooms.sceneOfPlayer(ctx.advId, by) !== before.sceneId) return false;
  return !ctx.db
    .prepare(
      `SELECT 1 FROM tokens JOIN players ON players.id = tokens.owner_player_id
       WHERE tokens.scene_id = ? AND tokens.hidden = 0 AND (players.id = ? OR players.absence = ?)`,
    )
    .get(before.sceneId, by, by);
}

function storePlayerScene(ctx: FloorCtx, playerId: string, sceneId: string): void {
  // Aktive Szene = „mit der Gruppe“: kein eigener Eintrag.
  const active = getAdventure(ctx.db, ctx.advId)?.activeSceneId ?? null;
  ctx.db
    .prepare('UPDATE players SET scene_id = ? WHERE id = ? AND adventure_id = ?')
    .run(sceneId === active ? null : sceneId, playerId, ctx.advId);
  refreshSceneAudio(ctx);
}

/** Neue Szene eines Spielers melden (SL) und ihm den Gesamtzustand dort schicken. */
function announcePlayerScene(ctx: FloorCtx, playerId: string): void {
  const player = getOne(ctx.db, 'players', toPlayer, playerId, ctx.advId);
  if (player) ctx.rooms.broadcastEntity(ctx.advId, 'player', player);
  ctx.rooms.resyncPlayer(ctx.advId, playerId);
}

/**
 * Zuschauer führen keine Figur: Verlässt die letzte Spielerfigur ihr Stockwerk, gehen sie mit,
 * sonst sähen sie nur noch eine leere Karte.
 */
function storeSpectatorScenes(ctx: FloorCtx, from: string, to: string): string[] {
  const left = ctx.db
    .prepare(
      `SELECT 1 FROM tokens JOIN players ON players.id = tokens.owner_player_id
       WHERE tokens.scene_id = ? AND tokens.hidden = 0 AND players.spectator = 0`,
    )
    .get(from);
  if (left) return [];
  const sceneOf = ctx.rooms.sceneResolver(ctx.advId);
  const watching = (
    ctx.db
      .prepare('SELECT id FROM players WHERE adventure_id = ? AND spectator = 1')
      .all(ctx.advId) as { id: string }[]
  ).filter(({ id }) => sceneOf(id) === from);
  for (const { id } of watching) storePlayerScene(ctx, id, to);
  return watching.map(({ id }) => id);
}

/**
 * Figur hat (schon gespeichert) die Szene gewechselt: Spieler nachziehen und verteilen. Wer auf
 * dem alten Stockwerk bleibt, sieht sie verschwinden; ihr Ziel erfährt er nicht.
 */
export function announceFloorChange(ctx: FloorCtx, before: Token, after: Token): void {
  forgetMoves(ctx.advId, after.id);
  const playerId = after.ownerPlayerId;
  // Erst alle Szenen speichern, dann verteilen: Mitgehende verlieren die Figur sonst kurz aus der
  // Sicht (und Auswahl), und der Ankunftsort gälte im Dunkeln nicht als erkundet.
  const owner = playerId !== null && followsToken(ctx, playerId, before) ? [playerId] : [];
  const by = playerId === null ? undefined : standIns(ctx.db, ctx.advId).get(playerId);
  if (by && standInFollows(ctx, by, before)) owner.push(by);
  for (const id of owner) storePlayerScene(ctx, id, after.sceneId);
  const spectators =
    playerId !== null && !before.hidden
      ? storeSpectatorScenes(ctx, before.sceneId, after.sceneId)
      : [];
  ctx.rooms.broadcastEntity(ctx.advId, 'token', after);
  for (const id of new Set([...owner, ...spectators])) announcePlayerScene(ctx, id);
}

/** Figur auf ein anderes Stockwerk setzen; sie landet dort am Boden, wer auf ihr sitzt, kommt mit. */
export function moveToFloor(ctx: FloorCtx, t: Token, target: Scene, at: Point): void {
  const x = Math.min(Math.max(Math.round(at.x), 0), target.mapWidth);
  const y = Math.min(Math.max(Math.round(at.y), 0), target.mapHeight);
  const from = getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
  const scale = from ? target.gridSize / from.gridSize : 1;
  const riders = ridersOn(ctx, t);
  const landed = [
    { ...t, x, y, carrier: null },
    ...carriedTo(riders, t, { x, y }, target, scale).map((r) => ({ ...r, carrier: r.carrier! })),
  ];
  const put = ctx.db.prepare(
    'UPDATE tokens SET scene_id = ?, x = ?, y = ?, elevation = 0, carrier = ? WHERE id = ?',
  );
  for (const r of landed) put.run(target.id, r.x, r.y, r.carrier, r.id);
  for (const before of [t, ...riders])
    announceFloorChange(ctx, before, getOne(ctx.db, 'tokens', toToken, before.id, ctx.advId)!);
}

export function handleFloor(ctx: FloorCtx & { viewer: Viewer }, msg: FloorMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const scene = (id: string): Scene => {
    const s = getOne(ctx.db, 'scenes', toScene, id, ctx.advId);
    if (!s) throw new ActionError('notFound', { what: 'scene' });
    return s;
  };
  const s = scene(msg.sceneId);
  switch (msg.type) {
    case 'floor.add':
      return addFloor(ctx, s, msg.where, msg.name);
    case 'floor.link':
      return linkFloor(ctx, s, msg.to ? scene(msg.to) : null);
    case 'floor.shift':
      return shiftFloor(ctx, s, msg.dir);
    case 'floor.token': {
      const t = getOne(ctx.db, 'tokens', toToken, msg.id, ctx.advId);
      if (!t) throw new ActionError('notFound', { what: 'token' });
      if (t.sceneId === s.id) return;
      const from = scene(t.sceneId);
      if (!sameBuilding(from, s)) throw new ActionError('notSameBuilding');
      // Gleiches Feld, auch wenn die Karten andere Rastergröße oder anderen Versatz haben.
      const k = gridTransfer(from, s);
      return moveToFloor(ctx, t, s, { x: t.x * k.scale + k.x, y: t.y * k.scale + k.y });
    }
  }
}
