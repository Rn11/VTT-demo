import { describe, expect, it } from 'vitest';
import { LABEL_MAX_BOOST, LABEL_MIN_PX, fitName, labelBoost } from '../src/components/map/nameTag';

describe('Namensschild-Größe', () => {
  it('bleibt bei normalem Zoom unverändert', () => {
    expect(labelBoost(12, 1)).toBe(1);
    expect(labelBoost(10, 2)).toBe(1);
  });

  it('wächst beim Herauszoomen, damit es lesbar bleibt', () => {
    const boost = labelBoost(10, 0.6);
    expect(10 * 0.6 * boost).toBeCloseTo(LABEL_MIN_PX);
  });

  it('wächst mit der gewählten Schriftgröße', () => {
    expect(labelBoost(12, 1, 1.3)).toBeCloseTo(1.3);
    expect(10 * 0.6 * labelBoost(10, 0.6, 1.3)).toBeCloseTo(LABEL_MIN_PX * 1.3);
  });

  it('ist nach oben begrenzt und robust gegen Unsinn', () => {
    expect(labelBoost(10, 0.01)).toBe(LABEL_MAX_BOOST);
    expect(labelBoost(0, 1)).toBe(1);
    expect(labelBoost(10, Number.NaN)).toBe(1);
  });
});

describe('fitName', () => {
  const measure = (s: string) => s.length * 10;

  it('lässt kurze Namen unverändert', () => {
    expect(fitName('Bo', 100, measure)).toBe('Bo');
  });

  it('kürzt lange Namen mit Auslassungszeichen auf die Breite', () => {
    const out = fitName('Brakka Eisenfaust', 80, measure);
    expect(out).toBe('Brakka…');
    expect(measure(out)).toBeLessThanOrEqual(80);
  });

  it('behält mindestens ein Zeichen', () => {
    expect(fitName('Zyx', 1, measure)).toBe('Z…');
  });
});
