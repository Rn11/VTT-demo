import { describe, expect, it } from 'vitest';
import { DECK_PRESETS } from '@vtt/shared';
import { shuffledPile } from '../src/decks';

describe('shuffledPile', () => {
  it('enthält jede Karte genau einmal', () => {
    const pile = shuffledPile(54);
    expect(pile).toHaveLength(54);
    expect([...pile].sort((a, b) => a - b)).toEqual(Array.from({ length: 54 }, (_, i) => i));
  });

  it('mischt tatsächlich (nicht immer gleiche Reihenfolge)', () => {
    const seen = new Set(Array.from({ length: 20 }, () => shuffledPile(10).join(',')));
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('Stapel-Vorlagen', () => {
  it('haben 52 bzw. 54 eindeutige Karten (außer Jokern)', () => {
    expect(DECK_PRESETS.poker).toHaveLength(52);
    expect(new Set(DECK_PRESETS.poker).size).toBe(52);
    expect(DECK_PRESETS.pokerJokers).toHaveLength(54);
  });
});
