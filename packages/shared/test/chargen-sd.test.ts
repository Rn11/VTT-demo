import { describe, expect, it } from 'vitest';
import {
  SD_ABILITY_ROLL_EXPRESSION,
  SdChargenError,
  buildShadowdark,
  computeAc,
  parseDice,
  rollShadowdark,
  sdHpExpression,
  sdSpellOptions,
  sdTalentFor,
  sdTalentRolls,
  type SdChoice,
} from '../src';

const base: SdChoice = {
  ancestry: 'dwarf',
  cls: 'fighter',
  alignment: 'lawful',
  background: 'smith',
  scores: { str: 14, dex: 12, con: 13, int: 9, wis: 10, cha: 8 },
  spells: [],
};

describe('Shadowdark-Erstellung', () => {
  it('Attributswurf sind sechs Gruppen 3W6', () => {
    const terms = parseDice(SD_ABILITY_ROLL_EXPRESSION);
    expect(terms).toHaveLength(6);
    expect(terms.every((t) => t.type === 'dice' && t.count === 3 && t.sides === 6)).toBe(true);
  });

  it('Talenttabelle 2W6 nach Bändern', () => {
    expect(sdTalentFor('fighter', 2).text[0]).toMatch(/Schlachtruf/);
    expect(sdTalentFor('fighter', 6).text[0]).toMatch(/Nahkampf/);
    expect(sdTalentFor('fighter', 7).stat).toBe('str');
    expect(sdTalentFor('fighter', 11).ac).toBe(1);
    expect(sdTalentFor('fighter', 12).hp).toBe(4);
  });

  it('Zwerg-Kämpfer: TP mit Vorteil +2, RK aus Kettenhemd + Schild, Ausrüstung', () => {
    expect(sdHpExpression(base)).toBe('2d8kh1');
    const b = buildShadowdark(base, { hp: 6, talents: [8], gold: 7 }, 'de');
    expect(b.values).toMatchObject({
      class: 'Kämpfer',
      ancestry: 'Zwerg',
      level: 1,
      alignment: 'Rechtschaffen',
      background: 'Schmied',
      str: 16, // Talent +2 ST
      hpMax: 6 + 1 + 2,
      hp: 9,
      ac: 13 + 1 + 2,
      gold: 7,
    });
    expect(String(b.values['talents'])).toContain('+2 Stärke. (2W6: 8)');
    expect(b.items.find((i) => i.name === 'Langschwert')).toMatchObject({
      roll: '1d8',
      weapon: 'str',
    });
    expect(b.items.find((i) => i.name === 'Fackel')?.qty).toBe(2);
  });

  it('legt Startrüstung an; Talent-RK im Feld acBonus, Automatik rechnet dasselbe', () => {
    const b = buildShadowdark(base, { hp: 6, talents: [11], gold: 7 }, 'de');
    expect(b.values).toMatchObject({ ac: 13 + 1 + 2 + 1, acAuto: true, acBonus: 1 });
    expect(b.items.filter((i) => i.equipped).map((i) => i.name)).toEqual(['Kettenhemd', 'Schild']);
    expect(computeAc({ templateId: 'shadowdark', ...b }).ac).toBe(b.values['ac']);
  });

  it('Mensch würfelt zwei Talente; TP mindestens 1', () => {
    expect(sdTalentRolls({ ancestry: 'human' })).toBe(2);
    const b = buildShadowdark(
      { ...base, ancestry: 'human', cls: 'thief', scores: { ...base.scores, con: 3 } },
      { hp: 1, talents: [10, 10], gold: 2 },
    );
    expect(b.values['hpMax']).toBe(1);
    expect(b.values['ac']).toBe(11 + 1 + 2); // Leder + GE + zweimal „Flink“
    expect(b.talents).toHaveLength(2);
  });

  it('Magier: drei Zauber aus der Liste, Zauberprobe mit IN', () => {
    const spells = sdSpellOptions('wizard').map((e) => e.id.replace('sd-s-', ''));
    expect(spells).toContain('frost-dart');
    const choice = { ...base, cls: 'wizard' as const, spells: spells.slice(0, 3) };
    const b = buildShadowdark(choice, { hp: 3, talents: [4], gold: 5 }, 'en');
    expect(b.items.find((i) => i.name === 'Spellcasting check')?.roll).toBe('1d20-1');
    expect(b.items.filter((i) => i.level === 1)).toHaveLength(3);
    expect(b.values['ac']).toBe(11); // keine Rüstung
  });

  it('lehnt falsche Zauber und Hintergrundnamen ab', () => {
    expect(() =>
      buildShadowdark({ ...base, spells: ['light'] }, { hp: 1, talents: [7], gold: 1 }),
    ).toThrow(SdChargenError);
    expect(() =>
      buildShadowdark(
        { ...base, cls: 'priest', spells: ['light', 'frost-dart'] },
        { hp: 1, talents: [7], gold: 1 },
      ),
    ).toThrow(SdChargenError);
    expect(() =>
      buildShadowdark({ ...base, backgroundName: 'X' }, { hp: 1, talents: [7], gold: 1 }),
    ).toThrow(SdChargenError);
  });

  it('Server-Würfe liegen im Bereich', () => {
    const r = rollShadowdark({ ancestry: 'human', cls: 'priest' }, (s) => s);
    expect(r).toMatchObject({ hp: 6, talents: [12, 12], gold: 12, hpExpression: '1d6' });
  });
});
