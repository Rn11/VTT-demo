import { describe, expect, it } from 'vitest';
import { normalizeSession, sessionIcs, sessionOver, type Session } from '../src';

const session: Session = {
  id: 's1',
  at: Date.UTC(2027, 0, 15, 18, 30),
  minutes: 240,
  title: 'Finale',
  note: '',
  revision: 2,
  answers: { p1: 'yes' },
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
