import { describe, expect, it } from 'vitest';
import type { Combat, Token } from '@vtt/shared';
import { shakeable } from '../src/lib/endings';
import { menuActions } from '../src/lib/mapMenu';
import { saveEffectText } from '../src/lib/save';

const token = (more: Partial<Token> = {}) =>
  ({ id: 't', characterId: null, conditions: [], ...more }) as unknown as Token;
const combat = (active: boolean) =>
  ({
    active,
    combatants: [
      { id: 'c', tokenId: 't', effects: [{ id: 'e', name: 'Schlaf', rounds: 3, shake: true }] },
    ],
  }) as unknown as Combat;

describe('Wachrütteln', () => {
  it('erkennt den Effekt nur im laufenden Kampf, sonst den Eintrag an der Figur', () => {
    expect(shakeable({ combat: combat(true) }, token())).toBe(true);
    expect(shakeable({ combat: combat(false) }, token())).toBe(false);
    const breaks = [{ condition: 'unconscious' as const, name: 'Schlaf', shake: true as const }];
    expect(shakeable({ combat: combat(false) }, token({ breaks }))).toBe(true);
    expect(shakeable({ combat: combat(true) }, undefined)).toBe(false);
  });

  it('steht im Kartenmenü nur an der gedrückten Figur', () => {
    const base = {
      before: [],
      isGm: false,
      hasCopied: false,
      mayPing: false,
      hasConditions: false,
      allHidden: false,
      mayShake: true,
    };
    expect(menuActions({ ...base, tokenId: 't' })).toEqual(['shake']);
    expect(menuActions({ ...base, tokenId: null })).toEqual([]);
  });
});

it('Zustandstext nennt, was ihn beendet', () => {
  const text = saveEffectText({
    condition: 'unconscious',
    deepen: true,
    fragile: true,
    shake: true,
  });
  expect(text).toContain('zweiten Misserfolg');
  expect(text).toContain('endet bei Schaden · oder durch Wachrütteln');
});
