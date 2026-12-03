import { describe, expect, it } from 'vitest';
import { applyHpChange, applyHpDelta, hpDelta } from '../src/hp';

describe('hpDelta', () => {
  it('macht Schaden negativ, Heilung positiv, halbiert abgerundet', () => {
    expect(hpDelta(7, 'damage')).toBe(-7);
    expect(hpDelta(7, 'half')).toBe(-3);
    expect(hpDelta(7, 'heal')).toBe(7);
    expect(hpDelta(-4, 'damage')).toBe(-4);
  });
});

describe('applyHpDelta', () => {
  it('zieht Schaden ab und endet bei 0', () => {
    expect(applyHpDelta(10, 12, -4)).toBe(6);
    expect(applyHpDelta(3, 12, -9)).toBe(0);
  });

  it('lässt negative LP stehen statt sie anzuheben', () => {
    expect(applyHpDelta(-2, 12, -3)).toBe(-2);
  });

  it('heilt höchstens bis zum Maximum, ohne Maximum frei', () => {
    expect(applyHpDelta(5, 12, 20)).toBe(12);
    expect(applyHpDelta(14, 12, 3)).toBe(14);
    expect(applyHpDelta(5, null, 20)).toBe(25);
  });

  it('nimmt das Maximum als Ausgangswert, wenn LP fehlen', () => {
    expect(applyHpDelta(null, 12, -5)).toBe(7);
  });

  it('lässt Figuren ohne LP unverändert', () => {
    expect(applyHpDelta(null, null, -5)).toBeNull();
  });

  it('bleibt im erlaubten Bereich', () => {
    expect(applyHpDelta(99_990, null, 99_999)).toBe(99_999);
  });
});

describe('applyHpChange', () => {
  it('Schaden zieht zuerst temporäre LP ab', () => {
    expect(applyHpChange({ hp: 10, hpMax: 20, hpTemp: 5 }, -3)).toEqual({ hp: 10, hpTemp: 2 });
    expect(applyHpChange({ hp: 10, hpMax: 20, hpTemp: 5 }, -5)).toEqual({ hp: 10, hpTemp: null });
    expect(applyHpChange({ hp: 10, hpMax: 20, hpTemp: 5 }, -8)).toEqual({ hp: 7, hpTemp: null });
  });

  it('Heilung lässt temporäre LP stehen', () => {
    expect(applyHpChange({ hp: 10, hpMax: 20, hpTemp: 5 }, 4)).toEqual({ hp: 14, hpTemp: 5 });
  });

  it('ohne temporäre LP wie applyHpDelta', () => {
    expect(applyHpChange({ hp: 3, hpMax: 20, hpTemp: null }, -5)).toEqual({ hp: 0, hpTemp: null });
    expect(applyHpChange({ hp: null, hpMax: null, hpTemp: 4 }, -2).hp).toBeNull();
  });
});
