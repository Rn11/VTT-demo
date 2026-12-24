import { describe, expect, it } from 'vitest';
import type { Character } from '@vtt/shared';
import { hpFromSheet, sheetHasField, sheetNumber } from '../src/hplink';

const sheet = (values: Character['values'], templateId = 'dnd5e'): Character => ({
  id: 'c1',
  name: 'Grimm',
  templateId,
  values,
  custom: [],
  quickRolls: [],
  items: [],
  conditions: [],
  ownerPlayerId: null,
});

describe('sheetNumber', () => {
  it('liest Zahlen und Zahlentext', () => {
    expect(sheetNumber(12)).toBe(12);
    expect(sheetNumber(7.9)).toBe(7);
    expect(sheetNumber(' -3 ')).toBe(-3);
  });

  it('verwirft Unsinn und Werte außerhalb des LP-Bereichs', () => {
    expect(sheetNumber('12/20')).toBeNull();
    expect(sheetNumber('1e3')).toBeNull();
    expect(sheetNumber('')).toBeNull();
    expect(sheetNumber(Number.NaN)).toBeNull();
    expect(sheetNumber(1e300)).toBeNull();
    expect(sheetNumber('99999999999')).toBeNull();
    expect(sheetNumber(-10_000)).toBeNull();
    expect(sheetNumber(0, 1)).toBeNull();
  });
});

describe('hpFromSheet', () => {
  it('übernimmt gültige Bogenwerte', () => {
    expect(
      hpFromSheet('2014', sheet({ hp: '8', hpMax: 20, hpTemp: 5 }), {
        hp: 1,
        hpMax: 5,
        hpTemp: null,
      }),
    ).toEqual({ hp: 8, hpMax: 20, hpTemp: 5 });
  });

  it('behält Figurenwerte bei ungültigen oder zu großen Bogenwerten', () => {
    expect(
      hpFromSheet('2014', sheet({ hp: 1e300, hpMax: 0 }), { hp: 4, hpMax: 9, hpTemp: 3 }),
    ).toEqual({
      hp: 4,
      hpMax: 9,
      hpTemp: null,
    });
  });

  it('leeres Feld temporäre LP = keine; Vorlage ohne Feld behält Figurenwert', () => {
    expect(
      hpFromSheet('2014', sheet({ hpTemp: 0 }), { hp: 4, hpMax: 9, hpTemp: 3 }).hpTemp,
    ).toBeNull();
    expect(hpFromSheet('2014', sheet({}, 'coc7'), { hp: 4, hpMax: 9, hpTemp: 3 }).hpTemp).toBe(3);
  });
});

describe('sheetHasField', () => {
  it('kennt Felder aus Vorlage und Bogen', () => {
    expect(sheetHasField(sheet({}, 'dnd5e'), 'hpMax')).toBe(true);
    expect(sheetHasField(sheet({}, 'free'), 'hpMax')).toBe(false);
    expect(sheetHasField(sheet({ hpMax: 3 }, 'free'), 'hpMax')).toBe(true);
  });
});
