import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Scene, ServerMessage } from '@vtt/shared';
import { emptyLayout } from '../../../packages/shared/src/mapgen/layout';
import { openDb } from '../src/db';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];
const connect = async (...args: Parameters<typeof Client.connect>) => {
  const c = await Client.connect(...args);
  open.push(c);
  return c;
};

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
const isError = (m: ServerMessage) => m.type === 'error';
const itemOf = (m: ServerMessage) => (m as { item: Scene }).item;
const ALIGNED = { gridSize: 69.8, gridOffsetX: 12.5, gridOffsetY: 33 };

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const g = await connect(srv.base, adv.id, gm);
  const scene = itemOf(await g.act({ type: 'scene.create', name: 'Höhle' }, isScene));
  return { gm, adv, g, scene };
}

describe('Rasterversatz', () => {
  it('beginnt bei 0, wird gespeichert und lässt sich zurücknehmen', async () => {
    const { g, scene } = await setup();
    expect(scene).toMatchObject({ gridOffsetX: 0, gridOffsetY: 0 });
    const set = await g.act({ type: 'scene.update', id: scene.id, ...ALIGNED }, isScene);
    expect(itemOf(set)).toMatchObject(ALIGNED);
    const undone = await g.act({ type: 'history.undo' }, isScene);
    expect(itemOf(undone)).toMatchObject({
      gridSize: scene.gridSize,
      gridOffsetX: 0,
      gridOffsetY: 0,
    });
  });

  it('weist ungültige Werte und Spieler ab', async () => {
    const { adv, g, scene } = await setup();
    for (const bad of [{ gridOffsetX: -1 }, { gridOffsetY: 5000 }, { gridSize: 9.9 }])
      expect((await g.act({ type: 'scene.update', id: scene.id, ...bad }, isError)).type).toBe(
        'error',
      );
    const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const p = await connect(srv.base, adv.id, player);
    const res = await p.act({ type: 'scene.update', id: scene.id, gridOffsetX: 5 }, isError);
    expect(res.type).toBe('error');
  });

  it('bleibt bei Export und Import erhalten', async () => {
    const { gm, adv, g, scene } = await setup();
    await g.act({ type: 'scene.update', id: scene.id, ...ALIGNED }, isScene);
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append('file', new Blob([await exp.raw.arrayBuffer()]), 'export.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const after = await connect(srv.base, imp.json.adventure.id, gm);
    expect(after.state.scenes.find((s) => s.name === 'Höhle')).toMatchObject(ALIGNED);
  });

  it('Karten-Baukasten setzt den Versatz zurück', async () => {
    const { gm, adv, g, scene } = await setup();
    await g.act({ type: 'scene.update', id: scene.id, ...ALIGNED }, isScene);
    const res = await gm.post(`/api/adventures/${adv.id}/maps`, {
      name: 'Gebaut',
      layout: emptyLayout(6, 6),
      sceneId: scene.id,
    });
    expect(res.status).toBe(200);
    const c = await connect(srv.base, adv.id, gm);
    expect(c.state.scenes.find((s) => s.id === scene.id)).toMatchObject({
      gridSize: 70,
      gridOffsetX: 0,
      gridOffsetY: 0,
    });
  });
});

it('Migration: bestehende Szenen bekommen Versatz 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vtt-grid-'));
  try {
    const old = openDb(dir);
    old.exec('ALTER TABLE scenes DROP COLUMN grid_offset_x');
    old.exec('ALTER TABLE scenes DROP COLUMN grid_offset_y');
    old.exec('PRAGMA foreign_keys = OFF');
    old.exec("INSERT INTO scenes (id, adventure_id, name) VALUES ('s', 'a', 'Alt')");
    old.close();
    const db = openDb(dir);
    expect({ ...db.prepare('SELECT grid_offset_x, grid_offset_y FROM scenes').get() }).toEqual({
      grid_offset_x: 0,
      grid_offset_y: 0,
    });
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
