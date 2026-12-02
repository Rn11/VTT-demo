/**
 * Dezente 3D-Würfelanimation (three.js). Wird nur nachgeladen, wenn 3D-Würfel an sind.
 * Rein kosmetisch: Das Ergebnis kommt immer vom Server und wird nur angezeigt.
 */
import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  DirectionalLight,
  DodecahedronGeometry,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  OrthographicCamera,
  Scene,
  Sprite,
  SpriteMaterial,
  TetrahedronGeometry,
  WebGLRenderer,
  type BufferGeometry,
} from 'three';

export interface Die3D {
  sides: number;
  value: number;
}

const MAX_DICE = 6;
const ROLL_MS = 900;
const HOLD_MS = 1000;
const FADE_MS = 350;
const SIZE = 0.9;
const REST = { x: 0.5, y: 0.6, z: 0.15 };

function geometryFor(sides: number): BufferGeometry {
  if (sides <= 4) return new TetrahedronGeometry(SIZE);
  if (sides <= 6) return new BoxGeometry(SIZE * 1.15, SIZE * 1.15, SIZE * 1.15);
  if (sides <= 8) return new OctahedronGeometry(SIZE);
  if (sides <= 12) return new DodecahedronGeometry(SIZE);
  return new IcosahedronGeometry(SIZE);
}

function label(value: number): Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = 'bold 64px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(10,8,6,0.9)';
  g.strokeText(String(value), 64, 68);
  g.fillStyle = '#ebcf86';
  g.fillText(String(value), 64, 68);
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), transparent: true }));
  s.scale.set(1.1, 1.1, 1);
  return s;
}

/** Nur eine Animation gleichzeitig: schont WebGL-Kontexte bei schnellen Würfen. */
let stopCurrent: (() => void) | null = null;

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Spielt eine kurze Animation in `host` ab und räumt danach alles weg. */
export function playDice(host: HTMLElement, dice: Die3D[], color: string): void {
  const shown = dice.slice(0, MAX_DICE);
  if (shown.length === 0) return;
  stopCurrent?.();
  const width = host.clientWidth;
  const height = host.clientHeight;
  if (width === 0 || height === 0) return;

  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  const canvas = renderer.domElement;
  canvas.className = 'dice3d';
  host.appendChild(canvas);

  const aspect = width / height;
  const viewH = 13;
  const camera = new OrthographicCamera(
    (-viewH * aspect) / 2,
    (viewH * aspect) / 2,
    viewH / 2,
    -viewH / 2,
    0.1,
    50,
  );
  camera.position.set(0, 0, 10);
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 5, 8);
  scene.add(sun);

  const material = new MeshStandardMaterial({ color, flatShading: true, roughness: 0.45 });
  const gap = 1.8;
  const startX = -((shown.length - 1) * gap) / 2;
  const items = shown.map((d, i) => {
    const mesh = new Mesh(geometryFor(d.sides), material);
    const target = { x: startX + i * gap, y: -viewH / 2 + 1.6 };
    const from = { x: target.x + (viewH * aspect) / 3, y: target.y + 2.5 };
    const spin = { x: 8 + Math.random() * 6, y: 6 + Math.random() * 6, z: Math.random() * 4 };
    scene.add(mesh);
    const tag = label(d.value);
    tag.position.set(target.x, target.y + 1.1, 1);
    tag.visible = false;
    scene.add(tag);
    return { mesh, tag, target, from, spin };
  });

  const start = performance.now();
  let frame = 0;
  const dispose = () => {
    cancelAnimationFrame(frame);
    for (const it of items) {
      it.mesh.geometry.dispose();
      it.tag.material.map?.dispose();
      it.tag.material.dispose();
    }
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    if (stopCurrent === dispose) stopCurrent = null;
  };

  const tick = (now: number) => {
    const elapsed = now - start;
    const p = Math.min(elapsed / ROLL_MS, 1);
    const e = easeOut(p);
    for (const it of items) {
      it.mesh.position.set(
        it.from.x + (it.target.x - it.from.x) * e,
        it.from.y + (it.target.y - it.from.y) * e + Math.sin(p * Math.PI) * 0.8,
        0,
      );
      // Endlage leicht schräg, damit man die Form erkennt.
      it.mesh.rotation.set(
        REST.x + it.spin.x * (1 - e),
        REST.y + it.spin.y * (1 - e),
        REST.z + it.spin.z * (1 - e),
      );
      it.tag.visible = p >= 1;
    }
    const fade = elapsed - ROLL_MS - HOLD_MS;
    canvas.style.opacity = fade > 0 ? String(Math.max(0, 1 - fade / FADE_MS)) : '1';
    renderer.render(scene, camera);
    if (fade >= FADE_MS) dispose();
    else frame = requestAnimationFrame(tick);
  };
  stopCurrent = dispose;
  frame = requestAnimationFrame(tick);
}
