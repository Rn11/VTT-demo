/**
 * Dauerhafte Bühne für die 3D-Würfel: Renderer, Licht, Umgebung und Schattenboden werden einmal
 * gebaut und für alle Würfe wiederverwendet. Früher entstand das bei jedem Wurf neu (neuer
 * WebGL-Kontext, Umgebungskarte, alle Shader neu übersetzt) – das ließ den Wurf am Anfang ruckeln.
 * Nach längerer Pause wird alles freigegeben, damit kein WebGL-Kontext dauerhaft belegt bleibt.
 */
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PCFSoftShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  WebGLRenderer,
  type Camera,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { qualityParams } from './quality';

/** Bühne nach so langer Ruhe freigeben (ms). */
export const IDLE_RELEASE_MS = 5 * 60_000;

export interface Stage {
  renderer: WebGLRenderer;
  canvas: HTMLCanvasElement;
  scene: Scene;
}

interface Held {
  stage: Stage;
  env: Texture;
  ground: Mesh;
  idle: ReturnType<typeof setTimeout> | null;
}

let current: Held | null = null;

function build(): Held {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.outputColorSpace = SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.className = 'dice3d';
  canvas.addEventListener('webglcontextlost', () => releaseStage(), { once: true });

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = env;
  scene.add(new HemisphereLight(0xfff1dc, 0x2a2018, 0.9));
  const sun = new DirectionalLight(0xffe2b8, 2.6);
  sun.position.set(-7, 16, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 7;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -16;
  sc.right = sc.top = 16;
  sc.near = 1;
  sc.far = 50;
  scene.add(sun);
  const rim = new DirectionalLight(0x9fc4ff, 0.9);
  rim.position.set(9, 6, -12);
  scene.add(rim);
  const ground = new Mesh(new PlaneGeometry(80, 80), new ShadowMaterial({ opacity: 0.5 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  return { stage: { renderer, canvas, scene }, env, ground, idle: null };
}

/** Holt die Bühne (baut sie beim ersten Mal) und hängt sie in `host` in der passenden Größe. */
export function acquireStage(host: HTMLElement, width: number, height: number): Stage {
  current ??= build();
  if (current.idle) clearTimeout(current.idle);
  current.idle = null;
  const { renderer, canvas } = current.stage;
  // Pixeldichte wie die Karte: auf schwachen Geräten (Grafikqualität) weniger Pixel.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, qualityParams().maxResolution));
  renderer.setSize(width, height);
  canvas.style.opacity = '1';
  if (canvas.parentElement !== host) host.appendChild(canvas);
  return current.stage;
}

/** Wurf fertig: Bild leeren, Leinwand aus dem DOM nehmen, nach längerer Ruhe alles freigeben. */
export function parkStage(): void {
  if (!current) return;
  current.stage.canvas.remove();
  if (current.idle) clearTimeout(current.idle);
  current.idle = setTimeout(releaseStage, IDLE_RELEASE_MS);
}

/** Gibt Renderer, Kontext und Umgebung frei. */
export function releaseStage(): void {
  if (!current) return;
  const c = current;
  current = null;
  if (c.idle) clearTimeout(c.idle);
  c.ground.geometry.dispose();
  (c.ground.material as ShadowMaterial).dispose();
  c.env.dispose();
  c.stage.canvas.remove();
  c.stage.renderer.dispose();
  c.stage.renderer.forceContextLoss();
}

/**
 * Übersetzt alle Shader vorab (parallel, sofern der Browser das kann), statt mitten in der
 * Animation. Unsichtbare Teile (Plakette, Funken) werden dafür kurz eingeblendet.
 */
export async function precompile(stage: Stage, camera: Camera): Promise<void> {
  const hidden: Object3D[] = [];
  stage.scene.traverse((o) => {
    if (!o.visible) {
      hidden.push(o);
      o.visible = true;
    }
  });
  let pending: Set<Material>;
  try {
    pending = stage.renderer.compile(stage.scene, camera);
  } finally {
    for (const o of hidden) o.visible = false;
  }
  await waitForPrograms(stage.renderer, pending);
}

/** Längstens so lange auf parallel übersetzte Shader warten (ms). */
const COMPILE_WAIT_MAX_MS = 3000;
const COMPILE_POLL_MS = 10;

interface ProgramProps {
  currentProgram?: { isReady(): boolean };
}

/**
 * Wartet, bis die Shader der Materialien fertig sind. Ersetzt `compileAsync`: dessen
 * Abfrageschleife warf einen nicht abfangbaren Fehler („reading 'isReady'“), wenn ein
 * Material zwischendurch freigegeben wurde – etwa bei mehreren Würfen kurz hintereinander.
 */
async function waitForPrograms(renderer: WebGLRenderer, pending: Set<Material>): Promise<void> {
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) return;
  const deadline = performance.now() + COMPILE_WAIT_MAX_MS;
  while (pending.size > 0 && performance.now() < deadline) {
    for (const m of [...pending]) {
      const program = (renderer.properties.get(m) as ProgramProps).currentProgram;
      if (!program || program.isReady()) pending.delete(m);
    }
    if (pending.size > 0) await new Promise((r) => setTimeout(r, COMPILE_POLL_MS));
  }
}
