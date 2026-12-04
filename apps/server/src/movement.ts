import {
  adjacent,
  armorSpeedPenalty,
  exceedsSpeed,
  metersPerCell,
  moveMeters,
  movementLeft,
  speedFromValues,
  buffSpeedFactor,
  dragFactor,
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

type Point = { x: number; y: number };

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

const turnKey = (c: Combat): string => `${c.round}:${c.currentId ?? ''}`;

/** Kampfteilnehmer am Zug, wenn die Figur zu ihm gehört. */
export function moverOf(combat: Combat, t: Token): Combatant | undefined {
  if (!combat.active) return undefined;
  const c = combat.combatants.find((x) => x.id === combat.currentId);
  if (!c) return undefined;
  if (c.tokenId) return c.tokenId === t.id ? c : undefined;
  return c.characterId && c.characterId === t.characterId ? c : undefined;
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
): MovePlan | undefined {
  const combatant = moverOf(ctx.combat, t);
  if (!combatant) return undefined;
  const key = `${ctx.advId}:${t.id}`;
  const turn = turnKey(ctx.combat);
  const known = dragStarts.get(key);
  const start = known && known.turn === turn ? { x: known.x, y: known.y } : { x: t.x, y: t.y };
  if (drag) dragStarts.set(key, { ...start, turn });
  else dragStarts.delete(key);
  const dist = moveMeters(start, to, scene.gridSize, metersPerCell(scene));
  return { combatant, start, drag, dist, limit: moveLimit(ctx, t, combatant) };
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

/** Feinde, deren Nahkampfreichweite die Figur auf dem Weg `from` → `to` verlässt. */
export function opportunityThreats(
  ctx: MoveCtx,
  scene: Scene,
  mover: Token,
  from: Point,
  to: Point,
): Token[] {
  const side = playerSide(ctx, mover);
  const before = { ...mover, ...from };
  const after = { ...mover, ...to };
  return sceneTokens(ctx.db, ctx.advId, scene).filter(
    (e) =>
      e.id !== mover.id &&
      e.hp !== 0 &&
      !e.conditions.some((c) => HELPLESS.includes(c)) &&
      adjacent(before, e, scene.gridSize) &&
      !adjacent(after, e, scene.gridSize) &&
      playerSide(ctx, e) !== side,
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
      },
    },
    roll: null,
    hidden,
    characterName: null,
    target: null,
  };
}
