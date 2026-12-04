import { describe, expect, it } from 'vitest';
import {
  attackD20,
  buffAc,
  buffEconomy,
  buffForSpell,
  buffMarkTerm,
  buffMaxTargets,
  buffRollTerm,
  buffSaveAdvantage,
  buffSaveTerm,
  buffSpeedFactor,
  rollDice,
  spend,
  tickBuffList,
  withBuff,
  type Combatant,
  type TokenBuff,
} from '../src';

const b = (key: TokenBuff['key'], caster: string | null = 'c1', rounds = 10): TokenBuff => ({
  key,
  rounds,
  caster,
});

describe('buffForSpell', () => {
  it('erkennt deutsche und englische Namen, auch mit Grad-Zusatz', () => {
    expect(buffForSpell('Segnen')).toBe('bless');
    expect(buffForSpell('Segnen (Grad 2)')).toBe('bless');
    expect(buffForSpell('Shield of Faith')).toBe('shieldOfFaith');
    expect(buffForSpell('Mal des Jägers')).toBe('huntersMark');
    expect(buffForSpell('Hunter’s Mark')).toBe('huntersMark');
    expect(buffForSpell('Hexenfluch')).toBe('hex');
    expect(buffForSpell('Verlangsamen')).toBe('slow');
  });
  it('ignoriert andere Zauber', () => {
    expect(buffForSpell('Feuerball')).toBeNull();
    expect(buffForSpell('Hastiger Rückzug')).toBeNull();
  });
});

describe('Wirkungen', () => {
  it('Segnen/Verderben auf Angriff und Rettung', () => {
    expect(buffRollTerm([b('bless')])).toBe('+1d4');
    expect(buffRollTerm([b('bane')])).toBe('-1d4');
    expect(buffRollTerm(undefined)).toBe('');
    expect(buffSaveTerm([b('slow')], 'dex')).toBe('-2');
    expect(buffSaveTerm([b('slow')], 'wis')).toBe('');
  });
  it('RK, Bewegung, GE-Vorteil', () => {
    expect(buffAc([b('haste'), b('shieldOfFaith')])).toBe(4);
    expect(buffAc([b('shieldOfFaith'), b('shieldOfFaith', 'c2')])).toBe(2);
    expect(buffAc([b('slow')])).toBe(-2);
    expect(buffSpeedFactor([b('haste')])).toBe(2);
    expect(buffSpeedFactor([b('slow')])).toBe(0.5);
    expect(buffSaveAdvantage([b('haste')], 'dex')).toBe(true);
    expect(buffSaveAdvantage([b('haste')], 'con')).toBe(false);
  });
  it('Markierung gilt nur für den Wirker', () => {
    expect(buffMarkTerm([b('huntersMark', 'c1')], 'c1')).toBe('+1d6');
    expect(buffMarkTerm([b('hex', 'c1')], 'c2')).toBe('');
  });
  it('mehr Ziele bei höherem Platz', () => {
    expect(buffMaxTargets('bless')).toBe(3);
    expect(buffMaxTargets('bless', 3)).toBe(5);
    expect(buffMaxTargets('haste', 5)).toBe(1);
  });
  it('neu gewirkt ersetzt dieselbe Wirkung desselben Wirkers', () => {
    const list = withBuff([b('bless', 'c1', 3), b('bless', 'c2', 3)], b('bless', 'c1', 10));
    expect(list).toHaveLength(2);
    expect(list.find((x) => x.caster === 'c1')?.rounds).toBe(10);
  });
  it('Runden zählen nur für den Wirker herunter', () => {
    const { buffs, expired } = tickBuffList([b('bless', 'c1', 1), b('haste', 'c2', 5)], 'c1');
    expect(expired).toBe(true);
    expect(buffs).toEqual([b('haste', 'c2', 5)]);
  });
});

describe('Aktionsökonomie', () => {
  const c: Combatant = {
    id: 'x',
    name: 'X',
    tokenId: null,
    characterId: null,
    initiative: 10,
    hidden: false,
    effects: [],
  };
  it('Hast: eine Zusatzaktion', () => {
    const haste = buffEconomy([b('haste')]);
    const first = spend(c, 'action', 1, true, haste)!;
    const second = spend(first.combatant, 'action', 1, true, haste)!;
    expect(second.over).toBeNull();
    expect(spend(second.combatant, 'action', 1, true, haste)!.over).toBe('action');
  });
  it('Verlangsamen: keine Reaktion, Aktion und Bonusaktion schließen sich aus', () => {
    const slow = buffEconomy([b('slow')]);
    expect(spend(c, 'reaction', 1, false, slow)!.over).toBe('reaction');
    const acted = spend(c, 'action', 1, true, slow)!.combatant;
    expect(spend(acted, 'bonus', 1, true, slow)!.over).toBe('bonus');
  });
});

it('W20 mit Segnen-Zusatzwürfel bleibt auswertbar', () => {
  const roll = rollDice('1d20+5+1d4', () => 1);
  expect(attackD20(roll)).toBe(1);
});
