import { describe, expect, it } from 'vitest';
import { STANCE_COLORS, tokenRing } from '../src/lib/tokenRing';

describe('Figuren-Ring', () => {
  it('nimmt die Besitzerfarbe vor der Haltung', () => {
    expect(tokenRing({ color: '#111111', stance: 'foe' }, '#3b6fd8')).toEqual({
      color: '#3b6fd8',
      strong: true,
    });
  });

  it('färbt ohne Besitzer nach Haltung', () => {
    for (const stance of ['friend', 'neutral', 'foe'] as const)
      expect(tokenRing({ color: '#111111', stance }, null)).toEqual({
        color: STANCE_COLORS[stance],
        strong: true,
        stance,
      });
  });

  it('bleibt ohne beides fein in der Figurenfarbe', () => {
    expect(tokenRing({ color: '#111111', stance: 'none' }, null)).toEqual({
      color: '#111111',
      strong: false,
    });
  });
});
