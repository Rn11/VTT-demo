import {
  healLimit,
  healRange,
  isSelfHealing,
  itemSpellEntry,
  MELEE_REACH,
  metersPerCell,
  UNKNOWN_NAME,
  type Character,
  type ClientMessage,
  type HealResult,
  type HealTarget,
  type Message,
  type SheetItem,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { distance, playerSide } from './attack';
import type { ConditionCtx } from './conditions';
import { linkedTokens } from './hplink';
import { nameFor } from './knowledge';
import type { CastExtras } from './metamagic';
import { getOne, toCharacter, toMessage, toScene, toToken } from './repo';
import { buffTargets, seenByAll } from './save';
import { visibleMessage, type Viewer } from './visibility';
import { owns } from './standIn';

/**
 * Heilung mit Ziel: Der Wurf merkt sich, wen er heilt; „Anwenden“ bucht die Punkte über
 * `token.hpDelta`. Eigene und verbündete Figuren heilt der Wirkende selbst, alle anderen die SL.
 */

type Store = Pick<ConditionCtx, 'db' | 'advId'>;
type HealCtx = Store & { viewer: Viewer; activeSceneId: string | null };

function sheetOf(ctx: Store, as: string): Character | null {
  const id = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  return getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
}

/** Eigene Figur des Wirkenden auf der laufenden Szene. */
function selfToken(ctx: HealCtx, as: string): Token | null {
  const own = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  if (own) return own;
  return linkedTokens(ctx.db, ctx.advId, as).find((t) => t.sceneId === ctx.activeSceneId) ?? null;
}

/** Eintrag des Bogens hinter dem Wurf, auch ein Zauber in einem Gegenstand. */
function healSource(c: Character | null, name: string): SheetItem | undefined {
  return (
    c?.items.find((x) => x.name === name) ??
    c?.items
      .flatMap((x) => (x.spells ?? []).map((s) => itemSpellEntry(x, s)))
      .find((x) => x.name === name)
  );
}

/** Weitreichender Zauber: doppelte Reichweite, Berührung reicht 9 m weit. */
const TOUCH_FAR = 9;
const farther = (range: number): number => (range <= MELEE_REACH ? TOUCH_FAR : range * 2);

/** Zu weit weg? Nur ein Hinweis; steht der Wirkende nicht auf der Szene, prüft niemand. */
function tooFar(
  ctx: Store,
  as: string,
  t: Token,
  range: number | undefined,
): HealTarget['far'] | undefined {
  const scene =
    range === undefined ? null : getOne(ctx.db, 'scenes', toScene, t.sceneId, ctx.advId);
  if (!scene || range === undefined) return undefined;
  const own = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  const from = (own ? [own] : linkedTokens(ctx.db, ctx.advId, as)).filter(
    (x) => x.sceneId === t.sceneId,
  );
  if (!from.length || from.some((x) => x.id === t.id)) return undefined;
  const dist = distance(scene, from, t);
  // Direkt daneben zählt immer, auch bei größeren Feldern.
  return dist > Math.max(range, metersPerCell(scene)) + 0.01 ? { dist, max: range } : undefined;
}

export const isAlly = (ctx: Store, t: Token): boolean =>
  t.stance === 'friend' || playerSide(ctx, t);

export function ownerOf(ctx: Store, t: Token): string | null {
  if (t.ownerPlayerId || !t.characterId) return t.ownerPlayerId;
  return getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)?.ownerPlayerId ?? null;
}

/**
 * Ziele eines heilenden Wurfs prüfen, bevor er etwas kostet. Ohne Auswahl heilt der Wirkende sich
 * selbst; steht er nicht auf der Karte, bleibt es ein einfacher Wurf (null).
 */
export function planHeal(
  ctx: HealCtx,
  as: string,
  label: string,
  req: { targetIds: string[] },
  extras: Pick<CastExtras, 'twinned' | 'distant'> = {},
): HealResult | null {
  // Spieler: nur sichtbare Figuren, alle anderen gelten als nicht vorhanden.
  const picked = isSelfHealing(label) ? [] : buffTargets(ctx, req.targetIds);
  const self = picked.length ? null : selfToken(ctx, as);
  const ids = self ? [self.id] : picked;
  if (!ids.length) return null;
  const name = label.trim().replace(/ \([^()]*\d\)$/, '');
  const source = healSource(sheetOf(ctx, as), name);
  const max = healLimit(name, source?.note) + (extras.twinned ? 1 : 0);
  const reach = source && healRange(source);
  const range = reach !== undefined && extras.distant ? farther(reach) : reach;
  if (ids.length > max) throw new ActionError('buffTargets', { max });
  const seen = seenByAll(ctx);
  const targets = ids.flatMap((id): HealTarget[] => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
    if (!t) return [];
    const owner = ownerOf(ctx, t);
    const far = tooFar(ctx, as, t, range);
    return [
      {
        tokenId: t.id,
        name: t.name,
        ...(isAlly(ctx, t) ? { ally: true as const } : {}),
        ...(far ? { far } : {}),
        ...(owner ? { owner } : {}),
        ...(seen(t) ? {} : { secret: true as const }),
      },
    ];
  });
  return { targets };
}

/** Wurf mit Heilung laden; für den Betrachter unsichtbare gelten als nicht vorhanden. */
function healMessage(
  ctx: Store,
  id: string,
  viewer?: Viewer,
): (Message & { heal: HealResult }) | null {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(id, ctx.advId) as Record<string, unknown> | undefined;
  const m = row ? toMessage(row) : null;
  if (!m?.heal || (viewer && !visibleMessage(viewer, m))) return null;
  return { ...m, heal: m.heal };
}

function saveTargets(
  ctx: ConditionCtx,
  m: Message & { heal: HealResult },
  targets: HealTarget[],
): void {
  const heal: HealResult = { ...m.heal, targets };
  ctx.db.prepare('UPDATE messages SET heal = ? WHERE id = ?').run(JSON.stringify(heal), m.id);
  ctx.rooms.broadcastMessage(ctx.advId, { ...m, heal });
}

/** Gewürfelte Punkte gutschreiben, je Ziel einmal. */
export function applyHeal(
  ctx: ConditionCtx & HealCtx,
  msg: Extract<ClientMessage, { type: 'heal.apply' }>,
  give: (ids: string[], amount: number, source: string) => void,
): void {
  const { viewer } = ctx;
  const m = healMessage(ctx, msg.messageId, viewer);
  if (!m?.roll) throw new ActionError('notFound', { what: 'message' });
  if (m.reactions?.countered?.ok) throw new ActionError('spellCountered');
  const ids = [...new Set(msg.tokenIds)];
  for (const id of ids) {
    const entry = m.heal.targets.find((x) => x.tokenId === id);
    const t = entry ? getOne(ctx.db, 'tokens', toToken, id, ctx.advId) : null;
    if (!entry || !t) throw new ActionError('notFound', { what: 'token' });
    // Frisch geprüft: Haltung und Besitzer können sich seit dem Wurf geändert haben.
    const own = viewer.role === 'gm' || owns(viewer, ownerOf(ctx, t));
    if (!own) {
      if (m.authorId !== viewer.playerId || !isAlly(ctx, t)) throw new ActionError('forbidden');
      // Inzwischen verborgen oder auf einer anderen Szene: gilt als nicht vorhanden.
      buffTargets(ctx, [id]);
    }
    const name = entry.unknown && viewer.role === 'player' ? UNKNOWN_NAME : nameFor(viewer, t);
    if (entry.done) throw new ActionError('healDone', { name });
    if (t.conditions.includes('dead')) throw new ActionError('healDead', { name });
    if (t.hp === null && t.hpMax === null) throw new ActionError('healNoHp', { name });
  }
  give(ids, Math.max(0, m.roll.total), m.id);
  saveTargets(
    ctx,
    m,
    m.heal.targets.map((x) => (ids.includes(x.tokenId) ? { ...x, done: true as const } : x)),
  );
}

/** Heilung zurückgenommen: Am Wurf lässt sie sich wieder anwenden. */
export function reopenHeal(
  ctx: ConditionCtx,
  source: string | undefined,
  tokenIds: readonly string[],
): void {
  const m = source ? healMessage(ctx, source) : null;
  if (!m?.heal.targets.some((x) => x.done && tokenIds.includes(x.tokenId))) return;
  saveTargets(
    ctx,
    m,
    m.heal.targets.map(({ done, ...x }) =>
      done && !tokenIds.includes(x.tokenId) ? { ...x, done } : x,
    ),
  );
}
