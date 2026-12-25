import { describe, expect, it } from 'vitest';
import {
  DND_CLASS_KEYS,
  buildCharacter,
  buildCharacter2024,
  characterLevel,
  classSkillCount,
  classSkillOptions,
  classSpellOptions,
  classSkills2024,
  finalScores,
  raiseCharacter,
  spellCounts,
  spellCounts2024,
  spellKeyOf,
  spellOptions2024,
  srdBook,
  type DndClassKey,
} from '@vtt/shared';
import {
  baseScores,
  fixedSkills,
  initialDraft,
  normalize,
  suggestOrder,
  toChoice,
} from '../src/components/chargen/draft';
import { initialDraft2024, normalize2024, toChoice2024 } from '../src/components/chargen/draft2024';
import { START_LEVEL_ONE, startLevels, withLevel } from '../src/components/chargen/startLevels';
import { EMPTY_LEVEL, levelUnused } from '../src/components/levelDraft';

const book = srdBook();

function first2014(cls: DndClassKey) {
  const d = normalize({ ...initialDraft(), cls, order: suggestOrder(cls) }, '2014', book);
  const n = spellCounts('2014', cls, finalScores({ ...d, scores: baseScores(d) }));
  const fixed = fixedSkills(d, book);
  const keys = (level: 0 | 1) => classSpellOptions('2014', cls, level).map(spellKeyOf);
  const skills = classSkillOptions(cls)
    .filter((s) => !fixed.includes(s))
    .slice(0, classSkillCount(cls, fixed));
  return buildCharacter(
    toChoice(
      {
        ...d,
        skills,
        expertise: skills.slice(0, 2),
        cantrips: keys(0).slice(0, n.cantrips),
        spells: keys(1).slice(0, n.spells),
      },
      book,
    ),
  );
}

function first2024(cls: DndClassKey) {
  const base = normalize2024(
    {
      ...initialDraft2024(),
      ...{ cls, order: suggestOrder(cls), background: 'soldier', species: 'orc' },
      ...{ boost: ['str', 'str', 'con'], languages: ['orc', 'dwarvish', 'elvish'] },
      option: book.classes[cls]!.create2024.options?.keys[0] ?? null,
    },
    book,
  );
  const choice = toChoice2024(base, book);
  const n = spellCounts2024(choice);
  const keys = (level: 0 | 1) => spellOptions2024(choice, level).map(spellKeyOf);
  const skills = classSkills2024(cls)
    .filter((s) => s !== 'athletics' && s !== 'intimidation')
    .slice(0, book.classes[cls]!.create.skillCount);
  const full = normalize2024(
    {
      ...base,
      skills,
      expertise: skills.slice(0, 2),
      cantrips: keys(0).slice(0, n.cantrips),
      spells: keys(1).slice(0, n.spells),
    },
    book,
  );
  return buildCharacter2024(toChoice2024(full, book));
}

describe('Höher einsteigen: Aufstiege am Stück', () => {
  it.each(DND_CLASS_KEYS)(
    '%s kommt mit den Vorgaben bis Stufe 20, Server rechnet gleich',
    (cls) => {
      for (const [edition, first] of [
        ['2014', first2014(cls)],
        ['2024', first2024(cls)],
      ] as const) {
        // Die Epische Gabe (Stufe 19) hat keine fertige Vorgabe.
        const s = withLevel({ ...START_LEVEL_ONE, level: 20 }, 17, {
          ...EMPTY_LEVEL,
          asi: { mode: 'later' },
        });
        const r = startLevels(first, s, edition, book);
        expect(r.rows).toHaveLength(19);
        expect(characterLevel(r.built!.values)).toBe(20);
        const server = raiseCharacter(first, r.levels, { edition, book, lang: 'de' });
        const { gold: _a, ...mine } = r.built!.values;
        const { gold: _b, ...theirs } = server.values;
        expect(mine).toEqual(theirs);
        expect(r.built!.items).toEqual(server.items);
      }
    },
  );

  it('eine neue Klasse gilt für die folgenden Stufen weiter', () => {
    const first = first2014('fighter');
    // Index 2 = Stufe 4.
    const s = withLevel({ ...START_LEVEL_ONE, level: 5 }, 2, { ...EMPTY_LEVEL, cls: 'wizard' });
    const r = startLevels(first, s, '2014', book);
    expect(r.built!.values['class']).toBe(
      'Kämpfer (Champion) 3 / Magier (Schule der Hervorrufung) 2',
    );
  });

  it('rechnet nach einer Änderung nur die Stufen dahinter neu', () => {
    const first = first2014('fighter');
    const s = { ...START_LEVEL_ONE, level: 6 };
    const before = startLevels(first, s, '2014', book);
    const after = startLevels(
      first,
      withLevel(s, 3, { ...EMPTY_LEVEL, cls: 'rogue' }),
      '2014',
      book,
    );
    expect(after.rows[3]!.sheet).toBe(before.rows[3]!.sheet);
    expect(after.rows[4]!.sheet).not.toBe(before.rows[4]!.sheet);
  });

  it('meldet offene Zauber und hält bei angefangenem Talent an', () => {
    const wizard = startLevels(first2014('wizard'), { ...START_LEVEL_ONE, level: 2 }, '2014', book);
    expect(levelUnused(wizard.rows[0]!.view)).toBe(true);
    const s = withLevel({ ...START_LEVEL_ONE, level: 5 }, 2, {
      ...EMPTY_LEVEL,
      asi: { mode: 'list', pick: { pick: 'skilled' } },
    });
    const stuck = startLevels(first2024('fighter'), s, '2024', book);
    expect(stuck.rows).toHaveLength(3);
    expect(stuck.built).toBeNull();
  });
});
