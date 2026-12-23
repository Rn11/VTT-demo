import { describe, expect, it } from 'vitest';
import { applySanity, isSanityCheck, validSanityLoss } from '../src';

const ones = () => 1;

describe('Stabilitätswürfe', () => {
  it('erkennt das Stabilitätsfeld je Vorlage', () => {
    expect(isSanityCheck('coc7', 'san')).toBe(true);
    expect(isSanityCheck('deltagreen', 'san')).toBe(true);
    expect(isSanityCheck('coc7', 'luck')).toBe(false);
    expect(isSanityCheck('dnd5e', 'san')).toBe(false);
  });

  it('prüft Verlust-Ausdrücke', () => {
    expect(validSanityLoss('0')).toBe(true);
    expect(validSanityLoss('1W6')).toBe(true);
    expect(validSanityLoss('1d4+1')).toBe(true);
    expect(validSanityLoss('')).toBe(false);
    expect(validSanityLoss('1-2')).toBe(false);
    expect(validSanityLoss('abc')).toBe(false);
  });

  it('CoC: Erfolg nimmt den kleinen Verlust, Misserfolg den großen', () => {
    const c = { templateId: 'coc7', values: { san: 50 } };
    const loss = { success: '1', fail: '1W6' };
    expect(applySanity(c, loss, 30, 50, ones).result).toMatchObject({ loss: 1, sanAfter: 49 });
    const failed = applySanity(c, loss, 70, 50, ones);
    expect(failed.result).toMatchObject({ loss: 1, sanAfter: 49, notes: [] });
    expect(failed.values['san']).toBe(49);
  });

  it('CoC: Patzer = höchster Verlust, ab 5 vorübergehender Wahnsinn', () => {
    const c = { templateId: 'coc7', values: { san: 40 } };
    const { result } = applySanity(c, { success: '0', fail: '1W6' }, 99, 40, ones);
    expect(result).toMatchObject({ loss: 6, sanAfter: 34, notes: ['temporary'] });
  });

  it('0 STA = dauerhaft wahnsinnig', () => {
    const c = { templateId: 'coc7', values: { san: 3 } };
    const { result } = applySanity(c, { success: '0', fail: '5' }, 90, 3, ones);
    expect(result).toMatchObject({ loss: 5, sanAfter: 0, notes: ['insane'] });
  });

  it('Delta Green: Bruchpunkt, neuer Bruchpunkt = STA − WIL', () => {
    const c = { templateId: 'deltagreen', values: { san: 50, bp: 40, pow: 12 } };
    const { values, result } = applySanity(c, { success: '0', fail: '10' }, 90, 50, ones);
    expect(result).toMatchObject({
      sanAfter: 40,
      notes: ['acute', 'breakingPoint'],
      breakingPoint: 28,
    });
    expect(values).toMatchObject({ san: 40, bp: 28 });
    const ok = applySanity(c, { success: '0', fail: '4' }, 90, 50, ones);
    expect(ok.result.notes).toEqual([]);
    expect(ok.values['bp']).toBe(40);
  });
});
