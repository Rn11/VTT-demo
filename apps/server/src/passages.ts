import {
  allowedLanding,
  closedPitAt,
  enteredRegions,
  fallDamage,
  fallFrom,
  freeSpot,
  heightInUnits,
  inRegion,
  isActive,
  isAirborne,
  isFlying,
  isHiddenPit,
  metersPerCell,
  pitOnPath,
  rollDice,
  snapToGrid,
  type Fall,
  type PitHit,
  type Region,
  type Scene,
  type Token,
} from '@vtt/shared';
import { stepOff } from './airfall';
import { playerSide } from './attack';
import { setTokenCondition } from './conditions';
import { carryAlong, leaveCarrier, ridersOn, setCarrier } from './carry';
import { landsSoftly } from './featherfall';
import { moveToFloor } from './floors';
import { pressPlates } from './levers';
import {
  arrivalAt,
  landOnRegions,
  obstaclesOn,
  saveRegions,
  springTraps,
  type RegionCtx,
  type TriggerCtx,
} from './regions';
import { allScenes, getOne, toScene, toToken } from './repo';
import { castSpell, GM_SERVER, rollSaves } from './save';

/**
 * Wege zwischen Stockwerken und Szenen: Treppe/Übergang (auf Wunsch mit der ganzen Gruppe) und
 * Sturz durch eine Öffnung im Boden, auch in eine verborgene Fallgrube.
 */

export interface PassageCtx extends TriggerCtx {
  /** Schaden über den üblichen Weg abziehen (Abwehr, Konzentration, Protokoll, Rücknahme). */
  hurt(tokenId: string, amount: number, source: string): void;
}

type Point = { x: number; y: number };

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
    leaveCarrier(ctx, t);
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
 * Liegt darunter kein Stockwerk, schlägt sie auf dem Grund der Grube auf; wer bei `from` schon dort
 * stand, bewegt sich nur darin.
 */
export function fallThrough(ctx: PassageCtx, scene: Scene, tokenId: string, from?: Point): void {
  const t = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (!t || t.sceneId !== scene.id) return;
  const scenes = allScenes(ctx.db, ctx.advId);
  const fall = fallFrom(scenes, scene, t);
  if (!fall) {
    const pit = isFlying(t) ? undefined : closedPitAt(scenes, scene, t);
    if (pit && !(from && inRegion(pit, from.x, from.y))) hitBottom(ctx, scene, t, pit.fall ?? 0);
    return;
  }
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

/**
 * Aufprall: Protokoll, Schaden, liegend. Höhe in Metern und in der Einheit der Szene. Federfall
 * lässt die Figur sanft landen.
 */
export function crash(
  ctx: PassageCtx,
  scene: Scene,
  t: Token,
  fall: Pick<Fall, 'meters' | 'height'>,
): void {
  const height = `${fall.height} ${scene.gridUnit}`;
  const dice = fallDamage(fall.meters);
  if (dice && landsSoftly(ctx, t)) {
    ctx.post({
      kind: 'system',
      text: `${t.name} schwebt sanft zu Boden (${height}, Federfall)`,
      i18n: { key: 'logFeatherFall', params: { token: t.name, height } },
      roll: null,
      hidden: t.hidden,
      sceneId: scene.id,
      about: t.id,
      who: { token: t.id },
      characterName: null,
      target: null,
    });
    return;
  }
  const roll = dice ? rollDice(dice, ctx.rng) : null;
  // Noch oben gemeldet: Wer dort steht, sieht den Sturz.
  const msg = ctx.post({
    kind: roll ? 'roll' : 'chat',
    text: `${t.name} stürzt in die Tiefe (${height})`,
    // `prone`: lag schon vorher, Federfall stellt die Figur dann nicht auf.
    i18n: {
      key: 'logFall',
      params: { token: t.name, height, ...(t.conditions.includes('prone') ? { prone: '1' } : {}) },
    },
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
}

/** Eine Figur stürzt ins Stockwerk darunter: Aufprall und Landung. */
export function plunge(ctx: PassageCtx, scene: Scene, t: Token, fall: Fall): void {
  crash(ctx, scene, t, fall);
  // Bei 0 TP verschwindet Beschworenes.
  const now = getOne(ctx.db, 'tokens', toToken, t.id, ctx.advId);
  if (!now) return;
  const { others, reachable } = obstaclesOn(ctx, fall.scene, now);
  const allowed = allowedLanding(fall.scene, (p) => reachable(fall, p));
  const at = freeSpot(fall, fall.scene.gridSize, now.size, others, allowed) ?? fall;
  moveToFloor(ctx, now, fall.scene, at);
  // Fallen am Grund (Speergrube) treffen wie beim Betreten.
  const landed = getOne(ctx.db, 'tokens', toToken, t.id, ctx.advId);
  if (landed) touchDown({ ...ctx, activeSceneId: fall.scene.id }, fall.scene, landed);
}

/** Figur auf dieselbe Szene versetzen, wer auf ihr sitzt, kommt mit. */
function putAt(ctx: PassageCtx, scene: Scene, t: Token, at: Point): Token {
  const moved = { ...t, x: at.x, y: at.y };
  ctx.db.prepare('UPDATE tokens SET x = ?, y = ? WHERE id = ?').run(at.x, at.y, t.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'token', moved);
  carryAlong(ctx, t, at, scene);
  return moved;
}

/** Platz vor der Grube: das Feld der letzten Stelle davor oder das nächste freie; null = keiner. */
function rimSpot(ctx: RegionCtx, scene: Scene, t: Token, { region, walked }: PitHit): Point | null {
  const edge = walked.at(-1)!;
  const dry = (p: Point) => !inRegion(region, p.x, p.y);
  const { others, reachable } = obstaclesOn(ctx, scene, t);
  const allowed = allowedLanding(scene, (p) => dry(p) && reachable(edge, p));
  const spot = freeSpot(snapToGrid(edge, t.size, scene), scene.gridSize, t.size, others, allowed);
  return spot ?? (dry(edge) ? edge : null);
}

/** Rettungswurf am Rand, sofort und für die Spieler sichtbar gewürfelt. */
function savesAtRim(ctx: PassageCtx, t: Token, { pit, name }: Region): boolean {
  if (!pit) return false;
  const saveCtx = {
    ...{ db: ctx.db, advId: ctx.advId, activeSceneId: ctx.activeSceneId, combat: ctx.combat },
    viewer: GM_SERVER,
    openRoll: playerSide(ctx, t),
  };
  const { save } = castSpell(
    saveCtx,
    { targetIds: [t.id], ability: pit.ability, dc: pit.dc, half: false },
    ctx.rng,
  );
  const title = name || 'Fallgrube';
  const msg = ctx.post({
    kind: 'chat',
    text: `Fallgrube: ${title}`,
    i18n: { key: 'logPit', params: { name: title, token: t.name } },
    roll: null,
    save,
    hidden: false,
    sceneId: t.sceneId,
    about: t.id,
    who: { token: t.id },
    characterName: null,
    target: null,
  });
  const rolled = rollSaves(saveCtx, msg.id, [t.id], ctx.rng);
  if (!rolled) return false;
  ctx.finishSaves(rolled);
  return rolled.failed.length === 0;
}

/** Figur auf dem Grund einer Grube ohne Stockwerk darunter; wer auf ihr sitzt, stürzt für sich. */
function hitBottom(ctx: PassageCtx, scene: Scene, t: Token, depth: number): void {
  const fall = { meters: depth * metersPerCell(scene), height: heightInUnits(depth, scene) };
  const aboard = ridersOn(ctx, t);
  for (const r of aboard) setCarrier(ctx, r.id, null);
  crash(ctx, scene, t, fall);
  for (const r of aboard) {
    const now = getOne(ctx.db, 'tokens', toToken, r.id, ctx.advId);
    if (!now) continue;
    ctx.rooms.broadcastEntity(ctx.advId, 'token', now);
    if (!isFlying(now)) crash(ctx, scene, now, fall);
  }
}

/**
 * Die verborgene Fallgrube bricht auf und ist ab jetzt für alle sichtbar. Rettungswurf gelungen: Die
 * Figur bleibt am Rand stehen. Misslungen: Sie stürzt, ohne Stockwerk darunter auf den Grund der Grube.
 */
function breakPit(ctx: PassageCtx, before: Scene, t: Token, hit: PitHit): void {
  const { region } = hit;
  const regions = before.regions.map((r) => (r.id === region.id ? { ...r, visible: true } : r));
  const scene = { ...before, regions };
  saveRegions(ctx, before, regions);
  // Auf dem Weg steht sie schon am Rand, beim Aufsetzen noch über der Grube.
  const outside = !inRegion(region, t.x, t.y);
  if (savesAtRim(ctx, t, region)) {
    const rim = outside ? t : rimSpot(ctx, scene, t, hit);
    if (rim && !outside) putAt(ctx, scene, t, rim);
    if (rim) return;
  }
  const cell = snapToGrid(hit.inside, t.size, scene);
  const fallen = putAt(ctx, scene, t, inRegion(region, cell.x, cell.y) ? cell : hit.inside);
  if (fallFrom(allScenes(ctx.db, ctx.advId), scene, fallen)) fallThrough(ctx, scene, t.id);
  else hitBottom(ctx, scene, fallen, region.fall ?? 0);
}

/** Szene und Figur neu gelesen; null = fort, fliegt oder versteckt (verriete die Grube). */
function pitVictim(
  ctx: PassageCtx,
  sceneId: string,
  id: string,
): { scene: Scene; t: Token } | null {
  const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  const now = getOne(ctx.db, 'scenes', toScene, sceneId, ctx.advId);
  if (!t || !now || t.sceneId !== sceneId || t.hidden || isFlying(t)) return null;
  return { scene: now, t };
}

/** Verborgene Fallgrube auf dem Weg und der Platz davor, an dem die Bewegung endet. */
export interface PitStop extends PitHit {
  rim: Point;
}

/** Endet dieser Weg an einer verborgenen Fallgrube? Versteckte und fliegende Figuren nicht. */
export function pitStop(
  ctx: RegionCtx,
  scene: Scene,
  t: Token,
  path: readonly Point[],
): PitStop | null {
  const hit = t.hidden || isFlying(t) ? null : pitOnPath(scene.regions, path, scene.gridSize);
  return hit && { ...hit, rim: rimSpot(ctx, scene, t, hit) ?? hit.walked.at(-1)! };
}

/** Womit eine Figur ihren neuen Platz erreicht hat. */
interface Step {
  /** Regionen, die sie dabei betreten hat. */
  entered: readonly Region[];
  /** Wo sie vorher stand (fehlt bei Landung aus der Luft). */
  from?: Point;
  /** Verborgene Fallgrube auf dem Weg. */
  hit?: PitHit | null;
}

/** Figur steht neu da: Druckplatten, dann bricht der Boden, oder sie verliert den Halt. */
export function arrive(ctx: PassageCtx, sceneId: string, t: Token, step: Step): void {
  const { entered, from, hit } = step;
  // Die Platte hat ihr den Boden genommen: Der Sturz ist schon ausgewertet.
  if (pressPlates(ctx, sceneId, t, entered)) return;
  const victim = hit ? pitVictim(ctx, sceneId, t.id) : null;
  // Eine Platte kann die Grube inzwischen geöffnet haben.
  const isShut = victim?.scene.regions.some((r) => r.id === hit?.region.id && isHiddenPit(r));
  if (victim && hit && isShut) return breakPit(ctx, victim.scene, victim.t, hit);
  const scene = getOne(ctx.db, 'scenes', toScene, sceneId, ctx.advId);
  if (!scene) return;
  if (from && stepOff(ctx, scene, t.id, from)) return;
  fallThrough(ctx, scene, t.id, from);
}

/** Die Figur steht am Rand: Fallen auf dem Weg dorthin lösen noch aus, dann bricht der Boden. */
export function enterPit(ctx: PassageCtx, scene: Scene, t: Token, stop: PitStop): void {
  const entered = enteredRegions(scene.regions, stop.walked, scene.gridSize);
  springTraps(ctx, scene, t, entered);
  arrive(ctx, scene.id, t, { entered, from: stop.walked[0]!, hit: stop });
}

/** Weggestoßene Figur: Fallen, Platten, Gruben und Kanten wirken, Treppen und Teleporte nicht. */
export function thrust(ctx: PassageCtx, scene: Scene, id: string, from: Point): void {
  const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  if (!t || t.sceneId !== scene.id) return;
  const path = [from, { x: t.x, y: t.y }];
  const hit = t.hidden || isFlying(t) ? null : pitOnPath(scene.regions, path, scene.gridSize);
  const entered = enteredRegions(scene.regions, hit?.walked ?? path, scene.gridSize);
  if (!isAirborne(t)) springTraps(ctx, scene, t, entered);
  arrive(ctx, scene.id, t, { entered, from, hit });
}

/**
 * Figur setzt auf (Landung, Absteigen, Sturz): Fallen, Druckplatten und offene wie verborgene Gruben
 * dort. `from`: Wer schon am Boden getragen wurde, drückt keine Platte neu und stürzt nicht erneut.
 */
export function touchDown(ctx: PassageCtx, known: Scene, t: Token, from?: Point): void {
  // Wer kurz vorher aufsetzte, kann die Szene verändert haben (Druckplatte).
  const scene = getOne(ctx.db, 'scenes', toScene, known.id, ctx.advId) ?? known;
  landOnRegions(ctx, scene, t);
  const here = { x: t.x, y: t.y };
  const under = scene.regions.filter((r) => isActive(r) && inRegion(r, t.x, t.y));
  const region = under.find(isHiddenPit);
  const hit = region && { region, walked: [here], inside: here, passed: 0 };
  const entered = from ? under.filter((r) => !inRegion(r, from.x, from.y)) : under;
  arrive(ctx, scene.id, t, { entered, ...(from ? { from } : {}), ...(hit ? { hit } : {}) });
}
