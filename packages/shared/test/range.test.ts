import { describe, expect, it } from 'vitest';
import {
  builtinEntry,
  cellsBetween,
  classifyAttack,
  conditionAdvantage,
  entryToSheetItem,
  formatAttackRange,
  metersPerCell,
  monsterQuickRolls,
  parseAttackRange,
  weaponRange,
} from '../src';

describe('parseAttackRange', () => {
  it('liest Nah- und Fernkampf aus Monstertexten (deutsch und englisch)', () => {
    expect(parseAttackRange('Nahkampf, 1,5 m. 4 (1W6+1) Hieb.')).toEqual({ melee: 1.5 });
    expect(parseAttackRange('Nahkampf, 3 m. 7 (1W8+3) Hieb.')).toEqual({ melee: 3 });
    expect(parseAttackRange('Fernkampf, 24/96 m. 5 (1W6+2) Stich.')).toEqual({
      normal: 24,
      long: 96,
    });
    expect(parseAttackRange('Nahkampf oder Wurf 6/18 m. 5 (1W4+3) Stich.')).toEqual({
      melee: 1.5,
      normal: 6,
      long: 18,
    });
    expect(parseAttackRange('Nahkampf oder Wurf. 5 (1W6+2) Stich.')).toEqual({
      melee: 1.5,
      normal: 6,
      long: 18,
    });
    expect(parseAttackRange('Melee, reach 10 ft. 7 (1d8+3)')).toEqual({ melee: 3 });
    expect(parseAttackRange('Melee or Ranged Weapon Attack: reach 5 ft or range 30 ft')).toEqual({
      melee: 1.5,
      normal: 9,
      long: 9,
    });
    expect(parseAttackRange('Ranged, 80/320 ft. 5 (1d8+1) piercing.')).toEqual({
      normal: 24,
      long: 96,
    });
  });

  it('Rettungswurf ist kein Wurf, Text ohne Kampfart ergibt nichts', () => {
    expect(parseAttackRange('GE-Rettungswurf oder 1W8 gleißend.')).toBeUndefined();
    expect(parseAttackRange('Heilt 2W4+2 TP.')).toBeUndefined();
  });

  it('Fernkampf-Zauber: eine Reichweite ohne lange', () => {
    expect(
      parseAttackRange('Grad 0 · Hervorrufung · 36 m – Fernkampf-Zauberangriff, Bewegung −3 m'),
    ).toEqual({ normal: 36, long: 36 });
    expect(parseAttackRange('Berührung – Nahkampf-Zauberangriff')).toEqual({ melee: 1.5 });
  });

  it('Anzeige lässt sich zurücklesen', () => {
    for (const r of [{ melee: 1.5 }, { normal: 24, long: 96 }, { melee: 1.5, normal: 6, long: 18 }])
      expect(parseAttackRange(formatAttackRange(r))).toEqual(r);
    expect(formatAttackRange({ normal: 36, long: 36 }, 'en')).toBe('Ranged 36 m');
    expect(formatAttackRange(undefined)).toBe('');
  });
});

describe('Kompendium bringt Reichweiten mit', () => {
  it('Waffen: Bogen Fernkampf, Dolch Nah + Wurf, Langschwert Nahkampf', () => {
    const r = (id: string) => weaponRange(entryToSheetItem(builtinEntry(id)!));
    expect(r('srd-i-longbow')).toEqual({ normal: 45, long: 180 });
    expect(r('srd-i-dagger')).toEqual({ melee: 1.5, normal: 6, long: 18 });
    expect(r('srd-i-longsword')).toEqual({ melee: 1.5 });
  });

  it('Monster: Kurzbogen des Goblins ist Fernkampf', () => {
    const goblin = builtinEntry('srd-m-goblin')!.monster!;
    const rolls = monsterQuickRolls(goblin);
    expect(rolls.find((q) => q.label === 'Kurzbogen')?.range).toEqual({ normal: 24, long: 96 });
    expect(rolls.find((q) => q.label === 'Krummsäbel')?.range).toEqual({ melee: 1.5 });
  });
});

describe('classifyAttack', () => {
  const bow = { normal: 24, long: 96 };
  const dagger = { melee: 1.5, normal: 6, long: 18 };
  it('Nahkampf in Reichweite, sonst Wurf, sonst gesperrt', () => {
    expect(classifyAttack(dagger, 1.5)).toEqual({ kind: 'melee', long: false });
    expect(classifyAttack(dagger, 6)).toEqual({ kind: 'ranged', long: false });
    expect(classifyAttack(dagger, 12)).toEqual({ kind: 'ranged', long: true });
    expect(classifyAttack(dagger, 19.5)).toEqual({ blocked: 'range', dist: 19.5 });
    expect(classifyAttack({ melee: 1.5 }, 3)).toEqual({ blocked: 'reach', dist: 3 });
    expect(classifyAttack(bow, 1.5)).toEqual({ kind: 'ranged', long: false });
  });
});

describe('Abstand auf der Karte', () => {
  it('Rand zu Rand in Feldern, große Figuren zählen ihre Fläche', () => {
    const g = 50;
    expect(cellsBetween({ x: 0, y: 0, size: 1 }, { x: 50, y: 50, size: 1 }, g)).toBe(1);
    expect(cellsBetween({ x: 0, y: 0, size: 1 }, { x: 150, y: 0, size: 1 }, g)).toBe(3);
    expect(cellsBetween({ x: 0, y: 0, size: 1 }, { x: 75, y: 0, size: 2 }, g)).toBe(1);
  });
  it('Meter je Feld aus der Einheit der Szene', () => {
    expect(metersPerCell({ gridDistance: 1.5, gridUnit: 'm' })).toBe(1.5);
    expect(metersPerCell({ gridDistance: 5, gridUnit: 'ft' })).toBe(1.5);
    expect(metersPerCell({ gridDistance: 1, gridUnit: 'Felder' })).toBe(1.5);
    expect(metersPerCell({ gridDistance: 1, gridUnit: 'mi' })).toBe(1.5);
  });
});

describe('Liegendes Ziel nach Kampfart', () => {
  const prone = (close: boolean | null, kind: 'melee' | 'ranged' | null) =>
    conditionAdvantage([], { conditions: ['prone'], close, kind })[0]?.effect;
  it('Nahkampf daneben Vorteil, Fernkampf immer Nachteil', () => {
    expect(prone(true, 'melee')).toBe('advantage');
    expect(prone(false, 'melee')).toBe('disadvantage');
    expect(prone(true, 'ranged')).toBe('disadvantage');
    expect(prone(true, null)).toBe('advantage');
    expect(prone(null, null)).toBeUndefined();
  });
});
