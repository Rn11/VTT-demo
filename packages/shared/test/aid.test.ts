import { describe, expect, it } from 'vitest';
import {
  adaptAfter,
  adaptMarks,
  aidChoices,
  aidHeals,
  aidProblem,
  applySanity,
  carePlaces,
  careResult,
  hurtBonds,
  mayCheckReality,
  needsAid,
  type Character,
} from '../src';

const sheet = (templateId: string, values: Character['values'] = {}, more = {}) =>
  ({ id: 'x', templateId, values, items: [], conditions: [], ...more }) as unknown as Character;
const always = (n: number) => () => n;

describe('Erste Hilfe: was geht', () => {
  it('Call of Cthulhu: Sterbende brauchen zuerst Erste Hilfe', () => {
    const helper = sheet('coc7');
    const dying = sheet('coc7', { hp: 0, hpMax: 10, dying: true }, { conditions: ['unconscious'] });
    expect(aidChoices(helper, dying)).toEqual(['firstAid']);
    expect(aidProblem(helper, dying, 'medicine')).toBe('aidFirst');
    expect(needsAid(dying)).toBe(true);
  });

  it('dieselbe Wunde nur einmal, eine neue wieder', () => {
    const helper = sheet('coc7');
    const hurt = (hp: number) => sheet('coc7', { hp, hpMax: 10, aidAt: 6 });
    expect(aidProblem(helper, hurt(6), 'firstAid')).toBe('aidDone');
    expect(aidProblem(helper, hurt(5), 'firstAid')).toBeNull();
    expect(aidProblem(helper, hurt(6), 'medicine')).toBeNull();
    expect(aidProblem(helper, hurt(10), 'firstAid')).toBe('aidNone');
  });

  it('Bewusstlose helfen nicht, Tote brauchen nichts, Systeme mischen sich nicht', () => {
    const hurt = sheet('coc7', { hp: 3, hpMax: 10 });
    const out = sheet('coc7', {}, { conditions: ['unconscious'] });
    expect(aidProblem(out, hurt, 'firstAid')).toBe('aidUnable');
    expect(aidProblem(sheet('deltagreen'), hurt, 'firstAid')).toBe('aidNone');
    expect(aidProblem(sheet('coc7'), { ...hurt, conditions: ['dead'] }, 'firstAid')).toBe(
      'aidNone',
    );
    const fallen = sheet('deltagreen', { hp: 0, hpMax: 9 });
    expect(aidChoices(sheet('deltagreen'), { ...fallen, conditions: ['dead'] })).toEqual([]);
    expect(aidChoices(sheet('deltagreen'), fallen)).toEqual(['firstAid']);
  });

  it('D&D 5e: Heilerausrüstung nur mit Anwendungen', () => {
    const dying = sheet('dnd5e', { hp: 0, deathFail: 1, deathSuccess: 0 });
    const kit = (uses: number) => ({
      items: [{ kind: 'item', name: 'Heilerausrüstung', qty: 1, note: '', roll: '', uses }],
    });
    expect(aidChoices(sheet('dnd5e'), dying)).toEqual(['stabilize']);
    expect(aidChoices(sheet('dnd5e', {}, kit(2)), dying)).toEqual(['stabilize', 'kit']);
    expect(aidProblem(sheet('dnd5e', {}, kit(0)), dying, 'kit')).toBe('aidNoKit');
    expect(needsAid(sheet('dnd5e', { hp: 0, deathFail: 0, deathSuccess: 3 }))).toBe(false);
  });
});

it('Heilung je System', () => {
  expect(aidHeals('coc7', 'firstAid', 30, 50, always(3))).toBe(1);
  expect(aidHeals('coc7', 'medicine', 30, 50, always(3))).toBe(3);
  expect(aidHeals('coc7', 'medicine', 60, 50, always(3))).toBe(0);
  expect(aidHeals('deltagreen', 'firstAid', 30, 50, always(3))).toBe(3);
  expect(aidHeals('deltagreen', 'firstAid', 33, 50, always(3))).toBe(6);
  expect(aidHeals('deltagreen', 'firstAid', 60, 50, always(3))).toBe(0);
  expect(aidHeals('deltagreen', 'medicine', 66, 50, always(3))).toBe(-3);
});

describe('Behandlung (Call of Cthulhu)', () => {
  it('Pflege nur bei Wahnsinn auf unbestimmte Zeit', () => {
    expect(carePlaces(sheet('coc7'))).toEqual(['analysis']);
    expect(carePlaces(sheet('coc7', { madness: 'indefinite' }))).toHaveLength(3);
    expect(carePlaces(sheet('coc7', { madness: 'permanent' }))).toEqual([]);
    expect(carePlaces(sheet('deltagreen'))).toEqual([]);
  });

  it('Fortschritt, Stillstand, Rückfall', () => {
    expect(careResult(40, 50, 50, always(2))).toEqual({ san: 42, progress: true });
    expect(careResult(40, 51, 50, always(2))).toEqual({ san: 40, progress: false });
    expect(careResult(4, 96, 99, always(6))).toEqual({ san: 0, progress: false });
  });

  it('Realitätsprüfung nicht im Anfall und nicht doppelt', () => {
    const mad = { madness: 'temporary', san: 40 };
    expect(mayCheckReality(sheet('coc7', mad))).toBe(true);
    expect(mayCheckReality(sheet('coc7', { ...mad, lucid: true }))).toBe(false);
    expect(mayCheckReality(sheet('coc7', { ...mad, bout: 'flight', boutRounds: 2 }))).toBe(false);
    expect(mayCheckReality(sheet('coc7', { san: 40 }))).toBe(false);
  });
});

describe('Gewöhnung (Delta Green)', () => {
  const loss = { loss: 2, notes: [] };

  it('dritter Haken stumpft ab: Gewalt kostet Charisma und Bindungen', () => {
    const c = sheet('deltagreen', { cha: 12, bonds: 'Anna: 10\nNotiz\nBen: 3', adaptViolence: 2 });
    expect(adaptAfter(c, 'violence', loss, always(4))).toEqual({
      cost: 4,
      values: { adaptViolence: 3, cha: 8, bonds: 'Anna: 6\nNotiz\nBen: 0' },
    });
  });

  it('Hilflosigkeit kostet Willenskraft, nie bis 0', () => {
    const c = sheet('deltagreen', { pow: 4, adaptHelpless: 2 });
    expect(adaptAfter(c, 'helplessness', loss, always(6))?.values).toEqual({
      adaptHelpless: 3,
      pow: 1,
    });
  });

  it('Kurzschluss oder Bruchpunkt löscht die Haken, ohne Verlust geschieht nichts', () => {
    const c = sheet('deltagreen', { adaptViolence: 2 });
    expect(adaptAfter(c, 'violence', { loss: 5, notes: ['acute'] }, always(1))?.values).toEqual({
      adaptViolence: 0,
    });
    expect(adaptAfter(c, 'violence', { loss: 0, notes: [] }, always(1))).toBeNull();
    expect(adaptMarks(sheet('coc7', { adaptViolence: 2 }), 'violence')).toBe(0);
  });

  it('Abgestumpfte bestehen immer', () => {
    const c = sheet('deltagreen', { san: 30, pow: 10, bp: 20 });
    const { result } = applySanity(c, { success: '1', fail: '6' }, 95, 30, always(6), true);
    expect(result).toMatchObject({ loss: 1, sanAfter: 29, adapted: true });
  });

  it('ohne Bindungen bleibt das Feld unberührt', () => {
    expect(hurtBonds(sheet('deltagreen'), 3)).toEqual({});
  });
});
