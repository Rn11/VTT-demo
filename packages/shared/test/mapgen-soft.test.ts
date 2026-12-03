import { describe, expect, it } from 'vitest';
import { softOutline, valueNoise } from '../src/mapgen/contour';
import { emptyLayout, withTiles } from '../src/mapgen/layout';
import { renderLayoutSvg } from '../src/mapgen/render';
import { baseKind, isBuilt, natureMap } from '../src/mapgen/soft';

describe('valueNoise', () => {
  it('liefert feste Werte zwischen 0 und 1', () => {
    const a = valueNoise(5, 90);
    const b = valueNoise(5, 90);
    for (let i = 0; i < 50; i++) {
      const v = a(i * 37.3, i * 11.1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(b(i * 37.3, i * 11.1)).toBe(v);
    }
  });
});

describe('softOutline', () => {
  it('ist leer, wenn kein Feld drin ist', () => {
    expect(softOutline(6, 6, () => false, { amp: 0.5, seed: 1 })).toBe('');
  });

  it('liefert geschlossene Züge, die nicht am Raster kleben', () => {
    const d = softOutline(10, 8, (x, y) => x >= 3 && x <= 6 && y >= 2 && y <= 5, {
      amp: 0.5,
      seed: 3,
    });
    expect(d.startsWith('M')).toBe(true);
    expect(d.trim().endsWith('Z')).toBe(true);
    expect(d.match(/Q/g)!.length).toBeGreaterThan(20);
    // Alle Punkte bleiben in der Nähe des Rechtecks (3·70 … 7·70, 2·70 … 6·70).
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    for (let i = 0; i < nums.length; i += 2) {
      expect(nums[i]!).toBeGreaterThan(3 * 70 - 40);
      expect(nums[i]!).toBeLessThan(7 * 70 + 40);
      expect(nums[i + 1]!).toBeGreaterThan(2 * 70 - 40);
      expect(nums[i + 1]!).toBeLessThan(6 * 70 + 40);
    }
  });

  it('ist bei gleichem Samen gleich', () => {
    const inside = (x: number, y: number) => (x + y) % 3 === 0;
    const o = { amp: 0.6, seed: 9 };
    expect(softOutline(8, 8, inside, o)).toBe(softOutline(8, 8, inside, o));
  });
});

describe('natureMap / baseKind', () => {
  it('gebaute Felder übernehmen die nächste Naturart', () => {
    let l = emptyLayout(6, 4, 'grass');
    l = withTiles(l, [
      [5, 0, 'water'],
      [5, 1, 'water'],
      [5, 2, 'water'],
      [5, 3, 'water'],
      [1, 1, 'cobble'],
      [4, 1, 'wood'],
    ]);
    const nat = natureMap(l);
    expect(nat.some(isBuilt)).toBe(false);
    expect(nat[1 * 6 + 1]).toBe('grass');
    expect(nat[1 * 6 + 4]).toMatch(/grass|water/);
  });

  it('Randfelder liegen auf dem tieferen Nachbarn', () => {
    const l = withTiles(emptyLayout(4, 4, 'sand'), [[1, 1, 'forest']]);
    const nat = natureMap(l);
    expect(baseKind(nat, 4, 1, 1)).toBe('sand');
    expect(baseKind(nat, 4, 0, 0)).toBe('sand');
  });

  it('ohne Naturfelder bleibt alles gebaut', () => {
    const l = emptyLayout(4, 4, 'wood');
    expect(natureMap(l).every((k) => k === 'wood')).toBe(true);
    expect(renderLayoutSvg(l)).not.toContain('url(#t-grass)');
  });
});

describe('renderLayoutSvg mit weichen Kanten', () => {
  it('zeichnet Naturarten als Umriss, gebaute Böden als Raster', () => {
    const l = withTiles(emptyLayout(8, 6, 'grass', 4), [
      [3, 2, 'water'],
      [4, 2, 'water'],
      [6, 4, 'stone'],
    ]);
    const svg = renderLayoutSvg(l);
    expect(svg).toContain('clipPath id="sc-water"');
    expect(svg).toMatch(/<path d="M[^"]*Q[^"]*" fill="url\(#t-water\)"/);
    expect(svg).toContain('fill="url(#t-stone)"');
  });
});
