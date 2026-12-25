import {
  rulesOf,
  AREAS_MAX,
  AREAS_PER_PLAYER,
  AREA_DEFAULT_COLOR,
  AREA_WIDTH_DEFAULT,
  abilityModifier,
  areaForSpell,
  type Edition,
  areaAffects,
  areaTerrain,
  circleAtHeight,
  driftFrom,
  isMovable,
  inMoveRange,
  isOnTurn,
  combatTurnKey,
  turnMembers,
  entersArea,
  inHeat,
  isWallShape,
  stopAtWall,
  heightOf,
  insideArea,
  isDirected,
  magicValues,
  parseDice,
  placedAreas,
  reachesToken,
  findItemSpell,
  spellBaseName,
  spellDc,
  type AreaEffect,
  type AreaTrigger,
  type Character,
  type ClientMessage,
  type Combat,
  type PlacedArea,
  type Region,
  type Scene,
  type Side,
  type SpellArea,
  type Token,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { editionOf, getOne, toCharacter, toScene, toToken } from './repo';
import { linkedTokens } from './hplink';
import { sceneTokens, type Viewer } from './visibility';
import { ActionError } from './actions';
import { playerSide } from './attack';
import { casterKeyOf } from './buffs';
import { planSpend, speakerCombatant, type EconomyCtx } from './economy';
import type { Rooms } from './rooms';
import { authorFor, owns } from './standIn';

/**
 * Bleibende Zauberflächen und Auren (shared/areas.ts) auf dem Server: speichern (`scenes.areas`,
 * `tokens.areas`), altern lassen, mit der Konzentration entfernen und feststellen, wen sie zu
 * Zugbeginn, Zugende bzw. beim Betreten treffen. Rettungswurf und Schaden löst actions.ts aus.
 */

interface DbCtx {
  db: Db;
  advId: string;
}

type Store = DbCtx & { rooms: Rooms };
type AreaCast = Extract<ClientMessage, { type: 'area.cast' }>;

const sideOf = (ctx: DbCtx, t: Token): Side => (playerSide(ctx, t) ? 'party' : 'gm');

function writeScene(ctx: Store, s: Scene, areas: SpellArea[]): void {
  ctx.db.prepare('UPDATE scenes SET areas = ? WHERE id = ?').run(JSON.stringify(areas), s.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...s, areas });
}

function writeToken(ctx: Store, t: Token, areas: SpellArea[]): void {
  ctx.db.prepare('UPDATE tokens SET areas = ? WHERE id = ?').run(JSON.stringify(areas), t.id);
  const { areas: _old, ...rest } = t;
  ctx.rooms.broadcastEntity(ctx.advId, 'token', areas.length ? { ...rest, areas } : rest);
}

/** Alle Flächen und Auren des Abenteuers umrechnen (null = entfernen); Geändertes verteilen. */
function mapAreas(ctx: Store, fn: (a: SpellArea, scene: Scene | null) => SpellArea | null): void {
  const rows = (table: 'scenes' | 'tokens') =>
    ctx.db
      .prepare(`SELECT * FROM ${table} WHERE adventure_id = ? AND areas <> '[]'`)
      .all(ctx.advId) as Record<string, unknown>[];
  const next = (list: readonly SpellArea[], scene: Scene | null) => {
    const mapped = list.map((a) => fn(a, scene));
    return mapped.some((a, i) => a !== list[i]) ? mapped.filter((a) => a !== null) : null;
  };
  for (const s of rows('scenes').map(toScene)) {
    const areas = next(s.areas ?? [], s);
    if (areas) writeScene(ctx, s, areas);
  }
  for (const t of rows('tokens').map(toToken)) {
    const areas = next(t.areas ?? [], null);
    if (areas) writeToken(ctx, t, areas);
  }
}

/** Flächen eines Zaubers entfernen (Konzentration endet, Gegenzauber). */
export function dropAreas(ctx: Store, castId: string): void {
  mapAreas(ctx, (a) => (a.castId === castId ? null : a));
}

/** Genau diese Flächen entfernen. */
export function dropAreaIds(ctx: Store, ids: ReadonlySet<string>): void {
  mapAreas(ctx, (a) => (ids.has(a.id) ? null : a));
}

/** Passende Flächen um `rounds` altern; liefert die Zauber (castId) abgelaufener Flächen. */
export function ageAreas(
  ctx: Store,
  rounds: number,
  match: (a: SpellArea) => boolean = () => true,
): string[] {
  const expired: string[] = [];
  mapAreas(ctx, (a) => {
    if (a.rounds === null || !match(a)) return a;
    if (a.rounds > rounds) return { ...a, rounds: a.rounds - rounds };
    expired.push(a.castId);
    return null;
  });
  return expired;
}

/**
 * Zugbeginn des Wirkers: Seine wandernden Flächen ziehen von seiner Figur weg. Teilen sich mehrere
 * NSC einen Bogen, zählt nur die erste kämpfende Figur, sonst zöge die Fläche mehrmals je Runde.
 */
export function driftAreas(
  ctx: Store,
  caster: string,
  acting: string | null,
  combat: Combat,
): void {
  const fights = (t: Token) => combat.combatants.some((c) => c.tokenId === t.id);
  mapAreas(ctx, (a, scene) => {
    if (!scene || a.caster !== caster || a.motion?.kind !== 'drift') return a;
    const tokens = casterTokensOn(ctx, caster, scene.id);
    const from = tokens.find(fights) ?? tokens[0];
    if (!from || (from.id !== acting && tokens.some((t) => t.id === acting))) return a;
    const to = driftFrom(a, from, a.motion.cells, scene.gridSize);
    return { ...a, ...stopAtWall(a, to, scene) };
  });
}

/** Restdauer, mit der Flächen beim Kampfende auslaufen (1 Minute). */
const COMBAT_ROUNDS = 10;

export const endCombatAreas = (ctx: Store): string[] =>
  ageAreas(ctx, COMBAT_ROUNDS, (a) => a.rounds !== null && a.rounds <= COMBAT_ROUNDS);

/** Figuren eines Wirkers (Figuren- oder Bogen-ID) auf dieser Szene. */
function casterTokensOn(ctx: DbCtx, key: string, sceneId: string): Token[] {
  const own = getOne(ctx.db, 'tokens', toToken, key, ctx.advId);
  return [...(own ? [own] : []), ...linkedTokens(ctx.db, ctx.advId, key)].filter(
    (t) => t.sceneId === sceneId,
  );
}

/** Figur, die der Sprecher auf der Szene führt (Träger der Aura). */
function casterToken(ctx: DbCtx, as: string, sceneId: string): Token {
  const tok =
    getOne(ctx.db, 'tokens', toToken, as, ctx.advId) ?? casterTokensOn(ctx, as, sceneId)[0];
  if (!tok) throw new ActionError('noCasterToken');
  return tok;
}

/**
 * Wirkung einer Spielerfläche: Der Server zieht den Schaden selbst ab, darum muss die Fähigkeit
 * im Bogen stehen, und der SG kommt vom Bogen statt aus der Nachricht.
 */
function sheetEffect(sheet: Character | null | undefined, msg: AreaCast): AreaEffect | null {
  const name = spellBaseName(msg.label);
  const { use } = msg;
  // Zauber eines Stabs oder einer Schriftrolle: bezahlt wird er gleich danach am selben Gegenstand.
  const carried =
    use?.spell !== undefined && spellBaseName(use.spell) === name
      ? sheet?.items.flatMap((i) =>
          i.name === use.item ? (findItemSpell(i, use.spell!) ?? []) : [],
        )[0]
      : undefined;
  const known =
    !!carried || sheet?.items.some((i) => i.kind === 'ability' && spellBaseName(i.name) === name);
  if (!sheet || !known) throw new ActionError('forbidden');
  const dc = carried?.dc ?? spellDc(sheet);
  return msg.effect && { ...msg.effect, dc: Math.min(40, Math.max(1, dc)) };
}

/**
 * Wind löst fremde Wolken samt Konzentration auf: Spieler wirken ihn nur mit einem Windzauber in
 * dessen Form und Größe. Wolken dürfen sie frei wählen.
 */
function checkWind(edition: Edition, msg: AreaCast): void {
  if (msg.air !== 'wind') return;
  const preset = areaForSpell(edition, msg.label);
  const fits =
    preset?.air === 'wind' &&
    msg.shape === preset.shape &&
    msg.cells <= preset.cells &&
    (msg.width ?? AREA_WIDTH_DEFAULT) <= (preset.width ?? AREA_WIDTH_DEFAULT);
  if (!fits) throw new ActionError('forbidden');
}

/** Form nur, wenn sie vom Kreis abweicht; Richtung und Breite nur, wo sie zählen. */
function shapeFields({ shape, angle, width, heat }: AreaCast): Partial<SpellArea> {
  if (!shape || shape === 'circle') return {};
  return {
    shape,
    ...(isDirected(shape) || (shape === 'cube' && angle) ? { angle: angle ?? 0 } : {}),
    ...(isWallShape(shape)
      ? { width: width ?? AREA_WIDTH_DEFAULT, ...(heat ? { heat } : {}) }
      : {}),
  };
}

export interface AreaPlan {
  place(castId: string): void;
}

/** Wirken prüfen; `place` trägt die Fläche ein, wenn Aktion und Platz bezahlt sind. */
export function planArea(
  ctx: Store & { activeSceneId: string | null; viewer: Viewer },
  msg: AreaCast,
): AreaPlan {
  const { viewer } = ctx;
  const isGm = viewer.role === 'gm';
  if (msg.effect?.damage) parseDice(msg.effect.damage);
  if (!isGm) checkWind(editionOf(ctx), msg);
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  if (!scene) throw new ActionError('noActiveScene');
  const caster = casterKeyOf(ctx, msg.as);
  const sheet = getOne(ctx.db, 'characters', toCharacter, caster, ctx.advId);
  const authorId = authorFor(viewer, sheet?.ownerPlayerId);
  const carrier = msg.at ? null : casterToken(ctx, msg.as, scene.id);
  const isOld = (a: SpellArea) => a.caster === caster && a.name === msg.label;
  const kept = ((carrier ? carrier.areas : scene.areas) ?? []).filter((a) => !isOld(a));
  const own = kept.filter((a) => a.authorId === authorId).length;
  if (kept.length >= AREAS_MAX || (!isGm && own >= AREAS_PER_PLAYER))
    throw new ActionError('tooManyAreas');
  const party = viewer.role === 'player' || !!sheet?.ownerPlayerId;
  const area: SpellArea = {
    id: newId(),
    name: msg.label,
    x: Math.round(msg.at?.x ?? 0),
    y: Math.round(msg.at?.y ?? 0),
    cells: msg.cells,
    ...(carrier ? {} : shapeFields(msg)),
    ...(!carrier && msg.motion ? { motion: msg.motion } : {}),
    ...(!carrier && msg.obscures ? { obscures: true } : {}),
    ...(!carrier && msg.air ? { air: msg.air } : {}),
    color: msg.color ?? AREA_DEFAULT_COLOR,
    affects: msg.affects,
    side: party ? 'party' : 'gm',
    difficult: msg.difficult ?? false,
    protect: msg.protect ?? false,
    effect: isGm ? msg.effect : sheetEffect(sheet, msg),
    rounds: msg.rounds,
    authorId,
    caster,
    castId: '',
    hidden: isGm && (msg.hidden ?? false),
  };
  return {
    place: (castId) => {
      // Frisch lesen: das Ende der alten Konzentration kann Flächen entfernt haben.
      const add = (list: readonly SpellArea[] | undefined) => [
        ...(list ?? []).filter((a) => !isOld(a)),
        { ...area, castId },
      ];
      if (carrier) {
        const t = getOne(ctx.db, 'tokens', toToken, carrier.id, ctx.advId);
        if (t) writeToken(ctx, t, add(t.areas));
        return;
      }
      const s = getOne(ctx.db, 'scenes', toScene, scene.id, ctx.advId);
      if (s) writeScene(ctx, s, add(s.areas));
    },
  };
}

/** Fläche von Hand beenden (SL jede, Spieler eigene); liefert den Zauber dazu. */
export function removeArea(ctx: Store & { viewer: Viewer }, id: string): string {
  const { viewer } = ctx;
  let found: SpellArea | undefined;
  mapAreas(ctx, (a) => {
    if (a.id !== id) return a;
    // Verdeckte Flächen kennen Spieler nicht: fremde melden sich wie unbekannte.
    if (viewer.role !== 'gm' && !owns(viewer, a.authorId)) return a;
    found = a;
    return null;
  });
  if (!found) throw new ActionError('notFound', { what: 'area' });
  return found.castId;
}

/**
 * Fläche versetzen; liefert den Kampfstand mit verbrauchter Aktion (undefined = kostet nichts).
 * Spieler nur eigene, versetzbare Flächen im eigenen Zug und in Reichweite; die SL beliebig, sie
 * zahlt nur für versetzbare Flächen ihrer NSC. Wen die Fläche dabei erreicht: `sweepHits`.
 */
export function moveArea(
  ctx: Store & { viewer: Viewer; activeSceneId: string | null; econ: EconomyCtx },
  msg: Extract<ClientMessage, { type: 'area.move' }>,
): Combat | undefined {
  const { viewer, econ } = ctx;
  let spent: Combat | undefined;
  let found = false;
  mapAreas(ctx, (a, scene) => {
    if (a.id !== msg.id || !scene) return a;
    if (viewer.role !== 'gm') {
      // Fremde und Flächen auf anderen Szenen melden sich wie unbekannte.
      if (!owns(viewer, a.authorId) || scene.id !== ctx.activeSceneId) return a;
      checkMove(econ, a, msg.at, scene);
    }
    found = true;
    const pays = a.motion?.kind === 'action' && (viewer.role !== 'gm' || a.authorId === 'gm');
    if (pays) spent = planSpend(econ, a.caster, 'action');
    return { ...a, x: Math.round(msg.at.x), y: Math.round(msg.at.y) };
  });
  if (!found) throw new ActionError('notFound', { what: 'area' });
  return spent;
}

/** Szene und Stelle einer liegenden Fläche; null = gibt es nicht. */
export function areaSpot(
  db: Db,
  advId: string,
  id: string,
): { id: string; sceneId: string; x: number; y: number } | null {
  const rows = db
    .prepare("SELECT * FROM scenes WHERE adventure_id = ? AND areas <> '[]'")
    .all(advId) as Record<string, unknown>[];
  for (const s of rows.map(toScene)) {
    const a = s.areas?.find((x) => x.id === id);
    if (a) return { id, sceneId: s.id, x: a.x, y: a.y };
  }
  return null;
}

function checkMove(
  econ: EconomyCtx,
  a: SpellArea,
  at: { x: number; y: number },
  scene: Scene,
): void {
  if (!isMovable(a)) throw new ActionError('areaFixed');
  if (!inMoveRange(a, at, scene)) throw new ActionError('areaTooFar', { max: a.motion.cells });
  if (!econ.combat.active) return;
  // Wer nicht mitkämpft, hat keinen Zug: sonst wäre das Versetzen kostenlos und jederzeit möglich.
  const caster = a.caster ? speakerCombatant(econ, a.caster) : undefined;
  if (!caster || !isOnTurn(econ.combat, caster)) throw new ActionError('areaNotYourTurn');
  if (a.motion.kind === 'step' && !firstThisTurn(econ.advId, econ.combat, `step:${a.id}`))
    throw new ActionError('areaMovedAlready');
}

function areasAt(ctx: DbCtx, sceneId: string): { scene: Scene; placed: PlacedArea[] } | null {
  const scene = getOne(ctx.db, 'scenes', toScene, sceneId, ctx.advId);
  return scene
    ? { scene, placed: placedAreas(scene, sceneTokens(ctx.db, ctx.advId, scene)) }
    : null;
}

/** Schwieriges Gelände aus Zauberflächen für diese Figur. */
export function areaRegions(ctx: DbCtx, scene: Scene, t: Token): Region[] {
  const placed = placedAreas(scene, sceneTokens(ctx.db, ctx.advId, scene)).flatMap((p) => {
    const circle = circleAtHeight(p, t, scene.gridSize);
    return circle ? [{ ...p, circle }] : [];
  });
  return placed.some((p) => p.area.difficult) ? areaTerrain(placed, t.id, sideOf(ctx, t)) : [];
}

/** Wer nicht bei Bewusstsein ist, schützt niemanden. */
const OUT: readonly string[] = ['unconscious', 'dead'];

/** Aura des Schutzes: höchster CH-Modifikator (mindestens +1) eines Trägers in Reichweite. */
function protection(ctx: DbCtx, t: Token): number {
  const at = areasAt(ctx, t.sceneId);
  if (!at) return 0;
  const side = sideOf(ctx, t);
  const bonuses = at.placed
    .filter(
      (p) => p.area.protect && areaAffects(p, t.id, side) && reachesToken(p, t, at.scene.gridSize),
    )
    .map((p) => {
      const carrier = p.carrierId && getOne(ctx.db, 'tokens', toToken, p.carrierId, ctx.advId);
      if (!carrier || carrier.conditions.some((c) => OUT.includes(c))) return 0;
      const c =
        carrier.characterId &&
        getOne(ctx.db, 'characters', toCharacter, carrier.characterId, ctx.advId);
      const cha = c ? Number(magicValues(c)['cha']) : NaN;
      return Math.max(1, Number.isFinite(cha) ? abilityModifier(cha) : 0);
    });
  return Math.max(0, ...bonuses);
}

/** Zusatz „+n“ auf Rettungswürfe einer Figur bzw. eines Bogens durch Auren (leer = keiner). */
export function auraSaveTerm(ctx: DbCtx, id: string | null | undefined): string {
  if (!id) return '';
  const tok = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  const tokens = tok ? [tok] : linkedTokens(ctx.db, ctx.advId, id);
  const n = Math.max(0, ...tokens.map((t) => protection(ctx, t)));
  return n > 0 ? `+${n}` : '';
}

/** Figur, die eine Fläche jetzt trifft. */
export interface AreaHit {
  area: SpellArea;
  effect: AreaEffect;
  token: Token;
}

/** In diesem Zug schon getroffen (je Abenteuer; nur im Speicher). */
const turnHits = new Map<string, { turn: string; seen: Set<string> }>();

/** Höchstens einmal je Figur und Zug; außerhalb des Kampfs immer. */
export function firstThisTurn(advId: string, combat: Combat, key: string): boolean {
  if (!combat.active) return true;
  const turn = combatTurnKey(combat);
  const known = turnHits.get(advId);
  const seen = known?.turn === turn ? known.seen : new Set<string>();
  turnHits.set(advId, { turn, seen: new Set([...seen, key]) });
  return !seen.has(key);
}

function hits(
  ctx: DbCtx & { combat: Combat },
  t: Token,
  touches: (p: PlacedArea, gridSize: number) => boolean,
): AreaHit[] {
  if (t.conditions.includes('dead')) return [];
  const at = areasAt(ctx, t.sceneId);
  if (!at) return [];
  const side = sideOf(ctx, t);
  return at.placed.flatMap((p) => {
    const { effect } = p.area;
    if (!effect || !areaAffects(p, t.id, side) || !touches(p, at.scene.gridSize)) return [];
    if (!firstThisTurn(ctx.advId, ctx.combat, `${p.area.id}:${t.characterId ?? t.id}`)) return [];
    return [{ area: p.area, effect, token: t }];
  });
}

/** Gibt es Figur und Fläche noch? */
export function stillHits(ctx: DbCtx, hit: AreaHit): boolean {
  const t = getOne(ctx.db, 'tokens', toToken, hit.token.id, ctx.advId);
  const at = t && areasAt(ctx, t.sceneId);
  return !!at && at.placed.some((p) => p.area.id === hit.area.id);
}

/** Figuren, die gerade am Zug sind (bei Gruppeninitiative alle stehenden Mitglieder). */
export function turnTokens(ctx: DbCtx & { combat: Combat }): Token[] {
  if (!ctx.combat.active) return [];
  return turnMembers(ctx.combat).flatMap((c) => {
    const tok = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId) : null;
    // Gefallene Mitglieder einer Gruppe haben keinen Zug.
    if (tok) return c.id !== ctx.combat.currentId && tok.hp === 0 ? [] : [tok];
    return c.characterId ? linkedTokens(ctx.db, ctx.advId, c.characterId) : [];
  });
}

/** Zugbeginn bzw. Zugende: Flächen mit diesem Auslöser, in denen oder auf deren Hitzeseite die Figuren am Zug stehen. */
export function turnHitsAt(ctx: DbCtx & { combat: Combat }, trigger: AreaTrigger): AreaHit[] {
  return turnTokens(ctx).flatMap((t) =>
    hits(
      ctx,
      t,
      (p, g) =>
        (p.area.effect?.trigger ?? 'start') === trigger &&
        (reachesToken(p, t, g) || inHeat(p, t, g)),
    ),
  );
}

/**
 * Bewegung von `path[0]` aus: Flächen, die die Figur betritt oder durchquert. Ein Teleport am
 * Ende zählt mit; führt er auf ein anderes Stockwerk, zählt nur die Ankunft dort. Bewegt sich eine Aura über andere, lösen sie erst zu deren Zugbeginn aus.
 */
export function moveHits(
  ctx: DbCtx & { combat: Combat },
  tokenId: string,
  fromSceneId: string,
  path: readonly { x: number; y: number }[],
): AreaHit[] {
  const t = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  const start = path[0];
  if (!t || !start) return [];
  const last = path.at(-1)!;
  const jumped = last.x !== t.x || last.y !== t.y;
  return hits(ctx, t, (p, g) => {
    if (p.carrierId === t.id) return false;
    const circle = circleAtHeight(p, t, g);
    if (!circle) return false;
    if (t.sceneId !== fromSceneId) return insideArea(circle, t, t.size, g);
    if (entersArea(circle, path, t.size, g)) return true;
    return jumped && !insideArea(circle, start, t.size, g) && insideArea(circle, t, t.size, g);
  });
}

/**
 * Versetzte Fläche, bisher bei `from`: trifft, wen sie erreicht oder überstreicht (Regelstand 2024).
 * Wer schon darin stand, zählt nicht. Von Hand verschobene Flächen ohne eigene Bewegung treffen nie.
 */
export function sweepHits(
  ctx: DbCtx & { combat: Combat },
  areaId: string,
  from: { sceneId: string; x: number; y: number },
): AreaHit[] {
  // Außerhalb des Kampfs zählt keine Runde mit: Hin- und Herziehen träfe sonst beliebig oft.
  if (!ctx.combat.active || !rulesOf(editionOf(ctx)).areaMoveHits) return [];
  const at = areasAt(ctx, from.sceneId);
  const now = at?.placed.find((p) => p.area.id === areaId)?.area;
  if (!at || !now || !isMovable(now)) return [];
  const [dx, dy] = [now.x - from.x, now.y - from.y];
  return sceneTokens(ctx.db, ctx.advId, at.scene).flatMap((t) =>
    hits(ctx, t, (p, g) => {
      const circle = p.area.id === areaId && circleAtHeight(p, t, g);
      // Aus Sicht der Fläche kommt die Figur auf sie zu.
      return !!circle && entersArea(circle, [{ x: t.x + dx, y: t.y + dy }, t], t.size, g);
    }),
  );
}

/** Spielzeit einer Runde in Sekunden. */
const ROUND_SECONDS = 6;

/**
 * Reise ab `path[0]`: Flächen, die die Figur unterwegs betritt, jede höchstens einmal. `after` sind
 * die Sekunden bis zum Aufbruch zu jedem Wegpunkt: Bis dahin abgelaufene Flächen zählen nicht, Auren
 * der Mitreisenden (`group`) auch nicht.
 */
export function travelHits(
  ctx: DbCtx & { combat: Combat },
  trip: {
    tokenId: string;
    sceneId: string;
    path: readonly { x: number; y: number }[];
    after: readonly number[];
    group: ReadonlySet<string>;
  },
): AreaHit[] {
  const t = getOne(ctx.db, 'tokens', toToken, trip.tokenId, ctx.advId);
  if (!t || t.sceneId !== trip.sceneId) return [];
  return hits(ctx, t, (p, g) => {
    if (p.carrierId && trip.group.has(p.carrierId)) return false;
    const circle = circleAtHeight(p, t, g);
    if (!circle) return false;
    const { rounds } = p.area;
    return trip.path.slice(1).some((to, i) => {
      if (rounds !== null && rounds * ROUND_SECONDS <= trip.after[i]!) return false;
      return entersArea(circle, [trip.path[i]!, to], t.size, g);
    });
  });
}

/** Steigen oder Sinken von Höhe `from` aus: Flächen, in die die Figur dabei gerät (auch hindurch). */
export function climbHits(
  ctx: DbCtx & { combat: Combat },
  tokenId: string,
  from: number,
): AreaHit[] {
  const t = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (!t) return [];
  const [low, high] = [Math.min(from, heightOf(t)), Math.max(from, heightOf(t))];
  return hits(ctx, t, (p, g) => {
    const nearest = Math.min(high, Math.max(low, p.elevation));
    return (
      p.carrierId !== t.id &&
      !reachesToken(p, { ...t, elevation: from }, g) &&
      reachesToken(p, { ...t, elevation: nearest }, g)
    );
  });
}
