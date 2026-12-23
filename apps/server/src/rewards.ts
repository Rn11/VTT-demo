import {
  COIN_FIELD,
  PARTY_TARGET,
  XP_FIELD,
  addLoot,
  gainSanity,
  levelUpTo,
  sheetCount,
  splitEvenly,
  validSanityLoss,
  type Character,
  type ClientMessage,
  type Rng,
} from '@vtt/shared';
import type { Db } from './db';
import { commitParty, loadParty, partyLog as log, stashInParty } from './party';
import { checkStats } from './loot';
import type { Rooms } from './rooms';
import { getOne, toCharacter } from './repo';
import type { Viewer } from './visibility';
import { ActionError, type NewMessage } from './actions';

/**
 * Belohnung nach dem Kampf (nur SL): EP und Münzen gleichmäßig teilen, Beute einzeln vergeben,
 * Stabilität je Kopf würfeln (Cthulhu, Delta Green);
 * Münzen und Beute wahlweise in die Gruppenkasse.
 * Nur Spielercharaktere: Ihre Bögen und das Protokoll sehen alle, NSC-Namen bleiben geheim.
 */

export type RewardMessage = Extract<ClientMessage, { type: `reward.${string}` }>;

export interface RewardCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
  post: (m: NewMessage) => void;
  rng: Rng;
}

const COIN_ITEM = { de: 'Münzen', en: 'Coins' } as const;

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
  if (msg.xp === 0 && msg.coins === 0 && msg.items.length === 0 && !msg.sanity)
    throw new ActionError('rewardEmpty');
  if (msg.sanity && !validSanityLoss(msg.sanity)) throw new ActionError('rewardSanity');
  for (const it of msg.items) checkStats(it.name, it.stats);
  const lang = msg.lang ?? 'de';
  const recipients = [...new Set(msg.recipients)].map((id) => playerSheet(ctx, id));
  const byId = new Map(recipients.map((c) => [c.id, c]));
  const shared = msg.items.filter((it) => it.to === PARTY_TARGET);
  const single = msg.items.filter((it) => it.to !== PARTY_TARGET);
  for (const it of single) if (!byId.has(it.to)) byId.set(it.to, playerSheet(ctx, it.to));

  // Alles erst berechnen, dann gemeinsam speichern: keine halbe Belohnung.
  const sheets = new Map<string, Sheet>([...byId].map(([id, c]) => [id, c]));
  const withXp = recipients.filter((c) => XP_FIELD[c.templateId]);
  // EP abgerundet für alle gleich (DMG); Münzen mit Rest an die ersten.
  const xpShares = withXp.map(() => Math.floor(msg.xp / withXp.length));
  withXp.forEach((c, i) => sheets.set(c.id, grantXp(c, sheets.get(c.id)!, xpShares[i]!)));
  const coinShares = splitEvenly(msg.coinsToParty ? 0 : msg.coins, recipients.length);
  recipients.forEach((c, i) =>
    sheets.set(c.id, grantCoins(c, sheets.get(c.id)!, coinShares[i]!, lang)),
  );
  const sane = msg.sanity
    ? recipients.flatMap((c) => {
        const got = gainSanity({ ...c, ...sheets.get(c.id)! }, msg.sanity!, ctx.rng);
        return got ? [{ c, ...got }] : [];
      })
    : [];
  // Nur Stabilität, aber keiner der Bögen kennt sie: Das wäre still verpufft.
  if (!sane.length && msg.xp === 0 && msg.coins === 0 && msg.items.length === 0)
    throw new ActionError('rewardEmpty');
  for (const { c, values } of sane) sheets.set(c.id, { ...sheets.get(c.id)!, values });
  for (const it of single) {
    const s = sheets.get(it.to)!;
    sheets.set(it.to, { ...s, items: addLoot(s.items, it) });
  }

  const partyCoins = msg.coinsToParty ? msg.coins : 0;
  const party =
    partyCoins > 0 || shared.length > 0
      ? stashInParty(loadParty(ctx.db, ctx.advId), partyCoins, shared)
      : null;
  commitParty(ctx, party, sheets);
  postLog(ctx, msg, recipients, withXp, xpShares, sheets, byId);
  for (const { c, gain, sanAfter } of sane) {
    const p = { name: c.name, n: String(gain), san: String(sanAfter) };
    ctx.post(log(`Stabilität: +${p.n} für ${p.name}, jetzt ${p.san}.`, 'logRewardSanity', p));
  }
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
  if (msg.coins > 0 && msg.coinsToParty) {
    const p = { coins: String(msg.coins) };
    ctx.post(log(`Münzen für die Gruppenkasse: ${p.coins}.`, 'logRewardPartyCoins', p));
  } else if (msg.coins > 0) {
    const p = { names: names(recipients), coins: String(msg.coins) };
    ctx.post(log(`Münzen: ${p.coins} für ${p.names}.`, 'logRewardCoins', p));
  }
  for (const it of msg.items) {
    if (it.to === PARTY_TARGET) {
      const p = { item: it.name, qty: String(it.qty) };
      ctx.post(log(`Ins Gruppeninventar: ${p.qty}× ${p.item}.`, 'logRewardPartyLoot', p));
      continue;
    }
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
