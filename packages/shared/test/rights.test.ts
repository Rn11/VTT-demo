import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RIGHTS,
  GROUP_EYES,
  darkView,
  hasRight,
  normalizeOwnRights,
  normalizeRights,
  requiredRight,
  seesThrough,
  type Scene,
  type Token,
} from '../src';

describe('Rechte der Spieler', () => {
  it('fehlende oder kaputte Angaben gelten als erlaubt', () => {
    expect(normalizeRights(null)).toEqual(DEFAULT_RIGHTS);
    expect(normalizeRights({ draw: false, ping: 'x', fremd: false })).toEqual({
      ...DEFAULT_RIGHTS,
      draw: false,
    });
  });

  it('eigene Ausnahme geht vor, sonst zählt die Gruppe', () => {
    const own = normalizeOwnRights({
      draw: false,
      dice: true,
      ping: null,
      ruler: 'x',
      fremd: true,
    });
    expect(own).toEqual({ draw: false, dice: true });
    expect(normalizeOwnRights(null)).toEqual({});
    const group = { ...DEFAULT_RIGHTS, dice: false, ping: false };
    expect(hasRight(group, own, 'draw')).toBe(false);
    expect(hasRight(group, own, 'dice')).toBe(true);
    expect(hasRight(group, own, 'ping')).toBe(false);
    expect(hasRight(group, undefined, 'ruler')).toBe(true);
  });

  it('ordnet Aktionen dem nötigen Recht zu', () => {
    expect(requiredRight({ type: 'drawing.create' })).toBe('draw');
    expect(requiredRight({ type: 'area.cast' })).toBe('draw');
    expect(requiredRight({ type: 'dice.roll' })).toBe('dice');
    expect(requiredRight({ type: 'caster.boost' })).toBe('dice');
    expect(requiredRight({ type: 'caster.use', action: 'flurry' })).toBe('dice');
    expect(requiredRight({ type: 'caster.use', action: 'recovery' })).toBeNull();
    expect(requiredRight({ type: 'area.remove' })).toBeNull();
    expect(requiredRight({ type: 'map.ruler', line: { ax: 0 } })).toBe('ruler');
    // Beenden geht immer, ebenso von der SL verlangte Würfe.
    expect(requiredRight({ type: 'map.ruler', line: null })).toBeNull();
    expect(requiredRight({ type: 'map.pointer', at: { x: 1, y: 1 } })).toBe('ping');
    expect(requiredRight({ type: 'map.pointer', at: null })).toBeNull();
    expect(requiredRight({ type: 'check.roll' })).toBeNull();
    expect(requiredRight({ type: 'save.roll' })).toBeNull();
  });
});

describe('Augen der Gruppe', () => {
  it('Zuschauer sehen durch alle Spielerfiguren, nie durch SL-Figuren', () => {
    expect(seesThrough('p1', GROUP_EYES)).toBe(true);
    expect(seesThrough(null, GROUP_EYES)).toBe(false);
    expect(seesThrough('p1', 'p2')).toBe(false);
  });

  it('Dunkelbild enthält Augen und Dunkelsicht aller Spielerfiguren', () => {
    const scene = {
      id: 's',
      gridSize: 50,
      walls: [[0, 0, 0, 10]],
      doors: [],
    } as unknown as Scene;
    const tok = (ownerPlayerId: string | null, x: number) =>
      ({ sceneId: 's', x, y: 0, size: 1, light: 0, darkvision: 2, ownerPlayerId }) as Token;
    const view = darkView(scene, [tok('a', 10), tok('b', 20), tok(null, 30)], GROUP_EYES);
    expect(view.eyes.map((e) => e.x)).toEqual([10, 20]);
    expect(view.lights.map((l) => l.x)).toEqual([10, 20]);
  });
});
