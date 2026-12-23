import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  Character,
  ClientMessage,
  Encounter,
  EntityKind,
  Region,
  Scene,
  ServerMessage,
  Token,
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

const itemsOf = <T>(messages: ServerMessage[], kind: EntityKind): T[] =>
  messages.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as T] : []));
const isError = (m: ServerMessage) => m.type === 'error';
const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
const square = (x: number) => [x, 0, x + 50, 0, x + 50, 50, x, 50];
const region = (id: string, x: number, targetId: string | null): Region => ({
  id,
  name: id,
  points: square(x),
  effect: 'teleport',
  visible: false,
  trap: null,
  targetId,
  soundId: null,
  volume: 1,
});

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const made = await g.act({ type: 'scene.create', name: 'Taverne' }, isScene);
  const sceneId = itemsOf<Scene>([made], 'scene')[0]!.id;
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(a);
  const alexId = a.state.me.playerId!;
  /** Aktion der SL; liefert alle neuen Nachrichten bei SL und Spieler. */
  const run = async (msg: ClientMessage) => {
    const [from, fromA] = [g.messages.length, a.messages.length];
    g.send(msg);
    await g.settle(from);
    await a.settle(fromA);
    return { gm: g.messages.slice(from), player: a.messages.slice(fromA) };
  };
  const token = async (name: string, extra: Partial<Token> = {}) => {
    const res = await run({
      type: 'token.create',
      sceneId,
      name,
      assetId: null,
      color: '#aa3333',
      x: 100,
      y: 100,
      size: 1,
      hidden: extra.hidden ?? false,
      ownerPlayerId: extra.ownerPlayerId ?? null,
    });
    return itemsOf<Token>(res.gm, 'token')[0]!;
  };
  const sheet = async (name: string, ownerPlayerId: string | null) => {
    const res = await run({
      type: 'character.create',
      name,
      templateId: 'dnd5e',
      ownerPlayerId,
    } as ClientMessage);
    return itemsOf<Character>(res.gm, 'character')[0]!;
  };
  return { gm, adv, g, a, alex, alexId, sceneId, run, token, sheet };
}

describe('Szene kopieren', () => {
  it('übernimmt Raster, Wände, Türen, Regionen und Pins mit neuen IDs, ohne Spielstand', async () => {
    const { run, sceneId, alexId } = await setup();
    await run({ type: 'scene.update', id: sceneId, gridSize: 80, gridOffsetX: 7, darkness: 0.75 });
    const j = JSON.stringify;
    srv.db
      .prepare(
        'UPDATE scenes SET walls = ?, doors = ?, regions = ?, pins = ?, dark_zones = ?, areas = ?, building = ?, floor = 1 WHERE id = ?',
      )
      .run(
        j([[0, 0, 100, 0]]),
        j([{ id: 'd1', x1: 0, y1: 0, x2: 0, y2: 50, open: true }]),
        j([region('r1', 0, 'r2'), region('r2', 200, 'fern')]),
        j([{ id: 'p1', x: 5, y: 5, title: 'Theke', body: '', icon: 'note', visible: false }]),
        j([
          { id: 'z1', x: 1, y: 1, r: 50, authorId: 'gm', concentration: null },
          { id: 'z2', x: 1, y: 1, r: 50, authorId: 'gm', concentration: 'wirker' },
          { id: 'z3', x: 1, y: 1, r: 50, authorId: alexId, concentration: null },
        ]),
        j([{ id: 'a1' }]),
        'haus',
        sceneId,
      );
    const res = await run({ type: 'scene.copy', id: sceneId, name: 'Taverne nachts', npcs: true });
    const copy = itemsOf<Scene>(res.gm, 'scene')[0]!;
    expect(copy).toMatchObject({
      name: 'Taverne nachts',
      gridSize: 80,
      gridOffsetX: 7,
      darkness: 0.75,
      walls: [[0, 0, 100, 0]],
      sort: 1,
    });
    expect(copy.id).not.toBe(sceneId);
    expect(copy.level).toBeUndefined();
    expect(copy.doors[0]).toMatchObject({ y2: 50, open: true });
    expect(copy.doors[0]!.id).not.toBe('d1');
    expect(copy.pins[0]).toMatchObject({ title: 'Theke' });
    expect(copy.pins[0]!.id).not.toBe('p1');
    const [r1, r2] = copy.regions;
    expect(['r1', 'r2']).not.toContain(r1!.id);
    expect(r1!.targetId).toBe(r2!.id);
    expect(r2!.targetId).toBeNull();
    expect(copy.darkZones).toHaveLength(1);
    expect(copy.areas ?? []).toEqual([]);
  });

  it('behält Übergänge in andere Szenen, aber keine Treppen im Gebäude', async () => {
    const { run, g, sceneId } = await setup();
    const add = async (name: string) =>
      itemsOf<Scene>([await g.act({ type: 'scene.create', name }, isScene)], 'scene')[0]!.id;
    const [town, upstairs] = [await add('Stadt'), await add('Oben')];
    const set = (id: string, regions: Region[], building: string | null) =>
      srv.db
        .prepare('UPDATE scenes SET regions = ?, building = ? WHERE id = ?')
        .run(JSON.stringify(regions), building, id);
    set(town, [region('tor', 0, null)], null);
    set(upstairs, [region('treppe', 0, null)], 'haus');
    set(sceneId, [region('r1', 0, 'tor'), region('r2', 200, 'treppe')], 'haus');
    const res = await run({ type: 'scene.copy', id: sceneId, name: 'Kopie', npcs: false });
    const copy = itemsOf<Scene>(res.gm, 'scene')[0]!;
    expect(copy.regions.map((r) => r.targetId)).toEqual(['tor', null]);
  });

  it('kopiert ein ganzes Gebäude: Treppen führen in die Kopie, geteilter Bogen bleibt geteilt', async () => {
    const { run, g, sceneId, token, sheet } = await setup();
    const add = async (name: string) =>
      itemsOf<Scene>([await g.act({ type: 'scene.create', name }, isScene)], 'scene')[0]!.id;
    const [upstairs, cellar] = [await add('Oben'), await add('Keller')];
    const set = (id: string, regions: Region[], floor: number) =>
      srv.db
        .prepare("UPDATE scenes SET regions = ?, building = 'haus', floor = ? WHERE id = ?")
        .run(JSON.stringify(regions), floor, id);
    set(sceneId, [region('auf', 0, 'ab'), region('tief', 200, 'luke')], 0);
    set(upstairs, [region('ab', 0, 'auf')], 1);
    set(cellar, [region('luke', 0, 'tief')], -1);
    const guard = await sheet('Wache', null);
    const [t1, t2] = [await token('Wache'), await token('Wache oben')];
    srv.db.prepare('UPDATE tokens SET character_id = ?').run(guard.id);
    srv.db.prepare('UPDATE tokens SET scene_id = ? WHERE id = ?').run(upstairs, t2.id);
    const res = await run({
      type: 'scene.copy',
      id: sceneId,
      name: 'Haus 2',
      npcs: true,
      floors: [{ id: upstairs, name: 'Oben 2' }],
    });
    const [ground, top] = itemsOf<Scene>(res.gm, 'scene');
    expect([ground!.name, top!.name]).toEqual(['Haus 2', 'Oben 2']);
    expect([ground!.level!.floor, top!.level!.floor]).toEqual([0, 1]);
    expect(ground!.level!.building).toBe(top!.level!.building);
    expect(ground!.level!.building).not.toBe('haus');
    // Der Keller kam nicht mit: Seine Luke verliert ihr Ziel.
    expect(ground!.regions.map((r) => r.targetId)).toEqual([top!.regions[0]!.id, null]);
    expect(top!.regions[0]!.targetId).toBe(ground!.regions[0]!.id);
    const copies = itemsOf<Token>(res.gm, 'token');
    expect(copies.map((t) => t.sceneId)).toEqual([ground!.id, top!.id]);
    expect(copies.map((t) => t.id)).not.toContain(t1.id);
    expect(copies[0]!.characterId).toBe(copies[1]!.characterId);
    expect(copies[0]!.characterId).not.toBe(guard.id);
    expect(res.player.filter(isScene)).toEqual([]);
  });

  it('lehnt Stockwerke aus fremden Gebäuden ab', async () => {
    const { run, g, sceneId } = await setup();
    const made = await g.act({ type: 'scene.create', name: 'Stadt' }, isScene);
    const town = itemsOf<Scene>([made], 'scene')[0]!.id;
    const floors = [{ id: town, name: 'Stadt 2' }];
    const res = await run({ type: 'scene.copy', id: sceneId, name: 'X', npcs: false, floors });
    expect(res.gm.find(isError)).toMatchObject({ code: 'notSameBuilding' });
    expect(res.gm.some(isScene)).toBe(false);
  });

  it('kopiert NSC mit eigenem Bogen, aber keine Figuren der Spieler', async () => {
    const { run, token, sheet, sceneId, alexId, g } = await setup();
    const marga = await token('Marga');
    const margaSheet = await sheet('Marga', null);
    await run({ type: 'token.update', id: marga.id, characterId: margaSheet.id });
    await run({ type: 'token.update', id: marga.id, hp: 9, hpMax: 9 });
    srv.db
      .prepare('UPDATE tokens SET conditions = ? WHERE id = ?')
      .run('["prone","concentrating"]', marga.id);
    await token('Fass', { hidden: true });
    await token('Alrik', { ownerPlayerId: alexId });
    const pet = await token('Wolf');
    const petSheet = await sheet('Wolf', null);
    await run({ type: 'token.update', id: pet.id, characterId: petSheet.id });
    srv.db
      .prepare('UPDATE characters SET companion_of = ? WHERE id = ?')
      .run(margaSheet.id, petSheet.id);
    const ghost = await token('Geisterhand');
    srv.db.prepare("UPDATE tokens SET summon = '{}' WHERE id = ?").run(ghost.id);

    const res = await run({ type: 'scene.copy', id: sceneId, name: 'Kopie', npcs: true });
    const copy = itemsOf<Scene>(res.gm, 'scene')[0]!;
    const tokens = itemsOf<Token>(res.gm, 'token');
    expect(tokens.map((t) => [t.name, t.hidden, t.sceneId])).toEqual([
      ['Marga', false, copy.id],
      ['Fass', true, copy.id],
    ]);
    const sheets = itemsOf<Character>(res.gm, 'character');
    expect(sheets.map((c) => c.name)).toEqual(['Marga']);
    expect(sheets[0]!.id).not.toBe(margaSheet.id);
    expect(tokens[0]).toMatchObject({ characterId: sheets[0]!.id, hp: 9, conditions: ['prone'] });

    // Schaden in der Kopie trifft das Original nicht.
    await run({ type: 'token.update', id: tokens[0]!.id, hp: 2 });
    const hp = (id: string) =>
      (srv.db.prepare('SELECT hp FROM tokens WHERE id = ?').get(id) as { hp: number }).hp;
    expect([hp(tokens[0]!.id), hp(marga.id)]).toEqual([2, 9]);
    expect(g.messages.some(isError)).toBe(false);
  });

  it('kopiert Begegnungen und SL-Zeichnungen; ohne NSC nur die Karte', async () => {
    const { run, token, sceneId } = await setup();
    await token('Ork');
    await run({ type: 'encounter.create', sceneId, name: 'Hinterhalt' });
    const ins = srv.db.prepare(
      `INSERT INTO drawings (id, adventure_id, scene_id, author_id, kind, points, color, width)
       SELECT ?, adventure_id, id, ?, 'line', '[0,0,9,9]', '#ffffff', 4 FROM scenes WHERE id = ?`,
    );
    ins.run('z-gm', 'gm', sceneId);
    ins.run('z-p', 'spieler', sceneId);

    const full = await run({ type: 'scene.copy', id: sceneId, name: 'Voll', npcs: true });
    const id = itemsOf<Scene>(full.gm, 'scene')[0]!.id;
    expect(itemsOf<Encounter>(full.gm, 'encounter')).toMatchObject([
      { name: 'Hinterhalt', sceneId: id },
    ]);
    expect(itemsOf(full.gm, 'drawing')).toMatchObject([{ sceneId: id, authorId: 'gm' }]);

    const bare = await run({ type: 'scene.copy', id: sceneId, name: 'Leer', npcs: false });
    expect(itemsOf(bare.gm, 'token')).toEqual([]);
    expect(itemsOf(bare.gm, 'encounter')).toEqual([]);
    expect(itemsOf(bare.gm, 'drawing')).toHaveLength(1);
  });

  it('bleibt Spielern verborgen und ist ihnen verboten', async () => {
    const { run, a, token, sceneId } = await setup();
    await token('Ork');
    const res = await run({ type: 'scene.copy', id: sceneId, name: 'Geheim', npcs: true });
    expect(itemsOf(res.gm, 'scene')).toHaveLength(1);
    expect(res.player.filter((m) => m.type === 'upsert' || m.type === 'remove')).toEqual([]);
    const err = await a.act({ type: 'scene.copy', id: sceneId, name: 'X', npcs: true }, isError);
    expect(err).toMatchObject({ code: 'forbidden' });
  });

  it('meldet unbekannte Szenen', async () => {
    const { g } = await setup();
    const err = await g.act({ type: 'scene.copy', id: 'weg', name: 'X', npcs: true }, isError);
    expect(err).toMatchObject({ code: 'notFound' });
  });
});

describe('Abenteuer kopieren', () => {
  it('kopiert Inhalte und Dateien ohne Spieler, Protokoll und Termin', async () => {
    const { gm, adv, g, run, token, sheet, sceneId, alexId } = await setup();
    const png = await sharp({
      create: { width: 40, height: 30, channels: 3, background: '#446622' },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'karte.png');
    const asset = (await gm.request('POST', `/api/adventures/${adv.id}/assets`, form)).json.asset;
    await run({ type: 'scene.update', id: sceneId, mapAssetId: asset.id });
    const hero = await token('Alrik', { ownerPlayerId: alexId });
    const heroSheet = await sheet('Alrik', alexId);
    await run({ type: 'token.update', id: hero.id, characterId: heroSheet.id });
    await run({ type: 'chat.send', text: 'Hallo' } as ClientMessage);
    srv.db
      .prepare('UPDATE adventures SET schedule = ? WHERE id = ?')
      .run(
        JSON.stringify({ start: 1_800_000_000_000, minutes: 60, title: '', note: '', answers: {} }),
        adv.id,
      );

    for (const table of ['handouts', 'notes'])
      srv.db
        .prepare(
          `INSERT INTO ${table} (id, adventure_id, title, body, folder, updated_at) VALUES (?, ?, 'Brief', '', 'Akt 1', 1)`,
        )
        .run(`${table}-1`, adv.id);

    const res = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Vorlage' });
    expect(res.status).toBe(200);
    const copy = res.json.adventure as { id: string; name: string; inviteToken: string };
    expect(copy.name).toBe('Vorlage');
    expect(copy.id).not.toBe(adv.id);
    expect(copy.inviteToken).not.toBe(adv.inviteToken);

    const c = await Client.connect(srv.base, copy.id, gm);
    open.push(c);
    expect(c.state.players).toEqual([]);
    expect(c.state.messages).toEqual([]);
    expect(c.state.handouts).toMatchObject([{ title: 'Brief', folder: 'Akt 1' }]);
    expect(c.state.notes).toMatchObject([{ title: 'Brief', folder: 'Akt 1' }]);
    const row = srv.db.prepare('SELECT schedule FROM adventures WHERE id = ?').get(copy.id);
    expect(row).toMatchObject({ schedule: 'null' });
    const scene = c.state.scenes[0]!;
    expect(c.state.adventure.activeSceneId).toBe(scene.id);
    expect(scene.mapAssetId).toBe(c.state.assets[0]!.id);
    expect(scene.mapAssetId).not.toBe(asset.id);
    expect(c.state.characters).toMatchObject([{ name: 'Alrik', ownerPlayerId: null }]);
    expect(c.state.tokens[0]).toMatchObject({
      ownerPlayerId: null,
      characterId: c.state.characters[0]!.id,
    });
    // Die Kopie hat eigene Dateien: Original löschen schadet ihr nicht.
    expect(g.messages.some(isError)).toBe(false);
    expect((await gm.request('DELETE', `/api/adventures/${adv.id}`)).status).toBe(200);
    expect((await gm.get(`/api/assets/${scene.mapAssetId}`)).status).toBe(200);
  });

  it('überspringt fehlende Dateien und lehnt Fremde ab', async () => {
    const { gm, adv, alex } = await setup();
    srv.db
      .prepare(
        "INSERT INTO assets (id, adventure_id, kind, name, mime, file, created_at) VALUES ('weg', ?, 'audio', 'x', 'audio/mpeg', ?, 1)",
      )
      .run(adv.id, `${adv.id}/weg.mp3`);
    const ok = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    expect(ok.status).toBe(200);
    const dir = path.join(srv.dataDir, 'uploads', ok.json.adventure.id as string);
    expect(fs.readdirSync(dir)).toEqual([]);
    expect((await alex.post(`/api/adventures/${adv.id}/copy`, { name: 'K' })).status).toBe(401);
    expect((await gm.post(`/api/adventures/${adv.id}/copy`, { name: ' ' })).status).toBe(400);
  });
});
