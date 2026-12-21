import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { animationSize } from '../src/components/map/AnimationPool';
import { isAnimatedFile } from '../src/lib/animatedFile';

describe('Zielgröße bewegter Bilder', () => {
  it('verkleinert auf die größte Kante, vergrößert nie', () => {
    expect(animationSize(4000, 2000, 2048)).toEqual([2048, 1024]);
    expect(animationSize(320, 240, 2048)).toEqual([320, 240]);
  });

  it('bleibt mindestens einen Pixel groß', () => {
    expect(animationSize(5000, 1, 512)).toEqual([512, 1]);
  });
});

describe('Bewegte Dateien erkennen (Zuschnitt überspringen)', () => {
  const webp = async (pages: number) => {
    const raw = { width: 8, height: 8 * pages, channels: 3 as const, pageHeight: 8 };
    const px = Buffer.alloc(8 * 8 * pages * 3, 0);
    px.fill(255, 0, 8 * 8 * 3);
    const data = await sharp(px, { raw }).webp().toBuffer();
    return new Blob([new Uint8Array(data)], { type: 'image/webp' });
  };

  it('unterscheidet animiertes von stehendem WebP', async () => {
    expect(await isAnimatedFile(await webp(2))).toBe(true);
    expect(await isAnimatedFile(await webp(1))).toBe(false);
  });

  it('nimmt Videos immer, PNG nie', async () => {
    expect(await isAnimatedFile(new Blob([], { type: 'video/webm' }))).toBe(true);
    expect(await isAnimatedFile(new Blob([], { type: 'image/png' }))).toBe(false);
  });
});
