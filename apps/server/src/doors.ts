import {
  DOOR_REACH_CELLS,
  SEARCH_REACH_CELLS,
  blockingWalls,
  breakDoor,
  checkOutcome,
  crossesWall,
  deedField,
  deedLabel,
  deedRoll,
  distanceToSegment,
  doorWall,
  doorWays,
  heightOf,
  normalizeDoor,
  rollDice,
  swingDoor,
  withDoorSettings,
  type Advantage,
  type CheckOutcome,
  type CheckResult,
  type CheckTarget,
  type Character,
  type ClientMessage,
  type Condition,
  type Door,
  type DoorDeed,
  type Message,
  type Rng,
  type Scene,
  type Token,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import type { Db } from './db';
import { getAdventure, getOne, toCharacter, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';

/**
 * Türen: öffnen, bearbeiten (SL), Schlösser knacken, aufbrechen und Geheimtüren suchen (Spieler).
 * Gewürfelt wird auf dem Server; SG und ob es etwas zu finden gab, verlassen ihn nicht.
 */

export type DoorMessage = Extract<ClientMessage, { type: `door.${string}` }>;
type TryMessage = Extract<DoorMessage, { type: 'door.try' }>;
type SearchMessage = Extract<DoorMessage, { type: 'door.search' }>;

interface SceneCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

export interface DoorCtx extends SceneCtx {
  viewer: Viewer;
  /** Szene, auf der der Spieler gerade ist. */
  activeSceneId: string | null;
  rng: Rng;
  post(m: NewMessage): Message;
  /** Aktion im Kampf prüfen (wirft, wenn verbraucht); liefert das Abbuchen nach dem Wurf. */
  planAction(speakerId: string): () => void;
  /** Misslungenen Wurf für Inspiration bzw. Glücksmarke merken. */
  noteFailure(m: Message, characterId: string, note: DoorNote): void;
}

/** Was ein Wiederwurf braucht (nur auf dem Server, siehe reroll.ts). */
export interface DoorNote {
  deed: DoorDeed;
  sceneId: string;
  /** Tür, an der es versucht wurde (beim Suchen keine). */
  doorId?: string;
  /** Figur, ihr Besitzer und wo sie stand: Der Wiederwurf gilt nur dort. */
  tokenId: string;
  playerId: string;
  x: number;
  y: number;
}

const UNABLE: readonly Condition[] = ['unconscious', 'paralyzed', 'stunned', 'dead'];

const isUnable = (t: Token): boolean => t.conditions.some((c) => UNABLE.includes(c));

const noDoor = (): never => {
  throw new ActionError('notFound', { what: 'door' });
};

const loadScene = (ctx: SceneCtx, id: string): Scene | null =>
  getOne(ctx.db, 'scenes', toScene, id, ctx.advId) ?? null;

function saveDoors(ctx: SceneCtx, s: Scene, changed: readonly Door[]): void {
  const doors = s.doors.map((d) => changed.find((x) => x.id === d.id) ?? d);
  ctx.db.prepare('UPDATE scenes SET doors = ? WHERE id = ?').run(JSON.stringify(doors), s.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...s, doors });
}

/** Eigene Figuren des Spielers, die an der Tür stehen. */
function tokensAt(ctx: DoorCtx, s: Scene, door: Door): Token[] {
  if (ctx.viewer.role !== 'player') return [];
  const rows = ctx.db
    .prepare('SELECT * FROM tokens WHERE scene_id = ? AND owner_player_id = ?')
    .all(s.id, ctx.viewer.playerId) as Record<string, unknown>[];
  const wall = doorWall(door);
  return rows
    .map(toToken)
    .filter(
      (t) => distanceToSegment(t.x, t.y, wall) <= (DOOR_REACH_CELLS + t.size / 2) * s.gridSize,
    );
}

/** Tür, die ein Spieler bedienen will: laufende Szene, nicht geheim, eigene Figur daneben. */
function reachableDoor(
  ctx: DoorCtx,
  sceneId: string,
  id: string,
): { scene: Scene; door: Door; near: Token[] } {
  const scene = loadScene(ctx, sceneId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  if (scene.id !== ctx.activeSceneId) throw new ActionError('forbidden');
  const door = scene.doors.find((d) => d.id === id);
  // Geheimtür: für Spieler gibt es sie nicht (auch nicht, wenn sie die ID von früher kennen).
  if (!door || door.kind === 'secret') return noDoor();
  const near = tokensAt(ctx, scene, door);
  if (!near.length) throw new ActionError('doorTooFar');
  return { scene, door, near };
}

/** Spieler öffnet oder schließt; an einer verschlossenen Tür merken es alle. */
function playerToggle(ctx: DoorCtx, sceneId: string, id: string, open: boolean): void {
  const { scene, door } = reachableDoor(ctx, sceneId, id);
  if (door.open === open) return;
  if (door.broken) throw new ActionError('doorBroken');
  if (door.kind === 'window' && !door.opens) throw new ActionError('windowFixed');
  if (door.locked) {
    if (!door.known) saveDoors(ctx, scene, [normalizeDoor({ ...door, known: true })]);
    throw new ActionError('doorLocked');
  }
  saveDoors(ctx, scene, [swingDoor(door, open)]);
}

function gmDoor(
  ctx: DoorCtx,
  msg: Extract<DoorMessage, { type: 'door.toggle' | 'door.update' }>,
): void {
  const scene = loadScene(ctx, msg.sceneId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  const door = scene.doors.find((d) => d.id === msg.id) ?? noDoor();
  if (msg.type === 'door.toggle') {
    if (door.open !== msg.open) saveDoors(ctx, scene, [swingDoor(door, msg.open)]);
    return;
  }
  const next: Door = {
    ...door,
    kind: msg.kind ?? door.kind,
    locked: msg.locked ?? door.locked,
    top: msg.top === undefined ? door.top : (msg.top ?? undefined),
  };
  saveDoors(ctx, scene, [withDoorSettings(next, msg)]);
}

/** Bogen der Figur, sofern er dem Spieler gehört; sonst zählt der bloße W20. */
function sheetOf(ctx: DoorCtx, t: Token): Character | null {
  const c = t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
    : null;
  return c && ctx.viewer.role === 'player' && c.ownerPlayerId === ctx.viewer.playerId ? c : null;
}

/** Protokolltext als Rückfall (der Client übersetzt über `check.deed`). */
const DEED_TEXT: Record<DoorDeed, string> = {
  pick: 'Schloss knacken',
  force: 'Aufbrechen',
  search: 'Suchen',
};

interface Attempt {
  scene: Scene;
  token: Token;
  deed: DoorDeed;
  mode: Advantage;
  dc?: number;
  doorId?: string;
  /** Ergebnis auswerten und anwenden. */
  settle(total: number, target: number | null): CheckOutcome;
}

/** Würfeln, Ergebnis anwenden, ins Protokoll schreiben, Aktion abbuchen. */
function attempt(ctx: DoorCtx, a: Attempt): void {
  const { token, scene, deed } = a;
  if (isUnable(token)) throw new ActionError('forbidden');
  const payAction = ctx.planAction(token.id);
  const sheet = sheetOf(ctx, token);
  const plan = deedRoll(sheet, deed, a.mode);
  const roll = rollDice(plan.expression, ctx.rng);
  const outcome = a.settle(roll.total, plan.target);
  const templateId = sheet?.templateId ?? 'free';
  const target: CheckTarget = {
    characterId: sheet?.id ?? token.id,
    name: sheet?.name ?? token.name,
    outcome,
    roll,
    ...(plan.target === null ? {} : { target: plan.target }),
  };
  const check: CheckResult = {
    templateId,
    field: deedField(templateId, deed),
    deed,
    ...(a.dc !== undefined && plan.target === null ? { dc: a.dc, dcHidden: true } : {}),
    targets: [target],
  };
  const field = deedLabel(templateId, deed);
  const message = ctx.post({
    kind: 'chat',
    text: field ? `${DEED_TEXT[deed]} (${field})` : DEED_TEXT[deed],
    roll: null,
    hidden: false,
    characterName: null,
    target: null,
    check,
    sceneId: scene.id,
    about: sheet?.id ?? token.id,
  });
  payAction();
  if (outcome !== 'fail' || !sheet || ctx.viewer.role !== 'player') return;
  ctx.noteFailure(message, sheet.id, {
    deed,
    sceneId: scene.id,
    ...(a.doorId ? { doorId: a.doorId } : {}),
    tokenId: token.id,
    playerId: ctx.viewer.playerId,
    x: token.x,
    y: token.y,
  });
}

const dcOf = (door: Door, deed: DoorDeed): number | undefined =>
  deed === 'pick' ? door.pickDc : door.forceDc;

/** Gelungen: geknacktes Schloss öffnet die Tür, Gewalt macht sie kaputt. */
const openedBy = (door: Door, deed: DoorDeed): Door =>
  deed === 'force' ? breakDoor(door) : swingDoor(door, true);

function tryDoor(ctx: DoorCtx, msg: TryMessage): void {
  const { scene, door, near } = reachableDoor(ctx, msg.sceneId, msg.id);
  if (door.open) return;
  // Erst rütteln, dann knacken: sonst verriete der Versuch, was die Tür noch nicht gezeigt hat.
  if (door.kind !== 'window' && !door.known) return playerToggle(ctx, scene.id, door.id, true);
  if (!doorWays(door).includes(msg.way)) throw new ActionError('doorNoWay');
  const token = near.find((t) => t.id === msg.tokenId) ?? near[0]!;
  const dc = dcOf(door, msg.way);
  attempt(ctx, {
    scene,
    token,
    deed: msg.way,
    mode: msg.advantage ?? 'normal',
    dc,
    doorId: door.id,
    settle: (total, target) => {
      const outcome = checkOutcome(total, dc, target);
      if (outcome === 'success') saveDoors(ctx, scene, [openedBy(door, msg.way)]);
      return outcome;
    },
  });
}

/** Stellen der Tür, zu denen eine Sichtlinie frei sein muss, damit man sie absuchen kann. */
const DOOR_SPOTS = [0.25, 0.5, 0.75];
/** So kurz (Kartenpixel) vor der Tür endet die Linie: Die Wand, in der sie sitzt, zählt nicht. */
const SPOT_GAP = 2;

/** Geheimtür in Reichweite und nicht hinter einer anderen Wand? */
function searchable(s: Scene, t: Token, door: Door): boolean {
  if (door.kind !== 'secret' || door.findDc === undefined) return false;
  const reach = (SEARCH_REACH_CELLS + t.size / 2) * s.gridSize;
  if (distanceToSegment(t.x, t.y, doorWall(door)) > reach) return false;
  const others = blockingWalls(
    s.walls,
    s.doors.filter((d) => d.id !== door.id),
  );
  return DOOR_SPOTS.some((k) => {
    const dx = door.x1 + (door.x2 - door.x1) * k - t.x;
    const dy = door.y1 + (door.y2 - door.y1) * k - t.y;
    const len = Math.hypot(dx, dy);
    if (len <= SPOT_GAP) return true;
    const f = (len - SPOT_GAP) / len;
    return !crossesWall(t.x, t.y, t.x + dx * f, t.y + dy * f, others, heightOf(t));
  });
}

/** Suchwurf auswerten; Gefundenes wird zur gewöhnlichen Tür. Erfolg = etwas gefunden. */
function reveal(
  ctx: SceneCtx,
  s: Scene,
  t: Token,
  total: number,
  target: number | null,
): CheckOutcome {
  const found = s.doors.filter(
    (d) => searchable(s, t, d) && checkOutcome(total, d.findDc, target) === 'success',
  );
  if (!found.length) return 'fail';
  saveDoors(
    ctx,
    s,
    found.map((d) => normalizeDoor({ ...d, kind: 'door' })),
  );
  return 'success';
}

function search(ctx: DoorCtx, msg: SearchMessage): void {
  const token = getOne(ctx.db, 'tokens', toToken, msg.tokenId, ctx.advId);
  const mine = ctx.viewer.role === 'player' && token?.ownerPlayerId === ctx.viewer.playerId;
  if (!token || !mine) throw new ActionError('notFound', { what: 'token' });
  const scene = loadScene(ctx, token.sceneId);
  if (!scene || scene.id !== ctx.activeSceneId) throw new ActionError('forbidden');
  attempt(ctx, {
    scene,
    token,
    deed: 'search',
    mode: msg.advantage ?? 'normal',
    settle: (total, target) => reveal(ctx, scene, token, total, target),
  });
}

/**
 * Wiederwurf eines misslungenen Versuchs (nur W20): bewerten und Wirkung nachholen. Nur solange die
 * Figur noch dort steht und die Tür noch zu ist; sonst wirft es, bevor die Marke verbraucht ist.
 */
export function resettleDoor(
  ctx: SceneCtx,
  note: DoorNote,
  total: number,
  dc: number | undefined,
): CheckOutcome {
  const gone = (): never => {
    throw new ActionError('rerollGone');
  };
  if (getAdventure(ctx.db, ctx.advId)?.paused) throw new ActionError('gamePaused');
  const token = getOne(ctx.db, 'tokens', toToken, note.tokenId, ctx.advId) ?? gone();
  const scene = loadScene(ctx, note.sceneId) ?? gone();
  const stayed = token.sceneId === scene.id && token.x === note.x && token.y === note.y;
  const mine = token.ownerPlayerId === note.playerId;
  const here = ctx.rooms.sceneOfPlayer(ctx.advId, note.playerId) === scene.id;
  if (!stayed || !mine || !here || isUnable(token)) return gone();
  if (note.deed === 'search') return reveal(ctx, scene, token, total, null);
  const door = scene.doors.find((d) => d.id === note.doorId) ?? gone();
  if (door.kind === 'secret' || !doorWays(door).includes(note.deed)) return gone();
  const outcome = checkOutcome(total, dc, null);
  if (outcome === 'success') saveDoors(ctx, scene, [openedBy(door, note.deed)]);
  return outcome;
}

export function handleDoor(ctx: DoorCtx, msg: DoorMessage): void {
  const isGm = ctx.viewer.role === 'gm';
  switch (msg.type) {
    case 'door.toggle':
      return isGm ? gmDoor(ctx, msg) : playerToggle(ctx, msg.sceneId, msg.id, msg.open);
    case 'door.update':
      if (!isGm) throw new ActionError('forbidden');
      return gmDoor(ctx, msg);
    case 'door.try':
    case 'door.search':
      // Die SL öffnet und deckt direkt auf.
      if (isGm) throw new ActionError('forbidden');
      return msg.type === 'door.try' ? tryDoor(ctx, msg) : search(ctx, msg);
  }
}
