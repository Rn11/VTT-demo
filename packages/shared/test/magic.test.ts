import { describe, expect, it } from 'vitest';
import {
  ATTUNE_MAX,
  acAfterUpdate,
  attuneItem,
  builtinEntry,
  computeAc,
  entryToSheetItem,
  magicFromText,
  magicOf,
  magicValues,
  passivePerception,
  saveModifier,
  sheetItemSchema,
  spellDc,
  weaponAttack,
  type Character,
  type SheetItem,
} from '../src';

const item = (name: string, p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...p,
});
const fromSrd = (id: string, p: Partial<SheetItem> = {}): SheetItem => ({
  ...entryToSheetItem(builtinEntry(`srd-i-${id}`)!),
  ...p,
});
type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;
const sheet = (values: Character['values'], items: SheetItem[] = []): Sheet => ({
  templateId: 'dnd5e',
  values,
  items,
});

describe('Magie aus Kompendium-Texten', () => {
  it('liest Einstimmung, Waffen-, RK-, Rettungs- und Attributboni (de/en)', () => {
    expect(magicFromText('Ring · selten (Einstimmung)', '+1 auf RK und Rettungswürfe.')).toEqual({
      attune: true,
      ac: 1,
      saves: 1,
    });
    expect(magicFromText('Magic weapon', '+2 to attack and damage rolls.')).toEqual({ bonus: 2 });
    expect(
      magicFromText('x (attunement)', '+2 to AC while wearing no armor and no shield.'),
    ).toEqual({ attune: true, ac: 2, noArmor: true });
    expect(magicFromText('', 'Stärke wird 21 (keine Wirkung …).')).toEqual({
      set: { ability: 'str', value: 21 },
    });
    expect(magicFromText('', 'Your Intelligence score becomes 19.')).toEqual({
      set: { ability: 'int', value: 19 },
    });
    expect(magicFromText('Trank', 'Heilt 2W4+2 TP.')).toBeNull();
  });

  it('SRD-Gegenstände bringen ihre Magie mit; magische Schilde nur als Rüstung', () => {
    expect(fromSrd('ring-of-protection').magic).toEqual({ attune: true, ac: 1, saves: 1 });
    expect(fromSrd('belt-of-hill-giant-strength').magic).toEqual({
      attune: true,
      set: { ability: 'str', value: 21 },
    });
    const shield = fromSrd('shield-plus-1');
    expect(shield.armor).toEqual({ category: 'shield', base: 3 });
    expect(shield.magic).toBeUndefined();
    expect(fromSrd('flame-tongue').magic).toEqual({ attune: true });
    expect(
      sheetItemSchema.safeParse(fromSrd('ring-of-protection', { attuned: true })).success,
    ).toBe(true);
    expect(sheetItemSchema.safeParse(item('x', { magic: { bonus: 4 } })).success).toBe(false);
  });
});

describe('Einstimmung', () => {
  it('höchstens drei; Lösen gibt Platz frei', () => {
    const items = Array.from({ length: 4 }, (_, i) =>
      item(`R${i}`, { magic: { attune: true, ac: 1 } }),
    );
    let cur = items;
    for (let i = 0; i < 4; i++) cur = attuneItem(cur, i, true);
    expect(cur.filter((x) => x.attuned)).toHaveLength(ATTUNE_MAX);
    expect(cur[3]!.attuned).toBeUndefined();
    cur = attuneItem(attuneItem(cur, 0, false), 3, true);
    expect(cur.map((x) => !!x.attuned)).toEqual([false, true, true, true]);
  });
});

describe('Boni', () => {
  it('+X-Waffe addiert auf Angriff und Schaden (eigene Angabe oder Name)', () => {
    const c = sheet({ str: 16, prof: 2 });
    const sword = item('Langschwert +1', { roll: '1d8', weapon: 'str' });
    expect(weaponAttack(c, sword)).toMatchObject({ attack: 'd20+6', damage: '1d8+4' });
    const flagged = item('Klinge', { roll: '1d8', weapon: 'str', magic: { bonus: 2 } });
    expect(weaponAttack(c, flagged)).toMatchObject({ attack: 'd20+7', damage: '1d8+5' });
    expect(magicOf(item('Seil +1'))).toBeNull();
  });

  it('Schutzring wirkt nur eingestimmt auf RK und Rettungswürfe', () => {
    const ring = fromSrd('ring-of-protection');
    const loose = sheet({ dex: 14, con: 12, saveCon: 3 }, [ring]);
    expect(computeAc(loose).ac).toBe(12);
    expect(saveModifier(loose, 'con')).toBe(3);
    const worn = sheet({ dex: 14, con: 12, saveCon: 3 }, [{ ...ring, attuned: true }]);
    expect(computeAc(worn)).toMatchObject({ ac: 13, magic: [{ name: ring.name, bonus: 1 }] });
    expect(saveModifier(worn, 'con')).toBe(4);
    expect(saveModifier(worn, 'dex')).toBe(3);
  });

  it('Armschienen nur ohne Rüstung und Schild', () => {
    const bracers = fromSrd('bracers-of-defense', { attuned: true });
    expect(computeAc(sheet({ dex: 14 }, [bracers])).ac).toBe(14);
    expect(computeAc(sheet({ dex: 14 }, [bracers, item('Schild', { equipped: true })])).ac).toBe(
      14,
    );
  });

  it('Gürtel der Riesenstärke setzt ST; abhängige Werte ziehen mit', () => {
    const belt = fromSrd('belt-of-hill-giant-strength', { attuned: true });
    const c = sheet({ str: 10, athletics: 4, prof: 2 }, [belt]);
    const v = magicValues(c);
    expect(v).toMatchObject({ str: 21, athletics: 9 });
    expect(c.values['str']).toBe(10);
    const axe = item('Axt', { roll: '1d12', weapon: 'str' });
    expect(weaponAttack(c, axe)).toMatchObject({ attack: 'd20+7', damage: '1d12+5' });
    expect(saveModifier(c, 'str')).toBe(5);
    // Höherer eigener Wert bleibt.
    expect(magicValues(sheet({ str: 23 }, [belt]))['str']).toBe(23);
  });

  it('Stirnband hebt den Zauber-SG, passive Wahrnehmung bleibt', () => {
    const band = fromSrd('headband-of-intellect', { attuned: true });
    const c = { ...sheet({ int: 10, prof: 2, wis: 12 }, [band]) };
    expect(spellDc(c)).toBe(14);
    expect(passivePerception(c)).toBe(11);
  });

  it('Einstimmen eines RK-Gegenstands zieht die automatische RK nach', () => {
    const ring = fromSrd('ring-of-protection');
    const before = sheet({ dex: 12, ac: 11, acAuto: true }, [ring]);
    const after = { ...before, items: [{ ...ring, attuned: true }] };
    expect(acAfterUpdate(before, after)).toEqual({ ac: 12 });
  });
});
