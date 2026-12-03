import { describe, expect, it } from 'vitest';
import {
  freshWatch,
  OUTLIER_MS,
  QUALITY,
  SLOW_SUSTAIN_MS,
  watchFrame,
  type Watch,
} from '../src/lib/quality';

/** Spielt `ms` lang Bilder im Abstand `frameMs` ab. */
function run(w: Watch, frameMs: number, ms: number, effects = true): Watch {
  for (let t = 0; t < ms; t += frameMs) w = watchFrame(w, frameMs, effects);
  return w;
}

describe('automatische Grafikqualität', () => {
  it('bleibt hoch, solange es flüssig läuft', () => {
    expect(run(freshWatch(), 16.7, 20_000).level).toBe('high');
    expect(run(freshWatch(), 33, 20_000).level).toBe('high');
  });

  it('stuft nach anhaltendem Ruckeln eine Stufe herab, dann weiter', () => {
    const once = run(freshWatch(), 80, SLOW_SUSTAIN_MS + 1500);
    expect(once.level).toBe('medium');
    expect(run(once, 80, SLOW_SUSTAIN_MS + 1500).level).toBe('low');
    expect(run(freshWatch('low'), 80, 20_000).level).toBe('low');
  });

  it('kurze Ruckler (Laden, 3D-Würfel) stufen nicht herab', () => {
    let w = freshWatch();
    for (let i = 0; i < 20; i++) {
      w = run(w, 80, 1500);
      w = run(w, 16.7, 1500);
    }
    expect(w.level).toBe('high');
  });

  it('zählt nur Bilder mit laufenden Effekten und ignoriert lange Pausen', () => {
    expect(run(freshWatch(), 80, 20_000, false).level).toBe('high');
    expect(run(freshWatch(), OUTLIER_MS + 1, 60_000).level).toBe('high');
  });

  it('niedrigere Stufen sparen überall', () => {
    const { high, medium, low } = QUALITY;
    expect(medium.ambientMs).toBeGreaterThan(high.ambientMs);
    expect(low.ambientMs).toBeGreaterThan(medium.ambientMs);
    expect(low.particles).toBeLessThan(medium.particles);
    expect(low.maxResolution).toBeLessThan(high.maxResolution);
    expect(medium.flickerDark || low.flickerDark).toBe(false);
  });
});
