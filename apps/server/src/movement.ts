import {
  blockingWalls,
  armorSpeedPenalty,
  exceedsSpeed,
  metersPerCell,
  heightOf,
  loadFactor,
  ridersOf,
  isAirborne,
  joinReaches,
  pathMeters,
  difficultExtra,
  loseAim,
  markedSpeed,
  dazedStill,
  isOffGuard,
  movementLeft,
  speedFromValues,
  threatReaches,
  wallCover,
  withinReach,
  combatTurnKey,
  dragFactor,
  turnMembers,
  turnSpeed,
  type Character,
  type Combat,
  type Combatant,
  type Condition,
  type Scene,
  type Token,
  boostedSpeed,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter, editionOf } from './repo';
import type { Rooms } from './rooms';
import { sceneTokens } from './visibility';
import { areaRegions } from './areas';
import { ridersOn } from './carry';
import { heldBy } from './maneuver';
import type { NewMessage } from './actions';

/**
 * Bewegung im Kampf: Strecke der Figur am Zug mitzählen (Bewegungsrate aus dem Bogen),
 * Spieler am Überschreiten hindern (SL darf), Gelegenheitsangriffe melden.
 */

export interface MoveCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  combat: Combat;
  isGm: boolean;
}

type Point = { x: number; y: number; elevation?: number };

const round1 = (n: number): number => Math.round(n * 10) / 10;

export interface MovePlan {
  combatant: Combatant;
  /** Ausgangspunkt dieser Bewegung (Beginn des Ziehens). */
  start: Point;
  /** Zwischenstand beim Ziehen: noch nicht zählen. */
  drag: boolean;
  /** Strecke dieser Bewegung in Metern. */
  dist: number;
  /** Erlaubte Bewegung im Zug; null = Bewegungsrate unbekannt. */
  limit: number | null;
  /** Reittier oder Fahrzeug im Zug des Reiters: zählt gegen dessen eigene Bewegungsrate. */
  ride?: boolean;
  /** Ohne Karte zählen keine Meter: Es zählt nur, ob sich die Figur bewegen kann. */
  free?: boolean;
  /** Im Liegen gekrochen. */
  crawl?: boolean;
}

/** Startpunkt laufender Zieh-Vorgänge (je Figur und Zug). */
const dragStarts = new Map<string, Point & { turn: string }>();

const turnKey = combatTurnKey;

/** Kampfteilnehmer am Zug, wenn die Figur zu ihm gehört. */
export function moverOf(combat: Combat, t: Token): Combatant | undefined {
  if (!combat.active) return undefined;
  return turnMembers(combat).find((c) =>
    c.tokenId ? c.tokenId === t.id : !!c.characterId && c.characterId === t.characterId,
  );
}

/** Wessen Zug die Bewegung zählt: der der Figur, sonst der eines Reiters auf ihr. */
export function turnOf(
  ctx: Pick<MoveCtx, 'db' | 'advId' | 'combat'>,
  t: Token,
): { combatant: Combatant; ride: boolean } | undefined {
  if (!ctx.combat.active) return undefined;
  const own = moverOf(ctx.combat, t);
  if (own) return { combatant: own, ride: false };
  for (const r of ridersOn(ctx, t)) {
    const rider = moverOf(ctx.combat, r);
    if (rider) return { combatant: rider, ride: true };
  }
  return undefined;
}

/** Bewegungsrate der Figur (verknüpfter Bogen, sonst Bogen des Teilnehmers; Reittier: nur eigener). */
function baseSpeed(ctx: MoveCtx, t: Token, c: Combatant, ride = false): number | null {
  const charId = t.characterId ?? (ride ? null : c.characterId);
  if (!charId) return null;
  const ch = getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId);
  // Schwere Rüstung ohne genug Stärke: −3 m (Zwerge ausgenommen).
  const base = speedFromValues(editionOf(ctx), ch?.values, t.conditions, armorSpeedPenalty(ch));
  // Hast verdoppelt, Verlangsamen halbiert die Bewegungsrate.
  if (base === null) return null;
  return markedSpeed(boostedSpeed(base, t), combatantOf(ctx.combat, t)?.marks);
}

/** Erlaubte Bewegung für diesen Zug; null = unbekannt. */
export function moveLimit(ctx: MoveCtx, t: Token, c: Combatant, ride = false): number | null {
  if (c.surprised || dazedStill(c)) return 0;
  const base = baseSpeed(ctx, t, c, ride);
  if (base === null) return null;
  // Wer jemanden gepackt hält, bewegt sich halb so schnell (außer bei viel kleineren Zielen).
  // Auch das Reittier zieht mit, wen seine Reiter gepackt halten.
  const aboard = ridersOn(ctx, t);
  const held = heldBy(ctx, ctx.combat, [t, ...aboard]).map((x) => x.size);
  const carried = aboard.filter((r) => r.carrier === t.id);
  const load = loadFactor(
    t.size,
    carried.map((r) => r.size),
  );
  // Raffinierter Schlag „Zurückziehen“: halbe Bewegungsrate zusätzlich.
  const speed = turnSpeed(editionOf(ctx), base, t.conditions, c.dash ?? false);
  const slip = c.slip && !ride ? turnSpeed(editionOf(ctx), base, t.conditions, false) / 2 : 0;
  return (speed + slip) * Math.min(dragFactor(t.size, held), load);
}

/** Bewegung planen und prüfen; undefined = keine Figur am Zug (nicht zählen). */
export function planMove(
  ctx: MoveCtx,
  t: Token,
  scene: Scene,
  to: Point,
  drag: boolean,
  waypoints: readonly Point[] = [],
): MovePlan | undefined {
  const turnTaker = turnOf(ctx, t);
  if (!turnTaker) return undefined;
  const { combatant, ride } = turnTaker;
  const key = `${ctx.advId}:${t.id}`;
  const turn = turnKey(ctx.combat);
  const known = dragStarts.get(key);
  const start = known && known.turn === turn ? { x: known.x, y: known.y } : { x: t.x, y: t.y };
  if (drag) dragStarts.set(key, { ...start, turn });
  else dragStarts.delete(key);
  if (scene.zones) {
    const limit = moveLimit(ctx, t, combatant, ride);
    return { combatant, start, drag, dist: 0, limit, ride, free: true };
  }
  // Mit Wegpunkten: Summe der Teilstrecken (nie kürzer als die Luftlinie).
  const path = [start, ...waypoints, to];
  const base = pathMeters(path, scene.gridSize, metersPerCell(scene));
  // Schwieriges Gelände (Regionen, Zauberflächen): jede Strecke darin kostet doppelt.
  // Wer über dem Boden ist, bleibt von Bodenregionen unberührt.
  const rough = [...(isAirborne(t) ? [] : (scene.regions ?? [])), ...areaRegions(ctx, scene, t)];
  const dist = round1(base + difficultExtra(rough, path, scene.gridSize, base));
  const crawl = !ride && t.conditions.includes('prone');
  return { combatant, start, drag, dist, limit: moveLimit(ctx, t, combatant, ride), ride, crawl };
}

/** Höhenwechsel im Kampf: kostet Bewegung wie eine waagerechte Strecke; undefined = nicht am Zug. */
export function planClimb(ctx: MoveCtx, t: Token, scene: Scene, to: number): MovePlan | undefined {
  const turnTaker = turnOf(ctx, t);
  if (!turnTaker) return undefined;
  const { combatant, ride } = turnTaker;
  // Aufgerundet (ohne Rechenrauschen): viele winzige Schritte sind nicht umsonst.
  const exact = Math.abs(to - heightOf(t)) * metersPerCell(scene);
  const dist = Math.ceil(exact * 10 - 1e-6) / 10;
  const start = { x: t.x, y: t.y };
  return { combatant, start, drag: false, dist, limit: moveLimit(ctx, t, combatant, ride), ride };
}

/**
 * Auf- und Absteigen kostet im eigenen Zug die halbe Bewegungsrate; undefined = nicht am Zug oder
 * Bewegungsrate unbekannt.
 */
export function planMount(ctx: MoveCtx, t: Token): MovePlan | undefined {
  const combatant = moverOf(ctx.combat, t);
  const base = combatant && baseSpeed(ctx, t, combatant);
  if (!combatant || !base) return undefined;
  const limit = moveLimit(ctx, t, combatant);
  return { combatant, start: { x: t.x, y: t.y }, drag: false, dist: round1(base / 2), limit };
}

/**
 * Aufstehen im eigenen Zug: halbe Bewegungsrate. Gekrochene Meter zählen danach doppelt, weil das
 * Limit im Liegen halbiert war. undefined = nicht am Zug oder Bewegungsrate unbekannt.
 */
export function planStand(ctx: MoveCtx, t: Token): MovePlan | undefined {
  const combatant = moverOf(ctx.combat, t);
  const base = combatant && baseSpeed(ctx, t, combatant);
  if (!combatant || !base) return undefined;
  const upright = { ...t, conditions: t.conditions.filter((c) => c !== 'prone') };
  return {
    combatant,
    start: { x: t.x, y: t.y },
    drag: false,
    dist: round1((combatant.crawled ?? 0) + base / 2),
    limit: moveLimit(ctx, upright, combatant),
  };
}

const movedOf = (plan: MovePlan): number =>
  (plan.ride ? plan.combatant.rode : plan.combatant.moved) ?? 0;

/** Spieler über dem Limit? Liefert die übrige Bewegung, sonst null. */
export function overLimit(ctx: MoveCtx, plan: MovePlan): number | null {
  if (ctx.isGm || plan.limit === null) return null;
  if (plan.free) return plan.limit === 0 ? 0 : null;
  const moved = movedOf(plan);
  return exceedsSpeed(plan.limit, moved + plan.dist) ? movementLeft(plan.limit, moved) : null;
}

/** Zieh-Vorgang abbrechen (Figur zurück auf den Start). */
export function cancelDrag(advId: string, tokenId: string): void {
  dragStarts.delete(`${advId}:${tokenId}`);
}

/** Abgeschlossene Bewegung im Kampfstand zählen; neuer Stand oder undefined bei Zwischenstand. */
export function countMove(combat: Combat, plan: MovePlan): Combat | undefined {
  if (plan.drag || (plan.dist === 0 && !plan.free)) return undefined;
  const total = round1(movedOf(plan) + plan.dist);
  const crawled = round1((plan.combatant.crawled ?? 0) + plan.dist);
  const spent = plan.ride ? { rode: total } : { moved: total, ...(plan.crawl ? { crawled } : {}) };
  return {
    ...combat,
    combatants: combat.combatants.map((c) =>
      // Wer sich bewegt, zielt nicht mehr.
      c.id === plan.combatant.id ? { ...loseAim(c), ...spent } : c,
    ),
  };
}

/** Wer nicht handeln kann, greift nicht an. */
const HELPLESS: readonly Condition[] = ['unconscious', 'paralyzed', 'stunned', 'dead'];

/** Gehört die Figur zu einem Spieler (eigene Figur oder Bogen eines Spielers)? */
function playerSide(ctx: MoveCtx, t: Token): boolean {
  if (t.ownerPlayerId !== null) return true;
  if (!t.characterId) return false;
  const c = getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId);
  return !!c && c.ownerPlayerId !== null;
}

/** Punkte auf dem Weg `from` → `to` im Abstand von höchstens einem halben Feld (ohne Ziel). */
function pathPoints(from: Point, to: Point, gridSize: number): Point[] {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(len / (gridSize / 2)));
  return Array.from({ length: steps }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / steps,
    y: from.y + ((to.y - from.y) * i) / steps,
  }));
}

/** Kampfteilnehmer zu einer Figur (über Figur oder Bogen). */
function combatantOf(combat: Combat, t: Token): Combatant | undefined {
  return combat.combatants.find((c) =>
    c.tokenId ? c.tokenId === t.id : !!c.characterId && c.characterId === t.characterId,
  );
}

/** Reaktion verbraucht, überrascht oder vom Taumelhieb getroffen? */
const cannotReact = (c: Combatant | undefined): boolean =>
  !!c?.reaction || !!c?.surprised || isOffGuard(c);

/** Schon gemeldete Paare (Angreifer→Ziel, je Reichweite) im laufenden Zug, je Abenteuer. */
const warned = new Map<string, { turn: string; pairs: Set<string> }>();

/** Paar in diesem Zug schon gemeldet? Merkt es sich sonst. */
function alreadyWarned(ctx: MoveCtx, attackerId: string, targetId: string, reach: number): boolean {
  const turn = turnKey(ctx.combat);
  const known = warned.get(ctx.advId);
  const entry = known && known.turn === turn ? known : { turn, pairs: new Set<string>() };
  warned.set(ctx.advId, entry);
  const key = `${attackerId}>${targetId}@${reach}`;
  if (entry.pairs.has(key)) return true;
  entry.pairs.add(key);
  return false;
}

/** Bogen einer Figur, sonst der ihres Kampfteilnehmers. */
function sheetOf(ctx: MoveCtx, t: Token): Character | null {
  const id = t.characterId ?? combatantOf(ctx.combat, t)?.characterId;
  return (id && getOne(ctx.db, 'characters', toCharacter, id, ctx.advId)) || null;
}

/** Feind und die Reichweiten (Meter) seiner Angriffe, die gerade verlassen wurden. */
export interface Threat {
  foe: Token;
  reaches: number[];
}

/**
 * Feinde, deren Nahkampfreichweite die Figur auf dem Weg `from` → `to` verlässt (5e): jeder Angriff
 * zählt mit seiner eigenen Reichweite, auch im Vorbeigehen, nie durch Wände (volle Deckung).
 * Je Paar und Reichweite höchstens einmal pro Zug, nur mit freier Reaktion.
 */
export function opportunityThreats(
  ctx: MoveCtx,
  scene: Scene,
  mover: Token,
  from: Point,
  to: Point,
): Threat[] {
  const here = sceneTokens(ctx.db, ctx.advId, scene);
  // Ein Reittier der SL steht auf der Seite seines Reiters.
  const sideOf = (t: Token) => [t, ...ridersOf(here, t)].some((x) => playerSide(ctx, x));
  const side = sideOf(mover);
  const path = pathPoints(from, to, scene.gridSize).map((p) => ({ ...mover, ...p }));
  const after = { ...mover, ...to };
  const aboard = new Set(ridersOf(here, mover).map((r) => r.id));
  const walls = blockingWalls(scene.walls, scene.doors);
  const leaves = (e: Token, reach: number) =>
    !withinReach(e, after, reach, scene) &&
    path.some(
      (p) => withinReach(e, p, reach, scene) && wallCover(e, p, scene.gridSize, walls) !== 'total',
    );
  return here
    .filter(
      (e) =>
        e.id !== mover.id &&
        !aboard.has(e.id) &&
        e.hp !== 0 &&
        !e.conditions.some((c) => HELPLESS.includes(c)) &&
        sideOf(e) !== side &&
        !cannotReact(combatantOf(ctx.combat, e)),
    )
    .flatMap((foe) => {
      const reaches = threatReaches(sheetOf(ctx, foe)).filter((r) => leaves(foe, r));
      const fresh = reaches.filter((r) => !alreadyWarned(ctx, foe.id, mover.id, r));
      return fresh.length ? [{ foe, reaches }] : [];
    });
}

/** Hinweis „Gelegenheitsangriff möglich“; verdeckt, wenn ein NSC zuschlagen darf oder etwas geheim ist. */
export function opportunityMessage(
  ctx: MoveCtx,
  { foe: attacker, reaches }: Threat,
  target: Token,
): NewMessage {
  const secret = (t: Token) =>
    ctx.rooms.combatantSecret(ctx.advId, { hidden: false, tokenId: t.id });
  const hidden = !playerSide(ctx, attacker) || secret(attacker) || secret(target);
  return {
    kind: 'system',
    text: `Gelegenheitsangriff möglich: ${attacker.name} gegen ${target.name}.`,
    i18n: {
      key: 'logOpportunity',
      params: {
        name: attacker.name,
        target: target.name,
        attackerId: attacker.id,
        targetId: target.id,
        turn: turnKey(ctx.combat),
        reaches: joinReaches(reaches),
      },
    },
    roll: null,
    hidden,
    about: attacker.id,
    who: { name: attacker.id, target: target.id },
    characterName: null,
    target: null,
  };
}
