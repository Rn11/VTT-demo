import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  await srv.close();
});

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const png = await sharp({
    create: { width: 300, height: 200, channels: 3, background: '#556677' },
  })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'a.png');
  const { asset } = (await gm.post(`/api/adventures/${adv.id}/assets`, form)).json;
  return { gm, adv, assetId: asset.id as string };
}

describe('Szene aus einem Kartenbild', () => {
  it('übernimmt Name, Bildmaß und Raster', async () => {
    const { gm, adv, assetId } = await setup();
    const body = { name: 'Mühle', mapAssetId: assetId, gridSize: 10.5, gridOffsetX: 3 };
    const r = await gm.post(`/api/adventures/${adv.id}/scenes`, body);
    expect(r.status).toBe(200);
    const c = await Client.connect(srv.base, adv.id, gm);
    c.close();
    expect(c.state.scenes.find((s) => s.id === r.json.sceneId)).toMatchObject({
      name: 'Mühle',
      mapAssetId: assetId,
      mapWidth: 300,
      mapHeight: 200,
      gridSize: 10.5,
      gridOffsetX: 3,
      gridOffsetY: 0,
      walls: [],
      darkness: 0,
    });
  });

  it('bleibt für Spieler verborgen, auch als erste Szene, bis die SL sie zeigt', async () => {
    const { gm, adv, assetId } = await setup();
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const p = await Client.connect(srv.base, adv.id, alex);
    const g = await Client.connect(srv.base, adv.id, gm);
    const { sceneId } = (
      await gm.post(`/api/adventures/${adv.id}/scenes`, { name: 'Geheim', mapAssetId: assetId })
    ).json;
    await g.settle(0);
    expect(g.messages.some((m) => m.type === 'upsert' && m.kind === 'scene')).toBe(true);
    const heard = JSON.stringify(p.messages);
    expect(heard).not.toContain(sceneId);
    expect(heard).not.toContain('Geheim');
    expect(heard).not.toContain(assetId);
    const again = await Client.connect(srv.base, adv.id, alex);
    expect(again.state.scenes).toEqual([]);
    expect(JSON.stringify(again.state)).not.toContain(assetId);
    expect(again.state.adventure.activeSceneId).toBeNull();
    g.send({ type: 'scene.activate', id: sceneId });
    await g.settle(g.messages.length);
    const shown = await Client.connect(srv.base, adv.id, alex);
    expect(shown.state.scenes.map((s) => s.id)).toEqual([sceneId]);
    for (const c of [p, g, again, shown]) c.close();
  });

  it('weist Spieler, fremde Bilder und unsinnige Raster ab', async () => {
    const { gm, adv, assetId } = await setup();
    const url = `/api/adventures/${adv.id}/scenes`;
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    expect((await alex.post(url, { name: 'X', mapAssetId: assetId })).status).toBe(401);
    expect((await gm.post(url, { name: 'X', mapAssetId: assetId, gridSize: 2 })).status).toBe(400);
    const other = await createAdventure(gm);
    const foreign = await gm.post(`/api/adventures/${other.id}/scenes`, {
      name: 'X',
      mapAssetId: assetId,
    });
    expect(foreign.status).toBe(404);
  });
});
