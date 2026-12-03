import { describe, expect, it } from 'vitest';
import {
  SRD_ENTRIES,
  entryToSheetItem,
  monsterQuickRolls,
  parseRider,
  parseSave,
  parseSaveEffect,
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
    expect(parseSave('WE-Rettungswurf oder gelähmt.')).toEqual({
      ability: 'wis',
      half: false,
      condition: 'paralyzed',
    });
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

  it('liest Zustand, Dauer und Wiederholung am Zugende', () => {
    expect(
      parseSaveEffect('WE-Rettungswurf oder 1 Minute gelähmt; Wiederholung am Zugende.'),
    ).toEqual({ condition: 'paralyzed', rounds: 10, repeat: true });
    expect(
      parseSaveEffect(
        'Con save or blinded for 1 minute; repeats the save at the end of each turn.',
      ),
    ).toEqual({ condition: 'blinded', rounds: 10, repeat: true });
    expect(parseSaveEffect('KO-Probe oder 1 Runde betäubt.')).toEqual({
      condition: 'stunned',
      rounds: 1,
    });
    expect(parseSaveEffect('ST-Rettungswurf SG 11 oder liegend.')).toEqual({ condition: 'prone' });
    // Früheste Fundstelle gewinnt; „Blindsicht“ ist kein Zustand.
    expect(parseSaveEffect('Blindsicht 3 m. GE-Rettungswurf oder festgesetzt.')).toEqual({
      condition: 'restrained',
    });
    expect(parseSaveEffect('GE-Rettungswurf, 8W6 Feuer (halb bei Erfolg).')).toEqual({});
  });

  it('zeichnet SRD-Zauber und Monsteraktionen mit Zustand aus', () => {
    expect(entryToSheetItem(entry('srd-s-hold-person')).save).toEqual({
      ability: 'wis',
      half: false,
      condition: 'paralyzed',
      rounds: 10,
      repeat: true,
    });
    expect(entryToSheetItem(entry('srd-s-entangle')).save).toMatchObject({
      condition: 'restrained',
      rounds: 10,
    });
    expect(entryToSheetItem(entry('srd-s-entangle')).save?.repeat).toBeUndefined();
    expect(entryToSheetItem(entry('srd-s-blindness-deafness')).save).toMatchObject({
      ability: 'con',
      condition: 'blinded',
      repeat: true,
    });
    expect(entryToSheetItem(entry('srd-s-hypnotic-pattern')).save?.condition).toBe('charmed');
    expect(entryToSheetItem(entry('srd-s-hold-monster')).save?.condition).toBe('paralyzed');
  });
});

describe('Angriffs-Zusatzwirkung', () => {
  it('liest Zustand, Dauer, Wiederholung und Zusatzschaden aus Angriffstexten', () => {
    expect(
      parseRider(
        'Nahkampf, 1,5 m. 7 (2W4+2) Hieb. Ziel: KO-Rettungswurf SG 10 oder 1 Minute gelähmt (Wiederholung am Zugende).',
      ),
    ).toEqual({
      ability: 'con',
      dc: 10,
      half: false,
      condition: 'paralyzed',
      rounds: 10,
      repeat: true,
    });
    expect(
      parseRider('Melee, 5 ft. 7 (2d4+2) piercing. Target: DC 11 Str save or knocked prone.'),
    ).toEqual({ ability: 'str', dc: 11, half: false, condition: 'prone' });
    expect(
      parseRider(
        'Nahkampf, 1,5 m. 7 (1W8+3) Stich; KO-Rettungswurf SG 11, sonst 9 (2W8) Gift (halb bei Erfolg).',
      ),
    ).toEqual({ ability: 'con', dc: 11, half: true, damage: '2d8', damageType: 'poison' });
    // Ohne Zustand und ohne Zusatzschaden bzw. ohne SG: keine Zusatzwirkung.
    expect(
      parseRider(
        'Nahkampf. 5 (1W6+2) nekrotisch; KO-Rettungswurf SG 13, sonst sinkt das TP-Maximum.',
      ),
    ).toBeNull();
    expect(parseRider('KO-Rettungswurf oder gelähmt.')).toBeNull();
  });

  it('zeichnet Ghul, Wolf und Riesenspinne im Kompendium aus', () => {
    const rider = (id: string) =>
      monsterQuickRolls(entry(`srd-m-${id}`).monster!).find((q) => q.onHit)?.onHit;
    expect(rider('ghoul')).toMatchObject({ condition: 'paralyzed', dc: 10, repeat: true });
    expect(rider('wolf')).toMatchObject({ condition: 'prone', ability: 'str' });
    expect(rider('giant-spider')).toMatchObject({ damage: '2d8', half: true });
    expect(monsterQuickRolls(entry('srd-m-goblin').monster!).some((q) => q.onHit)).toBe(false);
  });
});
