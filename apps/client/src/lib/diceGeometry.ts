/**
 * Würfelkörper mit abgerundeten Kanten: konvexe Hülle aus kleinen Kugeln an den Ecken
 * eines etwas geschrumpften Körpers. Flächen bleiben eben, Kanten werden weich.
 */
import { BufferAttribute, IcosahedronGeometry, Vector3, type BufferGeometry } from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { DieShape } from './diceSim';

const key = (v: Vector3) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;

let sphereDirs: Vector3[] | null = null;

function directions(): Vector3[] {
  if (sphereDirs) return sphereDirs;
  const g = new IcosahedronGeometry(1, 2);
  const pos = g.getAttribute('position');
  const seen = new Map<string, Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const v = new Vector3().fromBufferAttribute(pos, i).normalize();
    seen.set(key(v), v);
  }
  g.dispose();
  sphereDirs = [...seen.values()];
  return sphereDirs;
}

/** Rundet die Kanten mit Radius `radius` ab; Außenmaße bleiben gleich. */
export function roundedDie(shape: DieShape, radius: number): BufferGeometry {
  const face = shape.faces[0]!;
  const dist = face.center.dot(face.normal);
  const scale = (dist - radius) / dist;
  const normalOf = new Map<string, Vector3>();
  const points: Vector3[] = [];
  const add = (corner: Vector3, dir: Vector3) => {
    const p = corner.clone().addScaledVector(dir, radius);
    const k = key(p);
    if (normalOf.has(k)) return;
    normalOf.set(k, dir);
    points.push(p);
  };
  for (const v of shape.vertices) {
    const corner = v.clone().multiplyScalar(scale);
    // Flächennormalen der angrenzenden Seiten zuerst: so bleiben die Seiten exakt eben.
    for (const f of shape.faces)
      if (f.vertices.some((w) => w.distanceToSquared(v) < 1e-8)) add(corner, f.normal);
    for (const d of directions()) add(corner, d);
  }
  const geometry = new ConvexGeometry(points);
  const pos = geometry.getAttribute('position');
  const normals = new Float32Array(pos.count * 3);
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const n = normalOf.get(key(p)) ?? p.clone().normalize();
    normals.set([n.x, n.y, n.z], i * 3);
  }
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  return geometry;
}
