import { describe, expect, it } from 'vitest';
import {
  COC_OCCUPATIONS,
  COC_OCCUPATION_KEYS,
  COC_SKILLS,
  COC_SKILL_CAP,
  COC_STATS,
  DG_PROFESSIONS,
  DG_PROFESSION_KEYS,
  DG_SKILLS,
  DG_STATS,
  ageLossTotal,
  buildInvestigator,
  cocAgeValid,
  cocDamageBonus,
  cocMove,
  cocSkillBase,
  cocWorkPoints,
  cocWorkValid,
  dgSkillValue,
  getTemplate,
  invChoiceSchema,
  parseDice,
  parseSkillLines,
  rollInvLuck,
  spreadPoints,
  statsValid,
  suggestAgeLoss,
  sumPoints,
  type CocChoice,
  type CocSkill,
  type DgChoice,
  type DgSkill,
} from '../src';

const coc: CocChoice = {
  system: 'coc7',
  method: 'standard',
  scores: { str: 50, con: 60, dex: 70, app: 50, pow: 60, siz: 50, int: 80, edu: 40 },
  age: 30,
  occupation: 'detective',
  work: { credit: 10, spot: 50, handgun: 40, drive: 20, persuade: 40 },
  hobby: { spot: 0, dodge: 20, art: 40 },
};
const dg: DgChoice = {
  system: 'deltagreen',
  method: 'standard',
  scores: { str: 13, con: 12, dex: 11, int: 13, pow: 12, cha: 11 },
  age: 40,
  profession: 'agent',
  picks: [],
  bonus: ['firearms', 'firearms', 'search', 'swim', 'swim', 'dodge', 'occult', 'medicine'],
  bonds: ['Schwester Mia', 'Partner Cole'],
};
const code = (c: CocChoice | DgChoice) => {
  try {
    buildInvestigator(c, 50);
    return null;
  } catch (e) {
    return (e as { code: string }).code;
  }
};
const bogen = (id: string) =>
  getTemplate(id)
    .sections.flatMap((s) => s.fields)
    .filter((f) => f.under)
    .map((f) => [f.key, f.label]);

describe('Daten', () => {
  it('Fertigkeiten mit Bogenfeld heißen wie auf dem Bogen', () => {
    for (const [id, skills] of [
      ['coc7', COC_SKILLS],
      ['deltagreen', DG_SKILLS],
    ] as const) {
      const labels = Object.fromEntries(bogen(id));
      for (const [k, s] of Object.entries(skills))
        expect(labels[k]).toBe('field' in s ? s.name[0] : undefined);
    }
  });

  it('jeder Beruf hat acht Berufsfertigkeiten; Delta-Green-Pakete sind ähnlich stark', () => {
    for (const k of COC_OCCUPATION_KEYS) {
      const occ = COC_OCCUPATIONS[k];
      expect(new Set(occ.skills).size + occ.free).toBe(8);
    }
    for (const k of DG_PROFESSION_KEYS.filter((x) => x !== 'custom')) {
      const gain = Object.entries(DG_PROFESSIONS[k].skills).reduce(
        (s, [key, v]) => s + v - DG_SKILLS[key as DgSkill].base,
        0,
      );
      expect(gain, k).toBeGreaterThanOrEqual(300);
      expect(gain, k).toBeLessThanOrEqual(330);
    }
  });
});

describe('Werte', () => {
  it('Wurf: fünfmal 3W6 × 5, dreimal (2W6 + 6) × 5', () => {
    expect(parseDice(COC_STATS.rollExpression)).toHaveLength(8);
    expect(COC_STATS.fromRoll([10, 3, 18, 10, 10, 2, 12, 7])).toEqual([
      50, 15, 90, 50, 50, 40, 90, 65,
    ]);
  });

  it('Wertesätze und Punkte ergeben das Budget, sonst ungültig', () => {
    for (const r of [COC_STATS, DG_STATS])
      for (const a of r.arrays) expect(a.reduce((x, y) => x + y, 0)).toBe(r.budget);
    expect(statsValid(COC_STATS, 'points', coc.scores)).toBe(true);
    expect(statsValid(COC_STATS, 'points', { ...coc.scores, str: 55 })).toBe(false);
    expect(statsValid(COC_STATS, 'points', { ...coc.scores, str: 51, con: 59 })).toBe(false);
    expect(statsValid(DG_STATS, 'standard', { ...dg.scores, str: 18 })).toBe(false);
  });

  it('Schadensbonus und Bewegung', () => {
    expect([64, 84, 124, 164, 165].map((n) => cocDamageBonus({ str: n - 40, siz: 40 }))).toEqual([
      '-2',
      '-1',
      '',
      '+1d4',
      '+1d6',
    ]);
    expect(cocMove({ str: 40, dex: 40, siz: 60 }, 30)).toBe(7);
    expect(cocMove({ str: 70, dex: 70, siz: 60 }, 39)).toBe(9);
    expect(cocMove({ str: 70, dex: 60, siz: 60 }, 45)).toBe(7);
  });
});

describe('Call of Cthulhu', () => {
  it('baut den Bogen mit abgeleiteten Werten, Fertigkeiten und Ausrüstung', () => {
    expect(cocWorkPoints('detective', coc.scores)).toBe(220);
    const { values, items } = buildInvestigator(coc, 55);
    expect(values).toMatchObject({
      occupation: 'Privatdetektiv',
      hp: 11,
      mp: 12,
      san: 60,
      luck: 55,
      mov: 8,
      spot: 75,
      handgun: 60,
      dodge: 55,
      persuade: 50,
      listen: 20,
    });
    expect(parseSkillLines(values['otherSkills'])).toMatchObject([
      { name: 'Finanzkraft', value: 10 },
      { name: 'Muttersprache', value: 40 },
      { name: 'Kunst und Handwerk', value: 45 },
      { name: 'Autofahren', value: 40 },
    ]);
    expect(items.map((i) => i.name)).toContain('Revolver (.38)');
    for (const i of items) if (i.roll) expect(() => parseDice(i.roll)).not.toThrow();
  });

  it('lehnt zu viele Punkte, falsche Finanzkraft, Übergrenze und zu viele freie Fertigkeiten ab', () => {
    expect(code(coc)).toBeNull();
    expect(code({ ...coc, work: { ...coc.work, stealth: 100 } })).toBe('chargenPoints');
    expect(code({ ...coc, work: { ...coc.work, credit: 5 } })).toBe('chargenPoints');
    expect(code({ ...coc, work: { ...coc.work, spot: 55 } })).toBe('chargenPoints');
    expect(code({ ...coc, work: { ...coc.work, swim: 5 } })).toBe('chargenPoints');
    expect(code({ ...coc, hobby: { spot: 5 } })).toBe('chargenPoints');
    expect(code({ ...coc, hobby: { credit: 5 } })).toBe('chargenPoints');
    expect(code({ ...coc, hobby: { art: 60, swim: 50, climb: 55 } })).toBe('chargenPoints');
    expect(code({ ...coc, scores: { ...coc.scores, str: 90 } })).toBe('chargenScores');
  });

  it('gleichmäßig verteilen bleibt für jeden Beruf gültig', () => {
    const edu = { ...coc.scores, edu: 80, int: 40 };
    for (const occupation of COC_OCCUPATION_KEYS) {
      const occ = COC_OCCUPATIONS[occupation];
      const keys: readonly CocSkill[] = occ.skills.length ? occ.skills : ['spot', 'listen'];
      const credit = occ.credit[0];
      const work = {
        credit,
        ...spreadPoints(cocWorkPoints(occupation, edu) - credit, keys, (k) => cocSkillBase(k, edu)),
      };
      expect(cocWorkValid({ occupation, scores: edu, work }), occupation).toBe(true);
      expect(sumPoints(work)).toBeGreaterThan(credit);
      for (const k of keys)
        if (work[k])
          expect(cocSkillBase(k, edu) + (work[k] ?? 0)).toBeLessThanOrEqual(COC_SKILL_CAP);
    }
  });
});

describe('Altersfolgen (Call of Cthulhu)', () => {
  const aged = (patch: Partial<CocChoice>) => ({ ...coc, ...patch });

  it('Abzug muss genau verteilt sein und nur auf erlaubte Werte', () => {
    expect(code(aged({ age: 45 }))).toBe('chargenAge');
    expect(code(aged({ age: 45, ageLoss: { str: 5 } }))).toBeNull();
    expect(code(aged({ age: 45, ageLoss: { siz: 5 } }))).toBe('chargenAge');
    expect(code(aged({ age: 30, ageLoss: { str: 5 } }))).toBe('chargenAge');
    expect(code(aged({ age: 55, ageLoss: { str: 10 }, eduRoll: [50, 5] }))).toBe('chargenAge');
  });

  it('senkt Körper und Erscheinung, Bildungswürfe zählen nacheinander', () => {
    const { values } = buildInvestigator(
      aged({ age: 45, ageLoss: { dex: 5 }, eduRoll: [41, 10, 50, 9] }),
      50,
    );
    // 41 > 40 gibt 10; 50 liegt dann nicht mehr über 50.
    expect(values).toMatchObject({ dex: 65, app: 45, edu: 50, siz: 50, dodge: 52 });
    expect(values['otherSkills']).toContain('Muttersprache 50 %');
  });

  it('Punkte rechnen mit der Bildung nach dem Alter', () => {
    const work = { ...coc.work, stealth: 55 };
    expect(code(aged({ work }))).toBeNull();
    expect(code(aged({ work, age: 18, ageLoss: { str: 5 } }))).toBe('chargenPoints');
  });

  it('reichen die Werte nicht, sinkt keiner unter 5; der Vorschlag passt immer', () => {
    const weak = { ...coc.scores, str: 15, con: 15, dex: 15 };
    expect(ageLossTotal(weak, 85)).toBe(30);
    for (const scores of [weak, coc.scores])
      for (const age of [15, 19, 20, 40, 59, 65, 79, 89])
        expect(cocAgeValid({ scores, age, ageLoss: suggestAgeLoss(scores, age) })).toBe(true);
  });

  it('bis 19 Jahre zählt der bessere Glückswurf', () => {
    const dice =
      (...n: number[]) =>
      () =>
        n.shift()!;
    expect(rollInvLuck('coc7', 18, dice(1, 1, 1, 6, 6, 6))).toBe(90);
    expect(rollInvLuck('coc7', 30, dice(1, 1, 1, 6, 6, 6))).toBe(15);
    expect(rollInvLuck('deltagreen', 18, dice())).toBeNull();
  });
});

describe('Delta Green', () => {
  it('baut den Bogen: Beruf, Boni bis 80, Bindungen mit Charisma', () => {
    const { values, items } = buildInvestigator(dg, null, 'en');
    expect(values).toMatchObject({
      profession: 'Federal investigator',
      hp: 13,
      wp: 12,
      san: 60,
      bp: 48,
      firearms: 80,
      search: 70,
      dodge: 50,
      melee: 30,
      bonds: 'Schwester Mia: 11\nPartner Cole: 11',
    });
    expect(values).not.toHaveProperty('luck');
    expect(values['otherSkills']).toContain('Swim 60 %');
    expect(items.find((i) => i.name === 'Punch')?.roll).toBe('1d4-1+1');
  });

  it('eigener Beruf braucht acht verschiedene Fertigkeiten; Boni und Bindungen begrenzt', () => {
    const picks: DgSkill[] = ['art', 'craft', 'law', 'occult', 'pilot', 'drive', 'swim', 'search'];
    const own: DgChoice = { ...dg, profession: 'custom', professionName: 'Imker', picks };
    expect(code(own)).toBeNull();
    expect(dgSkillValue('art', { ...own, bonus: ['art'] })).toBe(60);
    expect(code({ ...own, picks: picks.slice(1) })).toBe('chargenPoints');
    expect(code({ ...own, picks: ['art', ...picks.slice(0, 7)] })).toBe('chargenPoints');
    expect(code({ ...dg, picks })).toBe('chargenPoints');
    expect(code({ ...dg, bonus: dg.bonus.slice(1) })).toBe('chargenPoints');
    expect(code({ ...dg, bonds: ['a', 'b', 'c', 'd'] })).toBe('chargenPoints');
  });
});

it('Schema weist fremde Fertigkeiten und negative Punkte ab', () => {
  expect(invChoiceSchema.safeParse(coc).success).toBe(true);
  expect(invChoiceSchema.safeParse({ ...coc, work: { spot: -5 } }).success).toBe(false);
  expect(invChoiceSchema.safeParse({ ...coc, work: { quatsch: 5 } }).success).toBe(false);
  expect(invChoiceSchema.safeParse({ ...dg, bonds: ['a\nb'] }).success).toBe(false);
});

it('Zeilen aus „Weitere Fertigkeiten“', () => {
  expect(
    parseSkillLines('Reiten: 40%\nGeige  5 %\nnur Text\nBiss 50 %, 1W6\nZu viel 1000 %'),
  ).toEqual([
    { key: 'line:Reiten', name: 'Reiten', value: 40, ticked: false },
    { key: 'line:Geige', name: 'Geige', value: 5, ticked: false },
  ]);
  expect(parseSkillLines(undefined)).toEqual([]);
});
