import { describe, expect, it } from 'vitest';
import {
  DARK_BURN_MIN,
  darkKey,
  darkSight,
  darkView,
  isDarkBurned,
  litCircles,
  inSightLine,
  seesInDark,
  sightEyes,
} from '../src/darkness';
import { GROUP_EYES } from '../src/rights';
import type { Door, Wall } from '../src/walls';

const scene = {
  id: 's1',
  gridSize: 50,
  darkness: 1,
  walls: [] as Wall[],
  doors: [] as Door[],
};
const tok = (x: number, light: number, sceneId = 's1', ownerPlayerId: string | null = null) => ({
  sceneId,
  x,
  y: 100,
  size: 1,
  light,
  darkvision: 0,
  ownerPlayerId,
});

describe('Dunkelheit einbrennen', () => {
  it('brennt erst ab der Schwelle ein', () => {
    expect(isDarkBurned({ darkness: DARK_BURN_MIN })).toBe(true);
    expect(isDarkBurned({ darkness: DARK_BURN_MIN - 0.01 })).toBe(false);
    expect(darkKey({ darkness: 0.5 }, darkView(scene, [tok(10, 2)], 'p1'))).toBe('');
  });

  it('nimmt nur leuchtende Figuren dieser Szene, Radius = doppeltes helles Licht', () => {
    const lit = litCircles(scene, [tok(300, 2), tok(10, 0), tok(20, 3, 'andere')]);
    // hell: 2 Felder * 50 + halbe Figur 25 = 125, dämmrig doppelt
    expect(lit).toEqual([{ x: 300, y: 100, r: 250 }]);
  });

  it('ändert den Schlüssel, wenn ein Licht wandert, sonst nicht', () => {
    const a = darkKey(scene, darkView(scene, [tok(300, 2)], 'p1'));
    expect(darkKey(scene, darkView(scene, [tok(300, 2), tok(10, 0)], 'p1'))).toBe(a);
    expect(darkKey(scene, darkView(scene, [tok(320, 2)], 'p1'))).not.toBe(a);
  });

  it('Augen nur bei Wänden; Tür öffnen oder eigene Figur bewegen ändert den Schlüssel', () => {
    const own = tok(50, 0, 's1', 'p1');
    expect(darkView(scene, [own], 'p1').eyes).toEqual([]);
    const door: Door = { id: 'd1', x1: 200, y1: 0, x2: 200, y2: 400, open: false };
    const walled = { ...scene, walls: [[0, 0, 400, 0] as Wall], doors: [door] };
    const toks = [own, tok(300, 2, 's1', 'p2')];
    const view = darkView(walled, toks, 'p1');
    expect(view.eyes).toEqual([{ x: 50, y: 100 }]);
    expect(view.walls).toHaveLength(2);
    const a = darkKey(walled, view);
    const opened = { ...walled, doors: [{ ...door, open: true }] };
    expect(darkKey(opened, darkView(opened, toks, 'p1'))).not.toBe(a);
    expect(darkKey(walled, darkView(walled, [{ ...own, x: 60 }, toks[1]!], 'p1'))).not.toBe(a);
  });

  it('Dunkelsicht nur für den Besitzer, ohne dämmrigen Saum', () => {
    const elf = { ...tok(200, 0, 's1', 'p1'), darkvision: 4 };
    // 4 Felder * 50 + halbe Figur 25 = 225
    expect(darkView(scene, [elf], 'p1').lights).toEqual([{ x: 200, y: 100, r: 225 }]);
    expect(darkView(scene, [elf], 'p2').lights).toEqual([]);
    expect(darkView(scene, [{ ...elf, sceneId: 'andere' }], 'p1').lights).toEqual([]);
  });
});

describe('Augen der Gruppe', () => {
  const at = (ownerPlayerId: string | null, over = {}) => ({
    ...tok(100, 1, 's1', ownerPlayerId),
    hidden: false,
    ...over,
  });

  it('gelten im Dunkeln für alle ohne eigene Figur auf der Szene', () => {
    expect(sightEyes(scene, [at('p1'), at('p2')], 'p1')).toBe('p1');
    expect(sightEyes(scene, [at('p2')], 'p1')).toBe(GROUP_EYES);
    expect(sightEyes(scene, [at('p1', { hidden: true })], 'p1')).toBe(GROUP_EYES);
    expect(sightEyes(scene, [at('p1', { sceneId: 's2' })], 'p1')).toBe(GROUP_EYES);
    expect(sightEyes(scene, [at('p2')], '')).toBe('');
    expect(sightEyes({ ...scene, darkness: 0.5 }, [at('p2')], 'p1')).toBe('p1');
  });

  it('sehen ohne Figuren der Gruppe nichts, auch ohne Wände', () => {
    const view = darkView(scene, [at(null)], GROUP_EYES);
    expect(view).toMatchObject({ lights: [], blind: true });
    const sight = darkSight(view, 2000);
    expect(seesInDark(sight, 100, 100, 50)).toBe(false);
    expect(inSightLine(sight, 100, 100, 50)).toBe(false);
  });
});

describe('Sicht in der Dunkelheit (Datenverkehr)', () => {
  it('sieht nur Beleuchtetes, Wände und Sichtlinien schneiden ab', () => {
    const view = { lights: [{ x: 100, y: 100, r: 100 }], walls: [], eyes: [] };
    const open = darkSight(view, 2000);
    expect(seesInDark(open, 150, 100)).toBe(true);
    expect(seesInDark(open, 230, 100)).toBe(false);
    // Rand: Figur ragt ins Licht.
    expect(seesInDark(open, 230, 100, 40)).toBe(true);

    const wall: Wall = [140, 0, 140, 200];
    const walled = darkSight({ ...view, walls: [wall], eyes: [{ x: 100, y: 100 }] }, 2000);
    expect(seesInDark(walled, 120, 100)).toBe(true);
    expect(seesInDark(walled, 170, 100)).toBe(false);
  });
});
