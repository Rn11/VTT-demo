import {
  deedField,
  deedLabel,
  deedRoll,
  type Advantage,
  type Character,
  type CheckOutcome,
  type CheckResult,
  type CheckTarget,
  type Condition,
  type DoorDeed,
  type LootPile,
  type Message,
  type Region,
  type Rng,
  type Scene,
  type Token,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import type { Db } from './db';
import { throwDice, type Hand } from './handDice';
import { getOne, toCharacter, toScene, toToken, editionOf } from './repo';
import { isDragged } from './regions';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { actingIds, owns } from './standIn';
import { traitEdge } from './traits';

/**
 * Versuch eines Spielers an einem Ding auf der Karte (Tür, Truhe, Falle, Suche): Der Server würfelt
 * mit dem Bogen, trägt das Ergebnis ins Protokoll ein und bucht im Kampf die Aktion ab.
 */

export interface SceneCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

export interface ChestTrapCtx extends SceneCtx {
  /** Eingebaute Falle der Beute an dieser Figur auslösen. */
  springChest(scene: Scene, pile: LootPile, t: Token): void;
}

export interface AttemptCtx extends ChestTrapCtx {
  viewer: Viewer;
  /** Szene, auf der der Spieler gerade ist. */
  activeSceneId: string | null;
  rng: Rng;
  /** Augen vom Tisch (echte Würfel). */
  hand?: Hand | undefined;
  post(m: NewMessage): Message;
  /** Aktion im Kampf prüfen (wirft, wenn verbraucht); liefert das Abbuchen nach dem Wurf. */
  planAction(speakerId: string): () => void;
  /** Misslungenen Wurf für Inspiration bzw. Glücksmarke merken. */
  noteFailure(m: Message, characterId: string, note: AttemptNote): void;
  /** Falle an dieser Figur auslösen (Entschärfen misslungen). */
  springTrap(scene: Scene, region: Region, t: Token): void;
}

/** Was ein Wiederwurf braucht (nur auf dem Server, siehe reroll.ts). */
export interface AttemptNote {
  deed: DoorDeed;
  sceneId: string;
  /** Tür, an der es versucht wurde (beim Suchen keine). */
  doorId?: string;
  /** Truhe, an der es versucht wurde. */
  lootId?: string;
  /** Figur, ihr Besitzer und wo sie stand: Der Wiederwurf gilt nur dort. */
  tokenId: string;
  playerId: string;
  x: number;
  y: number;
}

const UNABLE: readonly Condition[] = ['unconscious', 'paralyzed', 'stunned', 'dead'];

export const isUnable = (t: Token): boolean => t.conditions.some((c) => UNABLE.includes(c));

export const loadScene = (ctx: SceneCtx, id: string): Scene | null =>
  getOne(ctx.db, 'scenes', toScene, id, ctx.advId) ?? null;

/** Eigene Figuren des Spielers auf der Szene, die `isNear` erfüllen. */
export function ownTokensNear(ctx: AttemptCtx, s: Scene, isNear: (t: Token) => boolean): Token[] {
  if (ctx.viewer.role !== 'player') return [];
  const ids = actingIds(ctx.viewer);
  const rows = ctx.db
    .prepare(
      `SELECT * FROM tokens WHERE scene_id = ? AND owner_player_id IN (${ids.map(() => '?').join(',')})`,
    )
    .all(s.id, ...ids) as Record<string, unknown>[];
  return rows.map(toToken).filter(isNear);
}

/** Szene, auf der der Spieler gerade ist; andere kennt er nicht. */
export function playedScene(ctx: AttemptCtx, id: string): Scene {
  const scene = loadScene(ctx, id);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  if (scene.id !== ctx.activeSceneId) throw new ActionError('forbidden');
  return scene;
}

/** Bogen der Figur, sofern er dem Spieler gehört; sonst zählt der bloße W20. */
function sheetOf(ctx: AttemptCtx, t: Token): Character | null {
  const c = t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
    : null;
  return c && ctx.viewer.role === 'player' && owns(ctx.viewer, c.ownerPlayerId) ? c : null;
}

/** Protokolltext als Rückfall (der Client übersetzt über `check.deed`). */
const DEED_TEXT: Record<DoorDeed, string> = {
  pick: 'Schloss knacken',
  force: 'Aufbrechen',
  search: 'Suchen',
  disarm: 'Entschärfen',
};

interface Attempt {
  scene: Scene;
  token: Token;
  deed: DoorDeed;
  mode: Advantage;
  dc?: number;
  /** Tür bzw. Truhe, die ein Wiederwurf öffnen soll. */
  at?: Pick<AttemptNote, 'doorId' | 'lootId'>;
  /** Misslungen ist misslungen: kein Wiederwurf (die Falle ist schon losgegangen). */
  final?: boolean;
  /** Ergebnis auswerten und anwenden. */
  settle(total: number, target: number | null): CheckOutcome;
}

/** Würfeln, Ergebnis anwenden, ins Protokoll schreiben, Aktion abbuchen; liefert den Ausgang. */
export function attempt(ctx: AttemptCtx, a: Attempt): CheckOutcome {
  const { token, scene, deed } = a;
  if (isUnable(token)) throw new ActionError('forbidden');
  // Sonst ließe sich die Karte mit gezogener Figur absuchen, ohne je eine Falle auszulösen.
  if (isDragged(ctx.advId, token)) throw new ActionError('tokenMoving');
  const payAction = ctx.planAction(token.id);
  const sheet = sheetOf(ctx, token);
  const plan = deedRoll(editionOf(ctx), sheet, deed, a.mode);
  const edge = traitEdge(ctx, token.id, { kind: 'check' });
  const expression = plan.target === null ? edge.apply(plan.expression) : plan.expression;
  const roll = edge.note(throwDice(ctx.hand, expression, ctx.rng, sheet?.name ?? token.name));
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
  if (outcome !== 'fail' || a.final || !sheet || ctx.viewer.role !== 'player') return outcome;
  ctx.noteFailure(message, sheet.id, {
    deed,
    sceneId: scene.id,
    ...a.at,
    tokenId: token.id,
    playerId: ctx.viewer.playerId,
    x: token.x,
    y: token.y,
  });
  return outcome;
}
