import { describe, expect, it } from 'vitest';
import {
  LevelUpError,
  buildCharacter,
  buildCharacter2024,
  buildShadowdark,
  partyLevel,
  raiseCharacter,
  rollShadowdark,
  sdSpellCounts,
  sdSpellKey,
  sdSpellOptions,
  sdTalentRolls,
  srdBook,
  startWealth,
  validateSdChoice,
  type Chargen2024Choice,
  type ChargenChoice,
  type LevelChoice,
  type SdChoice,
} from '../src';

const dwarf: ChargenChoice = {
  species: 'hillDwarf',
  cls: 'fighter',
  background: 'acolyte',
  method: 'standard',
  scores: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
  skills: ['athletics', 'perception'],
  pack: 0,
  cantrips: [],
  spells: [],
};
const orc: Chargen2024Choice = {
  species: 'orc',
  cls: 'fighter',
  background: 'soldier',
  backgroundFeat: { pick: 'savageAttacker' },
  boost: ['str', 'str', 'con'],
  backgroundPack: 0,
  method: 'standard',
  scores: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
  skills: ['perception', 'survival'],
  languages: ['orc', 'dwarvish'],
  style: 'defense',
  masteries: ['greatsword', 'flail', 'javelin'],
  pack: 0,
  cantrips: [],
  spells: [],
};
const rules2014 = { edition: '2014', book: srdBook(), lang: 'de' } as const;
const rules2024 = { edition: '2024', book: srdBook(), lang: 'de' } as const;

describe('Höher einsteigen D&D 5e', () => {
  it('2014: Stufe 5 mit Unterklasse, Attributen, vollen TP und EP der Stufe', () => {
    const levels: LevelChoice[] = [
      { cls: 'fighter' },
      { cls: 'fighter', sub: 'Champion' },
      { cls: 'fighter', asi: { plus: ['con', 'con'] } },
      { cls: 'fighter' },
    ];
    const first = buildCharacter(dwarf);
    const c = raiseCharacter(first, levels, rules2014);
    // 14 (Stufe 1) + 4 × (6 + 3 KO + 1 Zwerg) + 5 rückwirkend; ab Stufe 4 KO +4.
    expect(c.values).toMatchObject({
      class: 'Kämpfer (Champion) 5',
      hpMax: 14 + 2 * 10 + 2 * 11 + 3,
      con: 18,
      prof: 3,
      hitDice: '5W10',
      xp: 6500,
      gold: first.values['gold'],
    });
    expect(c.values['hp']).toBe(c.values['hpMax']);
    expect(c.dice).toEqual([10, 10, 10, 10]);
    expect(first.values['class']).toBe('Kämpfer 1');
  });

  it('rechnet mit gewürfelten Augen, Mehrfachklasse nennt ihren eigenen Würfel', () => {
    const levels: LevelChoice[] = [{ cls: 'fighter' }, { cls: 'wizard' }];
    const c = raiseCharacter(buildCharacter(dwarf), levels, rules2014, { rolled: [1, 6] });
    expect(c.dice).toEqual([10, 6]);
    expect(c.values).toMatchObject({ class: 'Kämpfer 2 / Magier 1', hpMax: 14 + 5 + 10 });
  });

  it('2024: Startgold nach SRD kommt zur normalen Ausrüstung', () => {
    const first = buildCharacter2024(orc);
    const levels = Array.from({ length: 4 }, (): LevelChoice => ({ cls: 'fighter' }));
    const c = raiseCharacter(first, levels, rules2024, { gold: 575 });
    expect(c.values['gold']).toBe(Number(first.values['gold']) + 575);
    expect(c.items.length).toBeGreaterThanOrEqual(first.items.length);
  });

  it('eine unpassende Wahl bricht ab', () => {
    const bad: LevelChoice[] = [{ cls: 'fighter', spells: ['fireball'] }];
    // Kämpfer lernt nichts: Wahl bleibt ohne Wirkung oder wird abgelehnt, nie im Bogen.
    const wizard: LevelChoice[] = [{ cls: 'wizard', spells: ['fireball'] }];
    expect(raiseCharacter(buildCharacter(dwarf), bad, rules2014).items).toEqual(
      raiseCharacter(buildCharacter(dwarf), [{ cls: 'fighter' }], rules2014).items,
    );
    expect(() => raiseCharacter(buildCharacter(dwarf), wizard, rules2014)).toThrow(LevelUpError);
  });

  it('Startvermögen nur, wo das SRD es nennt', () => {
    expect(startWealth('2014', 11)).toBeNull();
    expect(startWealth('2024', 1)).toBeNull();
    expect(startWealth('2024', 4)).toMatchObject({ gold: 0, dice: null });
    expect(startWealth('2024', 5)).toMatchObject({ gold: 500, dice: { times: 25 } });
    expect(startWealth('2024', 16)).toMatchObject({ gold: 5000, dice: { times: 250 } });
    expect(startWealth('2024', 20)).toMatchObject({ gold: 20_000, items: { veryRare: 1 } });
  });

  it('Stufe der Gruppe: Median der Spielercharaktere desselben Systems', () => {
    const pc = (cls: string, ownerPlayerId: string | null = 'p', templateId = 'dnd5e') => ({
      ...{ ownerPlayerId, templateId },
      values: { class: cls },
    });
    expect(partyLevel([], 'dnd5e')).toBeNull();
    expect(partyLevel([pc('Kämpfer 20', null), pc('Dieb', 'p', 'shadowdark')], 'dnd5e')).toBeNull();
    expect(partyLevel([pc('Magier 5'), pc('Barde 1'), pc('Schurke 5')], 'dnd5e')).toBe(5);
    expect(partyLevel([pc('Magier 5'), pc('Barde 3 / Schurke 3')], 'dnd5e')).toBe(5);
  });
});

describe('Höher einsteigen Shadowdark', () => {
  const wizard = (level: number): SdChoice => ({
    ancestry: 'elf',
    cls: 'wizard',
    alignment: 'neutral',
    background: 'smith',
    scores: { str: 10, dex: 12, con: 13, int: 14, wis: 10, cha: 8 },
    level,
    spells: sdSpellCounts('wizard', level).flatMap((n, i) =>
      sdSpellOptions('wizard', i + 1)
        .slice(0, n)
        .map(sdSpellKey),
    ),
  });

  it('Stufe 5: Zauber bis Stufe 3, drei Talente, TP der Stufen dazu', () => {
    const c = wizard(5);
    expect(sdSpellCounts('wizard', 5)).toEqual([4, 2, 1]);
    expect(sdTalentRolls(c)).toBe(3);
    const b = buildShadowdark(c, { hp: 3, levelHp: [3, 3, 3, 3], talents: [2, 2, 12], gold: 5 });
    expect(b.values).toMatchObject({ level: 5, hpMax: 3 + 1 + 12, hp: 16 });
    expect(b.items.filter((it) => (it.level ?? 0) >= 1)).toHaveLength(7);
  });

  it('jede Stufe und Klasse ist wählbar; falsche Verteilung nicht', () => {
    for (let level = 1; level <= 10; level++)
      expect(() => validateSdChoice(wizard(level))).not.toThrow();
    expect(() => validateSdChoice({ ...wizard(5), level: 4 })).toThrow();
    expect(sdSpellCounts('fighter', 9)).toEqual([]);
    expect(sdSpellCounts('priest', 9)).toEqual([3, 3, 2, 2, 1]);
  });

  it('Würfe: Durchschnitt oder je Stufe ein Wurf', () => {
    const rng = () => 0;
    const rolled = rollShadowdark({ ...wizard(4), levelHp: 'roll' }, rng);
    expect(rolled.levelHp).toHaveLength(3);
    expect(rollShadowdark(wizard(4), rng).levelHp).toEqual([3, 3, 3]);
    expect(rollShadowdark(wizard(1), rng).levelHp).toEqual([]);
  });
});
