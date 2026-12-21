import { describe, expect, it } from 'vitest';
import { animationSize } from '../src/components/map/AnimationPool';

describe('Zielgröße bewegter Bilder', () => {
  it('verkleinert auf die größte Kante, vergrößert nie', () => {
    expect(animationSize(4000, 2000, 2048)).toEqual([2048, 1024]);
    expect(animationSize(320, 240, 2048)).toEqual([320, 240]);
  });

  it('bleibt mindestens einen Pixel groß', () => {
    expect(animationSize(5000, 1, 512)).toEqual([512, 1]);
  });
});
