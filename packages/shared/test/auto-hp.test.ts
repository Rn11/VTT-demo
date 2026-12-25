import { describe, expect, it } from 'vitest';
import { normalizeAutoHp, settledDamage, type AttackResult, type Message } from '../src';

const roll = (total: number) => ({ expression: `${total}`, terms: [], total }) as Message['roll'];
const attack = (a: Partial<AttackResult>) => ({
  roll: roll(15),
  attack: { targets: [], damage: roll(8), crit: false, ...a } as AttackResult,
});
const target = (outcome: 'hit' | 'crit' | 'miss' | 'unknown', extra: object = {}) => ({
  tokenId: 'orc',
  name: 'Ork',
  ac: 10,
  outcome,
  ...extra,
});

describe('feststehender Schaden', () => {
  it('Treffer und Krit zählen, Fehlschlag und unbekannte RK nicht', () => {
    const of = (outcome: Parameters<typeof target>[0]) =>
      settledDamage(attack({ targets: [target(outcome)] })).get('orc');
    expect(of('hit')).toEqual([{ amount: 8 }]);
    expect(of('crit')).toEqual([{ amount: 8 }]);
    expect(of('miss')).toBeUndefined();
    expect(of('unknown')).toBeUndefined();
  });

  it('zieht Panzerung ab; volle Panzerung lässt nichts übrig', () => {
    const of = (armor: number) =>
      settledDamage(attack({ targets: [target('hit', { armor })] })).get('orc');
    expect(of(3)).toEqual([{ amount: 5 }]);
    expect(of(9)).toBeUndefined();
  });

  it('tödlicher Treffer (Delta Green) bleibt bei der SL', () => {
    const duel = (kill: boolean) =>
      ({ melee: false, lethality: { rating: 20, roll: 5, kill } }) as AttackResult['duel'];
    const of = (kill: boolean) =>
      settledDamage(attack({ targets: [target('hit')], duel: duel(kill)! })).size;
    expect(of(true)).toBe(0);
    expect(of(false)).toBe(1);
  });

  it('Streifen trifft trotz Fehlschlag', () => {
    const graze = { amount: 3, damageType: 'slashing' as const };
    expect(
      settledDamage(attack({ damage: null, targets: [target('miss')], graze })).get('orc'),
    ).toEqual([graze]);
  });

  it('Rettungswurf: offen und Zauberfläche (schon abgezogen) zählen nicht', () => {
    const cast = (outcome: 'pending' | 'success' | 'fail', extra: object = {}) =>
      settledDamage({
        roll: roll(9),
        save: {
          dc: 12,
          ability: 'dex',
          half: true,
          targets: [{ tokenId: 'orc', name: 'Ork', outcome, roll: null }],
          ...extra,
        },
      }).get('orc');
    expect(cast('pending')).toBeUndefined();
    expect(cast('success')).toEqual([{ amount: 4 }]);
    expect(cast('fail')).toEqual([{ amount: 9 }]);
    expect(cast('fail', { auto: true })).toBeUndefined();
  });

  it('unbekannter Schalterwert heißt aus', () => {
    expect([undefined, 'x', 'foes'].map(normalizeAutoHp)).toEqual(['off', 'off', 'foes']);
  });
});
