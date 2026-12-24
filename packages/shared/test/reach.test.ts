import { describe, expect, it } from 'vitest';
import {
  adjacent,
  builtinEntry,
  entryToSheetItem,
  meleeReaches,
  monsterQuickRolls,
  opportunityAttack,
  opportunityAttacks,
  threatReaches,
  weaponRange,
  withinReach,
  type SheetItem,
} from '../src';

const gear = (id: string): SheetItem => ({
  ...entryToSheetItem(builtinEntry(`srd-i-${id}`)!),
  qty: 1,
});
const sheet = (items: SheetItem[], quickRolls: { label: string; expression: string }[] = []) => ({
  templateId: 'dnd5e',
  values: { str: 14, dex: 12, prof: 2 },
  items,
  quickRolls,
});
const scene = { gridSize: 100, gridDistance: 1.5, gridUnit: 'm' };
const at = (x: number, size = 1) => ({ x: x * 100, y: 0, size });

describe('Nahkampfreichweite', () => {
  it('Peitsche und Stangenwaffen reichen 3 m, andere Waffen 1,5 m', () => {
    for (const id of ['whip', 'glaive', 'halberd', 'pike', 'lance'])
      expect(meleeReaches(sheet([gear(id)]))).toEqual([3]);
    expect(meleeReaches(sheet([gear('glaive'), gear('longsword')]))).toEqual([1.5, 3]);
  });

  it('liest die Eigenschaft aus eigenen Notizen', () => {
    const range = (note: string) => weaponRange({ note, weapon: 'str' });
    expect(range('Kriegswaffe · weitreichend')).toEqual({ melee: 3 });
    expect(range('Nahkampfwaffe · weitreichend, schwer')).toEqual({ melee: 3 });
    expect(range('Martial weapon · reach 10 ft')).toEqual({ melee: 3 });
    expect(range('Kriegswaffe · Reichweite 18 m')).toEqual({ melee: 1.5 });
    expect(range('Kriegswaffe · vielseitig (1W10)')).toEqual({ melee: 1.5 });
  });

  it('Zauber des Bogens drohen nicht, Fernkampfwaffen auch nicht', () => {
    const spell: SheetItem = {
      ...gear('whip'),
      name: 'Dornenpeitsche',
      kind: 'ability',
      level: 0,
      note: 'Nahkampf-Zauberangriff, 9 m',
    };
    expect(opportunityAttacks(sheet([spell, gear('longbow')]))).toEqual([]);
    expect(threatReaches(sheet([spell]))).toEqual([1.5]);
    expect(threatReaches(null)).toEqual([1.5]);
  });

  it('große Monster: jeder Angriff mit seiner Reichweite', () => {
    const quickRolls = monsterQuickRolls(builtinEntry('srd-m-adult-red-dragon')!.monster!);
    const dragon = { ...sheet([]), quickRolls };
    expect(meleeReaches(dragon).at(-1)).toBeGreaterThan(3);
    const far = meleeReaches(dragon).at(-1)!;
    const label = opportunityAttack(dragon, String(far));
    expect(opportunityAttacks(dragon).find((a) => a.label === label)?.reach).toBe(far);
  });

  it('wählt den Angriff der verlassenen Reichweite; alte Einträge den ersten', () => {
    const c = sheet([gear('longsword'), gear('glaive')]);
    expect(opportunityAttack(c, '3')).toBe('Glefe');
    expect(opportunityAttack(c, '1.5|3')).toBe('Langschwert');
    expect(opportunityAttack(c, undefined)).toBe('Langschwert');
    expect(opportunityAttack(c, '4.5')).toBeUndefined();
  });

  it('Würfe ohne W20 (Rettungswurf) sind kein Gelegenheitsangriff', () => {
    const touch = { label: 'Berührung', expression: '2d6', range: { melee: 1.5 } };
    const claw = { label: 'Klaue', expression: 'd20+4', range: { melee: 1.5 } };
    expect(opportunityAttack(sheet([], [touch, claw]), '1.5')).toBe('Klaue');
  });

  it('misst ab dem Rand der Figuren und in Fuß', () => {
    expect(withinReach(at(0), at(2), 3, scene)).toBe(true);
    expect(withinReach(at(0), at(3), 3, scene)).toBe(false);
    expect(withinReach(at(0, 3), at(3), 3, scene)).toBe(true);
    expect(withinReach(at(0), at(2), 3, { ...scene, gridDistance: 5, gridUnit: 'ft' })).toBe(true);
    // Grobes Raster: das Nachbarfeld zählt immer.
    expect(withinReach(at(0), at(1), 1.5, { ...scene, gridDistance: 3 })).toBe(true);
    expect(withinReach(at(0), { ...at(0), elevation: 2 }, 3, scene)).toBe(true);
    expect(withinReach(at(0), { ...at(0), elevation: 2 }, 1.5, scene)).toBe(false);
  });

  it('1,5 m entspricht „direkt daneben“', () => {
    for (const x of [0.5, 1, 1.5, 1.6, 2])
      expect(withinReach(at(0), at(x), 1.5, scene)).toBe(adjacent(at(0), at(x), 100));
  });
});
