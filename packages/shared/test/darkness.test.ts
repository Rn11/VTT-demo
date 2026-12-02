import { describe, expect, it } from 'vitest';
import { DARK_BURN_MIN, darkKey, isDarkBurned, litCircles } from '../src/darkness';

const scene = { id: 's1', gridSize: 50, darkness: 1 };
const tok = (x: number, light: number, sceneId = 's1') => ({ sceneId, x, y: 100, size: 1, light });

describe('Dunkelheit einbrennen', () => {
  it('brennt erst ab der Schwelle ein', () => {
    expect(isDarkBurned({ darkness: DARK_BURN_MIN })).toBe(true);
    expect(isDarkBurned({ darkness: DARK_BURN_MIN - 0.01 })).toBe(false);
    expect(darkKey({ darkness: 0.5 }, litCircles(scene, [tok(10, 2)]))).toBe('');
  });

  it('nimmt nur leuchtende Figuren dieser Szene, Radius = doppeltes helles Licht', () => {
    const lit = litCircles(scene, [tok(300, 2), tok(10, 0), tok(20, 3, 'andere')]);
    // hell: 2 Felder * 50 + halbe Figur 25 = 125, dämmrig doppelt
    expect(lit).toEqual([{ x: 300, y: 100, r: 250 }]);
  });

  it('ändert den Schlüssel, wenn ein Licht wandert, sonst nicht', () => {
    const a = darkKey(scene, litCircles(scene, [tok(300, 2)]));
    expect(darkKey(scene, litCircles(scene, [tok(300, 2), tok(10, 0)]))).toBe(a);
    expect(darkKey(scene, litCircles(scene, [tok(320, 2)]))).not.toBe(a);
  });
});
