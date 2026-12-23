import { describe, expect, it } from 'vitest';
import type { Token } from '@vtt/shared';
import { speechFor } from '../src/speech';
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
const image = (tokens: Token[], portrait: string | null = 'portrait.webp') =>
  speechFor(player, { tokens, portrait }, ctx, 'm1', true)?.image;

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
  });

  it('eine Figur je Szene spricht', () => {
    const tokens = [token({}), token({ id: 't2' })];
    const gm = { role: 'gm', name: 'SL' } as Viewer;
    expect(speechFor(gm, { tokens, portrait: null }, ctx, 'm1', false)?.tokenIds).toEqual(['t1']);
  });
});
