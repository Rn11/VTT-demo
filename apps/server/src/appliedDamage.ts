import type { Db } from './db';
import { getAdventure, parseJson, toMessage } from './repo';

type Row = Record<string, unknown>;
type Ctx = { db: Db; advId: string };

/** Von selbst gebucht: Eintrag im Protokoll; `id` fehlt = für dieses Ziel erledigt, die SL übernimmt. */
export interface Booking {
  /** Woraus gebucht wurde; ändert es sich, wird neu gebucht. */
  sig: string;
  id?: string;
  /** Blieb ohne Wirkung (immun): Ändert sich der Wurf, wird es neu versucht. */
  idle?: true;
}
/** Je Figur (`messages.booked`). */
export type Bookings = Record<string, Booking>;

/** Offene (nicht zurückgenommene) Schadenseinträge dieses Wurfs (an der Figur bzw. an allen). */
export function appliedDamage(
  { db, advId }: { db: Db; advId: string },
  messageId: string,
  tokenId?: string,
): string[] {
  return (
    db
      .prepare(
        `SELECT * FROM messages WHERE adventure_id = ? AND hp IS NOT NULL
         AND json_extract(hp, '$.source') = ?`,
      )
      .all(advId, messageId) as Row[]
  )
    .map(toMessage)
    .filter(
      ({ hp }) =>
        hp?.source === messageId &&
        !hp.undone &&
        (!tokenId || hp.targets.some((x) => x.tokenId === tokenId)),
    )
    .map((m) => m.id);
}

/** Hat die SL an dieser Figur selbst etwas aus dem Wurf gebucht, auch wenn sie es zurücknahm? */
export function touchedByHand({ db, advId }: Ctx, messageId: string, tokenId: string): boolean {
  const rows = db
    .prepare(
      `SELECT * FROM messages WHERE adventure_id = ? AND hp IS NOT NULL
       AND json_extract(hp, '$.source') = ?`,
    )
    .all(advId, messageId) as Row[];
  return rows
    .map(toMessage)
    .some(({ hp }) => !hp?.auto && hp?.targets.some((x) => x.tokenId === tokenId));
}

/**
 * Wie `appliedDamage`, ohne das von selbst Gebuchte: Ändert sich der Wurf noch, zieht der Server das
 * nach (booking.ts). Übrig bleibt, was die SL erst zurücknehmen muss.
 */
export function fixedDamage(ctx: Ctx, messageId: string, tokenId?: string): string[] {
  const applied = appliedDamage(ctx, messageId, tokenId);
  if (!applied.length) return applied;
  const row = ctx.db
    .prepare('SELECT booked, created_at FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, ctx.advId) as Row | undefined;
  const auto = getAdventure(ctx.db, ctx.advId)?.autoHp;
  // Schalter seither umgestellt: Das Gebuchte steht fest.
  if (!row || !auto || auto.mode === 'off' || Number(row['created_at']) < auto.since)
    return applied;
  const booked = Object.values(parseJson<Bookings>(row['booked'], {})).map((b) => b.id);
  return applied.filter((id) => !booked.includes(id));
}
