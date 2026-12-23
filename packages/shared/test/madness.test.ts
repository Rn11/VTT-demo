import { describe, expect, it } from 'vitest';
import {
  BOUTS,
  COC_TRAITS,
  DG_DISORDERS,
  applySanity,
  bondNamed,
  bondsOf,
  canProject,
  missingChoice,
  packEffects,
  projectOntoBond,
  rollBout,
  rollTrait,
  shockOf,
  spendDowntime,
  unpackEffects,
  type Character,
} from '../src';

type Values = Character['values'];
const coc = (values: Values) => ({ templateId: 'coc7', values });
const agent = (values: Values = {}) => ({
  templateId: 'deltagreen',
  values: {
    san: 50,
    pow: 10,
    cha: 12,
    wp: 6,
    bp: 40,
    bonds: 'Anna: 12\nMax 8\nAltes Haus',
    ...values,
  },
});
const seq =
  (...dice: number[]) =>
  () =>
    dice.shift() ?? 1;

describe('Wahnsinn (Call of Cthulhu)', () => {
  it('Tabellen haben volle Würfelgrößen', () => {
    expect(Object.keys(BOUTS)).toHaveLength(10);
    expect(Object.keys(COC_TRAITS)).toHaveLength(20);
    expect(Object.keys(DG_DISORDERS)).toHaveLength(12);
  });

  it('ab 5 Punkten entscheidet die Intelligenzprobe, darunter nichts', () => {
    expect(shockOf(coc({}), 4, 56).shock).toBe('none');
    expect(shockOf(coc({}), 5, 55).shock).toBe('test');
    expect(shockOf(coc({}), 0, 60)).toEqual({ shock: 'none', values: {} });
  });

  it('ein Fünftel an einem Tag: unbestimmte Zeit, gerechnet vom Stand am Morgen', () => {
    const first = shockOf(coc({}), 6, 44);
    expect(first).toEqual({ shock: 'test', values: { sanDayLoss: 6, sanDayStart: 50 } });
    expect(shockOf(coc(first.values), 3, 41).shock).toBe('none');
    expect(shockOf(coc(first.values), 4, 40).shock).toBe('indefinite');
  });

  it('wer schon wahnsinnig ist, bekommt bei jedem Verlust einen Anfall; 0 ist dauerhaft', () => {
    expect(shockOf(coc({ madness: 'temporary' }), 1, 70).shock).toBe('bout');
    expect(shockOf(coc({ madness: 'indefinite' }), 30, 40).shock).toBe('bout');
    expect(shockOf(coc({ madness: 'temporary' }), 1, 0).shock).toBe('permanent');
  });

  it('Anfall „Neue Angst“ hinterlässt eine Angst, „Neuer Zwang“ einen Zwang', () => {
    expect(rollBout(coc({}), seq(1, 7))).toEqual({ key: 'blank', n: 7, trait: null });
    expect(rollBout(coc({}), seq(9, 3, 1))).toEqual({ key: 'fear', n: 3, trait: 'dark' });
    expect(rollBout(coc({}), seq(10, 3, 1))).toEqual({ key: 'urge', n: 3, trait: 'counting' });
  });

  it('Folgen kommen nicht doppelt', () => {
    expect(rollTrait(coc({ mindTraits: 'dark,water' }), seq(1))).toBe('narrow');
    const all = Object.keys(DG_DISORDERS).join(',');
    expect(rollTrait(agent({ mindTraits: all }), seq(1))).toBeNull();
  });
});

describe('Bindungen (Delta Green)', () => {
  const lose = (values: Values, loss: string) => {
    const c = agent(values);
    const { values: after, result } = applySanity(
      c,
      { success: loss, fail: loss },
      99,
      50,
      () => 1,
    );
    return { c: { ...c, values: after }, result };
  };

  it('liest Zeilen „Name: Wert“, andere zählen nicht', () => {
    expect(bondsOf(agent())).toEqual([
      { line: 0, name: 'Anna', value: 12 },
      { line: 1, name: 'Max', value: 8 },
    ]);
    expect(bondNamed(agent({ bonds: 'Anna: 0' }), 'Anna')).toBeNull();
  });

  it('Abwälzen senkt Verlust, Willenskraft und Bindung und nimmt den Bruchpunkt zurück', () => {
    const { c, result } = lose({ bp: 45 }, '6');
    expect(result).toMatchObject({ sanAfter: 44, notes: ['acute', 'breakingPoint'], bpBefore: 45 });
    expect(c.values['bp']).toBe(34);
    expect(canProject(c, result)).toBe(true);
    const done = projectOntoBond(c, result, bondNamed(c, 'Anna')!, seq(3));
    expect(done.values).toMatchObject({ san: 47, bp: 45, wp: 3 });
    expect(done.values['bonds']).toBe('Anna: 9\nMax 8\nAltes Haus');
    expect(done.sanity).toMatchObject({ loss: 3, sanAfter: 47, notes: [], bonded: 3 });
    expect(done.sanity.breakingPoint).toBeUndefined();
    expect(canProject({ ...c, values: done.values }, done.sanity)).toBe(false);
  });

  it('nie mehr als Verlust, Willenskraft oder Bindung hergeben', () => {
    const { c, result } = lose({ wp: 2 }, '3');
    expect(projectOntoBond(c, result, bondNamed(c, 'Max')!, seq(4)).values).toMatchObject({
      san: 49,
      wp: 0,
    });
  });

  it('Verlust größer als die Gesundheit: Abwälzen hebt sie nicht über den alten Stand', () => {
    const c = agent({ san: 1 });
    const { values, result } = applySanity(c, { success: '10', fail: '10' }, 99, 1, () => 1);
    const lost = { ...c, values };
    const done = projectOntoBond(lost, result, bondNamed(lost, 'Anna')!, seq(4));
    expect(done.sanity).toMatchObject({ loss: 6, sanAfter: 0, notes: ['insane'] });
  });

  it('nicht mehr, wenn inzwischen ein anderer Bruchpunkt gilt', () => {
    const { c, result } = lose({}, '3');
    expect(canProject({ ...c, values: { ...c.values, bp: 20 } }, result)).toBe(false);
  });

  it('nicht mehr, wenn sich die Gesundheit seither geändert hat', () => {
    const { c, result } = lose({}, '3');
    expect(canProject({ ...c, values: { ...c.values, san: 46 } }, result)).toBe(false);
  });
});

describe('Zwischen den Einsätzen (Delta Green)', () => {
  const spend = (values: Values, choice: object, ...dice: number[]) => {
    const c = agent(values);
    const bond = bondNamed(c, 'Max') ?? undefined;
    return spendDowntime(c, { pursuit: 'duty', bond, ...choice }, seq(...dice));
  };

  it('Bindung pflegen: höchstens bis Charisma, Willenskraft kehrt zurück', () => {
    const r = spend({}, {}, 30, 6);
    expect(r.effects).toEqual({ bond: 4 });
    expect(r.values).toMatchObject({ wp: 10, downtime: false });
    expect(r.values['bonds']).toContain('Max 12');
    expect(spend({}, {}, 99, 2).effects).toEqual({ san: -1, bond: -2 });
  });

  it('neue Bindung mit halbem Charisma', () => {
    const r = spend({}, { pursuit: 'newBond', name: 'Eva' }, 20, 2);
    expect(r).toMatchObject({ target: 60, effects: { bond: -2, newBond: 6 } });
    expect(r.values['bonds']).toBe('Anna: 12\nMax 6\nAltes Haus\nEva: 6');
  });

  it('Therapie: kritisch lässt die jüngste Störung abklingen', () => {
    const r = spend({ mindTraits: 'insomnia,panic' }, { pursuit: 'therapy' }, 33);
    expect(r.values).toMatchObject({ san: 50, mindTraits: 'insomnia' });
    expect(spend({ san: 40 }, { pursuit: 'therapy' }, 20, 3).effects).toEqual({ san: 3, bond: -1 });
  });

  it('Üben: Fehlschlag steigert, Werte um 1', () => {
    expect(
      spend({ occult: 20 }, { pursuit: 'training', field: 'occult' }, 70, 8).values['occult'],
    ).toBe(28);
    expect(
      spend({ occult: 20 }, { pursuit: 'training', field: 'occult' }, 10).values['occult'],
    ).toBe(20);
    expect(spend({ str: 10 }, { pursuit: 'training', field: 'str' }, 70).values['str']).toBe(11);
  });

  it('Gesundheit nie über Willenskraft × 5', () => {
    expect(spend({ san: 49 }, { pursuit: 'nature' }, 22).values['san']).toBe(50);
  });

  it('verlangt vollständige Angaben', () => {
    expect(missingChoice(agent(), { pursuit: 'nature' })).toBe(true);
    expect(missingChoice(agent({ bonds: '' }), { pursuit: 'nature' })).toBe(false);
    expect(missingChoice(agent({ bonds: '' }), { pursuit: 'duty' })).toBe(true);
    const max = bondNamed(agent(), 'Max')!;
    expect(missingChoice(agent(), { pursuit: 'newBond', bond: max, name: 'Anna' })).toBe(true);
    expect(missingChoice(agent({ bonds: '' }), { pursuit: 'training', field: 'san' })).toBe(true);
  });

  it('Folgen lassen sich packen und lesen', () => {
    expect(unpackEffects(packEffects({ san: -2, cured: 1 }))).toEqual([
      { key: 'san', n: -2 },
      { key: 'cured', n: 1 },
    ]);
    expect(unpackEffects('')).toEqual([]);
  });
});
