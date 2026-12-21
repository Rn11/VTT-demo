import { describe, expect, it } from 'vitest';
import { baseName, clientMessage, nextFreeName, TOKEN_GROUP_MAX } from '../src';

describe('Figurengruppen', () => {
  it('nummeriert Kopien fortlaufend ohne doppelte Nummern', () => {
    expect(nextFreeName('Goblin', new Set())).toBe('Goblin');
    expect(nextFreeName('Goblin', new Set(['Goblin']))).toBe('Goblin 2');
    expect(nextFreeName('Goblin 2', new Set(['Goblin', 'Goblin 2']))).toBe('Goblin 3');
    expect(baseName('12')).toBe('12');
  });

  it('lehnt doppelte Figuren, leere und zu große Gruppen ab', () => {
    const move = (ids: string[]) =>
      clientMessage.safeParse({
        type: 'token.moveMany',
        moves: ids.map((id) => ({ id, x: 1, y: 1 })),
      }).success;
    expect(move(['a', 'b'])).toBe(true);
    expect(move(['a', 'a'])).toBe(false);
    expect(move([])).toBe(false);
    expect(move(Array.from({ length: TOKEN_GROUP_MAX + 1 }, (_, i) => `t${i}`))).toBe(false);
  });
});
