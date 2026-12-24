import { describe, expect, it } from 'vitest';
import {
  LevelUpError,
  alwaysPreparedKeys,
  levelUpItems,
  levelUpSpellOptions,
  planLevelUp,
  spellKeyOf,
  spellPicks,
} from '../src';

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
    expect(spellPicks('2014', 'bard', 4, 2, zero)).toMatchObject({
      cantrips: 1,
      spells: 1,
      prepared: null,
    });
    expect(spellPicks('2014', 'bard', 10, 5, zero)).toMatchObject({ cantrips: 1, spells: 2 });
    expect(spellPicks('2014', 'wizard', 5, 3, () => 3)).toMatchObject({
      cantrips: 0,
      spells: 2,
      prepared: 8,
    });
    expect(spellPicks('2014', 'wizard', 1, 1, zero).spells).toBe(6);
    expect(spellPicks('2014', 'cleric', 4, 2, () => 2)).toMatchObject({
      cantrips: 1,
      spells: 0,
      prepared: 6,
    });
    expect(spellPicks('2014', 'paladin', 5, 2, () => 3).prepared).toBe(5);
    expect(spellPicks('2014', 'paladin', 1, 0, () => 3).prepared).toBeNull();
    expect(spellPicks('2014', 'ranger', 2, 1, zero).spells).toBe(2);
    expect(spellPicks('2014', 'ranger', 1, 0, zero).spells).toBe(0);
  });

  it('Auswahl: Klassenliste bis zum höchsten Grad, ohne vorhandene Zauber', () => {
    const keys = levelUpSpellOptions('2014', 'wizard', 3, [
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

  it('Tausch: nur bekannte Zauber ab Grad 1 gegen angebotene, nicht für Magier', () => {
    const c = dnd({ class: 'Barde 4', cha: 14 }, [
      { name: 'Lachen', level: 1 } as { name: string },
      { name: 'Spott', level: 0 } as { name: string },
    ]);
    const plan = planLevelUp(c, { cls: 'bard', swap: { out: 'Lachen', in: 'hold-person' } });
    expect(plan.swapPick).toBe(true);
    expect(plan.swapOut).toBe('Lachen');
    expect(plan.swapIn).toBe('Person festhalten');
    expect(levelUpItems(c.items, plan).map((i) => i.name)).toEqual(['Spott', 'Person festhalten']);
    // Zaubertrick tauschen oder unbekannter Zauber: abgelehnt.
    expect(() =>
      planLevelUp(c, { cls: 'bard', swap: { out: 'Spott', in: 'hold-person' } }),
    ).toThrow(LevelUpError);
    expect(() => planLevelUp(c, { cls: 'bard', swap: { out: 'Lachen', in: 'nope' } })).toThrow(
      LevelUpError,
    );
    const w = dnd({ class: 'Magier 4', int: 14 }, [
      { name: 'Schild', level: 1 } as { name: string },
    ]);
    expect(planLevelUp(w, { cls: 'wizard' }).swapPick).toBe(false);
    expect(() =>
      planLevelUp(w, { cls: 'wizard', swap: { out: 'Schild', in: 'fireball' } }),
    ).toThrow(LevelUpError);
  });

  it('Eidzauber ab Paladin 3 mit Eid der Hingabe', () => {
    const p = dnd({ class: 'Paladin 2', cha: 14 });
    const plan = planLevelUp(p, { cls: 'paladin', sub: 'Hingabe' });
    expect(plan.items.filter((i) => i.alwaysPrepared).map((i) => i.name)).toEqual([
      'Schutz vor Gut und Böse',
      'Heiligtum',
    ]);
    expect(
      planLevelUp(p, { cls: 'paladin', sub: 'Rache' }).items.some((i) => i.alwaysPrepared),
    ).toBe(false);
    expect(alwaysPreparedKeys('2014', 'cleric', 9)).toHaveLength(10);
  });
});
