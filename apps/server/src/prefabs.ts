import {
  MAX_PREFABS,
  boundsCenter,
  doorWall,
  drawingBounds,
  pointBounds,
  prefabAnchor,
  prefabToken,
  propBounds,
  tokenBounds,
  unionBounds,
  wallLine,
  withTop,
  type Character,
  type ClientMessage,
  type Condition,
  type Door,
  type Drawing,
  type LootPile,
  type Pin,
  type Prefab,
  type Region,
  type Scene,
  type SceneProp,
  type SceneLight,
  type Token,
  type Wall,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter, toDrawing, toPrefab, toScene, toToken, editionOf } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ownShapes } from './forms';
import { insertPrefab, loadPrefabData, prefabDataSchema, type PrefabData } from './prefabData';
import { releasePortrait } from './portrait';
import { placePrefab } from './prefabPlace';
import { ActionError } from './actions';

/**
 * Bausteine (nur SL): Figuren samt Bogen und Licht, Zeichnungen, Regionen, Objekte, Lichter, Wände,
 * Türen, Kartennotizen und Beute einer Szene als Vorlage speichern und beliebig oft setzen
 * (prefabPlace.ts). Die Vorlage ist eine eigene Kopie; spätere Änderungen
 * oder Löschen des Originals berühren sie nicht. Nicht dabei: Figuren der Spieler, Begleiter,
 * Beschworenes und laufende Zauber.
 */

export type PrefabMessage = Extract<ClientMessage, { type: `prefab.${string}` }>;
type CreateMessage = Extract<PrefabMessage, { type: 'prefab.create' }>;

export interface PrefabCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

/** Feldbruchteile: fein genug für die größte Rasterweite. */
const toCells = (px: number, gridSize: number) => Math.round((px / gridSize) * 10_000) / 10_000;
/** Konzentration gehört zum laufenden Zauber des Originals. */
const calm = (list: readonly Condition[] | undefined): Condition[] =>
  (list ?? []).filter((c) => c !== 'concentrating');

/* --- Speichern --- */

interface Parts {
  tokens: Token[];
  sheets: Character[];
  drawings: Drawing[];
  regions: Region[];
  props: SceneProp[];
  lights: SceneLight[];
  walls: Wall[];
  doors: Door[];
  pins: Pin[];
  loot: LootPile[];
}

function collect({ db, advId }: PrefabCtx, scene: Scene, msg: CreateMessage): Parts {
  const here = <T extends { sceneId: string }>(item: T | null): T[] =>
    item?.sceneId === scene.id ? [item] : [];
  const unique = (ids: readonly string[]) => [...new Set(ids)];
  const sheetOf = (t: Token) =>
    t.characterId ? getOne(db, 'characters', toCharacter, t.characterId, advId) : null;
  const picked = unique(msg.tokenIds)
    .flatMap((id) => here(getOne(db, 'tokens', toToken, id, advId)))
    .map((token) => ({ token, sheet: sheetOf(token) }))
    .filter(({ token, sheet }) => prefabToken(token, sheet));
  const sheets = new Map(
    picked.flatMap(({ sheet }) => (sheet ? [[sheet.id, sheet] as const] : [])),
  );
  // Verwandelte NSC gehen in eigener Gestalt mit.
  const own = ownShapes(db, editionOf({ db, advId }), {
    tokens: picked.map((p) => p.token),
    characters: [...sheets.values()],
  });
  const among = <T extends { id: string }>(list: readonly T[], ids: readonly string[]): T[] => {
    const wanted = new Set(ids);
    return list.filter((x) => wanted.has(x.id));
  };
  const lines = new Set(msg.walls.map(String));
  return {
    tokens: own.tokens,
    sheets: own.characters,
    drawings: unique(msg.drawingIds).flatMap((id) =>
      here(getOne(db, 'drawings', toDrawing, id, advId)),
    ),
    regions: among(scene.regions, msg.regionIds),
    props: among(scene.props, msg.propIds),
    lights: among(scene.lights, msg.lightIds),
    walls: scene.walls.filter((w) => lines.has(String(wallLine(w)))),
    doors: among(scene.doors, msg.doorIds),
    pins: among(scene.pins, msg.pinIds),
    loot: among(scene.loot, msg.lootIds),
  };
}

/** Teile auf die Setzstelle beziehen und in Felder umrechnen. */
function toData(scene: Scene, parts: Parts): PrefabData {
  const g = scene.gridSize;
  const { tokens, sheets, drawings, regions, props, lights, walls, doors, pins, loot } = parts;
  const bounds = unionBounds([
    ...tokens.map((t) => tokenBounds(t, g)),
    ...drawings.map(drawingBounds),
    ...regions.map((r) => pointBounds(r.points)),
    ...props.map(propBounds),
    ...[...lights, ...pins, ...loot].map((p) => pointBounds([p.x, p.y])),
    ...[...walls, ...doors.map(doorWall)].map((w) => pointBounds(wallLine(w))),
  ]);
  const anchor = prefabAnchor(boundsCenter(bounds), scene);
  const cx = (x: number) => toCells(x - anchor.x, g);
  const cy = (y: number) => toCells(y - anchor.y, g);
  const points = (list: readonly number[]) => list.map((v, i) => (i % 2 === 0 ? cx(v) : cy(v)));
  const sheetNo = new Map(sheets.map((c, i) => [c.id, i]));
  const at = <T extends { x: number; y: number }>(o: T): T => ({ ...o, x: cx(o.x), y: cy(o.y) });
  const tokenNo = new Map(tokens.map((t, i) => [t.id, i]));
  const kept = new Set(regions.map((r) => r.id));
  return prefabDataSchema.parse({
    box: {
      x: cx(bounds.left),
      y: cy(bounds.top),
      w: toCells(bounds.right - bounds.left, g),
      h: toCells(bounds.bottom - bounds.top, g),
    },
    sheets: sheets.map((c) => ({ ...c, conditions: calm(c.conditions) })),
    tokens: tokens.map((t) => ({
      ...at(t),
      conditions: calm(t.conditions),
      sheet: (t.characterId && sheetNo.get(t.characterId)) ?? null,
      carrier: t.carrier ? tokenNo.get(t.carrier) : undefined,
    })),
    drawings: drawings.map((d) => ({
      ...d,
      points: points(d.points),
    })),
    regions: regions.map((r) => ({
      ...r,
      points: points(r.points),
      targetId: r.targetId && kept.has(r.targetId) ? r.targetId : null,
    })),
    props: props.map((p) => ({
      ...at(p),
      w: toCells(p.w, g),
      h: toCells(p.h, g),
    })),
    lights: lights.map((l) => ({ ...at(l), built: undefined })),
    walls: walls.map((w) => withTop([cx(w[0]), cy(w[1]), cx(w[2]), cy(w[3])], w[4])),
    // Dass jemand am Schloss gerüttelt hat, gehört zum Original.
    doors: doors.map((d) => ({
      ...d,
      x1: cx(d.x1),
      y1: cy(d.y1),
      x2: cx(d.x2),
      y2: cy(d.y2),
      known: undefined,
    })),
    pins: pins.map(at),
    loot: loot.map(at),
  });
}

function create(ctx: PrefabCtx, msg: CreateMessage): void {
  const { db, rooms, advId } = ctx;
  const scene = sceneOf(ctx, msg.sceneId);
  const { n } = db
    .prepare('SELECT COUNT(*) AS n FROM prefabs WHERE adventure_id = ?')
    .get(advId) as { n: number };
  if (Number(n) >= MAX_PREFABS) throw new ActionError('tooManyPrefabs');
  const parts = collect(ctx, scene, msg);
  if (Object.values(parts).every((list) => list.length === 0)) throw new ActionError('prefabEmpty');
  const id = insertPrefab(db, advId, msg.name, toData(scene, parts));
  rooms.broadcastCreated(advId, 'prefab', prefabOf(ctx, id));
}

/* --- Nachrichten --- */

export function sceneOf({ db, advId }: PrefabCtx, id: string): Scene {
  const scene = getOne(db, 'scenes', toScene, id, advId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  return scene;
}

function prefabOf({ db, advId }: PrefabCtx, id: string): Prefab {
  const prefab = getOne(db, 'prefabs', toPrefab, id, advId);
  if (!prefab) throw new ActionError('notFound', { what: 'prefab' });
  return prefab;
}

export function handlePrefab(ctx: PrefabCtx & { viewer: Viewer }, msg: PrefabMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  if (viewer.role !== 'gm') throw new ActionError('forbidden');
  switch (msg.type) {
    case 'prefab.create':
      return create(ctx, msg);
    case 'prefab.place':
      return placePrefab(ctx, msg);
    case 'prefab.rename':
      prefabOf(ctx, msg.id);
      db.prepare('UPDATE prefabs SET name = ? WHERE id = ?').run(msg.name, msg.id);
      return rooms.broadcastCreated(advId, 'prefab', prefabOf(ctx, msg.id));
    case 'prefab.delete': {
      const prefab = prefabOf(ctx, msg.id);
      const data = loadPrefabData(db, advId, msg.id);
      db.prepare('DELETE FROM prefabs WHERE id = ?').run(msg.id);
      rooms.broadcastRemoveVisible(advId, 'prefab', prefab);
      // Porträts, die nur noch der Baustein brauchte.
      for (const c of data?.sheets ?? []) releasePortrait(ctx, c.portrait);
      return;
    }
  }
}
