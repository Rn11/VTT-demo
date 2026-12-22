import { describe, expect, it } from 'vitest';
import {
  LIGHT_PRESETS,
  darkSight,
  darkView,
  lightAt,
  lightNear,
  playerLights,
  seesShine,
  type Scene,
  type SceneLight,
  type Token,
  type Wall,
} from '../src';
import { emptyLayout, layoutLights } from '../src/mapgen/layout';
import { addProp } from '../src/mapgen/edit';

const light = (patch: Partial<SceneLight> = {}): SceneLight => ({
  ...LIGHT_PRESETS.torch,
  id: 'l1',
  x: 500,
  y: 500,
  on: true,
  ...patch,
});
const scene = (lights: SceneLight[], extra: Partial<Scene> = {}) =>
  ({
    id: 's',
    gridSize: 50,
    darkness: 1,
    walls: [],
    doors: [],
    darkZones: [],
    lights,
    ...extra,
  }) as unknown as Scene;
const eye = (x: number, y: number) =>
  ({ sceneId: 's', x, y, size: 1, light: 0, darkvision: 0, ownerPlayerId: 'p' }) as Token;

describe('Feste Lichtquellen', () => {
  it('leuchten hell bis zum Radius und doppelt so weit dämmrig', () => {
    const s = scene([light({ radius: 4 })]);
    expect(lightAt(s, [], 500 + 4 * 50, 500)).toBe('bright');
    expect(lightAt(s, [], 500 + 8 * 50, 500)).toBe('dim');
    expect(lightAt(s, [], 500 + 8 * 50 + 1, 500)).toBe('dark');
  });

  it('bleiben aus, hinter Wänden und in magischer Dunkelheit wirkungslos', () => {
    expect(lightAt(scene([light({ on: false })]), [], 500, 500)).toBe('dark');
    const walls: Wall[] = [[550, 0, 550, 1000]];
    expect(lightAt(scene([light()], { walls }), [], 600, 500)).toBe('dark');
    const darkZones = [{ id: 'z', x: 500, y: 500, r: 60 }] as Scene['darkZones'];
    expect(lightAt(scene([light()], { darkZones }), [], 650, 500)).toBe('dark');
  });

  it('verraten sich durch ihren Schein um die Ecke, aber nicht durch geschlossene Räume', () => {
    // Wand mit Lücke unten: Die Lampe selbst ist verdeckt, ihr Schein fällt durch die Lücke.
    const gap: Wall[] = [[400, 0, 400, 560]];
    const closed: Wall[] = [[400, 0, 400, 2000]];
    const seen = (walls: Wall[]) =>
      seesShine(
        darkSight(darkView(scene([light()], { walls }), [eye(300, 400)], 'p'), 3000),
        light(),
      );
    expect(seen(gap)).toBe(true);
    expect(seen(closed)).toBe(false);
  });

  it('zeigen Spielern nur brennende, ohne Herkunft', () => {
    const list = [
      light({ built: { x: 500, y: 500 } }),
      light({ id: 'l2', on: false }),
      light({ id: 'l3' }),
    ];
    const shown = playerLights(list, (l) => l.id !== 'l3');
    expect(shown).toEqual([light()]);
    expect(shown[0]).not.toHaveProperty('built');
  });

  it('trifft das nächste Licht in Reichweite', () => {
    const list = [light(), light({ id: 'l2', x: 520 })];
    expect(lightNear(list, { x: 515, y: 500 }, 20)?.id).toBe('l2');
    expect(lightNear(list, { x: 600, y: 500 }, 20)).toBeNull();
  });

  it('entstehen aus Fackeln und Feuern des Bauplans', () => {
    let l = addProp(emptyLayout(8, 8, 'stone'), 'torch', 2.5, 1.5);
    l = addProp(addProp(l, 'campfire', 5, 5), 'table', 3, 3);
    expect(layoutLights(l)).toEqual([
      { kind: 'torch', x: 175, y: 105 },
      { kind: 'hearth', x: 350, y: 350 },
    ]);
  });
});
