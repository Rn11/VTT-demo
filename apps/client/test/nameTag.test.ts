import { describe, expect, it } from 'vitest';
import { LABEL_MAX_BOOST, LABEL_MIN_PX, labelBoost } from '../src/components/map/nameTag';

describe('Namensschild-Größe', () => {
  it('bleibt bei normalem Zoom unverändert', () => {
    expect(labelBoost(12, 1)).toBe(1);
    expect(labelBoost(10, 2)).toBe(1);
  });

  it('wächst beim Herauszoomen, damit es lesbar bleibt', () => {
    const boost = labelBoost(10, 0.6);
    expect(10 * 0.6 * boost).toBeCloseTo(LABEL_MIN_PX);
  });

  it('ist nach oben begrenzt und robust gegen Unsinn', () => {
    expect(labelBoost(10, 0.01)).toBe(LABEL_MAX_BOOST);
    expect(labelBoost(0, 1)).toBe(1);
    expect(labelBoost(10, Number.NaN)).toBe(1);
  });
});
