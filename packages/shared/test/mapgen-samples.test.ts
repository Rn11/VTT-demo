import { describe, expect, it } from 'vitest';
import { isSolid, layoutWalls, mapLayoutSchema, tileAt } from '../src/mapgen/layout';
import { SAMPLE_MAPS, sampleMap } from '../src/mapgen/samples';

const SEEDS = [1, 42, 987654];

describe('Beispielkarten', () => {
  it('liefert null für unbekannte id', () => {
    expect(sampleMap('gibtsnicht')).toBeNull();
  });

  for (const s of SAMPLE_MAPS)
    for (const seed of SEEDS)
      describe(`${s.id} / Samen ${seed}`, () => {
        const l = sampleMap(s.id, seed)!;

        it('ist gültig, in Grenzen und deterministisch', () => {
          expect(mapLayoutSchema.safeParse(l).success).toBe(true);
          expect([l.w, l.h]).toEqual([s.w, s.h]);
          expect(layoutWalls(l).length).toBeLessThanOrEqual(900);
          expect(l.doors.length).toBeLessThanOrEqual(100);
          expect(l.props.length).toBeLessThanOrEqual(500);
          expect(l.props.length).toBeGreaterThan(10);
          expect(sampleMap(s.id, seed)).toEqual(l);
        });

        it('setzt Türen nur in Lücken zwischen festen Feldern', () => {
          for (const d of l.doors) {
            expect(isSolid(tileAt(l, d.x, d.y))).toBe(false);
            const [a, b] =
              d.d === 'h'
                ? [tileAt(l, d.x - 1, d.y), tileAt(l, d.x + 1, d.y)]
                : [tileAt(l, d.x, d.y - 1), tileAt(l, d.x, d.y + 1)];
            expect(isSolid(a) && isSolid(b)).toBe(true);
          }
        });

        it('stellt keine Requisiten auf feste Felder', () => {
          for (const p of l.props) {
            if (p.k === 'torch') continue;
            expect(isSolid(tileAt(l, Math.floor(p.x), Math.floor(p.y)))).toBe(false);
          }
        });
      });

  it('feste Karten ändern nur den Samen', () => {
    for (const s of SAMPLE_MAPS.filter((m) => !m.random))
      expect(sampleMap(s.id, 1)!.tiles).toBe(sampleMap(s.id, 2)!.tiles);
  });
});
