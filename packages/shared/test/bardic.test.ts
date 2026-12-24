import { describe, expect, it } from 'vitest';
import {
  addBardic,
  attackD20,
  bardLevel,
  bardicDie,
  bardicDieAt,
  bardicUses,
  restSheet,
  rollDice,
  spendBardic,
  type SheetItem,
} from '../src';

const item = (uses: number | null, usesMax: number | null): SheetItem => ({
  kind: 'ability',
  name: 'Bardische Inspiration (W6)',
  qty: 1,
  note: '',
  roll: '1d6',
  uses,
  usesMax,
});
const bard = (cls: string, uses = 0) => ({
  templateId: 'dnd5e',
  values: { class: cls },
  items: [item(uses, 3)],
});

describe('Bardische Inspiration', () => {
  it('Würfel wächst mit der Bardenstufe', () => {
    expect([1, 4, 5, 9, 10, 14, 15].map(bardicDieAt)).toEqual([6, 6, 8, 8, 10, 10, 12]);
    expect(bardLevel(bard('Kämpfer 3 / Barde 5'))).toBe(5);
    expect(bardLevel({ templateId: 'shadowdark', values: { class: 'Barde 5' } })).toBe(0);
    expect(bardicDie({ templateId: 'dnd5e', values: { bardicDie: 8 } })).toBe(8);
    expect(bardicDie({ templateId: 'dnd5e', values: { bardicDie: 100 } })).toBeNull();
  });

  it('addiert den Würfel, der W20 bleibt', () => {
    const dice = [12, 5];
    const rng = () => dice.shift()!;
    const next = addBardic(rollDice('d20+3', rng), 8, rng)!;
    expect(next).toMatchObject({ total: 20, luck: 'bardic', expression: 'd20+3+1d8' });
    expect(attackD20(next)).toBe(12);
    expect(
      addBardic(
        rollDice('2d6', () => 1),
        8,
        () => 1,
      ),
    ).toBeNull();
  });

  it('Nutzungen: abbuchen, ab Stufe 5 füllt die kurze Rast', () => {
    expect(bardicUses({ items: spendBardic([item(3, 3)]) })).toBe(2);
    expect(bardicUses({ items: [item(null, null)] })).toBeNull();
    expect(bardicUses(restSheet('2014', bard('Barde 4'), 'short'))).toBe(0);
    expect(bardicUses(restSheet('2014', bard('Barde 5'), 'short'))).toBe(3);
    const held = { ...bard('Barde 1'), values: { class: 'Barde 1', bardicDie: 6 } };
    expect(bardicDie({ templateId: 'dnd5e', ...restSheet('2014', held, 'short') })).toBeNull();
  });
});
