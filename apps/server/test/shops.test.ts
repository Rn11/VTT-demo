import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type Character,
  type ClientMessage,
  type Message,
  type PartyStash,
  type ServerMessage,
  type Shop,
  type WareInput,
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
const shopsOf = (m: ServerMessage): Shop[] | null => (m.type === 'shops' ? m.state : null);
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
const WAND = { roll: '1d4+1', uses: 7, usesMax: 7 };
const ware = (p: Partial<WareInput>): WareInput => ({
  name: 'Langschwert',
  note: 'scharf',
  price: 15,
  stock: 2,
  stats: { roll: '1d8', weapon: 'str' },
  ...p,
});

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const link = (name: string) => joinPlayer(srv.base, adv.inviteToken, name);
  const [alex, bea] = [await link('Alex'), await link('Bea')];
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const make = async (name: string, owner: string, items: SheetItem[], gold: number) => {
    const made = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: made.id, items, values: { gold } },
      (m) => charOf(m)?.id === made.id && Number(charOf(m)!.values['gold']) === gold,
    );
    return made.id;
  };
  const ada = await make('Ada', pid('Alex'), [item({ qty: 3 })], 40);
  const bo = await make('Bo', pid('Bea'), [], 0);
  const fails = async (cl: Client, msg: ClientMessage) => {
    const m = await cl.act(msg, (x) => x.type === 'error');
    return m.type === 'error' ? m.code : null;
  };
  const sheet = (id: string) =>
    g.messages
      .map(charOf)
      .filter((x) => x?.id === id)
      .at(-1)!;
  /** Laden anlegen; auf Wunsch gleich öffnen. */
  const shop = async (wares: WareInput[], opened = true) => {
    const made = shopsOf(
      await g.act({ type: 'shop.create', name: 'Schmiede', wares }, (m) => !!shopsOf(m)),
    )!.at(-1)!;
    if (opened)
      await g.act({ type: 'shop.set', id: made.id, open: true }, (m) =>
        Boolean(shopsOf(m)?.find((s) => s.id === made.id)?.open),
      );
    return made;
  };
  const now = (id: string) =>
    g.messages
      .flatMap((m) => shopsOf(m) ?? [])
      .filter((s) => s.id === id)
      .at(-1)!;
  /** Handeln und auf Bogen/Laden bei der SL warten. */
  const trade = async (cl: Client, msg: ClientMessage) => {
    const done = g.next((m) => msgOf(m)?.i18n?.key.startsWith('logShop') === true);
    cl.send(msg);
    return msgOf(await done)!;
  };
  return { gm, adv, g, a, b, alex, ada, bo, fails, sheet, shop, now, trade };
}

describe('Händler', () => {
  it('geschlossene Läden bleiben SL-Wissen, auch nach neuem Laden und beim Schließen', async () => {
    const { g, a, b, alex, adv, ada, shop, fails } = await setup();
    const made = await shop([ware({})], false);
    await a.settle(0);
    expect(a.messages.flatMap((m) => shopsOf(m) ?? [])).toEqual([]);
    const buy = {
      type: 'shop.buy',
      wareId: made.wares[0]!.id,
      qty: 1,
      to: ada,
      total: 15,
    } as const;
    expect(await fails(a, { ...buy, id: made.id })).toBe('shopClosed');
    expect(await fails(a, { ...buy, id: 'gibtsnicht' })).toBe('shopClosed');

    const seen = b.next((m) => shopsOf(m)?.length === 1);
    const log = b.next((m) => msgOf(m)?.i18n?.key === 'logShopOpen');
    g.send({ type: 'shop.set', id: made.id, open: true });
    expect(shopsOf(await seen)![0]!.wares).toHaveLength(1);
    expect(msgOf(await log)!.text).toContain('Schmiede');
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.shops).toHaveLength(1);

    const gone = b.next((m) => shopsOf(m)?.length === 0);
    g.send({ type: 'shop.set', id: made.id, open: false });
    await gone;
    const later = await Client.connect(srv.base, adv.id, alex);
    open.push(later);
    expect(later.state.shops).toEqual([]);
  });

  it('Kauf bucht Münzen, Bestand und Werte; Aufschlag zählt', async () => {
    const { g, a, ada, shop, sheet, now, trade } = await setup();
    const made = await shop([ware({})]);
    await g.act({ type: 'shop.set', id: made.id, buyPct: 120 }, (m) => !!shopsOf(m));
    const log = await trade(a, {
      type: 'shop.buy',
      id: made.id,
      wareId: made.wares[0]!.id,
      qty: 2,
      to: ada,
      total: 36,
    });
    expect(log.i18n!.params).toMatchObject({ name: 'Ada', qty: '2', coins: '36' });
    expect(sheet(ada).values['gold']).toBe(4);
    expect(sheet(ada).items.at(-1)).toMatchObject({ name: 'Langschwert', qty: 2, weapon: 'str' });
    expect(now(made.id).wares[0]!.stock).toBe(0);
  });

  it('lehnt ab: ausverkauft, zu teuer, alter Preis, ohne Preis, fremder Bogen', async () => {
    const { g, a, ada, bo, shop, sheet, now, fails } = await setup();
    const made = await shop([ware({}), ware({ name: 'Krone', price: null }), ware({ price: 41 })]);
    const [sword, crown, dear] = made.wares.map((w) => w.id) as [string, string, string];
    const buy = (wareId: string, qty: number, total: number, to = ada) =>
      fails(a, { type: 'shop.buy', id: made.id, wareId, qty, to, total });
    expect(await buy(sword, 3, 45)).toBe('shopSoldOut');
    expect(await buy(crown, 1, 0)).toBe('shopNoPrice');
    expect(await buy(dear, 1, 41)).toBe('partyCoinsShort');
    expect(await buy(sword, 1, 15, bo)).toBe('forbidden');
    expect(await buy(sword, 1, 15, 'party')).toBe('partyCoinsShort');
    await g.act(
      { type: 'shop.ware.set', id: made.id, wareId: sword, price: 20 },
      (m) => !!shopsOf(m),
    );
    expect(await buy(sword, 1, 15)).toBe('shopPriceChanged');
    expect(now(made.id).wares.map((w) => w.stock)).toEqual([2, 2, 2]);
    expect(sheet(ada).values['gold']).toBe(40);
  });

  it('Verkauf zahlt aus und füllt den Bestand; SRD-Preis hilft bei Unbekanntem', async () => {
    const { a, ada, shop, sheet, now, trade, fails } = await setup();
    const made = await shop([
      ware({ name: 'Seil', note: '', price: 4, stock: 0, stats: undefined }),
    ]);
    const sell = (name: string, index: number, qty: number, total: number, note = '') =>
      ({
        type: 'shop.sell',
        id: made.id,
        from: { characterId: ada, index, name, note, stats: {} },
        qty,
        total,
      }) as const;
    expect(await fails(a, sell('Seil', 0, 4, 8))).toBe('itemGone');
    expect(await fails(a, sell('Schild', 0, 1, 2))).toBe('itemGone');
    // Gleicher Name, andere Notiz: nicht das, was der Spieler vor sich sah.
    expect(await fails(a, sell('Seil', 0, 1, 2, 'aus Elfenhaar'))).toBe('itemGone');
    expect(await fails(a, sell('Seil', 0, 1, 99))).toBe('shopPriceChanged');
    await trade(a, sell('Seil', 0, 3, 6));
    expect(sheet(ada).values['gold']).toBe(46);
    expect(sheet(ada).items).toEqual([]);
    expect(now(made.id).wares).toMatchObject([{ name: 'Seil', stock: 3 }]);

    await a.act(
      {
        type: 'character.update',
        id: ada,
        items: [item({ name: 'Schild' }), item({ name: 'Ei' })],
      },
      (m) => charOf(m)?.items.length === 2,
    );
    expect(await fails(a, sell('Ei', 1, 1, 0))).toBe('shopNoPrice');
    await trade(a, sell('Schild', 0, 1, 5));
    expect(now(made.id).wares[1]).toMatchObject({ name: 'Schild', price: 10, stock: 1 });
  });

  it('Gruppe kauft aus der Kasse und verkauft aus dem Gruppeninventar', async () => {
    const { g, a, shop, trade } = await setup();
    const made = await shop([ware({ stock: null })]);
    await g.act({ type: 'party.coins', delta: 30 }, (m) => partyOf(m)?.coins === 30);
    const stash = () => g.messages.map(partyOf).filter(Boolean).at(-1)!;
    const wareId = made.wares[0]!.id;
    await trade(a, { type: 'shop.buy', id: made.id, wareId, qty: 2, to: 'party', total: 30 });
    expect(stash()).toMatchObject({
      coins: 0,
      items: [{ name: 'Langschwert', qty: 2, stats: { weapon: 'str' } }],
    });
    const partyItemId = stash().items[0]!.id;
    await trade(a, { type: 'shop.sell', id: made.id, from: { partyItemId }, qty: 1, total: 7 });
    expect(stash()).toMatchObject({ coins: 7, items: [{ qty: 1 }] });
  });

  it('Gegenstände mit Ladungen kommen einzeln an', async () => {
    const { a, ada, shop, sheet, trade, fails } = await setup();
    const made = await shop([ware({ name: 'Stab', price: 1, stock: null, stats: WAND })]);
    const buy = { type: 'shop.buy', id: made.id, wareId: made.wares[0]!.id, to: ada } as const;
    expect(await fails(a, { ...buy, qty: 21, total: 21 })).toBe('invalidInput');
    await trade(a, { ...buy, qty: 2, total: 2 });
    expect(sheet(ada).items.slice(1)).toMatchObject([
      { name: 'Stab', qty: 1, uses: 7 },
      { name: 'Stab', qty: 1, uses: 7 },
    ]);
  });

  it('Anlegen, Bestücken und Löschen nur SL; ungültige Würfe abgelehnt', async () => {
    const { g, a, shop, now, fails } = await setup();
    const made = await shop([ware({})]);
    const wareId = made.wares[0]!.id;
    const edits: ClientMessage[] = [
      { type: 'shop.create', name: 'Mein Laden', wares: [] },
      { type: 'shop.set', id: made.id, buyPct: 0 },
      { type: 'shop.remove', id: made.id },
      { type: 'shop.ware.add', id: made.id, wares: [ware({})] },
      { type: 'shop.ware.set', id: made.id, wareId, price: 0 },
      { type: 'shop.ware.remove', id: made.id, wareId },
    ];
    for (const msg of edits) expect(await fails(a, msg)).toBe('forbidden');
    const bad = ware({ stats: { roll: 'quatsch' } });
    await fails(g, { type: 'shop.ware.add', id: made.id, wares: [bad] });
    expect(now(made.id).wares).toHaveLength(1);
    await g.act({ type: 'shop.ware.set', id: made.id, wareId, stock: null }, (m) => !!shopsOf(m));
    expect(now(made.id).wares[0]).toMatchObject({ price: 15, stock: null });
    await g.act({ type: 'shop.ware.remove', id: made.id, wareId }, (m) => !!shopsOf(m));
    expect(now(made.id).wares).toEqual([]);
    await g.act({ type: 'shop.remove', id: made.id }, (m) => shopsOf(m)?.length === 0);
  });

  it('Export/Import übernimmt Läden, aber geschlossen', async () => {
    const { gm, adv, shop } = await setup();
    await shop([ware({})]);
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    const zip = new Uint8Array(await exp.raw.arrayBuffer());
    form.append('file', new Blob([zip], { type: 'application/zip' }), 'x.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    expect(g2.state.shops).toMatchObject([
      { name: 'Schmiede', open: false, wares: [{ name: 'Langschwert', price: 15, stock: 2 }] },
    ]);
  });
});
