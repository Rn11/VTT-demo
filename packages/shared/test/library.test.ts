import { describe, expect, it } from 'vitest';
import { assetUpdateSchema, cleanTags, matchesAsset, parseTags, tagsOf, TAGS_MAX } from '../src';

describe('Schlagworte', () => {
  it('trennt am Komma, ohne leere und doppelte', () => {
    expect(parseTags(' Wald, nacht ,,wald, NACHT ')).toEqual(['Wald', 'nacht']);
  });

  it('begrenzt die Anzahl', () => {
    expect(cleanTags(Array.from({ length: 30 }, (_, i) => `t${i}`))).toHaveLength(TAGS_MAX);
  });

  it('listet alle alphabetisch, je Schreibweise einmal', () => {
    expect(tagsOf([{ tags: ['Wald', 'Boss'] }, { tags: ['wald'] }])).toEqual(['Boss', 'Wald']);
  });

  it('findet jedes Wort in Name oder Schlagwort', () => {
    const a = { name: 'Alte Mühle', tags: ['Nacht'] };
    expect(matchesAsset(a, 'mühle nacht')).toBe(true);
    expect(matchesAsset(a, 'mühle tag')).toBe(false);
    expect(matchesAsset(a, '')).toBe(true);
  });

  it('lehnt leere Namen ab und entfernt Steuerzeichen', () => {
    expect(assetUpdateSchema.safeParse({ name: ' \n ', tags: [] }).success).toBe(false);
    expect(assetUpdateSchema.parse({ name: ' Burg\u0007 ', tags: [] }).name).toBe('Burg');
  });
});
