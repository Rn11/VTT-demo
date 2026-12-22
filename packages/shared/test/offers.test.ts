import { describe, expect, it } from 'vitest';
import {
  addLoot,
  itemStats,
  normalizeOffers,
  normalizeParty,
  offerOf,
  offeredIndex,
  offersFor,
  sameStats,
  takeSheetItem,
  type SheetItem,
} from '../src';

const item = (p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name: 'Seil',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...p,
});
const sword = item({
  name: 'Langschwert +1',
  roll: '1d8',
  weapon: 'str',
  damageType: 'slashing',
  magic: { bonus: 1, attune: true },
  attuned: true,
});
const ids = { id: 'o1', fromId: 'a', toId: 'b', qty: 1 };

describe('Gegenstände weitergeben', () => {
  it('nimmt Werte mit, aber nicht Einstimmung und Angelegtes', () => {
    expect(itemStats({ ...sword, equipped: true })).toEqual({
      roll: '1d8',
      weapon: 'str',
      damageType: 'slashing',
      magic: { bonus: 1, attune: true },
    });
    expect(itemStats(item())).toEqual({});
  });

  it('vergleicht Werte ohne Rücksicht auf die Feldreihenfolge', () => {
    expect(sameStats({ roll: '1d8', weapon: 'str' }, { weapon: 'str', roll: '1d8' })).toBe(true);
    expect(sameStats({ roll: '1d8' }, { roll: '1d6' })).toBe(false);
    expect(sameStats(undefined, {})).toBe(true);
  });

  it('stapelt nur Gleiches, nie Eingestimmtes oder Ladungen', () => {
    const give = (have: SheetItem, it: SheetItem) =>
      addLoot([have], { name: it.name, qty: 1, note: it.note, stats: itemStats(it) });
    expect(give(item(), item())).toMatchObject([{ qty: 2 }]);
    expect(give(item({ magic: { bonus: 1 } }), item())).toHaveLength(2);
    expect(give(sword, sword)).toHaveLength(2);
    const wand = item({ uses: 3, usesMax: 7 });
    expect(give(wand, wand)[1]).toMatchObject({ qty: 1, uses: 3, usesMax: 7 });
  });

  it('findet das Angebotene wieder, solange es unverändert da ist', () => {
    const offer = offerOf(sword, ids);
    expect(offeredIndex([item(), sword], offer)).toBe(1);
    expect(offeredIndex([{ ...sword, attuned: false }], offer)).toBe(0);
    expect(offeredIndex([{ ...sword, roll: '1d4' }], offer)).toBe(-1);
    expect(offeredIndex([sword], { ...offer, qty: 2 })).toBe(-1);
    const wand = item({ uses: 3, usesMax: 7 });
    expect(offeredIndex([{ ...wand, uses: 1 }], offerOf(wand, ids))).toBe(0);
    // Unter gleichen: dieselben Ladungen, sonst der nicht getragene.
    expect(offeredIndex([{ ...wand, uses: 7 }, wand], offerOf(wand, ids))).toBe(1);
    expect(offeredIndex([sword, { ...sword, attuned: false }], offer)).toBe(1);
  });

  it('nimmt Stücke heraus, der leere Eintrag fällt weg', () => {
    expect(takeSheetItem([item({ qty: 3 })], 0, 2)).toMatchObject([{ qty: 1 }]);
    expect(takeSheetItem([item(), sword], 0, 1)).toEqual([sword]);
  });

  it('zeigt Angebote nur Geber und Empfänger', () => {
    const offers = [offerOf(sword, ids)];
    const owner = (id: string) => ({ a: 'p1', b: 'p2' })[id] ?? null;
    expect(offersFor(offers, 'p1', owner)).toHaveLength(1);
    expect(offersFor(offers, 'p2', owner)).toHaveLength(1);
    expect(offersFor(offers, 'p3', owner)).toHaveLength(0);
  });

  it('liest Gespeichertes tolerant', () => {
    expect(normalizeOffers(null)).toEqual([]);
    expect(normalizeOffers([{ id: 'x' }, offerOf(sword, ids)])).toHaveLength(1);
    const party = normalizeParty({
      coins: 0,
      items: [
        { id: '1', name: 'Dolch', qty: 1, note: '', stats: { roll: '1d4', weapon: 'dex' } },
        { id: '2', name: 'Seil', qty: 1, note: '', stats: { weapon: 'kaputt' } },
      ],
    });
    expect(party.items[0]!.stats).toEqual({ roll: '1d4', weapon: 'dex' });
    expect(party.items[1]).not.toHaveProperty('stats');
  });
});
