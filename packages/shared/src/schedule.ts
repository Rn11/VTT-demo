import { z } from 'zod';
import { isTimeZone, sameLocalTime } from './timezone';

/**
 * Terminplanung (#102): nächste Sitzung je Abenteuer (`adventures.schedule`). Die SL setzt den
 * Termin, Spieler sagen zu oder ab. Alle am Tisch sehen Termin und Antworten. Kalenderdatei (.ics)
 * entsteht im Browser, kein externer Dienst. Serie (#131): ist eine Sitzung vorbei, rückt der Termin
 * von selbst weiter (`upcomingSession`), Server und Browser rechnen gleich. Abstimmung: sessionPoll.ts.
 */

export const SESSION_TITLE_MAX = 80;
export const SESSION_NOTE_MAX = 500;
export const SESSION_MINUTES_MIN = 15;
export const SESSION_MINUTES_MAX = 24 * 60;
export const SESSION_MINUTES_DEFAULT = 240;
/** Spätester Zeitpunkt; hält Datumsrechnung und .ics im vierstelligen Jahr. */
export const SESSION_AT_MAX = Date.UTC(2100, 0, 1);
const MINUTE_MS = 60_000;

export const SESSION_ANSWERS = ['yes', 'maybe', 'no'] as const;
export type SessionAnswer = (typeof SESSION_ANSWERS)[number];

/** Abstand einer Serie in Wochen. */
export const SESSION_REPEAT_WEEKS = [1, 2] as const;
export type SessionRepeatWeeks = (typeof SESSION_REPEAT_WEEKS)[number];

export interface SessionRepeat {
  weeks: SessionRepeatWeeks;
  /** Zeitzone der SL: 19 Uhr bleibt 19 Uhr, auch nach der Zeitumstellung. */
  tz: string;
  /** Regulärer Beginn; weicht von `at` ab, wenn nur dieser eine Termin verschoben ist. */
  anchor: number;
}

export interface Session {
  /** Bleibt beim Verschieben gleich, damit Kalender den Eintrag ersetzen. */
  id: string;
  /** Beginn (ms seit 1970, UTC). */
  at: number;
  minutes: number;
  title: string;
  note: string;
  /** Zählt Änderungen (SEQUENCE in der .ics). */
  revision: number;
  /** Antwort je Spieler-ID; fehlt = noch offen. */
  answers: Record<string, SessionAnswer>;
  /** Serie; null = einmaliger Termin. */
  repeat: SessionRepeat | null;
}

export const sessionAt = z.number().int().min(0).max(SESSION_AT_MAX);
const at = sessionAt;

const repeatInputSchema = z.object({
  weeks: z.literal(SESSION_REPEAT_WEEKS),
  tz: z.string().min(1).max(64).refine(isTimeZone),
});

/** Angaben, die Termin und Abstimmung teilen. */
export const sessionDetailsSchema = z.object({
  minutes: z.number().int().min(SESSION_MINUTES_MIN).max(SESSION_MINUTES_MAX),
  title: z.string().trim().max(SESSION_TITLE_MAX),
  note: z.string().trim().max(SESSION_NOTE_MAX),
});

const sessionInputSchema = sessionDetailsSchema.extend({
  at,
  repeat: repeatInputSchema.nullish(),
});

export const sessionAnswersSchema = z.record(z.string().max(64), z.enum(SESSION_ANSWERS));

export const sessionSchema = sessionDetailsSchema.extend({
  at,
  id: z.string().min(1).max(64),
  revision: z.number().int().min(0),
  answers: sessionAnswersSchema,
  /** Ältere Termine und Exporte ohne. */
  repeat: repeatInputSchema.extend({ anchor: at }).nullable().default(null),
});

export const scheduleMessages = [
  /** Nur SL: Termin setzen oder ändern. Neuer Zeitpunkt setzt die Antworten zurück. */
  z.object({
    type: z.literal('schedule.set'),
    session: sessionInputSchema,
    /** Serie: nur diesen Termin verschieben, die folgenden bleiben am alten Wochentag. */
    once: z.boolean().optional(),
  }),
  /** Nur SL: Termin (samt Serie) streichen. */
  z.object({ type: z.literal('schedule.clear') }),
  /** Nur SL: diesen Termin der Serie ausfallen lassen. `at` = gesehener Termin. */
  z.object({ type: z.literal('schedule.skip'), at }),
  /** Nur Spieler: eigene Antwort. `at` = gesehener Termin, sonst zählt sie für einen verschobenen. */
  z.object({ type: z.literal('schedule.answer'), at, answer: z.enum(SESSION_ANSWERS) }),
] as const;

/** Gespeicherten Termin lesen; Unbrauchbares = kein Termin. */
export function normalizeSession(raw: unknown): Session | null {
  const r = sessionSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export const sessionEnd = (s: Pick<Session, 'at' | 'minutes'>): number =>
  s.at + s.minutes * MINUTE_MS;

export const sessionOver = (s: Pick<Session, 'at' | 'minutes'>, now: number): boolean =>
  sessionEnd(s) <= now;

const WEEK_MS = 7 * 24 * 60 * MINUTE_MS;
/** Trennt die feste ID der Serie von der Nummer des Termins; jeder Termin ist ein Kalendereintrag. */
const ID_MARK = '~';
const ID_ROOT_MAX = 48;

function nextId(id: string, steps: number): string {
  const cut = id.lastIndexOf(ID_MARK);
  const count = cut > 0 ? Number(id.slice(cut + 1)) : NaN;
  const known = Number.isSafeInteger(count);
  const root = (known ? id.slice(0, cut) : id).slice(0, ID_ROOT_MAX);
  return `${root}${ID_MARK}${(known ? count : 0) + steps}`;
}

/**
 * Nächster Termin der Serie nach diesem, dessen Ende nach `now` liegt; Antworten beginnen neu.
 * null = keine Serie oder jenseits des letzten erlaubten Datums.
 */
export function followingSession(s: Session, now: number): Session | null {
  if (!s.repeat) return null;
  const { weeks, tz, anchor } = s.repeat;
  // Lange Pausen überspringen; eine Woche Reserve deckt Zeitumstellung und Dauer ab.
  const skipped = Math.floor((Math.max(now, s.at) - anchor) / (weeks * WEEK_MS)) - 1;
  for (let step = Math.max(1, skipped); ; step++) {
    const at = sameLocalTime(anchor, step * weeks * 7, tz);
    if (at > SESSION_AT_MAX) return null;
    if (at <= s.at || sessionOver({ at, minutes: s.minutes }, now)) continue;
    return {
      ...s,
      id: nextId(s.id, step),
      at,
      revision: 0,
      answers: {},
      repeat: { ...s.repeat, anchor: at },
    };
  }
}

/** Aktuell gültiger Termin: vorbeigegangene Serientermine rücken auf den nächsten weiter. */
export function upcomingSession(s: Session | null, now: number): Session | null {
  if (!s?.repeat || !sessionOver(s, now)) return s;
  return followingSession(s, now) ?? s;
}

/** 20270115T183000Z */
const icsTime = (ms: number): string =>
  new Date(ms)
    .toISOString()
    .replace(/\.\d+Z$/, 'Z')
    .replace(/[-:]/g, '');

const icsText = (s: string): string =>
  s
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\r\n|\r|\n/g, '\\n')
    // eslint-disable-next-line no-control-regex -- Steuerzeichen sind in iCalendar-Text verboten
    .replace(/[\u0000-\u001f\u007f]/g, '');

const ICS_LINE_BYTES = 75;

function utf8Bytes(ch: string): number {
  const cp = ch.codePointAt(0) ?? 0;
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
}

/** Zeilen über 75 Byte umbrechen (RFC 5545 3.1), nie mitten im Zeichen. */
function icsFold(line: string): string {
  let out = '';
  let used = 0;
  for (const ch of line) {
    const size = utf8Bytes(ch);
    if (used + size > ICS_LINE_BYTES) {
      out += '\r\n ';
      used = 1;
    }
    out += ch;
    used += size;
  }
  return out;
}

/** Kalenderdatei mit genau diesem Termin (Zeiten in UTC, der Kalender rechnet um). */
export function sessionIcs(s: Session, summary: string, now: number): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Spieltisch//Terminplanung//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${icsText(s.id)}@spieltisch`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(s.at)}`,
    `DTEND:${icsTime(sessionEnd(s))}`,
    `SEQUENCE:${s.revision}`,
    `SUMMARY:${icsText(summary)}`,
    ...(s.note ? [`DESCRIPTION:${icsText(s.note)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .map((l) => `${icsFold(l)}\r\n`)
    .join('');
}
