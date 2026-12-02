import { describe, expect, it } from 'vitest';
import { rollDice } from '@vtt/shared';
import { rollDrama } from '../src/lib/rollDrama';

const fixed = (v: number) => () => v;
const roll = (expr: string, v: number, target: number | null = null) => ({
  kind: 'roll' as const,
  roll: rollDice(expr, fixed(v)),
  target,
});

describe('rollDrama', () => {
  it('erkennt natürliche 20 und 1 beim W20', () => {
    expect(rollDrama(roll('1d20+5', 20))).toBe('crit');
    expect(rollDrama(roll('1d20+5', 1))).toBe('fumble');
    expect(rollDrama(roll('1d20+5', 12))).toBeNull();
    expect(rollDrama(roll('2d6', 6))).toBeNull();
  });

  it('erkennt extremen Erfolg und Patzer beim Prozentwurf', () => {
    expect(rollDrama(roll('1d100', 5, 50))).toBe('crit');
    expect(rollDrama(roll('1d100', 100, 50))).toBe('fumble');
    expect(rollDrama(roll('1d100', 40, 50))).toBeNull();
  });

  it('ignoriert Chat-Nachrichten', () => {
    expect(rollDrama({ kind: 'chat', roll: null, target: null })).toBeNull();
  });
});
