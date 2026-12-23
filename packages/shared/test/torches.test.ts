import { describe, expect, it } from 'vitest';
import {
  HOUR,
  burnItemIndex,
  burnLabel,
  burnSpec,
  burnText,
  elapseBurn,
  freshBurn,
  lightForSpell,
  spendBurnItem,
  type SheetItem,
} from '../src';

const item = (name: string, qty = 1): SheetItem =>
  ({ name, qty, note: '', kind: 'item', roll: '', uses: null }) as unknown as SheetItem;

describe('Lichtquellen', () => {
  it('Shadowdark brennt nach echter Zeit und leuchtet weiter', () => {
    expect(freshBurn('torch', 'shadowdark')).toEqual({
      source: 'torch',
      clock: 'real',
      left: HOUR,
      lit: true,
    });
    expect(freshBurn('lantern', 'dnd5e')).toMatchObject({ clock: 'game', left: 6 * HOUR });
    expect(freshBurn('torch', null).clock).toBe('game');
    expect(burnSpec('lantern', 'shadowdark')).toEqual({ light: 12, seconds: HOUR });
    expect(burnSpec('torch', 'dnd5e').light).toBe(4);
  });

  it('verbraucht Fackel, Kerze oder Öl, aber nie die Laterne', () => {
    const items = [item('Fackelhalter'), item('Fackeln', 2), item('Laterne'), item('Öl (Flasche)')];
    expect(spendBurnItem(items, 'torch')?.map((i) => i.qty)).toEqual([1, 1, 1, 1]);
    expect(spendBurnItem(items, 'lantern')?.map((i) => i.qty)).toEqual([1, 2, 1, 0]);
    expect(items[1]!.qty).toBe(2);
    expect(spendBurnItem(items, 'candle')).toBeNull();
    expect(burnItemIndex([item('Torch', 0)], 'torch')).toBe(-1);
  });

  it('Laterne braucht Laterne und gewöhnliches Öl', () => {
    expect(burnItemIndex([item('Öl')], 'lantern')).toBe(-1);
    expect(burnItemIndex([item('Lantern'), item('Oil of Sharpness')], 'lantern')).toBe(-1);
    for (const oil of ['Lampenöl', 'Flask of oil', 'Oil flask', 'Petroleum'])
      expect(burnItemIndex([item('Lantern'), item(oil)], 'lantern')).toBe(1);
  });

  it('brennt nur auf der eigenen Uhr ab, warnt einmal und erlischt', () => {
    const b = freshBurn('torch', null);
    expect(elapseBurn(b, 'real', 60)).toEqual({ burn: b, warn: false });
    const off = { ...b, lit: false };
    expect(elapseBurn(off, 'game', 60).burn).toBe(off);
    const late = elapseBurn(b, 'game', 50 * 60);
    expect(late).toEqual({ burn: { ...b, left: 600 }, warn: true });
    expect(elapseBurn(late.burn!, 'game', 60).warn).toBe(false);
    expect(elapseBurn(b, 'game', HOUR)).toEqual({ burn: null, warn: false });
  });

  it('zeigt die Restzeit', () => {
    expect(burnText({ clock: 'game', left: 2641 })).toBe('45 min');
    expect(burnText({ clock: 'game', left: 5.5 * HOUR })).toBe('5:30 h');
    expect(burnLabel({})).toBe('');
    expect(burnLabel({ burn: freshBurn('torch', null) })).toBe('🔥 60 min');
    expect(burnLabel({ burn: { ...freshBurn('torch', null), lit: false } })).toBe('');
  });
});

describe('Licht-Zauber', () => {
  it('erkennt den Zauber am Namen, je Regelsystem', () => {
    expect(lightForSpell('Licht', 'dnd5e')).toBe('light');
    expect(lightForSpell('Daylight (Level 3)', 'dnd5e')).toBe('daylight');
    expect(lightForSpell('Lichtblick', 'dnd5e')).toBeNull();
    expect(lightForSpell('Light', 'shadowdark')).toBe('light');
    expect(lightForSpell('Tageslicht', 'shadowdark')).toBeNull();
    expect(lightForSpell('Licht', 'coc7')).toBeNull();
  });

  it('Dauerhafte Flamme zeigt ∞ und altert nicht', () => {
    const burn = freshBurn('continualFlame', 'dnd5e');
    expect(burnLabel({ burn })).toBe('✨ ∞');
    expect(elapseBurn(burn, 'game', 99 * HOUR).burn).toBe(burn);
  });
});
