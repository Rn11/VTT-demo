import { describe, expect, it } from 'vitest';
import {
  concentrationDc,
  effectiveHpMax,
  exhaustedExpression,
  hideOutcome,
  hungerLimit,
  isPotion,
  maneuverDc,
  normalizeEdition,
  rerollD20,
  restSheet,
  rollDice,
  saveExpression,
  speedFromValues,
  spendHitDie,
  turnSpeed,
  type Rng,
} from '../src';

/** Zufall mit festen Augen. */
const seq = (...values: number[]): Rng => {
  let i = 0;
  return () => values[i++]!;
};
const sheet = (values: Record<string, string | number>) => ({
  templateId: 'dnd5e' as const,
  values,
  items: [],
});

describe('Regelstand', () => {
  it('Fehlendes und Unbekanntes ist 2014', () => {
    expect([undefined, null, '2030', '2014', '2024'].map(normalizeEdition)).toEqual([
      '2014',
      '2014',
      '2014',
      '2014',
      '2024',
    ]);
  });

  it('Erschöpfung: 2014 Stufentabelle, 2024 Abzug je Stufe', () => {
    expect(exhaustedExpression('2014', 'd20+3', 3, 'attack')).toMatch(/^2d20kl1/);
    expect(exhaustedExpression('2024', 'd20+3', 3, 'attack')).toBe('d20+3-6');
    expect(exhaustedExpression('2024', 'd20+3', 0, 'check')).toBe('d20+3');
    expect(saveExpression('2024', sheet({ exhaustion: 2, dex: 14 }), 'dex')).toBe('d20+2-4');
    const values = { hpMax: 21, exhaustion: 5, speed: 9 };
    expect(effectiveHpMax('2014', values)).toBe(10);
    expect(effectiveHpMax('2024', values)).toBe(21);
    expect(speedFromValues('2014', values)).toBe(0);
    expect(speedFromValues('2024', values)).toBe(1.5);
  });

  it('Betäubte bewegen sich nur 2024, Gepackte nie', () => {
    expect(turnSpeed('2014', 9, ['stunned'], false)).toBe(0);
    expect(turnSpeed('2024', 9, ['stunned'], false)).toBe(9);
    expect(turnSpeed('2024', 9, ['grappled'], true)).toBe(0);
  });

  it('Rast: alle Trefferwürfel, jeder heilt mindestens 1', () => {
    const c = sheet({
      class: 'Kämpfer 6',
      hp: 5,
      hpMax: 40,
      hitDice: '6W10',
      hdSpent10: 6,
      con: 1,
    });
    const left = (edition: '2014' | '2024') => restSheet(edition, c, 'long').values;
    expect(left('2014')['hdSpent10']).toBe(3);
    expect(left('2024')['hdSpent10']).toBe(0);
    const spare = { ...c, values: { ...left('2024'), hp: 5 } };
    expect(spendHitDie('2014', spare, 10, seq(1)).healed).toBe(0);
    expect(spendHitDie('2024', spare, 10, seq(1)).healed).toBe(1);
  });

  it('Verstecken, Konzentration, Hunger und SG gegen Packen', () => {
    expect(hideOutcome('2014', 12, [10, 13])).toBe(false);
    expect(hideOutcome('2024', 15, [18])).toBe(true);
    expect(hideOutcome('2024', 14, [])).toBe(false);
    expect(concentrationDc('2014', 80)).toBe(40);
    expect(concentrationDc('2024', 80)).toBe(30);
    expect(hungerLimit('2014', sheet({ con: 14 }))).toBe(5);
    expect(hungerLimit('2024', sheet({ con: 14 }))).toBe(4);
    expect(maneuverDc(sheet({ str: 16, prof: 3 }))).toBe(14);
    expect(maneuverDc(null)).toBe(10);
    expect(maneuverDc(sheet({ str: 30, class: 'HG 17' }))).toBe(24);
  });

  it('Heldische Inspiration: das neue Ergebnis gilt, bei zwei W20 nur für einen', () => {
    const plain = rerollD20('2024', rollDice('d20', seq(12)), 'inspiration', seq(4))!;
    expect(plain.total).toBe(4);
    expect(rerollD20('2014', rollDice('d20', seq(12)), 'inspiration', seq(4))!.total).toBe(12);
    const high = rerollD20('2024', rollDice('2d20kh1', seq(3, 11)), 'inspiration', seq(18))!;
    expect(high.total).toBe(18);
    const low = rerollD20('2024', rollDice('2d20kl1', seq(3, 11)), 'inspiration', seq(18))!;
    expect(low.total).toBe(11);
  });

  it('erkennt Tränke am Namen und an der Art', () => {
    const it = (name: string, note = '', kind: 'item' | 'ability' = 'item') => ({
      name,
      note,
      kind,
    });
    expect(isPotion(it('Heiltrank'))).toBe(true);
    expect(isPotion(it('Potion of Speed'))).toBe(true);
    expect(isPotion(it('Fliegen', 'Trank, selten – ein Text'))).toBe(true);
    expect(isPotion(it('Seil', 'Zubehör – wie ein Trank'))).toBe(false);
    expect(isPotion(it('Heiltrank brauen', '', 'ability'))).toBe(false);
  });
});
