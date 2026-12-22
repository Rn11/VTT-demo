import {
  CALENDAR_MONTH_DAYS_MAX,
  dateOfDay,
  moonPhase,
  weekdayOf,
  yearText,
  type Calendar,
  type Moon,
} from '@vtt/shared';
import { t, type TextKey } from '../i18n';

/** Kalender der Spielwelt (#128): Vorlagen, Anzeige und Texteingabe des Editors. */

const MOON_ICONS = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'] as const;
const MOON_TEXT = [
  'moonNew',
  'moonWaxing',
  'moonFirstQuarter',
  'moonWaxing',
  'moonFull',
  'moonWaning',
  'moonLastQuarter',
  'moonWaning',
] as const satisfies readonly TextKey[];

export const moonIcon = (phase: number): string => MOON_ICONS[phase] ?? '';

/** „Mond: Vollmond“ */
export const moonLabel = (moon: Moon, phase: number): string =>
  `${moon.name}: ${t(MOON_TEXT[phase] ?? 'moonNew')}`;

/** Kurzes Datum für die Kopfleiste: „12. Januar“. */
export function shortDate(c: Calendar, gameDay: number): string {
  const d = dateOfDay(c, gameDay);
  return t('calDateShort', { day: d.day, month: c.months[d.month]!.name });
}

/** „Montag, 12. Januar 1925“, ohne Wochen ohne Wochentag. */
export function longDate(c: Calendar, gameDay: number): string {
  const d = dateOfDay(c, gameDay);
  const text = `${shortDate(c, gameDay)} ${yearText(c, d.year)}`;
  const weekday = c.weekdays[weekdayOf(c, gameDay)];
  return weekday ? `${weekday}, ${text}` : text;
}

/** Datum samt Mondphasen (Hinweistext der Uhr). */
export function dateHint(c: Calendar, gameDay: number): string {
  return [longDate(c, gameDay), ...c.moons.map((m) => moonLabel(m, moonPhase(m, gameDay)))].join(
    ' · ',
  );
}

const DAY_MS = 86_400_000;
const EARTH_MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const EARTH_MOON_CYCLE = 29.530588;
/** Ein bekannter Neumond: 6. Januar 2000, 18:14 UTC. */
const EARTH_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

/** Aufbau des echten Kalenders (Namen egal)? Dann stehen Wochentag und Mond fest. */
export function isEarth(c: Pick<Calendar, 'months' | 'weekdays' | 'leap'>): boolean {
  return (
    c.leap?.rule === 'gregorian' &&
    c.leap.month === 1 &&
    c.weekdays.length === 7 &&
    c.months.length === EARTH_MONTH_DAYS.length &&
    c.months.every((m, i) => m.days === EARTH_MONTH_DAYS[i])
  );
}

/** Echter Wochentag (0 = Montag) und Mondalter eines Datums. */
export function earthSky(
  year: number,
  month: number,
  day: number,
): { weekday: number; age: number } {
  const date = new Date(0);
  // setUTCFullYear statt Date.UTC: das deutet Jahre unter 100 als 19xx.
  date.setUTCFullYear(year, month, day);
  const days = (date.getTime() - EARTH_NEW_MOON) / DAY_MS;
  const age = ((days % EARTH_MOON_CYCLE) + EARTH_MOON_CYCLE) % EARTH_MOON_CYCLE;
  return { weekday: (date.getUTCDay() + 6) % 7, age: Math.round(age * 10) / 10 };
}

export function earthCalendar(year: number): Calendar {
  const names = (options: Intl.DateTimeFormatOptions, count: number, at: (i: number) => number) => {
    const format = new Intl.DateTimeFormat(t('timeLocale'), { ...options, timeZone: 'UTC' });
    return Array.from({ length: count }, (_, i) => format.format(at(i)));
  };
  const months = names({ month: 'long' }, 12, (i) => Date.UTC(2024, i, 1));
  const { weekday, age } = earthSky(year, 0, 1);
  return {
    months: months.map((name, i) => ({ name, days: EARTH_MONTH_DAYS[i]! })),
    // 1. Januar 2024 war ein Montag.
    weekdays: names({ weekday: 'long' }, 7, (i) => Date.UTC(2024, 0, i + 1)),
    leap: { month: 1, rule: 'gregorian' },
    moons: [{ name: t('calMoonDefault'), cycle: EARTH_MOON_CYCLE, age }],
    start: { year, month: 0, day: 1, weekday },
    suffix: '',
  };
}

const FANTASY_MONTH_DAYS = 30;

export function fantasyCalendar(): Calendar {
  return {
    months: t('calFantasyMonths')
      .split(', ')
      .map((name) => ({ name, days: FANTASY_MONTH_DAYS })),
    weekdays: t('calFantasyWeekdays').split(', '),
    leap: null,
    moons: [{ name: t('calMoonDefault'), cycle: 28, age: 0 }],
    start: { year: 1000, month: 0, day: 1, weekday: 0 },
    suffix: '',
  };
}

const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** Eine Zeile je Monat: „Name Tage“. */
export const monthsText = (months: Calendar['months']): string =>
  months.map((m) => `${m.name} ${m.days}`).join('\n');

/** Monate aus Text; `bad` = erste unlesbare Zeile. */
export function parseMonths(text: string): { months: Calendar['months']; bad: string | null } {
  const parsed = linesOf(text).map((line) => {
    const m = /^(.*\S)[\s:=,;]+(\d{1,3})$/.exec(line);
    const days = Number(m?.[2]);
    const name = m?.[1]?.replace(/[\s:=,;]+$/, '') ?? '';
    const ok = name !== '' && days >= 1 && days <= CALENDAR_MONTH_DAYS_MAX;
    return { line, month: ok ? { name, days } : null };
  });
  return {
    months: parsed.flatMap((p) => (p.month ? [p.month] : [])),
    bad: parsed.find((p) => !p.month)?.line ?? null,
  };
}

export const parseWeekdays = linesOf;
