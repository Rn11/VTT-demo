import {
  DRAWING_MAX_PER_SCENE,
  MAX_PREFABS,
  PROPS_MAX,
  SCENE_LIGHTS_MAX,
  REGIONS_MAX,
  boundsCenter,
  clampEdge,
  drawingBounds,
  nextFreeName,
  pointBounds,
  prefabAnchor,
  prefabToken,
  propBounds,
  remapProps,
  remapLevers,
  type LeverKind,
  tokenBounds,
  unionBounds,
  validDrawingShape,
  type Character,
  type ClientMessage,
  type Condition,
  type Drawing,
  type Prefab,
  type Region,
  type Scene,
  type SceneProp,
  type SceneLight,
  type Token,
} from '@vtt/shared';
import { newId, tx, type Db } from './db';
import { getOne, toCharacter, toDrawing, toPrefab, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ownShapes } from './forms';
import { importedKnowledge } from './knowledge';
import { insertPrefab, loadPrefabData, prefabDataSchema, type PrefabData } from './prefabData';
import { releasePortrait } from './portrait';
import { insertCopy, takenNames } from './tokenGroup';
import { ActionError } from './actions';

/**
 * Bausteine (nur SL): Figuren samt Bogen und Licht, Zeichnungen, Regionen, Objekte und feste Lichter
 * einer Szene als Vorlage speichern und beliebig oft setzen. Die Vorlage ist eine eigene Kopie; spätere Änderungen
 * oder Löschen des Originals berühren sie nicht. Nicht dabei: Figuren der Spieler, Begleiter,
 * Beschworenes und laufende Zauber.
 */

export type PrefabMessage = Extract<ClientMessage, { type: `prefab.${string}` }>;
type CreateMessage = Extract<PrefabMessage, { type: 'prefab.create' }>;
type PlaceMessage = Extract<PrefabMessage, { type: 'prefab.place' }>;

interface PrefabCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

const bool = (v: boolean | undefined) => (v ? 1 : 0);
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
  const own = ownShapes(db, {
    tokens: picked.map((p) => p.token),
    characters: [...sheets.values()],
  });
  const regionIds = new Set(msg.regionIds);
  const propIds = new Set(msg.propIds);
  const lightIds = new Set(msg.lightIds);
  return {
    tokens: own.tokens,
    sheets: own.characters,
    drawings: unique(msg.drawingIds).flatMap((id) =>
      here(getOne(db, 'drawings', toDrawing, id, advId)),
    ),
    regions: scene.regions.filter((r) => regionIds.has(r.id)),
    props: scene.props.filter((p) => propIds.has(p.id)),
    lights: scene.lights.filter((l) => lightIds.has(l.id)),
  };
}

/** Teile auf die Setzstelle beziehen und in Felder umrechnen. */
function toData(scene: Scene, parts: Parts): PrefabData {
  const g = scene.gridSize;
  const { tokens, sheets, drawings, regions, props, lights } = parts;
  const bounds = unionBounds([
    ...tokens.map((t) => tokenBounds(t, g)),
    ...drawings.map(drawingBounds),
    ...regions.map((r) => pointBounds(r.points)),
    ...props.map(propBounds),
    ...lights.map((l) => pointBounds([l.x, l.y])),
  ]);
  const anchor = prefabAnchor(boundsCenter(bounds), scene);
  const cx = (x: number) => toCells(x - anchor.x, g);
  const cy = (y: number) => toCells(y - anchor.y, g);
  const points = (list: readonly number[]) => list.map((v, i) => (i % 2 === 0 ? cx(v) : cy(v)));
  const sheetNo = new Map(sheets.map((c, i) => [c.id, i]));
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
      ...t,
      x: cx(t.x),
      y: cy(t.y),
      conditions: calm(t.conditions),
      sheet: (t.characterId && sheetNo.get(t.characterId)) ?? null,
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
      ...p,
      x: cx(p.x),
      y: cy(p.y),
      w: toCells(p.w, g),
      h: toCells(p.h, g),
    })),
    lights: lights.map((l) => ({ ...l, x: cx(l.x), y: cy(l.y), built: undefined })),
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
  const { tokens, drawings, regions, props, lights } = parts;
  if (![tokens, drawings, regions, props, lights].some((list) => list.length > 0))
    throw new ActionError('prefabEmpty');
  const id = insertPrefab(db, advId, msg.name, toData(scene, parts));
  rooms.broadcastCreated(advId, 'prefab', prefabOf(ctx, id));
}

/* --- Setzen --- */

interface Spot {
  scene: Scene;
  /** Feldmaß in Kartenpixel der Zielszene. */
  x(cells: number): number;
  y(cells: number): number;
}

/** Vorhandene Datei dieses Abenteuers, sonst keine (inzwischen gelöscht). */
function liveAsset({ db, advId }: PrefabCtx, id: string | null | undefined, kind: string) {
  if (!id) return null;
  const known = db
    .prepare('SELECT 1 FROM assets WHERE id = ? AND adventure_id = ? AND kind = ?')
    .get(id, advId, kind);
  return known ? id : null;
}

/** Figuren mit eigenen Bögen (eigene LP) und freien Namen („Goblin 2“) einfügen. */
function placeTokens(ctx: PrefabCtx, spot: Spot, data: PrefabData) {
  const { db, advId } = ctx;
  const taken = takenNames(db, advId);
  const freshName = (name: string): string => {
    if (!name) return name;
    const next = nextFreeName(name, taken);
    taken.add(next);
    return next;
  };
  const sheetIds = new Map<number, string>();
  const placeSheet = (no: number, tokenName: string): string | null => {
    const known = sheetIds.get(no);
    if (known) return known;
    const c = data.sheets[no];
    if (!c) return null;
    const id = insertCopy(db, 'characters', {
      adventure_id: advId,
      // Namenlose Figur bleibt namenlos: Spieler sähen sonst den Namen des Bogens.
      name: tokenName || freshName(c.name),
      template_id: c.templateId,
      data: JSON.stringify(c.values),
      custom: JSON.stringify(c.custom),
      quick_rolls: JSON.stringify(c.quickRolls),
      items: JSON.stringify(c.items),
      conditions: JSON.stringify(c.conditions),
      portrait: liveAsset(ctx, c.portrait, 'image'),
    });
    sheetIds.set(no, id);
    return id;
  };
  const tokenIds = data.tokens.map((t) => {
    const name = freshName(t.name);
    return insertCopy(db, 'tokens', {
      adventure_id: advId,
      scene_id: spot.scene.id,
      character_id: t.sheet === null ? null : placeSheet(t.sheet, name),
      name,
      asset_id: liveAsset(ctx, t.assetId, 'image'),
      color: t.color,
      stance: t.stance ?? 'none',
      x: spot.x(t.x),
      y: spot.y(t.y),
      size: t.size,
      elevation: t.elevation ?? 0,
      hidden: bool(t.hidden),
      hp: t.hp ?? null,
      hp_max: t.hpMax ?? null,
      hp_temp: t.hpTemp || null,
      hp_visible: bool(t.hpVisible),
      knowledge: importedKnowledge(t.knowledge),
      conditions: JSON.stringify(t.conditions ?? []),
      locked: bool(t.locked),
      rideable: bool(!!t.rideable),
      light: t.light ?? 0,
      burn: t.burn ? JSON.stringify(t.burn) : null,
      darkvision: t.darkvision ?? 0,
      blindsight: t.blindsight ?? 0,
      tremorsense: t.tremorsense ?? 0,
      truesight: t.truesight ?? 0,
    });
  });
  return { tokenIds, sheetIds: [...sheetIds.values()] };
}

const mapPoints = (spot: Spot, points: readonly number[]) =>
  points.map((v, i) => (i % 2 === 0 ? spot.x(v) : spot.y(v)));

function placeDrawings({ db, advId }: PrefabCtx, spot: Spot, data: PrefabData): string[] {
  const { n } = db
    .prepare('SELECT COUNT(*) AS n FROM drawings WHERE scene_id = ?')
    .get(spot.scene.id) as { n: number };
  if (data.drawings.length && Number(n) + data.drawings.length > DRAWING_MAX_PER_SCENE)
    throw new ActionError('tooManyDrawings');
  return data.drawings
    .map((d) => ({ ...d, points: mapPoints(spot, d.points) }))
    .filter(validDrawingShape)
    .map((d) =>
      insertCopy(db, 'drawings', {
        adventure_id: advId,
        scene_id: spot.scene.id,
        author_id: 'gm',
        kind: d.kind,
        points: JSON.stringify(d.points),
        color: d.color,
        width: d.width,
        text: d.text,
        gm_only: bool(d.gmOnly),
      }),
    );
}

/** Neue IDs dessen, woran Hebel im Baustein hängen können. */
type PlacedIds = Partial<Record<LeverKind, ReadonlyMap<string, string>>>;

function placeRegions(ctx: PrefabCtx, spot: Spot, data: PrefabData, placed: PlacedIds): void {
  if (!data.regions.length) return;
  const { scene } = spot;
  if (scene.regions.length + data.regions.length > REGIONS_MAX)
    throw new ActionError('tooManyRegions');
  const added = data.regions.map((r): Region => ({
    ...r,
    id: placed.region?.get(r.id) ?? newId(),
    points: mapPoints(spot, r.points),
    targetId: (r.targetId && placed.region?.get(r.targetId)) || null,
    soundId: liveAsset(ctx, r.soundId, 'audio'),
  }));
  ctx.db
    .prepare('UPDATE scenes SET regions = ? WHERE id = ?')
    .run(JSON.stringify([...scene.regions, ...added]), scene.id);
}

function placeProps(ctx: PrefabCtx, spot: Spot, data: PrefabData, placed: PlacedIds): void {
  if (!data.props.length) return;
  const { scene } = spot;
  if (scene.props.length + data.props.length > PROPS_MAX) throw new ActionError('tooManyProps');
  const images = remapProps(data.props, (id) => liveAsset(ctx, id, 'image'));
  const added = remapLevers(images, (kind, id) => placed[kind]?.get(id)).map((p): SceneProp => ({
    ...p,
    id: newId(),
    x: spot.x(p.x),
    y: spot.y(p.y),
    w: clampEdge(p.w * scene.gridSize),
    h: clampEdge(p.h * scene.gridSize),
  }));
  ctx.db
    .prepare('UPDATE scenes SET props = ? WHERE id = ?')
    .run(JSON.stringify([...scene.props, ...added]), scene.id);
}

function placeLights(ctx: PrefabCtx, spot: Spot, data: PrefabData, placed: PlacedIds): void {
  if (!data.lights.length) return;
  const { scene } = spot;
  if (scene.lights.length + data.lights.length > SCENE_LIGHTS_MAX)
    throw new ActionError('tooManySceneLights');
  const added = data.lights.map((l): SceneLight => ({
    ...l,
    id: placed.light?.get(l.id) ?? newId(),
    x: spot.x(l.x),
    y: spot.y(l.y),
  }));
  ctx.db
    .prepare('UPDATE scenes SET lights = ? WHERE id = ?')
    .run(JSON.stringify([...scene.lights, ...added]), scene.id);
}

function place(ctx: PrefabCtx, msg: PlaceMessage): void {
  const { db, rooms, advId } = ctx;
  const data = loadPrefabData(db, advId, msg.id);
  if (!data) throw new ActionError('notFound', { what: 'prefab' });
  const scene = sceneOf(ctx, msg.sceneId);
  const at = prefabAnchor(msg, scene);
  const spot: Spot = {
    scene,
    x: (c) => Math.round(at.x + c * scene.gridSize),
    y: (c) => Math.round(at.y + c * scene.gridSize),
  };
  const placed = tx(db, () => {
    const { tokenIds, sheetIds } = placeTokens(ctx, spot, data);
    const drawingIds = placeDrawings(ctx, spot, data);
    const fresh = (list: readonly { id: string }[]) => new Map(list.map((x) => [x.id, newId()]));
    const ids: PlacedIds = { region: fresh(data.regions), light: fresh(data.lights) };
    placeRegions(ctx, spot, data, ids);
    placeProps(ctx, spot, data, ids);
    placeLights(ctx, spot, data, ids);
    return { tokenIds, sheetIds, drawingIds };
  });
  // Nur wer es sieht, erfährt davon (verdeckte Figuren, SL-Zeichnungen, vorbereitete Szenen).
  for (const id of placed.sheetIds)
    rooms.broadcastCreated(advId, 'character', getOne(db, 'characters', toCharacter, id, advId)!);
  for (const id of placed.tokenIds)
    rooms.broadcastCreated(advId, 'token', getOne(db, 'tokens', toToken, id, advId)!);
  for (const id of placed.drawingIds)
    rooms.broadcastCreated(advId, 'drawing', getOne(db, 'drawings', toDrawing, id, advId)!);
  if (data.regions.length || data.props.length || data.lights.length)
    rooms.broadcastEntity(advId, 'scene', sceneOf(ctx, scene.id));
}

/* --- Nachrichten --- */

function sceneOf({ db, advId }: PrefabCtx, id: string): Scene {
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
      return place(ctx, msg);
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
