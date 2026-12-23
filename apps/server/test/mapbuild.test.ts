import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emptyLayout } from '../../../packages/shared/src/mapgen/layout';
import { addProp, room, toggleDoor } from '../../../packages/shared/src/mapgen/edit';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  await srv.close();
});

const GOBLIN = 'srd-m-goblin';

const sampleLayout = () => {
  let l = room(emptyLayout(10, 8), 1, 1, 6, 5, 'stone');
  l = toggleDoor(l, 3, 1);
  return addProp(l, 'table', 3.5, 3.5);
};

describe('Karten-Baukasten', () => {
  it('legt aus dem Bauplan eine Szene mit Karte, Wänden und Tür an', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const r = await gm.post(`/api/adventures/${adv.id}/maps`, {
      name: 'Gebaut',
      layout: sampleLayout(),
    });
    expect(r.status).toBe(200);
    expect(r.json.created).toBe(true);
    const c = await Client.connect(srv.base, adv.id, gm);
    const scene = c.state.scenes.find((s) => s.id === r.json.sceneId)!;
    c.close();
    expect([scene.mapWidth, scene.mapHeight, scene.gridSize]).toEqual([700, 560, 70]);
    expect(scene.walls.length).toBeGreaterThanOrEqual(4);
    expect(scene.doors).toHaveLength(1);
    expect(scene.mapAssetId).toBeTruthy();
    const layout = await gm.get(`/api/adventures/${adv.id}/scenes/${r.json.sceneId}/layout`);
    expect(layout.json.layout.w).toBe(10);

    // Aktualisieren ersetzt Wände/Türen derselben Szene.
    const again = await gm.post(`/api/adventures/${adv.id}/maps`, {
      name: 'Gebaut 2',
      layout: emptyLayout(6, 6, 'grass'),
      sceneId: r.json.sceneId,
    });
    expect(again.json).toEqual({ sceneId: r.json.sceneId, created: false });
    const l2 = await gm.get(`/api/adventures/${adv.id}/scenes/${r.json.sceneId}/layout`);
    expect(l2.json.layout.tiles).toBe('g'.repeat(36));
  });

  it('weist ungültige Baupläne und Spieler ab', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const bad = await gm.post(`/api/adventures/${adv.id}/maps`, {
      name: 'X',
      layout: { ...emptyLayout(5, 5), tiles: 'x' },
    });
    expect(bad.status).toBe(400);
    const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const p = await player.post(`/api/adventures/${adv.id}/maps`, {
      name: 'X',
      layout: emptyLayout(5, 5),
    });
    expect(p.status).toBe(401);
    const peek = await player.get(`/api/adventures/${adv.id}/scenes/abc/layout`);
    expect(peek.status).toBe(401);
  });

  const withContent = () => ({
    ...toggleDoor(sampleLayout(), 5, 5, 'stone', 'secret'),
    items: [
      {
        ...{ kind: 'trap', x: 2, y: 2, name: 'Fallgrube', ability: 'dex', dc: 12 },
        ...{ damage: '2d6', damageType: 'bludgeoning', condition: 'prone' },
      },
      {
        ...{ kind: 'loot', x: 4, y: 2, name: 'Truhe', coins: 20 },
        items: [{ name: 'Heiltrank', qty: 2, note: '', stats: { roll: '2d4+2' } }],
      },
      { kind: 'encounter', x: 3, y: 3, name: 'Wache', groups: [{ entryId: GOBLIN, count: 2 }] },
    ],
  });

  it('legt Fallen, Beute und Begegnungen verborgen in der Szene an, nur einmal', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const r = await gm.post(`/api/adventures/${adv.id}/maps`, {
      name: 'Verlies',
      layout: withContent(),
    });
    expect(r.status).toBe(200);
    const { sceneId } = r.json;
    const c = await Client.connect(srv.base, adv.id, gm);
    const scene = c.state.scenes.find((s) => s.id === sceneId)!;
    expect(scene.darkness).toBe(1);
    expect(scene.regions).toMatchObject([
      { name: 'Fallgrube', effect: 'trap', visible: false, trap: { dc: 12, armed: true } },
    ]);
    expect(scene.loot).toMatchObject([
      {
        title: 'Truhe',
        state: 'hidden',
        coins: 20,
        x: 315,
        y: 175,
        items: [{ qty: 2, stats: { roll: '2d4+2' } }],
      },
    ]);
    expect(scene.doors.find((d) => d.kind === 'secret')).toMatchObject({ findDc: 13 });
    const encounters = c.state.encounters.filter((e) => e.sceneId === sceneId);
    expect(encounters).toMatchObject([
      { name: 'Wache', groups: [{ entryId: GOBLIN, count: 2, hidden: true, x: 245, y: 245 }] },
    ]);
    expect(encounters[0]!.groups[0]!.assetId).toBeTruthy();

    // Der Bauplan behält den Inhalt nicht: Aktualisieren verdoppelt nichts.
    const saved = await gm.get(`/api/adventures/${adv.id}/scenes/${sceneId}/layout`);
    expect(saved.json.layout.items).toBeUndefined();
    await gm.post(`/api/adventures/${adv.id}/maps`, {
      ...{ name: 'Verlies', layout: saved.json.layout, sceneId },
    });
    c.close();
    const again = await Client.connect(srv.base, adv.id, gm);
    const now = again.state.scenes.find((s) => s.id === sceneId)!;
    expect([now.regions.length, now.loot.length, now.darkness]).toEqual([1, 1, 1]);
    expect(again.state.encounters.filter((e) => e.sceneId === sceneId)).toHaveLength(1);
    again.close();

    // Spieler auf der Szene sehen weder Falle, Truhe, Begegnung noch Geheimtür.
    const p = await Client.connect(srv.base, adv.id, player);
    expect(p.state.scenes.map((s) => s.id)).toEqual([sceneId]);
    const raw = JSON.stringify(p.state);
    p.close();
    for (const secret of ['Fallgrube', 'Heiltrank', 'Wache', '"secret"', 'findDc'])
      expect(raw).not.toContain(secret);
  });

  it('dunkelt neue Karten mit Geheimtür auch ohne Inhalt ab', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    for (const [name, layout] of [
      ['geheim', toggleDoor(sampleLayout(), 5, 5, 'stone', 'secret')],
      ['offen', sampleLayout()],
    ] as const)
      await gm.post(`/api/adventures/${adv.id}/maps`, { name, layout });
    const c = await Client.connect(srv.base, adv.id, gm);
    expect(c.state.scenes.map((s) => [s.name, s.darkness])).toEqual([
      ['geheim', 1],
      ['offen', 0],
    ]);
    c.close();
  });

  it('meldet Spielern beim Speichern keinen verborgenen Inhalt', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const p = await Client.connect(srv.base, adv.id, player);
    await gm.post(`/api/adventures/${adv.id}/maps`, { name: 'Verlies', layout: withContent() });
    const raw = JSON.stringify([p.state, await p.settle(0)]);
    expect(raw).toContain('Verlies');
    p.close();
    for (const secret of ['Fallgrube', 'Heiltrank', 'Wache', '"secret"', 'findDc'])
      expect(raw).not.toContain(secret);
  });

  it('weist unbekannte Monster und kaputte Würfel ab, ohne eine Szene anzulegen', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const layout = withContent();
    const [trap, , encounter] = layout.items;
    const post = (items: unknown[]) =>
      gm.post(`/api/adventures/${adv.id}/maps`, { name: 'X', layout: { ...layout, items } });
    const unknown = await post([{ ...encounter, groups: [{ entryId: 'nix', count: 1 }] }]);
    expect(unknown.status).toBe(400);
    expect((await post([{ ...trap, damage: 'viel' }])).status).toBe(400);
    const c = await Client.connect(srv.base, adv.id, gm);
    expect(c.state.scenes.some((s) => s.name === 'X')).toBe(false);
    c.close();
  });
});
