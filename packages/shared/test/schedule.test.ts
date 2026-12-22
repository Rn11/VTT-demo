import { describe, expect, it } from 'vitest';
import {
  bestPollOption,
  clientMessage,
  followingSession,
  normalizeSession,
  normalizeSessionPoll,
  sessionIcs,
  sessionOver,
  upcomingSession,
  type Session,
  type SessionPoll,
} from '../src';
import { isTimeZone, sameLocalTime } from '../src/timezone';

const session: Session = {
  id: 's1',
  at: Date.UTC(2027, 0, 15, 18, 30),
  minutes: 240,
  title: 'Finale',
  note: '',
  revision: 2,
  answers: { p1: 'yes' },
  repeat: null,
};
const NOW = Date.UTC(2026, 11, 21, 8, 0);

describe('Terminplanung', () => {
  it('schreibt Beginn, Ende und Änderungsnummer in UTC', () => {
    const ics = sessionIcs(session, 'Finale', NOW);
    expect(ics).toContain('DTSTART:20270115T183000Z\r\n');
    expect(ics).toContain('DTEND:20270115T223000Z\r\n');
    expect(ics).toContain('DTSTAMP:20261221T080000Z\r\n');
    expect(ics).toContain('UID:s1@spieltisch\r\n');
    expect(ics).toContain('SEQUENCE:2\r\n');
    expect(ics).not.toContain('DESCRIPTION');
  });

  it('maskiert Sonderzeichen: kein Einschleusen eigener Zeilen', () => {
    const ics = sessionIcs({ ...session, note: 'a;b,c\\d\r\nATTENDEE:x\rURL:y' }, 'T', NOW);
    expect(ics).toContain('DESCRIPTION:a\\;b\\,c\\\\d\\nATTENDEE:x\\nURL:y\r\n');
    expect(ics).not.toMatch(/^(ATTENDEE|URL):/m);
  });

  it('bricht lange Zeilen bei 75 Byte um, ohne Zeichen zu zerteilen', () => {
    const note = 'Würfel 🎲 '.repeat(40);
    const ics = sessionIcs({ ...session, note }, 'T', NOW);
    const bytes = ics.split('\r\n').map((l) => encodeURIComponent(l).replace(/%../g, 'x').length);
    expect(Math.max(...bytes)).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, '')).toContain(`DESCRIPTION:${note}`);
  });

  it('erkennt vergangene Termine erst am Ende', () => {
    expect(sessionOver(session, session.at + 1)).toBe(false);
    expect(sessionOver(session, session.at + 240 * 60_000)).toBe(true);
  });

  it('liest Unbrauchbares als „kein Termin“', () => {
    expect(normalizeSession(null)).toBeNull();
    expect(normalizeSession({ ...session, answers: { p1: 'ja' } })).toBeNull();
    expect(normalizeSession(session)).toEqual(session);
  });
});

describe('Terminserie', () => {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const tz = 'Europe/Berlin';
  /** Donnerstag, 18.03.2027, 19 Uhr in Berlin (noch Winterzeit). */
  const at = Date.UTC(2027, 2, 18, 18);
  const weekly: Session = { ...session, at, repeat: { weeks: 1, tz, anchor: at } };

  it('behält die Ortszeit über die Zeitumstellung', () => {
    expect(sameLocalTime(at, 7, tz)).toBe(Date.UTC(2027, 2, 25, 18));
    expect(sameLocalTime(at, 14, tz)).toBe(Date.UTC(2027, 3, 1, 17));
    expect(sameLocalTime(at, 14, 'UTC')).toBe(at + 14 * DAY);
    // Zurück zur Winterzeit (31.10.2027).
    expect(sameLocalTime(Date.UTC(2027, 9, 28, 17), 7, tz)).toBe(Date.UTC(2027, 10, 4, 18));
  });

  it('verschiebt Zeiten in der Umstellungslücke höchstens um eine Stunde', () => {
    // 02:30 Uhr gibt es am 28.03.2027 in Berlin nicht.
    const next = sameLocalTime(Date.UTC(2027, 2, 21, 1, 30), 7, tz);
    expect(Math.abs(next - Date.UTC(2027, 2, 28, 1, 0))).toBeLessThanOrEqual(HOUR);
  });

  it('rückt erst nach dem Ende weiter, ohne Antworten und als eigener Kalendereintrag', () => {
    const end = at + 4 * HOUR;
    expect(upcomingSession(weekly, end - 1)).toBe(weekly);
    expect(upcomingSession(weekly, end)).toMatchObject({
      id: 's1~1',
      at: at + 7 * DAY,
      revision: 0,
      answers: {},
      repeat: { anchor: at + 7 * DAY },
    });
    expect(upcomingSession(session, session.at + 30 * DAY)).toBe(session);
    expect(upcomingSession(null, end)).toBeNull();
  });

  it('überspringt lange Pausen im Rhythmus der Serie', () => {
    const biweekly: Session = { ...weekly, repeat: { weeks: 2, tz, anchor: at } };
    const next = upcomingSession(biweekly, at + 400 * DAY)!;
    expect(next.at).toBeGreaterThan(at + 400 * DAY - 4 * HOUR);
    expect(next.at).toBeLessThanOrEqual(at + 414 * DAY);
    expect(Math.round((next.at - at) / DAY) % 14).toBe(0);
    // Schrittweise weitergerückt kommt dasselbe heraus wie in einem Sprung.
    let step: Session = biweekly;
    while (step.at < next.at) step = followingSession(step, step.at)!;
    expect(step).toEqual(next);
  });

  it('einzeln verschobener Termin: danach geht es am alten Tag weiter', () => {
    const later = { ...weekly, at: at + 2 * DAY };
    expect(followingSession(later, at)?.at).toBe(at + 7 * DAY);
    const farther = { ...weekly, at: at + 8 * DAY };
    expect(followingSession(farther, at)?.at).toBe(Date.UTC(2027, 3, 1, 17));
  });

  it('endet am letzten erlaubten Datum, einmalige Termine haben keinen Nachfolger', () => {
    const last = Date.UTC(2099, 11, 30, 18);
    const s: Session = { ...weekly, at: last, repeat: { weeks: 1, tz, anchor: last } };
    expect(followingSession(s, last)).toBeNull();
    expect(upcomingSession(s, last + DAY)).toBe(s);
    expect(followingSession(session, NOW)).toBeNull();
  });

  it('liest ältere Termine ohne Serie und lehnt unbekannte Zeitzonen ab', () => {
    const { repeat: _repeat, ...old } = session;
    expect(normalizeSession(old)).toEqual(session);
    expect(isTimeZone('Europe/Berlin')).toBe(true);
    expect(isTimeZone('Mond/Krater')).toBe(false);
    const set = (repeat: unknown) =>
      clientMessage.safeParse({
        type: 'schedule.set',
        session: { at, minutes: 60, title: '', note: '', repeat },
      }).success;
    expect(set({ weeks: 2, tz })).toBe(true);
    expect(set(null)).toBe(true);
    expect(set({ weeks: 3, tz })).toBe(false);
    expect(set({ weeks: 1, tz: 'Mond/Krater' })).toBe(false);
  });
});

describe('Terminabstimmung', () => {
  const option = (at: number, answers: SessionPoll['options'][number]['answers'] = {}) => ({
    at,
    answers,
  });
  const poll = (...options: SessionPoll['options']): SessionPoll => ({
    minutes: 60,
    title: '',
    note: '',
    options,
  });
  const voters = ['a', 'b', 'c'];

  it('beste Wahl: Zusagen vor „Vielleicht“, dann der frühere', () => {
    const p = poll(
      option(10, { a: 'yes', b: 'no' }),
      option(20, { a: 'yes', b: 'maybe' }),
      option(30, { a: 'yes', b: 'maybe' }),
    );
    expect(bestPollOption(p, voters, 0)?.at).toBe(20);
    // Verstrichene Vorschläge und Stimmen Fremder zählen nicht.
    expect(bestPollOption(p, voters, 20)?.at).toBe(30);
    expect(bestPollOption(p, ['x'], 0)).toBeNull();
    expect(bestPollOption(poll(option(10), option(20, { a: 'no' })), voters, 0)).toBeNull();
  });

  it('verlangt zwei bis fünf verschiedene Zeitpunkte', () => {
    const ok = (options: number[]) =>
      clientMessage.safeParse({
        type: 'schedule.poll.set',
        poll: { minutes: 60, title: '', note: '', options },
      }).success;
    expect(ok([1, 2])).toBe(true);
    expect(ok([1, 2, 3, 4, 5])).toBe(true);
    expect(ok([1])).toBe(false);
    expect(ok([1, 1])).toBe(false);
    expect(ok([1, 2, 3, 4, 5, 6])).toBe(false);
  });

  it('verwirft unlesbare Abstimmungen', () => {
    expect(normalizeSessionPoll(null)).toBeNull();
    expect(normalizeSessionPoll({ options: [] })).toBeNull();
    expect(normalizeSessionPoll(poll(option(1, { a: 'yes' })))).not.toBeNull();
  });
});
