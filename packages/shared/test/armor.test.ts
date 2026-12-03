import { describe, expect, it } from 'vitest';
import {
  acAfterUpdate,
  armorByName,
  armorFromMeta,
  builtinEntry,
  computeAc,
  entryToSheetItem,
  equipItem,
  sheetItemSchema,
  type Character,
  type SheetItem,
} from '../src';

const item = (name: string, equipped = false): SheetItem => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...(equipped ? { equipped } : {}),
});
type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;
const sheet = (values: Character['values'], items: SheetItem[] = []): Sheet => ({
  templateId: 'dnd5e',
  values,
  items,
});

describe('Rüstungsdaten', () => {
  it('erkennt SRD-Rüstungen am deutschen und englischen Namen, mit magischem Bonus', () => {
    expect(armorByName('Kettenpanzer')).toEqual({
      category: 'heavy',
      base: 16,
      str: 13,
      stealth: true,
    });
    expect(armorByName('studded leather')).toMatchObject({ category: 'light', base: 12 });
    expect(armorByName('Plattenpanzer +1')).toMatchObject({ base: 19 });
    expect(armorByName('Langschwert')).toBeNull();
  });

  it('liest Kurzinfos eigener Kompendium-Einträge', () => {
    expect(armorFromMeta('Mittelschwere Rüstung · RK 14 + GE (max. 2)')).toEqual({
      category: 'medium',
      base: 14,
    });
    expect(armorFromMeta('Heavy armor · AC 17, Str 15 · Disadvantage on Stealth')).toEqual({
      category: 'heavy',
      base: 17,
      str: 15,
      stealth: true,
    });
    expect(armorFromMeta('Schild · +3 RK')).toEqual({ category: 'shield', base: 3 });
    expect(armorFromMeta('Kriegswaffe · schwer')).toBeNull();
  });

  it('Kompendium-Rüstung kommt mit Werten in den Bogen und besteht das Schema', () => {
    const it = entryToSheetItem(builtinEntry('srd-i-scale-mail')!);
    expect(it.armor).toEqual({ category: 'medium', base: 14, stealth: true });
    expect(sheetItemSchema.safeParse({ ...it, equipped: true }).success).toBe(true);
  });
});

describe('Rüstungsklasse', () => {
  it('leicht: volle GES, mittel: max. +2, schwer: ohne GES; Schild +2', () => {
    const v = { dex: 18 };
    expect(computeAc(sheet(v, [item('Lederrüstung', true)])).ac).toBe(15);
    expect(computeAc(sheet(v, [item('Brustplatte', true)])).ac).toBe(16);
    const plate = computeAc(
      sheet({ ...v, str: 15 }, [item('Plattenpanzer', true), item('Schild', true)]),
    );
    expect(plate).toMatchObject({ ac: 20, strNeed: null, stealthDis: true });
    expect(plate.shield).toEqual({ name: 'Schild', bonus: 2 });
  });

  it('nicht angelegte Rüstung zählt nicht; zu wenig Stärke gibt Hinweis', () => {
    expect(computeAc(sheet({ dex: 14 }, [item('Plattenpanzer')])).ac).toBe(12);
    expect(computeAc(sheet({ str: 10 }, [item('Kettenpanzer', true)])).strNeed).toBe(13);
  });

  it('Ungerüstete Verteidigung: Barbar mit Schild, Mönch nur ohne, Drachenblut', () => {
    const barb = { class: 'Barbar 3', dex: 14, con: 16 };
    expect(computeAc(sheet(barb, [item('Schild', true)]))).toMatchObject({
      ac: 17,
      unarmored: 'barbarian',
    });
    const monk = { class: 'Mönch 2', dex: 16, wis: 16 };
    expect(computeAc(sheet(monk))).toMatchObject({ ac: 16, unarmored: 'monk' });
    expect(computeAc(sheet(monk, [item('Schild', true)]))).toMatchObject({
      ac: 15,
      unarmored: 'base',
    });
    const sorc = { class: 'Zauberer (Drachenblut) 1', dex: 14 };
    expect(computeAc(sheet(sorc)).ac).toBe(15);
  });

  it('Anlegen legt andere Rüstung ab, Schild bleibt', () => {
    const items = [item('Lederrüstung', true), item('Schild', true), item('Kettenhemd')];
    const next = equipItem(items, 2, true);
    expect(next.map((i) => !!i.equipped)).toEqual([false, true, true]);
    expect(equipItem(next, 1, false)[1]!.equipped).toBeUndefined();
  });
});

describe('RK-Automatik', () => {
  const armorOn = [item('Kettenhemd', true)];

  it('erstes Anlegen schaltet die Automatik ein und rechnet', () => {
    const before = sheet({ dex: 14, ac: 10 }, [item('Kettenhemd')]);
    const after = sheet({ dex: 14, ac: 10 }, armorOn);
    expect(acAfterUpdate(before, after)).toEqual({ acAuto: true, ac: 15 });
  });

  it('alte Bögen ohne Anlegen bleiben unverändert', () => {
    const s = sheet({ dex: 14, ac: 18 });
    expect(acAfterUpdate(s, sheet({ dex: 16, ac: 18 }), { dex: 16 })).toEqual({});
  });

  it('GES-Änderung zieht die RK nach, eigener RK-Wert schaltet ab', () => {
    const s = sheet({ dex: 14, ac: 15, acAuto: true }, armorOn);
    expect(
      acAfterUpdate(s, sheet({ dex: 12, ac: 15, acAuto: true }, armorOn), { dex: 12 }),
    ).toEqual({ ac: 14 });
    expect(acAfterUpdate(s, sheet({ dex: 14, ac: 19, acAuto: true }, armorOn), { ac: 19 })).toEqual(
      {
        acAuto: false,
      },
    );
  });

  it('abgeschaltet bleibt abgeschaltet; andere Systeme ohne Automatik', () => {
    const off = sheet({ dex: 14, ac: 19, acAuto: false }, []);
    expect(acAfterUpdate(off, { ...off, items: armorOn })).toEqual({});
    const sd = { ...sheet({ dex: 14 }), templateId: 'shadowdark' };
    expect(acAfterUpdate(sd, { ...sd, items: armorOn })).toEqual({});
  });
});
