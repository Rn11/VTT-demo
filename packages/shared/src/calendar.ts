import { z } from 'zod';
import { MAX_GAME_DAY } from './gametime';

/**
 * Kalender der Spielwelt (#128): eigene Monate, Wochentage, Schalttage und Monde zur Spielzeit
 * (gametime.ts). Gespeichert wird weiter nur der Spieltag; der Kalender rechnet ihn in ein Datum um.
 * Einträge hängen am Spieltag. Spieler sehen den Kalender nur bei eingeblendeter Spielzeit und
 * darin nur freigegebene Einträge.
 */

export const CALENDAR_MONTHS_MAX = 24;
export const CALENDAR_MONTH_DAYS_MAX = 100;
export const CALENDAR_WEEKDAYS_MAX = 14;
export const CALENDAR_MOONS_MAX = 4;
export const CALENDAR_NAME_MAX = 40;
export const CALENDAR_SUFFIX_MAX = 20;
export const CALENDAR_YEAR_MAX = 99_999;
export const CALENDAR_EVENTS_MAX = 300;
export const CALENDAR_EVENT_TITLE_MAX = 80;
export const CALENDAR_EVENT_TEXT_MAX = 1000;
export const MOON_CYCLE_MIN = 2;
export const MOON_CYCLE_MAX = 1000;

/** Schaltregel: jedes vierte Jahr, oder wie auf der Erde (ohne 1900, mit 2000). */
export const LEAP_RULES = ['every4', 'gregorian'] as const;
export type LeapRule = (typeof LEAP_RULES)[number];

const name = z.string().trim().min(1).max(CALENDAR_NAME_MAX);
const index = z.number().int().min(0);

export const calendarSchema = z
  .object({
    months: z
      .array(z.object({ name, days: z.number().int().min(1).max(CALENDAR_MONTH_DAYS_MAX) }))
      .min(1)
      .max(CALENDAR_MONTHS_MAX),
    /** Leer = Kalender ohne Wochen. */
    weekdays: z.array(name).max(CALENDAR_WEEKDAYS_MAX),
    /** Schalttag am Ende von `month` (null = keine Schaltjahre). */
    leap: z.object({ month: index, rule: z.enum(LEAP_RULES) }).nullable(),
    moons: z
      .array(
        z.object({
          name,
          /** Umlauf in Tagen (auch gebrochen, z. B. 29,53). */
          cycle: z.number().min(MOON_CYCLE_MIN).max(MOON_CYCLE_MAX),
          /** Tage seit Neumond zu Beginn von Spieltag 1. */
          age: z.number().min(0).max(MOON_CYCLE_MAX),
        }),
      )
      .max(CALENDAR_MOONS_MAX),
    /** Datum von Spieltag 1; `month` und `weekday` ab 0. */
    start: z.object({
      year: z.number().int().min(1).max(CALENDAR_YEAR_MAX),
      month: index,
      day: z.number().int().min(1),
      weekday: index,
    }),
    /** Zeitrechnung hinter dem Jahr, z. B. „n. d. F.“ (darf leer sein). */
    suffix: z.string().trim().max(CALENDAR_SUFFIX_MAX),
  })
  .superRefine((c, ctx) => {
    const bad = (path: string[]) => ctx.addIssue({ code: 'custom', path, message: 'range' });
    if (c.leap && c.leap.month >= c.months.length) bad(['leap', 'month']);
    if (c.start.weekday >= Math.max(1, c.weekdays.length)) bad(['start', 'weekday']);
    if (c.start.month >= c.months.length) bad(['start', 'month']);
    else if (c.start.day > monthDays(c, c.start.year, c.start.month)) bad(['start', 'day']);
  });
export type Calendar = z.infer<typeof calendarSchema>;

const eventInput = z.object({
  /** Spieltag (ab 1). */
  day: z.number().int().min(1).max(MAX_GAME_DAY),
  title: z.string().trim().min(1).max(CALENDAR_EVENT_TITLE_MAX),
  text: z.string().trim().max(CALENDAR_EVENT_TEXT_MAX),
  /** Jedes Jahr am selben Datum (Feste). */
  yearly: z.boolean(),
  /** Für Spieler freigegeben. */
  shown: z.boolean(),
});
export const calendarEventSchema = eventInput.extend({ id: z.string().min(1).max(64) });
export type CalendarEvent = z.infer<typeof calendarEventSchema>;

export const calendarDataSchema = z.object({
  calendar: calendarSchema.nullable(),
  events: z.array(calendarEventSchema).max(CALENDAR_EVENTS_MAX),
});
export type CalendarData = z.infer<typeof calendarDataSchema>;

export const EMPTY_CALENDAR: CalendarData = { calendar: null, events: [] };

/** Alle nur für die SL. */
export const calendarMessages = [
  /** Kalender einrichten oder ändern; null = nur noch Tage zählen (Einträge bleiben gespeichert). */
  z.object({ type: z.literal('calendar.set'), calendar: calendarSchema.nullable() }),
  /** Eintrag anlegen (ohne `id`) oder ändern. */
  z.object({
    type: z.literal('calendar.saveEvent'),
    id: z.string().min(1).max(64).optional(),
    event: eventInput,
  }),
  z.object({ type: z.literal('calendar.deleteEvent'), id: z.string().min(1).max(64) }),
] as const;

/** Gespeicherten Stand lesen; Unbrauchbares = kein Kalender. */
export function normalizeCalendar(raw: unknown): CalendarData {
  const r = calendarDataSchema.safeParse(raw);
  return r.success ? r.data : EMPTY_CALENDAR;
}

/** Sicht der Spieler: nichts ohne Spielzeit oder Kalender, sonst nur freigegebene Einträge. */
export function calendarForPlayer(data: CalendarData, timeShown: boolean): CalendarData | null {
  if (!timeShown || !data.calendar) return null;
  return { calendar: data.calendar, events: data.events.filter((e) => e.shown) };
}

export interface CalendarDate {
  year: number;
  /** Ab 0. */
  month: number;
  /** Ab 1. */
  day: number;
}

type YearShape = Pick<Calendar, 'months' | 'leap'>;

function isLeapYear(rule: LeapRule, year: number): boolean {
  if (year % 4 !== 0) return false;
  return rule === 'every4' || year % 100 !== 0 || year % 400 === 0;
}

export function monthDays(c: YearShape, year: number, month: number): number {
  const extra = c.leap?.month === month && isLeapYear(c.leap.rule, year) ? 1 : 0;
  return (c.months[month]?.days ?? 0) + extra;
}

function yearDays(c: YearShape, year: number): number {
  return c.months.reduce((sum, _, m) => sum + monthDays(c, year, m), 0);
}

/** Tage vom Jahresanfang bis zum Datum (1. Tag = 0). */
function dayOfYear(c: YearShape, d: CalendarDate): number {
  let sum = d.day - 1;
  for (let m = 0; m < d.month; m++) sum += monthDays(c, d.year, m);
  return sum;
}

/** Vergangener Anteil des Jahres an einem Spieltag, 0 bis unter 1 (für Jahreszeiten). */
export function yearShare(c: Calendar, gameDay: number): number {
  const date = dateOfDay(c, gameDay);
  return dayOfYear(c, date) / yearDays(c, date.year);
}

/** Datum eines Spieltags (ab 1). */
export function dateOfDay(c: Calendar, gameDay: number): CalendarDate {
  let rest = dayOfYear(c, c.start) + Math.max(1, gameDay) - 1;
  let year = c.start.year;
  for (let len = yearDays(c, year); rest >= len; len = yearDays(c, year)) {
    rest -= len;
    year++;
  }
  let month = 0;
  for (let len = monthDays(c, year, 0); rest >= len; len = monthDays(c, year, month)) {
    rest -= len;
    month++;
  }
  return { year, month, day: rest + 1 };
}

/**
 * Spieltag eines Datums. Im Startjahr auch vor Spieltag 1 (dann ≤ 0); null, wenn es das Datum
 * nicht gibt oder es vor dem Startjahr liegt.
 */
export function dayOfDate(c: Calendar, d: CalendarDate): number | null {
  if (d.year < c.start.year || d.year > c.start.year + MAX_GAME_DAY) return null;
  if (d.day < 1 || d.day > monthDays(c, d.year, d.month)) return null;
  let sum = dayOfYear(c, d) - dayOfYear(c, c.start) + 1;
  for (let y = c.start.year; y < d.year; y++) sum += yearDays(c, y);
  return sum;
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Wochentag ab 0 (0 auch ohne Wochen). */
export function weekdayOf(c: Calendar, gameDay: number): number {
  return c.weekdays.length ? mod(c.start.weekday + gameDay - 1, c.weekdays.length) : 0;
}

export type Moon = Calendar['moons'][number];

/** Mondphase zu Mittag des Spieltags in Achteln: 0 Neumond, 2 Halbmond, 4 Vollmond, 6 Halbmond. */
export function moonPhase(moon: Moon, gameDay: number): number {
  const age = mod(moon.age + gameDay - 0.5, moon.cycle);
  return Math.round((age / moon.cycle) * 8) % 8;
}

/** Neumond, Halbmond oder Vollmond (0, 2, 4, 6) genau an diesem Tag, sonst null. */
export function moonTurn(moon: Moon, gameDay: number): number | null {
  // Viertel des Umlaufs, die bis zum Beginn des Tags schon angefangen haben.
  const begun = (day: number) => Math.ceil(((moon.age + day - 1) * 4) / moon.cycle);
  const turn = begun(gameDay);
  return turn === begun(gameDay + 1) ? null : mod(turn, 4) * 2;
}

/** Fällt der Eintrag auf den Spieltag? Jährliche zählen ab ihrem ersten Tag. */
function fallsOn(first: CalendarDate, e: CalendarEvent, gameDay: number, d: CalendarDate): boolean {
  if (e.day === gameDay) return true;
  return e.yearly && gameDay > e.day && first.month === d.month && first.day === d.day;
}

/** Einträge je Spieltag im Bereich (beide Enden inklusive), nur Tage mit Einträgen. */
export function eventsBetween(
  c: Calendar,
  events: readonly CalendarEvent[],
  from: number,
  to: number,
): Map<number, CalendarEvent[]> {
  const found = new Map<number, CalendarEvent[]>();
  if (events.length === 0 || to < from) return found;
  const firsts = events.map((e) => ({ e, first: dateOfDay(c, e.day) }));
  let date = dateOfDay(c, from);
  for (let day = Math.max(1, from); day <= to; day++) {
    const hits = firsts.filter(({ e, first }) => fallsOn(first, e, day, date)).map(({ e }) => e);
    if (hits.length) found.set(day, hits);
    date = nextDate(c, date);
  }
  return found;
}

function nextDate(c: YearShape, d: CalendarDate): CalendarDate {
  if (d.day < monthDays(c, d.year, d.month)) return { ...d, day: d.day + 1 };
  if (d.month + 1 < c.months.length) return { ...d, month: d.month + 1, day: 1 };
  return { year: d.year + 1, month: 0, day: 1 };
}

/** Jahr samt Zeitrechnung, z. B. „1492 n. d. F.“. */
export function yearText(c: Calendar, year: number): string {
  return c.suffix ? `${year} ${c.suffix}` : String(year);
}
