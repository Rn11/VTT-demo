import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DAY,
  HOUR,
  cellAt,
  cellCenter,
  cellSpec,
  isRevealed,
  type Character,
  type ClientMessage,
  type Scene,
  type ServerMessage,
  type SheetItem,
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
  /** Bogen des Spielers samt verknüpfter Figur auf Feld 1. */
  const hero = async (
    name: string,
    values: Record<string, string | number>,
    items: SheetItem[] = [],
    templateId: Character['templateId'] = 'dnd5e',
  ) => {
    const made = await g.act(
      { type: 'character.create', name, templateId, ownerPlayerId: a.state.me.playerId! },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const { id } = (made as unknown as { item: Character }).item;
    srv.db
      .prepare('UPDATE characters SET data = ?, items = ? WHERE id = ?')
      .run(JSON.stringify(values), JSON.stringify(items), id);
    const t = await token(name, at(1));
    srv.db.prepare('UPDATE tokens SET character_id = ? WHERE id = ?').run(id, t.id);
    return { sheetId: id, tokenId: t.id };
  };
  const sheet = (id: string) => stored().characters.find((c) => c.id === id)!;
  const act = async (msg: ClientMessage) => {
    const since = g.messages.length;
    g.send(msg);
    return g.settle(since);
  };
  return { g, a, gm, alex, adv, connect, sceneId, at, token, now, table, hero, sheet, act };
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
      { type: 'travel.go', sceneId, ids: [lead.id, mate.id], stops: [at(3)] },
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
      { type: 'travel.go', sceneId, ids: [lead.id], stops: [at(5)] },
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
      { type: 'travel.go', sceneId, ids: [lead.id], stops: [at(2)] },
      { type: 'travel.paint', sceneId, terrain: 'road', at: [1, 1] },
      { type: 'travel.update', sceneId, chance: 0 },
    ];
    for (const msg of tries)
      expect(await a.act(msg, (m) => m.type === 'error')).toMatchObject({ code: 'forbidden' });
  });

  it('Zauberflächen am Weg treffen jeden Reisenden einmal, abgelaufene und danebenliegende nicht', async () => {
    const { g, a, sceneId, at, token, now } = await setup();
    const lead = await token('Alrik', at(1));
    const mate = await token('Bela', { x: at(1).x + 20, y: at(1).y });
    for (const t of [lead, mate])
      await g.act(
        { type: 'token.update', id: t.id, hp: 30, hpMax: 30 },
        (m) => tokenOf(m)?.id === t.id && tokenOf(m)?.hp === 30,
      );
    const caster = await token('Hexe', { x: at(1).x, y: at(1).y + 900 });
    const cast = (label: string, p: { x: number; y: number }, rounds: number | null) =>
      g.act(
        {
          type: 'area.cast',
          label,
          as: caster.id,
          at: p,
          cells: 0.5,
          affects: 'all',
          // SG 40: Rettung misslingt immer.
          effect: { ability: 'con', dc: 40, half: false, damage: '5' },
          rounds,
          hidden: true,
        },
        (m) => !!sceneOf(m)?.areas?.some((x) => x.name === label),
      );
    await cast('Giftsumpf', at(3), null);
    await cast('Kurz', at(4), 10);
    await cast('Abseits', at(3, 4), null);
    await g.act(
      { type: 'travel.go', sceneId, ids: [lead.id, mate.id], stops: [at(5)] },
      (m) => m.type === 'time',
    );
    await g.settle(g.messages.length);
    await a.settle(a.messages.length);
    const { token: tok } = now();
    expect(tok(lead.id).x).toBe(Math.round(at(5).x));
    expect([tok(lead.id).hp, tok(mate.id).hp]).toEqual([25, 25]);
    // Verdeckte Flächen verraten sich Spielern nicht.
    expect(JSON.stringify(a.messages)).not.toMatch(/Giftsumpf|Kurz|Abseits/);
  });

  it('lehnt ab: im Kampf, aufs eigene Feld, zu weit, fremde Tabelle', async () => {
    const { g, sceneId, at, token, now } = await setup();
    const lead = await token('Alrik', at(1));
    const go = (x: number) =>
      g.act(
        { type: 'travel.go', sceneId, ids: [lead.id], stops: [at(x)] },
        (m) => m.type === 'error',
      );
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
      { type: 'travel.go', sceneId, ids: [lead.id], stops: [at(2)] },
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
    g.send({ type: 'travel.go', sceneId, ids: [lead.id, wolf.id], stops: [at(2)] });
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
    await act({ type: 'travel.go', sceneId, ids: [lead.id, wolf.id], stops: [at(2)] });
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
    await act({ type: 'travel.go', sceneId, ids: [lead.id], stops: [at(2)] });
    expect(now().token(mate.id).burn).toBeUndefined();
    write(mate.id, lit(5 * HOUR));
    await act({ type: 'time.advance', seconds: HOUR });
    await act({ type: 'history.undo' });
    expect(now().seconds).toBe(START + HOUR);
    expect(now().token(lead.id).burn!.left).toBe(5 * HOUR);
    expect(now().token(mate.id).burn!.left).toBe(4 * HOUR);
  });
});

const ration = (qty: number): SheetItem => ({
  kind: 'item',
  name: 'Rationen (1 Tag)',
  qty,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
});
const keysOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'message' && m.item.i18n ? [m.item.i18n.key] : []));

describe('Reise über mehrere Tage', () => {
  it('führt über Zwischenziele und deckt auch sie auf', async () => {
    const { sceneId, at, token, now, act } = await setup();
    await act({ type: 'fog.update', sceneId, enabled: true });
    const lead = await token('Alrik', at(1));
    await act({ type: 'travel.go', sceneId, ids: [lead.id], stops: [at(3), at(3, 3)] });
    expect(now().seconds).toBe(START + 8 * HOUR);
    expect(now().token(lead.id)).toMatchObject({
      x: Math.round(at(3, 3).x),
      y: Math.round(at(3, 3).y),
    });
    expect(isRevealed(now().scene.fog, at(3).x, at(3).y)).toBe(true);
  });

  it('lagert nach 8 Stunden, isst je Tag eine Ration und nimmt beides zurück', async () => {
    const { a, sceneId, at, now, hero, sheet, act } = await setup();
    const ada = await hero('Ada', { hp: 10, hpMax: 10 }, [ration(1)]);
    await act({ type: 'travel.update', sceneId, march: 'camp', supplies: true });
    const since = a.messages.length;
    // 5 Felder = 10 Std.: Tag 1 bis 16 Uhr, Nachtlager, Tag 2 von 8 bis 10 Uhr.
    const seen = await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(6)] });
    const done = () => {
      expect(now().seconds).toBe(START + DAY + 2 * HOUR);
      expect(sheet(ada.sheetId).items[0]!.qty).toBe(0);
      expect(now().scene.travel!.log![ada.sheetId]).toEqual({
        at: START + DAY + 2 * HOUR,
        marched: 2 * HOUR,
      });
    };
    done();
    expect(keysOf(seen)).toContain('logHungry');
    const got = JSON.stringify(await a.settle(since));
    expect(got).toContain('logHungry');
    expect(got).not.toContain('"marched"');
    await act({ type: 'history.undo' });
    expect(now().seconds).toBe(START);
    expect(sheet(ada.sheetId).items[0]!.qty).toBe(1);
    expect(now().scene.travel!.log).toBeUndefined();
    await act({ type: 'history.redo' });
    done();
    // Am selben Tag weiter: keine zweite Mahlzeit.
    expect(
      keysOf(await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(7)] })),
    ).not.toContain('logHungry');
  });

  it('Gewaltmarsch erschöpft, wer die Rettung verfehlt; Rückgängig und Wiederholen stimmen', async () => {
    const { sceneId, at, now, hero, sheet, act } = await setup();
    const weak = await hero('Ada', { hp: 10, hpMax: 10, saveCon: -30 });
    const tough = await hero('Bela', { hp: 10, hpMax: 10, saveCon: 40 });
    const ids = [weak.tokenId, tough.tokenId];
    await act({ type: 'travel.update', sceneId, march: 'forced' });
    await act({ type: 'travel.go', sceneId, ids, stops: [at(7)] });
    const levels = () => [weak, tough].map((x) => Number(sheet(x.sheetId).values.exhaustion ?? 0));
    // 12 Std.: vier Rettungswürfe, ab Stufe 4 halbe TP.
    expect(now().seconds).toBe(START + 12 * HOUR);
    expect(levels()).toEqual([4, 0]);
    expect(sheet(weak.sheetId).values.hp).toBe(5);
    await act({ type: 'history.undo' });
    expect(levels()).toEqual([0, 0]);
    expect(sheet(weak.sheetId).values.hp).toBe(10);
    await act({ type: 'history.redo' });
    expect(levels()).toEqual([4, 0]);
    // Weitere zwei Stunden: Stufe 6 ist der Tod.
    await act({ type: 'travel.go', sceneId, ids, stops: [at(8)] });
    expect(levels()).toEqual([6, 0]);
    expect(sheet(weak.sheetId).conditions).toContain('dead');
    // Mehr als 24 Stunden am Stück geht nicht.
    const far = await act({ type: 'travel.go', sceneId, ids, stops: [at(20)] });
    expect(far.find((m) => m.type === 'error')).toMatchObject({ code: 'travelForcedTooLong' });
  });

  it('Inventar und Erschöpfung seither geändert: nur der Anteil der Reise kommt zurück', async () => {
    const { sceneId, at, hero, sheet, act } = await setup();
    const rope: SheetItem = { ...ration(1), name: 'Seil' };
    const ada = await hero('Ada', { hp: 10, hpMax: 10, saveCon: -30 }, [ration(5), rope]);
    await act({ type: 'travel.update', sceneId, march: 'forced', supplies: true });
    await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(6)] });
    const state = () => {
      const { items, values } = sheet(ada.sheetId);
      return [...items.map((x) => x.qty), Number(values.exhaustion ?? 0)];
    };
    expect(state()).toEqual([4, 1, 2]);
    await act({
      type: 'character.update',
      id: ada.sheetId,
      values: { exhaustion: 3 },
      items: [ration(3), { ...rope, qty: 2 }],
    });
    await act({ type: 'history.undo' });
    expect(state()).toEqual([4, 2, 1]);
    await act({ type: 'history.redo' });
    expect(state()).toEqual([3, 2, 3]);
  });

  it('neu gezaubert seit dem Gewaltmarsch: wer daran starb, lebt nach dem Zurücknehmen', async () => {
    const { adv, sceneId, at, hero, sheet, act } = await setup();
    const ada = await hero('Ada', { hp: 10, hpMax: 10, saveCon: -30, exhaustion: 3 });
    const hold = (spell: string) =>
      srv.db.prepare('UPDATE adventures SET concentration = ? WHERE id = ?').run(
        JSON.stringify({
          [ada.sheetId]: { spell, messageId: null, hidden: false, effectName: spell, effects: [] },
        }),
        adv.id,
      );
    hold('Segnen');
    const buffs = JSON.stringify([{ key: 'bless', rounds: 10, caster: ada.sheetId }]);
    srv.db.prepare('UPDATE tokens SET buffs = ? WHERE id = ?').run(buffs, ada.tokenId);
    await act({ type: 'travel.update', sceneId, march: 'forced' });
    await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(7)] });
    expect(sheet(ada.sheetId).conditions).toContain('dead');
    hold('Hast');
    await act({ type: 'history.undo' });
    expect(sheet(ada.sheetId).values).toMatchObject({ exhaustion: 3, hp: 10 });
    expect(sheet(ada.sheetId).conditions).not.toContain('dead');
  });

  it('wer reitet, isst mit, muss aber nicht marschieren', async () => {
    const { sceneId, at, token, hero, sheet, act } = await setup();
    const horse = await token('Pferd', at(1));
    const ada = await hero('Ada', { hp: 10, hpMax: 10, saveCon: -30 }, [ration(3)]);
    srv.db.prepare('UPDATE tokens SET carrier = ? WHERE id = ?').run(horse.id, ada.tokenId);
    await act({ type: 'travel.update', sceneId, march: 'forced', supplies: true });
    await act({ type: 'travel.go', sceneId, ids: [horse.id], stops: [at(6)] });
    expect(sheet(ada.sheetId).items[0]!.qty).toBe(2);
    expect(sheet(ada.sheetId).values.exhaustion ?? 0).toBe(0);
  });

  it('verirrt: hält ein Feld neben dem Weg an, nur die SL erfährt warum', async () => {
    const { a, sceneId, at, now, hero, act } = await setup();
    const ada = await hero('Ada', { survival: -30 });
    await act({ type: 'travel.update', sceneId, base: 'forest', lostDc: 15 });
    const since = a.messages.length;
    const seen = await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(3)] });
    expect(keysOf(seen)).toContain('logTravelLost');
    const cell = cellAt(now().token(ada.tokenId), cellSpec(now().scene));
    expect(cell).not.toEqual({ a: 2, b: 1 });
    expect(cell).not.toEqual({ a: 3, b: 1 });
    expect([4, 8]).toContain((now().seconds - START) / HOUR);
    const got = JSON.stringify(await a.settle(since));
    expect(got).not.toContain('logTravelLost');
    expect(got).not.toContain('Verirrt');
  });

  it('kundige Führung und Straßen halten den Kurs', async () => {
    const { sceneId, at, now, hero, act } = await setup();
    const ada = await hero('Ada', { survival: 40 });
    await act({ type: 'travel.update', sceneId, base: 'forest', lostDc: 15 });
    const go = (x: number) =>
      act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(x)] });
    expect(keysOf(await go(3))).toContain('logTravelGuide');
    expect(now().token(ada.tokenId).x).toBe(Math.round(at(3).x));
    await act({ type: 'travel.update', sceneId, base: 'road' });
    expect(keysOf(await go(4))).not.toContain('logTravelGuide');
  });

  const party = () =>
    JSON.parse(
      (srv.db.prepare('SELECT party FROM adventures').get() as { party: string }).party,
    ) as { items?: { name: string; qty: number }[] };
  const stock = (qty: number) =>
    srv.db
      .prepare('UPDATE adventures SET party = ?')
      .run(
        JSON.stringify({ coins: 0, items: [{ id: 'r', name: 'Rationen (1 Tag)', qty, note: '' }] }),
      );

  it('isst aus dem Gruppeninventar, hungert danach; Rückgängig und Wiederholen stimmen', async () => {
    const { sceneId, at, hero, sheet, act } = await setup();
    const ada = await hero('Ada', { hp: 10, hpMax: 10, con: 1 }, [ration(1)]);
    stock(1);
    await act({ type: 'travel.update', sceneId, march: 'camp', supplies: true });
    // 17 Felder = 34 Std. Weg: Tag 1 bis 5, zwei Rationen, drei Tage Hunger (einer geht ohne Folgen).
    const seen = await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(18)] });
    expect(keysOf(seen)).toEqual(
      expect.arrayContaining(['logMealsShared', 'logHungry', 'logHungerTired']),
    );
    const after = () => {
      expect(party().items).toEqual([]);
      expect(sheet(ada.sheetId).values).toMatchObject({
        hungerDays: 3,
        mealDay: 5,
        exhaustion: 2,
      });
    };
    after();
    await act({ type: 'history.undo' });
    expect(party().items).toMatchObject([{ name: 'Rationen (1 Tag)', qty: 1 }]);
    expect(sheet(ada.sheetId).values).toEqual({ hp: 10, hpMax: 10, con: 1 });
    expect(sheet(ada.sheetId).items[0]!.qty).toBe(1);
    await act({ type: 'history.redo' });
    after();
  });

  it('jagt unterwegs: Übriges landet bei der Gruppe, SG und Würfe liest nur die SL', async () => {
    const { a, sceneId, at, hero, sheet, act } = await setup();
    const ada = await hero('Ada', { survival: 40 });
    await act({ type: 'travel.update', sceneId, supplies: true, forageDc: 15 });
    const since = a.messages.length;
    const go = (x: number) =>
      act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(x)] });
    expect(keysOf(await go(2))).toEqual(expect.arrayContaining(['logForage', 'logForageFound']));
    expect(sheet(ada.sheetId).values.hungerDays).toBeUndefined();
    const left = party().items?.[0]?.qty ?? 0;
    expect(left).toBeLessThanOrEqual(5);
    const got = JSON.stringify(await a.settle(since));
    expect(got).toContain('logForageFound');
    expect(got).not.toContain('"logForage"');
    expect(got).not.toContain('forageDc');
    // Heute ist schon gegessen: kein zweiter Versuch.
    expect(keysOf(await go(3))).not.toContain('logForage');
    await act({ type: 'history.undo' });
    await act({ type: 'history.undo' });
    expect(party().items ?? []).toEqual([]);
  });

  it('der Tagesmarsch geht auf der nächsten Überlandkarte weiter', async () => {
    const { g, sceneId, at, now, hero, act } = await setup();
    const ada = await hero('Ada', { hp: 10, hpMax: 10 });
    await act({ type: 'travel.update', sceneId, march: 'camp' });
    await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(4)] });
    expect(now().seconds).toBe(START + 6 * HOUR);
    const next = sceneOf(
      await g.act({ type: 'scene.create', name: 'Norden' }, (m) => sceneOf(m)?.name === 'Norden'),
    )!.id;
    await act({
      type: 'scene.update',
      id: next,
      gridType: 'hex',
      gridSize: 100,
      gridDistance: 9,
      gridUnit: 'km',
    });
    await act({ type: 'travel.update', sceneId: next, march: 'camp' });
    // Neue Figur desselben Bogens auf der anderen Karte.
    srv.db
      .prepare('UPDATE tokens SET scene_id = ?, id = ? WHERE id = ?')
      .run(next, 'nord', ada.tokenId);
    srv.db.prepare('UPDATE tokens SET x = ?, y = ?').run(Math.round(at(1).x), Math.round(at(1).y));
    await act({ type: 'travel.go', sceneId: next, ids: ['nord'], stops: [at(3)] });
    // 4 Std. Weg, nach 2 Std. ist der Tag um: Nachtlager.
    expect(now().seconds).toBe(START + 6 * HOUR + 4 * HOUR + 16 * HOUR);
  });
});

describe('Vorräte beim Tageswechsel', () => {
  it('kostet je Tag eine Ration, nur mit Schalter; Reise und Uhr zählen denselben Tag nicht doppelt', async () => {
    const { a, sceneId, at, hero, sheet, act } = await setup();
    const ada = await hero('Ada', { hp: 10, hpMax: 10 }, [ration(5)]);
    const left = () => sheet(ada.sheetId).items[0]!.qty;
    await act({ type: 'time.advance', seconds: DAY });
    expect(left()).toBe(5);
    const since = a.messages.length;
    await act({ type: 'time.meals', on: true });
    await act({ type: 'time.show', shown: true });
    expect(JSON.stringify(await a.settle(since))).not.toContain('"meals"');
    await act({ type: 'time.advance', seconds: HOUR });
    expect(left()).toBe(5);
    await act({ type: 'time.advance', seconds: DAY });
    expect(left()).toBe(4);
    // Reise ohne eigenen Haken: Der Schalter an der Uhr gilt auch hier.
    await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(2)] });
    expect(left()).toBe(3);
    await act({ type: 'time.advance', seconds: DAY });
    expect(left()).toBe(3);
    await act({ type: 'time.advance', seconds: DAY });
    expect(left()).toBe(2);
    // Lange Zwischenzeit zählt niemand mit.
    expect(keysOf(await act({ type: 'time.advance', seconds: 30 * DAY }))).toContain(
      'logMealsSkipped',
    );
    expect(left()).toBe(2);
  });

  it('Reisende und Daheimgebliebene teilen das Gruppeninventar; ein voller Bogen hält niemanden auf', async () => {
    const { sceneId, at, hero, sheet, act } = await setup();
    const ada = await hero('Ada', {});
    const bela = await hero('Bela', { notes: 'x'.repeat(63_985) });
    const items = [{ id: 'r', name: 'Rationen (1 Tag)', qty: 2, note: '' }];
    srv.db.prepare('UPDATE adventures SET party = ?').run(JSON.stringify({ coins: 0, items }));
    await act({ type: 'time.meals', on: true });
    // 10 Std. Weg ab 16 Uhr: Ada braucht zwei Tage, Bela einen.
    await act({ type: 'time.advance', seconds: 8 * HOUR });
    await act({ type: 'travel.go', sceneId, ids: [ada.tokenId], stops: [at(6)] });
    expect(sheet(ada.sheetId).values).toMatchObject({ hungerDays: 1, mealDay: 2 });
    expect(sheet(bela.sheetId).values).toMatchObject({ mealDay: 1 });
    expect(sheet(bela.sheetId).values.hungerDays).toBeUndefined();
  });

  it('Mörk Borg: Hunger kostet TP und lässt zusammenbrechen; Tote essen nicht', async () => {
    const { hero, sheet, act } = await setup();
    const ada = await hero('Ada', { hp: 1, hpMax: 6, hungerDays: 2 }, [], 'morkborg');
    await act({ type: 'time.meals', on: true });
    expect(keysOf(await act({ type: 'time.advance', seconds: DAY }))).toContain('logHungerHurt');
    const { values, conditions } = sheet(ada.sheetId);
    expect(values.hp).toBe(0);
    expect(conditions.length).toBeGreaterThan(0);
  });

  it('Spieler essen sich selbst satt, können Hunger aber nicht wegschreiben', async () => {
    const { g, a, hero, sheet, act } = await setup();
    const ada = await hero('Ada', { hungerDays: 2 });
    const eat = { type: 'food.eat', characterId: ada.sheetId } as const;
    expect(await a.act(eat, (m) => m.type === 'error')).toMatchObject({ code: 'noRations' });
    a.send({ type: 'character.update', id: ada.sheetId, values: { hungerDays: 0, hp: 3 } });
    await a.settle(a.messages.length);
    expect(sheet(ada.sheetId).values).toMatchObject({ hungerDays: 2, hp: 3 });
    srv.db.prepare('UPDATE characters SET items = ?').run(JSON.stringify([ration(1)]));
    a.send(eat);
    await a.settle(a.messages.length);
    expect(sheet(ada.sheetId).values.hungerDays).toBeUndefined();
    expect(sheet(ada.sheetId).items[0]!.qty).toBe(0);
    expect(await a.act(eat, (m) => m.type === 'error')).toMatchObject({ code: 'notHungry' });
    // Fremder Bogen meldet sich wie ein unbekannter; die SL macht auch ohne Ration satt.
    const owner = a.state.me.playerId!;
    srv.db
      .prepare('UPDATE characters SET owner_player_id = NULL, data = ?')
      .run(JSON.stringify({ hungerDays: 1 }));
    expect(await a.act(eat, (m) => m.type === 'error')).toMatchObject({ code: 'notFound' });
    srv.db.prepare('UPDATE characters SET owner_player_id = ?').run(owner);
    await act(eat);
    expect(g.messages.at(-1)?.type).not.toBe('error');
    expect(sheet(ada.sheetId).values.hungerDays).toBeUndefined();
  });
});
