import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  HOUR,
  MINUTE,
  type ClientMessage,
  type Crawl,
  type Scene,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { adventureJson, exportAdventure, importAdventure } from '../src/exporter';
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
const tokenOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const crawlOf = (m: ServerMessage): Crawl | null => (m.type === 'crawl' ? m.state : null);
const START = 8 * HOUR;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, false);
  const agent = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (who: typeof gm) => {
    const c = await Client.connect(srv.base, adv.id, who);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const scene = sceneOf(
    await g.act({ type: 'scene.create', name: 'Gruft' }, (m) => sceneOf(m)?.name === 'Gruft'),
  )!;
  await g.act({ type: 'scene.activate', id: scene.id }, (m) => m.type === 'upsert');
  const a = await connect(agent);
  const alexId = a.state.players.find((p) => p.name === 'Alex')!.id;
  const token = async (name: string, over: { ownerPlayerId?: string; hidden?: boolean } = {}) =>
    tokenOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...over,
        },
        (m) => tokenOf(m)?.name === name,
      ),
    )!.id;
  const alrik = await token('Alrik', { ownerPlayerId: alexId });
  const bela = await token('Bela');
  const seconds = () => adventureJson(srv.db, adv.id)!.adventure.time!.seconds;
  const crawl = (msg: ClientMessage, pred: (c: Crawl) => boolean = () => true) =>
    g.act(msg, (m) => m.type === 'crawl' && !!m.state && pred(m.state)).then((m) => crawlOf(m)!);
  const refused = async (c: Client, msg: ClientMessage) => {
    const m = await c.act(msg, (x) => x.type === 'error');
    return (m as { code?: string }).code;
  };
  const table = async (rows: string[]) => {
    const m = await g.act(
      { type: 'table.create', name: 'Gruft', rows },
      (x) => x.type === 'upsert' && x.kind === 'rollTable',
    );
    return (m as unknown as { item: { id: string } }).item.id;
  };
  return {
    gm,
    alexId,
    connect,
    g,
    a,
    adv,
    sceneId: scene.id,
    token,
    alrik,
    bela,
    seconds,
    crawl,
    refused,
    table,
  };
}

describe('Erkundungsrunden', () => {
  it('jeder kommt einmal dran, danach rückt die Uhr vor; Spieler beenden nur den eigenen Zug', async () => {
    const { g, a, alrik, bela, seconds, crawl, refused } = await setup();
    const seen = a.next((m) => m.type === 'crawl');
    expect((await crawl({ type: 'crawl.set', ids: [alrik, bela] })).currentId).toBe(alrik);
    expect(crawlOf(await seen)?.members.map((m) => m.name)).toEqual(['Alrik', 'Bela']);

    await a.act(
      { type: 'crawl.next', round: 1, from: alrik },
      (m) => crawlOf(m)?.currentId === bela,
    );
    expect(await refused(a, { type: 'crawl.next', round: 1, from: bela })).toBe('forbidden');
    expect(await refused(a, { type: 'crawl.stop' })).toBe('forbidden');
    expect(seconds()).toBe(START);

    // Veralteter Klick überspringt niemanden.
    const since = g.messages.length;
    g.send({ type: 'crawl.next', round: 1, from: alrik });
    expect((await g.settle(since)).some((m) => m.type === 'crawl')).toBe(false);

    const next = await crawl({ type: 'crawl.next', round: 1, from: bela }, (c) => c.round === 2);
    expect(next.currentId).toBe(alrik);
    await g.settle(g.messages.length);
    expect(seconds()).toBe(START + 10 * MINUTE);
  });

  it('Doppelklick mit nur einer Figur beendet nur eine Runde; Bogenbesitz reicht zum Beenden', async () => {
    const { g, a, alexId, bela, crawl, seconds } = await setup();
    const made = await g.act(
      { type: 'character.create', templateId: 'free', name: 'Bela', ownerPlayerId: alexId },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const characterId = (made as unknown as { item: { id: string } }).item.id;
    await g.act({ type: 'token.update', id: bela, characterId }, (m) => tokenOf(m)?.id === bela);
    const begun = a.next((m) => m.type === 'crawl');
    await crawl({ type: 'crawl.set', ids: [bela] });
    await begun;
    const since = a.messages.length;
    a.send({ type: 'crawl.next', round: 1, from: bela });
    a.send({ type: 'crawl.next', round: 1, from: bela });
    const got = await a.settle(since);
    expect(got.flatMap((m) => crawlOf(m)?.round ?? [])).toEqual([2]);
    expect(seconds()).toBe(START + 10 * MINUTE);
  });

  it('Begegnung: Vorschlag und Probe gehen nur an die SL, auch wenn ein Spieler die Runde beendet', async () => {
    const { g, a, sceneId, alrik, crawl, table } = await setup();
    const tableId = await table(['Ghule']);
    await g.act(
      { type: 'crawl.update', sceneId, tableId, chance: 100, minutes: 20 },
      (m) => sceneOf(m)?.crawl?.tableId === tableId,
    );
    await crawl({ type: 'crawl.set', ids: [alrik] });
    const since = a.messages.length;
    const result = g.next((m) => m.type === 'tableResult');
    a.send({ type: 'crawl.next', round: 1, from: alrik });
    expect(await result).toMatchObject({ text: 'Ghule', hidden: true });
    const got = JSON.stringify(await a.settle(since));
    expect(got).toContain('"round":2');
    expect(got).not.toMatch(/Ghule|tableResult|Begegnungsprobe|logCrawl|tableId/);
    expect(JSON.stringify(g.messages)).toContain('logCrawlMet');
  });

  it('Zurück über den Rundenwechsel stellt auch die Uhr zurück', async () => {
    const { g, alrik, bela, seconds, crawl, refused } = await setup();
    await crawl({ type: 'crawl.set', ids: [alrik, bela] });
    expect(await refused(g, { type: 'crawl.back' })).toBe('crawlNoBack');
    await crawl({ type: 'crawl.next', round: 1, from: alrik });
    await crawl({ type: 'crawl.next', round: 1, from: bela });
    await g.settle(g.messages.length);
    const back = await crawl({ type: 'crawl.back' }, (c) => c.round === 1);
    expect(back.currentId).toBe(bela);
    expect(seconds()).toBe(START);
  });

  it('verborgene Figuren fehlen bei Spielern, gelöschte bei allen', async () => {
    const { g, a, token, alrik, bela, crawl } = await setup();
    const spy = await token('Spion', { hidden: true });
    const seen = a.next((m) => m.type === 'crawl');
    await crawl({ type: 'crawl.set', ids: [spy, alrik, bela] });
    const state = crawlOf(await seen)!;
    expect(state.currentId).toBeNull();
    expect(JSON.stringify(state)).not.toContain(spy);
    const shown = a.next((m) => crawlOf(m)?.members[0]?.name === 'Spion');
    g.send({ type: 'token.update', id: spy, hidden: false });
    await shown;
    await crawl({ type: 'token.delete', id: spy }, (c) => c.currentId === alrik);
  });

  it('ruht im Kampf und läuft danach an derselben Stelle weiter', async () => {
    const { g, alrik, bela, crawl, refused } = await setup();
    await crawl({ type: 'crawl.set', ids: [alrik, bela] });
    await crawl({ type: 'crawl.next', round: 1, from: alrik });
    const entries = [{ name: 'Alrik', tokenId: alrik, characterId: null, hidden: false }];
    await g.act({ type: 'combat.add', entries }, (m) => m.type === 'combat');
    await g.act({ type: 'combat.start' }, (m) => m.type === 'combat');
    expect(await refused(g, { type: 'crawl.next', round: 1, from: bela })).toBe('crawlInCombat');
    await g.act({ type: 'combat.end' }, (m) => m.type === 'combat');
    expect((await crawl({ type: 'crawl.next', round: 1, from: bela })).round).toBe(2);
  });

  it('würfelt die Zugfolge aus', async () => {
    const { g, gm, connect, alrik, bela, crawl } = await setup();
    await crawl({ type: 'crawl.set', ids: [alrik, bela] });
    const since = g.messages.length;
    g.send({ type: 'crawl.roll' });
    const totals = (await g.settle(since)).flatMap((m) =>
      m.type === 'message' && m.item.roll
        ? [{ name: m.item.characterName, n: m.item.roll.total }]
        : [],
    );
    expect(totals).toHaveLength(2);
    const c = await connect(gm);
    const best = [...totals].sort((x, y) => y.n - x.n).map((x) => x.name);
    expect(c.state.crawl!.members.map((m) => m.name)).toEqual(best);
  });

  it('Einstellungen überstehen Export und Import samt Tabelle', async () => {
    const { g, sceneId, adv, table } = await setup();
    const tableId = await table(['Ghule']);
    await g.act({ type: 'crawl.update', sceneId, tableId, every: 3 }, (m) => !!sceneOf(m)?.crawl);
    const { zip } = exportAdventure(srv.db, srv.dataDir, adv.id)!;
    const gmId = (srv.db.prepare('SELECT gm_id FROM adventures').get() as { gm_id: string }).gm_id;
    const copy = await importAdventure(srv.db, srv.dataDir, gmId, zip, 'einladung-kopie');
    const json = adventureJson(srv.db, copy)!;
    expect(json.scenes[0]!.crawl).toEqual({
      minutes: 10,
      tableId: json.rollTables[0]!.id,
      chance: 17,
      every: 3,
    });
    expect(json.rollTables[0]!.id).not.toBe(tableId);
  });
});
