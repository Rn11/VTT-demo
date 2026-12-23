import {
  canHover,
  closedPitAt,
  fallDamage,
  fallFrom,
  grapplerOf,
  groundBelow,
  heightInUnits,
  heightOf,
  isAirborne,
  metersPerCell,
  standsOnLedge,
  staysAloft,
  type Combat,
  type Scene,
  type Token,
} from '@vtt/shared';
import { carrierFor, ridersOn, setCarrier } from './carry';
import { setTokenCondition } from './conditions';
import type { Db } from './db';
import { linkedTokens } from './hplink';
import { crash, fallThrough, plunge, touchDown, type PassageCtx } from './passages';
import { landOnRegions } from './regions';
import { allScenes, getAdventure, getOne, toCharacter, toScene, toToken } from './repo';

/**
 * Absturz aus der Luft: Vor jeder Aktion merkt sich der Server, wen etwas oben hält (eigener Flug,
 * Träger, Griff eines Fliegenden). Fehlt der Halt danach, stürzt die Figur, egal wodurch: Absteigen,
 * Ende des Fliegens, K. o., Tod des Reittiers, gelöster Griff. Wer nur auf Höhe gestellt ist
 * (Balkon), wird nicht gehalten und fällt auch nicht; ebenso, wer dort vom Pferd steigt. Ist der
 * Balkon als Erhöhung eingezeichnet, stürzt, wer seine Fläche verlässt (`stepOff`).
 */

interface DbCtx {
  db: Db;
  advId: string;
}

/** Abgestürzte Figur mit der Höhe (Felder), aus der sie fiel. */
export interface Fallen {
  id: string;
  from: number;
}

const tokenOf = ({ db, advId }: DbCtx, id: string): Token | undefined =>
  getOne(db, 'tokens', toToken, id, advId) ?? undefined;

const combatOf = ({ db, advId }: DbCtx): Combat | undefined => getAdventure(db, advId)?.combat;

const sheetValues = (ctx: DbCtx, t: Token) =>
  t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)?.values
    : undefined;

const flies = (ctx: DbCtx, t: Token): boolean =>
  t.conditions.includes('flying') && staysAloft(t, canHover(sheetValues(ctx, t)));

/** Flugtier auf Höhe, das noch fliegen kann: zählt auch ohne den Zustand „fliegend“. */
function onWings(ctx: DbCtx, t: Token): boolean {
  if (!isAirborne(t)) return false;
  const values = sheetValues(ctx, t);
  if (!(Number(values?.['flySpeed']) > 0)) return false;
  return staysAloft({ hp: t.hp, conditions: [...t.conditions, 'flying'] }, canHover(values));
}

/** Trägt das Flugtier jemanden durch die Luft? Dann fliegt es und steht nicht auf einem Balkon. */
const fliesRiders = (ctx: DbCtx, t: Token): boolean =>
  onWings(ctx, t) && ridersOn(ctx, t).some((r) => r.carrier === t.id);

/** Ist der Träger in der Luft? */
const bears = (ctx: DbCtx, combat: Combat, c: Token, seen: ReadonlySet<string>): boolean =>
  onWings(ctx, c) || isHeld(ctx, combat, c, seen);

/** Hält ein Fliegender (oder sein Reiter) die Figur gepackt? */
function dangles(ctx: DbCtx, combat: Combat, t: Token, seen: ReadonlySet<string>): boolean {
  if (!combat.active || !t.conditions.includes('grappled')) return false;
  const holder = grapplerOf(combat, t.id);
  if (!holder) return false;
  const direct = holder.tokenId ? tokenOf(ctx, holder.tokenId) : undefined;
  const linked = holder.characterId ? linkedTokens(ctx.db, ctx.advId, holder.characterId) : [];
  return [...(direct ? [direct] : []), ...linked].some(
    (h) =>
      h.sceneId === t.sceneId &&
      isAirborne(h) &&
      !seen.has(h.id) &&
      isHeld(ctx, combat, h, new Set([...seen, t.id])),
  );
}

function isHeld(
  ctx: DbCtx,
  combat: Combat,
  t: Token,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  if (flies(ctx, t) || fliesRiders(ctx, t)) return true;
  const carrier = carrierFor(ctx, t);
  if (carrier && !seen.has(carrier.id) && bears(ctx, combat, carrier, new Set([...seen, t.id])))
    return true;
  return dangles(ctx, combat, t, seen);
}

/** Hängt die Figur an jemandem (Sattel, Griff in der Luft)? Dann bestimmt der ihre Höhe. */
export const heightIsBorne = (ctx: DbCtx, combat: Combat, t: Token): boolean =>
  !!carrierFor(ctx, t) || dangles(ctx, combat, t, new Set());

/** Alle, die gerade etwas in der Luft hält; dazu Fliegende knapp über dem Boden. */
export function heldAloft(ctx: DbCtx): Token[] {
  const rows = ctx.db
    .prepare(
      `SELECT * FROM tokens WHERE adventure_id = ?
       AND (elevation > 0 OR conditions LIKE '%"flying"%')`,
    )
    .all(ctx.advId) as Record<string, unknown>[];
  const combat = rows.length ? combatOf(ctx) : undefined;
  return combat ? rows.map(toToken).filter((t) => isHeld(ctx, combat, t)) : [];
}

/**
 * Figur stürzt aus der Höhe: auf eine Erhöhung darunter oder den Boden; eine offene Öffnung dort
 * verlängert den Fall.
 */
function fallDown(ctx: PassageCtx, scene: Scene, t: Token): void {
  // Wer auf der Figur sitzt, verliert den Halt und stürzt für sich.
  for (const r of ridersOn(ctx, t).filter((x) => x.carrier === t.id)) {
    setCarrier(ctx, r.id, null);
    ctx.rooms.broadcastEntity(ctx.advId, 'token', { ...r, carrier: undefined });
  }
  setTokenCondition({ ...ctx, post: () => undefined }, t.id, 'flying', false);
  const ground = groundBelow(scene, t, heightOf(t));
  ctx.db.prepare('UPDATE tokens SET elevation = ? WHERE id = ?').run(ground, t.id);
  const now = tokenOf(ctx, t.id)!;
  ctx.rooms.broadcastEntity(ctx.advId, 'token', now);
  const pit = ground > 0 ? undefined : closedPitAt(allScenes(ctx.db, ctx.advId), scene, now);
  const cells = heightOf(t) - ground + (pit?.fall ?? 0);
  const meters = cells * metersPerCell(scene);
  const height = heightInUnits(cells, scene);
  const below = fallFrom(allScenes(ctx.db, ctx.advId), scene, now);
  if (below) {
    const deep = Math.round((below.height + height) * 10) / 10;
    plunge(ctx, scene, now, { ...below, meters: below.meters + meters, height: deep });
    return;
  }
  // Niedrig genug: Die Figur landet einfach.
  if (fallDamage(meters)) crash(ctx, scene, now, { meters, height });
  // Bei 0 TP verschwindet Beschworenes.
  const landed = tokenOf(ctx, t.id);
  if (!landed || ground > 0) return;
  // Der Grund der Grube ist schon mitgezählt.
  if (pit)
    landOnRegions(ctx, getOne(ctx.db, 'scenes', toScene, scene.id, ctx.advId) ?? scene, landed);
  else touchDown(ctx, scene, landed);
}

/** Hält die Figur sich oben, ohne auf etwas zu stehen (Flug, Reittier, Griff eines Fliegenden)? */
const isBorne = (ctx: PassageCtx, t: Token): boolean => {
  const combat = combatOf(ctx);
  return !combat || onWings(ctx, t) || !!carrierFor(ctx, t) || isHeld(ctx, combat, t);
};

/**
 * Stand die Figur bei `from` auf einer Erhöhung und jetzt nicht mehr, stürzt sie hinab. Ohne `from`
 * ist die Erhöhung unter ihr verschwunden (Hebel). Liefert, ob sie gestürzt ist.
 */
export function stepOff(
  ctx: PassageCtx,
  scene: Scene,
  id: string,
  from?: { x: number; y: number },
): boolean {
  const t = tokenOf(ctx, id);
  if (!t || t.sceneId !== scene.id || !isAirborne(t) || standsOnLedge(scene, t, t)) return false;
  if (from && !standsOnLedge(scene, from, t)) return false;
  if (isBorne(ctx, t)) return false;
  const riders = ridersOn(ctx, t);
  fallDown(ctx, scene, t);
  // Aus dem Sattel gefallen: stürzt für sich, wenn ihn sonst nichts hält.
  for (const r of riders) stepOff(ctx, scene, r.id);
  return true;
}

/**
 * Wer von `aloft` keinen Halt mehr hat, stürzt; `passage` liefert den frischen Stand dazu. `only`
 * lässt aus, wer in dieser Aktion schon gefallen ist.
 */
export function dropFallers(
  ctx: DbCtx,
  aloft: readonly Token[],
  passage: (scene: Scene) => PassageCtx,
  only?: ReadonlySet<string>,
): Fallen[] {
  const fallen = new Map<string, Fallen>();
  /** Dicht über dem Boden zu Ende geflogen: ein weiterer Durchlauf wertet das nicht noch einmal aus. */
  const grounded = new Set<string>();
  const drop = (before: Token): boolean => {
    if (only && !only.has(before.id)) return false;
    const t = tokenOf(ctx, before.id);
    const combat = combatOf(ctx);
    if (!t || !combat || t.sceneId !== before.sceneId || fallen.has(t.id)) return false;
    // Wer noch aufsitzt, ist nach seinem Träger dran: Dessen Sturz löst ihn aus dem Sattel.
    if (isHeld(ctx, combat, t) || carrierFor(ctx, t)) return false;
    // Das Flugtier bleibt oben, wenn nur seine letzte Reiterin abgestiegen ist.
    if (aloft.some((r) => r.carrier === t.id) && onWings(ctx, t)) return false;
    const scene = getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
    if (!scene) return false;
    if (isAirborne(t)) {
      fallen.set(t.id, { id: t.id, from: heightOf(t) });
      fallDown(passage(scene), scene, t);
      return true;
    }
    // Dicht über dem Boden zu Ende geflogen: Nur eine offene Öffnung darunter zählt.
    if (before.conditions.includes('flying') && !t.conditions.includes('flying')) {
      if (!grounded.has(t.id)) fallThrough(passage(scene), scene, t.id);
      grounded.add(t.id);
    }
    return false;
  };
  // Jeder Sturz kann den nächsten Halt kosten (Reiter, Gepackte): bis niemand mehr fällt.
  while (aloft.map(drop).some(Boolean));
  return [...fallen.values()];
}
