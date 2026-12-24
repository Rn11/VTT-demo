import { describe, expect, it } from 'vitest';
import {
  ARMOR_STR_SPEED_PENALTY_M,
  acAfterUpdate,
  armorSpeedPenalty,
  armorStealthDisadvantage,
  armorDisadvantageFields,
  checkRoll,
  mageArmorCast,
  mageArmorSpell,
  restSheet,
  speedFromValues,
  armorByName,
  armorFromMeta,
  builtinEntry,
  computeAc,
  entryToSheetItem,
  equipItem,
  gearSlots,
  itemSlots,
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
    const mb = { ...sheet({ dex: 14 }), templateId: 'morkborg' };
    expect(acAfterUpdate(mb, { ...mb, items: armorOn })).toEqual({});
  });
});

describe('Rüstungsregeln: Heimlichkeit, Stärke, Magierrüstung', () => {
  const ability = (name: string, level = 1): SheetItem => ({
    ...item(name),
    kind: 'ability',
    level,
  });

  it('Heimlichkeits-Nachteil nur mit angelegter Rüstung, die ihn hat', () => {
    expect(armorStealthDisadvantage(sheet({}, [item('Plattenpanzer')]))).toBe(false);
    expect(armorStealthDisadvantage(sheet({}, [item('Plattenpanzer', true)]))).toBe(true);
    expect(armorStealthDisadvantage(sheet({}, [item('Lederrüstung', true)]))).toBe(false);
    expect(
      armorStealthDisadvantage({
        ...sheet({}, [item('Plattenpanzer', true)]),
        templateId: 'cthulhu',
      }),
    ).toBe(false);
  });

  it('Probe „Heimlichkeit“ würfelt mit Nachteil, Vorteil hebt ihn auf', () => {
    const c = sheet({ dex: 14, stealth: 2 }, [item('Schuppenpanzer', true)]);
    expect(checkRoll('2014', c, 'stealth')!.expression).toMatch(/^2d20kl1/);
    expect(checkRoll('2014', c, 'stealth', 'advantage')!.expression).toMatch(/^d20|^1d20/);
    expect(checkRoll('2014', c, 'acrobatics')!.expression).not.toMatch(/kl1/);
    // Erschöpfung + Rüstung = ein Nachteil, Vorteil hebt beides auf.
    const tired = sheet({ dex: 14, stealth: 2, exhaustion: 1 }, [item('Schuppenpanzer', true)]);
    expect(checkRoll('2014', tired, 'stealth', 'advantage')!.expression).not.toMatch(/2d20/);
  });

  it('Zu wenig Stärke: −3 m, Zwerge ausgenommen; Bewegung zieht ab', () => {
    const weak = sheet({ str: 13, speed: 9 }, [item('Plattenpanzer', true)]);
    expect(armorSpeedPenalty(weak)).toBe(ARMOR_STR_SPEED_PENALTY_M);
    expect(armorSpeedPenalty(sheet({ str: 15 }, [item('Plattenpanzer', true)]))).toBe(0);
    expect(armorSpeedPenalty({ ...weak, values: { ...weak.values, species: 'Hügelzwerg' } })).toBe(
      0,
    );
    expect(speedFromValues('2014', weak.values, [], armorSpeedPenalty(weak))).toBe(6);
    // Erst abziehen, dann halbiert die Erschöpfung.
    expect(speedFromValues('2014', { speed: 9, exhaustion: 2 }, [], 3)).toBe(3);
  });

  it('Magierrüstung: 13 + GES ohne Rüstung, mit Schild, endet beim Anlegen', () => {
    const c = sheet({ dex: 16, mageArmor: true }, [item('Schild', true)]);
    expect(computeAc(c)).toMatchObject({ ac: 18, unarmored: 'mageArmor' });
    const before = sheet({ dex: 16, mageArmor: true, acAuto: true }, [item('Kettenhemd')]);
    const after = { ...before, items: [item('Kettenhemd', true)] };
    expect(acAfterUpdate(before, after)).toMatchObject({ mageArmor: false, ac: 15 });
  });

  it('Magierrüstung wirken: niedrigster freier Platz, ohne Platz nicht', () => {
    const c = sheet({ slot1: 0, slotMax1: 2, slot2: 1, slotMax2: 1 }, [ability('Magierrüstung')]);
    expect(mageArmorSpell(c)?.name).toBe('Magierrüstung');
    expect(mageArmorCast(c)).toEqual({ mageArmor: true, slot2: 0 });
    expect(mageArmorCast({ ...c, values: { slot1: 0, slotMax1: 2 } })).toBeNull();
    expect(mageArmorCast(sheet({}))).toEqual({ mageArmor: true });
    // Unvorbereitet = nicht einsatzbereit.
    expect(mageArmorSpell(sheet({ prepActive: true }, [ability('Mage Armor')]))).toBeNull();
  });

  it('Lange Rast beendet die Magierrüstung', () => {
    const c = sheet({ mageArmor: true, hpMax: 10, hp: 3, dex: 14, acAuto: true, ac: 15 });
    expect(restSheet('2014', c, 'long').values).toMatchObject({ mageArmor: false, ac: 12 });
    expect(restSheet('2014', c, 'short').values['mageArmor']).toBe(true);
  });
});

describe('Shadowdark-Rüstung', () => {
  const sd = (values: Character['values'], items: SheetItem[] = []): Sheet => ({
    templateId: 'shadowdark',
    values,
    items,
  });

  it('kennt eigene Rüstungsliste, Mithril ohne Nachteile', () => {
    expect(armorByName('Chainmail', 'shadowdark')).toEqual({
      category: 'medium',
      base: 13,
      stealth: true,
      swim: 'dis',
    });
    expect(armorByName('Plattenpanzer', 'shadowdark')).toMatchObject({ base: 15, swim: 'no' });
    expect(armorByName('Mithril-Kettenhemd', 'shadowdark')).toEqual({
      category: 'medium',
      base: 13,
    });
    expect(armorByName('Mithral plate mail +1', 'shadowdark')).toEqual({
      category: 'heavy',
      base: 16,
    });
    expect(armorByName('Chainmail')).toBeNull();
  });

  it('rechnet GES voll (außer Platte), Schild und Talent-Bonus, ohne Stärke-Hürde', () => {
    const v = { dex: 16, str: 3, acBonus: 1 };
    const chain = computeAc(sd(v, [item('Kettenhemd', true), item('Schild', true)]));
    expect(chain).toMatchObject({ ac: 19, strNeed: null, stealthDis: true, swim: 'dis', bonus: 1 });
    expect(computeAc(sd({ dex: 16 }, [item('Plate mail', true)])).ac).toBe(15);
    expect(computeAc(sd({ dex: 14, class: 'Barbar' })).ac).toBe(12);
    expect(computeAc(sheet({ dex: 16, acBonus: 3 }, [item('Kettenhemd', true)])).ac).toBe(15);
  });

  it('würfelt Heimlichkeit und Schwimmen in Rüstung mit Nachteil', () => {
    const c = sd({ dex: 14, str: 12 }, [item('Kettenhemd', true)]);
    expect(armorDisadvantageFields(c)).toEqual(['stealth', 'swim']);
    expect(checkRoll('2014', c, 'stealth')!.expression).toBe('2d20kl1+2');
    expect(checkRoll('2014', c, 'swim')!.expression).toBe('2d20kl1+1');
    expect(checkRoll('2014', c, 'dex')!.expression).toBe('d20+2');
    const mithral = sd({ dex: 14 }, [item('Mithril-Kettenhemd', true)]);
    expect(checkRoll('2014', mithral, 'stealth')!.expression).toBe('d20+2');
  });

  it('Anlegen in Shadowdark legt andere Rüstung ab und schaltet Automatik ein', () => {
    const before = sd({ dex: 12 }, [item('Lederrüstung', true), item('Chainmail')]);
    const items = equipItem(before.items, 1, true, 'shadowdark');
    expect(items.map((it) => !!it.equipped)).toEqual([false, true]);
    expect(acAfterUpdate(before, { ...before, items })).toEqual({ acAuto: true, ac: 14 });
  });

  it('Kompendium-Rüstung trägt Shadowdark-Werte', () => {
    const e = builtinEntry('sd-i-plate');
    expect(e && entryToSheetItem(e).armor).toMatchObject({ category: 'heavy', base: 15 });
  });
});

describe('Shadowdark: Arkane Haut und Ausrüstungsplätze', () => {
  const sd = (values: Character['values'], items: SheetItem[] = []): Sheet => ({
    templateId: 'shadowdark',
    values,
    items,
  });
  const spell = (name: string): SheetItem => ({ ...item(name), kind: 'ability' });

  it('Arkane Haut: 14 + GES ohne Rüstung, Schild zählt, endet beim Anlegen', () => {
    expect(computeAc(sd({ dex: 14, mageArmor: true }))).toMatchObject({
      ac: 16,
      unarmored: 'arcaneSkin',
    });
    expect(computeAc(sd({ dex: 14, mageArmor: true }, [item('Schild', true)])).ac).toBe(18);
    const before = sd({ dex: 14, mageArmor: true, acAuto: true }, [item('Lederrüstung')]);
    const items = equipItem(before.items, 0, true, 'shadowdark');
    expect(acAfterUpdate(before, { ...before, items })).toEqual({ mageArmor: false, ac: 13 });
  });

  it('Schalter im Bogen schaltet Automatik ein und rechnet RK', () => {
    const before = sd({ dex: 12 });
    const after = sd({ dex: 12, mageArmor: true });
    expect(acAfterUpdate(before, after, { mageArmor: true })).toEqual({ acAuto: true, ac: 15 });
  });

  it('erkennt den Zauber je System; ohne Zauberplätze wirkt er ohne Verbrauch', () => {
    const c = sd({}, [spell('Arkane Haut')]);
    expect(mageArmorSpell(c)?.name).toBe('Arkane Haut');
    expect(mageArmorSpell(sd({}, [spell('Arcane skin')]))).not.toBeNull();
    expect(mageArmorSpell(sd({}, [spell('Magierrüstung')]))).toBeNull();
    expect(mageArmorSpell(sheet({}, [spell('Arkane Haut')]))).toBeNull();
    expect(mageArmorCast(c)).toEqual({ mageArmor: true });
  });

  it('Rüstung belegt 1–3 Plätze, Stapel teilen sich Plätze, Münzen über 100', () => {
    expect(itemSlots(item('Plattenpanzer'), 'shadowdark')).toBe(3);
    expect(itemSlots(item('Kettenhemd'), 'shadowdark')).toBe(2);
    expect(itemSlots({ ...item('Pfeile'), qty: 21 }, 'shadowdark')).toBe(2);
    expect(itemSlots({ ...item('Rationen'), qty: 3 }, 'shadowdark')).toBe(1);
    expect(itemSlots({ ...item('Fackel'), qty: 2 }, 'shadowdark')).toBe(2);
    expect(itemSlots(spell('Arkane Haut'), 'shadowdark')).toBe(0);
    const c = sd({ str: 8, gold: 250 }, [item('Kettenhemd', true), item('Schild'), item('Seil')]);
    expect(gearSlots(c)).toEqual({ used: 6, max: 10, armor: 3, coins: 2 });
    expect(gearSlots(sd({ str: 15 }))?.max).toBe(15);
    expect(gearSlots(sheet({ str: 15 }))).toBeNull();
  });
});
