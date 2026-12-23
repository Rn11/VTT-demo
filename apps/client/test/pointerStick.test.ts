import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PointerStick,
  STICK_BEAT_MS,
  STICK_SEND_MS,
  type StickSpot,
} from '../src/components/map/PointerStick';

describe('Zeigestock', () => {
  let spot: StickSpot | null;
  let sent: [string, StickSpot['at'] | null][];
  let stick: PointerStick;
  const at = (x: number, sceneId = 's1'): StickSpot => ({ sceneId, at: { x, y: 0 } });
  beforeEach(() => {
    vi.useFakeTimers();
    spot = at(1);
    sent = [];
    stick = new PointerStick(
      () => spot,
      (sceneId, p) => sent.push([sceneId, p]),
    );
  });
  afterEach(() => {
    stick.stop();
    vi.useRealTimers();
  });

  it('sendet nur, solange gehalten wird, und nimmt den Zeiger danach weg', () => {
    stick.moved();
    expect(sent).toEqual([]);
    stick.hold('key', true);
    stick.hold('key', false);
    vi.advanceTimersByTime(STICK_BEAT_MS * 3);
    expect(sent).toEqual([
      ['s1', { x: 1, y: 0 }],
      ['s1', null],
    ]);
  });

  it('drosselt schnelle Bewegungen, die letzte Stelle kommt immer an', () => {
    stick.hold('press', true);
    for (let x = 2; x <= 9; x++) {
      spot = at(x);
      stick.moved();
    }
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(STICK_SEND_MS);
    expect(sent.at(-1)).toEqual(['s1', { x: 9, y: 0 }]);
    expect(sent).toHaveLength(2);
  });

  it('meldet sich auch stillgehalten', () => {
    stick.hold('press', true);
    vi.advanceTimersByTime(STICK_BEAT_MS * 2);
    expect(sent).toHaveLength(3);
  });

  it('Szene gewechselt oder Karte verlassen: alter Zeiger verschwindet', () => {
    stick.hold('key', true);
    spot = at(5, 's2');
    vi.advanceTimersByTime(STICK_BEAT_MS);
    spot = null;
    vi.advanceTimersByTime(STICK_BEAT_MS);
    expect(sent.slice(1)).toEqual([
      ['s1', null],
      ['s2', { x: 5, y: 0 }],
      ['s2', null],
    ]);
  });

  it('zwei Griffe: erst beim Loslassen des letzten ist Schluss', () => {
    stick.hold('key', true);
    stick.hold('press', true);
    stick.hold('press', false);
    expect(sent.some(([, p]) => p === null)).toBe(false);
    stick.hold('key', false);
    expect(sent.at(-1)).toEqual(['s1', null]);
  });
});
