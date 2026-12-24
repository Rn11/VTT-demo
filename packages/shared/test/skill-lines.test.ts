import { describe, expect, it } from 'vitest';
import {
  checkRoll,
  earnsTick,
  improve,
  isImprovable,
  packImprovements,
  parseSkillLines,
  percentOptions,
  rollDice,
  unpackImprovements,
  updateSkillLine,
  type Character,
} from '../src';

const sheet = (otherSkills: string, templateId = 'coc7', more: Character['values'] = {}) => ({
  templateId,
  values: { otherSkills, ...more },
  items: [],
});
const dice =
  (...n: number[]) =>
  () =>
    n.shift()!;

describe('Zeilen lesen und ändern', () => {
  it('Haken am Ende, gleiche Namen bekommen eigene Schlüssel', () => {
    expect(parseSkillLines('Reiten 40 % ✓\nFremdsprache 20 %\nFremdsprache: 50%')).toEqual([
      { key: 'line:Reiten', name: 'Reiten', value: 40, ticked: true },
      { key: 'line:Fremdsprache', name: 'Fremdsprache', value: 20, ticked: false },
      { key: 'line:Fremdsprache#2', name: 'Fremdsprache', value: 50, ticked: false },
    ]);
  });

  it('ändert nur die gemeinte Zeile und lässt den Rest stehen', () => {
    const text = 'Notiz $&\nTanzen:  5%\n\nTanzen 30 %';
    expect(updateSkillLine(text, 'line:Tanzen#2', { ticked: true })).toBe(`${text} ✓`);
    expect(updateSkillLine(text, 'line:Tanzen', { value: 12 })).toBe(
      'Notiz $&\nTanzen:  12%\n\nTanzen 30 %',
    );
    expect(updateSkillLine(text, 'line:Weg', { value: 1 })).toBe(text);
    expect(updateSkillLine('A 5 % ✓', 'line:A', { ticked: false })).toBe('A 5 %');
  });
});

describe('Würfe', () => {
  it('Wert kommt aus der Zeile; Bonuswürfel nur bei Call of Cthulhu', () => {
    expect(checkRoll('2014', sheet('Reiten 40 %'), 'line:Reiten', 'normal', 1)).toEqual({
      expression: 'd100b1',
      target: 40,
    });
    expect(
      checkRoll('2014', sheet('Reiten 40 %', 'deltagreen'), 'line:Reiten', 'normal', 1)?.expression,
    ).toBe('d100');
    expect(checkRoll('2014', sheet('Reiten 40 %'), 'line:Tanzen')).toBeNull();
    expect(checkRoll('2014', sheet('Reiten 40 %', 'dnd5e'), 'line:Reiten')).toBeNull();
  });

  it('Finanzkraft und Mythos bekommen keinen Haken', () => {
    const roll = rollDice('d100', dice(10));
    expect(earnsTick('coc7', 'line:Reiten', roll, 40)).toBe(true);
    for (const name of ['Finanzkraft', 'Credit rating', 'Cthulhu-Mythos', 'Cthulhu Mythos'])
      expect(isImprovable('coc7', `line:${name}`), name).toBe(false);
    expect(isImprovable('deltagreen', 'line:Unnatürliches')).toBe(false);
    expect(isImprovable('dnd5e', 'line:Reiten')).toBe(false);
  });

  it('Forcieren und Glück wie feste Fertigkeiten, Kampf nicht forcierbar', () => {
    const c = sheet('', 'coc7', { luck: 30 });
    const at = (field: string) =>
      percentOptions(c, { ...rollDice('d100', dice(60)), percent: { field } }, 40);
    expect(at('line:Reiten')).toEqual({ push: true, luck: [{ level: 'regular', cost: 20 }] });
    expect(at('line:Schusswaffen (Gewehr)').push).toBe(false);
  });
});

describe('Steigerung', () => {
  it('steigert Zeilen mit Haken und löscht ihn; über 90 kommt Stabilität zurück', () => {
    const c = sheet('Reiten 88 % ✓\nTanzen 30 %\nGeige 50 % ✓', 'coc7', { san: 50 });
    const r = improve(c, dice(95, 5, 20, 3, 4))!;
    expect(r.values).toMatchObject({
      otherSkills: 'Reiten 93 %\nTanzen 30 %\nGeige 50 %',
      san: 57,
    });
    expect(r.values).not.toHaveProperty('line:Reiten');
    expect(r.values).not.toHaveProperty('tick_line:Reiten');
  });

  it('Delta Green: 1W4 je Haken', () => {
    expect(improve(sheet('Taktik 20 % ✓', 'deltagreen'), dice(3))!.values['otherSkills']).toBe(
      'Taktik 23 %',
    );
  });

  it('Namen mit Trennzeichen überstehen das Protokoll', () => {
    const list = [{ field: 'line:Kunst: 100%; Öl#2', from: 5, to: 9 }];
    expect(unpackImprovements('coc7', packImprovements(list))).toEqual([
      { ...list[0], label: 'Kunst: 100%; Öl' },
    ]);
  });
});
