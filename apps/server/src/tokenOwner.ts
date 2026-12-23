import type { Character } from '@vtt/shared';
import type { Db } from './db';
import { linkedTokens } from './hplink';
import { handOverInHistory } from './history';
import { getOne, toToken } from './repo';
import type { Rooms } from './rooms';

/**
 * Bogen hat einen neuen Besitzer: Seine Figuren gehen mit, sonst könnte der Spieler zwar den Bogen
 * lesen, seine Figur aber weder ziehen noch durch ihre Augen sehen. Figuren, die die SL bewusst
 * jemand anderem gegeben hat, bleiben bei ihm.
 */
export function handOverTokens(
  ctx: { db: Db; rooms: Rooms; advId: string },
  before: Pick<Character, 'id' | 'ownerPlayerId'>,
  owner: string | null,
): void {
  const ids = linkedTokens(ctx.db, ctx.advId, before.id)
    .filter((t) => t.ownerPlayerId === before.ownerPlayerId)
    .map((t) => t.id);
  const give = ctx.db.prepare('UPDATE tokens SET owner_player_id = ? WHERE id = ?');
  for (const id of ids) give.run(owner, id);
  handOverInHistory(ctx.advId, new Set(ids), before, owner);
  for (const id of ids) {
    const token = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (token) ctx.rooms.broadcastEntity(ctx.advId, 'token', token);
  }
}
