import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { foggedMap, fogMaskSvg, maskLayers } from '../src/fogmap';
import type { Scene } from '@vtt/shared';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('Dunkelmaske mit Wänden', () => {
  const px = async (layers: string[], x: number, y: number) => {
    const { data } = await sharp({
      create: { width: 100, height: 100, channels: 3, background: '#fff' },
    })
      .composite(layers.map((l) => ({ input: Buffer.from(l), blend: 'multiply' as const })))
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return data[y * 100 + x]!;
  };
  const off = { enabled: false, shapes: [] };
  const map = { mapWidth: 100, mapHeight: 100 };
  // Wand senkrecht bei x = 50; Licht links, reicht über die ganze Karte.
  const walls: [number, number, number, number][] = [[50, -10, 50, 110]];
  const lights = [{ x: 20, y: 50, r: 200 }];

  it('Licht endet an der Wand', async () => {
    const svg = maskLayers(off, map, 100, 100, { lights, walls, eyes: [] });
    expect(await px(svg, 30, 50)).toBe(255);
    expect(await px(svg, 80, 50)).toBe(0);
  });

  it('Sichtlinien: was keine eigene Figur sieht, bleibt schwarz', async () => {
    const open = { lights: [{ x: 50, y: 50, r: 200 }], walls: [] as typeof walls, eyes: [] };
    expect(await px(maskLayers(off, map, 100, 100, open), 90, 50)).toBe(255);
    // Licht auf der Wand (beidseitig), Auge links: rechts dunkel.
    const both = {
      lights: [
        { x: 50, y: 50, r: 200 },
        { x: 80, y: 50, r: 200 },
      ],
      walls,
      eyes: [{ x: 20, y: 50 }],
    };
    const svg = maskLayers(off, map, 100, 100, both);
    expect(await px(svg, 30, 50)).toBe(255);
    expect(await px(svg, 80, 50)).toBe(0);
  });
});

describe('Nebelmaske', () => {
  it('nutzt evenodd und begrenzt Koordinaten', () => {
    const svg = fogMaskSvg(
      { enabled: true, shapes: [{ op: 'reveal', points: [0, 0, 1e30, 0, 0, 10] }] },
      { mapWidth: 100, mapHeight: 100 },
      200,
      200,
    );
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg).not.toContain('e+');
    expect(svg).toContain('1000000.0,0.0');
  });

  it('zeichnet Pinselstriche als runde Linie bzw. Kreis', () => {
    const svg = fogMaskSvg(
      {
        enabled: true,
        shapes: [
          { op: 'reveal', points: [0, 0, 50, 0], brush: 10 },
          { op: 'hide', points: [5, 5], brush: 4 },
        ],
      },
      { mapWidth: 100, mapHeight: 100 },
      200,
      400,
    );
    expect(svg).toContain('<g transform="scale(2.000000 4.000000)">');
    expect(svg).toContain(
      '<polyline points="0.0,0.0 50.0,0.0" fill="none" stroke="#fff" stroke-width="20.0"',
    );
    expect(svg).toContain('<circle cx="5.0" cy="5.0" r="4.0" fill="#000"/>');
  });

  it('macht auch durchsichtige Bereiche unter dem Nebel deckend schwarz', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fog-'));
    const file = path.join(dir, 'map.png');
    // Halb durchsichtiges, rotes Bild.
    await sharp({
      create: {
        width: 20,
        height: 20,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 0.5 },
      },
    })
      .png()
      .toFile(file);
    const scene = { mapWidth: 20, mapHeight: 20 } as Scene;
    const buf = await foggedMap(file, { enabled: true, shapes: [] }, scene);
    const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
    const px = Array.from(data.subarray(0, info.channels));
    expect(px.slice(0, 3)).toEqual([0, 0, 0]);
    if (info.channels === 4) expect(px[3]).toBe(255);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
