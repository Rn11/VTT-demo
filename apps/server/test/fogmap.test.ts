import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { foggedMap, fogMaskSvg } from '../src/fogmap';
import type { Scene } from '@vtt/shared';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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
