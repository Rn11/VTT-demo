import { describe, expect, it } from 'vitest';
import type { Token } from '@vtt/shared';
import { lookChoices } from '../src/lib/looks';
import { menuActions } from '../src/lib/mapMenu';

const list = [{ id: 'l', label: 'Schläft', assetId: 'b' }];
const tok = (over: Partial<Token>) => ({ assetId: 'a', ...over }) as Token;

describe('Bilder umschalten', () => {
  it('Grundbild steht zuerst und trägt notfalls das Porträt', () => {
    expect(lookChoices(tok({}), null)).toEqual([]);
    const plain = lookChoices(tok({ looks: { list, shown: null, base: null } }), null);
    expect(plain.map((c) => [c.assetId, c.active])).toEqual([
      ['a', true],
      ['b', false],
    ]);
    const looks = { list, shown: 'l', base: { assetId: null } };
    const shown = lookChoices(tok({ assetId: 'b', looks }), 'p');
    expect(shown.map((c) => [c.assetId, c.active])).toEqual([
      ['p', false],
      ['b', true],
    ]);
  });

  it('Eintrag im Kartenmenü nur an einer Figur mit mehreren Bildern', () => {
    const base = {
      ...{ tokenId: 't', before: [], isGm: false, hasCopied: false, mayPing: true },
      ...{ hasConditions: false, allHidden: false },
    };
    expect(menuActions(base)).toEqual(['ping']);
    expect(menuActions({ ...base, hasLooks: true })).toEqual(['look', 'ping']);
    expect(menuActions({ ...base, tokenId: null, hasLooks: true })).toEqual(['ping']);
  });
});
