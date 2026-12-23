import { describe, expect, it } from 'vitest';
import { daylightAt } from '../src/daylight';
import {
  DAY,
  HOUR,
  MAX_GAME_SECONDS,
  clockText,
  elapseBuffList,
  gameSecondsOf,
  gameTimeForPlayer,
  normalizeGameTime,
  stepUnit,
  timeParts,
} from '../src/gametime';

describe('Spielzeit', () => {
  it('zerlegt Sekunden in Tag und Uhrzeit', () => {
    expect(timeParts(0)).toEqual({ day: 1, hour: 0, minute: 0 });
    expect(timeParts(2 * DAY + 14 * HOUR + 5 * 60 + 30)).toEqual({ day: 3, hour: 14, minute: 5 });
    expect(clockText(9 * HOUR + 7 * 60)).toBe('09:07');
    expect(gameSecondsOf({ day: 3, hour: 14, minute: 5 })).toBe(2 * DAY + 14 * HOUR + 300);
  });

  it('liest kaputte Werte als Standard und begrenzt', () => {
    expect(normalizeGameTime({})).toEqual({ seconds: 8 * HOUR, shown: false });
    expect(normalizeGameTime({ seconds: 'x', shown: 1 })).toEqual({
      seconds: 8 * HOUR,
      shown: false,
    });
    expect(normalizeGameTime({ seconds: -5, shown: true })).toEqual({ seconds: 0, shown: true });
    expect(normalizeGameTime({ seconds: 1e15 }).seconds).toBe(MAX_GAME_SECONDS);
  });

  it('Tageszeit, Schritt-Einheit, Sichtbarkeit', () => {
    expect(daylightAt(3 * HOUR, null).phase).toBe('night');
    expect(daylightAt(6 * HOUR, null).phase).toBe('dawn');
    expect(daylightAt(12 * HOUR, null).phase).toBe('day');
    expect(daylightAt(19 * HOUR, null).phase).toBe('dusk');
    expect(stepUnit(2 * DAY)).toEqual({ unit: 'days', n: 2 });
    expect(stepUnit(8 * HOUR)).toEqual({ unit: 'hours', n: 8 });
    expect(stepUnit(-90 * 60)).toEqual({ unit: 'minutes', n: 90 });
    expect(gameTimeForPlayer({ seconds: 1, shown: false })).toBeNull();
    expect(gameTimeForPlayer({ seconds: 1, shown: true })).toEqual({ seconds: 1, shown: true });
  });

  it('lässt Wirkungen altern und meldet abgelaufene Wirker', () => {
    const r = elapseBuffList(
      [
        { key: 'bless', rounds: 10, caster: 'a' },
        { key: 'hex', rounds: 600, caster: 'b' },
        { key: 'bane', rounds: 3, caster: null },
      ],
      10,
    );
    expect(r.buffs).toEqual([{ key: 'hex', rounds: 590, caster: 'b' }]);
    expect(r.expired).toEqual(['a']);
  });
});
