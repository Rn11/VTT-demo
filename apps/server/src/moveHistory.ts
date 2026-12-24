import type { Combat, Token } from '@vtt/shared';

/**
 * Letzte Bewegungen je Figur (nur im Speicher, wie Zieh-Starts): für „Bewegung zurücknehmen“.
 * Ein Eintrag gilt nur, solange die Figur noch am Ziel steht.
 */

type Point = { x: number; y: number };

export interface MoveRecord {
  /** Start, Wegpunkte, Ziel. */
  points: Point[];
  /** Im Kampf gezählte Strecke (Meter), 0 = nicht gezählt. */
  dist: number;
  /** Zug (Runde:Teilnehmer) beim Bewegen; null = außerhalb des Kampfs. */
  turn: string | null;
  combatantId: string | null;
  /** Gezählt als Strecke auf dem Reittier (`rode`). */
  ride?: boolean;
  /** Dabei abgestiegen von dieser Figur. */
  carrier?: string;
}

/** So viele Schritte lassen sich je Figur zurücknehmen. */
export const MOVE_HISTORY_MAX = 10;

const history = new Map<string, MoveRecord[]>();

const keyOf = (advId: string, tokenId: string) => `${advId}:${tokenId}`;

export function recordMove(advId: string, tokenId: string, rec: MoveRecord): void {
  const key = keyOf(advId, tokenId);
  const list = history.get(key) ?? [];
  history.set(key, [...list, rec].slice(-MOVE_HISTORY_MAX));
}

/** Letzte Bewegung, wenn die Figur noch an deren Ziel steht (sonst ist alles verfallen). */
export function lastMove(advId: string, t: Pick<Token, 'id' | 'x' | 'y'>): MoveRecord | undefined {
  const key = keyOf(advId, t.id);
  const rec = history.get(key)?.at(-1);
  if (!rec) return undefined;
  const end = rec.points.at(-1)!;
  if (end.x === t.x && end.y === t.y) return rec;
  history.delete(key);
  return undefined;
}

/** Letzte Bewegung entfernen (nach dem Zurücknehmen). */
export function popMove(advId: string, tokenId: string): void {
  const key = keyOf(advId, tokenId);
  const list = history.get(key);
  if (!list) return;
  if (list.length <= 1) history.delete(key);
  else history.set(key, list.slice(0, -1));
}

/** Alle Schritte einer Figur vergessen (z. B. nach einem Stockwerkwechsel). */
export function forgetMoves(advId: string, tokenId: string): void {
  history.delete(keyOf(advId, tokenId));
}

const less = (n = 0, dist: number): number => Math.max(0, Math.round((n - dist) * 10) / 10);

/** Zurückgenommene Strecke wieder gutschreiben. */
export function refundMove(
  combat: Combat,
  combatantId: string,
  dist: number,
  ride = false,
): Combat {
  const key = ride ? 'rode' : 'moved';
  return {
    ...combat,
    combatants: combat.combatants.map((c) =>
      c.id === combatantId
        ? {
            ...c,
            [key]: less(c[key], dist),
            ...(c.crawled && !ride ? { crawled: less(c.crawled, dist) } : {}),
          }
        : c,
    ),
  };
}
