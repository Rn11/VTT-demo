import { describe, expect, it } from 'vitest';
import { blankBuild, rulebook, type Character, type CompendiumEntry } from '@vtt/shared';
import { defaultAsi, defaultSub, subStands } from '../src/components/LevelUpChoices';

const sheet = (values: Character['values']) => ({ templateId: 'dnd5e', values }) as Character;

describe('Vorgabe der Attributswerterhöhung', () => {
  it('nimmt das wichtigste Attribut der Klasse, das noch Platz hat', () => {
    expect(defaultAsi(sheet({ class: 'Kleriker 4', wis: 16 }))).toEqual({ mode: 'two', a: 'wis' });
    expect(defaultAsi(sheet({ class: 'Kleriker 8', wis: 20 }))).toEqual({ mode: 'two', a: 'con' });
    expect(defaultAsi(sheet({ class: 'Selbst erdacht 4' }))).toEqual({ mode: 'two', a: 'str' });
  });
});

describe('Eigene Unterklasse', () => {
  const entry = (name: string) =>
    ({
      ...{ id: name, kind: 'subclass', name, nameEn: '' },
      build: { ...blankBuild('subclass'), cls: 'fighter' },
    }) as CompendiumEntry;

  it('gilt nur, solange es sie im Kompendium gibt', () => {
    const [before, after] = [rulebook([entry('Sturmgarde')]), rulebook([])];
    const cls = before.classes['fighter']!;
    const pick = { mode: 'own', name: 'Sturmgarde' } as const;
    expect(subStands(before, cls, pick)).toBe(true);
    expect(subStands(after, cls, pick)).toBe(false);
    expect(defaultSub(after, cls)).toEqual({ mode: 'srd' });
  });
});
