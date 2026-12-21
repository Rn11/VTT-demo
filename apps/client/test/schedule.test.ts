import { describe, expect, it } from 'vitest';
import type { Session } from '@vtt/shared';
import { fromLocalInput, needsAnswer, suggestStart, toLocalInput } from '../src/lib/schedule';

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
});
