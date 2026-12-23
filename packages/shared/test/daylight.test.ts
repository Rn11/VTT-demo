import { describe, expect, it } from 'vitest';
import {
  DARK_BURN_MIN,
  DAY,
  HOUR,
  ambientLight,
  daylightAt,
  seasonOf,
  suggestWeather,
  type Calendar,
} from '../src';

/** Zwölf Monate zu 30 Tagen, Neumond an Spieltag 1, Vollmond an Tag 15. */
const calendar: Calendar = {
  months: Array.from({ length: 12 }, (_, i) => ({ name: `M${i + 1}`, days: 30 })),
  weekdays: [],
  leap: null,
  moons: [{ name: 'Mond', cycle: 28, age: 0 }],
  start: { year: 1, month: 0, day: 1, weekday: 0 },
  suffix: '',
};
const at = (day: number, hour: number) => (day - 1) * DAY + hour * HOUR;

describe('Tageslicht', () => {
  it('ohne Kalender: Tag hell, Nacht dunkel, dazwischen Dämmerung', () => {
    const dark = (h: number) => daylightAt(at(1, h), null).darkness;
    expect(dark(12)).toBe(0);
    expect(dark(23)).toBe(0.75);
    expect(dark(3)).toBe(0.75);
    expect(dark(6)).toBeGreaterThan(dark(7));
    expect(dark(20)).toBeGreaterThan(dark(19));
    expect(daylightAt(at(1, 23), null).season).toBeNull();
  });

  it('Neumond ist für Spieler schwarz, Vollmond nur dämmrig', () => {
    const newMoon = daylightAt(at(1, 1), calendar).darkness;
    const fullMoon = daylightAt(at(15, 1), calendar).darkness;
    expect(newMoon).toBeGreaterThanOrEqual(DARK_BURN_MIN);
    expect(ambientLight(fullMoon)).toBe('dim');
  });

  it('im Sommer bleibt es abends länger hell als im Winter', () => {
    const summer = daylightAt(at(170, 18.5), calendar);
    const winter = daylightAt(at(351, 18.5), calendar);
    expect(summer).toMatchObject({ phase: 'day', darkness: 0, season: 'summer' });
    expect(winter).toMatchObject({ phase: 'dusk', season: 'winter' });
  });

  it('Jahreszeiten: Der letzte Monat gehört schon zum Winter', () => {
    const months = Array.from({ length: 12 }, (_, m) => seasonOf(calendar, m * 30 + 15));
    expect(months).toEqual([
      ...['winter', 'winter', 'spring', 'spring', 'spring', 'summer'],
      ...['summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'],
    ]);
  });

  it('Wettervorschlag: fest je Tag, Schnee nur im Winter', () => {
    const days = Array.from({ length: 360 }, (_, i) => i + 1);
    const snow = days.filter((d) => suggestWeather(calendar, d) === 'snow');
    expect(snow.length).toBeGreaterThan(10);
    expect(new Set(snow.map((d) => seasonOf(calendar, d)))).toEqual(new Set(['winter']));
    expect(new Set(days.map((d) => suggestWeather(null, d)))).toEqual(
      new Set(['none', 'rain', 'mist']),
    );
    expect(suggestWeather(calendar, 42)).toBe(suggestWeather(calendar, 42));
  });
});
