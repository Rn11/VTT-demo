import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { PROP_KINDS, seededRandom } from '../../../packages/shared/src/mapgen/layout';
import { propDefs, propSvg } from '../../../packages/shared/src/mapgen/props';

/** Alle Objektarten auf einem 10×10-Raster (je Objekt eigene Zelle, Teppich zuerst). */
function propsPreviewSvg(): string {
  const rnd = seededRandom(7);
  const pos: Record<string, [number, number]> = {
    rug: [1.5, 2],
    bed: [3.5, 1.5],
    fountain: [8.6, 8.4],
    tree: [8, 2],
  };
  let i = 0;
  const items = PROP_KINDS.map((k) => {
    const [x, y] = pos[k] ?? [0.8 + (i % 5) * 1.4, 4.3 + Math.floor(i++ / 5) * 1.4];
    return propSvg({ k, x, y }, rnd);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="700"><defs>${propDefs()}</defs><rect width="700" height="700" fill="#6f6658"/>${items.join('')}</svg>`;
}

describe('Objekt-SVG rendern', () => {
  it('sharp rendert alle Objekte', async () => {
    const png = await sharp(Buffer.from(propsPreviewSvg())).png().toBuffer();
    // Vorschau zum Ansehen: PROPS_PREVIEW=/pfad.png npx vitest run …
    const out = process.env.PROPS_PREVIEW;
    if (out) await sharp(png).toFile(out);
    const meta = await sharp(png).metadata();
    expect(meta.width).toBe(700);
    expect(meta.height).toBe(700);
  });
});
