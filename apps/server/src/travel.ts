import {
  EMPTY_FOG,
  FOG_MAX_SHAPES,
  PLAIN_GUIDE,
  TRAVEL_MAX_CELLS,
  bestGuide,
  canEat,
  cellAt,
  cellCenter,
  cellKey,
  cellSpec,
  cellsAround,
  cellsOfPairs,
  checkOutcome,
  forageDcOn,
  legInto,
  logMarch,
  lostRisks,
  marchProblem,
  marchedSince,
  paintTerrain,
  planMarch,
  planTravel,
  rollDice,
  terrainAt,
  travelDays,
  travelOf,
  unpaidDays,
  withFogCells,
  type Cell,
  type Character,
  type ClientMessage,
  type FogShape,
  type MarchPlan,
  type Rng,
  type Scene,
  type Token,
  type Travel,
  type TravelLeg,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { travelHits } from './areas';
import { carrierFor, ridersOn } from './carry';
import type { ConditionCtx } from './conditions';
import { loadTime } from './gametime';
import { noteClock } from './history';
import { canTire, rollForcedMarch, type MarchToll } from './march';
import { getOne, toRollTable, toScene, toToken, editionOf } from './repo';
import { passTime } from './rewind';
import { drawableTable } from './tables';
import { sheetOf } from './torches';

/**
 * Reisen auf der Überlandkarte (shared/travel.ts), nur SL. Gespeichert in `scenes.travel`; Gelände,
 * Tempo und Tabellen verlassen den Server nie Richtung Spieler (visibility.ts).
 */

export type TravelMessage = Extract<ClientMessage, { type: `travel.${string}` }>;
type GoMessage = Extract<TravelMessage, { type: 'travel.go' }>;

/** Weg je Figur ab der Stelle des Aufbruchs. */
type Paths = { tokenId: string; path: { x: number; y: number }[] }[];

export interface TravelCtx extends ConditionCtx {
  inCombat: boolean;
  rng: Rng;
  /** Figuren wie von Hand gemeinsam ziehen (Regionen, Pfad). */
  move(moves: { id: string; x: number; y: number }[]): void;
  /** Zauberflächen am Weg jeder Figur auslösen (areas.ts: `travelHits`). */
  hitAreas(trip: Omit<Parameters<typeof travelHits>[1], 'tokenId' | 'path'>, paths: Paths): void;
  /** Tabelle würfeln: Der Vorschlag geht nur an die anfragende Spielleitung. */
  rollTable(id: string): void;
}

const PERCENT = 100;

/** Grenzen für gespeicherten Nebel. */
export function checkFogSize(shapes: FogShape[]): FogShape[] {
  if (shapes.length > FOG_MAX_SHAPES) throw new ActionError('tooManyFogShapes');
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

/** Tabelle, aus der auf diesem Feld eine Begegnung kommt; null = freie Fahrt. */
function encounterOn(ctx: TravelCtx, travel: Travel, leg: TravelLeg): string | null {
  const id = travel.tables[leg.terrain];
  // Gelöschte, leere oder ausgezogene Tabelle: keine Begegnung.
  if (!id || !drawableTable(ctx.db, ctx.advId, id)) return null;
  return ctx.rng(PERCENT) <= travel.chance ? id : null;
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

/** Reisende samt allen, die auf ihnen reiten oder mitfahren. */
function withRiders(ctx: TravelCtx, group: readonly Token[]): Token[] {
  const all = group.flatMap((t) => [t, ...ridersOn(ctx, t)]);
  return [...new Map(all.map((t) => [t.id, t])).values()];
}

/** Bögen dieser Figuren, jeder einmal; verknüpfte Figuren gehen Begleitern ohne Bogen vor. */
function sheetsOf(ctx: TravelCtx, tokens: readonly Token[]): Map<string, [Character, Token]> {
  const found = new Map<string, [Character, Token]>();
  for (const t of [
    ...tokens.filter((x) => x.characterId),
    ...tokens.filter((x) => !x.characterId),
  ]) {
    const c = sheetOf(ctx, t);
    if (c && !found.has(c.id)) found.set(c.id, [c, t]);
  }
  return found;
}

interface Guided {
  lost: boolean;
  /** Kurs gehalten bzw. verfehlt, ohne dass es Folgen hat: ins Protokoll der SL. */
  noted(): void;
  /** Vom Weg abgekommen nach `n` von `of` Feldern. */
  astray(n: number, of: number): void;
}

/** Orientieren: Der beste Kenner führt und würfelt gegen den SG der Etappe. */
function findWay(ctx: TravelCtx, sheets: readonly Character[], lead: Token, dc: number): Guided {
  const best = bestGuide(editionOf(ctx), sheets, dc);
  const { expression, target } = best?.roll ?? PLAIN_GUIDE;
  const roll = rollDice(expression, ctx.rng);
  const lost = checkOutcome(roll.total, dc, target) === 'fail';
  const name = best?.sheet.name ?? lead.name;
  const goal = target === null ? String(dc) : `${target} %`;
  const post = (text: string, key: string, params: Record<string, string | number>) =>
    ctx.post({
      kind: 'roll',
      text,
      i18n: { key, params: { name, goal, ...params } },
      roll,
      hidden: true,
      characterName: name,
      target: null,
    });
  return {
    lost,
    noted: () =>
      lost
        ? post(`${name} verfehlt ${goal}, bleibt aber auf dem Weg.`, 'logTravelMissed', {})
        : post(`${name} hält den Kurs (Orientierung gegen ${goal}).`, 'logTravelGuide', {}),
    astray: (n, of) =>
      post(
        `Verirrt: ${name} verfehlt ${goal}. Nach ${n} von ${of} Feldern steht die Gruppe neben dem Weg.`,
        'logTravelLost',
        { n, of },
      ),
  };
}

/** Falsches Nachbarfeld statt des nächsten am Weg; null = es gibt keines. */
function strayFrom(
  ctx: TravelCtx,
  scene: Scene,
  from: Cell,
  way: readonly TravelLeg[],
): TravelLeg | null {
  const spec = cellSpec(scene);
  const taken = new Set([cellKey(from), ...way.map((l) => cellKey(l.cell))]);
  const dry = terrainAt(travelOf(scene), from) !== 'water';
  const wrong = cellsAround(from, 1, spec.type)
    .filter((c) => !taken.has(cellKey(c)))
    .filter((c) => {
      const p = cellCenter(c, spec);
      return p.x >= 0 && p.y >= 0 && p.x <= scene.mapWidth && p.y <= scene.mapHeight;
    })
    .map((c) => legInto(scene, c))
    // Niemand läuft aus Versehen ins Meer.
    .filter((l) => !dry || l.terrain !== 'water');
  return wrong.length ? wrong[ctx.rng(wrong.length) - 1]! : null;
}

interface Journey {
  legs: TravelLeg[];
  /** Tabelle der Begegnung, die die Reise anhält. */
  tableId: string | null;
}

/** Weg Feld für Feld gehen: Verirren und Begegnungen halten unterwegs an. */
function walk(
  ctx: TravelCtx,
  scene: Scene,
  start: Cell,
  planned: readonly TravelLeg[],
  guide: (dc: number) => Guided,
): Journey {
  const travel = travelOf(scene);
  const risks = lostRisks(planned, travel.lostDc);
  const legs: TravelLeg[] = [];
  let missed: { at: number; guided: Guided } | null = null;
  for (const [i, leg] of planned.entries()) {
    const risk = risks.get(i);
    if (risk) {
      const guided = guide(risk.dc);
      if (guided.lost) missed = { at: risk.at[ctx.rng(risk.at.length) - 1]!, guided };
      else guided.noted();
    }
    const from = legs.at(-1)?.cell ?? start;
    const stray = missed?.at === i ? strayFrom(ctx, scene, from, planned) : null;
    legs.push(stray ?? leg);
    const tableId = encounterOn(ctx, travel, stray ?? leg);
    if (stray) missed!.guided.astray(i + 1, planned.length);
    // Kein falsches Feld in Reichweite, oder die Begegnung kommt dem Abweg zuvor.
    else if (missed && (missed.at === i || tableId)) {
      missed.guided.noted();
      missed = null;
    }
    if (tableId || stray) return { legs, tableId };
  }
  return { legs, tableId: null };
}

/** Alle Überlandkarten: Der Tagesmarsch zählt über ihre Grenzen hinweg. */
const allMaps = (ctx: TravelCtx): Travel[] =>
  (
    ctx.db.prepare('SELECT * FROM scenes WHERE adventure_id = ?').all(ctx.advId) as Record<
      string,
      unknown
    >[]
  ).map((r) => travelOf(toScene(r)));

/** Tagesrationen einer erfolgreichen Jagd. */
const FORAGE_DIE = 6;
/** So viele Versuche nennt das Protokoll einzeln. */
const FORAGE_SHOWN = 10;

/**
 * Jagen und Sammeln: je Reisetag ohne Mahlzeit ein Versuch des besten Jägers. Wer den Weg sucht,
 * jagt nicht, solange es jemand anderes kann; im schnellen Tempo bleibt keine Zeit. Liefert die
 * gefundenen Tagesrationen; SG und Würfe liest nur die SL.
 */
function forage(
  ctx: TravelCtx,
  travel: Travel,
  legs: readonly TravelLeg[],
  sheets: readonly Character[],
  days: number,
): number {
  if (travel.forageDc <= 0 || days <= 0 || travel.pace === 'fast') return 0;
  const dc = forageDcOn(legs, travel.forageDc);
  const guide =
    travel.lostDc > 0 ? bestGuide(editionOf(ctx), sheets, travel.lostDc)?.sheet : undefined;
  const best =
    bestGuide(
      editionOf(ctx),
      sheets.filter((c) => c !== guide),
      dc,
      'forage',
    ) ?? bestGuide(editionOf(ctx), sheets, dc, 'forage');
  if (!best) return 0;
  const { expression, target } = best.roll;
  const goal = target === null ? String(dc) : `${target} %`;
  const tries = Array.from({ length: days }, () => {
    const { total } = rollDice(expression, ctx.rng);
    const ok = checkOutcome(total, dc, target) === 'success';
    return { total, food: ok ? ctx.rng(FORAGE_DIE) : 0 };
  });
  const found = tries.reduce((n, x) => n + x.food, 0);
  const shown = tries
    .slice(0, FORAGE_SHOWN)
    .map((x) => `${x.total}${x.food ? ` ✓ ${x.food}` : ' ✗'}`);
  const rolls = [...shown, ...(tries.length > FORAGE_SHOWN ? ['…'] : [])].join(', ');
  const { name } = best.sheet;
  ctx.post({
    kind: 'system',
    text: `${name} jagt und sammelt gegen ${goal}: ${rolls}.`,
    i18n: { key: 'logForage', params: { name, goal, rolls } },
    roll: null,
    hidden: true,
    characterName: null,
    target: null,
  });
  if (found > 0)
    ctx.post({
      kind: 'system',
      text: `Unterwegs gejagt und gesammelt: ${found} Tagesration(en).`,
      i18n: { key: 'logForageFound', params: { n: found } },
      roll: null,
      hidden: false,
      characterName: null,
      target: null,
    });
  return found;
}

/** Was die Reise kostet: Essen für die Charaktere der Spieler, Erschöpfung für alle zu Fuß. */
function tollOf(
  ctx: TravelCtx,
  travel: Travel,
  sheets: ReadonlyMap<string, [Character, Token]>,
  now: number,
  plan: MarchPlan,
  legs: readonly TravelLeg[],
): MarchToll {
  const list = [...sheets.values()];
  const alive = list.filter(([c]) => !c.conditions.includes('dead'));
  const { from, to } = travelDays(now, plan.seconds);
  const hungry = travel.supplies || loadTime(ctx).meals ? alive.filter(([c]) => canEat(c)) : [];
  const food = hungry
    .map(([c]) => ({ characterId: c.id, days: unpaidDays(c.values, from, to), until: to }))
    .filter((x) => x.days > 0);
  const found = forage(
    ctx,
    travel,
    legs,
    alive.map(([c]) => c),
    Math.max(0, ...food.map((x) => x.days)),
  );
  if (plan.dcs.length === 0) return { food, found, tired: [] };
  const walkers = alive.filter(([, t]) => !carrierFor(ctx, t));
  const tired = walkers
    .filter(([c]) => canTire(c))
    .map(([c]) => ({
      characterId: c.id,
      levels: rollForcedMarch(ctx, c, plan.dcs, ctx.rng),
    }))
    .filter((x) => x.levels > 0);
  const others = walkers.filter(([c]) => !canTire(c)).map(([c]) => c.name);
  if (others.length) {
    const params = { names: others.join(', '), n: plan.dcs.length };
    ctx.post({
      kind: 'system',
      text: `Gewaltmarsch: ${params.n} Stunde(n) über 8. Erschöpfung hier von Hand: ${params.names}.`,
      i18n: { key: 'logTravelForcedOther', params },
      roll: null,
      hidden: true,
      characterName: null,
      target: null,
    });
  }
  return { food, found, tired };
}

/** Zauberflächen am Weg treffen alle, die mitreisen; der Weg führt von Feldmitte zu Feldmitte. */
function crossAreas(
  ctx: TravelCtx,
  sceneId: string,
  party: readonly Token[],
  lead: Token,
  legs: readonly TravelLeg[],
): void {
  const spec = cellSpec(requireScene(ctx, sceneId));
  const centers = legs.map((l) => cellCenter(l.cell, spec));
  const after = legs.map((_, i) => legs.slice(0, i).reduce((n, l) => n + l.seconds, 0));
  const paths = party.map((t) => ({
    tokenId: t.id,
    path: [t, ...centers.map((c) => ({ x: c.x + t.x - lead.x, y: c.y + t.y - lead.y }))],
  }));
  ctx.hitAreas({ sceneId, after, group: new Set(party.map((t) => t.id)) }, paths);
}

/**
 * Reise: Felder aufdecken, Figuren versetzen, Zeit vorstellen, Vorräte und Kräfte abziehen;
 * Verirren oder eine Begegnung hält unterwegs an.
 */
function go(ctx: TravelCtx, msg: GoMessage): void {
  if (ctx.inCombat) throw new ActionError('travelInCombat');
  const scene = requireScene(ctx, msg.sceneId);
  const travel = travelOf(scene);
  const group = travelers(ctx, msg);
  const [lead] = group;
  const planned = planTravel(scene, lead, msg.stops);
  if (planned.length === 0) throw new ActionError('travelNowhere');
  const now = loadTime(ctx).seconds;
  const party = withRiders(ctx, group);
  // Figuren wechseln mit der Karte, der Bogen bleibt.
  const ids = [...new Set(party.map((t) => sheetOf(ctx, t)?.id ?? t.id))];
  const before = marchedSince(allMaps(ctx), ids, now);
  const problem = marchProblem(travel, planned, planMarch(travel, planned, before));
  if (problem) throw new ActionError(problem);

  const spec = cellSpec(scene);
  const start = cellAt(lead, spec);
  const sheets = sheetsOf(ctx, party);
  const guides = [...sheets.values()].map(([c]) => c).filter((c) => !c.conditions.includes('dead'));
  const { legs, tableId } = walk(ctx, scene, start, planned, (dc) =>
    findWay(ctx, guides, lead, dc),
  );
  const plan = planMarch(travel, legs, before);
  const stop = cellCenter(legs.at(-1)!.cell, spec);

  revealWay(ctx, scene, [start, ...legs.map((l) => l.cell)]);
  const dx = stop.x - lead.x;
  const dy = stop.y - lead.y;
  ctx.move(group.map((t) => ({ id: t.id, x: Math.round(t.x + dx), y: Math.round(t.y + dy) })));
  if (travel.march !== 'off')
    saveTravel(ctx, requireScene(ctx, scene.id), logMarch(travel, ids, now, plan));
  crossAreas(ctx, scene.id, party, lead, legs);
  // Zauberflächen können Bögen verändert haben: frisch lesen.
  const toll = tollOf(ctx, travel, sheetsOf(ctx, party), now, plan, legs);
  noteClock(ctx.advId, passTime(ctx, plan.seconds, toll));
  if (!tableId) return;
  ctx.post({
    kind: 'system',
    text: `Begegnung unterwegs: Die Reise hält nach ${legs.length} von ${planned.length} Feldern an.`,
    i18n: { key: 'logTravelStop', params: { n: legs.length, of: planned.length } },
    roll: null,
    hidden: true,
    characterName: null,
    target: null,
  });
  ctx.rollTable(tableId);
}

/** Nachrichten `travel.*` (Rechte prüft actions.ts: nur SL). */
export function handleTravel(ctx: TravelCtx, msg: TravelMessage): void {
  switch (msg.type) {
    case 'travel.update': {
      const scene = requireScene(ctx, msg.sceneId);
      const now = travelOf(scene);
      saveTravel(ctx, scene, {
        ...now,
        pace: msg.pace ?? now.pace,
        base: msg.base ?? now.base,
        tables: nextTables(ctx, now.tables, msg.table),
        chance: msg.chance ?? now.chance,
        sight: msg.sight ?? now.sight,
        march: msg.march ?? now.march,
        supplies: msg.supplies ?? now.supplies,
        lostDc: msg.lostDc ?? now.lostDc,
        forageDc: msg.forageDc ?? now.forageDc,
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
