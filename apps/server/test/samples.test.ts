import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { dungeonSvg, tokenSvg, type SampleToken } from '../src/samples';

describe('Beispielinhalte', () => {
  it('Beispielkarte ist gleichbleibend und lässt sich rendern', async () => {
    expect(dungeonSvg()).toBe(dungeonSvg());
    const meta = await sharp(Buffer.from(dungeonSvg())).metadata();
    expect([meta.width, meta.height]).toEqual([1400, 980]);
  });

  it.each<SampleToken>(['hero', 'monster', 'npc', 'dwarf', 'skeleton'])(
    'Figurenbild %s lässt sich rendern',
    async (kind) => {
      const meta = await sharp(Buffer.from(tokenSvg(kind)))
        .png()
        .toBuffer()
        .then((b) => sharp(b).metadata());
      expect([meta.width, meta.height]).toEqual([256, 256]);
    },
  );
});
