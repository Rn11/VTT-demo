import { describe, expect, it } from 'vitest';
import {
  acFromValues,
  attackD20,
  attackOutcome,
  critExpression,
  damagedTargets,
  hasD20,
  pairedDamage,
} from '../src/attack';
import { rollDice } from '../src/dice';

describe('attackOutcome', () => {
  it('vergleicht mit der RK, natürliche 20 kritisch, natürliche 1 daneben', () => {
    expect(attackOutcome(15, null, 15)).toBe('hit');
    expect(attackOutcome(14, null, 15)).toBe('miss');
    expect(attackOutcome(3, 20, 30)).toBe('crit');
    expect(attackOutcome(30, 1, 5)).toBe('miss');
    expect(attackOutcome(12, null, null)).toBe('unknown');
  });
});

describe('critExpression', () => {
  it('verdoppelt Würfel, nicht Boni', () => {
    expect(critExpression('1d8+3')).toBe('2d8+3');
    expect(critExpression('2d6+1d4-1')).toBe('4d6+2d4-1');
    expect(critExpression('W12')).toBe('2d12');
  });
});

describe('acFromValues', () => {
  it('liest Zahl oder Text, sonst null', () => {
    expect(acFromValues({ ac: 15 })).toBe(15);
    expect(acFromValues({ ac: '13 (Lederrüstung)' })).toBe(13);
    expect(acFromValues({ ac: '' })).toBeNull();
    expect(acFromValues({})).toBeNull();
  });
});

describe('pairedDamage', () => {
  const rolls = [
    { label: 'Krummsäbel', expression: 'd20+4' },
    { label: 'Krummsäbel ⚔', expression: '1d6+2' },
    { label: 'Netz', expression: 'd20+2' },
    { label: 'Heimlichkeit', expression: 'd20+6' },
  ];
  it('findet den Schaden zum Angriff', () => {
    expect(pairedDamage(rolls, 0)).toBe('1d6+2');
    expect(pairedDamage(rolls, 1)).toBeUndefined();
    expect(pairedDamage(rolls, 2)).toBeUndefined();
    expect(pairedDamage(rolls, 3)).toBeUndefined();
  });
  it('erkennt W20-Würfe', () => {
    expect(hasD20('2d20kh1+5')).toBe(true);
    expect(hasD20('W20')).toBe(true);
    expect(hasD20('d200')).toBe(false);
    expect(hasD20('1d6')).toBe(false);
  });
});

describe('damagedTargets', () => {
  it('nimmt alle außer Fehlschlägen', () => {
    const t = (outcome: 'hit' | 'miss' | 'crit' | 'unknown') => ({
      tokenId: outcome,
      name: outcome,
      ac: null,
      outcome,
    });
    const ids = damagedTargets({
      targets: [t('hit'), t('miss'), t('crit'), t('unknown')],
      damage: null,
      crit: false,
    }).map((x) => x.tokenId);
    expect(ids).toEqual(['hit', 'crit', 'unknown']);
  });
});

describe('attackD20', () => {
  const roll = (expression: string, values: number[]) =>
    rollDice(expression, () => values.shift()!);
  it('liefert den gezählten W20, sonst null', () => {
    expect(attackD20(roll('d20+5', [17]))).toBe(17);
    expect(attackD20(roll('2d20kh1+3', [4, 19]))).toBe(19);
    expect(attackD20(roll('15', []))).toBeNull();
    // Zusatzwürfel (Segnen +W4) stören nicht.
    expect(attackD20(roll('d20+d4', [10, 2]))).toBe(10);
    expect(attackD20(roll('2d20', [3, 4]))).toBeNull();
  });
});
