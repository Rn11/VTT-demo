import { describe, expect, it } from 'vitest';
import {
  DRAGON_FORMS,
  INSECT_FORMS,
  OBJECT_FORMS,
  STEED_FORMS,
  monsterQuickRolls,
  parseSave,
  spiritCount,
  spiritEntry,
  spiritLabel,
  spiritShares,
} from '../src';

const ALL = [...STEED_FORMS, ...INSECT_FORMS, ...DRAGON_FORMS, ...OBJECT_FORMS];
const caster = (level: number) => ({ level, attack: 8, dc: 16, mod: 4, prof: 4 });
const stats = (id: string, level: number) => spiritEntry(id, caster(level), 'de')!.monster!;

describe('Beschworene Wesen mit Werten je Grad (SRD 5.2.1)', () => {
  it.each([
    ['spirit-steed-fey', 2, 12, 25, '1d8+2'],
    ['spirit-steed-fey', 4, 14, 45, '1d8+4'],
    ['spirit-insect-wasp', 4, 15, 30, '1d6+7+1d4'],
    ['spirit-insect-wasp', 6, 17, 50, '1d6+9+1d4'],
    ['spirit-dragon-fire', 5, 19, 50, '1d6+9'],
    ['spirit-dragon-fire', 7, 21, 70, '1d6+11'],
    ['spirit-object-medium', 5, 15, 10, '1d4+3'],
    ['spirit-object-large', 5, 15, 20, '2d6+7'],
    ['spirit-object-huge', 6, 15, 40, '3d12+7'],
  ])('%s, Grad %i: RK %i, TP %i, Schaden %s', (id, level, ac, hp, damage) => {
    const m = stats(id, level);
    expect([m.ac, m.hp, m.actions[0]!.damage, m.actions[0]!.hit]).toEqual([ac, hp, damage, 8]);
  });

  it('Reittier fliegt ab Grad 4, Mehrfachangriff ist der halbe Grad', () => {
    expect(stats('spirit-steed-fey', 3).speedNote).toBe('');
    expect(stats('spirit-steed-fey', 4).speedNote).toBe('Fliegen 18 m');
    const attacks = (level: number) =>
      stats('spirit-dragon-cold', level).traits.find((t) => t.name === 'Mehrfachangriff')!.text;
    expect(attacks(5)).toMatch(/^2× Zerfetzen/);
    expect(attacks(6)).toMatch(/^3× Zerfetzen/);
  });

  it('beide Sprachen haben dieselben Zahlen, Würfel und Rettungswürfe', () => {
    for (const id of ALL) {
      const [de, en] = (['de', 'en'] as const).map((l) => spiritEntry(id, caster(6), l)!.monster!);
      const numbers = (m: typeof de) => ({
        base: [m!.ac, m!.hp, m!.speed, m!.abilities, m!.immune, m!.resist],
        actions: m!.actions.map((a) => [a.hit, a.damage, a.cost]),
        saves: m!.actions.map((a) => {
          const save = parseSave(a.text);
          return save && [save.ability, save.dc];
        }),
      });
      expect(numbers(en), id).toEqual(numbers(de));
      expect(spiritLabel(id, 'de'), id).toBeTruthy();
      expect(spiritLabel(id, 'en'), id).toBeTruthy();
    }
  });

  it('Bonusaktionen und Odem kosten keine Aktion', () => {
    const glare = monsterQuickRolls(stats('spirit-steed-fiend', 2)).find((r) =>
      r.label.startsWith('Böses Starren'),
    );
    expect(glare).toMatchObject({ cost: 'bonus' });
    const breath = monsterQuickRolls(stats('spirit-dragon-acid', 5)).find((r) =>
      r.label.startsWith('Odemwaffe'),
    );
    expect(breath?.save).toMatchObject({ ability: 'dex', dc: 16 });
    expect(breath).not.toHaveProperty('cost');
  });

  it('Anzahl und geteilte Resistenz; Unbekanntes gibt es nicht', () => {
    expect(spiritCount('spirit-object-large', 5)).toBe(2);
    expect(spiritCount('spirit-object-medium', -1)).toBe(0);
    expect(spiritCount('spirit-dragon-fire', 0)).toBe(1);
    expect(spiritShares('spirit-dragon-fire')).toBe('fire');
    expect(spiritShares('spirit-steed-fey')).toBeUndefined();
    expect(spiritEntry('toString', caster(5), 'de')).toBeNull();
  });
});
