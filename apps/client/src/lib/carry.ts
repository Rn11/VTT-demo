import {
  canReach,
  carrierOf,
  isLimp,
  mountable,
  playerMounts,
  playerUnmounts,
  ridersOf,
  type Token,
} from '@vtt/shared';
import { actorId } from './rights';
import { send } from './socket';
import type { GameState } from './store';

type Tokens = Readonly<Record<string, Token>>;
type State = Pick<GameState, 'me' | 'adventure' | 'scenes' | 'tokens'>;

/** Was das Kartenmenü zum Reiten und Tragen anbietet; leere Listen = kein Eintrag. */
export interface RideOptions {
  /** Diese Figuren steigen auf die gedrückte. */
  mount: string[];
  /** Eigene Figur, die die gedrückte aufhebt. */
  carryOn: string | null;
  /** Diese Figuren steigen ab. */
  dismount: string[];
}

const NONE: RideOptions = { mount: [], carryOn: null, dismount: [] };

const onScene = (tokens: Tokens, sceneId: string): Token[] =>
  Object.values(tokens).filter((t) => t.sceneId === sceneId);

/** Oberste tragende Figur (Boot unter dem Pferd unter dem Reiter). */
export function topCarrier(tokens: Tokens, t: Token): Token | undefined {
  const seen = new Set([t.id]);
  let top: Token | undefined;
  for (let c = carrierOf(t, (id) => tokens[id]); c && !seen.has(c.id);) {
    seen.add(c.id);
    top = c;
    c = carrierOf(c, (id) => tokens[id]);
  }
  return top;
}

/** Eigene Figur, mit der ein Spieler handelt: die ausgewählte, sonst die einzige auf der Szene. */
function ownActor(own: readonly Token[], selected: readonly string[]): Token[] {
  const picked = own.filter((t) => selected.includes(t.id));
  if (picked.length) return picked;
  return own.length === 1 ? [...own] : [];
}

export function rideOptions(
  s: State,
  tokenId: string | null,
  selected: readonly string[],
): RideOptions {
  const pressed = tokenId ? s.tokens[tokenId] : undefined;
  if (!pressed) return NONE;
  const here = onScene(s.tokens, pressed.sceneId);
  const find = (id: string) => s.tokens[id];
  const isGm = s.me?.role === 'gm';
  const me = actorId(s.me);
  if (!isGm && (!me || s.adventure?.paused)) return NONE;

  const aboard = (list: readonly Token[]) => list.filter((t) => carrierOf(t, find));
  const chosen = here.filter((t) => selected.includes(t.id));
  const group = selected.includes(pressed.id) ? chosen : [pressed];
  const leaving = aboard(group).length
    ? aboard(group)
    : here.filter((t) => t.carrier === pressed.id);
  const mayLeave = (t: Token) => isGm || playerUnmounts(t, carrierOf(t, find)!, me);
  const dismount = leaving.filter(mayLeave).map((t) => t.id);

  if (isGm) {
    const riders = chosen.filter((t) => t.id !== pressed.id);
    const fits = riders.length > 0 && riders.every((t) => mountable(t, pressed, here));
    return { mount: fits ? riders.map((t) => t.id) : [], carryOn: null, dismount };
  }
  const grid = s.scenes[pressed.sceneId]?.gridSize ?? 0;
  const actors = ownActor(
    here.filter((t) => t.ownerPlayerId === me),
    selected,
  ).filter((t) => t.id !== pressed.id && canReach(t, pressed, grid));
  const mount = actors.filter(
    (t) => mountable(t, pressed, here) && playerMounts(t, pressed, me) && !isLimp(pressed),
  );
  const carrier = actors.find(
    (t) =>
      pressed.ownerPlayerId !== me && mountable(pressed, t, here) && playerMounts(pressed, t, me),
  );
  return { mount: mount.map((t) => t.id), carryOn: carrier?.id ?? null, dismount };
}

export const sendMount = (ids: readonly string[], carrierId: string | null): void => {
  if (ids.length) send({ type: 'token.mount', ids: [...ids], carrierId });
};

type Point = { x: number; y: number };

/**
 * Weg eines Getragenen, wenn sein Träger gerade `path` abläuft: derselbe Weg, um seinen Platz
 * versetzt. null = Figur steht nicht am Anfang dieses Wegs (schon unterwegs oder angekommen).
 */
export function carriedPath(
  tok: Point,
  shown: Point,
  path: readonly Point[] | undefined,
  carrier: Point,
): Point[] | null {
  const [start, end] = [path?.[0], path?.at(-1)];
  if (!path || !start || !end || end.x !== carrier.x || end.y !== carrier.y) return null;
  const at = (p: Point): Point => ({ x: p.x + tok.x - end.x, y: p.y + tok.y - end.y });
  const from = at(start);
  if (Math.hypot(from.x - shown.x, from.y - shown.y) > 1) return null;
  return path.map(at);
}

/** Mitgezogene Getragene einer Gruppe, mit festem Abstand zur gegriffenen Figur. */
export function carriedWith(
  tokens: Tokens,
  lead: Token,
  group: readonly string[],
): { id: string; ox: number; oy: number }[] {
  const here = onScene(tokens, lead.sceneId);
  const seen = new Set(group);
  return group.flatMap((id) => {
    const t = tokens[id];
    const riders = t ? ridersOf(here, t).filter((r) => !seen.has(r.id)) : [];
    for (const r of riders) seen.add(r.id);
    return riders.map((r) => ({ id: r.id, ox: r.x - lead.x, oy: r.y - lead.y }));
  });
}
