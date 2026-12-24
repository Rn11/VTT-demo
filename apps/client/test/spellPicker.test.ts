import { describe, expect, it } from 'vitest';
import { classSpellOptions, levelUpSpellOptions, spellKeyOf } from '@vtt/shared';
import { sortSpells, visibleSpells } from '../src/lib/spellPicker';

describe('Zauberauswahl', () => {
  it('sortiert nach Grad, dann nach Name der Oberfläche', () => {
    const options = levelUpSpellOptions('2014', 'wizard', 2);
    const de = sortSpells(options, 'de');
    const levels = de.map((e) => e.level!);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    const names = (lang: 'de' | 'en') =>
      sortSpells(classSpellOptions('2014', 'bard', 0), lang).map((e) =>
        lang === 'de' ? e.name : e.nameEn,
      );
    expect(names('de')[0]).toBe('Ausbessern');
    expect(names('en')[0]).toBe('Dancing Lights');
  });

  it('sucht nach Name und Schule, Gewählte bleiben sichtbar', () => {
    const options = classSpellOptions('2014', 'wizard', 1);
    const keys = (q: string, picked: string[] = []) =>
      visibleSpells(options, q, picked, 'de').map(spellKeyOf);
    expect(keys('federf')).toEqual(['feather-fall']);
    expect(keys('federf', ['shield'])).toEqual(['feather-fall', 'shield']);
    expect(keys('illusion')).toContain('disguise-self');
    expect(visibleSpells(options, 'evocation', [], 'en').map(spellKeyOf)).toContain(
      'burning-hands',
    );
    expect(keys('')).toHaveLength(options.length);
  });
});
