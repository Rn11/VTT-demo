import { describe, expect, it } from 'vitest';
import type { Token } from '@vtt/shared';
import { speechFor, type Speaker } from '../src/speech';
import type { Viewer, VisibilityContext } from '../src/visibility';

const token = (extra: Partial<Token>): Token =>
  ({
    id: 't1',
    sceneId: 's1',
    name: 'Schmied',
    assetId: 'bild.webp',
    ownerPlayerId: null,
    characterId: 'c1',
    hidden: false,
    conditions: [],
    buffs: [],
    auras: [],
    hp: null,
    hpMax: null,
    ...extra,
  }) as unknown as Token;
const ctx = {
  sceneOf: () => 's1',
  fogOf: () => null,
  sight: () => null,
  sheet: () => null,
  riders: () => [],
} as unknown as VisibilityContext;
const player = { role: 'player', playerId: 'p1', name: 'Alex' } as Viewer;
const image = (tokens: Token[], extra: Partial<Speaker> = {}) =>
  speechFor(
    player,
    { tokens, portrait: 'portrait.webp', owned: false, open: true, ...extra },
    ctx,
    'm1',
    true,
  )?.image;

describe('Bild im Gespräch', () => {
  it('nimmt das Bild der sichtbaren Figur, sonst das Porträt des Bogens', () => {
    expect(image([token({})])).toBe('bild.webp');
    expect(image([token({ assetId: null })])).toBe('portrait.webp');
    expect(image([])).toBe('portrait.webp');
  });

  it('fehlt, wenn Spieler das Aussehen nicht kennen oder die Figur verborgen ist', () => {
    const secret = { name: true, image: false, health: false, ac: false, defense: false };
    expect(image([token({ knowledge: secret })])).toBeNull();
    expect(image([token({ hidden: true })])).toBeNull();
    expect(image([token({ hidden: true, sceneId: 'vorbereitet' })])).toBeNull();
    expect(image([], { open: false })).toBeNull();
  });

  it('Spielercharaktere kennt jeder, auch ohne sichtbare Figur', () => {
    expect(image([token({ sceneId: 'fern' })], { owned: true, open: false })).toBe('portrait.webp');
  });

  it('eine Figur je Szene spricht', () => {
    const tokens = [token({}), token({ id: 't2' })];
    const gm = { role: 'gm', name: 'SL' } as Viewer;
    expect(
      speechFor(gm, { tokens, portrait: null, owned: false, open: true }, ctx, 'm1', false)
        ?.tokenIds,
    ).toEqual(['t1']);
  });
});
