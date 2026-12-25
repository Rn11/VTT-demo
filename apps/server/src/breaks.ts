import type { Condition, Token, TokenBreak } from '@vtt/shared';
import type { Db } from './db';
import { linkedTokens } from './hplink';
import { getOne, toCharacter, toToken } from './repo';
import type { Rooms } from './rooms';

/**
 * Zustände an der Figur, die Schaden oder Wachrütteln beendet (`tokens.breaks`), solange kein
 * Effekt im Kampf sie führt: Schlaf außerhalb des Kampfes, Figuren, die nicht mitkämpfen.
 */

interface BreakCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

/** Figuren hinter einer Figuren- oder Bogen-ID, alle desselben Bogens. */
export function figuresOf(ctx: Pick<BreakCtx, 'db' | 'advId'>, id: string): Token[] {
  const tok = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  if (tok && !tok.characterId) return [tok];
  const sheet = getOne(ctx.db, 'characters', toCharacter, tok?.characterId ?? id, ctx.advId);
  return sheet ? linkedTokens(ctx.db, ctx.advId, sheet.id) : [];
}

export function storeBreaks(ctx: BreakCtx, tokenId: string, breaks: readonly TokenBreak[]): void {
  ctx.db
    .prepare('UPDATE tokens SET breaks = ? WHERE id = ? AND adventure_id = ?')
    .run(JSON.stringify(breaks), tokenId, ctx.advId);
  const tok = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (tok) ctx.rooms.broadcastEntity(ctx.advId, 'token', tok);
}

/** Vormerken; derselbe Zauber ersetzt seinen eigenen Eintrag. */
export function addBreak(ctx: BreakCtx, tokenId: string, b: TokenBreak): void {
  const tok = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (!tok) return;
  const others = (tok.breaks ?? []).filter((x) => x.condition !== b.condition || x.name !== b.name);
  storeBreaks(ctx, tokenId, [...others, b]);
}

/** Einträge dieses Zustands vergessen: Er ist weg. */
export function dropBreaks(ctx: BreakCtx, id: string, condition: Condition): void {
  for (const t of figuresOf(ctx, id))
    if (t.breaks?.some((b) => b.condition === condition))
      storeBreaks(
        ctx,
        t.id,
        t.breaks.filter((b) => b.condition !== condition),
      );
}

/** Zustände von Hand geändert: Was fehlt, muss auch nichts mehr beenden. */
export function pruneBreaks(ctx: BreakCtx, id: string): void {
  for (const t of figuresOf(ctx, id)) {
    const live = t.breaks?.filter((b) => t.conditions.includes(b.condition));
    if (live && live.length !== t.breaks?.length) storeBreaks(ctx, t.id, live);
  }
}
