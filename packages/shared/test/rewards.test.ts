import { describe, expect, it } from 'vitest';
import { addLoot, levelForXp, levelUpTo, monsterXp, sheetCount, splitEvenly } from '../src';

describe('Belohnung', () => {
  it('teilt gleichmäßig, Rest an die ersten', () => {
    expect(splitEvenly(10, 3)).toEqual([4, 3, 3]);
    expect(splitEvenly(0, 2)).toEqual([0, 0]);
    expect(splitEvenly(5, 0)).toEqual([]);
  });

  it('kennt die EP-Schwellen (D&D 5e)', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(299)).toBe(1);
    expect(levelForXp(300)).toBe(2);
    expect(levelForXp(355000)).toBe(20);
    expect(levelUpTo({ templateId: 'dnd5e', values: { class: 'Kämpfer 2', xp: 900 } })).toBe(3);
    expect(levelUpTo({ templateId: 'dnd5e', values: { class: 'Kämpfer 3', xp: 900 } })).toBeNull();
    expect(levelUpTo({ templateId: 'shadowdark', values: { level: 1, xp: 900 } })).toBeNull();
  });

  it('liest EP eines Monsters aus dem Herausforderungsgrad', () => {
    const m = (cls: string, owner: string | null = null) => ({
      templateId: 'dnd5e',
      ownerPlayerId: owner,
      values: { class: cls },
    });
    expect(monsterXp(m('HG 1/4'))).toBe(50);
    expect(monsterXp(m('CR 5'))).toBe(1800);
    expect(monsterXp(m('Kämpfer 3'))).toBeNull();
    expect(monsterXp(m('HG 2', 'p1'))).toBeNull();
  });

  it('liest Zahlen tolerant und stockt Beute auf', () => {
    expect(sheetCount('12')).toBe(12);
    expect(sheetCount('')).toBe(0);
    expect(sheetCount(-3)).toBe(0);
    const one = addLoot([], { name: 'Seil', qty: 1, note: '' });
    expect(addLoot(one, { name: 'SEIL', qty: 2, note: '' })[0]).toMatchObject({ qty: 3 });
    expect(addLoot(one, { name: 'Fackel', qty: 1, note: '' })).toHaveLength(2);
  });
});
