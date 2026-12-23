import {
  allowedLanding,
  fallDamage,
  fallFrom,
  freeSpot,
  rollDice,
  type Fall,
  type Region,
  type Scene,
  type Token,
} from '@vtt/shared';
import { playerSide } from './attack';
import { setTokenCondition } from './conditions';
import { carryAlong, ridersOn, setCarrier } from './carry';
import { moveToFloor } from './floors';
import { arrivalAt, landOnRegions, obstaclesOn, type TriggerCtx } from './regions';
import { allScenes, getOne, toToken } from './repo';

/**
 * Wege zwischen Stockwerken und Szenen: Treppe/Übergang (auf Wunsch mit der ganzen Gruppe) und
 * Sturz durch eine Öffnung im Boden.
 */

export interface PassageCtx extends TriggerCtx {
  /** Schaden über den üblichen Weg abziehen (Abwehr, Konzentration, Protokoll, Rücknahme). */
  hurt(tokenId: string, amount: number, source: string): void;
}

/** Figuren der Gruppe auf der Szene, die mitgehen können: sichtbar und nicht festgesetzt (Schloss). */
function companyOf(ctx: PassageCtx, scene: Scene, mover: Token): string[] {
  if (ctx.combat.active || mover.hidden || !playerSide(ctx, mover)) return [];
  const rows = ctx.db
    .prepare('SELECT * FROM tokens WHERE scene_id = ? AND adventure_id = ? AND id != ?')
    .all(scene.id, ctx.advId, mover.id) as Record<string, unknown>[];
  return rows
    .map(toToken)
    .filter((t) => !t.hidden && !t.locked && playerSide(ctx, t))
    .map((t) => t.id);
}

/** Figur (und bei `group` ihre Gruppe) in die Ziel-Region versetzen. */
export function takePassage(
  ctx: PassageCtx,
  scene: Scene,
  mover: Token,
  way: { target: { scene: Scene; region: Region }; group: boolean },
): void {
  const { target } = way;
  const company = way.group ? companyOf(ctx, scene, mover) : [];
  // Wer auf jemandem sitzt, der selbst geht, kommt mit ihm an.
  const aboard = new Set(
    [mover.id, ...company].flatMap((id) => {
      const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
      return t ? ridersOn(ctx, t).map((r) => r.id) : [];
    }),
  );
  for (const id of [mover.id, ...company.filter((x) => !aboard.has(x))]) {
    // Eine Falle kann TP, Zustände oder die Figur selbst (Beschwörung) genommen haben.
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (!t) continue;
    const at = arrivalAt(ctx, target, t);
    // Kommt der eigene Träger nicht mit, ist die Figur abgestiegen.
    setCarrier(ctx, id, null);
    if (target.scene.id !== scene.id) {
      moveToFloor(ctx, t, target.scene, at);
      continue;
    }
    ctx.db.prepare('UPDATE tokens SET x = ?, y = ? WHERE id = ?').run(at.x, at.y, id);
    ctx.rooms.broadcastEntity(ctx.advId, 'token', { ...t, ...at, carrier: undefined });
    carryAlong(ctx, t, at, scene);
  }
}

/**
 * Steht die Figur über einer offenen Öffnung und fliegt nicht, stürzt sie auf das Stockwerk
 * darunter: Schaden und „liegend“ je nach Höhe, dann die Landung auf dem nächsten freien Feld.
 */
export function fallThrough(ctx: PassageCtx, scene: Scene, tokenId: string): void {
  const t = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (!t || t.sceneId !== scene.id) return;
  const fall = fallFrom(allScenes(ctx.db, ctx.advId), scene, t);
  if (!fall) return;
  // Wer auf der Figur sitzt, verliert den Halt und stürzt für sich.
  const aboard = ridersOn(ctx, t);
  for (const r of aboard) setCarrier(ctx, r.id, null);
  plunge(ctx, scene, t, fall);
  for (const r of aboard) {
    const now = getOne(ctx.db, 'tokens', toToken, r.id, ctx.advId);
    if (now) ctx.rooms.broadcastEntity(ctx.advId, 'token', now);
    fallThrough(ctx, scene, r.id);
  }
}

/** Eine Figur stürzt: Protokoll, Schaden, liegend, Landung. */
function plunge(ctx: PassageCtx, scene: Scene, t: Token, fall: Fall): void {
  const dice = fallDamage(fall.meters);
  const roll = dice ? rollDice(dice, ctx.rng) : null;
  const height = `${fall.height} ${scene.gridUnit}`;
  // Noch oben gemeldet: Wer dort steht, sieht den Sturz.
  const msg = ctx.post({
    kind: roll ? 'roll' : 'chat',
    text: `${t.name} stürzt in die Tiefe (${height})`,
    i18n: { key: 'logFall', params: { token: t.name, height } },
    roll,
    hidden: t.hidden,
    sceneId: scene.id,
    about: t.id,
    who: { token: t.id },
    characterName: null,
    target: null,
  });
  if (roll) {
    ctx.hurt(t.id, roll.total, msg.id);
    setTokenCondition({ ...ctx, post: () => undefined }, t.id, 'prone', true);
  }
  // Bei 0 TP verschwindet Beschworenes.
  const now = getOne(ctx.db, 'tokens', toToken, t.id, ctx.advId);
  if (!now) return;
  const { others, reachable } = obstaclesOn(ctx, fall.scene, now);
  const allowed = allowedLanding(fall.scene, (p) => reachable(fall, p));
  const at = freeSpot(fall, fall.scene.gridSize, now.size, others, allowed) ?? fall;
  moveToFloor(ctx, now, fall.scene, at);
  // Fallen am Grund (Speergrube) treffen wie beim Betreten.
  const landed = getOne(ctx.db, 'tokens', toToken, t.id, ctx.advId);
  if (landed) landOnRegions({ ...ctx, activeSceneId: fall.scene.id }, fall.scene, landed);
}
