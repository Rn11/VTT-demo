import { describe, expect, it } from 'vitest';
import { calendarSchema, moonPhase } from '@vtt/shared';
import {
  dateHint,
  earthCalendar,
  earthSky,
  fantasyCalendar,
  isEarth,
  monthsText,
  parseMonths,
  shortDate,
} from '../src/lib/calendar';

describe('Kalender im Client', () => {
  it('Vorlagen sind gültige Kalender', () => {
    for (const c of [earthCalendar(1925), fantasyCalendar()])
      expect(calendarSchema.safeParse(c).success).toBe(true);
    expect(isEarth(earthCalendar(1925))).toBe(true);
    expect(isEarth(fantasyCalendar())).toBe(false);
  });

  it('echter Kalender kennt Wochentag und Mond', () => {
    expect(earthSky(1925, 0, 1).weekday).toBe(3);
    expect(earthSky(50, 0, 1).weekday).toBe(new Date('0050-01-01T00:00Z').getUTCDay() - 1);
    // Vollmond am 15. Dezember 2024.
    const c = earthCalendar(2024);
    expect(moonPhase(c.moons[0]!, 350)).toBe(4);
    expect(shortDate(c, 350)).toBe('15. Dezember');
    expect(dateHint(c, 350)).toBe('Sonntag, 15. Dezember 2024 · Mond: Vollmond');
  });

  it('liest Monate aus Text und nennt die unlesbare Zeile', () => {
    const { months } = fantasyCalendar();
    expect(parseMonths(monthsText(months))).toEqual({ months, bad: null });
    expect(parseMonths('Hoher Mond: 28\n\n Tag des Schilds = 1').months).toEqual([
      { name: 'Hoher Mond', days: 28 },
      { name: 'Tag des Schilds', days: 1 },
    ]);
    expect(parseMonths('Januar 31\nFebruar').bad).toBe('Februar');
    expect(parseMonths('Lang 101').bad).toBe('Lang 101');
  });
});
