import { describe, expect, it } from 'vitest';
import type { Character } from '@vtt/shared';
import { defaultAsi } from '../src/components/LevelUpChoices';

const sheet = (values: Character['values']) => ({ templateId: 'dnd5e', values }) as Character;

describe('Vorgabe der Attributswerterhöhung', () => {
  it('nimmt das wichtigste Attribut der Klasse, das noch Platz hat', () => {
    expect(defaultAsi(sheet({ class: 'Kleriker 4', wis: 16 }))).toEqual({ mode: 'two', a: 'wis' });
    expect(defaultAsi(sheet({ class: 'Kleriker 8', wis: 20 }))).toEqual({ mode: 'two', a: 'con' });
    expect(defaultAsi(sheet({ class: 'Selbst erdacht 4' }))).toEqual({ mode: 'two', a: 'str' });
  });
});
