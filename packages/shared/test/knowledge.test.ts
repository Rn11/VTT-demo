import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KNOWLEDGE,
  healthOf,
  isDefaultKnowledge,
  normalizeKnowledge,
  sameKind,
  sheetDefenses,
  type Token,
} from '../src';

const tok = (id: string, name: string, over: Partial<Token> = {}) =>
  ({ id, name, sceneId: 's', ownerPlayerId: null, ...over }) as Token;

describe('Wissen der Spieler', () => {
  it('liest Fehlendes und Kaputtes wie die Voreinstellung', () => {
    expect(normalizeKnowledge(null)).toEqual(DEFAULT_KNOWLEDGE);
    expect(normalizeKnowledge({ name: false, ac: 'ja', x: 1 })).toEqual({
      ...DEFAULT_KNOWLEDGE,
      name: false,
    });
    expect(isDefaultKnowledge(normalizeKnowledge({}))).toBe(true);
  });

  it('stuft LP grob ein', () => {
    const at = (hp: number | null, hpMax: number | null) => healthOf({ hp, hpMax });
    expect([at(10, 10), at(12, 10), at(9, 10), at(5, 10), at(0, 10), at(-3, 10)]).toEqual([
      'unhurt',
      'unhurt',
      'hurt',
      'bad',
      'down',
      'down',
    ]);
    expect(at(null, 10)).toBeNull();
    expect(at(5, null)).toBeNull();
  });

  it('liest die Abwehr aus dem Bogen', () => {
    expect(sheetDefenses({ dmgResist: 'Feuer', dmgImmune: 'Gift, Kälte' })).toEqual({
      resist: ['fire'],
      immune: ['poison', 'cold'],
    });
    expect(sheetDefenses({ dmgResist: '' })).toBeNull();
  });

  it('findet Gleichnamige derselben Szene ohne Besitzer', () => {
    const all = [
      tok('1', 'Goblin'),
      tok('2', 'goblin 2'),
      tok('3', 'Goblin 3', { sceneId: 'x' }),
      tok('4', 'Goblin', { ownerPlayerId: 'p' }),
      tok('5', 'Ork'),
    ];
    expect(sameKind(all, all[0]!).map((t) => t.id)).toEqual(['1', '2']);
  });
});
