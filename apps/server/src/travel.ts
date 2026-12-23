import {
  DEFAULT_TRAVEL,
  EMPTY_FOG,
  FOG_MAX_CELLS,
  FOG_MAX_SHAPES,
  TRAVEL_MAX_CELLS,
  cellAt,
  cellCenter,
  cellSpec,
  cellsAround,
  cellsOfPairs,
  openRows,
  paintTerrain,
  planTravel,
  travelOf,
  travelSeconds,
  travelTooFar,
  withFogCells,
  type Cell,
  type ClientMessage,
  type FogShape,
  type Rng,
  type Scene,
  type Token,
  type Travel,
  type TravelLeg,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { advanceTime } from './gametime';
import { getOne, toRollTable, toScene, toToken } from './repo';

/**
 * Reisen auf der Überlandkarte (shared/travel.ts), nur SL. Gespeichert in `scenes.travel`; Gelände,
 * Tempo und Tabellen verlassen den Server nie Richtung Spieler (visibility.ts).
 */

export type TravelMessage = Extract<ClientMessage, { type: `travel.${string}` }>;
type GoMessage = Extract<TravelMessage, { type: 'travel.go' }>;

export interface TravelCtx extends ConditionCtx {
  inCombat: boolean;
  rng: Rng;
  /** Figuren wie von Hand gemeinsam ziehen (Regionen, Pfad). */
  move(moves: { id: string; x: number; y: number }[]): void;
  /** Tabelle würfeln: Der Vorschlag geht nur an die anfragende Spielleitung. */
  rollTable(id: string): void;
}

const PERCENT = 100;

/** Grenzen für gespeicherten Nebel (Bereiche und einzelne Felder). */
export function checkFogSize(shapes: FogShape[]): FogShape[] {
  const tooBig = shapes.some((s) => s.cell && s.points.length > FOG_MAX_CELLS * 2);
  if (tooBig || shapes.length > FOG_MAX_SHAPES) throw new ActionError('tooManyFogShapes');
  return shapes;
}

function requireScene(ctx: TravelCtx, id: string): Scene {
  const s = getOne(ctx.db, 'scenes', toScene, id, ctx.advId);
  if (!s) throw new ActionError('notFound', { what: 'scene' });
  return s;
}

const tableOf = (ctx: TravelCtx, id: string) =>
  getOne(ctx.db, 'roll_tables', toRollTable, id, ctx.advId);

function saveTravel(ctx: TravelCtx, scene: Scene, travel: Travel): void {
  ctx.db.prepare('UPDATE scenes SET travel = ? WHERE id = ?').run(JSON.stringify(travel), scene.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...scene, travel });
}

function nextTables(
  ctx: TravelCtx,
  tables: Travel['tables'],
  change: Extract<TravelMessage, { type: 'travel.update' }>['table'],
): Travel['tables'] {
  if (!change) return tables;
  const { [change.terrain]: _old, ...rest } = tables;
  if (change.tableId === null) return rest;
  if (!tableOf(ctx, change.tableId)) throw new ActionError('notFound', { what: 'table' });
  return { ...rest, [change.terrain]: change.tableId };
}

/** Index des ersten Feldes mit Begegnung samt Tabelle; null = freie Fahrt. */
function encounterOn(
  ctx: TravelCtx,
  travel: Travel,
  legs: readonly TravelLeg[],
): { at: number; tableId: string } | null {
  for (const [at, leg] of legs.entries()) {
    const id = travel.tables[leg.terrain];
    // Gelöschte, leere oder ausgezogene Tabelle: keine Begegnung.
    const table = id ? tableOf(ctx, id) : null;
    if (!table || openRows(table).length === 0) continue;
    if (ctx.rng(PERCENT) <= travel.chance) return { at, tableId: table.id };
  }
  return null;
}

/** Felder am Weg aufdecken (nur mit eingeschaltetem Nebel). */
function revealWay(ctx: TravelCtx, scene: Scene, way: readonly Cell[]): void {
  const fog = scene.fog ?? EMPTY_FOG;
  if (!fog.enabled) return;
  const spec = cellSpec(scene);
  const { sight } = travelOf(scene);
  const onMap = (p: { x: number; y: number }) =>
    p.x > -spec.size &&
    p.y > -spec.size &&
    p.x < scene.mapWidth + spec.size &&
    p.y < scene.mapHeight + spec.size;
  const centers = way
    .flatMap((c) => cellsAround(c, sight, spec.type))
    .map((c) => cellCenter(c, spec))
    .filter(onMap);
  if (centers.length === 0) return;
  const shapes = checkFogSize(withFogCells(fog.shapes, 'reveal', spec, centers));
  const next = { ...fog, shapes };
  ctx.db.prepare('UPDATE scenes SET fog = ? WHERE id = ?').run(JSON.stringify(next), scene.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...scene, fog: next });
}

function travelers(ctx: TravelCtx, msg: GoMessage): [Token, ...Token[]] {
  const list = [...new Set(msg.ids)].flatMap(
    (id) => getOne(ctx.db, 'tokens', toToken, id, ctx.advId) ?? [],
  );
  const [lead, ...others] = list.filter((t) => t.sceneId === msg.sceneId);
  if (!lead) throw new ActionError('notFound', { what: 'token' });
  return [lead, ...others];
}

/** Reise: Felder aufdecken, Figuren versetzen, Zeit vorstellen; eine Begegnung hält unterwegs an. */
function go(ctx: TravelCtx, msg: GoMessage): void {
  if (ctx.inCombat) throw new ActionError('travelInCombat');
  const scene = requireScene(ctx, msg.sceneId);
  const group = travelers(ctx, msg);
  const [lead] = group;
  const planned = planTravel(scene, lead, msg.to);
  if (planned.length === 0) throw new ActionError('travelNowhere');
  if (travelTooFar(planned)) throw new ActionError('travelTooFar');

  const met = encounterOn(ctx, travelOf(scene), planned);
  const legs = met ? planned.slice(0, met.at + 1) : planned;
  const spec = cellSpec(scene);
  const stop = cellCenter(legs.at(-1)!.cell, spec);

  revealWay(ctx, scene, [cellAt(lead, spec), ...legs.map((l) => l.cell)]);
  const dx = stop.x - lead.x;
  const dy = stop.y - lead.y;
  ctx.move(group.map((t) => ({ id: t.id, x: Math.round(t.x + dx), y: Math.round(t.y + dy) })));
  advanceTime(ctx, travelSeconds(legs));
  if (!met) return;
  ctx.post({
    kind: 'system',
    text: `Begegnung unterwegs: Die Reise hält nach ${legs.length} von ${planned.length} Feldern an.`,
    i18n: { key: 'logTravelStop', params: { n: legs.length, of: planned.length } },
    roll: null,
    hidden: true,
    characterName: null,
    target: null,
  });
  ctx.rollTable(met.tableId);
}

/** Nachrichten `travel.*` (Rechte prüft actions.ts: nur SL). */
export function handleTravel(ctx: TravelCtx, msg: TravelMessage): void {
  switch (msg.type) {
    case 'travel.update': {
      const scene = requireScene(ctx, msg.sceneId);
      const now = scene.travel ?? DEFAULT_TRAVEL;
      saveTravel(ctx, scene, {
        pace: msg.pace ?? now.pace,
        base: msg.base ?? now.base,
        cells: now.cells,
        tables: nextTables(ctx, now.tables, msg.table),
        chance: msg.chance ?? now.chance,
        sight: msg.sight ?? now.sight,
      });
      return;
    }
    case 'travel.paint': {
      const scene = requireScene(ctx, msg.sceneId);
      const next = paintTerrain(travelOf(scene), cellsOfPairs(msg.at), msg.terrain);
      if (Object.keys(next.cells).length > TRAVEL_MAX_CELLS)
        throw new ActionError('tooManyTerrain');
      saveTravel(ctx, scene, next);
      return;
    }
    case 'travel.go':
      go(ctx, msg);
      return;
  }
}
