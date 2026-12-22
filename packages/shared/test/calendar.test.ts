import { describe, expect, it } from 'vitest';
import {
  calendarForPlayer,
  calendarSchema,
  dateOfDay,
  dayOfDate,
  eventsBetween,
  moonPhase,
  moonTurn,
  normalizeCalendar,
  weekdayOf,
  type Calendar,
  type CalendarEvent,
} from '../src';

const EARTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** 1. Januar 1925 war ein Donnerstag (0 = Montag). */
const earth: Calendar = {
  months: EARTH_DAYS.map((days, i) => ({ name: `M${i + 1}`, days })),
  weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
  leap: { month: 1, rule: 'gregorian' },
  moons: [],
  start: { year: 1925, month: 0, day: 1, weekday: 3 },
  suffix: '',
};
const event = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'e',
  day: 1,
  title: 'Fest',
  text: '',
  yearly: false,
  shown: false,
  ...over,
});

describe('Kalender', () => {
  it('rechnet wie der echte Kalender, samt Schaltjahren und Wochentagen', () => {
    for (const day of [1, 31, 32, 365, 366, 1155, 1156, 27_454, 40_000]) {
      const real = new Date(Date.UTC(1925, 0, day));
      const date = dateOfDay(earth, day);
      expect(date).toEqual({
        year: real.getUTCFullYear(),
        month: real.getUTCMonth(),
        day: real.getUTCDate(),
      });
      expect(weekdayOf(earth, day)).toBe((real.getUTCDay() + 6) % 7);
      expect(dayOfDate(earth, date)).toBe(day);
    }
  });

  it('kennt Daten vor Spieltag 1 im Startjahr, sonst keine ungültigen', () => {
    const c = { ...earth, start: { year: 1925, month: 2, day: 1, weekday: 6 } };
    expect(dayOfDate(c, { year: 1925, month: 1, day: 28 })).toBe(0);
    expect(weekdayOf(c, 0)).toBe(5);
    expect(dayOfDate(c, { year: 1924, month: 11, day: 31 })).toBeNull();
    expect(dayOfDate(c, { year: 1925, month: 1, day: 29 })).toBeNull();
    expect(dayOfDate(c, { year: 1928, month: 1, day: 29 })).not.toBeNull();
  });

  it('Schaltregel every4 zählt auch volle Jahrhunderte', () => {
    const c = { ...earth, leap: { month: 1, rule: 'every4' as const } };
    expect(dayOfDate(c, { year: 2100, month: 1, day: 29 })).not.toBeNull();
    expect(dayOfDate(earth, { year: 2100, month: 1, day: 29 })).toBeNull();
  });

  it('Monde: Phasen im Umlauf, jede Wende genau einmal', () => {
    const moon = { name: 'Mond', cycle: 28, age: 0 };
    expect([1, 7, 14, 21, 28].map((d) => moonPhase(moon, d))).toEqual([0, 2, 4, 6, 0]);
    const turns = Array.from({ length: 56 }, (_, i) => i + 1).flatMap((day) => {
      const phase = moonTurn(moon, day);
      return phase === null ? [] : [[day, phase]];
    });
    expect(turns.slice(0, 5)).toEqual([
      [1, 0],
      [8, 2],
      [15, 4],
      [22, 6],
      [29, 0],
    ]);
    expect(turns).toHaveLength(8);
  });

  it('Einträge: einmalig, jährlich ab dem ersten Tag, Schalttag nur in Schaltjahren', () => {
    const once = event({ id: 'a', day: 10 });
    const yearly = event({ id: 'b', day: 40, yearly: true });
    const hits = eventsBetween(earth, [once, yearly], 1, 800);
    expect([...hits.keys()]).toEqual([10, 40, 405, 770]);
    const leapDay = dayOfDate(earth, { year: 1928, month: 1, day: 29 })!;
    const leap = event({ day: leapDay, yearly: true });
    expect([...eventsBetween(earth, [leap], 1, leapDay + 1500).keys()]).toEqual([
      leapDay,
      leapDay + 1461,
    ]);
  });

  it('Spieler: nichts ohne Spielzeit, sonst nur freigegebene Einträge', () => {
    const open = event({ id: 'open', shown: true });
    const data = { calendar: earth, events: [open, event({ id: 'geheim' })] };
    expect(calendarForPlayer(data, false)).toBeNull();
    expect(calendarForPlayer({ ...data, calendar: null }, true)).toBeNull();
    expect(calendarForPlayer(data, true)).toEqual({ calendar: earth, events: [open] });
  });

  it('weist unmögliche Kalender ab', () => {
    const ok = (over: Partial<Calendar>) => calendarSchema.safeParse({ ...earth, ...over }).success;
    expect(ok({})).toBe(true);
    expect(ok({ months: [] })).toBe(false);
    expect(ok({ leap: { month: 12, rule: 'every4' } })).toBe(false);
    expect(ok({ start: { ...earth.start, month: 12 } })).toBe(false);
    expect(ok({ start: { ...earth.start, month: 1, day: 29 } })).toBe(false);
    expect(ok({ start: { ...earth.start, weekday: 7 } })).toBe(false);
    expect(normalizeCalendar({ calendar: 5 })).toEqual({ calendar: null, events: [] });
  });
});
