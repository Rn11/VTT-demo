import { describe, expect, it } from 'vitest';
import {
  attacksLeft,
  attacksPerAction,
  castingCost,
  freshTurn,
  multiattackCount,
  setSlot,
  slotSpent,
  spend,
  type Combatant,
} from '../src';

const base: Combatant = {
  id: 'c1',
  name: 'Ada',
  tokenId: null,
  characterId: null,
  initiative: 10,
  hidden: false,
  effects: [],
};

describe('Mehrfachangriff', () => {
  it.each([
    ['Ein Biss und ein Klauenangriff.', 2],
    ['Zwei Krummsäbelangriffe und ein Dolchangriff.', 3],
    ['Ein Biss und zwei Klauenangriffe.', 3],
    [
      'Zwei Langschwert- oder zwei Langbogenangriffe; ein Langschwertangriff kann ersetzt werden.',
      2,
    ],
    ['Two scimitar attacks and one dagger attack.', 3],
    ['Makes two attacks with its greatclub.', 2],
    ['Unklar.', 1],
  ])('%s → %i', (text, n) => expect(multiattackCount(text)).toBe(n));

  it('liest Bogen-Merkmale', () => {
    expect(attacksPerAction({ features: 'Dunkelsicht\n\nMehrfachangriff: Zwei Angriffe.' })).toBe(
      2,
    );
    expect(attacksPerAction({ features: 'Extra Attack' })).toBe(2);
    expect(attacksPerAction({})).toBe(1);
  });
});

describe('Wirkzeit', () => {
  it('liest Bonusaktion/Reaktion aus der Kurzinfo', () => {
    expect(castingCost('Grad 1 · Hervorrufung · Bonusaktion, 18 m – Heilt 1W4')).toBe('bonus');
    expect(castingCost('Grad 1 · Bannmagie · Reaktion – +5 RK')).toBe('reaction');
    expect(castingCost('Grad 3 · Hervorrufung · 45 m – keine Reaktion möglich')).toBe('action');
  });
});

describe('Verbrauch', () => {
  it('Angriffe zählen gegen den Mehrfachangriff, dann verbraucht', () => {
    let c = spend(base, 'attack', 2, true)!.combatant;
    expect(slotSpent(c, 'action', 2)).toBe(false);
    expect(attacksLeft(c, 2)).toBe(1);
    c = spend(c, 'attack', 2, true)!.combatant;
    expect(slotSpent(c, 'action', 2)).toBe(true);
    expect(spend(c, 'attack', 2, true)!.over).toBe('action');
  });

  it('Aktion nach Angriff verbraucht; außerhalb des Zugs nur Reaktion', () => {
    const c = spend(base, 'action', 3, true)!.combatant;
    expect(spend(c, 'attack', 3, true)!.over).toBe('action');
    expect(spend(base, 'bonus', 1, false)).toBeNull();
    const r = spend(base, 'reaction', 1, false)!;
    expect(r.over).toBeNull();
    expect(spend(r.combatant, 'reaction', 1, false)!.over).toBe('reaction');
  });

  it('von Hand setzen und neuer Zug', () => {
    const used = setSlot(base, 'action', true);
    expect(slotSpent(used, 'action')).toBe(true);
    expect(slotSpent(setSlot(used, 'action', false), 'action')).toBe(false);
    const all = { ...used, bonus: true, reaction: true };
    expect(freshTurn(all)).toEqual(base);
  });
});
