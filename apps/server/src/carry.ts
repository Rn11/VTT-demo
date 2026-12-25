import {
  canReach,
  carrierOf,
  crossesWall,
  freeSpot,
  heightOf,
  mountable,
  movementWalls,
  playerMounts,
  playerUnmounts,
  ridersOf,
  seatOn,
  type ClientMessage,
  type Scene,
  type Token,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toToken } from './repo';
import type { Conn, Rooms } from './rooms';
import { ActionError } from './actions';
import { obstaclesOn } from './regions';

/**
 * Reiten, Tragen, Fahrzeuge: aufsetzen, absetzen und Getragene mitziehen lassen. Wer getragen wird,
 * löst selbst weder Regionen noch Stürze aus; Zauberflächen treffen auch ihn (actions.ts).
 */

export interface CarryCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

type Point = { x: number; y: number };
export type MountMessage = Extract<ClientMessage, { type: 'token.mount' }>;

function tokensOn({ db, advId }: Pick<CarryCtx, 'db' | 'advId'>, sceneId: string): Token[] {
  const rows = db
    .prepare('SELECT * FROM tokens WHERE scene_id = ? AND adventure_id = ? ORDER BY rowid')
    .all(sceneId, advId) as Record<string, unknown>[];
  return rows.map(toToken);
}

/** Alle, die mit der Figur mitziehen (Träger vor ihren Getragenen). */
export const ridersOn = (ctx: Pick<CarryCtx, 'db' | 'advId'>, t: Token): Token[] =>
  ridersOf(tokensOn(ctx, t.sceneId), t);

/** Träger der Figur, solange sie auf ihm steht. */
export const carrierFor = (ctx: Pick<CarryCtx, 'db' | 'advId'>, t: Token): Token | undefined =>
  carrierOf(t, (id) => getOne(ctx.db, 'tokens', toToken, id, ctx.advId));

export function setCarrier({ db }: Pick<CarryCtx, 'db'>, tokenId: string, id: string | null): void {
  db.prepare('UPDATE tokens SET carrier = ? WHERE id = ?').run(id, tokenId);
}

/** Plätze der Getragenen, wenn ihr Träger nach `to` kommt; hinter einer Wand rücken sie zu ihm. */
export function carriedTo(
  riders: readonly Token[],
  carrier: Token,
  to: Point,
  scene: Pick<Scene, 'walls' | 'doors'>,
  scale = 1,
): (Token & Point)[] {
  const walls = movementWalls(scene.walls, scene.doors);
  return riders.map((r) => {
    const at = {
      x: Math.round(to.x + (r.x - carrier.x) * scale),
      y: Math.round(to.y + (r.y - carrier.y) * scale),
    };
    const free = !crossesWall(to.x, to.y, at.x, at.y, walls, heightOf(carrier));
    return { ...r, ...(free ? at : to) };
  });
}

/** Träger ist von `before` nach `to` gezogen: alle auf ihm ziehen mit. */
export function carryAlong(ctx: CarryCtx, before: Token, to: Point, scene: Scene): void {
  if (before.x === to.x && before.y === to.y) return;
  for (const r of carriedTo(ridersOn(ctx, before), before, to, scene)) {
    ctx.db.prepare('UPDATE tokens SET x = ?, y = ? WHERE id = ?').run(r.x, r.y, r.id);
    ctx.rooms.broadcastEntity(ctx.advId, 'token', r);
  }
}

/** Abgelehnter Zug: Der Absender hat die Getragenen schon verschoben, also ihren Stand schicken. */
export function resendRiders(ctx: CarryCtx, conn: Conn, carrier: Token): void {
  for (const r of ridersOn(ctx, carrier)) ctx.rooms.sendEntity(conn, 'token', r);
}

/** Träger der Figur, der nächste zuerst. */
function carriersOf(ctx: Pick<CarryCtx, 'db' | 'advId'>, t: Token): Token[] {
  const out: Token[] = [];
  for (let c = carrierFor(ctx, t); c && c.id !== t.id && !out.some((o) => o.id === c!.id);) {
    out.push(c);
    c = carrierFor(ctx, c);
  }
  return out;
}

/** Wer jetzt aufsitzt oder absteigt, sieht die Bewegungsrate der Träger bzw. nicht mehr. */
function announce(ctx: CarryCtx, carriers: readonly Token[]): void {
  for (const c of carriers) ctx.rooms.broadcastEntity(ctx.advId, 'token', c);
}

/** Figur sitzt wieder auf (zurückgenommener Zug): Träger mit ihrer Bewegungsrate neu schicken. */
export const announceCarriers = (ctx: CarryCtx, t: Token): void =>
  announce(ctx, carriersOf(ctx, t));

/** Vom Träger lösen, ohne Stelle und Höhe zu ändern; in der Luft folgt der Sturz (airfall.ts). */
export function leaveCarrier(ctx: CarryCtx, t: Token): void {
  const carriers = carriersOf(ctx, t);
  setCarrier(ctx, t.id, null);
  announce(ctx, carriers);
}

/** Träger steigt oder sinkt um `by` Felder: alle auf ihm ebenso. */
export function liftAlong(ctx: CarryCtx, carrier: Token, by: number): void {
  for (const r of ridersOn(ctx, carrier)) {
    const elevation = heightOf(r) + by;
    ctx.db.prepare('UPDATE tokens SET elevation = ? WHERE id = ?').run(elevation, r.id);
    ctx.rooms.broadcastEntity(ctx.advId, 'token', { ...r, elevation });
  }
}

/** Verweise auf Träger nach dem Kopieren oder Einlesen auf die neuen Figuren umschreiben. */
export function linkCarriers(db: Db, links: ReadonlyMap<string | null, string | null>): void {
  for (const [id, carrier] of links) if (id && carrier) setCarrier({ db }, id, carrier);
}

export interface Ride {
  scene: Scene;
  carrier: Token | null;
  riders: Token[];
}

/** Prüft Auf- bzw. Absteigen (`playerId`: null = Spielleitung, darf alles auf einer Szene). */
export function planRide(
  ctx: CarryCtx,
  msg: MountMessage,
  playerId: string | null,
  sceneOf: (id: string) => Scene,
  activeSceneId: string | null,
): Ride {
  const token = (id: string): Token => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (!t) throw new ActionError('notFound', { what: 'token' });
    return t;
  };
  const named = [...new Set(msg.ids)].map(token);
  // Wer auf einer der genannten Figuren sitzt, kommt mit ihr mit.
  const aboard = new Set(named.flatMap((t) => ridersOn(ctx, t).map((r) => r.id)));
  const riders = named.filter((t) => !aboard.has(t.id));
  if (!riders.length) throw new ActionError('forbidden');
  const scene = sceneOf(riders[0]!.sceneId);
  if (riders.some((r) => r.sceneId !== scene.id)) throw new ActionError('forbidden');
  if (playerId && scene.id !== activeSceneId) throw new ActionError('forbidden');

  if (msg.carrierId === null) {
    const mounted = riders.filter((r) => {
      const carrier = carrierFor(ctx, r);
      if (carrier && playerId && !playerUnmounts(r, carrier, playerId))
        throw new ActionError('forbidden');
      return !!carrier;
    });
    return { scene, carrier: null, riders: mounted };
  }

  const carrier = token(msg.carrierId);
  const here = tokensOn(ctx, scene.id);
  if (!riders.every((r) => mountable(r, carrier, here))) throw new ActionError('forbidden');
  if (playerId) {
    if (!riders.every((r) => playerMounts(r, carrier, playerId)))
      throw new ActionError('forbidden');
    const walls = movementWalls(scene.walls, scene.doors);
    const near = (r: Token) =>
      canReach(r, carrier, scene.gridSize) &&
      !crossesWall(r.x, r.y, carrier.x, carrier.y, walls, heightOf(r));
    if (!riders.every(near)) throw new ActionError('mountTooFar');
  }
  return { scene, carrier, riders };
}

/** Figur setzen, Träger eintragen und wer auf ihr sitzt, mitnehmen. */
function put(ctx: CarryCtx, scene: Scene, t: Token, at: Point, carrier: Token | null): Token {
  const by = carrier ? heightOf(carrier) - heightOf(t) : 0;
  const left = carriersOf(ctx, t);
  ctx.db
    .prepare('UPDATE tokens SET x = ?, y = ?, elevation = ?, carrier = ? WHERE id = ?')
    .run(at.x, at.y, heightOf(t) + by, carrier?.id ?? null, t.id);
  const now = getOne(ctx.db, 'tokens', toToken, t.id, ctx.advId)!;
  ctx.rooms.broadcastEntity(ctx.advId, 'token', now);
  carryAlong(ctx, t, at, scene);
  if (by) liftAlong(ctx, now, by);
  announce(ctx, [...left, ...carriersOf(ctx, now)]);
  return now;
}

export function mount(ctx: CarryCtx, scene: Scene, carrier: Token, rider: Token): void {
  const taken = ridersOn(ctx, carrier).filter((r) => r.carrier === carrier.id);
  // Ohne Karte stehen alle einer Gruppe an derselben Stelle: Ein Versatz könnte in die nächste führen.
  const seat = scene.zones ? carrier : seatOn(carrier, rider.size, taken, scene.gridSize);
  put(ctx, scene, rider, { x: seat.x, y: seat.y }, carrier);
}

/** Neben dem Träger absetzen; ist rundum nichts frei, bleibt die Figur an ihrer Stelle stehen. */
export function dismount(ctx: CarryCtx, scene: Scene, rider: Token): Token {
  const carrier = carrierFor(ctx, rider) ?? rider;
  if (scene.zones) return put(ctx, scene, rider, { x: carrier.x, y: carrier.y }, null);
  const { others, reachable } = obstaclesOn(ctx, scene, rider);
  const riding = new Set(ridersOn(ctx, rider).map((r) => r.id));
  // Der eigene Träger zählt auch verborgen.
  const blocking = [carrier, ...others.filter((o) => !riding.has(o.id) && o.id !== carrier.id)];
  const allowed = (p: Point) => reachable(carrier, p);
  // Vom Feld unter der Figur aus suchen, damit sie im Raster landet (große Träger liegen auf Linien).
  const g = scene.gridSize;
  const offset = ((carrier.size - rider.size) / 2) * g;
  const from = { x: carrier.x + (offset % g), y: carrier.y + (offset % g) };
  const at = freeSpot(from, g, rider.size, blocking, allowed) ?? rider;
  return put(ctx, scene, rider, { x: at.x, y: at.y }, null);
}
