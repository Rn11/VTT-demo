import {
  restSheet,
  spendUse,
  UseError,
  type Character,
  type ItemUse,
  type RestKind,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter, toToken } from './repo';
import type { Viewer } from './visibility';
import { ActionError, SHEET_MAX_CHARS } from './actions';

export interface UsesCtx {
  db: Db;
  advId: string;
  viewer: Viewer;
  broadcastCharacter: (id: string) => void;
}

/**
 * Bogen des Sprechers: Charakter (Spieler nur eigene – prüft `speakerName` vorher) oder,
 * für die Spielleitung, der mit einer Figur verknüpfte Bogen. Ohne Bogen null.
 */
function speakerSheet(ctx: UsesCtx, as: string): Character | null {
  const c = getOne(ctx.db, 'characters', toCharacter, as, ctx.advId);
  if (c) return ctx.viewer.role === 'gm' || c.ownerPlayerId === ctx.viewer.playerId ? c : null;
  if (ctx.viewer.role !== 'gm') return null;
  const tok = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  return tok?.characterId
    ? getOne(ctx.db, 'characters', toCharacter, tok.characterId, ctx.advId)
    : null;
}

function save(ctx: UsesCtx, c: Character, items: Character['items'], values: Character['values']) {
  const itemsJson = JSON.stringify(items);
  const data = JSON.stringify(values);
  if (itemsJson.length > SHEET_MAX_CHARS || data.length > SHEET_MAX_CHARS)
    throw new ActionError('sheetTooLarge');
  ctx.db
    .prepare('UPDATE characters SET items = ?, data = ? WHERE id = ?')
    .run(itemsJson, data, c.id);
  ctx.broadcastCharacter(c.id);
}

/**
 * Verbrauch eines Wurfs abbuchen (Munition, Ladung, Anzahl, Zauberplatz). Ohne Bogen oder
 * ohne `use` passiert nichts. Fehlt der Vorrat, scheitert die Aktion (kein Wurf).
 * Gibt den verbrauchten Zauberplatz (Grad) zurück, sonst null.
 */
export function spendForRoll(
  ctx: UsesCtx,
  as: string | null | undefined,
  use: ItemUse | undefined,
): number | null {
  if (!as || !use) return null;
  const c = speakerSheet(ctx, as);
  if (!c) return null;
  try {
    const spent = spendUse(c, use);
    if (spent.items === c.items && spent.values === c.values) return null;
    save(ctx, c, spent.items, spent.values);
    return spent.slot ?? null;
  } catch (err) {
    if (err instanceof UseError) throw new ActionError(err.code);
    throw err;
  }
}

/** Rast eines Bogens (SL alle, Spieler eigene); gibt den Bogen vor der Rast zurück. */
export function restCharacter(ctx: UsesCtx, id: string, kind: RestKind): Character {
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  if (!c || (ctx.viewer.role !== 'gm' && c.ownerPlayerId !== ctx.viewer.playerId))
    throw new ActionError('notFound', { what: 'character' });
  const { items, values } = restSheet(c, kind);
  save(ctx, c, items, values);
  return c;
}
