import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  HOUR,
  cellCenter,
  cellSpec,
  isRevealed,
  type ClientMessage,
  type Scene,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { adventureJson, importAdventure, exportAdventure } from '../src/exporter';
import { fogMaskSvg } from '../src/fogmap';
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
const START = 8 * HOUR;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, false);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (who: typeof gm) => {
    const c = await Client.connect(srv.base, adv.id, who);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const a = await connect(alex);
  const created = sceneOf(
    await g.act({ type: 'scene.create', name: 'Mark' }, (m) => sceneOf(m)?.name === 'Mark'),
  )!;
  await g.act({ type: 'scene.activate', id: created.id }, (m) => m.type === 'upsert');
  const sceneId = created.id;
  const scene = sceneOf(
    await g.act(
      {
        type: 'scene.update',
        id: sceneId,
        gridType: 'hex',
        gridSize: 100,
        gridDistance: 9,
        gridUnit: 'km',
      },
      (m) => sceneOf(m)?.gridUnit === 'km',
    ),
  )!;
  const spec = cellSpec(scene);
  const at = (x: number, y = 1) => cellCenter({ a: x, b: y }, spec);
  const token = async (name: string, p: { x: number; y: number }) =>
    tokenOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x: Math.round(p.x),
          y: Math.round(p.y),
          size: 1,
          hidden: false,
          ownerPlayerId: null,
        },
        (m) => tokenOf(m)?.name === name,
      ),
    )!;
  const stored = () => adventureJson(srv.db, adv.id)!;
  const now = () => ({
    scene: stored().scenes[0] as unknown as Scene,
    seconds: stored().adventure.time!.seconds,
    token: (id: string) => stored().tokens.find((t) => t.id === id)!,
  });
  const table = async (name: string, rows: string[]) => {
    const m = await g.act(
      { type: 'table.create', name, rows },
      (x) => x.type === 'upsert' && x.kind === 'rollTable',
    );
    return (m as unknown as { item: { id: string } }).item.id;
  };
  return { g, a, gm, alex, adv, connect, sceneId, at, token, now, table };
}

describe('Reisen auf der Überlandkarte', () => {
  it('versetzt die Gruppe, stellt die Uhr vor und deckt die Felder am Weg auf', async () => {
    const { g, sceneId, at, token, now } = await setup();
    await g.act(
      { type: 'fog.update', sceneId, enabled: true },
      (m) => sceneOf(m)?.fog.enabled === true,
    );
    await g.act(
      { type: 'travel.paint', sceneId, terrain: 'forest', at: [2, 1] },
      (m) => sceneOf(m)?.travel?.cells['2,1'] === 'forest',
    );
    await g.act(
      { type: 'travel.update', sceneId, sight: 0 },
      (m) => sceneOf(m)?.travel?.sight === 0,
    );
    const lead = await token('Alrik', at(1));
    const mate = await token('Bela', { x: at(1).x + 20, y: at(1).y });
    await g.act(
      { type: 'travel.go', sceneId, ids: [lead.id, mate.id], to: at(3) },
      (m) => m.type === 'time',
    );
    const { scene, seconds, token: tok } = now();
    // Wald 4 Std., Ebene 2 Std.
    expect(seconds).toBe(START + 6 * HOUR);
    expect(tok(lead.id).x).toBe(Math.round(at(3).x));
    expect(tok(mate.id).x - tok(lead.id).x).toBe(mate.x - lead.x);
    const shown = [0, 1, 2, 3, 4].map((x) => isRevealed(scene.fog, at(x).x, at(x).y));
    expect(shown).toEqual([false, true, true, true, false]);
    // Dieselben Felder sind im Kartenbild der Spieler offen.
    expect(fogMaskSvg(scene.fog, scene, 100, 100).match(/<path/g)).toHaveLength(1);
  });

  it('eine Begegnung hält die Reise an; nur die SL erfährt davon', async () => {
    const { g, a, sceneId, at, token, now, table } = await setup();
    const wolves = await table('Wald', ['Wölfe']);
    await g.act(
      { type: 'travel.paint', sceneId, terrain: 'forest', at: [3, 1] },
      (m) => !!sceneOf(m)?.travel,
    );
    await g.act(
      {
        type: 'travel.update',
        sceneId,
        chance: 100,
        table: { terrain: 'forest', tableId: wolves },
      },
      (m) => sceneOf(m)?.travel?.tables.forest === wolves,
    );
    const lead = await token('Alrik', at(1));
    const since = a.messages.length;
    const result = await g.act(
      { type: 'travel.go', sceneId, ids: [lead.id], to: at(5) },
      (m) => m.type === 'tableResult',
    );
    expect(result).toMatchObject({ text: 'Wölfe', hidden: true });
    expect(now().token(lead.id).x).toBe(Math.round(at(3).x));
    expect(now().seconds).toBe(START + 6 * HOUR);
    const got = JSON.stringify(await a.settle(since));
    for (const secret of ['Wölfe', 'logTravelStop', 'forest', wolves])
      expect(got).not.toContain(secret);
  });

  it('Spieler sehen Gelände und Tabellen nie und dürfen nichts davon stellen', async () => {
    const { g, a, alex, connect, sceneId, at, token, table } = await setup();
    const id = await table('Moor', ['Irrlicht']);
    await g.act(
      { type: 'travel.update', sceneId, base: 'swamp', table: { terrain: 'swamp', tableId: id } },
      (m) => sceneOf(m)?.travel?.base === 'swamp',
    );
    expect(JSON.stringify((await connect(alex)).state)).not.toContain('swamp');
    expect(JSON.stringify(a.messages)).not.toContain('swamp');
    const lead = await token('Alrik', at(1));
    const tries: ClientMessage[] = [
      { type: 'travel.go', sceneId, ids: [lead.id], to: at(2) },
      { type: 'travel.paint', sceneId, terrain: 'road', at: [1, 1] },
      { type: 'travel.update', sceneId, chance: 0 },
    ];
    for (const msg of tries)
      expect(await a.act(msg, (m) => m.type === 'error')).toMatchObject({ code: 'forbidden' });
  });

  it('lehnt ab: im Kampf, aufs eigene Feld, zu weit, fremde Tabelle', async () => {
    const { g, sceneId, at, token, now } = await setup();
    const lead = await token('Alrik', at(1));
    const go = (x: number) =>
      g.act({ type: 'travel.go', sceneId, ids: [lead.id], to: at(x) }, (m) => m.type === 'error');
    expect(await go(1)).toMatchObject({ code: 'travelNowhere' });
    expect(await go(150)).toMatchObject({ code: 'travelTooFar' });
    const bad = { terrain: 'road', tableId: 'gibtsnicht' } as const;
    expect(
      await g.act({ type: 'travel.update', sceneId, table: bad }, (m) => m.type === 'error'),
    ).toMatchObject({ code: 'notFound' });
    srv.db
      .prepare("UPDATE adventures SET combat = json_set(combat, '$.active', json('true'))")
      .run();
    expect(await go(2)).toMatchObject({ code: 'travelInCombat' });
    expect(now().seconds).toBe(START);
  });

  it('Rückgängig holt Figur, Nebel und Gelände zurück', async () => {
    const { g, sceneId, at, token, now } = await setup();
    await g.act({ type: 'fog.update', sceneId, enabled: true }, (m) => !!sceneOf(m));
    const lead = await token('Alrik', at(1));
    await g.act(
      { type: 'travel.go', sceneId, ids: [lead.id], to: at(2) },
      (m) => m.type === 'time',
    );
    await g.act({ type: 'history.undo' }, (m) => tokenOf(m)?.x === lead.x);
    expect(now().token(lead.id).x).toBe(lead.x);
    expect(now().scene.fog.shapes).toEqual([]);
    await g.act(
      { type: 'travel.paint', sceneId, terrain: 'road', at: [1, 1] },
      (m) => !!sceneOf(m)?.travel,
    );
    await g.act({ type: 'history.undo' }, (m) => sceneOf(m) !== null && !sceneOf(m)!.travel);
  });

  it('Export und Import nehmen Reise und Nebelfelder mit, Tabellen mit neuer ID', async () => {
    const { g, adv, sceneId, table } = await setup();
    const id = await table('Straße', ['Händler']);
    await g.act(
      { type: 'fog.update', sceneId, enabled: true, cells: { op: 'reveal', at: [1, 1, 2, 1] } },
      (m) => sceneOf(m)?.fog.shapes.length === 1,
    );
    await g.act(
      { type: 'travel.update', sceneId, table: { terrain: 'road', tableId: id } },
      (m) => !!sceneOf(m)?.travel,
    );
    const { zip } = exportAdventure(srv.db, srv.dataDir, adv.id)!;
    const gmId = (srv.db.prepare('SELECT gm_id FROM adventures').get() as { gm_id: string }).gm_id;
    const copy = await importAdventure(srv.db, srv.dataDir, gmId, zip, 'einladung-kopie');
    const data = adventureJson(srv.db, copy)!;
    expect(data.scenes[0]!.fog!.shapes[0]).toMatchObject({ op: 'reveal', cell: { type: 'hex' } });
    expect(data.scenes[0]!.travel!.tables.road).toBe(data.rollTables[0]!.id);
    expect(data.rollTables[0]!.id).not.toBe(id);
  });

  it('Rückgängig stellt die Uhr zurück samt Fackel, Zauber und Beschwörung; Wiederholen lässt sie neu vergehen', async () => {
    const { g, adv, sceneId, at, token, now } = await setup();
    const lead = await token('Alrik', at(1));
    const made = await g.act(
      { type: 'character.create', name: 'Wolf', templateId: 'dnd5e', ownerPlayerId: null },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const sheet = (made as unknown as { item: { id: string } }).item.id;
    const wolf = await token('Wolf', at(1));
    const burn = { source: 'torch', clock: 'game', left: HOUR, lit: true };
    const buffs = [{ key: 'bless', rounds: 10, caster: lead.id }];
    const set = (id: string, cols: Record<string, string | number>) => {
      const names = Object.keys(cols);
      srv.db
        .prepare(`UPDATE tokens SET ${names.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
        .run(...Object.values(cols), id);
    };
    set(lead.id, { burn: JSON.stringify(burn), light: 4, buffs: JSON.stringify(buffs) });
    set(wolf.id, {
      summon: JSON.stringify({ key: 'conjureAnimals', caster: lead.id, rounds: 600 }),
      character_id: sheet,
    });
    srv.db.prepare('UPDATE adventures SET concentration = ? WHERE id = ?').run(
      JSON.stringify({
        [lead.id]: {
          spell: 'Segnen',
          messageId: null,
          hidden: false,
          effectName: 'Segnen',
          effects: [],
        },
      }),
      adv.id,
    );
    const row = (id: string) =>
      srv.db.prepare('SELECT * FROM tokens WHERE id = ?').get(id) as
        Record<string, unknown> | undefined;
    const sheets = () =>
      Number((srv.db.prepare('SELECT COUNT(*) AS n FROM characters').get() as { n: number }).n);
    const step = async (type: 'history.undo' | 'history.redo') => {
      const since = g.messages.length;
      g.send({ type });
      const seen = await g.settle(since);
      expect(seen.filter((m) => m.type === 'error')).toEqual([]);
    };
    const gone = () => {
      expect(now().seconds).toBe(START + 2 * HOUR);
      expect(row(lead.id)).toMatchObject({ burn: null, light: 0, buffs: '[]' });
      expect(row(wolf.id)).toBeUndefined();
      expect(sheets()).toBe(0);
    };
    const back = () => {
      expect(now().seconds).toBe(START);
      expect(row(lead.id)).toMatchObject({ x: lead.x, light: 4 });
      expect(JSON.parse(String(row(lead.id)!['burn']))).toEqual(burn);
      expect(JSON.parse(String(row(lead.id)!['buffs']))).toEqual(buffs);
      expect(row(wolf.id)).toMatchObject({ x: wolf.x, character_id: sheet });
      expect(sheets()).toBe(1);
    };
    const since = g.messages.length;
    g.send({ type: 'travel.go', sceneId, ids: [lead.id, wolf.id], to: at(2) });
    await g.settle(since);
    gone();
    for (let i = 0; i < 2; i++) {
      await step('history.undo');
      back();
      await step('history.redo');
      gone();
    }
  });

  it('neuer Zauber seit der Reise: abgelaufene Beschwörung kommt nicht als leere Figur zurück', async () => {
    const { g, adv, sceneId, at, token, now } = await setup();
    const lead = await token('Alrik', at(1));
    const wolf = await token('Wolf', at(1));
    const hold = (spell: string) =>
      srv.db.prepare('UPDATE adventures SET concentration = ? WHERE id = ?').run(
        JSON.stringify({
          [lead.id]: { spell, messageId: null, hidden: false, effectName: spell, effects: [] },
        }),
        adv.id,
      );
    hold('Tiere beschwören');
    srv.db
      .prepare('UPDATE tokens SET summon = ? WHERE id = ?')
      .run(JSON.stringify({ key: 'conjureAnimals', caster: lead.id, rounds: 600 }), wolf.id);
    const act = async (msg: ClientMessage) => {
      const since = g.messages.length;
      g.send(msg);
      await g.settle(since);
    };
    await act({ type: 'travel.go', sceneId, ids: [lead.id, wolf.id], to: at(2) });
    expect(now().token(wolf.id)).toBeUndefined();
    hold('Segnen');
    await act({ type: 'history.undo' });
    expect(now().seconds).toBe(START);
    expect(now().token(lead.id).x).toBe(lead.x);
    expect(now().token(wolf.id)).toBeUndefined();
  });

  it('spätere Zeit und neues Licht bleiben beim Zurücknehmen', async () => {
    const { g, sceneId, at, token, now } = await setup();
    const lead = await token('Alrik', at(1));
    const mate = await token('Bela', at(1));
    const lit = (left: number) =>
      JSON.stringify({ source: 'lantern', clock: 'game', left, lit: true });
    const write = (id: string, burn: string) =>
      srv.db.prepare('UPDATE tokens SET burn = ?, light = 6 WHERE id = ?').run(burn, id);
    write(lead.id, lit(6 * HOUR));
    write(mate.id, lit(HOUR));
    const act = async (msg: ClientMessage) => {
      const since = g.messages.length;
      g.send(msg);
      await g.settle(since);
    };
    await act({ type: 'travel.go', sceneId, ids: [lead.id], to: at(2) });
    expect(now().token(mate.id).burn).toBeUndefined();
    write(mate.id, lit(5 * HOUR));
    await act({ type: 'time.advance', seconds: HOUR });
    await act({ type: 'history.undo' });
    expect(now().seconds).toBe(START + HOUR);
    expect(now().token(lead.id).burn!.left).toBe(5 * HOUR);
    expect(now().token(mate.id).burn!.left).toBe(4 * HOUR);
  });
});
