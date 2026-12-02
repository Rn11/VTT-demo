/**
 * Oberflächen der 3D-Würfel. Marmor-Adern entstehen im Shader aus der Objektposition
 * (keine Bilddateien, keine UV-Koordinaten nötig).
 */
import { BackSide, Color, FrontSide, Mesh, MeshPhysicalMaterial, type BufferGeometry } from 'three';

export const DICE_STYLES = ['glass', 'marble', 'gem', 'classic'] as const;
export type DiceStyle = (typeof DICE_STYLES)[number];

export interface DieLook {
  /** Sichtbare Teile (innen/außen), schon fertig mit Material. */
  meshes: Mesh[];
  /** Fläche, die bei kritischen Würfen aufleuchtet. */
  glow: MeshPhysicalMaterial;
  ink: string;
  /** Goldene Ziffern spiegeln wie Metall, weiße sind matt lackiert. */
  inkMetal: boolean;
}

const NOISE = /* glsl */ `
varying vec3 vObj;
uniform vec3 veinColor;
uniform float veinSeed;
uniform float veinStrength;
float h3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; }
  return s;
}
`;

const SWIRL = /* glsl */ `
vec4 diffuseColor = vec4( diffuse, opacity );
{
  vec3 p = vObj * 2.4 + veinSeed;
  float n = fbm(p);
  float band = 0.5 + 0.5 * sin(p.x * 2.1 + p.y * 1.4 + p.z * 0.7 + n * 7.5);
  float vein = smoothstep(0.72, 0.985, band) * veinStrength;
  float cloud = fbm(p * 1.7 + 4.0);
  diffuseColor.rgb = mix(diffuse * (0.82 + 0.3 * cloud), veinColor, vein);
}
`;

/** Verwirbelte Adern in einer zweiten Farbe. */
function swirl(m: MeshPhysicalMaterial, vein: Color, seed: number, strength: number): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinColor = { value: vein };
    shader.uniforms.veinSeed = { value: seed };
    shader.uniforms.veinStrength = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', SWIRL);
  };
  m.customProgramCacheKey = () => 'dice-swirl';
}

function hsl(c: Color) {
  return c.getHSL({ h: 0, s: 0, l: 0 });
}

/** Spielerfarbe leicht variiert, damit nicht jeder Würfel identisch aussieht. */
export function tone(hex: string, rng: () => number, lMin: number, lMax: number, sMin = 0): Color {
  const c = new Color(hex);
  const { h, s, l } = hsl(c);
  return c.setHSL(
    (h + (rng() - 0.5) * 0.02 + 1) % 1,
    Math.min(1, Math.max(sMin, s * 0.95 + 0.08)),
    Math.min(lMax, Math.max(lMin, l + (rng() - 0.5) * 0.08)),
  );
}

const CREAM = new Color('#f3e7cf');

function glassy(
  geometry: BufferGeometry,
  body: Color,
  core: Color,
  seed: number,
  frontOpacity: number,
): { meshes: Mesh[]; glow: MeshPhysicalMaterial } {
  // Innen: Rückseiten in kräftiger Farbe mit leichten Schlieren → wirkt wie Tiefe im Harz.
  // Leuchtet leicht selbst, damit das Innere nicht grau wirkt (Licht „im“ Harz).
  const inner = new MeshPhysicalMaterial({
    color: core.clone().multiplyScalar(0.6),
    emissive: core.clone().multiplyScalar(0.55),
    roughness: 0.6,
    side: BackSide,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
  });
  swirl(inner, core.clone().multiplyScalar(0.45), seed, 0.55);
  // Außen: fast klare, hochglänzende Hülle mit Spiegelungen.
  const outer = new MeshPhysicalMaterial({
    color: body,
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    specularIntensity: 1,
    ior: 1.5,
    transparent: true,
    opacity: frontOpacity,
    side: FrontSide,
    emissive: new Color(0x000000),
  });
  const back = new Mesh(geometry, inner);
  back.renderOrder = 1;
  const front = new Mesh(geometry, outer);
  front.renderOrder = 2;
  front.castShadow = true;
  return { meshes: [back, front], glow: outer };
}

export function makeLook(
  style: DiceStyle,
  color: string,
  geometry: BufferGeometry,
  rng: () => number,
): DieLook {
  const seed = rng() * 8;
  if (style === 'glass') {
    const body = tone(color, rng, 0.3, 0.42, 0.75);
    const core = tone(color, rng, 0.3, 0.4, 0.8);
    const { meshes, glow } = glassy(geometry, body, core, seed, 0.3);
    return { meshes, glow, ink: '#fbf7ef', inkMetal: false };
  }
  if (style === 'gem') {
    const body = tone(color, rng, 0.12, 0.2, 0.7);
    const core = tone(color, rng, 0.14, 0.22, 0.8);
    const { meshes, glow } = glassy(geometry, body, core, seed, 0.72);
    return { meshes, glow, ink: '#f0c75e', inkMetal: true };
  }
  if (style === 'marble') {
    const base = tone(color, rng, 0.2, 0.32, 0.55);
    const material = new MeshPhysicalMaterial({
      color: base,
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      emissive: new Color(0x000000),
    });
    swirl(material, CREAM.clone().lerp(base, 0.2), seed, 0.85);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    return { meshes: [mesh], glow: material, ink: '#f0c75e', inkMetal: true };
  }
  const body = tone(color, rng, 0.22, 0.62);
  const material = new MeshPhysicalMaterial({
    color: body,
    roughness: 0.3,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    sheen: 0.3,
    emissive: new Color(0x000000),
  });
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  return {
    meshes: [mesh],
    glow: material,
    ink: hsl(body).l > 0.5 ? '#2a1d10' : '#fff3d6',
    inkMetal: false,
  };
}
