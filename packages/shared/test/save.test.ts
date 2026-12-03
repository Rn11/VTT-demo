import { describe, expect, it } from 'vitest';
import {
  SRD_ENTRIES,
  entryToSheetItem,
  monsterQuickRolls,
  parseSave,
  saveDamage,
  saveModifier,
  spellDc,
} from '../src';

const entry = (id: string) => SRD_ENTRIES.find((e) => e.id === id)!;

describe('Rettungswürfe', () => {
  it('liest Attribut, SG und halben Schaden aus deutschem und englischem Text', () => {
    expect(parseSave('GE-Rettungswurf SG 14, 8W6 Feuer (halb bei Erfolg).')).toEqual({
      ability: 'dex',
      half: true,
      dc: 14,
    });
    expect(parseSave('WE-Rettungswurf oder gelähmt.')).toEqual({ ability: 'wis', half: false });
    expect(parseSave('30-ft cone: DC 17 Dex save, 56 (16d6) fire (half on success).')).toEqual({
      ability: 'dex',
      half: true,
      dc: 17,
    });
    expect(parseSave('Con save, 8d8 cold')).toEqual({ ability: 'con', half: false });
    expect(parseSave('Nahkampf, 1,5 m.')).toBeNull();
  });

  it('rechnet vollen, halben oder keinen Schaden', () => {
    expect(saveDamage(27, true, 'fail')).toBe(27);
    expect(saveDamage(27, true, 'success')).toBe(13);
    expect(saveDamage(27, false, 'success')).toBe(0);
    expect(saveDamage(27, true, 'pending')).toBeNull();
  });

  it('nimmt Rettungswurffeld, sonst Attribut, sonst 0', () => {
    const c = { templateId: 'dnd5e', values: { dex: 16, saveCon: 7 } };
    expect(saveModifier(c, 'dex')).toBe(3);
    expect(saveModifier(c, 'con')).toBe(7);
    expect(saveModifier({ templateId: 'coc7', values: {} }, 'dex')).toBe(0);
    expect(saveModifier(null, 'wis')).toBe(0);
  });

  it('Zauber-SG: eigenes Feld oder 8 + Übung + bester Modifikator', () => {
    expect(spellDc({ values: { spellDc: 15 } })).toBe(15);
    expect(spellDc({ values: { prof: 3, int: 18, wis: 12 } })).toBe(15);
    expect(spellDc({ values: {} })).toBe(8);
  });

  it('Kompendium: Feuerball bringt Rettungswurf mit, Drachenodem samt SG', () => {
    expect(entryToSheetItem(entry('srd-s-fireball')).save).toEqual({ ability: 'dex', half: true });
    const dragon = entry('srd-m-young-red-dragon').monster!;
    const breath = monsterQuickRolls(dragon).find((q) => q.save);
    expect(breath?.save).toEqual({ ability: 'dex', half: true, dc: 17 });
  });
});
