import { buffForSpell, wearsFeatherFall, type Token } from '@vtt/shared';
import { ActionError } from './actions';
import { playerSide } from './attack';
import { buffsOf, endBuff } from './buffs';
import { setTokenCondition, type ConditionCtx } from './conditions';
import { undoHp, type RevertCtx } from './hpUndo';
import { getOne, toCharacter, toMessage, toToken } from './repo';
import { GM_SERVER } from './save';

/**
 * Federfall (Zauber oder Ring): kein Sturzschaden, die Figur bleibt stehen. Der Server rechnet
 * Stürze sofort ab, der Zauber ist aber eine Reaktion darauf: Wer gerade erst gestürzt ist, bekommt
 * den Schaden zurück.
 */

/** So lange nach dem Sturz fängt Federfall ihn noch auf (Zeit am Tisch, um zu reagieren). */
const CATCH_MS = 2 * 60_000;
/** So viele Schadenseinträge zurück wird der Sturz gesucht. */
const CATCH_ENTRIES = 50;

/** Fängt Federfall diesen Sturz auf? Der Zauber endet mit der Landung. */
export function landsSoftly(ctx: ConditionCtx, t: Token): boolean {
  const sheet = t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
    : null;
  if (wearsFeatherFall(sheet?.items)) return true;
  if (!buffsOf(ctx, t.id).some((b) => b.key === 'featherFall')) return false;
  endBuff(ctx, t.id, 'featherFall');
  return true;
}

/** Schadenseintrag eines Sturzes; `wasProne` = lag schon vorher. */
interface FallEntry {
  id: string;
  wasProne: boolean;
}

/** Letzter Sturzschaden der Figur, der sich noch auffangen lässt. */
function lastFall({ db, advId }: ConditionCtx, tokenId: string): FallEntry | undefined {
  const rows = db
    .prepare(
      `SELECT * FROM messages WHERE adventure_id = ? AND hp IS NOT NULL AND created_at >= ?
       ORDER BY rowid DESC LIMIT ?`,
    )
    .all(advId, Date.now() - CATCH_MS, CATCH_ENTRIES) as Record<string, unknown>[];
  for (const m of rows.map(toMessage)) {
    if (!m.hp?.source || m.hp.undone || !m.hp.targets.some((x) => x.tokenId === tokenId)) continue;
    const cause = db
      .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
      .get(m.hp.source, advId) as Record<string, unknown> | undefined;
    const log = cause && toMessage(cause).i18n;
    if (log?.key === 'logFall') return { id: m.id, wasProne: log.params?.['prone'] === '1' };
  }
  return undefined;
}

/**
 * Darf der Wirker einen Sturz rückgängig machen? Das gibt TP zurück, darum bei Spielern nur für
 * Figuren der Gruppe und nur mit dem Zauber im Bogen (`as` = Bogen- oder Figuren-ID).
 */
export function mayCatch(ctx: ConditionCtx, as: string, tokenId: string): boolean {
  const target = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (!target || !playerSide(ctx, target)) return false;
  const sheetId = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  const sheet = getOne(ctx.db, 'characters', toCharacter, sheetId, ctx.advId);
  return !!sheet?.items.some((it) => buffForSpell(it.name) === 'featherFall');
}

/** Federfall auf eine eben gestürzte Figur: Schaden zurück, sie steht. false = kein Sturz offen. */
export function catchFall(ctx: RevertCtx, tokenId: string): boolean {
  const fall = lastFall(ctx, tokenId);
  if (!fall) return false;
  try {
    undoHp({ ...ctx, viewer: GM_SERVER }, fall.id);
  } catch (err) {
    // Nicht mehr rücknehmbar (Gestalt gewechselt, Eintrag zu alt): Der Zauber wirkt für den nächsten Sturz.
    if (err instanceof ActionError) return false;
    throw err;
  }
  if (!fall.wasProne) setTokenCondition(ctx, tokenId, 'prone', false);
  return true;
}
