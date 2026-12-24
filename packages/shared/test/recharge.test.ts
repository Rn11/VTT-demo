import { describe, expect, it } from 'vitest';
import {
  DAY,
  HOUR,
  entryToSheetItem,
  dawnRecharge,
  dawnsBetween,
  rechargeAtDawn,
  restSheet,
  SRD_ENTRIES,
  type SheetItem,
} from '../src';

const item = (p: Partial<SheetItem>): SheetItem => ({
  kind: 'item',
  name: 'Stab',
  qty: 1,
  note: '',
  roll: '',
  uses: 0,
  usesMax: 7,
  ...p,
});
const max: (n: number) => number = (n) => n;

describe('Aufladen bei Morgendämmerung', () => {
  it('liest Würfel aus deutschem und englischem Text', () => {
    expect(dawnRecharge(item({ note: 'Erhält täglich 1W6+1 Ladungen zurück.' }))).toEqual({
      roll: '1d6+1',
    });
    expect(dawnRecharge(item({ note: 'Regains 1d6+1 expended charges daily at dawn.' }))).toEqual({
      roll: '1d6+1',
    });
    expect(dawnRecharge(item({ note: 'Magische Waffe · 1×/Tag – Blitz, 4W6.' }))).toEqual({
      roll: null,
    });
  });

  it('ignoriert Fähigkeiten, Einträge ohne Maximum und ohne Tagesangabe', () => {
    expect(dawnRecharge(item({ kind: 'ability', note: '1/Tag' }))).toBeNull();
    expect(dawnRecharge(item({ note: 'täglich', usesMax: null }))).toBeNull();
    expect(dawnRecharge(item({ note: 'Wirkt Feuerball.' }))).toBeNull();
  });

  it('zählt Morgendämmerungen (06:00)', () => {
    expect(dawnsBetween(8 * HOUR, 16 * HOUR)).toBe(0);
    expect(dawnsBetween(22 * HOUR, DAY + 6 * HOUR)).toBe(1);
    expect(dawnsBetween(8 * HOUR, 3 * DAY + 8 * HOUR)).toBe(3);
    expect(dawnsBetween(DAY + 6 * HOUR, DAY + 7 * HOUR)).toBe(0);
    expect(dawnsBetween(10 * HOUR, 5 * HOUR)).toBe(0);
  });

  it('würfelt Ladungen nach, höchstens bis zum Maximum', () => {
    const wand = item({
      name: 'Zauberstab',
      note: 'Erhält täglich 1W6+1 Ladungen zurück.',
      uses: 2,
    });
    const r = rechargeAtDawn([wand], 1, () => 3);
    expect(r.items[0]!.uses).toBe(6);
    expect(r.gains).toEqual([{ name: 'Zauberstab', gained: 4, uses: 6, usesMax: 7 }]);
    expect(rechargeAtDawn([wand], 2, max).items[0]!.uses).toBe(7);
  });

  it('„1×/Tag“ ist wieder voll; volle Gegenstände bleiben unverändert', () => {
    const jav = item({ note: '1×/Tag', uses: 0, usesMax: 1 });
    expect(rechargeAtDawn([jav], 1, max).items[0]!.uses).toBe(1);
    const full = [item({ note: '1×/Tag', uses: 1, usesMax: 1 })];
    expect(rechargeAtDawn(full, 1, max).items).toBe(full);
    expect(rechargeAtDawn([jav], 0, max).gains).toEqual([]);
  });

  it('lange Rast füllt Morgen-Gegenstände nicht, andere Nutzungen schon', () => {
    const wand = item({ note: 'Erhält täglich 1W6+1 Ladungen zurück.', uses: 1 });
    const other = item({ name: 'Seil', note: '', uses: 0, usesMax: 3 });
    const { items } = restSheet(
      '2014',
      { templateId: 'dnd5e', values: {}, items: [wand, other] },
      'long',
    );
    expect(items.map((i) => i.uses)).toEqual([1, 3]);
  });

  it('SRD: Zauberstab und Blitzspeer laden bei Morgendämmerung', () => {
    const wand = SRD_ENTRIES.find((e) => e.id === 'srd-i-wand-of-magic-missiles')!;
    const jav = SRD_ENTRIES.find((e) => e.id === 'srd-i-javelin-of-lightning')!;
    expect(dawnRecharge(entryToSheetItem(wand))).toEqual({ roll: '1d6+1' });
    expect(dawnRecharge(entryToSheetItem(jav))).toEqual({ roll: null });
  });
});
