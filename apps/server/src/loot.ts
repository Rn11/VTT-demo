import {
  LOOT_MAX,
  PARTY_TARGET,
  lootIsEmpty,
  statsField,
  takePartyItem,
  type ClientMessage,
  type LootPile,
  type PartyItem,
  type Scene,
} from '@vtt/shared';
import type { SceneCtx } from './attempt';
import { newId } from './db';
import { checkDice } from './regions';
import { getOne, toScene } from './repo';
import { ActionError, checkQuickRolls, type NewMessage } from './actions';
import {
  commitParty,
  loadParty,
  memberSheet,
  partyLog,
  sheetCoins,
  stackItem,
  stashInParty,
  type PartyCtx,
  type Sheet,
} from './party';

/**
 * Beute auf der Karte (`scenes.loot`, shared/loot.ts): Die SL bearbeitet und gibt frei, Spieler
 * nehmen aus offener Beute ihrer Szene. Was Spieler sehen, regelt visibility.ts.
 */

export type LootMessage = Extract<ClientMessage, { type: `loot.${string}` }>;
type TakeMessage = Extract<LootMessage, { type: 'loot.take' }>;
type SaveMessage = Extract<LootMessage, { type: 'loot.save' }>;

const writeLoot = (ctx: SceneCtx, s: Scene, loot: LootPile[]): void => {
  ctx.db.prepare('UPDATE scenes SET loot = ? WHERE id = ?').run(JSON.stringify(loot), s.id);
};

/** Beute speichern und verteilen. */
export function saveLoot(ctx: SceneCtx, s: Scene, loot: LootPile[]): void {
  writeLoot(ctx, s, loot);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...s, loot });
}

export const swapPile = (loot: readonly LootPile[], pile: LootPile): LootPile[] =>
  loot.map((p) => (p.id === pile.id ? pile : p));

/** Würfe an Gegenständen müssen gültig sein, sonst nimmt der Bogen sie später nicht. */
export function checkStats(label: string, stats: PartyItem['stats']): void {
  for (const roll of [stats?.roll, stats?.secret?.real?.stats?.roll])
    if (roll) checkQuickRolls([{ label, expression: roll }]);
}

function savePile(ctx: PartyCtx, s: Scene, input: SaveMessage['pile']): void {
  const known = input.id ? s.loot.find((p) => p.id === input.id) : undefined;
  if (input.id && !known) throw new ActionError('notFound', { what: 'loot' });
  // Zwischendurch genommen: veralteter Inhalt würde Beute verdoppeln.
  if (known && input.rev !== known.rev) throw new ActionError('lootChanged');
  if (!known && s.loot.length >= LOOT_MAX) throw new ActionError('tooManyLoot');
  if (input.trap?.damage) checkDice(input.trap.damage);
  const seen = new Set<string>();
  const items = input.items.map((it): PartyItem => {
    const id = it.id && !seen.has(it.id) ? it.id : newId();
    seen.add(id);
    checkStats(it.name, it.stats);
    return { id, name: it.name, qty: it.qty, note: it.note, ...statsField(it.stats) };
  });
  const pile: LootPile = {
    ...input,
    items,
    id: known?.id ?? newId(),
    x: Math.round(input.x),
    y: Math.round(input.y),
    rev: (known?.rev ?? 0) + 1,
  };
  saveLoot(ctx, s, known ? swapPile(s.loot, pile) : [...s.loot, pile]);
}

/** Genommener Teil und Rest der Beute (nie mehr, als da ist). */
function split(pile: LootPile, what: TakeMessage['what']) {
  if (what.kind === 'all')
    return { coins: pile.coins, items: pile.items, rest: { ...pile, coins: 0, items: [] } };
  if (what.kind === 'coins') {
    const coins = Math.min(what.n, pile.coins);
    return { coins, items: [], rest: { ...pile, coins: pile.coins - coins } };
  }
  const it = pile.items.find((x) => x.id === what.id);
  if (!it) throw new ActionError('lootGone');
  const qty = Math.min(what.qty ?? it.qty, it.qty);
  return {
    coins: 0,
    items: [{ ...it, qty }],
    rest: { ...pile, items: takePartyItem(pile.items, it.id, qty) },
  };
}

/** Offene Beute; Spieler nur auf ihrer Szene, Verborgenes gilt für sie als nicht vorhanden. */
function openPile(ctx: PartyCtx, s: Scene | null, id: string): { scene: Scene; pile: LootPile } {
  const v = ctx.viewer;
  const pile = s?.loot.find((p) => p.id === id);
  const reachable =
    v.role === 'gm' ||
    (pile?.state !== 'hidden' && ctx.rooms.sceneOfPlayer(ctx.advId, v.playerId) === s?.id);
  if (!s || !pile || !reachable) throw new ActionError('notFound', { what: 'loot' });
  if (pile.state !== 'open') throw new ActionError('lootClosed');
  return { scene: s, pile };
}

function take(ctx: PartyCtx, s: Scene | null, msg: TakeMessage): void {
  const { scene, pile } = openPile(ctx, s, msg.id);
  const { coins, items, rest } = split(pile, msg.what);
  if (lootIsEmpty({ coins, items })) throw new ActionError('lootGone');
  const loot = swapPile(scene.loot, { ...rest, rev: pile.rev + 1 });
  const toParty = msg.to === PARTY_TARGET;
  let name = '';
  if (toParty) {
    const party = stashInParty(loadParty(ctx.db, ctx.advId), coins, items);
    commitParty(ctx, party, new Map(), () => writeLoot(ctx, scene, loot));
  } else {
    const c = memberSheet(ctx, msg.to);
    name = c.name;
    const paid: Sheet = coins > 0 ? sheetCoins(c, c, coins) : c;
    const sheet = items.reduce<Sheet>(
      (acc, it) => ({ ...acc, items: stackItem(acc.items, it) }),
      paid,
    );
    commitParty(ctx, null, new Map([[c.id, sheet]]), () => writeLoot(ctx, scene, loot));
  }
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...scene, loot });
  for (const m of takeLogs(name, pile.title, coins, items))
    ctx.post({ ...m, sceneId: scene.id, about: toParty ? null : msg.to });
}

/** Protokoll je Posten; ohne Namen ging es an die Gruppe. */
function takeLogs(name: string, title: string, coins: number, items: PartyItem[]): NewMessage[] {
  const from = title || 'Beute';
  const logs = items.map((it) => {
    const p = { name, item: it.name, qty: String(it.qty), from };
    return name
      ? partyLog(`${name} nimmt ${p.qty}× ${p.item} (${from}).`, 'logLootItem', p)
      : partyLog(`Ins Gruppeninventar: ${p.qty}× ${p.item} (${from}).`, 'logLootPartyItem', p);
  });
  if (coins <= 0) return logs;
  const p = { name, coins: String(coins), from };
  return [
    name
      ? partyLog(`${name} nimmt ${p.coins} Münzen (${from}).`, 'logLootCoins', p)
      : partyLog(`In die Gruppenkasse: ${p.coins} Münzen (${from}).`, 'logLootPartyCoins', p),
    ...logs,
  ];
}

export function handleLoot(ctx: PartyCtx, msg: LootMessage): void {
  const s = getOne(ctx.db, 'scenes', toScene, msg.sceneId, ctx.advId);
  if (msg.type === 'loot.take') return take(ctx, s, msg);
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  if (!s) throw new ActionError('notFound', { what: 'scene' });
  if (msg.type === 'loot.save') return savePile(ctx, s, msg.pile);
  const pile = s.loot.find((p) => p.id === msg.id);
  if (!pile) throw new ActionError('notFound', { what: 'loot' });
  if (msg.type === 'loot.remove')
    return saveLoot(
      ctx,
      s,
      s.loot.filter((p) => p.id !== msg.id),
    );
  saveLoot(
    ctx,
    s,
    swapPile(s.loot, {
      ...pile,
      x: Math.round(msg.x ?? pile.x),
      y: Math.round(msg.y ?? pile.y),
      state: msg.state ?? pile.state,
    }),
  );
}
