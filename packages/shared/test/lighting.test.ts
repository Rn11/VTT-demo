import { describe, expect, it } from 'vitest';
import {
  ambientLight,
  bestView,
  darkvisionMeters,
  lightAt,
  metersToCells,
  perceivedConditions,
  senseMeters,
  sightAdvantage,
  viewOf,
} from '../src/lighting';
import type { Door, Wall } from '../src/walls';
import type { Condition } from '../src/types';

const scene = (darkness: number, walls: Wall[] = []) => ({
  id: 's1',
  gridSize: 50,
  darkness,
  walls,
  doors: [] as Door[],
});
const tok = (x: number, light = 0, darkvision = 0, conditions: Condition[] = []) => ({
  sceneId: 's1',
  x,
  y: 100,
  size: 1,
  light,
  darkvision,
  conditions,
});

describe('Lichtstufen', () => {
  it('Umgebung: hell, ab 0,35 dämmrig, ab 0,85 dunkel', () => {
    expect(ambientLight(0)).toBe('bright');
    expect(ambientLight(0.35)).toBe('dim');
    expect(ambientLight(0.85)).toBe('dark');
  });

  it('Licht einer Figur: hell im Radius, dämmrig bis doppelt, Wände halten es auf', () => {
    const torch = tok(0, 2); // hell 125 px, dämmrig 250 px
    expect(lightAt(scene(1), [torch], 100, 100)).toBe('bright');
    expect(lightAt(scene(1), [torch], 200, 100)).toBe('dim');
    expect(lightAt(scene(1), [torch], 300, 100)).toBe('dark');
    expect(lightAt(scene(1, [[50, 0, 50, 200]]), [torch], 100, 100)).toBe('dark');
    // Andere Szene leuchtet nicht.
    expect(lightAt(scene(1), [{ ...torch, sceneId: 's2' }], 100, 100)).toBe('dark');
  });
});

describe('Sicht', () => {
  it('hell und offen = klar; dämmrig = verschleiert; dunkel = nichts', () => {
    expect(viewOf(scene(0), [], tok(0), tok(100))).toBe('clear');
    expect(viewOf(scene(0.5), [], tok(0), tok(100))).toBe('obscured');
    expect(viewOf(scene(1), [], tok(0), tok(100))).toBe('none');
  });

  it('Dunkelsicht: dunkel wird dämmrig, dämmrig hell – nur in Reichweite', () => {
    expect(viewOf(scene(1), [], tok(0, 0, 2), tok(100))).toBe('obscured');
    expect(viewOf(scene(0.5), [], tok(0, 0, 2), tok(100))).toBe('clear');
    expect(viewOf(scene(1), [], tok(0, 0, 2), tok(500))).toBe('none');
  });

  it('Wand, blind, unsichtbar: keine Sicht', () => {
    expect(viewOf(scene(0, [[50, 0, 50, 200]]), [], tok(0), tok(100))).toBe('none');
    expect(viewOf(scene(0), [], tok(0, 0, 0, ['blinded']), tok(100))).toBe('none');
    expect(viewOf(scene(0), [], tok(0), tok(100, 0, 0, ['invisible']))).toBe('none');
  });

  it('beste Sicht mehrerer Figuren zählt', () => {
    const lit = [tok(100, 1)];
    expect(bestView(scene(1), lit, [tok(0), tok(400, 0, 0, ['blinded'])], [tok(100)])).toBe(
      'clear',
    );
  });
});

describe('Vorteil/Nachteil aus Sicht', () => {
  it('ungesehenes Ziel = Nachteil, ungesehener Angreifer = Vorteil', () => {
    expect(sightAdvantage('none', 'clear', [], [])).toEqual([
      { reason: 'unseenTarget', effect: 'disadvantage' },
    ]);
    expect(sightAdvantage('clear', 'none', [], [])).toEqual([
      { reason: 'unseenAttacker', effect: 'advantage' },
    ]);
    expect(sightAdvantage('obscured', 'obscured', [], [])).toEqual([]);
  });

  it('nicht doppelt neben Zuständen (blind, unsichtbar, versteckt)', () => {
    expect(sightAdvantage('none', 'none', ['blinded'], ['blinded'])).toEqual([]);
    expect(sightAdvantage('none', 'none', ['hidden'], ['invisible'])).toEqual([]);
  });
});

describe('Dunkelsicht aus Sinnen', () => {
  it('liest Meter und Fuß', () => {
    expect(darkvisionMeters('Blindsicht 3 m, Dunkelsicht 18 m')).toBe(18);
    expect(darkvisionMeters('blindsight 10 ft, darkvision 60 ft')).toBe(18);
    expect(darkvisionMeters('Dunkelsicht 36 m')).toBe(36);
    expect(darkvisionMeters('Blindsicht 18 m')).toBe(0);
  });

  it('rechnet in Felder der Szene um', () => {
    expect(metersToCells({ gridDistance: 1.5, gridUnit: 'm' }, 18)).toBe(12);
    expect(metersToCells({ gridDistance: 5, gridUnit: 'ft' }, 18)).toBe(12);
  });
});

describe('Besondere Sinne', () => {
  const with_ = (x: number, senses: Record<string, number>, conditions: Condition[] = []) => ({
    ...tok(x, 0, 0, conditions),
    ...senses,
  });

  it('Blindsicht und Erschütterungssinn: Dunkelheit, blind, unsichtbar egal – nur in Reichweite', () => {
    for (const sense of ['blindsight', 'tremorsense']) {
      const o = with_(0, { [sense]: 2 }, ['blinded']);
      expect(viewOf(scene(1), [], o, tok(100, 0, 0, ['invisible']))).toBe('clear');
      expect(viewOf(scene(1), [], o, tok(500))).toBe('none');
      expect(viewOf(scene(1, [[50, 0, 50, 200]]), [], o, tok(100))).toBe('none');
    }
    // Bewusstlos nimmt auch Blindsicht nichts wahr.
    expect(viewOf(scene(0), [], with_(0, { blindsight: 2 }, ['unconscious']), tok(100))).toBe(
      'none',
    );
  });

  it('Wahre Sicht: sieht Unsichtbares und im Dunkeln hell, hilft aber nicht gegen blind', () => {
    const o = with_(0, { truesight: 2 });
    expect(viewOf(scene(1), [], o, tok(100, 0, 0, ['invisible']))).toBe('clear');
    expect(viewOf(scene(1), [], o, tok(500, 0, 0, ['invisible']))).toBe('none');
    expect(viewOf(scene(0), [], with_(0, { truesight: 2 }, ['blinded']), tok(100))).toBe('none');
  });

  it('Reichweiten aus Sinne-Texten (deutsch/englisch, Meter/Fuß)', () => {
    const de = 'Blindsicht 9 m, Erschütterungssinn 18 m, Wahre Sicht 36 m, Dunkelsicht 18 m';
    expect(senseMeters(de, 'blindsight')).toBe(9);
    expect(senseMeters(de, 'tremorsense')).toBe(18);
    expect(senseMeters(de, 'truesight')).toBe(36);
    expect(senseMeters(de, 'darkvision')).toBe(18);
    expect(senseMeters('blindsight 30 ft, truesight 120 ft', 'truesight')).toBe(36);
    expect(senseMeters('tremorsense 60 ft.', 'tremorsense')).toBe(18);
    expect(senseMeters('Dunkelsicht 18 m', 'blindsight')).toBe(0);
  });

  it('Wahrnehmung hebt Vorteil/Nachteil aus „blind“ und „unsichtbar“ auf', () => {
    const sources = [
      { condition: 'blinded', side: 'attacker', effect: 'disadvantage' },
      { condition: 'invisible', side: 'target', effect: 'disadvantage' },
      { condition: 'invisible', side: 'attacker', effect: 'advantage' },
      { condition: 'blinded', side: 'target', effect: 'advantage' },
      { condition: 'prone', side: 'target', effect: 'advantage' },
    ] as const;
    const kept = (a: 'clear' | 'none', t: 'clear' | 'none') =>
      perceivedConditions(sources, a, t).map((s) =>
        'condition' in s ? `${s.side}:${s.condition}` : '',
      );
    expect(kept('none', 'none')).toHaveLength(5);
    expect(kept('clear', 'none')).toEqual(['attacker:invisible', 'target:blinded', 'target:prone']);
    expect(kept('none', 'clear')).toEqual(['attacker:blinded', 'target:invisible', 'target:prone']);
    expect(kept('clear', 'clear')).toEqual(['target:prone']);
  });
});
