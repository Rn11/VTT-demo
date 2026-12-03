import { describe, expect, it } from 'vitest';
import {
  applyDefense,
  builtinEntry,
  characterQuickRolls,
  damageDefense,
  entryToSheetItem,
  monsterQuickRolls,
  monsterSheetValues,
  pairedDamageType,
  parseDamageType,
  parseDamageTypes,
  parseRider,
} from '../src';

const entry = (id: string) => builtinEntry(id)!;

describe('Schadensarten aus Text', () => {
  it('liest deutsche und englische Schadensarten, auch gebeugt', () => {
    expect(parseDamageTypes('Feuer, Gift und nekrotischen Schaden')).toEqual([
      'fire',
      'poison',
      'necrotic',
    ]);
    expect(parseDamageTypes('fire, Cold; radiant damage')).toEqual(['fire', 'cold', 'radiant']);
    expect(parseDamageTypes('Feuerschaden')).toEqual(['fire']);
  });

  it('ignoriert Wortteile wie „Feuerball“ oder „vergiftet“', () => {
    expect(parseDamageTypes('Feuerball, Giftbiss, vergiftet, Kältekegel')).toEqual([]);
  });

  it('nimmt die Art hinter dem ersten Würfel', () => {
    expect(parseDamageType('Feuerodem: 5 (1W6+2) Hieb plus 3 (1W6) Feuer')).toBe('slashing');
    expect(parseDamageType('Kegel 9 m: GE-Rettungswurf SG 17, 56 (16W6) Feuer')).toBe('fire');
    expect(parseDamageType('Heilt 1W8 TP')).toBeUndefined();
  });
});

describe('Abwehr', () => {
  it('halbiert, hebt auf, verdoppelt', () => {
    expect(applyDefense(7, 'resist')).toBe(3);
    expect(applyDefense(7, 'immune')).toBe(0);
    expect(applyDefense(7, 'vulnerable')).toBe(14);
    expect(applyDefense(7, null)).toBe(7);
  });

  it('liest Abwehr aus Bogenfeldern; Immunität gewinnt, Resistenz+Verwundbarkeit heben sich auf', () => {
    const values = { dmgResist: 'Feuer, Kälte', dmgImmune: 'Gift, Feuer', dmgVuln: 'Kälte, Wucht' };
    expect(damageDefense(values, 'fire')).toBe('immune');
    expect(damageDefense(values, 'cold')).toBeNull();
    expect(damageDefense(values, 'bludgeoning')).toBe('vulnerable');
    expect(damageDefense(values, 'acid')).toBeNull();
    expect(damageDefense({}, 'fire')).toBeNull();
  });
});

describe('Schadensarten im Kompendium', () => {
  it('Waffen und Zauber tragen ihre Schadensart', () => {
    expect(entryToSheetItem(entry('srd-i-dagger')).damageType).toBe('piercing');
    expect(entryToSheetItem(entry('srd-s-fire-bolt')).damageType).toBe('fire');
  });

  it('Monster: Schadenswürfe mit Art, Abwehr als Bogenwerte', () => {
    const skel = entry('srd-m-skeleton').monster!;
    expect(monsterQuickRolls(skel).find((q) => q.label.endsWith('⚔'))?.damageType).toBe('piercing');
    const v = monsterSheetValues(skel, 'HG');
    expect(v['dmgVuln']).toBe('Wucht');
    expect(v['dmgImmune']).toBe('Gift');
    expect(damageDefense(v, 'bludgeoning')).toBe('vulnerable');
    expect(monsterSheetValues(skel, 'CR', 'en')['dmgImmune']).toBe('poison');
    const dragon = entry('srd-m-young-red-dragon').monster!;
    expect(damageDefense(monsterSheetValues(dragon, 'HG'), 'fire')).toBe('immune');
  });

  it('Monster: besondere Sinne als Bogenwerte (Meter)', () => {
    const spider = monsterSheetValues(entry('srd-m-giant-spider').monster!, 'HG');
    expect(spider).toMatchObject({ blindsight: 3, darkvision: 18 });
    expect(spider['truesight']).toBeUndefined();
    const en = monsterSheetValues(entry('srd-m-giant-spider').monster!, 'CR', 'en');
    expect(en).toMatchObject({ blindsight: 3, darkvision: 18 });
  });

  it('Angriffspaar liefert die Art des Schadenswurfs', () => {
    const rolls = characterQuickRolls({
      templateId: 'dnd5e',
      values: { str: 14, prof: 2 },
      quickRolls: [],
      items: [
        {
          ...entryToSheetItem(entry('srd-i-dagger')),
          weapon: 'finesse',
        },
      ],
    });
    expect(pairedDamageType(rolls, 0)).toBe('piercing');
  });

  it('Zusatzwirkung kennt die Art des Zusatzschadens', () => {
    expect(
      parseRider('KO-Rettungswurf SG 11, sonst 9 (2W8) Gift (halb bei Erfolg).'),
    ).toMatchObject({ damage: '2d8', damageType: 'poison' });
  });
});
