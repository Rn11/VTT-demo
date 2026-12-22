import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  newLootInput,
  type Character,
  type ClientMessage,
  type ItemOffer,
  type Message,
  type PartyStash,
  type Scene,
  type ServerMessage,
  type SheetItem,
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

const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const offersOf = (m: ServerMessage): ItemOffer[] | null => (m.type === 'offers' ? m.state : null);
const partyOf = (m: ServerMessage): PartyStash | null => (m.type === 'party' ? m.state : null);
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);

const item = (p: Partial<SheetItem>): SheetItem => ({
  kind: 'item',
  name: 'Seil',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...p,
});
const SWORD = item({
  name: 'Flammenschwert',
  note: 'brennt',
  roll: '1d8',
  weapon: 'str',
  damageType: 'fire',
  magic: { bonus: 1, attune: true },
  attuned: true,
});
const ROPE = item({ qty: 3 });

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const link = (name: string) => joinPlayer(srv.base, adv.inviteToken, name);
  const [alex, bea, cem] = [await link('Alex'), await link('Bea'), await link('Cem')];
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  const c = await Client.connect(srv.base, adv.id, cem);
  open.push(g, a, b, c);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const make = async (name: string, owner: string | null, items: SheetItem[] = []) => {
    const made = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    if (items.length)
      await g.act(
        { type: 'character.update', id: made.id, items },
        (m) => charOf(m)?.id === made.id && charOf(m)!.items.length === items.length,
      );
    return made.id;
  };
  const ada = await make('Ada', pid('Alex'), [SWORD, ROPE]);
  const bo = await make('Bo', pid('Bea'));
  const fails = async (cl: Client, msg: ClientMessage) => {
    const m = await cl.act(msg, (x) => x.type === 'error');
    return m.type === 'error' ? m.code : null;
  };
  const items = (id: string) =>
    g.messages
      .map(charOf)
      .filter((x) => x?.id === id)
      .at(-1)!.items;
  /** Ada bietet Bo etwas an; liefert das Angebot aus Beas Sicht. */
  const offer = async (index: number, name: string, qty = 1) => {
    const seen = b.next((m) => (offersOf(m)?.length ?? 0) > 0);
    a.send({ type: 'item.give', characterId: ada, index, name, qty, to: bo });
    return offersOf(await seen)![0]!;
  };
  return { gm, adv, g, a, b, c, bea, pid, make, ada, bo, fails, items, offer };
}

describe('Gegenstände weitergeben', () => {
  it('Angebot: bleibt beim Geber, wechselt beim Annehmen samt Werten', async () => {
    const { g, a, b, c, ada, bo, items, offer, bea, adv } = await setup();
    const o = await offer(0, SWORD.name);
    expect(items(ada)).toHaveLength(2);
    // Angebote überstehen neues Laden, Dritte und SL erfahren nichts davon.
    const again = await Client.connect(srv.base, adv.id, bea);
    open.push(again);
    expect(again.state.offers).toHaveLength(1);
    await c.settle(0);
    expect(c.messages.flatMap((m) => offersOf(m) ?? [])).toEqual([]);
    expect(g.messages.some((m) => offersOf(m))).toBe(false);

    const gone = a.next((m) => offersOf(m)?.length === 0);
    const log = g.next((m) => msgOf(m)?.i18n?.key === 'logItemGiven');
    b.send({ type: 'item.accept', id: o.id });
    await gone;
    expect(msgOf(await log)!.i18n!.params).toMatchObject({ from: 'Ada', name: 'Bo', qty: '1' });
    expect(items(ada).map((i) => i.name)).toEqual(['Seil']);
    const got = items(bo)[0]!;
    expect(got).toMatchObject({ roll: '1d8', weapon: 'str', magic: SWORD.magic, note: 'brennt' });
    expect(got.attuned).toBeUndefined();
  });

  it('Ablehnen und Zurückziehen lassen alles beim Alten', async () => {
    const { a, b, ada, bo, items, offer, fails } = await setup();
    const first = await offer(1, 'Seil', 2);
    expect(first.qty).toBe(2);
    // Geber darf nicht selbst annehmen.
    expect(await fails(a, { type: 'item.accept', id: first.id })).toBe('offerGone');
    await b.act({ type: 'item.decline', id: first.id }, (m) => offersOf(m)?.length === 0);
    const second = await offer(1, 'Seil');
    await a.act({ type: 'item.decline', id: second.id }, (m) => offersOf(m)?.length === 0);
    expect(await fails(b, { type: 'item.accept', id: second.id })).toBe('offerGone');
    expect(items(ada)).toHaveLength(2);
    expect(items(ada)[1]!.qty).toBe(3);
    expect(b.state.characters.find((x) => x.id === bo)?.items ?? []).toEqual([]);
  });

  it('verkauftes oder geändertes Angebotenes lässt sich nicht annehmen', async () => {
    const { a, b, ada, offer, fails } = await setup();
    const o = await offer(1, 'Seil', 3);
    await a.act(
      { type: 'character.update', id: ada, items: [SWORD, { ...ROPE, qty: 1 }] },
      (m) => charOf(m)?.items[1]?.qty === 1,
    );
    const cleared = b.next((m) => offersOf(m)?.length === 0);
    expect(await fails(b, { type: 'item.accept', id: o.id })).toBe('offerGone');
    await cleared;
  });

  it('Rechte: nur aus eigenem Bogen, nur an Spielercharaktere, Dritte nehmen nicht an', async () => {
    const { b, a, c, make, ada, bo, fails, offer } = await setup();
    const npc = await make('Wirt', null, [ROPE]);
    const give = { type: 'item.give', index: 1, name: 'Seil', qty: 1 } as const;
    expect(await fails(b, { ...give, characterId: ada, to: bo })).toBe('forbidden');
    expect(await fails(b, { ...give, characterId: npc, to: bo })).toBe('forbidden');
    expect(await fails(a, { ...give, characterId: ada, to: npc })).toBe('forbidden');
    expect(await fails(a, { ...give, characterId: ada, to: ada })).toBe('forbidden');
    expect(await fails(a, { ...give, characterId: ada, to: bo, qty: 4 })).toBe('itemGone');
    expect(await fails(a, { ...give, characterId: ada, to: bo, name: 'Fackel' })).toBe('itemGone');
    const o = await offer(1, 'Seil');
    expect(await fails(c, { type: 'item.accept', id: o.id })).toBe('offerGone');
    expect(await fails(c, { type: 'item.decline', id: o.id })).toBe('offerGone');
  });

  it('Gruppeninventar und Beute behalten die Werte', async () => {
    const { g, a, b, ada, bo, items } = await setup();
    const party = partyOf(
      await a.act(
        { type: 'item.give', characterId: ada, index: 0, name: SWORD.name, qty: 1, to: 'party' },
        (m) => partyOf(m)?.items.length === 1,
      ),
    )!;
    const stored = party.items[0]!;
    expect(stored.stats).toMatchObject({ weapon: 'str', roll: '1d8' });
    // Notiz ändern verliert die Werte nicht, und Spieler können keine unterschieben.
    const saved = partyOf(
      await b.act(
        { type: 'party.item.save', item: { ...stored, note: 'neu', stats: { roll: '99d99' } } },
        (m) => partyOf(m)?.items[0]?.note === 'neu',
      ),
    )!;
    expect(saved.items[0]!.stats).toEqual(stored.stats);
    await b.act(
      { type: 'party.item.give', id: stored.id, characterId: bo },
      (m) => partyOf(m)?.items.length === 0,
    );
    await g.settle(0);
    expect(items(bo)[0]).toMatchObject({ weapon: 'str', damageType: 'fire', magic: SWORD.magic });

    const sceneId = g.state.adventure.activeSceneId!;
    const pile = {
      ...newLootInput(10, 10),
      title: 'Truhe',
      state: 'open' as const,
      items: [{ name: 'Dolch', qty: 1, note: '', stats: { roll: '1d4', weapon: 'dex' as const } }],
    };
    const scene = (await g.act(
      { type: 'loot.save', sceneId, pile },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    )) as { item: Scene };
    const id = scene.item.loot.find((p) => p.title === 'Truhe')!.id;
    await b.act(
      { type: 'loot.take', sceneId, id, to: bo, what: { kind: 'all' } },
      (m) => charOf(m)?.items.at(-1)?.name === 'Dolch' && charOf(m)!.items.at(-1)!.weapon === 'dex',
    );
  });

  it('SL gibt direkt, auch von einem NSC, ohne dessen Namen zu nennen', async () => {
    const { g, b, make, bo, items } = await setup();
    const npc = await make('Verräter', null, [ROPE]);
    const log = b.next((m) => msgOf(m)?.i18n?.key === 'logRewardLoot');
    g.send({ type: 'item.give', characterId: npc, index: 0, name: 'Seil', qty: 2, to: bo });
    const entry = msgOf(await log)!;
    expect(JSON.stringify(entry)).not.toContain('Verräter');
    await g.settle(0);
    expect(items(bo)).toMatchObject([{ name: 'Seil', qty: 2 }]);
    expect(items(npc)).toMatchObject([{ qty: 1 }]);
  });

  it('abgegebene Rüstung zählt nicht mehr zur RK', async () => {
    const { g, a, ada } = await setup();
    const mail = item({
      name: 'Kettenhemd',
      armor: { category: 'heavy', base: 16 },
      equipped: true,
    });
    await g.act(
      { type: 'character.update', id: ada, items: [mail], values: { dex: 10 } },
      (m) => charOf(m)?.values['ac'] === 16,
    );
    await a.act(
      { type: 'item.give', characterId: ada, index: 0, name: mail.name, qty: 1, to: 'party' },
      (m) => charOf(m)?.id === ada && charOf(m)!.values['ac'] === 10,
    );
  });

  it('gelöschter Bogen räumt Angebote weg', async () => {
    const { g, b, ada, offer } = await setup();
    await offer(1, 'Seil');
    const cleared = b.next((m) => offersOf(m)?.length === 0);
    g.send({ type: 'character.delete', id: ada });
    await cleared;
  });
});
