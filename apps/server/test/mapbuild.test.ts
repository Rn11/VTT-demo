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
});
