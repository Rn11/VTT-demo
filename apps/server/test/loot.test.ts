import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  newLootInput,
  type Character,
  type ClientMessage,
  type LootInput,
  type LootPile,
  type Message,
  type PartyStash,
  type Scene,
  type ServerMessage,
} from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const sceneOf = (m: ServerMessage): Scene | null =>
  m.type === 'upsert' && m.kind === 'scene' ? (m.item as Scene) : null;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const partyOf = (m: ServerMessage): PartyStash | null => (m.type === 'party' ? m.state : null);
const latest = <T>(c: Client, pick: (m: ServerMessage) => T | null): T =>
  c.messages.map(pick).filter(Boolean).at(-1) as T;
const piles = (c: Client): LootPile[] => latest(c, sceneOf).loot;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = g.state.players.find((p) => p.name === 'Alex')!.id;
  const sceneId = g.state.adventure.activeSceneId!;
  const make = async (name: string, owner: string | null) =>
    charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
  const save = async (title: string, extra: Partial<LootInput> = {}) => {
    const pile = { ...newLootInput(10.4, 20.6), title, ...extra };
    const m = await g.act(
      { type: 'loot.save', sceneId, pile },
      (x) => !!sceneOf(x)?.loot.some((p) => p.title === title),
    );
    return sceneOf(m)!.loot.find((p) => p.title === title)!;
  };
  const fails = async (c: Client, msg: ClientMessage) => {
    const m = await c.act(msg, (x) => x.type === 'error');
    return m.type === 'error' ? m.code : null;
  };
  /** Nehmen und warten, bis beide alles haben. */
  const take = async (c: Client, id: string, to: string, what: object) => {
    const since = [g.messages.length, a.messages.length] as const;
    c.send({ type: 'loot.take', sceneId, id, to, what } as ClientMessage);
    await g.settle(since[0]);
    await a.settle(since[1]);
  };
  return { gm, adv, g, a, alexId, sceneId, make, save, fails, take };
}

const FULL: Partial<LootInput> = {
  coins: 40,
  items: [
    { name: 'Heiltrank', qty: 3, note: '2W4+2' },
    { name: 'Rubin', qty: 1, note: '' },
  ],
};

describe('Beute auf der Karte', () => {
  it('verborgen und verschlossen verraten nichts, offen zeigt den Inhalt', async () => {
    const { g, a, sceneId, save } = await setup();
    const pile = await save('Königstruhe', FULL);
    expect(pile).toMatchObject({ x: 10, y: 21, state: 'hidden' });
    await a.settle(0);
    expect(JSON.stringify(a.messages)).not.toContain('Königstruhe');

    let since = a.messages.length;
    g.send({ type: 'loot.set', sceneId, id: pile.id, state: 'closed' });
    await a.settle(since);
    expect(piles(a)[0]).toMatchObject({ title: 'Königstruhe', coins: 0, items: [] });
    expect(JSON.stringify(a.messages)).not.toContain('Rubin');

    since = a.messages.length;
    g.send({ type: 'loot.set', sceneId, id: pile.id, state: 'open' });
    await a.settle(since);
    expect(piles(a)[0]).toMatchObject({ coins: 40 });
    expect(piles(a)[0]!.items).toHaveLength(2);
  });

  it('Spieler nimmt in den eigenen Bogen und zur Gruppe; nichts verdoppelt sich', async () => {
    const { g, a, alexId, make, save, take } = await setup();
    const ada = await make('Ada', alexId);
    const pile = await save('Truhe', { ...FULL, state: 'open' });
    const [potion] = pile.items;

    await take(a, pile.id, ada.id, { kind: 'item', id: potion!.id, qty: 2 });
    expect(latest(a, charOf).items).toEqual([
      expect.objectContaining({ name: 'Heiltrank', qty: 2, note: '2W4+2' }),
    ]);
    expect(piles(a)[0]!.items[0]).toMatchObject({ name: 'Heiltrank', qty: 1 });
    expect(latest(a, msgOf).i18n).toMatchObject({
      key: 'logLootItem',
      params: { name: 'Ada', qty: '2', from: 'Truhe' },
    });

    // Mehr als da ist: nur der Rest.
    await take(a, pile.id, ada.id, { kind: 'coins', n: 15 });
    expect(latest(a, charOf).values).toMatchObject({ gold: 15 });
    await take(a, pile.id, 'party', { kind: 'all' });
    expect(latest(a, partyOf)).toMatchObject({
      coins: 25,
      items: [
        { name: 'Heiltrank', qty: 1 },
        { name: 'Rubin', qty: 1 },
      ],
    });
    expect(piles(g)[0]).toMatchObject({ coins: 0, items: [] });
  });

  it('nur offene Beute der eigenen Szene, nur eigene Bögen, Bearbeiten nur SL', async () => {
    const { g, a, alexId, sceneId, make, save, fails } = await setup();
    const ada = await make('Ada', alexId);
    const npc = await make('Spion', null);
    const all = { kind: 'all' as const };
    const hidden = await save('Versteck', FULL);
    const closed = await save('Schloss', { ...FULL, state: 'closed' });
    const free = await save('Sack', { ...FULL, state: 'open' });
    const takeMsg = (id: string, to: string, scene = sceneId): ClientMessage => ({
      type: 'loot.take',
      sceneId: scene,
      id,
      to,
      what: all,
    });
    expect(await fails(a, takeMsg(hidden.id, ada.id))).toBe('notFound');
    expect(await fails(a, takeMsg(closed.id, ada.id))).toBe('lootClosed');
    expect(await fails(a, takeMsg(free.id, npc.id))).toBe('forbidden');
    expect(await fails(a, { type: 'loot.save', sceneId, pile: newLootInput(0, 0) })).toBe(
      'forbidden',
    );
    expect(await fails(a, { type: 'loot.set', sceneId, id: hidden.id, state: 'open' })).toBe(
      'forbidden',
    );
    expect(await fails(a, { type: 'loot.remove', sceneId, id: free.id })).toBe('forbidden');

    // Andere Szene: unerreichbar, obwohl dort offen.
    const other = sceneOf(
      await g.act({ type: 'scene.create', name: 'Keller' }, (m) => sceneOf(m)?.name === 'Keller'),
    )!;
    await g.act({ type: 'scene.activate', id: other.id }, (m) => m.type === 'upsert');
    expect(await fails(a, takeMsg(free.id, ada.id))).toBe('notFound');
  });

  it('veraltete Bearbeitung der SL holt Genommenes nicht zurück, Verschieben schon möglich', async () => {
    const { g, a, sceneId, save, take, fails } = await setup();
    const pile = await save('Truhe', { ...FULL, state: 'open' });
    await take(a, pile.id, 'party', { kind: 'coins', n: 10 });
    expect(await fails(g, { type: 'loot.save', sceneId, pile })).toBe('lootChanged');
    const moved = await g.act(
      { type: 'loot.set', sceneId, id: pile.id, x: 50.6, y: 60 },
      (m) => sceneOf(m)?.loot[0]?.x === 51,
    );
    expect(sceneOf(moved)!.loot[0]).toMatchObject({ coins: 30, y: 60, state: 'open' });
    // Rückgängig lässt Beute in Ruhe.
    await g.act({ type: 'scene.update', id: sceneId, darkness: 0.5 }, (m) => !!sceneOf(m));
    await take(a, pile.id, 'party', { kind: 'coins', n: 30 });
    const since = g.messages.length;
    g.send({ type: 'history.undo' });
    await g.settle(since);
    expect(piles(g)[0]!.coins).toBe(0);
  });

  it('Export/Import übernimmt Beute mit neuen IDs', async () => {
    const { gm, adv, save } = await setup();
    const pile = await save('Truhe', { ...FULL, state: 'closed' });
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(await exp.raw.arrayBuffer())], { type: 'application/zip' }),
      'x.zip',
    );
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    const [copy, ...rest] = g2.state.scenes.flatMap((s) => s.loot);
    expect(rest).toEqual([]);
    expect(copy).toMatchObject({ title: 'Truhe', state: 'closed', coins: 40 });
    expect(copy!.items.map((i) => i.name)).toEqual(['Heiltrank', 'Rubin']);
    expect(copy!.id).not.toBe(pile.id);
  });

  it('Kampfbeute und Münzen gehen wahlweise an die Gruppe', async () => {
    const { g, a, alexId, make } = await setup();
    const ada = await make('Ada', alexId);
    g.send({
      type: 'reward.grant',
      recipients: [ada.id],
      xp: 100,
      coins: 30,
      coinsToParty: true,
      items: [
        { to: 'party', name: 'Seil', qty: 1, note: '' },
        { to: ada.id, name: 'Ring', qty: 1, note: '' },
      ],
    });
    await a.settle(a.messages.length);
    expect(latest(a, partyOf)).toMatchObject({ coins: 30, items: [{ name: 'Seil', qty: 1 }] });
    const sheet = latest(a, charOf);
    expect(sheet.values).toMatchObject({ xp: 100 });
    expect(Number(sheet.values['gold'] ?? 0)).toBe(0);
    expect(sheet.items.map((i) => i.name)).toEqual(['Ring']);
  });
});
