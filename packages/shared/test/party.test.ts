import { describe, expect, it } from 'vitest';
import {
  normalizeParty,
  partyMembers,
  partyRow,
  takePartyItem,
  type Character,
} from '../src/index';

const sheet = (over: Partial<Character>): Character => ({
  id: 'c1',
  name: 'Ada',
  templateId: 'dnd5e',
  values: {},
  custom: [],
  quickRolls: [],
  items: [],
  conditions: [],
  ownerPlayerId: 'p1',
  ...over,
});

describe('Gruppenübersicht', () => {
  it('liest TP, RK, passive Wahrnehmung, Zauberplätze, Trefferwürfel und Münzen', () => {
    const r = partyRow(
      sheet({
        values: {
          hp: 7,
          hpMax: '12',
          hpTemp: 3,
          ac: 15,
          wis: 14,
          perception: 4,
          slotMax1: 3,
          slot1: 1,
          hitDice: '2W8',
          gold: 9,
          exhaustion: 1,
        },
        conditions: ['poisoned'],
      }),
    );
    expect(r).toMatchObject({
      hp: 7,
      hpMax: 12,
      hpTemp: 3,
      ac: 15,
      passive: 14,
      exhaustion: 1,
      coins: 9,
      conditions: ['poisoned'],
    });
    expect(r.slots).toEqual([{ level: 1, left: 1, max: 3 }]);
    expect(r.hitDice).toEqual([{ die: 8, left: 2, max: 2 }]);
  });

  it('Systeme ohne Feld liefern null statt Zahl', () => {
    const r = partyRow(sheet({ templateId: 'coc7', values: { hp: 10 } }));
    expect(r).toMatchObject({ hp: 10, hpMax: null, ac: null, passive: null, coins: null });
  });

  it('nur Spielercharaktere ohne Begleiter, nach Namen', () => {
    const list = partyMembers([
      sheet({ id: 'b', name: 'Bo' }),
      sheet({ id: 'n', name: 'Wirt', ownerPlayerId: null }),
      sheet({ id: 'w', name: 'Wolf', companionOf: 'b' }),
      sheet({ id: 'a', name: 'Ada' }),
    ]);
    expect(list.map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('Gruppenkasse', () => {
  it('normalisiert Unbrauchbares', () => {
    expect(normalizeParty(null)).toEqual({ coins: 0, items: [] });
    expect(
      normalizeParty({
        coins: -5,
        items: [{ id: 'x', name: 'Seil', qty: 0 }, { name: 'ohne ID' }],
      }),
    ).toEqual({ coins: 0, items: [{ id: 'x', name: 'Seil', qty: 1, note: '' }] });
  });

  it('Entnehmen lässt Rest liegen, ganz entnommen fällt weg', () => {
    const items = [{ id: 'x', name: 'Seil', qty: 3, note: '' }];
    expect(takePartyItem(items, 'x', 1)).toEqual([{ id: 'x', name: 'Seil', qty: 2, note: '' }]);
    expect(takePartyItem(items, 'x', 3)).toEqual([]);
  });
});
