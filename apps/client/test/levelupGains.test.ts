import { describe, expect, it } from 'vitest';
import { planLevelUp, spellKeyOf } from '@vtt/shared';
import { gainOpen, gainSpells, gainValue } from '../src/components/LevelUpGains';

const offerOf = (cls: string) =>
  planLevelUp({ templateId: 'dnd5e', values: { class: cls, prof: 2 }, items: [] }, {}, 'de', '2024')
    .offer;

describe('Wahl aus den Klassenmerkmalen', () => {
  const paladin = offerOf('Paladin 1');
  const [a, b] = paladin.style!.cantrips.map(spellKeyOf) as [string, string];

  it('gibt nur Vollständiges weiter und meldet Angefangenes', () => {
    const half = { warrior: true, styleCantrips: [a] };
    expect(gainValue(paladin, half, [])).toBeUndefined();
    expect(gainOpen(paladin, half, undefined)).toBe(true);
    const full = gainValue(paladin, { warrior: true, styleCantrips: [a, b] }, []);
    expect(gainSpells(full)).toEqual([a, b]);
    expect(gainOpen(paladin, { warrior: true }, full)).toBe(false);
  });

  it('lässt fallen, was die Stufe nicht anbietet oder anderswo gewählt ist', () => {
    expect(gainValue(paladin, { style: 'archery', skills: ['arcana'] }, [])).toBeUndefined();
    expect(gainValue(paladin, { style: 'defense' }, [])).toEqual({ style: 'defense' });
    expect(gainValue(paladin, { warrior: true, styleCantrips: [a, b] }, [a])).toBeUndefined();
  });
});
