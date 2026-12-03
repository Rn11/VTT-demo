import { describe, expect, it } from 'vitest';
import { PROP_KINDS, seededRandom } from '../src/mapgen/layout';
import { PROP_FOOTPRINT, PROP_UNDER, propDefs, propSvg } from '../src/mapgen/props';

describe('Karten-Objekte (props)', () => {
  it('zeichnet jede Objektart', () => {
    for (const k of PROP_KINDS) {
      const svg = propSvg({ k, x: 2, y: 3 }, seededRandom(1));
      expect(svg, k).toMatch(/^<g transform="translate\(140 210\)">/);
      expect(svg.length, k).toBeGreaterThan(100);
      expect(PROP_FOOTPRINT[k], k).toBeGreaterThan(0);
    }
  });

  it('ist deterministisch bei gleichem Samen', () => {
    for (const k of PROP_KINDS) {
      expect(propSvg({ k, x: 1, y: 1, r: 1 }, seededRandom(42))).toBe(
        propSvg({ k, x: 1, y: 1, r: 1 }, seededRandom(42)),
      );
    }
    expect(propSvg({ k: 'tree', x: 1, y: 1 }, seededRandom(1))).not.toBe(
      propSvg({ k: 'tree', x: 1, y: 1 }, seededRandom(2)),
    );
  });

  it('dreht in Vierteln und rundet Zahlen auf eine Stelle', () => {
    expect(propSvg({ k: 'bed', x: 1.5, y: 2, r: 1 }, seededRandom(3))).toContain('rotate(90)');
    const pts = propSvg({ k: 'boulder', x: 1, y: 1 }, seededRandom(5)).match(
      /points="([^"]+)"/,
    )?.[1];
    expect(pts).toBeTruthy();
    expect(pts).not.toMatch(/\.\d{2}/);
  });

  it('Defs nutzen nur p-Präfix; Teppich liegt unten', () => {
    const ids = [...propDefs().matchAll(/id="([^"]+)"/g)].map((m) => m[1] ?? '');
    expect(ids.length).toBeGreaterThan(5);
    expect(ids.every((id) => id.startsWith('p-'))).toBe(true);
    expect(PROP_UNDER.has('rug')).toBe(true);
  });
});
