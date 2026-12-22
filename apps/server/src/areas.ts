import {
  AREAS_MAX,
  AREAS_PER_PLAYER,
  AREA_DEFAULT_COLOR,
  AREA_WIDTH_DEFAULT,
  abilityModifier,
  areaAffects,
  areaTerrain,
  circleAtHeight,
  combatTurnKey,
  turnMembers,
  entersArea,
  heightOf,
  insideArea,
  isDirected,
  magicValues,
  parseDice,
  placedAreas,
  reachesToken,
  spellBaseName,
  spellDc,
  type AreaEffect,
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
import { getOne, toCharacter, toScene, toToken } from './repo';
import { linkedTokens } from './hplink';
import { sceneTokens, type Viewer } from './visibility';
import { ActionError } from './actions';
import { playerSide } from './attack';
import { casterKeyOf } from './buffs';
import type { Rooms } from './rooms';

/**
 * Bleibende Zauberflächen und Auren (shared/areas.ts) auf dem Server: speichern (`scenes.areas`,
 * `tokens.areas`), altern lassen, mit der Konzentration entfernen und feststellen, wen sie zu
 * Zugbeginn bzw. beim Betreten treffen. Rettungswurf und Schaden löst actions.ts aus.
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
function mapAreas(ctx: Store, fn: (a: SpellArea) => SpellArea | null): void {
  const rows = (table: 'scenes' | 'tokens') =>
    ctx.db
      .prepare(`SELECT * FROM ${table} WHERE adventure_id = ? AND areas <> '[]'`)
      .all(ctx.advId) as Record<string, unknown>[];
  const next = (list: readonly SpellArea[]) => {
    const mapped = list.map(fn);
    return mapped.some((a, i) => a !== list[i]) ? mapped.filter((a) => a !== null) : null;
  };
  for (const s of rows('scenes').map(toScene)) {
    const areas = next(s.areas ?? []);
    if (areas) writeScene(ctx, s, areas);
  }
  for (const t of rows('tokens').map(toToken)) {
    const areas = next(t.areas ?? []);
    if (areas) writeToken(ctx, t, areas);
  }
}

/** Flächen eines Zaubers entfernen (Konzentration endet, Gegenzauber). */
export function dropAreas(ctx: Store, castId: string): void {
  mapAreas(ctx, (a) => (a.castId === castId ? null : a));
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

/** Restdauer, mit der Flächen beim Kampfende auslaufen (1 Minute). */
const COMBAT_ROUNDS = 10;

export const endCombatAreas = (ctx: Store): string[] =>
  ageAreas(ctx, COMBAT_ROUNDS, (a) => a.rounds !== null && a.rounds <= COMBAT_ROUNDS);

/** Figur, die der Sprecher auf der Szene führt (Träger der Aura). */
function casterToken(ctx: DbCtx, as: string, sceneId: string): Token {
  const own = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  const tok = own ?? linkedTokens(ctx.db, ctx.advId, as).find((t) => t.sceneId === sceneId);
  if (!tok) throw new ActionError('noCasterToken');
  return tok;
}

/**
 * Wirkung einer Spielerfläche: Der Server zieht den Schaden selbst ab, darum muss die Fähigkeit
 * im Bogen stehen, und der SG kommt vom Bogen statt aus der Nachricht.
 */
function sheetEffect(sheet: Character | null | undefined, msg: AreaCast): AreaEffect | null {
  const name = spellBaseName(msg.label);
  const known = sheet?.items.some((i) => i.kind === 'ability' && spellBaseName(i.name) === name);
  if (!sheet || !known) throw new ActionError('forbidden');
  return msg.effect && { ...msg.effect, dc: Math.min(40, Math.max(1, spellDc(sheet))) };
}

/** Form nur, wenn sie vom Kreis abweicht; Richtung und Breite nur, wo sie zählen. */
function shapeFields({ shape, angle, width }: AreaCast): Partial<SpellArea> {
  if (!shape || shape === 'circle') return {};
  return {
    shape,
    ...(isDirected(shape) ? { angle: angle ?? 0 } : {}),
    ...(shape === 'line' ? { width: width ?? AREA_WIDTH_DEFAULT } : {}),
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
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  if (!scene) throw new ActionError('noActiveScene');
  const authorId = viewer.role === 'gm' ? 'gm' : viewer.playerId;
  const caster = casterKeyOf(ctx, msg.as);
  const carrier = msg.at ? null : casterToken(ctx, msg.as, scene.id);
  const isOld = (a: SpellArea) => a.caster === caster && a.name === msg.label;
  const kept = ((carrier ? carrier.areas : scene.areas) ?? []).filter((a) => !isOld(a));
  const own = kept.filter((a) => a.authorId === authorId).length;
  if (kept.length >= AREAS_MAX || (!isGm && own >= AREAS_PER_PLAYER))
    throw new ActionError('tooManyAreas');
  const sheet = getOne(ctx.db, 'characters', toCharacter, caster, ctx.advId);
  const party = viewer.role === 'player' || !!sheet?.ownerPlayerId;
  const area: SpellArea = {
    id: newId(),
    name: msg.label,
    x: Math.round(msg.at?.x ?? 0),
    y: Math.round(msg.at?.y ?? 0),
    cells: msg.cells,
    ...(carrier ? {} : shapeFields(msg)),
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
    if (viewer.role !== 'gm' && a.authorId !== viewer.playerId) return a;
    found = a;
    return null;
  });
  if (!found) throw new ActionError('notFound', { what: 'area' });
  return found.castId;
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
function firstThisTurn(advId: string, combat: Combat, key: string): boolean {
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

/** Zugbeginn: Flächen, in denen die Figuren am Zug stehen. */
export function turnStartHits(ctx: DbCtx & { combat: Combat }): AreaHit[] {
  if (!ctx.combat.active) return [];
  const tokens = turnMembers(ctx.combat).flatMap((c) => {
    const tok = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.advId) : null;
    // Gefallene Mitglieder einer Gruppe haben keinen Zug.
    if (tok) return c.id !== ctx.combat.currentId && tok.hp === 0 ? [] : [tok];
    return c.characterId ? linkedTokens(ctx.db, ctx.advId, c.characterId) : [];
  });
  return tokens.flatMap((t) => hits(ctx, t, (p, g) => reachesToken(p, t, g)));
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
