import { z } from 'zod';
import { BUFFS, type TokenBuff } from './buffs';

/**
 * Spielzeit: Uhr der Spielwelt je Abenteuer („Tag 3, 14:30“). Die SL stellt sie vor (Knöpfe,
 * Rasten, Kampfende = Runden × 6 s) oder setzt sie. Vorstellen außerhalb des Kampfs lässt
 * Zauber mit Dauerwirkung ablaufen (1 Runde = 6 s). Spieler sehen die Uhr nur, wenn `shown`.
 */
export interface GameTime {
  /** Sekunden seit Tag 1, 00:00. */
  seconds: number;
  /** Für Spieler sichtbar? */
  shown: boolean;
  /** Jeder Tageswechsel kostet die Charaktere eine Ration (meals.ts); nur die SL sieht den Schalter. */
  meals?: true;
}

export const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** Länge einer Kampfrunde in Sekunden (D&D 5e, Shadowdark). */
export const ROUND_SECONDS = 6;
/** Höchster Tag (genug für jede Kampagne). */
export const MAX_GAME_DAY = 99_999;
export const MAX_GAME_SECONDS = MAX_GAME_DAY * DAY - 1;
/** Größter einzelner Schritt (1 Jahr). */
export const MAX_TIME_STEP = 365 * DAY;
/** Startzeit neuer Abenteuer: Tag 1, 08:00, für Spieler verdeckt. */
export const DEFAULT_GAME_TIME: GameTime = { seconds: 8 * HOUR, shown: false };
/** Lange und kurze Rast (D&D 5e). */
export const REST_SECONDS = { short: HOUR, long: 8 * HOUR } as const;

/** Schnellknöpfe der SL (Sekunden). */
export const TIME_STEPS = [10 * MINUTE, HOUR, 8 * HOUR, DAY] as const;

const seconds = z.number().int().min(0).max(MAX_GAME_SECONDS);

export const timeMessages = [
  /** Zeit vor- (oder zurück-)stellen, nur SL. */
  z.object({
    type: z.literal('time.advance'),
    seconds: z
      .number()
      .int()
      .min(-MAX_TIME_STEP)
      .max(MAX_TIME_STEP)
      .refine((n) => n !== 0),
  }),
  /** Uhr auf einen Zeitpunkt setzen (ohne Ablauf von Wirkungen), nur SL. */
  z.object({ type: z.literal('time.set'), seconds }),
  /** Für Spieler ein-/ausblenden, nur SL. */
  z.object({ type: z.literal('time.show'), shown: z.boolean() }),
  /** Tageswechsel verbraucht Vorräte, nur SL. */
  z.object({ type: z.literal('time.meals'), on: z.boolean() }),
] as const;

/** Gespeicherten Wert lesen (fehlend/kaputt → Standard). */
export function normalizeGameTime(raw: unknown): GameTime {
  const r = (raw ?? {}) as Partial<GameTime>;
  const s = typeof r.seconds === 'number' && Number.isFinite(r.seconds) ? r.seconds : NaN;
  return {
    seconds: Number.isNaN(s) ? DEFAULT_GAME_TIME.seconds : clampGameSeconds(s),
    shown: r.shown === true,
    ...(r.meals === true ? { meals: true as const } : {}),
  };
}

export function clampGameSeconds(s: number): number {
  return Math.max(0, Math.min(MAX_GAME_SECONDS, Math.trunc(s)));
}

export interface TimeParts {
  /** Ab 1. */
  day: number;
  hour: number;
  minute: number;
}

export function timeParts(s: number): TimeParts {
  const t = clampGameSeconds(s);
  return {
    day: Math.floor(t / DAY) + 1,
    hour: Math.floor((t % DAY) / HOUR),
    minute: Math.floor((t % HOUR) / MINUTE),
  };
}

/** Uhrzeit „HH:MM“ (sprachneutral). */
export function clockText(s: number): string {
  const p = timeParts(s);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** Zeitpunkt aus Tag, Stunde, Minute. */
export function gameSecondsOf(p: TimeParts): number {
  return clampGameSeconds((p.day - 1) * DAY + p.hour * HOUR + p.minute * MINUTE);
}

/** Tageszeit, siehe `daylightAt` (daylight.ts). */
export type DayPhase = 'night' | 'dawn' | 'day' | 'dusk';

/** Spieler sehen die Uhr nur eingeblendet. */
export function gameTimeForPlayer(t: GameTime): GameTime | null {
  return t.shown ? { seconds: t.seconds, shown: true } : null;
}

/** Größte passende Einheit eines Schritts (für Protokoll und Anzeige). */
export function stepUnit(step: number): { unit: 'days' | 'hours' | 'minutes'; n: number } {
  const a = Math.abs(step);
  if (a >= DAY && a % DAY === 0) return { unit: 'days', n: a / DAY };
  if (a >= HOUR && a % HOUR === 0) return { unit: 'hours', n: a / HOUR };
  return { unit: 'minutes', n: Math.max(1, Math.round(a / MINUTE)) };
}

/**
 * Wirkungen um `rounds` Runden altern lassen. Liefert die übrigen Wirkungen und die Wirker,
 * deren Wirkung dabei abgelaufen ist (deren Konzentration endet).
 */
export function elapseBuffList(
  list: readonly TokenBuff[],
  rounds: number,
): { buffs: TokenBuff[]; expired: string[] } {
  const expired: string[] = [];
  const buffs = list.flatMap((b) => {
    const left = b.rounds - rounds;
    if (left > 0) return [{ ...b, rounds: left }];
    if (b.caster && !BUFFS[b.key].free) expired.push(b.caster);
    return [];
  });
  return { buffs, expired };
}
