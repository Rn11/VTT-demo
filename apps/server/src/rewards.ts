import {
  COIN_FIELD,
  XP_FIELD,
  addLoot,
  levelUpTo,
  sheetCount,
  splitEvenly,
  type Character,
  type ClientMessage,
} from '@vtt/shared';
import type { Db } from './db';
import { tx } from './db';
import { getOne, toCharacter } from './repo';
import type { Viewer } from './visibility';
import { ActionError, SHEET_MAX_CHARS, type NewMessage } from './actions';

/**
 * Belohnung nach dem Kampf (nur SL): EP und Münzen gleichmäßig teilen, Beute einzeln vergeben.
 * Nur Spielercharaktere: Ihre Bögen und das Protokoll sehen alle, NSC-Namen bleiben geheim.
 */

export type RewardMessage = Extract<ClientMessage, { type: `reward.${string}` }>;

export interface RewardCtx {
  db: Db;
  advId: string;
  viewer: Viewer;
  broadcastCharacter: (id: string) => void;
  post: (m: NewMessage) => void;
}

const COIN_ITEM = { de: 'Münzen', en: 'Coins' } as const;

const log = (text: string, key: string, params: Record<string, string>): NewMessage => ({
  kind: 'system',
  text,
  i18n: { key, params },
  roll: null,
  hidden: false,
  characterName: null,
  target: null,
});

function playerSheet(ctx: RewardCtx, id: string): Character {
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  if (!c) throw new ActionError('notFound', { what: 'character' });
  if (c.ownerPlayerId === null) throw new ActionError('rewardNotPlayer');
  return c;
}

type Sheet = Pick<Character, 'values' | 'items'>;

function grantCoins(c: Character, s: Sheet, coins: number, lang: 'de' | 'en'): Sheet {
  if (coins <= 0) return s;
  const field = COIN_FIELD[c.templateId];
  if (field) return { ...s, values: { ...s.values, [field]: sheetCount(s.values[field]) + coins } };
  return { ...s, items: addLoot(s.items, { name: COIN_ITEM[lang], qty: coins, note: '' }) };
}

function grantXp(c: Character, s: Sheet, xp: number): Sheet {
  const field = XP_FIELD[c.templateId];
  if (!field || xp <= 0) return s;
  return { ...s, values: { ...s.values, [field]: sheetCount(s.values[field]) + xp } };
}

export function handleReward(ctx: RewardCtx, msg: RewardMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  if (msg.xp === 0 && msg.coins === 0 && msg.items.length === 0)
    throw new ActionError('rewardEmpty');
  const lang = msg.lang ?? 'de';
  const recipients = [...new Set(msg.recipients)].map((id) => playerSheet(ctx, id));
  const byId = new Map(recipients.map((c) => [c.id, c]));
  for (const it of msg.items) if (!byId.has(it.to)) byId.set(it.to, playerSheet(ctx, it.to));

  // Alles erst berechnen, dann gemeinsam speichern: keine halbe Belohnung.
  const sheets = new Map<string, Sheet>([...byId].map(([id, c]) => [id, c]));
  const withXp = recipients.filter((c) => XP_FIELD[c.templateId]);
  // EP abgerundet für alle gleich (DMG); Münzen mit Rest an die ersten.
  const xpShares = withXp.map(() => Math.floor(msg.xp / withXp.length));
  withXp.forEach((c, i) => sheets.set(c.id, grantXp(c, sheets.get(c.id)!, xpShares[i]!)));
  const coinShares = splitEvenly(msg.coins, recipients.length);
  recipients.forEach((c, i) =>
    sheets.set(c.id, grantCoins(c, sheets.get(c.id)!, coinShares[i]!, lang)),
  );
  for (const it of msg.items) {
    const s = sheets.get(it.to)!;
    sheets.set(it.to, { ...s, items: addLoot(s.items, it) });
  }

  const rows = [...sheets].map(([id, s]) => ({
    id,
    data: JSON.stringify(s.values),
    items: JSON.stringify(s.items),
  }));
  if (rows.some((r) => r.data.length > SHEET_MAX_CHARS || r.items.length > SHEET_MAX_CHARS))
    throw new ActionError('sheetTooLarge');
  tx(ctx.db, () => {
    const stmt = ctx.db.prepare('UPDATE characters SET data = ?, items = ? WHERE id = ?');
    for (const r of rows) stmt.run(r.data, r.items, r.id);
  });
  for (const r of rows) ctx.broadcastCharacter(r.id);
  postLog(ctx, msg, recipients, withXp, xpShares, sheets, byId);
}

function postLog(
  ctx: RewardCtx,
  msg: RewardMessage,
  recipients: Character[],
  withXp: Character[],
  xpShares: number[],
  sheets: Map<string, Sheet>,
  byId: Map<string, Character>,
): void {
  const names = (list: Character[]) => list.map((c) => c.name).join(', ');
  if (msg.xp > 0 && withXp.length > 0) {
    const p = { names: names(withXp), xp: String(msg.xp), each: String(xpShares[0]) };
    ctx.post(log(`EP: ${p.xp} für ${p.names} (${p.each} je Kopf).`, 'logRewardXp', p));
  }
  if (msg.coins > 0) {
    const p = { names: names(recipients), coins: String(msg.coins) };
    ctx.post(log(`Münzen: ${p.coins} für ${p.names}.`, 'logRewardCoins', p));
  }
  for (const it of msg.items) {
    const p = { name: byId.get(it.to)?.name ?? '', item: it.name, qty: String(it.qty) };
    ctx.post(log(`${p.name} erhält ${p.qty}× ${p.item}.`, 'logRewardLoot', p));
  }
  for (const c of withXp) {
    const level = levelUpTo({ templateId: c.templateId, values: sheets.get(c.id)!.values });
    if (level === null || levelUpTo(c) === level) continue;
    const p = { name: c.name, level: String(level) };
    ctx.post(log(`${p.name} hat genug EP für Stufe ${p.level}.`, 'logLevelUp', p));
  }
}
