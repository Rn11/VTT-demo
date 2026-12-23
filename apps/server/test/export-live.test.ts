import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  EMPTY_MACROS,
  type Character,
  type ClientMessage,
  type Macro,
  type RollTable,
  type Scene,
  type ServerMessage,
  type Token,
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

const upsert = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const itemOf = <T>(m: ServerMessage): T => (m as unknown as { item: T }).item;

/** Ada (Spielerin) trägt eine Aura mit Konzentration, die SL hat eine Fläche liegen. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (id: string, agent = gm) => {
    const c = await Client.connect(srv.base, id, agent);
    open.push(c);
    return c;
  };
  const g = await connect(adv.id);
  const a = await connect(adv.id, alex);
  const alexId = a.state.me.playerId!;
  const make = async <T>(msg: ClientMessage, kind: string) =>
    itemOf<T>(await g.act(msg, upsert(kind)));
  const { id: sceneId } = await make<Scene>({ type: 'scene.create', name: 'Taverne' }, 'scene');
  const ada = await make<Character>(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
    'character',
  );
  await make(
    {
      type: 'character.update',
      id: ada.id,
      values: { hp: 30, hpMax: 30 },
      items: [
        {
          kind: 'ability',
          name: 'Geistige Wächter',
          qty: 1,
          note: '',
          roll: '',
          uses: null,
          usesMax: null,
        },
      ],
    },
    'character',
  );
  const tok = await make<Token>(
    {
      type: 'token.create',
      sceneId,
      name: 'Ada',
      assetId: null,
      color: '#aa3333',
      x: 100,
      y: 100,
      size: 1,
      hidden: false,
      ownerPlayerId: alexId,
    },
    'token',
  );
  await g.act(
    { type: 'token.update', id: tok.id, characterId: ada.id },
    (m) => upsert('token')(m) && itemOf<Token>(m).characterId === ada.id,
  );
  const table = await make<RollTable>(
    { type: 'table.create', name: 'Wetter', rows: ['Regen'], once: true },
    'rollTable',
  );
  const hasAreas = (kind: string) => (m: ServerMessage) =>
    upsert(kind)(m) && !!itemOf<{ areas?: unknown[] }>(m).areas?.length;
  await a.act(
    {
      type: 'area.cast',
      label: 'Geistige Wächter',
      as: ada.id,
      cells: 3,
      affects: 'foes',
      effect: { ability: 'wis', dc: 15, half: true, damage: '3d8', damageType: 'radiant' },
      rounds: 100,
      concentration: true,
    },
    hasAreas('token'),
  );
  await g.act(
    {
      type: 'area.cast',
      label: 'Feuerwand',
      as: ada.id,
      at: { x: 400, y: 300 },
      cells: 12,
      shape: 'line',
      angle: 90,
      width: 1,
      affects: 'all',
      effect: {
        ability: 'dex',
        dc: 15,
        half: true,
        damage: '5d8',
        damageType: 'fire',
        trigger: 'end',
      },
      motion: { kind: 'action', cells: 4 },
      rounds: 10,
      hidden: true,
    },
    hasAreas('scene'),
  );
  const put = async (c: Client, slot: number, macro: Macro) => {
    await c.act({ type: 'macro.set', slot, macro }, (m) => m.type === 'macros');
  };
  const exportZip = async () =>
    new Uint8Array(await (await gm.get(`/api/adventures/${adv.id}/export`)).raw.arrayBuffer());
  const load = async (zip: Uint8Array) => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(zip)], { type: 'application/zip' }), 'x.zip');
    const res = await gm.request('POST', '/api/import', form);
    expect(res.status).toBe(200);
    return connect(res.json.adventure.id);
  };
  return { g, a, ada, tok, table, alexId, sceneId, put, exportZip, load };
}

describe('Export: Makroleiste der SL', () => {
  it('zeigt nach dem Import auf die neuen Bögen und Tabellen, ohne Spieler', async () => {
    const { g, a, ada, table, alexId, put, exportZip, load } = await setup();
    const quick: Macro = { kind: 'quick', label: 'Dolch', characterId: ada.id, roll: 'Dolch' };
    const request: Macro = {
      kind: 'request',
      label: 'Wahrnehmung',
      templateId: 'dnd5e',
      field: 'perception',
      characterIds: [ada.id, 'weg'],
    };
    const text = { kind: 'command', label: 'Psst', text: 'Psst' } as const;
    await put(g, 0, quick);
    await put(g, 1, { kind: 'table', label: 'Wetter', tableId: table.id, hidden: true });
    await put(g, 2, request);
    await put(g, 3, { ...text, to: alexId });
    await put(g, 4, { ...text, to: 'gm' });
    await put(g, 5, { kind: 'check', label: 'Weg', characterId: 'weg', field: 'perception' });
    await put(a, 9, { ...text, text: 'Spielersache' });

    await g.act(
      { type: 'table.mark', id: table.id, index: 0, used: true },
      (m) => m.type === 'upsert' && m.kind === 'rollTable',
    );

    const zip = await exportZip();
    expect(strFromU8(unzipSync(zip)['adventure.json']!)).not.toContain('Spielersache');
    const n = await load(zip);

    const newAda = n.state.characters.find((c) => c.name === 'Ada')!;
    const newTable = n.state.rollTables!.find((x) => x.name === 'Wetter')!;
    expect(newAda.id).not.toBe(ada.id);
    expect(newTable).toMatchObject({ once: true, used: [true] });
    expect(n.state.macros).toEqual([
      { ...quick, characterId: newAda.id },
      { kind: 'table', label: 'Wetter', tableId: newTable.id, hidden: true },
      { ...request, characterIds: [newAda.id] },
      null,
      { ...text, to: 'gm' },
      ...Array.from({ length: 5 }, () => null),
    ]);
  });
});

describe('Export: laufende Flächen', () => {
  it('nimmt Flächen und Auren samt Konzentration mit', async () => {
    const { ada, exportZip, load } = await setup();
    const n = await load(await exportZip());

    const newAda = n.state.characters.find((c) => c.name === 'Ada')!;
    const tok = n.state.tokens.find((t) => t.name === 'Ada')!;
    const wall = n.state.scenes.flatMap((s) => s.areas ?? [])[0]!;
    const aura = tok.areas![0]!;
    expect(aura).toMatchObject({
      name: 'Geistige Wächter',
      rounds: 100,
      side: 'party',
      authorId: 'gm',
      caster: newAda.id,
      effect: { damage: '3d8', damageType: 'radiant' },
    });
    expect(wall).toMatchObject({
      x: 400,
      y: 300,
      shape: 'line',
      angle: 90,
      hidden: true,
      motion: { kind: 'action', cells: 4 },
      effect: { trigger: 'end' },
    });
    expect(wall.castId).not.toBe(aura.castId);
    expect(newAda.id).not.toBe(ada.id);

    // Die Aura hängt weiter an der Konzentration: endet diese, verschwindet sie.
    const gone = await n.act(
      { type: 'character.update', id: newAda.id, conditions: [] },
      (m) => upsert('token')(m) && itemOf<Token>(m).id === tok.id && !itemOf<Token>(m).areas,
    );
    expect(gone).toBeTruthy();
  });

  it('Unlesbares fällt weg, ältere Dateien kommen ohne Flächen herein', async () => {
    const { exportZip, load } = await setup();
    const files = unzipSync(await exportZip());
    type Json = { macros?: unknown; concentration?: unknown; scenes: Scene[] };
    const json = JSON.parse(strFromU8(files['adventure.json']!)) as Json;
    const reload = (data: unknown) =>
      load(zipSync({ ...files, 'adventure.json': strToU8(JSON.stringify(data)) }));

    const scenes = json.scenes.map((s) =>
      s.areas ? { ...s, areas: [{ ...s.areas[0], cells: 1e9 }, 'kaputt', ...s.areas] } : s,
    );
    const broken = await reload({ ...json, scenes, macros: [{ kind: 'neu' }] });
    expect(broken.state.scenes.flatMap((s) => s.areas ?? [])).toHaveLength(1);
    expect(broken.state.macros).toEqual(EMPTY_MACROS);

    const { macros: _m, concentration: _c, ...legacy } = json;
    const old = await reload(legacy);
    expect(old.state.macros).toEqual(EMPTY_MACROS);
    expect(old.state.scenes.flatMap((s) => s.areas ?? [])).toEqual([]);
    expect(old.state.tokens.flatMap((t) => t.areas ?? [])).toEqual([]);
  });
});
