import {
  adjacent,
  armorSpeedPenalty,
  exceedsSpeed,
  metersPerCell,
  heightOf,
  isAirborne,
  pathMeters,
  difficultExtra,
  movementLeft,
  speedFromValues,
  buffSpeedFactor,
  combatTurnKey,
  dragFactor,
  turnMembers,
  turnSpeed,
  type Combat,
  type Combatant,
  type Condition,
  type Scene,
  type Token,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter, toToken } from './repo';
import type { Rooms } from './rooms';
import { sceneTokens } from './visibility';
import { areaRegions } from './areas';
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

/** Bewegungsrate der Figur (verknüpfter Bogen, sonst Bogen des Teilnehmers). */
function baseSpeed(ctx: MoveCtx, t: Token, c: Combatant): number | null {
  const charId = t.characterId ?? c.characterId;
  if (!charId) return null;
  const ch = getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId);
  // Schwere Rüstung ohne genug Stärke: −3 m (Zwerge ausgenommen).
  const base = speedFromValues(ch?.values, t.conditions, armorSpeedPenalty(ch));
  // Hast verdoppelt, Verlangsamen halbiert die Bewegungsrate.
  return base === null ? null : base * buffSpeedFactor(t.buffs);
}

/** Erlaubte Bewegung für diesen Zug; null = unbekannt. */
export function moveLimit(ctx: MoveCtx, t: Token, c: Combatant): number | null {
  if (c.surprised) return 0;
  const base = baseSpeed(ctx, t, c);
  if (base === null) return null;
  // Wer jemanden gepackt hält, bewegt sich halb so schnell (außer bei viel kleineren Zielen).
  const held = (c.grapples ?? [])
    .map((id) => getOne(ctx.db, 'tokens', toToken, id, ctx.advId))
    .filter((x): x is Token => !!x && x.conditions.includes('grappled'))
    .map((x) => x.size);
  return turnSpeed(base, t.conditions, c.dash ?? false) * dragFactor(t.size, held);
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
  const combatant = moverOf(ctx.combat, t);
  if (!combatant) return undefined;
  const key = `${ctx.advId}:${t.id}`;
  const turn = turnKey(ctx.combat);
  const known = dragStarts.get(key);
  const start = known && known.turn === turn ? { x: known.x, y: known.y } : { x: t.x, y: t.y };
  if (drag) dragStarts.set(key, { ...start, turn });
  else dragStarts.delete(key);
  // Mit Wegpunkten: Summe der Teilstrecken (nie kürzer als die Luftlinie).
  const path = [start, ...waypoints, to];
  const base = pathMeters(path, scene.gridSize, metersPerCell(scene));
  // Schwieriges Gelände (Regionen, Zauberflächen): jede Strecke darin kostet doppelt.
  // Wer über dem Boden ist, bleibt von Bodenregionen unberührt.
  const rough = [...(isAirborne(t) ? [] : (scene.regions ?? [])), ...areaRegions(ctx, scene, t)];
  const dist = round1(base + difficultExtra(rough, path, scene.gridSize, base));
  return { combatant, start, drag, dist, limit: moveLimit(ctx, t, combatant) };
}

/** Höhenwechsel im Kampf: kostet Bewegung wie eine waagerechte Strecke; undefined = nicht am Zug. */
export function planClimb(ctx: MoveCtx, t: Token, scene: Scene, to: number): MovePlan | undefined {
  const combatant = moverOf(ctx.combat, t);
  if (!combatant) return undefined;
  // Aufgerundet (ohne Rechenrauschen): viele winzige Schritte sind nicht umsonst.
  const exact = Math.abs(to - heightOf(t)) * metersPerCell(scene);
  const dist = Math.ceil(exact * 10 - 1e-6) / 10;
  const start = { x: t.x, y: t.y };
  return { combatant, start, drag: false, dist, limit: moveLimit(ctx, t, combatant) };
}

/** Spieler über dem Limit? Liefert die übrige Bewegung, sonst null. */
export function overLimit(ctx: MoveCtx, plan: MovePlan): number | null {
  if (ctx.isGm || plan.limit === null) return null;
  const moved = plan.combatant.moved ?? 0;
  return exceedsSpeed(plan.limit, moved + plan.dist) ? movementLeft(plan.limit, moved) : null;
}

/** Zieh-Vorgang abbrechen (Figur zurück auf den Start). */
export function cancelDrag(advId: string, tokenId: string): void {
  dragStarts.delete(`${advId}:${tokenId}`);
}

/** Abgeschlossene Bewegung im Kampfstand zählen; neuer Stand oder undefined bei Zwischenstand. */
export function countMove(combat: Combat, plan: MovePlan): Combat | undefined {
  if (plan.drag || plan.dist === 0) return undefined;
  const moved = Math.round(((plan.combatant.moved ?? 0) + plan.dist) * 10) / 10;
  return {
    ...combat,
    combatants: combat.combatants.map((c) => (c.id === plan.combatant.id ? { ...c, moved } : c)),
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

/** Reaktion verbraucht oder überrascht? */
const cannotReact = (c: Combatant | undefined): boolean => !!c?.reaction || !!c?.surprised;

/** Schon gemeldete Paare (Angreifer→Ziel) im laufenden Zug, je Abenteuer. */
const warned = new Map<string, { turn: string; pairs: Set<string> }>();

/** Paar in diesem Zug schon gemeldet? Merkt es sich sonst. */
function alreadyWarned(ctx: MoveCtx, attackerId: string, targetId: string): boolean {
  const turn = turnKey(ctx.combat);
  const known = warned.get(ctx.advId);
  const entry = known && known.turn === turn ? known : { turn, pairs: new Set<string>() };
  warned.set(ctx.advId, entry);
  const key = `${attackerId}>${targetId}`;
  if (entry.pairs.has(key)) return true;
  entry.pairs.add(key);
  return false;
}

/**
 * Feinde, deren Nahkampfreichweite die Figur auf dem Weg `from` → `to` verlässt (5e):
 * auch im Vorbeigehen, je Paar höchstens einmal pro Zug, nur mit freier Reaktion.
 */
export function opportunityThreats(
  ctx: MoveCtx,
  scene: Scene,
  mover: Token,
  from: Point,
  to: Point,
): Token[] {
  const side = playerSide(ctx, mover);
  const path = pathPoints(from, to, scene.gridSize).map((p) => ({ ...mover, ...p }));
  const after = { ...mover, ...to };
  return sceneTokens(ctx.db, ctx.advId, scene).filter(
    (e) =>
      e.id !== mover.id &&
      e.hp !== 0 &&
      !e.conditions.some((c) => HELPLESS.includes(c)) &&
      !adjacent(after, e, scene.gridSize) &&
      path.some((p) => adjacent(p, e, scene.gridSize)) &&
      playerSide(ctx, e) !== side &&
      !cannotReact(combatantOf(ctx.combat, e)) &&
      !alreadyWarned(ctx, e.id, mover.id),
  );
}

/** Hinweis „Gelegenheitsangriff möglich“; verdeckt, wenn ein NSC zuschlagen darf oder etwas geheim ist. */
export function opportunityMessage(ctx: MoveCtx, attacker: Token, target: Token): NewMessage {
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
