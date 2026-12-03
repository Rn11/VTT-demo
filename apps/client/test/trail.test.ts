import { describe, expect, it } from 'vitest';
import {
  MAX_PRINTS,
  PRINT_MS,
  TrailLayer,
  printAlpha,
  printSize,
  walk,
} from '../src/components/map/TrailLayer';

const start = { x: 0, y: 0, carry: 0, side: 1 as const };

describe('Fußspur', () => {
  it('setzt alle Schrittlängen einen Abdruck, abwechselnd links und rechts', () => {
    const size = 10; // Schritt = 32
    const { prints, walker } = walk(start, 100, 0, size, 0);
    expect(prints.map((p) => Math.round(p.x))).toEqual([32, 64, 96]);
    expect(Math.sign(prints[0]!.y)).toBe(-Math.sign(prints[1]!.y));
    expect(walker).toMatchObject({ x: 100, y: 0, side: -1 });
    expect(walker.carry).toBeCloseTo(4);
  });

  it('trägt angefangene Strecke über kleine Schritte weiter', () => {
    let w = { ...start };
    let count = 0;
    for (let x = 5; x <= 100; x += 5) {
      const step = walk(w, x, 0, 10, 0);
      w = step.walker;
      count += step.prints.length;
    }
    expect(count).toBe(3);
  });

  it('richtet Abdrücke in Laufrichtung aus', () => {
    const { prints } = walk(start, 0, 80, 10, 0);
    expect(prints[0]!.angle).toBeCloseTo(Math.PI / 2);
  });

  it('wächst mit Figurgröße, aber gedämpft', () => {
    expect(printSize(100, 1)).toBeCloseTo(16);
    expect(printSize(100, 4)).toBeCloseTo(32);
  });

  it('verblasst und ist nach Ablauf weg', () => {
    expect(printAlpha(0)).toBe(0);
    expect(printAlpha(200)).toBeGreaterThan(printAlpha(PRINT_MS * 0.8));
    expect(printAlpha(PRINT_MS)).toBe(0);
  });

  it('hinterlässt nur beim Laufen Spuren und begrenzt die Anzahl', () => {
    const t = new TrailLayer();
    t.follow('a', 0, 0, false, 1, 0);
    t.follow('a', 500, 0, false, 1, 0); // Sprung (z. B. Szenenwechsel)
    expect(t.busy).toBe(false);
    t.follow('a', 5000, 0, true, 1, 0);
    expect(t.busy).toBe(true);
    expect((t as unknown as { prints: unknown[] }).prints.length).toBe(MAX_PRINTS);
    expect(t.tick(PRINT_MS + 1)).toBe(false);
    t.destroy();
  });
});
