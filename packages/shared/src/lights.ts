import { z } from 'zod';
import type { Scene, Token } from './types';

/**
 * Feste Lichtquellen (Foundry, Roll20): Licht ohne Figur auf der Karte, z. B. Kerze, Wandfackel,
 * Kamin oder Mondstrahl (`scenes.lights`). Nur die SL setzt sie. Sie leuchten nach denselben Regeln
 * wie das Licht der Figuren: hell bis `radius`, dämmrig doppelt so weit, Wände halten auf.
 */
export const LIGHT_KINDS = ['torch', 'candle', 'lantern', 'hearth', 'moon', 'magic'] as const;
export type LightKind = (typeof LIGHT_KINDS)[number];

/** Größter Lichtradius und größte Reichweite eines Sinns in Feldern (auch für Figuren). */
export const LIGHT_MAX = 30;
export const LIGHT_MIN = 0.5;
/** Höchstzahl fester Lichter je Szene. */
export const SCENE_LIGHTS_MAX = 200;

/** Aussehen und Reichweite, unabhängig vom Ort. */
export interface LightLook {
  kind: LightKind;
  /** Helles Licht in Feldern ab der Mitte. */
  radius: number;
  /** Farbe des Scheins (#rrggbb). */
  color: string;
  flicker: boolean;
}

export interface SceneLight extends LightLook {
  id: string;
  /** Mitte in Kartenpixeln. */
  x: number;
  y: number;
  on: boolean;
  /** Spieler dürfen es mit einer Figur daneben löschen und anzünden. */
  usable?: boolean;
  /** Platz im Karten-Baukasten: Daran erkennt ein Neubau das Licht wieder, auch verschoben (nur SL). */
  built?: { x: number; y: number };
}

/** Übliche Werte (1 Feld = 1,5 m): Kerze 1,5 m, Fackel 6 m, Laterne 9 m helles Licht. */
export const LIGHT_PRESETS: Record<LightKind, LightLook> = {
  torch: { kind: 'torch', radius: 4, color: '#ffa64d', flicker: true },
  candle: { kind: 'candle', radius: 1, color: '#ffc46b', flicker: true },
  lantern: { kind: 'lantern', radius: 6, color: '#ffd08a', flicker: false },
  hearth: { kind: 'hearth', radius: 5, color: '#ff8a3d', flicker: true },
  moon: { kind: 'moon', radius: 2, color: '#a9c4ff', flicker: false },
  magic: { kind: 'magic', radius: 4, color: '#8fe0ff', flicker: false },
};

const COORD_MAX = 100_000;
/** Im Baustein in Feldern ab der Setzstelle. */
const CELLS_MAX = 20_000;
const id = z.string().min(1).max(64);
const coord = z.number().finite().min(-COORD_MAX).max(COORD_MAX);
const cells = z.number().finite().min(-CELLS_MAX).max(CELLS_MAX);

const look = {
  kind: z.enum(LIGHT_KINDS),
  radius: z.number().finite().min(LIGHT_MIN).max(LIGHT_MAX),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  flicker: z.boolean(),
};
const stored = {
  ...look,
  id,
  on: z.boolean(),
  usable: z.boolean().optional(),
  built: z.object({ x: coord, y: coord }).optional(),
};

export const lightSchema = z.object({ ...stored, x: coord, y: coord });
export const prefabLightSchema = z.object({ ...stored, x: cells, y: cells });

const patchSchema = z
  .object({ ...look, x: coord, y: coord, on: z.boolean(), usable: z.boolean() })
  .partial();
export type LightPatch = z.infer<typeof patchSchema>;

/** Alle nur für die Spielleitung, außer `light.use`. */
export const lightMessages = [
  z.object({ type: z.literal('light.add'), sceneId: id, x: coord, y: coord, look: z.object(look) }),
  z.object({ type: z.literal('light.update'), sceneId: id, id, patch: patchSchema }),
  z.object({ type: z.literal('light.remove'), sceneId: id, id }),
  /** Löschen oder anzünden: SL immer, Spieler an freigegebenen Lichtern neben ihrer Figur. */
  z.object({ type: z.literal('light.use'), sceneId: id, id, on: z.boolean() }),
] as const;

type LightBody = Pick<Token, 'sceneId' | 'x' | 'y' | 'size' | 'light' | 'elevation'>;

/** Brennende feste Lichter als Lichtquellen ohne Ausdehnung, für dieselbe Rechnung wie Figuren. */
export const lightBodies = (
  scene: Pick<Scene, 'id'> & Partial<Pick<Scene, 'lights'>>,
): LightBody[] =>
  (scene.lights ?? [])
    .filter((l) => l.on)
    .map(({ x, y, radius }) => ({
      sceneId: scene.id,
      x,
      y,
      size: 0,
      light: radius,
      elevation: 0,
    }));

/** Licht, das Spieler sehen oder ertasten dürfen: brennt oder ist zum Anzünden freigegeben. */
const isKnownLight = (l: SceneLight): boolean => l.on || l.usable === true;

/** Lichter für Spieler: ausgeschaltete fehlen (außer freigegebene), die Herkunft bleibt SL-Wissen. */
export function playerLights(
  lights: readonly SceneLight[],
  sees: (l: SceneLight) => boolean,
): SceneLight[] {
  return lights
    .filter((l) => isKnownLight(l) && sees(l))
    .map(({ id, x, y, kind, radius, color, flicker, on, usable }) => ({
      id,
      x,
      y,
      kind,
      radius,
      color,
      flicker,
      on,
      ...(usable ? { usable } : {}),
    }));
}

/** Nächstes Licht in Reichweite eines Punkts. */
export function lightNear<T extends { x: number; y: number }>(
  lights: readonly T[],
  p: { x: number; y: number },
  reach: number,
): T | null {
  let best: T | null = null;
  let distance = reach;
  for (const l of lights) {
    const d = Math.hypot(l.x - p.x, l.y - p.y);
    if (d <= distance) [best, distance] = [l, d];
  }
  return best;
}
