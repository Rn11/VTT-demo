import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { parseUvtt, polylineWalls, uvttColor } from '../src/uvtt';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

async function sampleUvtt(extra: Record<string, unknown> = {}) {
  const png = await sharp({
    create: { width: 400, height: 300, channels: 3, background: '#556677' },
  })
    .png()
    .toBuffer();
  return {
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 4, y: 3 }, pixels_per_grid: 100 },
    // Raum mit Lücke für die Tür; im zweiten Zug liegt (2,1) auf der Geraden und fällt weg.
    line_of_sight: [
      [
        { x: 1, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: 3 },
        { x: 4, y: 3 },
        { x: 4, y: 0 },
        { x: 3, y: 0 },
      ],
      [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 3, y: 1 },
      ],
    ],
    portals: [
      {
        position: { x: 2, y: 0 },
        bounds: [
          { x: 1, y: 0 },
          { x: 3, y: 0 },
        ],
        rotation: 0,
        closed: true,
        freestanding: false,
      },
    ],
    lights: [
      { position: { x: 2, y: 2 }, range: 4, intensity: 1, color: 'ffff8800', shadows: true },
    ],
    environment: { baked_lighting: false, ambient_light: 'ff000000' },
    image: png.toString('base64'),
    ...extra,
  };
}

const upload = async (json: unknown, name = 'Gruft.dd2vtt') => {
  const form = new FormData();
  form.append('file', new Blob([JSON.stringify(json)], { type: 'application/octet-stream' }), name);
  return form;
};

describe('UVTT-Parser', () => {
  it('fasst Wandzüge zu Strecken zusammen, Ecken auf einer Geraden fallen weg', () => {
    expect(
      polylineWalls([
        [0, 0],
        [50, 0],
        [100, 0],
        [100, 100],
      ]),
    ).toEqual([
      [0, 0, 100, 0],
      [100, 0, 100, 100],
    ]);
    // Umkehr auf derselben Geraden bleibt eine Ecke.
    expect(
      polylineWalls([
        [0, 0],
        [100, 0],
        [50, 0],
      ]),
    ).toHaveLength(2);
  });

  it('liest Farben im ARGB- und RGB-Format', () => {
    expect(uvttColor('ffff8800')).toBe('#ff8800');
    expect(uvttColor('#A0B0C0')).toBe('#a0b0c0');
    expect(uvttColor('rot')).toBeNull();
  });

  it('rechnet Raster, Wände, Türen, Lichter und Dunkelheit um', async () => {
    const map = parseUvtt(JSON.stringify(await sampleUvtt()));
    expect([map.width, map.height, map.gridSize]).toEqual([400, 300, 100]);
    expect(map.walls).toContainEqual([0, 0, 0, 300]);
    expect(map.walls).toContainEqual([100, 100, 300, 100]);
    expect(map.walls).toHaveLength(6);
    expect(map.doors).toEqual([
      { id: expect.any(String), x1: 100, y1: 0, x2: 300, y2: 0, open: false },
    ]);
    // Reichweite 4 = Rand des dämmrigen Lichts → 2 Felder helles Licht.
    expect(map.lights).toMatchObject([{ x: 200, y: 200, radius: 2, color: '#ff8800', on: true }]);
    expect(map.darkness).toBe(1);
  });

  it('weist kaputte Dateien ab', async () => {
    expect(() => parseUvtt('kein json')).toThrow(/gültige Universal-VTT/);
    expect(() => parseUvtt(JSON.stringify({ image: 'x' }))).toThrow(/gültige Universal-VTT/);
    const many = Array.from({ length: 1001 }, (_, i) => [
      { x: 0, y: i / 1000 },
      { x: 1, y: i / 1000 },
    ]);
    expect(() => parseUvtt(JSON.stringify({ ...sampleUvttSync(), line_of_sight: many }))).toThrow(
      /Zu viele Wände/,
    );
  });
});

/** Minimale gültige Datei ohne echtes Bild (nur für Parser-Fehler). */
function sampleUvttSync() {
  return {
    resolution: { map_size: { x: 4, y: 3 }, pixels_per_grid: 100 },
    image: Buffer.alloc(32, 1).toString('base64'),
  };
}

let srv: Server;
beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  await srv.close();
});

describe('UVTT-Import', () => {
  it('legt eine Szene mit Karte, Wänden, Tür und festem Licht an', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const r = await gm.post(`/api/adventures/${adv.id}/uvtt`, await upload(await sampleUvtt()));
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ walls: 6, doors: 1, lights: 1 });
    const c = await Client.connect(srv.base, adv.id, gm);
    const scene = c.state.scenes.find((s) => s.id === r.json.sceneId)!;
    const tokens = c.state.tokens.filter((t) => t.sceneId === r.json.sceneId);
    c.close();
    // Spieler sehen die neue Karte erst, wenn die SL sie zeigt.
    expect(c.state.adventure.activeSceneId).toBeNull();
    expect(scene.name).toBe('Gruft');
    expect([scene.mapWidth, scene.mapHeight, scene.gridSize]).toEqual([400, 300, 100]);
    expect(scene.walls).toHaveLength(6);
    expect(scene.doors[0]!.open).toBe(false);
    expect(scene.darkness).toBe(1);
    expect(scene.mapAssetId).toBeTruthy();
    expect(tokens).toEqual([]);
    expect(scene.lights).toMatchObject([{ x: 200, y: 200, radius: 2, color: '#ff8800' }]);
  });

  it('weist kaputte Dateien und Spieler ab', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const bad = await gm.post(`/api/adventures/${adv.id}/uvtt`, await upload({ hallo: 1 }));
    expect(bad.status).toBe(400);
    expect(bad.json.code).toBe('uvttInvalid');
    const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const p = await player.post(`/api/adventures/${adv.id}/uvtt`, await upload(await sampleUvtt()));
    expect(p.status).toBe(401);
  });
});
