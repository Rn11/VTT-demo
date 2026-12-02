import { describe, expect, it } from 'vitest';
import { parseCards } from '../src/lib/decks';

describe('parseCards', () => {
  it('nimmt eine Karte pro Zeile, ohne Leerzeilen, gekürzt und begrenzt', () => {
    expect(parseCards(' Sturm \n\nFlut\r\n')).toEqual(['Sturm', 'Flut']);
    expect(parseCards('x'.repeat(200))[0]).toHaveLength(80);
    expect(parseCards(Array.from({ length: 300 }, (_, i) => `K${i}`).join('\n'))).toHaveLength(200);
  });
});
