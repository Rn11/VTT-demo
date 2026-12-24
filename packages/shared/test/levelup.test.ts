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
    expect(expectedSlots('2014', parseClasses('Magier 5')).slice(0, 3)).toEqual([4, 3, 2]);
    expect(expectedSlots('2014', parseClasses('Paladin 1'))[0]).toBe(0);
    expect(expectedSlots('2014', parseClasses('Paladin 3'))[0]).toBe(3);
    // Mehrfachklasse: Kleriker 3 + Paladin 3 → Zauberstufe 4.
    expect(expectedSlots('2014', parseClasses('Kleriker 3 / Paladin 3')).slice(0, 2)).toEqual([
      4, 3,
    ]);
    expect(expectedSlots('2014', parseClasses('Hexenmeister 5')).slice(0, 3)).toEqual([0, 0, 2]);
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
    expect(classFeatures('2014', 'paladin', 3, 'de')).toEqual([
      'Göttliche Gesundheit',
      'Heiliger Eid wählen',
    ]);
    expect(classFeatures('2014', 'paladin', 7, 'en')).toEqual(['Sacred Oath feature']);
    expect(classFeatures('2014', 'rogue', 10, 'de')).toEqual(['Attributswerterhöhung']);
  });

  it('Unterklasse wählen: SRD-Merkmale, später erkannt, eigene als Platzhalter', () => {
    const pick = planLevelUp(dnd({ class: 'Paladin 2' }), {
      cls: 'paladin',
      sub: 'Eid der Hingabe',
    });
    expect(pick.subPick).toBe(true);
    expect(pick.values['class']).toBe('Paladin (Eid der Hingabe) 3');
    expect(pick.features).toEqual([
      'Göttliche Gesundheit',
      'Heiliger Eid: Eid der Hingabe',
      'Eidzauber',
      'Göttliche Macht: Geheiligte Waffe',
      'Göttliche Macht: Unheiliges vertreiben',
    ]);
    const later = planLevelUp(dnd({ class: 'Paladin (Hingabe) 6' }), { cls: 'paladin' });
    expect(later.subPick).toBe(false);
    expect(later.features).toEqual(['Aura der Hingabe']);
    const own = planLevelUp(dnd({ class: 'Paladin (Rache) 6' }), { cls: 'paladin', sub: 'X' });
    expect(own.features).toEqual(['Merkmal: Heiliger Eid']);
    expect(own.values['class']).toBe('Paladin (Rache) 7');
    // Vor der Unterklassenstufe gibt es nichts zu wählen.
    const early = planLevelUp(dnd({ class: 'Paladin 1' }), { cls: 'paladin', sub: 'Eid' });
    expect(early.subPick).toBe(false);
    expect(early.values['class']).toBe('Paladin 2');
  });

  it('Drakonische Blutlinie gibt +1 TP je Zaubererstufe', () => {
    expect(
      planLevelUp(dnd({ class: 'Zauberer (Drachenblut) 3' }), { cls: 'sorcerer' }).hpBonus,
    ).toBe(1);
    const late = planLevelUp(dnd({ class: 'Zauberer 3' }), {
      cls: 'sorcerer',
      sub: 'Drakonische Blutlinie',
    });
    expect(late.hpBonus).toBe(4);
    // Ähnlicher eigener Name zählt nicht als SRD-Unterklasse.
    const own = planLevelUp(dnd({ class: 'Zauberer (Drachenreiter) 5' }), { cls: 'sorcerer' });
    expect(own).toMatchObject({ hpBonus: 0, features: ['Merkmal: Zauberursprung'] });
  });

  it('Attributswerterhöhung: +2, abgeleitete Werte, KO rückwirkend', () => {
    const base = { class: 'Kämpfer 3', str: 15, con: 13, prof: 2, saveStr: 4, athletics: 4 };
    const plan = planLevelUp(dnd({ ...base, hpMax: 28, hp: 20, init: 1 }), {
      cls: 'fighter',
      asi: { plus: ['str', 'str'] },
    });
    expect(plan.asiPick).toBe(true);
    expect(plan.abilities).toEqual([{ key: 'str', from: 15, to: 17 }]);
    expect(plan.values).toMatchObject({ str: 17, saveStr: 5, athletics: 5 });
    expect(plan.values['init']).toBeUndefined();
    expect(plan.features).toEqual(['Attributswerterhöhung: ST +2']);

    const con = planLevelUp(dnd({ ...base, hpMax: 28, hp: 20 }), {
      cls: 'fighter',
      asi: { plus: ['con', 'dex'] },
    });
    expect(con).toMatchObject({ conMod: 2, hpRetro: 3, values: { con: 14, hpMax: 31, hp: 23 } });
  });

  it('Attributswerterhöhung: Zauber-SG, Obergrenze 20, Talent', () => {
    const wiz = planLevelUp(dnd({ class: 'Magier 3', int: 17, prof: 2, spellDc: 13 }), {
      cls: 'wizard',
      asi: { plus: ['int', 'wis'] },
    });
    expect(wiz.values).toMatchObject({ int: 18, wis: 11, spellDc: 14 });
    expect(() =>
      planLevelUp(dnd({ class: 'Magier 3', int: 19 }), {
        cls: 'wizard',
        asi: { plus: ['int', 'int'] },
      }),
    ).toThrow('levelUpAsiCap');
    const feat = planLevelUp(
      dnd({ class: 'Magier 3' }),
      { cls: 'wizard', asi: { feat: 'Wachsam' } },
      'de',
    );
    expect(feat.features).toEqual(['Talent: Wachsam']);
    expect(feat.values['features']).toBe('Magier 4: Talent: Wachsam');
    // Keine ASI-Stufe: Wahl wird ignoriert.
    const no = planLevelUp(dnd({ class: 'Magier 2', int: 16 }), {
      cls: 'wizard',
      asi: { plus: ['int', 'int'] },
    });
    expect(no.asiPick).toBe(false);
    expect(no.values['int']).toBeUndefined();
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
