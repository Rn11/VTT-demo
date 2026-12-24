import { describe, expect, it } from 'vitest';
import {
  SRD_ENTRIES,
  characterQuickRolls,
  concentrationDc,
  entryConcentration,
  entryToSheetItem,
  mentionsConcentration,
} from '../src';

const srd = (nameEn: string) => SRD_ENTRIES.find((e) => e.nameEn === nameEn)!;

describe('Konzentration', () => {
  it('SG = max(10, halber Schaden abgerundet)', () => {
    expect(concentrationDc('2014', 0)).toBe(10);
    expect(concentrationDc('2014', 21)).toBe(10);
    expect(concentrationDc('2014', 23)).toBe(11);
    expect(concentrationDc('2014', 60)).toBe(30);
  });

  it('erkennt Konzentration in deutscher und englischer Kurzinfo', () => {
    expect(mentionsConcentration('18 m, Konzentration')).toBe(true);
    expect(mentionsConcentration('60 ft, concentration')).toBe(true);
    expect(mentionsConcentration('Bonusaktion, 18 m')).toBe(false);
  });

  it('SRD-Zauber sind geflaggt (Person festhalten ja, Feuerball nein)', () => {
    expect(srd('Hold Person').concentration).toBe(true);
    expect(srd('Bless').concentration).toBe(true);
    expect(srd('Fireball').concentration).toBeUndefined();
    expect(srd('Spiritual Weapon').concentration).toBeUndefined();
  });

  it('eigene Einträge: Flag oder Kurzinfo; nur Zauber', () => {
    expect(entryConcentration({ kind: 'spell', meta: 'Grad 2, Konzentration' })).toBe(true);
    expect(entryConcentration({ kind: 'spell', meta: 'Konzentration', concentration: false })).toBe(
      false,
    );
    expect(entryConcentration({ kind: 'item', meta: 'Konzentration' })).toBe(false);
  });

  it('Bogenzeile und Schnellwurf tragen das Flag weiter', () => {
    const bless = entryToSheetItem(srd('Bless'));
    expect(bless.concentration).toBe(true);
    const fire = entryToSheetItem(srd('Fireball'));
    expect(fire.concentration).toBeUndefined();
    const rolls = characterQuickRolls({
      templateId: 'dnd5e',
      values: { slot1: 1, slotMax1: 1, slot3: 1, slotMax3: 1 },
      items: [bless, fire],
      quickRolls: [],
    });
    expect(rolls.find((q) => q.label === bless.name)?.concentration).toBe(true);
    expect(rolls.find((q) => q.label === fire.name)?.concentration).toBeUndefined();
  });
});
