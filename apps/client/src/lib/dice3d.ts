/**
 * 3D-Würfel über der Karte (three.js). Wird nur nachgeladen, wenn 3D-Würfel an sind.
 * Rein kosmetisch: Das Ergebnis kommt immer vom Server. Jeder Wurf wird physikalisch
 * simuliert (zufällige Richtung, Drall, Abpraller), danach wird die oben liegende Seite
 * mit dem echten Ergebnis beschriftet.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TetrahedronGeometry,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import {
  FPS,
  assignLabels,
  d10Triangles,
  facesFromTriangles,
  makeShape,
  randomThrows,
  simulate,
  type Bounds,
  type DieFace,
  type DieShape,
  type DieTrack,
} from './diceSim';
import { makeLook } from './diceLook';
import { roundedDie } from './diceGeometry';
import { acquireStage, parkStage, precompile } from './diceStage';
import { DICE_SIZE_DEFAULT, type DiceStyle } from './diceOptions';

export interface Die3D {
  sides: number;
  value: number;
}

export { DICE_SIZE_DEFAULT };

const MAX_DICE = 10;
/** Kamerahöhe über dem Tisch: kleiner = größere Würfel (Größe 1 = nah, 0 = weit weg wie früher). */
const CAMERA_NEAR = 15;
const CAMERA_FAR = 25;

/** Kamerahöhe für eine Würfelgröße 0…1 (Werte außerhalb werden begrenzt). */
export function cameraHeightFor(size: number): number {
  const s = Number.isFinite(size) ? Math.min(1, Math.max(0, size)) : DICE_SIZE_DEFAULT;
  return CAMERA_FAR + (CAMERA_NEAR - CAMERA_FAR) * s;
}
/** Wurfbereich in Bildkoordinaten (−1…1): Rand frei, damit große Würfel nicht angeschnitten werden. */
const EDGE_X = 0.78;
const EDGE_Y = 0.62;
const HOLD_MS = 1500;
const FADE_MS = 450;
const EDGE_RADIUS: Record<ShapeKey, number> = {
  4: 0.06,
  6: 0.11,
  8: 0.07,
  10: 0.06,
  12: 0.07,
  20: 0.07,
};
const LABEL_FONT = '700 86px "Inter Variable", system-ui, sans-serif';

type ShapeKey = 4 | 6 | 8 | 10 | 12 | 20;

interface Kind {
  key: ShapeKey;
  shape: DieShape;
  /** Sichtbare Geometrie mit abgerundeten Kanten (geteilt, nie freigeben). */
  geometry: BufferGeometry;
  /** Größe der Ziffern relativ zur Würfelgröße. */
  labelSize: number;
}

/** Was ein Würfel zeigen soll. */
interface Spec {
  kind: Kind;
  result: string;
  pool: string[];
  sides: number;
  value: number;
}

const kinds = new Map<ShapeKey, Kind>();

function kindFor(key: ShapeKey): Kind {
  let k = kinds.get(key);
  if (k) return k;
  const base: Record<ShapeKey, () => BufferGeometry> = {
    4: () => new TetrahedronGeometry(0.95),
    6: () => new BoxGeometry(1.1, 1.1, 1.1),
    8: () => new OctahedronGeometry(0.85),
    10: () => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(d10Triangles()), 3));
      return g;
    },
    12: () => new DodecahedronGeometry(0.85),
    20: () => new IcosahedronGeometry(0.9),
  };
  const raw = base[key]();
  const hard = raw.index ? raw.toNonIndexed() : raw;
  if (hard !== raw) raw.dispose();
  const faces = facesFromTriangles(hard.getAttribute('position').array);
  hard.dispose();
  const shape = makeShape(faces, key === 4);
  const labelSize = { 4: 0.36, 6: 0.72, 8: 0.6, 10: 0.5, 12: 0.55, 20: 0.46 }[key];
  // Sichtbarer Körper mit weichen Kanten; wird einmal gebaut und wiederverwendet.
  k = { key, shape, geometry: roundedDie(shape, EDGE_RADIUS[key]), labelSize };
  kinds.set(key, k);
  return k;
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

function specsFor(dice: Die3D[]): Spec[] {
  const out: Spec[] = [];
  for (const d of dice) {
    if (d.sides === 100) {
      const tens = Math.floor((d.value % 100) / 10);
      out.push({
        kind: kindFor(10),
        result: `${tens}0`,
        pool: range(0, 9).map((n) => `${n}0`),
        sides: 100,
        value: d.value,
      });
      out.push({
        kind: kindFor(10),
        result: String(d.value % 10),
        pool: range(0, 9),
        sides: 100,
        value: d.value,
      });
      continue;
    }
    const key: ShapeKey =
      d.sides <= 4
        ? 4
        : d.sides <= 6
          ? 6
          : d.sides <= 8
            ? 8
            : d.sides <= 10
              ? 10
              : d.sides <= 12
                ? 12
                : 20;
    const result = key === 10 && d.sides === 10 ? String(d.value % 10) : String(d.value);
    const pool = key === 10 && d.sides === 10 ? range(0, 9) : range(1, d.sides);
    out.push({ kind: kindFor(key), result, pool, sides: d.sides, value: d.value });
  }
  return out.slice(0, MAX_DICE);
}

/* ---------- Beschriftung ---------- */

function numberTexture(text: string, ink: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font =
    text.length > 2
      ? LABEL_FONT.replace('86px', '58px')
      : text.length > 1
        ? LABEL_FONT.replace('86px', '70px')
        : LABEL_FONT;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const underline = (dx: number, dy: number) => {
    if (text === '6' || text === '9') g.fillRect(40 + dx, 104 + dy, 48, 7);
  };
  // Eingraviert: dunkle Kante oben links, heller Grat unten rechts, darauf die Farbe.
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillText(text, 62, 63);
  underline(-2, -3);
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.fillText(text, 65.5, 68);
  underline(1.5, 2);
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.strokeText(text, 64, 66);
  g.fillStyle = ink;
  g.fillText(text, 64, 66);
  underline(0, 0);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Ergebnis als dunkle Plakette mit Goldrand – klar vom Würfel unterscheidbar. */
function resultTagTexture(text: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(64, 64, 52, 0, Math.PI * 2);
  g.fillStyle = 'rgba(18,13,8,0.88)';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = '#e6c36f';
  g.stroke();
  g.font = LABEL_FONT.replace('86px', text.length > 2 ? '40px' : text.length > 1 ? '50px' : '60px');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffe7a8';
  g.fillText(text, 64, 67);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function decal(
  tex: Texture,
  size: number,
  at: Vector3,
  normal: Vector3,
  up: Vector3,
  metal: boolean,
): Mesh {
  const m = new Mesh(
    new PlaneGeometry(size, size),
    new MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: metal ? 0.28 : 0.55,
      metalness: metal ? 0.9 : 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      depthWrite: false,
    }),
  );
  m.position.copy(at).addScaledVector(normal, 0.004);
  m.renderOrder = 3;
  // Seitennormale merken: abgewandte Ziffern werden ausgeblendet (sonst scheinen sie durch).
  m.userData.faceNormal = normal.clone();
  m.up.copy(up);
  m.lookAt(at.clone().add(normal));
  return m;
}

/** Ausrichtung der Ziffer auf einer Seite: zur entferntesten Ecke bzw. kantenparallel beim W6. */
function faceUp(face: DieFace, key: ShapeKey): Vector3 {
  if (key === 6) {
    const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
    const a = axes.sort((p, q) => Math.abs(p.dot(face.normal)) - Math.abs(q.dot(face.normal)))[0]!;
    return a.projectOnPlane(face.normal).normalize();
  }
  const far = face.vertices.reduce((best, v) =>
    v.distanceToSquared(face.center) > best.distanceToSquared(face.center) ? v : best,
  );
  return far.clone().sub(face.center).normalize();
}

function labelDie(
  group: Group,
  spec: Spec,
  track: DieTrack,
  ink: string,
  metal: boolean,
  rng: () => number,
): Texture[] {
  const { shape, key, labelSize } = spec.kind;
  const textures = new Map<string, Texture>();
  const tex = (t: string) => {
    let x = textures.get(t);
    if (!x) textures.set(t, (x = numberTexture(t, ink)));
    return x;
  };
  if (key === 4) {
    // W4: Zahl an jeder Ecke; die obere Ecke (gegenüber der Standfläche) zeigt das Ergebnis.
    const bottom = shape.faces[track.face]!;
    const topIndex = shape.vertices.findIndex(
      (v) => !bottom.vertices.some((w) => w.distanceToSquared(v) < 1e-8),
    );
    const labels = assignLabels(shape.vertices.length, topIndex, spec.result, spec.pool, rng);
    for (const f of shape.faces)
      for (const v of f.vertices) {
        const vi = shape.vertices.findIndex((w) => w.distanceToSquared(v) < 1e-8);
        const dir = v.clone().sub(f.center).normalize();
        const at = f.center.clone().lerp(v, 0.52);
        group.add(decal(tex(labels[vi]!), labelSize, at, f.normal, dir, metal));
      }
  } else {
    const labels = assignLabels(shape.faces.length, track.face, spec.result, spec.pool, rng);
    shape.faces.forEach((f, i) => {
      const at = f.center.clone();
      group.add(decal(tex(labels[i]!), labelSize, at, f.normal, faceUp(f, key), metal));
    });
  }
  return [...textures.values()];
}

/* ---------- Szene ---------- */

const tmpNormal = new Vector3();
const tmpView = new Vector3();

/** Ziffern auf abgewandten Seiten ausblenden – bei durchsichtigen Würfeln schienen sie durch. */
function hideAwayLabels(group: Group, eye: Vector3): void {
  for (const c of group.children) {
    const n = c.userData.faceNormal as Vector3 | undefined;
    if (!n) continue;
    tmpNormal.copy(n).applyQuaternion(group.quaternion);
    tmpView.copy(eye).sub(group.position).normalize();
    c.visible = tmpNormal.dot(tmpView) > 0.05;
  }
}

/** Bereich des Tisches (y = 0), der im Bild sichtbar ist. */
function visibleBounds(camera: PerspectiveCamera): Bounds {
  const ray = new Raycaster();
  const hit = (x: number, y: number) => {
    ray.setFromCamera(new Vector2(x, y), camera);
    const t = -ray.ray.origin.y / ray.ray.direction.y;
    return ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
  };
  const tl = hit(-EDGE_X, EDGE_Y);
  const tr = hit(EDGE_X, EDGE_Y);
  const bl = hit(-EDGE_X, -EDGE_Y);
  const br = hit(EDGE_X, -EDGE_Y);
  return {
    minX: Math.max(tl.x, bl.x),
    maxX: Math.min(tr.x, br.x),
    minZ: Math.max(tl.z, tr.z),
    maxZ: Math.min(bl.z, br.z),
  };
}

interface Burst {
  points: Points;
  velocities: Float32Array;
  start: number;
}

function sparkle(at: Vector3, color: string, count: number, startMs: number): Burst {
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos.set([at.x, at.y + 0.4, at.z], i * 3);
    const a = Math.random() * Math.PI * 2;
    const s = 1.5 + Math.random() * 3;
    vel.set([Math.cos(a) * s, 3 + Math.random() * 5, Math.sin(a) * s], i * 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  const points = new Points(
    g,
    new PointsMaterial({
      color,
      size: 0.16,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  points.visible = false;
  return { points, velocities: vel, start: startMs };
}

/** Nur eine Animation gleichzeitig: ein Wurf ersetzt den vorigen. */
let stopCurrent: (() => void) | null = null;
/** Läuft gerade nur das unsichtbare Vorwärmen? */
let warming = false;
/** Effekte (Ring, Funken, Plakette) sind spätestens so lange nach dem Liegenbleiben fertig. */
const EFFECTS_MS = 1300;

/** Rückmeldungen für Geräusche, synchron zur Animation. */
export interface DiceSoundHooks {
  /** Anzahl Aufpralle seit dem letzten Bild. */
  onHits(count: number): void;
}

/** Läuft gerade ein Wurf? (Probewürfe sollen echte Würfe nicht abbrechen.) */
export function isPlaying(): boolean {
  return stopCurrent !== null && !warming;
}

/** Spielt einen Wurf in `host` ab und räumt danach alles weg. */
export function playDice(
  host: HTMLElement,
  dice: Die3D[],
  color: string,
  style: DiceStyle = 'glass',
  sound?: DiceSoundHooks,
  size = DICE_SIZE_DEFAULT,
): void {
  run(host, dice, color, style, sound, size, false);
}

/**
 * Bereitet Bühne und Shader im Leerlauf vor (unsichtbar), damit schon der erste echte Wurf
 * flüssig startet. Tut nichts, wenn gerade gewürfelt wird.
 */
export function prewarmDice(host: HTMLElement, color: string, style: DiceStyle): void {
  if (stopCurrent) return;
  run(host, [{ sides: 20, value: 20 }], color, style, undefined, DICE_SIZE_DEFAULT, true);
}

function run(
  host: HTMLElement,
  dice: Die3D[],
  color: string,
  style: DiceStyle,
  sound: DiceSoundHooks | undefined,
  size: number,
  warmOnly: boolean,
): void {
  const specs = specsFor(dice);
  if (specs.length === 0) return;
  stopCurrent?.();
  const width = host.clientWidth;
  const height = host.clientHeight;
  if (width === 0 || height === 0) return;

  const stage = acquireStage(host, width, height);
  const { renderer, scene, canvas } = stage;
  // Altes Bild nicht kurz aufblitzen lassen, solange die Shader übersetzt werden.
  renderer.clear();
  if (warmOnly) canvas.style.opacity = '0';

  // Nah dran: Würfel wirken groß und plastisch (früher 25/10 – zu weit weg).
  const camera = new PerspectiveCamera(32, width / height, 0.5, 80);
  const height3d = cameraHeightFor(size);
  camera.position.set(0, height3d, height3d * 0.42);
  camera.lookAt(0, 0, 0.6);
  camera.updateMatrixWorld();
  const bounds = visibleBounds(camera);
  scene.environmentIntensity = style === 'glass' || style === 'gem' ? 0.9 : 0.5;

  const added: Object3D[] = [];
  const place = <T extends Object3D>(o: T): T => {
    scene.add(o);
    added.push(o);
    return o;
  };

  const rng = Math.random;
  const throws = randomThrows(specs.length, bounds, rng);
  const tracks = simulate(
    specs.map((s) => s.kind.shape),
    throws,
    bounds,
  );
  const lastFrame = Math.max(...tracks.map((t) => t.positions.length - 1));

  const materials: Material[] = [];
  const textures: Texture[] = [];
  const geometries: BufferGeometry[] = [];
  const items = specs.map((spec, i) => {
    const track = tracks[i]!;
    const look = makeLook(style, color, spec.kind.geometry, rng);
    const material = look.glow;
    const group = new Group();
    for (const m of look.meshes) group.add(m);
    textures.push(...labelDie(group, spec, track, look.ink, look.inkMetal, rng));
    group.traverse((o) => {
      if (o instanceof Mesh && !look.meshes.includes(o)) {
        materials.push(o.material as Material);
        geometries.push(o.geometry);
      }
    });
    for (const m of look.meshes) materials.push(m.material as Material);
    place(group);

    const crit = spec.sides === 20 && (spec.value === 20 || spec.value === 1);
    const rest = track.positions[track.restFrame]!;
    const ring = new Mesh(
      new RingGeometry(0.8, 0.9, 48),
      new MeshBasicMaterial({
        color: crit && spec.value === 1 ? 0xd9473a : 0xf2c46b,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(rest.x, 0.02, rest.z);
    place(ring);
    materials.push(ring.material);
    geometries.push(ring.geometry);
    const restMs = (track.restFrame / FPS) * 1000;
    const burst = crit
      ? sparkle(rest, spec.value === 20 ? '#ffd76a' : '#ff5a45', 60, restMs)
      : null;
    if (burst) {
      place(burst.points);
      materials.push(burst.points.material as Material);
      geometries.push(burst.points.geometry);
    }
    const tag = new Sprite(
      new SpriteMaterial({
        map: resultTagTexture(spec.result),
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    tag.visible = false;
    // Ergebnis-Plakette über dem Würfel (bildschirmoben = −z), nie hinter ihm: zuletzt gezeichnet.
    tag.renderOrder = 20;
    const reach = Math.max(...spec.kind.shape.vertices.map((v) => v.length()));
    const above = rest.z - reach - 0.55;
    const tagZ = above > bounds.minZ - 0.6 ? above : rest.z + reach + 0.55;
    tag.position.set(rest.x, spec.kind.shape.restHeight * 2 + 0.2, tagZ);
    place(tag);
    materials.push(tag.material);
    textures.push(tag.material.map!);
    return { group, track, ring, burst, tag, restMs, material, crit };
  });

  const settledMs = Math.max(...items.map((it) => it.restMs)) + EFFECTS_MS;
  const totalMs = (lastFrame / FPS) * 1000 + HOLD_MS;
  let frame = 0;
  let start = -1;
  let last = 0;
  let lastF = -1;
  let frozen = false;
  let cancelled = false;
  const dispose = () => {
    cancelled = true;
    cancelAnimationFrame(frame);
    for (const o of added) scene.remove(o);
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
    parkStage();
    if (stopCurrent !== dispose) return;
    stopCurrent = null;
    warming = false;
  };

  const tick = (now: number) => {
    // Uhr startet mit dem ersten echten Bild: kein Sprung, falls davor etwas hing.
    if (start < 0) start = last = now;
    const elapsed = now - start;
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    const f = Math.min(lastFrame, (elapsed / 1000) * FPS);
    if (sound) {
      const hits = items.reduce(
        (n, it) => n + it.track.impacts.filter((i) => i > lastF && i <= f).length,
        0,
      );
      if (hits > 0) sound.onHits(hits);
    }
    lastF = f;
    const fade = elapsed - totalMs;
    canvas.style.opacity = fade > 0 ? String(Math.max(0, 1 - fade / FADE_MS)) : '1';
    if (fade >= FADE_MS) {
      dispose();
      return;
    }
    // Alles liegt und die Effekte sind durch: Bild bleibt stehen, nur noch Ausblenden per CSS.
    // Spart Grafikleistung für die Karte darunter.
    if (!frozen) {
      for (const it of items) animate(it, f, elapsed, dt);
      renderer.render(scene, camera);
      frozen = elapsed > settledMs && f >= lastFrame;
    }
    frame = requestAnimationFrame(tick);
  };

  const animate = (it: (typeof items)[number], f: number, elapsed: number, dt: number) => {
    const n = it.track.positions.length - 1;
    const i0 = Math.min(n, Math.floor(f));
    const i1 = Math.min(n, i0 + 1);
    const k = f - Math.floor(f);
    it.group.position.lerpVectors(it.track.positions[i0]!, it.track.positions[i1]!, k);
    it.group.quaternion.slerpQuaternions(it.track.rotations[i0]!, it.track.rotations[i1]!, k);
    hideAwayLabels(it.group, camera.position);
    const since = elapsed - it.restMs;
    if (since > 0) {
      const p = Math.min(1, since / 700);
      it.ring.scale.setScalar(1 + p * 0.9);
      (it.ring.material as MeshBasicMaterial).opacity = (1 - p) * 0.55;
      const pop = Math.min(1, since / 220);
      it.tag.visible = true;
      it.tag.scale.setScalar(0.9 + 0.35 * Math.sin(pop * Math.PI) + 0.1 * pop);
      if (it.crit) it.material.emissive.setRGB(0.25 * (1 - p), 0.18 * (1 - p), 0.02);
    }
    if (it.burst && since > 0) {
      const b = it.burst;
      b.points.visible = true;
      const pos = b.points.geometry.getAttribute('position') as BufferAttribute;
      for (let j = 0; j < pos.count; j++) {
        b.velocities[j * 3 + 1]! -= 9 * dt;
        pos.setXYZ(
          j,
          pos.getX(j) + b.velocities[j * 3]! * dt,
          Math.max(0.05, pos.getY(j) + b.velocities[j * 3 + 1]! * dt),
          pos.getZ(j) + b.velocities[j * 3 + 2]! * dt,
        );
      }
      pos.needsUpdate = true;
      (b.points.material as PointsMaterial).opacity = Math.max(0, 1 - since / 1300);
    }
  };

  stopCurrent = dispose;
  warming = warmOnly;
  // Shader vorab übersetzen und einmal unsichtbar zeichnen (Schatten, Texturen hochladen),
  // erst dann startet die Animation.
  void precompile(stage, camera)
    .catch(() => undefined)
    .then(() => {
      if (cancelled) return;
      for (const it of items) animate(it, 0, 0, 0);
      renderer.render(scene, camera);
      if (warmOnly) {
        dispose();
        return;
      }
      // Erstes Bild ist gezeichnet (Grafikkarte hat Texturen/Schatten fertig); Uhr startet danach.
      frame = requestAnimationFrame(() => (frame = requestAnimationFrame(tick)));
    });
}
