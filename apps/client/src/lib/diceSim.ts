/**
 * Einfache Würfelphysik für die 3D-Animation (rein kosmetisch).
 * Der Wurf wird vorab komplett simuliert; erst danach wird die oben liegende Seite
 * mit dem Server-Ergebnis beschriftet. So fällt jeder Wurf anders, zeigt aber immer
 * das echte Ergebnis.
 */
import { Quaternion, Vector3 } from 'three';

export type Rng = () => number;

/** Eine Seite eines Würfelkörpers (lokale Koordinaten). */
export interface DieFace {
  normal: Vector3;
  center: Vector3;
  vertices: Vector3[];
}

export interface DieShape {
  /** Alle Ecken (für Bodenkontakt). */
  vertices: Vector3[];
  faces: DieFace[];
  /** Abstand Mitte–Seite, wenn der Würfel flach liegt. */
  restHeight: number;
  /** Radius für Zusammenstöße der Würfel untereinander. */
  radius: number;
  /** W4 liegt auf einer Seite, das Ergebnis steht an der oberen Ecke. */
  readsDown: boolean;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Aufgezeichnete Bahn eines Würfels: je Bild Position und Drehung. */
export interface DieTrack {
  positions: Vector3[];
  rotations: Quaternion[];
  /** Index der Seite, die am Ende oben (bzw. beim W4 unten) liegt. */
  face: number;
  /** Bild, ab dem der Würfel ruht. */
  restFrame: number;
  /** Aufpralle und Kantenschläge (für Klang), zeitlich sortiert. */
  impacts: Impact[];
}

/** Ein hörbarer Kontakt: Boden (Aufprall, Kante beim Rollen) oder anderer Würfel. */
export interface Impact {
  frame: number;
  /** 0–1, grob nach Aufprallgeschwindigkeit. */
  strength: number;
  kind: 'floor' | 'edge' | 'die';
}

export const FPS = 60;
const SUBSTEPS = 2;
const DT = 1 / (FPS * SUBSTEPS);
const GRAVITY = 24;
const BOUNCE = 0.42;
const WALL_BOUNCE = 0.55;
const GROUND_FRICTION = 1.5;
const SPIN_DAMPING = 3;
/** Wirksamer Rollradius eines Würfels (zwischen In- und Umkreis). */
const ROLL_RADIUS = 0.7;
/** Wie schnell die Drehung beim Bodenkontakt an das Rollen angepasst wird (je Teilschritt). */
const ROLL_GRIP = 0.3;
/** Schwerkraft-Drehmoment, das den Würfel auf die nächste Seite kippt. */
const TIP_STRENGTH = 60;
const SETTLE_FRAMES = 14;
const MAX_SECONDS = 4.5;
/** Ab dieser Fallgeschwindigkeit klackt ein Aufprall; bei `LOUD_SPEED` volle Stärke. */
const HIT_SPEED = 1.5;
const LOUD_SPEED = 12;
/** Gerollter Winkel (rad) zwischen zwei Kantenschlägen. */
const EDGE_ANGLE = 1.1;
const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);

/** Fasst Dreiecke mit gleicher Normale zu Seiten zusammen. */
export function facesFromTriangles(positions: ArrayLike<number>): DieFace[] {
  const faces: { normal: Vector3; verts: Vector3[] }[] = [];
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i + 8 < positions.length; i += 9) {
    a.set(positions[i]!, positions[i + 1]!, positions[i + 2]!);
    b.set(positions[i + 3]!, positions[i + 4]!, positions[i + 5]!);
    c.set(positions[i + 6]!, positions[i + 7]!, positions[i + 8]!);
    const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
    if (!Number.isFinite(n.x)) continue;
    let face = faces.find((f) => f.normal.dot(n) > 0.995);
    if (!face) faces.push((face = { normal: n, verts: [] }));
    for (const v of [a, b, c])
      if (!face.verts.some((w) => w.distanceToSquared(v) < 1e-8)) face.verts.push(v.clone());
  }
  return faces.map((f) => {
    const center = f.verts.reduce((s, v) => s.add(v), new Vector3()).divideScalar(f.verts.length);
    // Normale immer nach außen (Wicklung der Dreiecke ist je Geometrie verschieden).
    const normal = f.normal.dot(center) < 0 ? f.normal.negate() : f.normal;
    return { normal, vertices: f.verts, center };
  });
}

/** Zehnseiter (fünfeckiges Trapezoeder) mit planaren Drachenvierecken. */
export function d10Triangles(radius = 0.8, height = 0.85): number[] {
  const e = (height * (1 - Math.cos(Math.PI / 5))) / (1 + Math.cos(Math.PI / 5));
  const ring = Array.from({ length: 10 }, (_, k) => {
    const ang = (k * Math.PI) / 5;
    return new Vector3(Math.cos(ang) * radius, k % 2 === 0 ? e : -e, Math.sin(ang) * radius);
  });
  const top = new Vector3(0, height, 0);
  const bottom = new Vector3(0, -height, 0);
  const out: number[] = [];
  const tri = (p: Vector3, q: Vector3, r: Vector3) =>
    out.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
  for (let k = 1; k < 10; k += 2) {
    const prev = ring[k - 1]!;
    const mid = ring[k]!;
    const next = ring[(k + 1) % 10]!;
    tri(top, next, mid);
    tri(top, mid, prev);
  }
  for (let k = 0; k < 10; k += 2) {
    const prev = ring[(k + 9) % 10]!;
    const mid = ring[k]!;
    const next = ring[k + 1]!;
    tri(bottom, prev, mid);
    tri(bottom, mid, next);
  }
  return out;
}

export function makeShape(faces: DieFace[], readsDown = false): DieShape {
  const vertices: Vector3[] = [];
  for (const f of faces)
    for (const v of f.vertices)
      if (!vertices.some((w) => w.distanceToSquared(v) < 1e-8)) vertices.push(v);
  const restHeight = faces.reduce((s, f) => s + f.center.dot(f.normal), 0) / faces.length;
  const radius = Math.max(...vertices.map((v) => v.length())) * 0.85;
  return { vertices, faces, restHeight, radius, readsDown };
}

/** Seite, deren Normale (gedreht) am besten zu `dir` passt. */
export function closestFace(shape: DieShape, q: Quaternion, dir: Vector3): number {
  let best = 0;
  let bestDot = -Infinity;
  const n = new Vector3();
  shape.faces.forEach((f, i) => {
    const d = n.copy(f.normal).applyQuaternion(q).dot(dir);
    if (d > bestDot) {
      bestDot = d;
      best = i;
    }
  });
  return best;
}

/** Drehung, mit der die gewählte Seite exakt nach oben (bzw. unten) zeigt. */
function flatRotation(shape: DieShape, q: Quaternion, face: number): Quaternion {
  const dir = shape.readsDown ? DOWN : UP;
  const n = shape.faces[face]!.normal.clone().applyQuaternion(q);
  return new Quaternion().setFromUnitVectors(n, dir).multiply(q).normalize();
}

interface Body {
  shape: DieShape;
  p: Vector3;
  v: Vector3;
  q: Quaternion;
  w: Vector3;
  entered: boolean;
  grounded: boolean;
  calm: number;
  /** Seit dem letzten Kantenschlag gerollter Winkel. */
  rolled: number;
  settle: { from: Quaternion; to: Quaternion; y0: number; frame: number; face: number } | null;
  track: DieTrack;
}

export interface Throw {
  position: Vector3;
  velocity: Vector3;
  spin: Vector3;
  rotation: Quaternion;
}

const rand = (rng: Rng, min: number, max: number) => min + rng() * (max - min);

/** Zufälliger Wurf: alle Würfel kommen gemeinsam von einer zufälligen Seite. */
export function randomThrows(count: number, bounds: Bounds, rng: Rng): Throw[] {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const w = bounds.maxX - bounds.minX;
  const d = bounds.maxZ - bounds.minZ;
  const side = Math.floor(rng() * 4);
  const lateral = rand(rng, -0.25, 0.25);
  const origin =
    side === 0
      ? new Vector3(bounds.minX - 1.5, 0, cz + lateral * d)
      : side === 1
        ? new Vector3(bounds.maxX + 1.5, 0, cz + lateral * d)
        : side === 2
          ? new Vector3(cx + lateral * w, 0, bounds.maxZ + 1.5)
          : new Vector3(cx + lateral * w, 0, bounds.minZ - 1.5);
  const target = new Vector3(cx + rand(rng, -0.2, 0.2) * w, 0, cz + rand(rng, -0.2, 0.2) * d);
  const dir = target.clone().sub(origin).normalize();
  const across = new Vector3(-dir.z, 0, dir.x);
  return Array.from({ length: count }, (_, i) => {
    const offset = (i - (count - 1) / 2) * 1.3 + rand(rng, -0.4, 0.4);
    const position = origin
      .clone()
      .addScaledVector(across, offset)
      .addScaledVector(dir, -rand(rng, 0, 1.2));
    position.y = rand(rng, 0.9, 1.8);
    const speed = rand(rng, 12, 17);
    const velocity = dir
      .clone()
      .applyAxisAngle(UP, rand(rng, -0.18, 0.18))
      .multiplyScalar(speed);
    velocity.y = rand(rng, 0, 1.5);
    // Vorwärts-Überschlag passend zur Geschwindigkeit, dazu etwas zufälliger Drall.
    const spin = new Vector3(velocity.z, 0, -velocity.x)
      .multiplyScalar(rand(rng, 0.5, 0.9) / ROLL_RADIUS)
      .add(new Vector3(rand(rng, -2, 2), rand(rng, -3, 3), rand(rng, -2, 2)));
    const rotation = new Quaternion()
      .setFromAxisAngle(
        new Vector3(rand(rng, -1, 1), rand(rng, -1, 1), rand(rng, -1, 1)).normalize(),
        rand(rng, 0, Math.PI * 2),
      )
      .normalize();
    return { position, velocity, spin, rotation };
  });
}

function lowestPoint(b: Body): number {
  const v = new Vector3();
  let min = Infinity;
  for (const p of b.shape.vertices) min = Math.min(min, v.copy(p).applyQuaternion(b.q).y);
  return -min;
}

function integrateRotation(q: Quaternion, w: Vector3, dt: number): void {
  const spin = new Quaternion(w.x * dt * 0.5, w.y * dt * 0.5, w.z * dt * 0.5, 0).multiply(q);
  q.set(q.x + spin.x, q.y + spin.y, q.z + spin.z, q.w + spin.w).normalize();
}

/** Kippt einen langsamen Würfel wie unter Schwerkraft auf die nächstliegende Seite. */
function tip(b: Body): void {
  const dir = b.shape.readsDown ? DOWN : UP;
  const face = closestFace(b.shape, b.q, dir);
  const n = b.shape.faces[face]!.normal.clone().applyQuaternion(b.q);
  const axis = new Vector3().crossVectors(n, dir);
  const len = axis.length();
  if (len < 1e-6) return;
  b.w.addScaledVector(axis.divideScalar(len), Math.asin(Math.min(1, len)) * TIP_STRENGTH * DT);
}

const strengthOf = (speed: number) => Math.min(1, speed / LOUD_SPEED);

/** Ein Teilschritt; gibt einen hörbaren Bodenkontakt zurück (oder null). */
function stepBody(b: Body, bounds: Bounds): Omit<Impact, 'frame'> | null {
  b.v.y -= GRAVITY * DT;
  b.p.addScaledVector(b.v, DT);
  integrateRotation(b.q, b.w, DT);
  let impact: Omit<Impact, 'frame'> | null = null;
  const floor = lowestPoint(b);
  b.grounded = b.p.y <= floor + 0.02;
  if (b.p.y < floor) {
    b.p.y = floor;
    if (b.v.y < 0) {
      if (b.v.y < -HIT_SPEED) impact = { strength: strengthOf(-b.v.y), kind: 'floor' };
      b.v.y = b.v.y < -1.2 ? -b.v.y * BOUNCE : 0;
    }
  }
  if (b.grounded) {
    const f = Math.max(0, 1 - GROUND_FRICTION * DT);
    b.v.x *= f;
    b.v.z *= f;
    // Rollen: Auf dem Tisch folgt die Drehung der Bewegung (kein Schweben).
    const roll = new Vector3(b.v.z, 0, -b.v.x).divideScalar(ROLL_RADIUS);
    roll.y = b.w.y * Math.max(0, 1 - SPIN_DAMPING * DT);
    b.w.lerp(roll, ROLL_GRIP);
    if (b.v.length() < 3) tip(b);
    // Rollen: bei jeder überrollten Kante ein leiser Schlag.
    b.rolled += b.w.length() * DT;
    if (b.rolled > EDGE_ANGLE) {
      b.rolled = 0;
      const speed = b.v.length();
      if (!impact && speed > 0.5) impact = { strength: strengthOf(speed) * 0.5, kind: 'edge' };
    }
  }
  const r = b.shape.radius;
  if (!b.entered)
    b.entered =
      b.p.x > bounds.minX + r &&
      b.p.x < bounds.maxX - r &&
      b.p.z > bounds.minZ + r &&
      b.p.z < bounds.maxZ - r;
  if (b.entered) {
    if (b.p.x < bounds.minX + r) {
      b.p.x = bounds.minX + r;
      b.v.x = Math.abs(b.v.x) * WALL_BOUNCE;
    }
    if (b.p.x > bounds.maxX - r) {
      b.p.x = bounds.maxX - r;
      b.v.x = -Math.abs(b.v.x) * WALL_BOUNCE;
    }
    if (b.p.z < bounds.minZ + r) {
      b.p.z = bounds.minZ + r;
      b.v.z = Math.abs(b.v.z) * WALL_BOUNCE;
    }
    if (b.p.z > bounds.maxZ - r) {
      b.p.z = bounds.maxZ - r;
      b.v.z = -Math.abs(b.v.z) * WALL_BOUNCE;
    }
  }
  return impact;
}

/** Stoß zweier Würfel; gibt die Stoßgeschwindigkeit zurück (0 = kein Stoß). */
function collide(a: Body, b: Body): number {
  const d = new Vector3().subVectors(b.p, a.p);
  const dist = d.length();
  const min = a.shape.radius + b.shape.radius;
  if (dist >= min || dist < 1e-6) return 0;
  const n = d.divideScalar(dist);
  const push = (min - dist) / 2;
  a.p.addScaledVector(n, -push);
  b.p.addScaledVector(n, push);
  const rel = new Vector3().subVectors(b.v, a.v).dot(n);
  if (rel >= 0) return 0;
  const j = (-(1 + 0.5) * rel) / 2;
  a.v.addScaledVector(n, -j);
  b.v.addScaledVector(n, j);
  a.w.add(new Vector3(n.z, 0, -n.x).multiplyScalar(j));
  b.w.add(new Vector3(-n.z, 0, n.x).multiplyScalar(j));
  return -rel;
}

function record(b: Body): void {
  b.track.positions.push(b.p.clone());
  b.track.rotations.push(b.q.clone());
}

/** Simuliert alle Würfel, bis sie ruhen, und gibt ihre Bahnen zurück. */
export function simulate(shapes: DieShape[], throws: Throw[], bounds: Bounds): DieTrack[] {
  const bodies: Body[] = shapes.map((shape, i) => {
    const t = throws[i]!;
    return {
      shape,
      p: t.position.clone(),
      v: t.velocity.clone(),
      q: t.rotation.clone(),
      w: t.spin.clone(),
      entered: false,
      grounded: false,
      calm: 0,
      rolled: 0,
      settle: null,
      track: { positions: [], rotations: [], face: 0, restFrame: -1, impacts: [] },
    };
  });
  const maxFrames = MAX_SECONDS * FPS;
  for (let frame = 0; frame < maxFrames; frame++) {
    for (const b of bodies) {
      if (b.track.restFrame >= 0) continue;
      if (b.settle) {
        const t = Math.min(1, (frame - b.settle.frame) / SETTLE_FRAMES);
        const e = 1 - (1 - t) ** 3;
        b.q.slerpQuaternions(b.settle.from, b.settle.to, e);
        b.p.y = b.settle.y0 + (b.shape.restHeight - b.settle.y0) * e;
        if (t >= 1) b.track.restFrame = frame;
        continue;
      }
      for (let s = 0; s < SUBSTEPS; s++) {
        const hit = stepBody(b, bounds);
        if (hit) b.track.impacts.push({ frame, ...hit });
      }
      const slow = b.grounded && b.v.length() < 0.35 && b.w.length() < 1.2;
      b.calm = slow ? b.calm + 1 : 0;
      if (b.calm > 6 || frame > maxFrames - SETTLE_FRAMES - 2) {
        const face = closestFace(b.shape, b.q, b.shape.readsDown ? DOWN : UP);
        b.track.face = face;
        b.settle = {
          from: b.q.clone(),
          to: flatRotation(b.shape, b.q, face),
          y0: b.p.y,
          frame,
          face,
        };
        b.v.set(0, 0, 0);
        b.w.set(0, 0, 0);
      }
    }
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++)
        if (!bodies[i]!.settle || !bodies[j]!.settle) {
          const speed = collide(bodies[i]!, bodies[j]!);
          if (speed > HIT_SPEED) {
            // Klang nur einmal (beim ersten Würfel) eintragen.
            bodies[i]!.track.impacts.push({ frame, strength: strengthOf(speed), kind: 'die' });
          }
        }
    for (const b of bodies) record(b);
    if (bodies.every((b) => b.track.restFrame >= 0)) break;
  }
  for (const b of bodies)
    if (b.track.restFrame < 0) b.track.restFrame = b.track.positions.length - 1;
  return bodies.map((b) => b.track);
}

/** Verteilt die Beschriftungen: oben liegende Seite = Ergebnis, Rest gemischt. */
export function assignLabels(
  count: number,
  up: number,
  result: string,
  pool: string[],
  rng: Rng,
): string[] {
  const rest = pool.filter((l) => l !== result);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j]!, rest[i]!];
  }
  const labels: string[] = [];
  let k = 0;
  for (let i = 0; i < count; i++) {
    if (i === up) labels.push(result);
    else labels.push(rest.length ? rest[k++ % rest.length]! : result);
  }
  return labels;
}
