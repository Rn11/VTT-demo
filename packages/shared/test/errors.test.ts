import { describe, expect, it } from 'vitest';
import { CodedError, DiceError, errorText, localizeError, parseDice } from '../src';

describe('Fehlercodes', () => {
  it('liefert Deutsch und Englisch mit Platzhaltern', () => {
    expect(errorText('fileTooLargeMax', { mb: 5 })).toBe('Die Datei ist zu groß (höchstens 5 MB).');
    expect(errorText('fileTooLargeMax', { mb: 5 }, 'en')).toBe(
      'The file is too large (at most 5 MB).',
    );
  });

  it('übersetzt Entitätsnamen bei notFound', () => {
    expect(errorText('notFound', { what: 'scene' })).toBe('Szene nicht gefunden.');
    expect(errorText('notFound', { what: 'scene' }, 'en')).toBe('Scene not found.');
  });

  it('setzt inneren Fehler als Detail ein', () => {
    const params = { label: 'Axt', reason: 'diceUnknownPart', part: 'x' };
    expect(errorText('quickRollInvalid', params)).toBe('Schnellwurf „Axt“: Unbekannter Teil: x');
    expect(errorText('quickRollInvalid', params, 'en')).toBe('Quick roll “Axt”: Unknown part: x');
  });

  it('Würfelfehler tragen Code und deutschen Text', () => {
    let err: unknown;
    try {
      parseDice('1000d6');
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(DiceError);
    expect(err).toBeInstanceOf(CodedError);
    expect((err as DiceError).code).toBe('diceCount');
    expect((err as DiceError).message).toContain('Anzahl der Würfel');
  });

  it('localizeError nutzt Code, sonst mitgelieferten Text', () => {
    expect(localizeError({ code: 'forbidden', message: 'x' }, 'en')).toBe(
      "You don't have permission to do that.",
    );
    expect(localizeError({ code: 'gibtsnicht', message: 'Alt' }, 'en')).toBe('Alt');
    expect(localizeError({}, 'en')).toBe('Internal error.');
  });
});

describe('Fehlertext mit Sonderzeichen', () => {
  it('setzt Werte wörtlich ein, auch $& und Platzhalter', () => {
    const params = { label: 'a$&b{detail}', reason: 'diceEmpty' };
    expect(errorText('quickRollInvalid', params)).toBe(
      'Schnellwurf „a$&b{detail}“: Leerer Ausdruck',
    );
  });
});
