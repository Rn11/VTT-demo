import {
  DOOR_REACH_CELLS,
  blockingWalls,
  canDisarm,
  canDisarmLoot,
  checkOutcome,
  crossesWall,
  hasArmedTrap,
  heightOf,
  lootWays,
  standsAt,
  type CheckOutcome,
  type ClientMessage,
  type DoorDeed,
  type LootPile,
  type Region,
  type Scene,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import {
  attempt,
  ownTokensNear,
  playedScene,
  type AttemptCtx,
  type ChestTrapCtx,
  type SceneCtx,
} from './attempt';
import { saveLoot, swapPile } from './loot';
import { saveRegions } from './regions';

/**
 * Truhen und gefundene Fallen auf der Karte: Spieler knacken, brechen auf und entschärfen mit einer
 * Figur daneben. Verborgenes gibt es für sie nicht: gleiche Antwort wie bei einer unbekannten ID.
 */

export type GadgetMessage = Extract<ClientMessage, { type: 'chest.try' | 'trap.disarm' }>;
type ChestMessage = Extract<GadgetMessage, { type: 'chest.try' }>;
type DisarmMessage = Extract<GadgetMessage, { type: 'trap.disarm' }>;

/** Neuer Stand; `rev` hält ein veraltetes Formular der SL vom Überschreiben ab. */
const updatePile = (ctx: SceneCtx, s: Scene, pile: LootPile, patch: Partial<LootPile>): void =>
  saveLoot(ctx, s, swapPile(s.loot, { ...pile, ...patch, rev: pile.rev + 1 }));

const openPile = (ctx: SceneCtx, s: Scene, pile: LootPile): void =>
  updatePile(ctx, s, pile, { state: 'open', ...(hasArmedTrap(pile) ? sprung(pile) : {}) });

/** Stand der eingebauten Falle, nachdem sie losgegangen ist. */
const sprung = ({ trap }: LootPile): Partial<LootPile> =>
  trap ? { found: true, trap: { ...trap, armed: !trap.once } } : {};

const wallsOf = (s: Scene) => blockingWalls(s.walls, s.doors);

function besidePile(s: Scene, pile: LootPile): (t: Token) => boolean {
  const walls = wallsOf(s);
  return (t) =>
    Math.hypot(t.x - pile.x, t.y - pile.y) <= (DOOR_REACH_CELLS + t.size / 2) * s.gridSize &&
    !crossesWall(t.x, t.y, pile.x, pile.y, walls, heightOf(t));
}

function tryChest(ctx: AttemptCtx, msg: ChestMessage): void {
  const scene = playedScene(ctx, msg.sceneId);
  const pile = scene.loot.find((p) => p.id === msg.id);
  if (!pile || pile.state === 'hidden') throw new ActionError('notFound', { what: 'loot' });
  if (pile.state === 'open') return;
  if (!lootWays(pile).includes(msg.way)) throw new ActionError('doorNoWay');
  const near = ownTokensNear(ctx, scene, besidePile(scene, pile));
  const token = near.find((t) => t.id === msg.tokenId) ?? near[0];
  if (!token) throw new ActionError('thingTooFar');
  const dc = msg.way === 'pick' ? pile.pickDc : pile.forceDc;
  const outcome = attempt(ctx, {
    scene,
    token,
    deed: msg.way,
    mode: msg.advantage ?? 'normal',
    dc,
    at: { lootId: pile.id },
    settle: (total, target) => {
      const result = checkOutcome(total, dc, target);
      if (result === 'success') openPile(ctx, scene, pile);
      return result;
    },
  });
  if (outcome === 'success' && hasArmedTrap(pile)) ctx.springChest(scene, pile, token);
}

/** Wiederwurf an einer Truhe; null = sie ist fort, verborgen, verschoben oder schon offen. */
export function resettleChest(
  ctx: ChestTrapCtx,
  scene: Scene,
  token: Token,
  lootId: string,
  deed: DoorDeed,
  total: number,
  dc: number | undefined,
): CheckOutcome | null {
  const pile = scene.loot.find((p) => p.id === lootId);
  if (!pile || !lootWays(pile).some((w) => w === deed)) return null;
  if (!besidePile(scene, pile)(token)) return null;
  const outcome = checkOutcome(total, dc, null);
  if (outcome === 'success') {
    openPile(ctx, scene, pile);
    if (hasArmedTrap(pile)) ctx.springChest(scene, pile, token);
  }
  return outcome;
}

const disarmed = (r: Region): Region => (r.trap ? { ...r, trap: { ...r.trap, armed: false } } : r);

/** Entdeckte Falle einer verschlossenen Truhe entschärfen; ein Fehlschlag löst sie aus. */
function disarmChest(ctx: AttemptCtx, scene: Scene, pile: LootPile, msg: DisarmMessage): void {
  const isBeside = besidePile(scene, pile);
  const [token] = ownTokensNear(ctx, scene, (t) => t.id === msg.tokenId && isBeside(t));
  if (!token) throw new ActionError('thingTooFar');
  const { trap } = pile;
  const outcome = attempt(ctx, {
    ...{ scene, token, deed: 'disarm', mode: msg.advantage ?? 'normal', final: true },
    dc: trap?.disarmDc,
    settle: (total, target) => {
      const result = checkOutcome(total, trap?.disarmDc, target);
      if (result === 'success' && trap)
        updatePile(ctx, scene, pile, { trap: { ...trap, armed: false } });
      if (result === 'fail') updatePile(ctx, scene, pile, sprung(pile));
      return result;
    },
  });
  if (outcome === 'fail') ctx.springChest(scene, pile, token);
}

function disarm(ctx: AttemptCtx, msg: DisarmMessage): void {
  const scene = playedScene(ctx, msg.sceneId);
  const pile = scene.loot.find((p) => p.id === msg.id);
  if (pile && canDisarmLoot(pile)) return disarmChest(ctx, scene, pile, msg);
  const region = scene.regions.find((r) => r.id === msg.id);
  if (!region || !canDisarm(region)) throw new ActionError('notFound', { what: 'region' });
  const walls = wallsOf(scene);
  const [token] = ownTokensNear(
    ctx,
    scene,
    (t) => t.id === msg.tokenId && standsAt(region, t, scene.gridSize, walls),
  );
  if (!token) throw new ActionError('thingTooFar');
  const dc = region.trap?.disarmDc;
  const outcome = attempt(ctx, {
    scene,
    token,
    deed: 'disarm',
    mode: msg.advantage ?? 'normal',
    dc,
    final: true,
    settle: (total, target) => {
      const result = checkOutcome(total, dc, target);
      if (result === 'success')
        saveRegions(
          ctx,
          scene,
          scene.regions.map((r) => (r.id === region.id ? disarmed(r) : r)),
        );
      return result;
    },
  });
  if (outcome === 'fail') ctx.springTrap(scene, region, token);
}

export function handleGadget(ctx: AttemptCtx, msg: GadgetMessage): void {
  // Die SL gibt frei und entschärft direkt.
  if (ctx.viewer.role !== 'player') throw new ActionError('forbidden');
  return msg.type === 'chest.try' ? tryChest(ctx, msg) : disarm(ctx, msg);
}
