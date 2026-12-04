import { describe, expect, it } from 'vitest';
import { LevelUpError, levelUpSpellOptions, planLevelUp, spellKeyOf, spellPicks } from '../src';

const dnd = (values: Record<string, string | number>, items: { name: string }[] = []) => ({
  templateId: 'dnd5e',
  values,
  items: items.map((i) => ({
    kind: 'ability' as const,
    qty: 1,
    note: '',
    roll: '',
    uses: null,
    usesMax: null,
    ...i,
  })),
});
const zero = () => 0;

describe('Neue Zauber beim Stufenaufstieg', () => {
  it('Anzahl nach SRD-Tabellen', () => {
    expect(spellPicks('bard', 4, 2, zero)).toMatchObject({
      cantrips: 1,
      spells: 1,
      prepared: null,
    });
    expect(spellPicks('bard', 10, 5, zero)).toMatchObject({ cantrips: 1, spells: 2 });
    expect(spellPicks('wizard', 5, 3, () => 3)).toMatchObject({
      cantrips: 0,
      spells: 2,
      prepared: 8,
    });
    expect(spellPicks('wizard', 1, 1, zero).spells).toBe(6);
    expect(spellPicks('cleric', 4, 2, () => 2)).toMatchObject({
      cantrips: 1,
      spells: 0,
      prepared: 6,
    });
    expect(spellPicks('paladin', 5, 2, () => 3).prepared).toBe(5);
    expect(spellPicks('paladin', 1, 0, () => 3).prepared).toBeNull();
    expect(spellPicks('ranger', 2, 1, zero).spells).toBe(2);
    expect(spellPicks('ranger', 1, 0, zero).spells).toBe(0);
  });

  it('Auswahl: Klassenliste bis zum höchsten Grad, ohne vorhandene Zauber', () => {
    const keys = levelUpSpellOptions('wizard', 3, [
      { kind: 'ability', name: 'Feuerball', qty: 1, note: '', roll: '', uses: null, usesMax: null },
    ]).map(spellKeyOf);
    expect(keys).toContain('misty-step');
    expect(keys).toContain('lightning-bolt');
    expect(keys).not.toContain('fireball');
    expect(keys).not.toContain('cone-of-cold');
    expect(keys).not.toContain('cure-wounds');
  });

  it('Magier 4 → 5 wählt zwei Zauber bis Grad 3, Einträge landen im Bogen', () => {
    const plan = planLevelUp(dnd({ class: 'Magier 4', int: 16 }), {
      cls: 'wizard',
      spells: ['fireball', 'counterspell'],
    });
    expect(plan.spellPick).toMatchObject({ spells: 2, maxLevel: 3, prepared: 8 });
    expect(plan.items.map((i) => [i.name, i.level])).toEqual([
      ['Feuerball', 3],
      ['Gegenzauber', 3],
    ]);
  });

  it('englischer Bogen bekommt englische Namen', () => {
    const plan = planLevelUp(
      dnd({ class: 'Sorcerer 2' }),
      { cls: 'sorcerer', spells: ['misty-step'] },
      'en',
    );
    expect(plan.items[0]!.name).toBe('Misty Step');
  });

  it('lehnt zu viele, fremde oder zu hohe Zauber ab', () => {
    const wiz = dnd({ class: 'Magier 4' });
    const bad = (spells: string[]) => () => planLevelUp(wiz, { cls: 'wizard', spells });
    expect(bad(['fireball', 'haste', 'slow'])).toThrow(LevelUpError);
    expect(bad(['cure-wounds'])).toThrow(LevelUpError);
    expect(bad(['cone-of-cold'])).toThrow(LevelUpError);
    expect(bad(['fireball', 'fireball'])).toThrow(LevelUpError);
    expect(bad(['fire-bolt'])).toThrow(LevelUpError);
  });

  it('Klassen ohne Zauber: keine Auswahl', () => {
    expect(planLevelUp(dnd({ class: 'Kämpfer 4' }), { cls: 'fighter' }).spellPick).toBeNull();
  });
});
