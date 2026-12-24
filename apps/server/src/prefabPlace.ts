import {
  mapLookImages,
  DRAWING_MAX_PER_SCENE,
  LOOT_MAX,
  MAX_DOORS,
  MAX_WALLS,
  PINS_MAX,
  PROPS_MAX,
  REGIONS_MAX,
  SCENE_LIGHTS_MAX,
  clampEdge,
  doorWall,
  nextFreeName,
  normalizeDoor,
  prefabAnchor,
  remapLevers,
  remapProps,
  snapTurn,
  validDrawingShape,
  withTop,
  type LeverKind,
  type LootPile,
  type Pin,
  type Region,
  type Scene,
  type SceneLight,
  type SceneProp,
  type Wall,
} from '@vtt/shared';
import { linkCarriers } from './carry';
import { looksColumn, renameLooks } from './looks';
import { newId, tx } from './db';
import { noteLoot } from './history';
import { importedKnowledge } from './knowledge';
import { handoutExists } from './pinHandouts';
import { loadPrefabData, type PrefabData } from './prefabData';
import { sceneOf, type PrefabCtx, type PrefabMessage } from './prefabs';
import { turnPrefab } from './prefabTurn';
import { getOne, toCharacter, toDrawing, toToken } from './repo';
import { insertCopy, takenNames } from './tokenGroup';
import { ActionError } from './actions';

/** Baustein (prefabs.ts) in eine Szene setzen: ganz oder gar nicht, jedes Teil mit neuer ID. */

type PlaceMessage = Extract<PrefabMessage, { type: 'prefab.place' }>;

const bool = (v: boolean | undefined) => (v ? 1 : 0);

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
      looks: looksColumn(
        t.looks &&
          renameLooks(
            mapLookImages(t.looks, (id) => liveAsset(ctx, id, 'image')),
            name,
            freshName,
          ),
      ),
      light: t.light ?? 0,
      burn: t.burn ? JSON.stringify(t.burn) : null,
      darkvision: t.darkvision ?? 0,
      blindsight: t.blindsight ?? 0,
      tremorsense: t.tremorsense ?? 0,
      truesight: t.truesight ?? 0,
    });
  });
  // Reiter sitzen auch in der Kopie auf ihrem Reittier.
  const carrierOf = (no: number | undefined) => (no === undefined ? null : (tokenIds[no] ?? null));
  linkCarriers(db, new Map(data.tokens.map((t, i) => [tokenIds[i]!, carrierOf(t.carrier)])));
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
  const linked = remapLevers(data.regions, (kind, id) => placed[kind]?.get(id));
  const added = linked.map((r): Region => ({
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

function placeWalls(ctx: PrefabCtx, spot: Spot, data: PrefabData, placed: PlacedIds): void {
  if (!data.walls.length && !data.doors.length) return;
  const { scene } = spot;
  if (scene.walls.length + data.walls.length > MAX_WALLS) throw new ActionError('tooManyWalls');
  if (scene.doors.length + data.doors.length > MAX_DOORS) throw new ActionError('tooManyDoors');
  const line = ([x1, y1, x2, y2, top]: Wall): Wall =>
    withTop([spot.x(x1), spot.y(y1), spot.x(x2), spot.y(y2)], top);
  // Im gröberen Raster kann ein kurzes Stück auf einen Punkt schrumpfen.
  const long = ([x1, y1, x2, y2]: Wall) => x1 !== x2 || y1 !== y2;
  const walls = data.walls.map(line).filter(long);
  const doors = data.doors.flatMap((d) => {
    const at = line(doorWall(d));
    const [x1, y1, x2, y2] = at;
    const id = placed.door?.get(d.id) ?? newId();
    return long(at) ? [normalizeDoor({ ...d, id, x1, y1, x2, y2 })] : [];
  });
  ctx.db
    .prepare('UPDATE scenes SET walls = ?, doors = ? WHERE id = ?')
    .run(
      JSON.stringify([...scene.walls, ...walls]),
      JSON.stringify([...scene.doors, ...doors]),
      scene.id,
    );
}

function placePins(ctx: PrefabCtx, spot: Spot, data: PrefabData): void {
  if (!data.pins.length) return;
  const { scene } = spot;
  if (scene.pins.length + data.pins.length > PINS_MAX) throw new ActionError('tooManyPins');
  const added = data.pins.map((p): Pin => ({
    ...p,
    id: newId(),
    x: spot.x(p.x),
    y: spot.y(p.y),
    handoutId: p.handoutId && handoutExists(ctx.db, ctx.advId, p.handoutId) ? p.handoutId : null,
  }));
  ctx.db
    .prepare('UPDATE scenes SET pins = ? WHERE id = ?')
    .run(JSON.stringify([...scene.pins, ...added]), scene.id);
}

/** Beute mit vollem Inhalt vom Zeitpunkt des Speicherns; liefert die neuen IDs. */
function placeLoot(ctx: PrefabCtx, spot: Spot, data: PrefabData): string[] {
  if (!data.loot.length) return [];
  const { scene } = spot;
  if (scene.loot.length + data.loot.length > LOOT_MAX) throw new ActionError('tooManyLoot');
  const added = data.loot.map((p): LootPile => ({
    ...p,
    id: newId(),
    x: spot.x(p.x),
    y: spot.y(p.y),
    rev: 0,
    items: p.items.map((it) => ({ ...it, id: newId() })),
  }));
  ctx.db
    .prepare('UPDATE scenes SET loot = ? WHERE id = ?')
    .run(JSON.stringify([...scene.loot, ...added]), scene.id);
  return added.map((p) => p.id);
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

export function placePrefab(ctx: PrefabCtx, msg: PlaceMessage): void {
  const { db, rooms, advId } = ctx;
  const saved = loadPrefabData(db, advId, msg.id);
  if (!saved) throw new ActionError('notFound', { what: 'prefab' });
  const scene = sceneOf(ctx, msg.sceneId);
  const data = turnPrefab(saved, snapTurn(msg.turn ?? 0, scene.gridType));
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
    const ids: PlacedIds = {
      region: fresh(data.regions),
      light: fresh(data.lights),
      door: fresh(data.doors),
    };
    placeRegions(ctx, spot, data, ids);
    placeWalls(ctx, spot, data, ids);
    placeProps(ctx, spot, data, ids);
    placeLights(ctx, spot, data, ids);
    placePins(ctx, spot, data);
    return { tokenIds, sheetIds, drawingIds, lootIds: placeLoot(ctx, spot, data) };
  });
  noteLoot(advId, placed.lootIds);
  // Nur wer es sieht, erfährt davon (verdeckte Figuren, SL-Zeichnungen, vorbereitete Szenen).
  for (const id of placed.sheetIds)
    rooms.broadcastCreated(advId, 'character', getOne(db, 'characters', toCharacter, id, advId)!);
  for (const id of placed.tokenIds)
    rooms.broadcastCreated(advId, 'token', getOne(db, 'tokens', toToken, id, advId)!);
  for (const id of placed.drawingIds)
    rooms.broadcastCreated(advId, 'drawing', getOne(db, 'drawings', toDrawing, id, advId)!);
  const { regions, props, lights, walls, doors, pins, loot } = data;
  if ([regions, props, lights, walls, doors, pins, loot].some((list) => list.length > 0))
    rooms.broadcastEntity(advId, 'scene', sceneOf(ctx, scene.id));
}
