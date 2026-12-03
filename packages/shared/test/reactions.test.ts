import { describe, expect, it } from 'vitest';
import {
  counterAuto,
  counterDc,
  freshTurn,
  reactionSpellItem,
  shielded,
  shieldTurnsMiss,
  spellcastingModifier,
  type Combat,
  type SheetItem,
} from '../src';

const item = (name: string, kind: SheetItem['kind']): SheetItem => ({
  kind,
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
});

describe('Reaktionszauber', () => {
  it('findet den Zauber, nicht den Gegenstand „Schild“', () => {
    const items = [
      item('Schild', 'item'),
      item('Shield', 'ability'),
      item('Gegenzauber', 'ability'),
    ];
    expect(reactionSpellItem(items, 'shield')?.kind).toBe('ability');
    expect(reactionSpellItem(items, 'counterspell')?.name).toBe('Gegenzauber');
    expect(reactionSpellItem([item('Schildwall', 'ability')], 'shield')).toBeUndefined();
  });

  it('Schild wendet nur Treffer unter RK + 5 ab', () => {
    expect(shieldTurnsMiss(14, 10)).toBe(true);
    expect(shieldTurnsMiss(15, 10)).toBe(false);
  });

  it('Zaubermodifikator aus SG und Übung, sonst bestes geistiges Attribut', () => {
    expect(spellcastingModifier({ spellDc: 15, prof: 3 })).toBe(4);
    expect(spellcastingModifier({ int: 18, wis: 12 })).toBe(4);
    expect(spellcastingModifier({})).toBe(0);
  });

  it('Gegenzauber: automatisch bei Platz ≥ Grad, sonst SG 10 + Grad', () => {
    expect(counterAuto(3, 3)).toBe(true);
    expect(counterAuto(3, 5)).toBe(false);
    expect(counterDc(5)).toBe(15);
  });

  it('Schild hängt am Kampfeintrag und endet mit dem eigenen Zug', () => {
    const c = {
      id: 'c',
      name: 'Ada',
      tokenId: 't',
      characterId: 'ch',
      initiative: 10,
      hidden: false,
      effects: [],
      shield: true,
    };
    const combat: Combat = { active: true, round: 1, currentId: null, combatants: [c] };
    expect(shielded(combat, { id: 'x', characterId: 'ch' })).toBe(true);
    expect(shielded({ ...combat, active: false }, { id: 't', characterId: null })).toBe(false);
    expect(freshTurn(c).shield).toBeUndefined();
  });
});
