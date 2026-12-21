import { z } from 'zod';

/**
 * Terminplanung (#102): nächste Sitzung je Abenteuer (`adventures.schedule`). Die SL setzt den
 * Termin, Spieler sagen zu oder ab. Alle am Tisch sehen Termin und Antworten. Kalenderdatei (.ics)
 * entsteht im Browser, kein externer Dienst.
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
}

const at = z.number().int().min(0).max(SESSION_AT_MAX);

export const sessionInputSchema = z.object({
  at,
  minutes: z.number().int().min(SESSION_MINUTES_MIN).max(SESSION_MINUTES_MAX),
  title: z.string().trim().max(SESSION_TITLE_MAX),
  note: z.string().trim().max(SESSION_NOTE_MAX),
});

export const sessionSchema = sessionInputSchema.extend({
  id: z.string().min(1).max(64),
  revision: z.number().int().min(0),
  answers: z.record(z.string().max(64), z.enum(SESSION_ANSWERS)),
});

export const scheduleMessages = [
  /** Nur SL: Termin setzen oder ändern. Neuer Zeitpunkt setzt die Antworten zurück. */
  z.object({ type: z.literal('schedule.set'), session: sessionInputSchema }),
  /** Nur SL: Termin streichen. */
  z.object({ type: z.literal('schedule.clear') }),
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
