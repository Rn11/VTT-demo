import type { Weather } from './types';
import { yearShare, type Calendar } from './calendar';
import { DAY, HOUR, clampGameSeconds, timeParts, type DayPhase } from './gametime';

/**
 * Tageslicht (#148): Außenszenen folgen der Spielzeit. Der Server rechnet die Dunkelheit aus Uhrzeit,
 * Jahreszeit und Mond und speichert sie in der Szene; Sicht und Lichtregeln lesen sie wie eine von
 * Hand gestellte. Jahreszeiten brauchen einen Kalender und gelten wie auf der Nordhalbkugel: Das Jahr
 * beginnt im Winter.
 */

export const SEASONS = ['winter', 'spring', 'summer', 'autumn'] as const;
export type Season = (typeof SEASONS)[number];

/** Ohne Kalender: Dämmerung 5–8 und 18–21 Uhr (Stunden). */
const DAWN_START = 5;
const DUSK_START = 18;
const TWILIGHT_HOURS = 3;
/** Um so viele Stunden verschieben Hochsommer und tiefster Winter Morgen und Abend. */
const SEASON_SHIFT = 1.5;
/** Anteil des Jahres bis zum längsten Tag (21. Juni). */
const MIDSUMMER = 0.47;
/** Der letzte Monat (von zwölf) zählt schon zum Winter. */
const WINTER_LEAD = 1 / 12;

/** Dunkelheit der Nacht: Neumond wird für Spieler schwarz (ab `DARK_BURN_MIN`), Vollmond dämmrig. */
const NIGHT_NO_MOON = 0.95;
const NIGHT_FULL_MOON = 0.6;
/** Nacht ohne Kalender oder in einer Welt ohne Monde. */
const NIGHT_PLAIN = 0.75;
/** Stufen der Dunkelheit, damit nicht jede Minute die Szene neu verteilt wird. */
const STEPS = 20;

export function seasonOf(calendar: Calendar | null, gameDay: number): Season | null {
  if (!calendar) return null;
  const shifted = (yearShare(calendar, gameDay) + WINTER_LEAD) % 1;
  return SEASONS[Math.floor(shifted * SEASONS.length)] ?? 'winter';
}

/** Beginn von Morgen- und Abenddämmerung in Stunden. */
function twilight(calendar: Calendar | null, gameDay: number): { dawn: number; dusk: number } {
  const shift = calendar
    ? SEASON_SHIFT * Math.cos(2 * Math.PI * (yearShare(calendar, gameDay) - MIDSUMMER))
    : 0;
  return { dawn: DAWN_START - shift, dusk: DUSK_START + shift };
}

/** Beleuchteter Anteil des hellsten Mondes (0 Neumond, 1 Vollmond); null ohne Monde. */
export function moonLight(calendar: Calendar | null, seconds: number): number | null {
  if (!calendar?.moons.length) return null;
  const days = clampGameSeconds(seconds) / DAY;
  return Math.max(
    ...calendar.moons.map((m) => (1 - Math.cos((2 * Math.PI * (m.age + days)) / m.cycle)) / 2),
  );
}

export interface Daylight {
  phase: DayPhase;
  /** Dunkelheit der Szene, 0 (Tag) bis 1. */
  darkness: number;
  season: Season | null;
}

export function daylightAt(seconds: number, calendar: Calendar | null): Daylight {
  const { day } = timeParts(seconds);
  const hour = (clampGameSeconds(seconds) % DAY) / HOUR;
  const { dawn, dusk } = twilight(calendar, day);
  const season = seasonOf(calendar, day);
  const moon = moonLight(calendar, seconds);
  const night =
    moon === null ? NIGHT_PLAIN : NIGHT_NO_MOON - (NIGHT_NO_MOON - NIGHT_FULL_MOON) * moon;
  /** `share` = wie viel von der Nacht noch (oder schon) da ist. */
  const at = (phase: DayPhase, share: number): Daylight => ({
    phase,
    darkness: Math.round(night * share * STEPS) / STEPS,
    season,
  });
  if (hour < dawn || hour >= dusk + TWILIGHT_HOURS) return at('night', 1);
  if (hour < dawn + TWILIGHT_HOURS) return at('dawn', 1 - (hour - dawn) / TWILIGHT_HOURS);
  if (hour < dusk) return at('day', 0);
  return at('dusk', (hour - dusk) / TWILIGHT_HOURS);
}

/** Wetter je Jahreszeit in Prozent (Rest = klar); ohne Kalender das gemäßigte Mittel. */
const WEATHER_ODDS: Record<Season | 'any', readonly (readonly [Weather, number])[]> = {
  winter: [
    ['snow', 35],
    ['mist', 15],
    ['rain', 10],
  ],
  spring: [
    ['rain', 35],
    ['mist', 15],
  ],
  summer: [
    ['rain', 20],
    ['mist', 5],
  ],
  autumn: [
    ['rain', 35],
    ['mist', 30],
  ],
  any: [
    ['rain', 30],
    ['mist', 15],
  ],
};

/** Gleichmäßig verteilte Zahl 0–99 je Spieltag, immer dieselbe. */
function dayRoll(gameDay: number): number {
  let h = Math.imul(gameDay ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) % 100;
}

/** Wettervorschlag für den Spieltag; bleibt den ganzen Tag gleich. */
export function suggestWeather(calendar: Calendar | null, gameDay: number): Weather {
  let roll = dayRoll(gameDay);
  for (const [weather, odds] of WEATHER_ODDS[seasonOf(calendar, gameDay) ?? 'any']) {
    if (roll < odds) return weather;
    roll -= odds;
  }
  return 'none';
}
