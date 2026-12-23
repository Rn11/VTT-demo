import {
  BUFFS,
  buffEconomy,
  elapseBuffList,
  tickBuffList,
  withBuff,
  type BuffEconomy,
  type BuffKey,
  type Token,
  type TokenBuff,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toToken } from './repo';
import { linkedTokens } from './hplink';
import type { ConditionCtx } from './conditions';

/**
 * Dauerwirkungen von Zaubern (shared/buffs.ts) auf dem Server: an Figuren speichern
 * (`tokens.buffs`), Runden zu Beginn des Wirker-Zugs herunterzählen, mit der Konzentration
 * entfernen. Spieler sehen nur offene Wirkungen und nie den Wirker (visibility.ts).
 */

interface DbCtx {
  db: Db;
  advId: string;
}

/** Schlüssel des Wirkers wie in concentration.ts: Bogen-ID, sonst Figuren-ID. */
export function casterKeyOf(ctx: DbCtx, id: string): string {
  return getOne(ctx.db, 'tokens', toToken, id, ctx.advId)?.characterId ?? id;
}

/** Wirkungen eines Sprechers (Figur oder Bogen samt verknüpfter Figuren). */
export function buffsOf(ctx: DbCtx, id: string | null | undefined): TokenBuff[] {
  if (!id) return [];
  const tok = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
  const sheet = tok ? tok.characterId : id;
  const tokens = sheet ? linkedTokens(ctx.db, ctx.advId, sheet) : [];
  const all = [...(tok ? [tok] : []), ...tokens.filter((t) => t.id !== tok?.id)];
  return all.flatMap((t) => t.buffs ?? []);
}

/** Aktionsökonomie aus den Wirkungen des Sprechers. */
export function economyOf(ctx: DbCtx, id: string | null | undefined): BuffEconomy {
  return buffEconomy(buffsOf(ctx, id));
}

function write(ctx: ConditionCtx, tok: Token, buffs: TokenBuff[]): void {
  ctx.db.prepare('UPDATE tokens SET buffs = ? WHERE id = ?').run(JSON.stringify(buffs), tok.id);
  const { buffs: _old, ...rest } = tok;
  ctx.rooms.broadcastEntity(ctx.advId, 'token', buffs.length ? { ...rest, buffs } : rest);
}

/** Wirkung an die Figuren hängen (ersetzt dieselbe Wirkung desselben Wirkers). */
export function applyBuff(
  ctx: ConditionCtx,
  caster: string | null,
  key: BuffKey,
  tokenIds: readonly string[],
  hidden: boolean,
  /** Verlängerter Zauber: doppelte Dauer. */
  factor = 1,
): void {
  // Ohne Wirker könnte die Wirkung nie enden (keine Konzentration, kein Countdown).
  if (!caster) return;
  const buff: TokenBuff = {
    key,
    rounds: BUFFS[key].rounds * factor,
    caster,
    ...(hidden ? { hidden: true } : {}),
  };
  for (const id of new Set(tokenIds)) {
    const tok = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (tok) write(ctx, tok, withBuff(tok.buffs, buff));
  }
}

function buffedTokens(ctx: DbCtx): Token[] {
  return (
    ctx.db
      .prepare("SELECT * FROM tokens WHERE adventure_id = ? AND buffs <> '[]'")
      .all(ctx.advId) as Record<string, unknown>[]
  ).map(toToken);
}

/** Alle Wirkungen eines Wirkers entfernen (Konzentration endet). */
export function clearBuffs(ctx: ConditionCtx, caster: string): void {
  for (const tok of buffedTokens(ctx)) {
    const list = tok.buffs ?? [];
    const kept = list.filter((b) => b.caster !== caster || BUFFS[b.key].free);
    if (kept.length !== list.length) write(ctx, tok, kept);
  }
}

/** Eine Wirkung von einer Figur nehmen (Federfall nach der Landung). */
export function endBuff(ctx: ConditionCtx, tokenId: string, key: BuffKey): void {
  const tok = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  const kept = (tok?.buffs ?? []).filter((b) => b.key !== key);
  if (tok && kept.length !== (tok.buffs ?? []).length) write(ctx, tok, kept);
}

/** Kampfende: kurze Wirkungen ohne Konzentration (Federfall) enden für sich. */
export function endFreeBuffs(ctx: ConditionCtx): void {
  const over = ({ key }: TokenBuff) => BUFFS[key].free && BUFFS[key].rounds <= COMBAT_ROUNDS;
  for (const tok of buffedTokens(ctx)) {
    const list = tok.buffs ?? [];
    const kept = list.filter((b) => !over(b));
    if (kept.length !== list.length) write(ctx, tok, kept);
  }
}

/** Zugbeginn des Wirkers: Runden herunterzählen; true = eine Wirkung ist abgelaufen. */
export function tickBuffs(ctx: ConditionCtx, caster: string): boolean {
  let expired = false;
  for (const tok of buffedTokens(ctx)) {
    const list = tok.buffs ?? [];
    if (!list.some((b) => b.caster === caster)) continue;
    const next = tickBuffList(list, caster);
    expired ||= next.expired;
    write(ctx, tok, next.buffs);
  }
  return expired;
}

/** Spielzeit vergeht: alle Wirkungen altern um `rounds`; liefert Wirker abgelaufener Wirkungen. */
export function elapseBuffs(ctx: ConditionCtx, rounds: number): string[] {
  const expired: string[] = [];
  for (const tok of buffedTokens(ctx)) {
    const next = elapseBuffList(tok.buffs ?? [], rounds);
    expired.push(...next.expired);
    write(ctx, tok, next.buffs);
  }
  return expired;
}

/** Längste Dauer, die mit dem Kampf endet (1 Minute). */
const COMBAT_ROUNDS = 10;

/** Kampfende: Wirker von 1-Minuten-Wirkungen (Segnen, Hast …); deren Zauber laufen ab. */
export function combatBuffCasters(ctx: DbCtx): string[] {
  const casters = buffedTokens(ctx).flatMap((t) =>
    (t.buffs ?? [])
      .filter((b) => b.caster && !BUFFS[b.key].free && BUFFS[b.key].rounds <= COMBAT_ROUNDS)
      .map((b) => b.caster!),
  );
  return [...new Set(casters)];
}
