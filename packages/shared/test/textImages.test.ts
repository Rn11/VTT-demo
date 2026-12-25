import { describe, expect, it } from 'vitest';
import { imageAt, imageIds, imageText, mapImages, mapImagesIn } from '../src';

const ID = 'aB3_-xYz0123456789abcd';

describe('Bilder in Texten', () => {
  it('liest nur Bilder aus der Bibliothek', () => {
    const text = `Da: ![Die Burg](bild:${ID}~webm) hier`;
    expect(imageAt(text, 4)).toEqual({ id: `${ID}~webm`, alt: 'Die Burg', length: 45 });
    expect(imageAt(text, 5)).toBeNull();
    for (const s of ['![x](https://example.org/a.png)', '![x](/api/assets/1)', '![x](bild:a/../b)'])
      expect(imageAt(s, 0)).toBeNull();
    expect(imageIds(`${text} ![](bild:zwei)`)).toEqual([`${ID}~webm`, 'zwei']);
  });

  it('macht aus jedem Dateinamen eine gültige Beschreibung', () => {
    const text = imageText(ID, ' Karte [alt] | 2\nGruft ');
    expect(text).toBe(`![Karte alt 2 Gruft](bild:${ID})`);
    expect(imageAt(text, 0)?.id).toBe(ID);
    expect(imageAt(imageText(ID, 'x'.repeat(500)), 0)?.id).toBe(ID);
  });

  it('setzt neue IDs ein; ohne Bild bleibt die Beschreibung wörtlich', () => {
    const idOf = (id: string) => (id === 'alt' ? 'neu' : null);
    expect(mapImages('![A](bild:alt) ![*B*](bild:weg)', idOf)).toBe('![A](bild:neu) \\*B\\*');
    expect(mapImagesIn({ a: [{ text: '![A](bild:alt)', n: 1, x: null }] }, idOf)).toEqual({
      a: [{ text: '![A](bild:neu)', n: 1, x: null }],
    });
  });
});
