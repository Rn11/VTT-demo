import { describe, expect, it } from 'vitest';
import { editLooks, ownerLooks, wearLook, type TokenLook } from '../src';

const list: TokenLook[] = [
  { id: 'schlaf', label: 'Schläft', assetId: 'b' },
  { id: 'vampir', label: 'Maske ab', assetId: 'c', name: 'Graf', size: 2 },
];
const guard = { name: 'Wache', size: 1, assetId: 'a' };

describe('Figur mit mehreren Bildern', () => {
  it('Name und Größe wechseln nur mit, wo das Bild eigene hat; zurück kommt das Grundbild', () => {
    const asleep = wearLook(guard, list, 'schlaf', null);
    expect(asleep).toMatchObject({ name: 'Wache', size: 1, assetId: 'b' });
    const count = wearLook(asleep, list, 'vampir', null);
    expect(count).toMatchObject({ name: 'Graf', size: 2, assetId: 'c' });
    expect(wearLook(count, list, null, null)).toEqual({
      ...guard,
      looks: { list, shown: null, base: null },
    });
  });

  it('merkt sich das Porträt nicht, sondern nimmt später das heutige', () => {
    const worn = wearLook(guard, list, 'schlaf', 'a');
    expect(worn.looks.base?.assetId).toBeNull();
    expect(wearLook(worn, list, null, 'neu').assetId).toBe('neu');
  });

  it('ohne Wechsel bleibt eine Figur ohne Bild ohne Bild', () => {
    expect(wearLook({ ...guard, assetId: null }, list, null, 'p').assetId).toBeNull();
  });

  it('Änderung der SL gilt dem gezeigten Bild oder dem Grundbild', () => {
    const { looks } = wearLook(guard, list, 'vampir', null);
    const own = editLooks(looks, { name: 'Fürst', size: 3, assetId: 'd' });
    expect(own.list[1]).toMatchObject({ name: 'Fürst', size: 3, assetId: 'd' });
    expect(own.base).toEqual(looks.base);
    const plain = editLooks(wearLook(guard, list, 'schlaf', null).looks, { name: 'Posten' });
    expect(plain.list).toEqual(list);
    expect(plain.base).toMatchObject({ name: 'Posten', size: 1 });
  });

  it('Besitzer bekommt Bezeichnung und Bild, nicht die übrigen Namen und Größen', () => {
    const text = JSON.stringify(ownerLooks(wearLook(guard, list, 'schlaf', null).looks));
    expect(text).toContain('Maske ab');
    expect(text).not.toMatch(/Graf|Wache|size/);
  });
});
