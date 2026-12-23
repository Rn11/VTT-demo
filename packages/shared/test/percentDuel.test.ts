import { describe, expect, it } from 'vitest';
import {
  characterQuickRolls,
  damageBonus,
  duelDamage,
  duelLevel,
  duelWinner,
  maxOf,
  meetsNeed,
  modifiedTarget,
  percentHpMax,
  percentInitiative,
  percentRange,
  percentWeaponAttack,
  percentWeaponOf,
  pointBlankMeters,
  rangeStep,
  woundOf,
  type Character,
  type SheetItem,
} from '@vtt/shared';

const item = (x: Partial<SheetItem>): SheetItem => ({
  kind: 'item',
  name: 'Ding',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...x,
});
const sheet = (templateId: string, values: Character['values'], items: SheetItem[] = []) => ({
  templateId,
  values,
  items,
  quickRolls: [],
});
/** Liefert die Würfe der Reihe nach. */
const dice =
  (...rolls: number[]) =>
  () =>
    rolls.shift()!;

describe('Waffen in Cthulhu und Delta Green', () => {
  it('liest Fertigkeit und Reichweite aus der Kurzinfo', () => {
    const gun = item({ name: 'Revolver', roll: '1d10', note: 'Faustfeuerwaffe, 15 m – laut' });
    expect(percentWeaponOf('coc7', gun)).toMatchObject({ skill: 'handgun', impale: true });
    expect(percentWeaponOf('deltagreen', gun)).toMatchObject({ skill: 'firearms' });
    expect(percentWeaponOf('dnd5e', gun)).toBeNull();
    expect(percentRange('10/20/50 m')).toEqual([10, 20, 50]);
  });

  it('Flächenwaffen, Freitext und „Keine Waffe“ sind keine Angriffe', () => {
    const bomb = item({ roll: '4d10', note: 'Wurf, Radius 3 m' });
    expect(percentWeaponOf('coc7', bomb)).toBeNull();
    expect(percentWeaponOf('coc7', item({ roll: 'viel', note: 'Nahkampf' }))).toBeNull();
    const off = item({ roll: '1d6', note: 'Nahkampf', percent: { skill: 'none' } });
    expect(percentWeaponOf('coc7', off)).toBeNull();
  });

  it('rechnet Fertigkeitswert und Schadensbonus ein', () => {
    const c = sheet('coc7', { brawl: 55, str: 80, siz: 70 });
    const knife = item({ name: 'Messer', roll: '1d4', note: 'Nahkampf' });
    expect(damageBonus(c)).toBe('+1d4');
    expect(percentWeaponAttack(c, knife)).toEqual({
      attack: { value: 55, melee: true, skill: 'brawl', dice: '1d4', impale: true },
      damage: '1d4+1d4',
    });
  });

  it('bietet Angriff und Schaden als Schnellwürfe an', () => {
    const c = sheet('coc7', { brawl: 40 }, [
      item({ name: 'Keule', roll: '1d8', note: 'Nahkampf' }),
    ]);
    expect(characterQuickRolls(c).map((q) => q.label)).toEqual(['Keule', 'Keule ⚔']);
  });
});

describe('Vergleich der Würfe', () => {
  it('Erfolgsgrade je System', () => {
    expect([1, 9, 24, 50, 51].map((n) => duelLevel('coc7', n, 50))).toEqual([4, 3, 2, 1, 0]);
    expect([1, 33, 34, 55, 100].map((n) => duelLevel('deltagreen', n, 50))).toEqual([
      4, 4, 1, 0, 0,
    ]);
  });

  const side = (level: 0 | 1 | 2 | 3 | 4, total = 30) => ({ level, total });

  it('Cthulhu: Gleichstand geht an Ausweichende bzw. an den Angreifer', () => {
    expect(duelWinner('coc7', side(1), side(1), 'dodge')).toBeNull();
    expect(duelWinner('coc7', side(1), side(1), 'fight')).toBe('attacker');
    expect(duelWinner('coc7', side(1), side(2), 'fight')).toBe('defender');
    expect(duelWinner('coc7', side(2), side(1), 'dodge')).toBe('attacker');
    expect(duelWinner('coc7', side(0), side(0), 'fight')).toBeNull();
    expect(duelWinner('coc7', side(0), side(2), 'dodge')).toBeNull();
  });

  it('Delta Green: bei gleichem Grad zählt der höhere Wurf', () => {
    expect(duelWinner('deltagreen', side(1, 40), side(1, 30), 'dodge')).toBe('attacker');
    expect(duelWinner('deltagreen', side(1, 20), side(1, 30), 'dodge')).toBeNull();
    expect(duelWinner('deltagreen', side(1, 20), side(1, 30), 'fight')).toBe('defender');
  });

  it('Entfernung: Reichweitenstufen und nötiger Grad', () => {
    expect([15, 30, 60, 61].map((d) => rangeStep([15], d))).toEqual([0, 1, 2, null]);
    expect(rangeStep([10, 20, 50], 45)).toBe(2);
    expect(meetsNeed(1, 'hard')).toBe(false);
    expect(meetsNeed(3, 'extreme')).toBe(true);
    expect(pointBlankMeters(50)).toBeCloseTo(3);
    expect(modifiedTarget('deltagreen', 50, -2)).toBe(10);
    expect(modifiedTarget('coc7', 50, -2)).toBe(50);
  });
});

describe('Schaden', () => {
  const knife = { damage: '1d4+1d4', dice: '1d4', impale: true };

  it('Extremerfolg: höchster Schaden, Stichwaffe würfelt dazu; nicht beim Zurückschlagen', () => {
    expect(maxOf('2d6+1d4-1')).toBe(15);
    const hit = duelDamage('coc7', knife, { level: 3, initiated: true }, dice(3));
    expect(hit).toMatchObject({ extreme: true, damage: { total: 11 } });
    const blunt = { ...knife, impale: false };
    expect(duelDamage('coc7', blunt, { level: 3, initiated: true }, dice()).damage?.total).toBe(8);
    const counter = duelDamage('coc7', knife, { level: 3, initiated: false }, dice(1, 2));
    expect(counter.extreme).toBeUndefined();
    expect(counter.damage?.total).toBe(3);
  });

  it('äußerste Entfernung: nur ein kritischer Treffer durchbohrt', () => {
    const at = (level: 3 | 4) =>
      duelDamage('coc7', knife, { level, need: 'extreme', initiated: true }, dice(1, 1)).extreme;
    expect(at(3)).toBeUndefined();
    expect(at(4)).toBe(true);
  });

  it('Delta Green: kritisch verdoppelt, Tödlichkeit tötet oder zählt die Ziffern', () => {
    const plain = { damage: '1d8+1' };
    expect(
      duelDamage('deltagreen', plain, { level: 4, initiated: true }, dice(5)).damage?.total,
    ).toBe(12);
    const rifle = { lethality: 10 };
    const hit = (n: number) =>
      duelDamage('deltagreen', rifle, { level: 1, initiated: true }, dice(n));
    expect(hit(10).lethality).toEqual({ rating: 10, roll: 10, kill: true });
    expect(hit(70)).toMatchObject({ damage: { total: 17 }, lethality: { kill: false } });
  });
});

describe('Wunden', () => {
  const ivy = { templateId: 'coc7', values: { con: 60, siz: 60, dex: 70 } };

  it('Cthulhu: schwere Wunde, Ohnmacht, Sterben, Tod', () => {
    expect(percentHpMax(ivy)).toBe(12);
    expect(woundOf(ivy, 12, 7, 5)).toEqual({ major: false, state: 'awake' });
    expect(woundOf(ivy, 12, 6, 6)).toEqual({ major: true, state: 'awake' });
    expect(woundOf(ivy, 3, 0, 3).state).toBe('unconscious');
    expect(woundOf(ivy, 6, 0, 6).state).toBe('dying');
    const hurt = { ...ivy, values: { ...ivy.values, majorWound: true } };
    expect(woundOf(hurt, 3, 0, 3).state).toBe('dying');
    expect(woundOf(ivy, 12, 0, 13).state).toBe('dead');
  });

  it('Delta Green: bis 2 TP bewusstlos, bei 0 tot; Zugfolge = Geschicklichkeit', () => {
    const agent = { templateId: 'deltagreen', values: { con: 10, str: 11, dex: 14 } };
    expect(percentHpMax(agent)).toBe(11);
    expect(woundOf(agent, 9, 2, 7).state).toBe('unconscious');
    expect(woundOf(agent, 9, 0, 9).state).toBe('dead');
    expect(percentInitiative(agent)).toBe(14);
    expect(percentInitiative({ ...agent, templateId: 'dnd5e' })).toBeNull();
  });
});
