import { describe, expect, it, vi } from 'vitest';
import { HP_ARC, hpNotches, hpPatternColor } from '../src/components/map/tokenArt';
import {
  onReadabilityChange,
  parseTextSize,
  textScale,
  usePatterns,
  useTextSize,
} from '../src/lib/readability';

describe('Schriftgröße', () => {
  it('nimmt nur bekannte Werte aus dem Speicher', () => {
    expect(parseTextSize('huge')).toBe('huge');
    expect(parseTextSize(null)).toBe('normal');
    expect(parseTextSize('riesig')).toBe('normal');
  });

  it('meldet Änderungen, bis man sich abmeldet', () => {
    const fn = vi.fn();
    const off = onReadabilityChange(fn);
    useTextSize.getState().set('large');
    expect(textScale()).toBe(1.15);
    usePatterns.getState().set(true);
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    useTextSize.getState().set('normal');
    usePatterns.getState().set(false);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('LP-Bogen mit Muster', () => {
  it('trennt die Stufen über die Dichte der Kerben, nicht nur über Farbe', () => {
    expect(hpNotches(1)).toEqual([]);
    expect(hpNotches(0)).toEqual([]);
    const [half, low] = [hpNotches(0.5), hpNotches(0.25)];
    expect(low[1]! - low[0]!).toBeLessThan(half[1]! - half[0]!);
    expect(new Set([1, 0.5, 0.25].map(hpPatternColor)).size).toBe(3);
  });

  it('kerbt nur den gefüllten Teil', () => {
    for (const share of [0.01, 0.1, 0.25, 0.4, 0.5]) {
      const end = HP_ARC.start + (HP_ARC.end - HP_ARC.start) * share;
      for (const a of hpNotches(share)) expect(a).toBeLessThan(end);
    }
  });
});
