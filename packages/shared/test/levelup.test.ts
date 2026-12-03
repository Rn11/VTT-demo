import { describe, expect, it } from 'vitest';
import { classFeatures, expectedSlots, parseClasses, planLevelUp, profBonus, withHp } from '../src';

const dnd = (values: Record<string, string | number>) => ({ templateId: 'dnd5e', values });

describe('Stufenaufstieg', () => {
  it('erkennt Klassen und Mehrfachklassen', () => {
    expect(parseClasses('Kämpfer 3 / Magier (Hervorrufung) 2')).toEqual([
      { label: 'Kämpfer', key: 'fighter', level: 3 },
      { label: 'Magier (Hervorrufung)', key: 'wizard', level: 2 },
    ]);
    expect(parseClasses('Barbarin')).toEqual([{ label: 'Barbarin', key: 'barbarian', level: 1 }]);
    expect(parseClasses('Bard 4')[0]!.key).toBe('bard');
  });

  it('Übungsbonus nach Stufe', () => {
    expect([1, 4, 5, 9, 13, 17, 20].map(profBonus)).toEqual([2, 2, 3, 4, 5, 6, 6]);
  });

  it('Zauberplätze: Voll-, Halb-, Mehrfach- und Paktmagie', () => {
    expect(expectedSlots(parseClasses('Magier 5')).slice(0, 3)).toEqual([4, 3, 2]);
    expect(expectedSlots(parseClasses('Paladin 1'))[0]).toBe(0);
    expect(expectedSlots(parseClasses('Paladin 3'))[0]).toBe(3);
    // Mehrfachklasse: Kleriker 3 + Paladin 3 → Zauberstufe 4.
    expect(expectedSlots(parseClasses('Kleriker 3 / Paladin 3')).slice(0, 2)).toEqual([4, 3]);
    expect(expectedSlots(parseClasses('Hexenmeister 5')).slice(0, 3)).toEqual([0, 0, 2]);
  });

  it('Kämpfer 4 → 5: Zusätzlicher Angriff, Übungsbonus 3, geübte Würfe wachsen', () => {
    const plan = planLevelUp(
      dnd({ class: 'Kämpfer 4', con: 14, str: 16, prof: 2, athletics: 5, saveStr: 5, stealth: 1 }),
      { cls: 'fighter' },
    );
    expect(plan).toMatchObject({ from: 4, to: 5, die: 10, conMod: 2, prof: { from: 2, to: 3 } });
    expect(plan.features).toEqual(['Zusätzlicher Angriff']);
    expect(plan.values).toMatchObject({
      class: 'Kämpfer 5',
      prof: 3,
      athletics: 6,
      saveStr: 6,
      hitDice: '5W10',
      features: 'Kämpfer 5: Zusätzlicher Angriff',
    });
    expect(plan.values['stealth']).toBeUndefined();
  });

  it('Magier 4 → 5: Zauberplätze 3. Grad, eigene Plätze bleiben', () => {
    const plan = planLevelUp(
      dnd({ class: 'Magier 4', slotMax1: 4, slot1: 1, slotMax2: 3, slot2: 3 }),
      { cls: 'wizard' },
      'en',
    );
    expect(plan.slots).toEqual([{ level: 3, from: 0, to: 2 }]);
    expect(plan.values).toMatchObject({ slotMax3: 2, slot3: 2, hitDice: '5d6' });
    expect(plan.values['slot1']).toBeUndefined();
  });

  it('neue Klasse als Mehrfachklasse, unbekanntes Feld wird zur gewählten Klasse', () => {
    expect(planLevelUp(dnd({ class: 'Kämpfer 2' }), { cls: 'wizard' }).values['class']).toBe(
      'Kämpfer 2 / Magier 1',
    );
    expect(planLevelUp(dnd({ class: 'Held 3' }), { cls: 'rogue' }).values['class']).toBe(
      'Held 3 / Schurke 1',
    );
    expect(planLevelUp(dnd({}), { cls: 'rogue' }).values['class']).toBe('Schurke 2');
    expect(parseClasses('Kleriker (Leben/Licht) 3')).toEqual([
      { label: 'Kleriker (Leben/Licht)', key: 'cleric', level: 3 },
    ]);
    const own = planLevelUp(dnd({ class: 'Held 3' }), { die: 12 });
    expect(own).toMatchObject({ cls: null, die: 12, to: 4 });
    expect(own.values['class']).toBe('Held 4');
  });

  it('Unterklasse und Attributswerterhöhung', () => {
    expect(classFeatures('paladin', 3, 'de')).toEqual([
      'Göttliche Gesundheit',
      'Heiliger Eid wählen',
    ]);
    expect(classFeatures('paladin', 7, 'en')).toEqual(['Sacred Oath feature']);
    expect(classFeatures('rogue', 10, 'de')).toEqual(['Attributswerterhöhung']);
  });

  it('Stufe 20 ist Schluss, Shadowdark zählt nur Stufe', () => {
    expect(() => planLevelUp(dnd({ class: 'Magier 20' }), { cls: 'wizard' })).toThrow('levelUpMax');
    const sd = planLevelUp(
      { templateId: 'shadowdark', values: { class: 'Priester', level: 2 } },
      {},
    );
    expect(sd).toMatchObject({ to: 3, die: 6, conMod: 0, values: { level: 3 } });
    expect(() => planLevelUp({ templateId: 'coc7', values: {} }, {})).toThrow('levelUpUnsupported');
  });

  it('TP wachsen mit', () => {
    expect(withHp({ hpMax: 20, hp: 7 }, 6)).toEqual({ hpMax: 26, hp: 13 });
    expect(withHp({}, 6)).toEqual({ hpMax: 6, hp: 6 });
  });
});
