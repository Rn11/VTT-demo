import { z } from 'zod';
import { adjacent } from './advantage';
import { seesThrough } from './rights';
import { TOKEN_GROUP_MAX } from './tokenGroup';
import type { Condition, Token } from './types';

/**
 * Reiten, Tragen, Fahrzeuge: Eine Figur hängt an einer anderen (`Token.carrier`) und zieht mit ihr
 * mit. Getragene können selbst tragen (Reiter auf dem Boot samt Pferd). Zeigt `carrier` ins Leere
 * oder auf eine andere Szene, gilt die Figur als abgestiegen.
 */

type Point = { x: number; y: number };
type Linked = Pick<Token, 'id' | 'sceneId' | 'carrier'>;

/** Wer trägt diese Figur gerade? */
export function carrierOf<T extends Linked>(
  t: Linked,
  find: (id: string) => T | null | undefined,
): T | undefined {
  const c = t.carrier && t.carrier !== t.id ? find(t.carrier) : undefined;
  return c && c.sceneId === t.sceneId ? c : undefined;
}

/** Alle, die mit dieser Figur mitziehen, auch mittelbar; Träger stehen vor ihren Getragenen. */
export function ridersOf<T extends Linked>(tokens: readonly T[], carrier: Linked): T[] {
  const seen = new Set([carrier.id]);
  const out: T[] = [];
  let level: string[] = [carrier.id];
  while (level.length) {
    const next = tokens.filter(
      (t) =>
        t.sceneId === carrier.sceneId &&
        !!t.carrier &&
        level.includes(t.carrier) &&
        !seen.has(t.id),
    );
    for (const t of next) seen.add(t.id);
    out.push(...next);
    level = next.map((t) => t.id);
  }
  return out;
}

/** Steht der Punkt noch auf dem Träger? */
export function onCarrier(carrier: Point & { size: number }, p: Point, gridSize: number): boolean {
  const half = (carrier.size * gridSize) / 2;
  return Math.max(Math.abs(p.x - carrier.x), Math.abs(p.y - carrier.y)) <= half;
}

/** Versatz auf einem Träger, der nicht größer ist (Schulter): Beide bleiben sicht- und greifbar. */
const SHOULDER = 0.35;
/** So nah (in Feldern) gelten zwei Plätze als derselbe. */
const SAME_SEAT = 0.4;

/**
 * Platz auf dem Träger: zuerst die Mitte, dann reihum die Plätze am Rand, die noch frei sind.
 * Alles belegt = Mitte.
 */
export function seatOn(
  carrier: Point & { size: number },
  size: number,
  taken: readonly Point[],
  gridSize: number,
): Point {
  const room = (carrier.size - size) / 2;
  const at = (i: number, j: number): Point => ({
    x: Math.round(carrier.x + i * gridSize),
    y: Math.round(carrier.y + j * gridSize),
  });
  if (room <= 0) {
    const d = Math.min(SHOULDER, carrier.size / 2);
    return at(d, -d);
  }
  const steps: number[] = [];
  for (let s = -room; s <= room + 0.01; s += Math.min(1, room)) steps.push(s);
  const seats = steps
    .flatMap((j) => steps.map((i) => ({ i, j })))
    .sort((a, b) => Math.hypot(a.i, a.j) - Math.hypot(b.i, b.j));
  const free = (p: Point) =>
    taken.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= SAME_SEAT * gridSize);
  return [at(0, 0), ...seats.map((s) => at(s.i, s.j))].find(free) ?? at(0, 0);
}

/** Trägt die Figur jemanden, der nicht kleiner ist als sie selbst, kommt sie halb so schnell voran. */
export const loadFactor = (size: number, riders: readonly number[]): number =>
  riders.some((r) => r >= size) ? 0.5 : 1;

const LIMP: readonly Condition[] = ['unconscious', 'paralyzed', 'stunned', 'dead'];
/** Kann sich nicht wehren: Mitspieler dürfen die Figur aufheben. */
export const isLimp = (t: Pick<Token, 'conditions' | 'hp'>): boolean =>
  t.hp === 0 || t.conditions.some((c) => LIMP.includes(c));

type Seated = Linked & Point & Pick<Token, 'size'>;
type Acting = Pick<Token, 'ownerPlayerId' | 'hidden' | 'locked'>;
const ownFree = (t: Acting, playerId: string): boolean =>
  seesThrough(t.ownerPlayerId, playerId) && !t.hidden && !t.locked;

/**
 * `playerId` darf auch für mehrere stehen (Vertretung, `jointEyes`).
 * Darf der Spieler die Figur ziehen? Eigene immer; ein freigegebenes Reittier oder Fahrzeug der SL,
 * solange eine eigene Figur darauf sitzt.
 */
export function playerMoves(
  t: Acting & Seated & Pick<Token, 'rideable'>,
  playerId: string,
  gridSize: number,
  tokens: () => readonly (Seated & Acting)[],
): boolean {
  if (ownFree(t, playerId)) return true;
  if (!t.rideable || t.ownerPlayerId !== null || t.hidden || t.locked) return false;
  const all = new Map([t, ...tokens()].map((x) => [x.id, x]));
  // Nur wer wirklich darauf steht, lenkt (nicht, wer gerade heruntergezogen wird).
  const seated = [...all.values()].filter((r) => {
    const c = carrierOf(r, (id) => all.get(id));
    return !!c && onCarrier(c, r, gridSize);
  });
  return ridersOf(seated, t).some((r) => ownFree(r, playerId));
}

type Mountable = Acting & Pick<Token, 'rideable' | 'conditions' | 'hp'>;

/**
 * Darf der Spieler `rider` auf `carrier` setzen? Eigene Figur auf Figuren der Gruppe und
 * freigegebene Reittiere/Fahrzeuge; hilflose Figuren der Gruppe auf die eigene.
 */
export function playerMounts(rider: Mountable, carrier: Mountable, playerId: string): boolean {
  if (rider.hidden || carrier.hidden) return false;
  if (ownFree(rider, playerId)) return !!carrier.rideable || carrier.ownerPlayerId !== null;
  return (
    ownFree(carrier, playerId) && rider.ownerPlayerId !== null && !rider.locked && isLimp(rider)
  );
}

/** Darf der Spieler die Figur absetzen? Die eigene oder wen die eigene trägt. */
export const playerUnmounts = (rider: Acting, carrier: Acting, playerId: string): boolean =>
  ownFree(rider, playerId) || (ownFree(carrier, playerId) && !rider.hidden);

type Body = Linked & Point & Pick<Token, 'size' | 'elevation'>;

/** Nah genug zum Aufsteigen: direkt daneben oder schon darauf. */
export const canReach = (rider: Body, carrier: Body, gridSize: number): boolean =>
  adjacent(rider, carrier, gridSize);

/** Ergäbe das Aufsetzen einen Kreis (oder nichts Neues)? */
export function mountable<T extends Linked>(rider: T, carrier: T, tokens: readonly T[]): boolean {
  return (
    rider.id !== carrier.id &&
    rider.sceneId === carrier.sceneId &&
    rider.carrier !== carrier.id &&
    !ridersOf(tokens, rider).some((r) => r.id === carrier.id)
  );
}

const id = z.string().min(1).max(64);

export const carryMessages = [
  /** Figuren auf eine andere setzen bzw. (`carrierId: null`) daneben absetzen. */
  z.object({
    type: z.literal('token.mount'),
    ids: z.array(id).min(1).max(TOKEN_GROUP_MAX),
    carrierId: id.nullable(),
  }),
] as const;
