import { describe, expect, it } from 'vitest';
import { cameraHeightFor, DICE_SIZE_DEFAULT } from '../src/lib/dice3d';

describe('Würfelgröße', () => {
  it('groß = Kamera nah, klein = Kamera weit weg', () => {
    expect(cameraHeightFor(1)).toBeLessThan(cameraHeightFor(0));
    expect(cameraHeightFor(DICE_SIZE_DEFAULT)).toBeGreaterThan(cameraHeightFor(1));
  });

  it('begrenzt unsinnige Werte', () => {
    expect(cameraHeightFor(5)).toBe(cameraHeightFor(1));
    expect(cameraHeightFor(-2)).toBe(cameraHeightFor(0));
    expect(cameraHeightFor(Number.NaN)).toBe(cameraHeightFor(DICE_SIZE_DEFAULT));
  });
});
