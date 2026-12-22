import { describe, expect, it } from 'vitest';
import { diffJson, revertJson } from '../src/jsonPatch';

const undo = (before: unknown, after: unknown, now: unknown = after) => {
  const p = diffJson(before, after);
  // Wie aus der Datenbank gelesen.
  return p ? revertJson(JSON.parse(JSON.stringify(p)), now) : now;
};

describe('jsonPatch', () => {
  it('stellt unveränderten Stand genau wieder her', () => {
    const before = { hp: 5, gone: 'x', list: ['a', 'b'], items: [{ id: '1', n: 1 }, { id: '2' }] };
    const after = { hp: 3, neu: true, list: ['b', 'c'], items: [{ id: '1', n: 2 }] };
    expect(undo(before, after)).toEqual({ ...before, list: ['b', 'a'] });
  });

  it('lässt spätere Änderungen stehen', () => {
    const now = { hp: 9, extra: 1, list: ['b', 'c', 'd'], items: [{ id: '1', n: 7 }, { id: '3' }] };
    const back = undo(
      { hp: 5, list: ['a', 'b'], items: [{ id: '1', n: 1 }, { id: '2' }] },
      { hp: 3, list: ['b', 'c'], items: [{ id: '1', n: 2 }] },
      now,
    );
    expect(back).toEqual({
      hp: 9,
      extra: 1,
      list: ['b', 'd', 'a'],
      items: [{ id: '1', n: 7 }, { id: '2' }, { id: '3' }],
    });
  });

  it('Dauerwirkungen ohne ID: ein anderer neuer Zauber stört nicht', () => {
    const bless = { key: 'bless', caster: 'a', rounds: 9 };
    const haste = { key: 'haste', caster: 'b', rounds: 3 };
    expect(undo([bless], [], [haste])).toEqual([bless, haste]);
  });

  it('gleich bleibt ohne Unterschied', () => {
    expect(diffJson({ a: [1, { id: 'x' }] }, { a: [1, { id: 'x' }] })).toBeNull();
  });
});
