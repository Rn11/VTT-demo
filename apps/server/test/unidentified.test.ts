import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  catalogItem,
  maskItem,
  newLootInput,
  type Character,
  type ClientMessage,
  type Message,
  type PartyStash,
  type Scene,
  type ServerMessage,
  type SheetItem,
  type Shop,
} from '@vtt/shared';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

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
const partyOf = (m: ServerMessage): PartyStash | null => (m.type === 'party' ? m.state : null);
const shopsOf = (m: ServerMessage): Shop[] | null => (m.type === 'shops' ? m.state : null);
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);

const WAND = catalogItem('Zauberstab der Feuerbälle')!;
const COVER = 'Glänzender Stab';
const HIDDEN = maskItem(WAND, { id: 's1', name: COVER, note: 'dunkles Holz' });
const { kind: _k, name: _n, note: _o, qty: _q, uses: _u, usesMax: _m, roll: _r, ...stats } = HIDDEN;
const GOODS = { name: COVER, note: 'dunkles Holz', stats };
const spell = (p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'ability',
  name: 'Identifizieren',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  level: 1,
  ...p,
});

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const make = async (name: string, owner: string | null, items: SheetItem[], values = {}) => {
    const made = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: made.id, items, values: { level: 1, ...values } },
      (m) => charOf(m)?.id === made.id && charOf(m)!.items.length === items.length,
    );
    return made.id;
  };
  const fails = async (cl: Client, msg: ClientMessage) => {
    const m = await cl.act(msg, (x) => x.type === 'error');
    return m.type === 'error' ? m.code : null;
  };
  const sheet = async (cl: Client, id: string) => {
    await cl.settle(0);
    return cl.messages
      .map(charOf)
      .filter((x) => x?.id === id)
      .at(-1)!;
  };
  /** Nichts, was Spieler je bekommen haben, nennt die Wahrheit. */
  const noLeak = async () => {
    for (const cl of [a, b]) {
      await cl.settle(0);
      const seen = JSON.stringify([cl.state, cl.messages]);
      expect(seen).not.toContain(WAND.name);
      expect(seen).not.toContain('"real"');
    }
  };
  return { gm, adv, alex, g, a, b, pid, make, fails, sheet, noLeak };
}

const at = (characterId: string, index = 0, name = COVER) =>
  ({ in: 'sheet', characterId, index, name }) as const;

describe('unerkannte Gegenstände', () => {
  it('bleiben auf dem ganzen Weg geheim: Beute, Bogen, Angebot, Gruppe, Laden, Protokoll', async () => {
    const { gm, adv, alex, g, a, b, pid, make, sheet, noLeak } = await setup();
    const ada = await make('Ada', pid('Alex'), [spell()]);
    const bo = await make('Bo', pid('Bea'), [spell()], { gold: 500 });
    const sceneId = g.state.adventure.activeSceneId!;
    const pile = {
      ...newLootInput(10, 10),
      title: 'Truhe',
      state: 'open' as const,
      items: [{ qty: 1, ...GOODS }],
    };
    const scene = (await g.act(
      { type: 'loot.save', sceneId, pile },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    )) as { item: Scene };
    const id = scene.item.loot.find((p) => p.title === 'Truhe')!.id;
    await a.act(
      { type: 'loot.take', sceneId, id, to: ada, what: { kind: 'all' } },
      (m) => charOf(m)?.items.at(-1)?.name === COVER,
    );
    expect((await sheet(a, ada)).items[1]!.secret).toEqual({ id: 's1' });
    expect((await sheet(g, ada)).items[1]!.secret!.real!.name).toBe(WAND.name);

    // Eigene Datei: nur der Deckname; die der SL trägt die Wahrheit.
    const file = async (who: Agent) =>
      JSON.stringify((await who.get(`/api/adventures/${adv.id}/characters/${ada}/export`)).json);
    const own = await file(alex);
    expect(own).toContain(COVER);
    expect(own).not.toContain(WAND.name);
    expect(own).not.toContain('secret');
    expect(await file(gm)).toContain(WAND.name);

    const offered = b.next((m) => m.type === 'offers' && m.state.length === 1);
    a.send({ type: 'item.give', characterId: ada, index: 1, name: COVER, qty: 1, to: bo });
    const offer = (await offered) as Extract<ServerMessage, { type: 'offers' }>;
    await b.act(
      { type: 'item.accept', id: offer.state[0]!.id },
      (m) => charOf(m)?.id === bo && charOf(m)!.items.length === 2,
    );
    const party = partyOf(
      await b.act(
        { type: 'item.give', characterId: bo, index: 1, name: COVER, qty: 1, to: 'party' },
        (m) => partyOf(m)?.items.length === 1,
      ),
    )!;
    // Umbenennen und Vermehren verhindert der Server.
    const saved = partyOf(
      await b.act(
        { type: 'party.item.save', item: { ...party.items[0]!, name: 'X', qty: 9, note: 'neu' } },
        (m) => partyOf(m)?.items[0]?.note === 'neu',
      ),
    )!;
    expect(saved.items[0]).toMatchObject({ name: COVER, qty: 1 });

    const ware = { ...GOODS, price: 10, stock: 1 };
    const shop = shopsOf(
      await g.act({ type: 'shop.create', name: 'Krämer', wares: [ware] }, (m) => !!shopsOf(m)),
    )![0]!;
    await b.act({ type: 'shop.set', id: shop.id, open: true }, (m) => m.type === 'error');
    const opened = b.next((m) => shopsOf(m)?.length === 1);
    g.send({ type: 'shop.set', id: shop.id, open: true });
    await opened;
    await b.act(
      { type: 'shop.buy', id: shop.id, wareId: shop.wares[0]!.id, qty: 1, to: bo, total: 10 },
      (m) => charOf(m)?.id === bo && charOf(m)!.items.length === 2,
    );
    const { items } = await sheet(b, bo);
    const { kind: _kind, name, qty: _qty, note, roll: _roll, ...rest } = items[1]!;
    const seenStats = { secret: rest.secret };
    await b.act(
      {
        type: 'shop.sell',
        id: shop.id,
        from: { characterId: bo, index: 1, name, note, stats: seenStats },
        qty: 1,
        total: 5,
      },
      (m) => charOf(m)?.id === bo && charOf(m)!.items.length === 1,
    );
    // Neu laden: auch der ganze Stand bleibt dicht.
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(JSON.stringify(again.state)).not.toContain(WAND.name);
    await noLeak();
  });

  it('SL verdeckt und erkennt; Spieler überschreiben die Wahrheit nicht', async () => {
    const { g, a, pid, make, fails, sheet, noLeak } = await setup();
    const ada = await make('Ada', pid('Alex'), [HIDDEN]);
    const mine = (await sheet(a, ada)).items;
    const forged = { ...mine[0]!, name: 'Krone', roll: '9d9', note: 'summt' };
    await a.act(
      { type: 'character.update', id: ada, items: [forged] },
      (m) => charOf(m)?.items[0]?.note === 'summt',
    );
    expect((await sheet(g, ada)).items[0]).toMatchObject({ name: COVER, roll: '' });
    await noLeak();

    expect(await fails(a, { type: 'item.identify', at: at(ada) })).toBe('forbidden');
    const cover = { name: 'Stecken', note: '' };
    expect(await fails(a, { type: 'item.mask', at: at(ada), ...cover })).toBe('forbidden');
    await g.act(
      { type: 'item.mask', at: at(ada), ...cover },
      (m) => charOf(m)?.items[0]?.name === 'Stecken',
    );
    const log = a.next((m) => msgOf(m)?.i18n?.key === 'logIdentified');
    await g.act(
      { type: 'item.identify', at: at(ada, 0, 'Stecken') },
      (m) => charOf(m)?.items[0]?.name === WAND.name,
    );
    expect(msgOf(await log)!.i18n!.params).toMatchObject({ cover: 'Stecken', item: WAND.name });
    const got = (await sheet(a, ada)).items[0]!;
    expect(got).toMatchObject({ uses: WAND.uses, roll: WAND.roll });
    expect(got.secret).toBeUndefined();
    expect(await fails(g, { type: 'item.identify', at: at(ada, 0, WAND.name) })).toBe(
      'notUnidentified',
    );
  });

  it('Zauber kostet einen Platz, Ritual nichts, ohne Zauber geht es nicht', async () => {
    const { a, b, pid, make, fails, sheet } = await setup();
    const slots = { slotMax1: 1, slot1: 1 };
    const ada = await make('Ada', pid('Alex'), [HIDDEN, HIDDEN, HIDDEN, spell()], slots);
    const bo = await make('Bo', pid('Bea'), [HIDDEN]);
    const by = (characterId: string, way: 'spell' | 'ritual' | 'rest') => ({ characterId, way });
    const identify = (index: number, who: string, way: 'spell' | 'ritual' | 'rest') =>
      ({ type: 'item.identify', at: at(ada, index), by: by(who, way) }) as const;
    expect(await fails(b, identify(0, bo, 'spell'))).toBe('noIdentifySpell');
    expect(await fails(b, identify(0, ada, 'spell'))).toBe('forbidden');
    await a.act(identify(0, ada, 'spell'), (m) => charOf(m)?.items[0]?.name === WAND.name);
    expect((await sheet(a, ada)).values['slot1']).toBe(0);
    expect(await fails(a, identify(1, ada, 'spell'))).toBe('noSpellSlot');
    expect((await sheet(a, ada)).items[1]!.name).toBe(COVER);
    await a.act(identify(1, ada, 'ritual'), (m) => charOf(m)?.items[1]?.name === WAND.name);
    // Veralteter Stand mit Kennung überschreibt das Erkannte nicht.
    const items = (await sheet(a, ada)).items.map((x, i) =>
      i === 0 ? { ...x, name: COVER, secret: { id: 'alt' } } : x,
    );
    expect(await fails(a, { type: 'character.update', id: ada, items })).toBe('itemGone');
    expect((await sheet(a, ada)).items[0]!.name).toBe(WAND.name);
    // Auch für andere am Tisch.
    await a.act(
      { type: 'item.identify', at: at(bo), by: by(ada, 'ritual') },
      (m) => charOf(m)?.id === bo && charOf(m)!.items[0]!.name === WAND.name,
    );
  });

  it('Nutzung von „Identifizieren“ je Tag wird abgebucht', async () => {
    const { a, pid, make, sheet } = await setup();
    const ada = await make('Ada', pid('Alex'), [HIDDEN, spell({ uses: 1, usesMax: 1 })]);
    const by = { characterId: ada, way: 'spell' as const };
    await a.act(
      { type: 'item.identify', at: { ...at(ada), secret: 's1' }, by },
      (m) => charOf(m)?.items[0]?.name === WAND.name,
    );
    expect((await sheet(a, ada)).items[1]!.uses).toBe(0);
  });

  it('kurze Rast: ein Gegenstand je Rast, Merker setzt nur der Server', async () => {
    const { a, pid, make, fails, sheet } = await setup();
    const ada = await make('Ada', pid('Alex'), [HIDDEN, HIDDEN]);
    const study = (index: number) =>
      ({
        type: 'item.identify',
        at: at(ada, index),
        by: { characterId: ada, way: 'rest' },
      }) as const;
    a.send({ type: 'character.update', id: ada, values: { studyReady: true } });
    expect(await fails(a, study(0))).toBe('noStudyRest');
    await a.act(
      { type: 'character.rest', id: ada, kind: 'short' },
      (m) => charOf(m)?.values['studyReady'] === true,
    );
    await a.act(study(0), (m) => charOf(m)?.items[0]?.name === WAND.name);
    expect((await sheet(a, ada)).values['studyReady']).toBeUndefined();
    expect(await fails(a, study(1))).toBe('noStudyRest');
  });

  it('NSC-Bögen und Läden: für Spieler nicht erreichbar und ohne Meldung', async () => {
    const { g, a, pid, make, fails, noLeak } = await setup();
    const ada = await make('Ada', pid('Alex'), [spell()]);
    const npc = await make('Wirt', null, [HIDDEN]);
    const by = { characterId: ada, way: 'ritual' as const };
    expect(await fails(a, { type: 'item.identify', at: at(npc), by })).toBe('notFound');
    await g.act({ type: 'item.identify', at: at(npc) }, (m) => !!msgOf(m)?.hidden);
    const shop = shopsOf(
      await g.act(
        { type: 'shop.create', name: 'Krämer', wares: [{ ...GOODS, price: 1, stock: 1 }] },
        (m) => !!shopsOf(m),
      ),
    )![0]!;
    const place = { in: 'shop', shopId: shop.id, itemId: shop.wares[0]!.id } as const;
    expect(await fails(a, { type: 'item.identify', at: place, by })).toBe('forbidden');
    await g.act(
      { type: 'item.identify', at: place },
      (m) => shopsOf(m)?.[0]?.wares[0]?.name === WAND.name,
    );
    await noLeak();
  });

  it('Gruppeninventar und Belohnung', async () => {
    const { g, a, pid, make, noLeak } = await setup();
    const ada = await make('Ada', pid('Alex'), [spell()]);
    const items = [{ to: 'party', qty: 1, ...GOODS }];
    const party = partyOf(
      await g.act(
        { type: 'reward.grant', recipients: [ada], xp: 0, coins: 0, items },
        (m) => partyOf(m)?.items.length === 1,
      ),
    )!;
    await noLeak();
    await a.act(
      {
        type: 'item.identify',
        at: { in: 'party', itemId: party.items[0]!.id },
        by: { characterId: ada, way: 'ritual' },
      },
      (m) => partyOf(m)?.items[0]?.name === WAND.name,
    );
  });
});
