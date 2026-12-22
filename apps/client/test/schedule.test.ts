import { describe, expect, it } from 'vitest';
import type { Session, SessionPoll } from '@vtt/shared';
import {
  fromLocalInput,
  needsAnswer,
  needsVote,
  nextDayInput,
  suggestStart,
  toLocalInput,
} from '../src/lib/schedule';

const HOUR = 3_600_000;
const now = new Date(2027, 0, 15, 12, 0).getTime();
const session: Session = {
  id: 's',
  at: now + HOUR,
  minutes: 60,
  title: '',
  note: '',
  revision: 0,
  answers: { a: 'no' },
  repeat: null,
};

describe('Termin-Eingabe', () => {
  it('rechnet Ortszeit hin und zurück', () => {
    expect(toLocalInput(now)).toBe('2027-01-15T12:00');
    expect(fromLocalInput('2027-01-15T12:00')).toBe(now);
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('quatsch')).toBeNull();
  });

  it('schlägt in einer Woche 19 Uhr vor', () => {
    expect(toLocalInput(suggestStart(now))).toBe('2027-01-22T19:00');
  });

  it('weiterer Vorschlag: ein Tag später, gleiche Uhrzeit', () => {
    expect(nextDayInput('2027-01-31T19:00')).toBe('2027-02-01T19:00');
    expect(nextDayInput('')).toBe('');
  });
});

describe('Antwort offen', () => {
  const player = (playerId: string) => ({ role: 'player', playerId });
  it('nur für Spieler ohne Antwort und vor dem Ende', () => {
    expect(needsAnswer(session, player('b'), now)).toBe(true);
    expect(needsAnswer(session, player('a'), now)).toBe(false);
    expect(needsAnswer(session, { role: 'gm', playerId: null }, now)).toBe(false);
    expect(needsAnswer(session, player('b'), now + 3 * HOUR)).toBe(false);
    expect(needsAnswer(session, { ...player('b'), spectator: true }, now)).toBe(false);
    expect(needsAnswer(null, player('b'), now)).toBe(false);
  });

  it('nächster Termin der Serie braucht eine neue Antwort', () => {
    const series: Session = {
      ...session,
      repeat: { weeks: 1, tz: 'UTC', anchor: session.at },
    };
    expect(needsAnswer(series, player('a'), now)).toBe(false);
    expect(needsAnswer(series, player('a'), now + 3 * HOUR)).toBe(true);
  });

  it('Abstimmung: solange ein möglicher Vorschlag ohne Stimme ist', () => {
    const poll: SessionPoll = {
      minutes: 60,
      title: '',
      note: '',
      options: [
        { at: now + HOUR, answers: {} },
        { at: now + 2 * HOUR, answers: { a: 'no' } },
      ],
    };
    expect(needsVote(poll, player('a'), now)).toBe(true);
    expect(needsVote(poll, player('a'), now + HOUR)).toBe(false);
    expect(needsVote(poll, { role: 'gm', playerId: null }, now)).toBe(false);
    expect(needsVote(poll, { ...player('b'), spectator: true }, now)).toBe(false);
    expect(needsVote(null, player('a'), now)).toBe(false);
  });
});
