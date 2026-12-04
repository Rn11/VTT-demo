import { describe, expect, it } from 'vitest';
import {
  darkSight,
  decodeBits,
  encodeBits,
  exploreSight,
  exploredFits,
  exploredGrid,
  exploredKey,
  isExplored,
  type DarkView,
  type Scene,
} from '../src';

const scene = { id: 's1', mapWidth: 1000, mapHeight: 600, gridSize: 50 } as Scene;
const view = (over: Partial<DarkView> = {}): DarkView => ({
  lights: [{ x: 100, y: 100, r: 100 }],
  walls: [],
  eyes: [],
  ...over,
});

describe('Erkundeter Nebel', () => {
  it('kodiert Bitfelder verlustfrei', () => {
    const bytes = Uint8Array.from([0, 1, 255, 128, 7]);
    expect(decodeBits(encodeBits(bytes), 5)).toEqual(bytes);
    expect(decodeBits('', 3)).toEqual(new Uint8Array(3));
  });

  it('Zellen: Viertel-Feld, bei riesigen Karten gröber', () => {
    expect(exploredGrid(scene)).toEqual({ cell: 13, cols: 77, rows: 47 });
    const huge = exploredGrid({ ...scene, mapWidth: 20_000, mapHeight: 20_000 });
    expect(huge.cols).toBeLessThanOrEqual(400);
  });

  it('merkt Beleuchtetes, nichts außerhalb', () => {
    const e = exploreSight(null, scene, darkSight(view(), 2000))!;
    expect(isExplored(e, 100, 100)).toBe(true);
    expect(isExplored(e, 150, 150)).toBe(true);
    expect(isExplored(e, 400, 100)).toBe(false);
    // Nichts Neues: kein neuer Stand.
    expect(exploreSight(e, scene, darkSight(view(), 2000))).toBeNull();
  });

  it('behält Erkundetes, wenn das Licht weiterzieht', () => {
    const first = exploreSight(null, scene, darkSight(view(), 2000))!;
    const moved = view({ lights: [{ x: 700, y: 300, r: 100 }] });
    const next = exploreSight(first, scene, darkSight(moved, 2000))!;
    expect(isExplored(next, 100, 100)).toBe(true);
    expect(isExplored(next, 700, 300)).toBe(true);
    expect(exploredKey(next)).not.toBe(exploredKey(first));
  });

  it('Wände: nichts hinter der Wand', () => {
    const walled = view({ walls: [[150, 0, 150, 600]], eyes: [{ x: 100, y: 100 }] });
    const e = exploreSight(null, scene, darkSight(walled, 2000))!;
    expect(isExplored(e, 120, 100)).toBe(true);
    expect(isExplored(e, 180, 100)).toBe(false);
  });

  it('verwirft Stände nach geänderter Karte', () => {
    const e = exploreSight(null, scene, darkSight(view(), 2000))!;
    expect(exploredFits(e, scene)).toBe(true);
    expect(exploredFits(e, { ...scene, mapWidth: 1200 })).toBe(false);
    expect(exploredFits(e, { ...scene, id: 's2' })).toBe(false);
  });
});
