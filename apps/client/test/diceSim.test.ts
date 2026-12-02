import { describe, expect, it } from 'vitest';
import { BufferGeometry, IcosahedronGeometry, TetrahedronGeometry, Vector3 } from 'three';
import {
  assignLabels,
  d10Triangles,
  facesFromTriangles,
  makeShape,
  randomThrows,
  simulate,
  type Bounds,
} from '../src/lib/diceSim';

/** Wiederholbarer Zufall für Tests. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const positions = (g: BufferGeometry) => g.getAttribute('position').array;
const bounds: Bounds = { minX: -9, maxX: 9, minZ: -5, maxZ: 5 };

describe('Würfelformen', () => {
  it('erkennt die Seiten der Körper', () => {
    expect(facesFromTriangles(positions(new TetrahedronGeometry(1)))).toHaveLength(4);
    expect(facesFromTriangles(positions(new IcosahedronGeometry(1)))).toHaveLength(20);
    expect(facesFromTriangles(d10Triangles())).toHaveLength(10);
  });

  it('W10 hat ebene Drachenvierecke mit Normalen nach außen', () => {
    const faces = facesFromTriangles(d10Triangles());
    for (const f of faces) {
      expect(f.vertices).toHaveLength(4);
      expect(f.normal.dot(f.center)).toBeGreaterThan(0);
    }
  });
});

describe('Wurfsimulation', () => {
  it('jeder Würfel kommt flach auf einer Seite zur Ruhe', () => {
    const shape = makeShape(facesFromTriangles(positions(new IcosahedronGeometry(0.9))));
    for (const seed of [1, 2, 3, 4, 5]) {
      const rng = seeded(seed);
      const tracks = simulate([shape, shape, shape], randomThrows(3, bounds, rng), bounds);
      for (const t of tracks) {
        const q = t.rotations[t.restFrame]!;
        const up = shape.faces[t.face]!.normal.clone().applyQuaternion(q);
        expect(up.dot(new Vector3(0, 1, 0))).toBeGreaterThan(0.999);
        expect(t.positions[t.restFrame]!.y).toBeCloseTo(shape.restHeight, 3);
      }
    }
  });

  it('zeichnet hörbare Kontakte mit Stärke auf (Aufprall, Kanten, Würfel)', () => {
    const shape = makeShape(facesFromTriangles(positions(new IcosahedronGeometry(0.9))));
    const kinds = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5]) {
      const tracks = simulate([shape, shape, shape], randomThrows(3, bounds, seeded(seed)), bounds);
      for (const t of tracks) {
        for (const i of t.impacts) {
          kinds.add(i.kind);
          expect(i.strength).toBeGreaterThan(0);
          expect(i.strength).toBeLessThanOrEqual(1);
          expect(i.frame).toBeLessThanOrEqual(t.restFrame);
        }
        expect(t.impacts.some((i) => i.kind === 'floor')).toBe(true);
      }
    }
    expect(kinds.has('edge')).toBe(true);
  });

  it('W4 steht auf einer Seite (Ergebnis an der oberen Ecke)', () => {
    const shape = makeShape(facesFromTriangles(positions(new TetrahedronGeometry(0.95))), true);
    const [t] = simulate([shape], randomThrows(1, bounds, seeded(9)), bounds);
    const down = shape.faces[t!.face]!.normal.clone().applyQuaternion(t!.rotations[t!.restFrame]!);
    expect(down.y).toBeLessThan(-0.999);
  });

  it('Würfe fallen unterschiedlich', () => {
    const shape = makeShape(facesFromTriangles(positions(new IcosahedronGeometry(0.9))));
    const a = simulate([shape], randomThrows(1, bounds, seeded(11)), bounds)[0]!;
    const b = simulate([shape], randomThrows(1, bounds, seeded(12)), bounds)[0]!;
    expect(a.positions[a.restFrame]!.distanceTo(b.positions[b.restFrame]!)).toBeGreaterThan(0.1);
  });

  it('bleibt im sichtbaren Bereich', () => {
    const shape = makeShape(facesFromTriangles(positions(new IcosahedronGeometry(0.9))));
    for (const seed of [21, 22, 23, 24]) {
      const [t] = simulate([shape], randomThrows(1, bounds, seeded(seed)), bounds);
      const p = t!.positions[t!.restFrame]!;
      expect(p.x).toBeGreaterThan(bounds.minX);
      expect(p.x).toBeLessThan(bounds.maxX);
      expect(p.z).toBeGreaterThan(bounds.minZ);
      expect(p.z).toBeLessThan(bounds.maxZ);
    }
  });
});

describe('Beschriftung', () => {
  it('legt das Ergebnis auf die obere Seite und nutzt jede Zahl einmal', () => {
    const pool = Array.from({ length: 20 }, (_, i) => String(i + 1));
    const labels = assignLabels(20, 7, '17', pool, seeded(3));
    expect(labels[7]).toBe('17');
    expect(new Set(labels).size).toBe(20);
  });
});
