import { describe, expect, it } from 'vitest';
import {
  buildPenalty,
  bulletsHit,
  cocBuild,
  duelDamage,
  duelWinner,
  firePlan,
  fireRateOf,
  freshTurn,
  percentWeaponAttack,
  repeatedDamage,
  spendUse,
  type Character,
  type Combatant,
  type SheetItem,
} from '../src';

const gun = (over: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name: 'Revolver',
  qty: 1,
  note: 'Faustfeuerwaffe · 15 m · 6 Schuss',
  roll: '1d10',
  uses: 6,
  usesMax: 6,
  ...over,
});
const sheet = (templateId: string, items: SheetItem[], values = {}) =>
  ({ templateId, items, values }) as unknown as Character;
/** Würfelt der Reihe nach diese Werte. */
const dice = (...rolls: number[]) => {
  const left = [...rolls];
  return () => left.shift() ?? 1;
};

describe('Feuerarten', () => {
  it('liest die Feuerrate aus Notiz und Fertigkeit', () => {
    expect(fireRateOf('handgun', '')).toBe('triple');
    expect(fireRateOf('handgun', 'Schüsse pro Runde 1 (2).')).toBe('double');
    expect(fireRateOf('rifle', 'Gewehr · 100 m')).toBe('single');
    expect(fireRateOf('firearms', 'Schusswaffe · Feuerstoß')).toBe('burst');
    expect(fireRateOf('rifle', 'Vollautomatisch')).toBe('auto');
  });

  it('bietet je System nur passende Feuerarten an, die Angabe am Gegenstand gilt zuerst', () => {
    const modes = (template: string, it: SheetItem) =>
      percentWeaponAttack(sheet(template, [it]), it)?.attack.fire;
    expect(modes('coc7', gun())).toEqual(['double', 'triple']);
    expect(modes('coc7', gun({ percent: { skill: 'handgun', fire: 'single' } }))).toBeUndefined();
    expect(modes('deltagreen', gun())).toBeUndefined();
    expect(modes('deltagreen', gun({ note: 'Schusswaffe · Feuerstoß' }))).toEqual([
      'burst',
      'longBurst',
    ]);
  });

  it('Salven richten sich nach der Fertigkeit, mindestens drei Kugeln', () => {
    expect(firePlan('auto', 65).rounds).toBe(6);
    expect(firePlan('auto2', 20)).toMatchObject({ rolls: 2, rounds: 3, rising: true });
    expect(firePlan('triple', 50)).toMatchObject({ rolls: 3, rounds: 1, penalty: 1 });
  });

  it('die Hälfte der Kugeln trifft, bei Extremerfolg alle', () => {
    expect([bulletsHit(3, false), bulletsHit(6, false), bulletsHit(3, true)]).toEqual([1, 3, 3]);
    expect(repeatedDamage('1d10+2', 3)).toBe('3d10+6');
    const src = { damage: '1d10', dice: '1d10', impale: true };
    const normal = duelDamage('coc7', src, { level: 1, initiated: true, rounds: 6 }, dice(1, 2, 3));
    expect(normal).toMatchObject({ hits: 3, damage: { total: 6 } });
    const extreme = duelDamage('coc7', src, { level: 3, initiated: true, rounds: 3 }, dice(4));
    expect(extreme).toMatchObject({ hits: 3, damage: { total: 34 } });
  });

  it('bezahlt alle Schüsse oder keinen', () => {
    const c = sheet('coc7', [gun({ uses: 3 })]);
    expect(spendUse(c, { item: 'Revolver', times: 3 }).items[0]?.uses).toBe(0);
    expect(() => spendUse(c, { item: 'Revolver', times: 4 })).toThrow('noUses');
  });
});

describe('Manöver, Zielen, Deckung', () => {
  it('Statur: je Stufe ein Strafwürfel, ab drei aussichtslos', () => {
    const build = (str: number, siz: number) => cocBuild({ values: { str, siz } });
    expect([build(30, 30), build(40, 40), build(50, 50), build(80, 80)]).toEqual([-2, -1, 0, 1]);
    expect([build(100, 100), build(105, 100), build(142, 142), build(143, 142)]).toEqual([
      2, 3, 3, 4,
    ]);
    expect(cocBuild(null)).toBe(0);
    expect([buildPenalty(1, 0), buildPenalty(0, 2), buildPenalty(0, 3)]).toEqual([0, 2, null]);
  });

  it('In Deckung werfen lässt den Schuss nicht von selbst danebengehen', () => {
    const shot = { level: 1 as const, total: 40 };
    expect(duelWinner('coc7', shot, { level: 3, total: 5 }, 'dive')).toBe('attacker');
  });

  it('Zielen wirkt genau einen Zug, Deckung kostet den nächsten Angriff', () => {
    const c: Combatant = {
      id: 'c',
      name: 'Ivy',
      tokenId: null,
      characterId: null,
      initiative: 1,
      hidden: false,
      effects: [],
      aim: 'set',
      dive: 'fail',
    };
    const next = freshTurn(c);
    expect(next).toMatchObject({ aim: 'ready', dove: true });
    expect(next).not.toHaveProperty('dive');
    const later = freshTurn(next);
    expect(later).not.toHaveProperty('aim');
    expect(later).not.toHaveProperty('dove');
  });
});
