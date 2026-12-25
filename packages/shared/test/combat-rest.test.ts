import { describe, expect, it } from 'vitest';
import {
  abjureTargets,
  brutalEffects,
  brutalMax,
  canTransmute,
  discipleBonus,
  isSavage,
  metaProblem,
  metamagicsOf,
  rollDice,
  savageDice,
  savageRoll,
  searDice,
  sparkDice,
  spend,
  slotSpent,
  tacticalSwaps,
  unarmedStrike,
  type Character,
  type Combatant,
  type SheetItem,
} from '../src';

const sheet = (values: Record<string, string | number>, items: SheetItem[] = []): Character =>
  ({
    id: 's',
    templateId: 'dnd5e',
    values,
    items,
    quickRolls: [],
    form: null,
  }) as unknown as Character;

const fighter = (over: Partial<Combatant> = {}): Combatant => ({
  id: 'c',
  name: 'Ork',
  tokenId: null,
  characterId: null,
  hidden: false,
  initiative: 1,
  effects: [],
  ...over,
});

describe('Irritiert: eines von dreien', () => {
  const dazed = { marks: [{ kind: 'dazed' as const, src: 'm', by: 'x' }] };
  const over = (c: Combatant, cost: 'action' | 'bonus') => spend(c, cost, 1, true)?.over;

  it('Aktion, Bonusaktion und Bewegung schließen sich aus', () => {
    expect(over(fighter(dazed), 'action')).toBeNull();
    expect(over(fighter(dazed), 'bonus')).toBeNull();
    expect(over(fighter({ ...dazed, action: 'other' }), 'bonus')).toBe('bonus');
    expect(over(fighter({ ...dazed, bonus: true }), 'action')).toBe('action');
    expect(over(fighter({ ...dazed, moved: 1.5 }), 'action')).toBe('action');
    expect(over(fighter({ moved: 1.5, action: 'other' }), 'bonus')).toBeNull();
  });

  it('Tatendrang hebt das nicht auf', () => {
    const c = fighter({ ...dazed, action: 'other', surge: 'ready' });
    expect(over(c, 'action')).toBe('action');
    expect(slotSpent(fighter({ action: 'other' }), 'action')).toBe(true);
  });
});

describe('Brutaler Hieb, Taktischer Meister', () => {
  const barbarian = (n: number) => sheet({ class: `Barbar ${n}` });
  it('ab 13 zwei Wirkungen mehr, ab 17 zwei auf einmal', () => {
    expect(brutalEffects('2024', barbarian(9))).toEqual(['forceful', 'hamstring']);
    expect(brutalEffects('2024', barbarian(13))).toHaveLength(4);
    expect(brutalEffects('2014', barbarian(20))).toEqual([]);
    expect([13, 17].map((n) => brutalMax(barbarian(n)))).toEqual([1, 2]);
  });
  it('Kämpfer ab 9, nie die eigene Beherrschung', () => {
    const c = sheet({ class: 'Kämpfer 9' });
    expect(tacticalSwaps('2024', c, 'topple')).toEqual(['swapPush', 'swapSap', 'swapSlow']);
    expect(tacticalSwaps('2024', c, 'sap')).toEqual(['swapPush', 'swapSlow']);
    expect(tacticalSwaps('2024', sheet({ class: 'Kämpfer 8' }), 'sap')).toEqual([]);
    expect(tacticalSwaps('2014', c, 'sap')).toEqual([]);
  });
});

describe('Göttliche Macht 2024', () => {
  const cleric = (n: number) => sheet({ class: `Kleriker ${n}`, wis: 16 });
  it('Göttlicher Funke wächst mit 7, 13 und 18', () => {
    expect([1, 2, 7, 13, 18].map((n) => sparkDice('2024', cleric(n)))).toEqual([
      null,
      '1d8+3',
      '2d8+3',
      '3d8+3',
      '4d8+3',
    ]);
    expect(sparkDice('2014', cleric(7))).toBeNull();
  });
  it('Untote versengen ab 5, Feinde einschüchtern ab Paladin 9', () => {
    expect(searDice('2024', cleric(4))).toBeNull();
    expect(searDice('2024', cleric(5))).toBe('3d8');
    expect(searDice('2014', cleric(5))).toBeNull();
    expect(abjureTargets('2024', sheet({ class: 'Paladin 9', cha: 8 }))).toBe(1);
    expect(abjureTargets('2024', sheet({ class: 'Paladin 8', cha: 18 }))).toBe(0);
  });
  it('Jünger des Lebens: 2 + Grad in beiden Ständen, 2024 nur mit Platz', () => {
    const cure = {
      kind: 'ability',
      name: 'Wunden heilen',
      level: 1,
      qty: 1,
      note: '',
      roll: '1d8',
      uses: null,
      usesMax: null,
    } as SheetItem;
    const life = (n: number) => sheet({ class: `Kleriker (Domäne des Lebens) ${n}` }, [cure]);
    expect(discipleBonus('2014', life(1), 'Wunden heilen', undefined)).toBe(3);
    expect(discipleBonus('2024', life(3), 'Wunden heilen', 2)).toBe(4);
    expect(discipleBonus('2024', life(3), 'Wunden heilen', undefined)).toBe(0);
    expect(discipleBonus('2024', life(2), 'Wunden heilen', 1)).toBe(0);
    expect(discipleBonus('2014', sheet({ class: 'Kleriker 5' }, [cure]), 'Wunden heilen', 1)).toBe(
      0,
    );
  });
});

describe('Metamagie 2024', () => {
  it('Verwandelter und Zielsuchzauber nur 2024', () => {
    expect(metamagicsOf('2024')).toEqual(expect.arrayContaining(['transmuted', 'seeking']));
    expect(metamagicsOf('2014')).not.toContain('transmuted');
    expect(canTransmute('fire')).toBe(true);
    expect(canTransmute('radiant')).toBe(false);
  });
  it('Schadensart muss passen und sich ändern', () => {
    const spell = { name: 'Feuerball', note: '' };
    const problem = (damageType: 'fire' | 'force', into: 'cold' | 'fire') =>
      metaProblem('2024', 'transmuted', spell, { targets: 1, save: true, damageType, into });
    expect(problem('fire', 'cold')).toBeNull();
    expect(problem('fire', 'fire')).toBe('metaTransmute');
    expect(problem('force', 'cold')).toBe('metaTransmute');
  });
});

describe('Waffenloser Schlag für alle, Wilder Angreifer', () => {
  it('1 + Stärke, nicht für Monsterbögen', () => {
    expect(unarmedStrike('2024', sheet({ class: 'Magier 5', str: 14, prof: 3 }))).toEqual({
      attack: 'd20+5',
      damage: '3',
    });
    expect(unarmedStrike('2024', sheet({ class: 'HG 3', str: 14 }))).toBeNull();
  });
  it('das bessere Ergebnis zählt, der Bonus bleibt', () => {
    expect(isSavage(sheet({ class: 'Kämpfer 1', features: 'Wilder Angreifer' }))).toBe(true);
    const roll = rollDice('2d6+3', () => 2);
    expect(savageDice(roll)).toBe('2d6');
    expect(
      savageRoll(
        roll,
        rollDice('2d6', () => 5),
      ).total,
    ).toBe(13);
    expect(
      savageRoll(
        roll,
        rollDice('2d6', () => 1),
      ).total,
    ).toBe(7);
  });
});
