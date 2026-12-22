import {
  burnMinutes,
  burnSpec,
  elapseBurn,
  freshBurn,
  spendBurnItem,
  type BurnClock,
  type BurnSource,
  type Character,
  type ClientMessage,
  type Token,
  type TokenBurn,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter, toToken } from './repo';
import { linkedTokens } from './hplink';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';

/**
 * Brennende Lichtquellen (shared/torches.ts) auf dem Server: anzünden (Verbrauch aus dem Bogen),
 * löschen, abbrennen nach Spielzeit (gametime.ts) oder echter Zeit (Takt in app.ts).
 */

export type TorchMessage = Extract<ClientMessage, { type: `torch.${string}` }>;

export interface TorchCtx extends ConditionCtx {
  viewer: Viewer;
}

/** Abstand der Prüfung brennender Lichter mit echter Zeit. */
export const TORCH_SWEEP_MS = 5000;

const SOURCE_TEXT: Readonly<Record<BurnSource, string>> = {
  torch: 'Die Fackel',
  lantern: 'Die Laterne',
  candle: 'Die Kerze',
};

/** Speichern und Verteilen brauchen kein Protokoll. */
type StoreCtx = Omit<ConditionCtx, 'post'>;

function writeBurn(ctx: StoreCtx, t: Token, burn: TokenBurn | null, light: number): void {
  ctx.db
    .prepare('UPDATE tokens SET burn = ?, light = ? WHERE id = ?')
    .run(burn && JSON.stringify(burn), light, t.id);
}

/** Speichern und verteilen (neues Licht ändert auch die Sicht). */
function commitBurn(ctx: StoreCtx, t: Token, burn: TokenBurn | null, light: number): void {
  writeBurn(ctx, t, burn, light);
  const { burn: _old, ...rest } = t;
  ctx.rooms.broadcastEntity(ctx.advId, 'token', { ...rest, light, ...(burn ? { burn } : {}) });
}

/** Bogen, aus dem die Figur ihr Licht nimmt: der verknüpfte, sonst der einzige ihres Spielers. */
function sheetOf(ctx: ConditionCtx, t: Token): Character | null {
  if (t.characterId) return getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId);
  if (!t.ownerPlayerId) return null;
  const rows = ctx.db
    .prepare(
      'SELECT * FROM characters WHERE adventure_id = ? AND owner_player_id = ? AND companion_of IS NULL LIMIT 2',
    )
    .all(ctx.advId, t.ownerPlayerId) as Record<string, unknown>[];
  return rows.length === 1 ? toCharacter(rows[0]!) : null;
}

/** Regelsystem der Figur; ohne eigenen Bogen das der Spielercharaktere. */
function systemOf(ctx: ConditionCtx, sheet: Character | null): string | null {
  if (sheet) return sheet.templateId;
  const r = ctx.db
    .prepare(
      `SELECT template_id FROM characters WHERE adventure_id = ? AND owner_player_id IS NOT NULL
       GROUP BY template_id ORDER BY COUNT(*) DESC LIMIT 1`,
    )
    .get(ctx.advId) as { template_id: string } | undefined;
  return r?.template_id ?? null;
}

function light(ctx: TorchCtx, t: Token, source: BurnSource): void {
  if (t.burn?.lit) return;
  // Von der SL gestelltes Licht (Zauber, Fluch) überschreibt und löscht kein Spieler.
  if (ctx.viewer.role !== 'gm' && !t.burn && t.light > 0) throw new ActionError('lightFixed');
  const sheet = sheetOf(ctx, t);
  const system = systemOf(ctx, sheet);
  const radius = burnSpec(source, system).light;
  if (t.burn?.source === source) return commitBurn(ctx, t, { ...t.burn, lit: true }, radius);
  const items = sheet && spendBurnItem(sheet.items, source);
  // Die SL darf auch ohne Vorrat Licht machen (NSC, Fackel vom Wegrand).
  if (!items && ctx.viewer.role !== 'gm')
    throw new ActionError(source === 'lantern' ? 'noLanternOil' : 'noLightSource');
  if (sheet && items) {
    ctx.db
      .prepare('UPDATE characters SET items = ? WHERE id = ?')
      .run(JSON.stringify(items), sheet.id);
    ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...sheet, items });
  }
  commitBurn(ctx, t, freshBurn(source, system), radius);
}

export function handleTorch(ctx: TorchCtx, msg: TorchMessage): void {
  const t = getOne(ctx.db, 'tokens', toToken, msg.id, ctx.advId);
  const v = ctx.viewer;
  // Fremde und verborgene Figuren gelten für Spieler als nicht vorhanden.
  const reachable =
    v.role === 'gm' ||
    (t?.ownerPlayerId === v.playerId &&
      !t.hidden &&
      t.sceneId === ctx.rooms.sceneOfPlayer(ctx.advId, v.playerId));
  if (!t || !reachable) throw new ActionError('notFound', { what: 'token' });
  if (msg.type === 'torch.light') return light(ctx, t, msg.source);
  if (t.burn?.lit) commitBurn(ctx, t, { ...t.burn, lit: false }, 0);
}

function announce(ctx: ConditionCtx, t: Token, burn: TokenBurn | null, source: BurnSource): void {
  const name = t.name || '?';
  const n = burn ? burnMinutes(burn) : 0;
  ctx.post({
    kind: 'system',
    text: burn
      ? `${SOURCE_TEXT[source]} von ${name} brennt nur noch ${n} Min.`
      : `${SOURCE_TEXT[source]} von ${name} ist erloschen.`,
    i18n: burn
      ? { key: `logBurnWarn_${source}`, params: { name, n } }
      : { key: `logBurnOut_${source}`, params: { name } },
    roll: null,
    // Nur Lichter der Gruppe sind öffentlich; NSC-Lichter verrieten sonst Verborgenes.
    hidden: t.hidden || t.ownerPlayerId === null,
    about: t.id,
    who: { name: t.id },
    characterName: null,
    target: null,
  });
}

/** Zeit vergeht: alle brennenden Lichter dieser Uhr brennen ab. */
export function burnDown(ctx: ConditionCtx, clock: BurnClock, seconds: number): void {
  const rows = ctx.db
    .prepare('SELECT * FROM tokens WHERE adventure_id = ? AND burn IS NOT NULL')
    .all(ctx.advId) as Record<string, unknown>[];
  for (const t of rows.map(toToken)) {
    if (!t.burn) continue;
    const { burn, warn } = elapseBurn(t.burn, clock, seconds);
    if (burn === t.burn) continue;
    // Jede Figur nur bei neuer Minute verteilen; gespeichert wird immer.
    if (burn && burnMinutes(burn) === burnMinutes(t.burn)) writeBurn(ctx, t, burn, t.light);
    else commitBurn(ctx, t, burn, burn ? t.light : 0);
    if (!burn || warn) announce(ctx, t, burn, t.burn.source);
  }
}

/** Figur auf neuer Szene platziert: brennendes (sonst gelöschtes) Licht des Charakters geht mit. */
export function carryTorch(ctx: StoreCtx, characterId: string, toTokenId: string): void {
  const from = linkedTokens(ctx.db, ctx.advId, characterId)
    .filter((t) => t.id !== toTokenId && t.burn)
    .sort((a, b) => Number(b.burn!.lit) - Number(a.burn!.lit))[0];
  const to = getOne(ctx.db, 'tokens', toToken, toTokenId, ctx.advId);
  if (!from || !to) return;
  commitBurn(ctx, to, from.burn!, from.light);
  commitBurn(ctx, from, null, 0);
}

/** Echte Zeit läuft nur, wenn SL und mindestens ein Spieler da sind und nichts angehalten ist. */
export function sweepTorches(
  db: Db,
  rooms: Rooms,
  seconds: number,
  ctxFor: (advId: string) => ConditionCtx | null,
): void {
  const rows = db
    .prepare(
      `SELECT DISTINCT tokens.adventure_id AS id FROM tokens
       JOIN adventures ON adventures.id = tokens.adventure_id
       WHERE tokens.burn IS NOT NULL AND adventures.paused = 0`,
    )
    .all() as { id: string }[];
  for (const { id } of rows) {
    const online = rooms.online(id);
    if (!online.includes('gm') || online.length < 2) continue;
    const ctx = ctxFor(id);
    if (ctx) burnDown(ctx, 'real', seconds);
  }
}
