import { describe, expect, it } from 'vitest';
import type { LoreEntry } from '@vtt/shared';
import { findLore, introduce, loreDraft } from '../src/lib/lore';
import { menuActions } from '../src/lib/mapMenu';

const entry = (patch: Partial<LoreEntry>): LoreEntry => ({
  ...loreDraft('person'),
  id: 'a',
  name: 'Graf Orlok',
  remarks: [],
  ...patch,
});

describe('Personen und Orte', () => {
  it('findet den Eintrag am Namen, Aufgedecktes zuerst', () => {
    const lore = { a: entry({}), b: entry({ id: 'b', name: 'graf orlok', shown: true }) };
    expect(findLore(lore, ' Graf Orlok ')?.id).toBe('b');
    expect(findLore(lore, 'Knock')).toBeNull();
  });

  it('Vorstellen legt an, deckt auf oder lässt Bekanntes in Ruhe', () => {
    const source = { name: 'Graf Orlok', assetId: 'bild' };
    expect(introduce({}, source)).toMatchObject({
      type: 'lore.create',
      name: 'Graf Orlok',
      assetId: 'bild',
      shown: true,
    });
    expect(introduce({ a: entry({}) }, source)).toEqual({
      type: 'lore.update',
      id: 'a',
      shown: true,
      assetId: 'bild',
    });
    // Ein eigenes Bild bleibt.
    expect(introduce({ a: entry({ assetId: 'alt' }) }, source)).not.toHaveProperty('assetId');
    expect(introduce({ a: entry({ shown: true }) }, source)).toBeNull();
  });

  it('eine PDF wird nicht zum Bild', () => {
    expect(loreDraft('place', { name: 'Brief', assetId: 'abc~pdf' }).assetId).toBeNull();
  });

  it('das Kartenmenü bietet Vorstellen nur der SL an', () => {
    const base = {
      tokenId: 't',
      before: [],
      hasCopied: false,
      mayPing: false,
      hasConditions: false,
      allHidden: false,
      mayIntroduce: true,
    };
    expect(menuActions({ ...base, isGm: true })).toContain('introduce');
    expect(menuActions({ ...base, isGm: false })).not.toContain('introduce');
  });
});
