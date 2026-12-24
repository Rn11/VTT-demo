import { describe, expect, it } from 'vitest';
import {
  effectiveHpMax,
  exhaustedExpression,
  exhaustionDisadvantage,
  exhaustionEffects,
  exhaustionHpClamp,
  exhaustionLevel,
  exhaustionSpeed,
  restSheet,
  saveExpression,
  sheetRollKind,
  speedFromValues,
} from '../src';

describe('Erschöpfung (D&D 5e)', () => {
  it('liest die Stufe 0–6 aus dem Bogen', () => {
    expect(exhaustionLevel({})).toBe(0);
    expect(exhaustionLevel({ exhaustion: '3' })).toBe(3);
    expect(exhaustionLevel({ exhaustion: 9 })).toBe(6);
    expect(exhaustionLevel({ exhaustion: -2 })).toBe(0);
  });

  it('nennt die Wirkungen kumulativ', () => {
    expect(exhaustionEffects(0)).toEqual([]);
    expect(exhaustionEffects(3)).toEqual(['checks', 'speedHalf', 'attacksSaves']);
    expect(exhaustionEffects(6)).toHaveLength(6);
  });

  it('gibt Nachteil bei Attributswürfen ab 1, bei Angriffen/Rettungen ab 3', () => {
    expect(exhaustionDisadvantage('2014', 1, 'check')).toBe(true);
    expect(exhaustionDisadvantage('2014', 2, 'attack')).toBe(false);
    expect(exhaustionDisadvantage('2014', 2, 'save')).toBe(false);
    expect(exhaustionDisadvantage('2014', 3, 'save')).toBe(true);
  });

  it('baut Nachteil in den Ausdruck ein, gewählter Vorteil hebt ihn auf', () => {
    expect(exhaustedExpression('2014', 'd20+3', 1, 'check')).toBe('2d20kl1+3');
    expect(exhaustedExpression('2014', '2d20kh1+3', 1, 'check')).toBe('1d20+3');
    expect(exhaustedExpression('2014', 'd20+3', 2, 'attack')).toBe('d20+3');
  });

  it('Rettungswurf mit Erschöpfung 3 hat Nachteil, Ausweichen hebt ihn auf', () => {
    const c = { templateId: 'dnd5e', values: { dex: 14, exhaustion: 3 } };
    expect(saveExpression('2014', c, 'dex')).toBe('2d20kl1+2');
    expect(saveExpression('2014', c, 'dex', 'advantage')).toBe('d20+2');
    expect(saveExpression('2014', { ...c, values: { dex: 14 } }, 'dex')).toBe('d20+2');
  });

  it('halbiert die Bewegung ab 2, ab 5 keine', () => {
    expect(exhaustionSpeed('2014', 9, 1)).toBe(9);
    expect(exhaustionSpeed('2014', 9, 2)).toBe(4.5);
    expect(exhaustionSpeed('2014', 9, 5)).toBe(0);
    expect(speedFromValues('2014', { speed: 9, exhaustion: 2 })).toBe(4.5);
  });

  it('halbiert das TP-Maximum ab 4 und senkt zu hohe TP', () => {
    expect(effectiveHpMax('2014', { hpMax: 21, exhaustion: 3 })).toBe(21);
    expect(effectiveHpMax('2014', { hpMax: 21, exhaustion: 4 })).toBe(10);
    expect(exhaustionHpClamp('2014', { hp: 18, hpMax: 21, exhaustion: 4 })).toEqual({ hp: 10 });
    expect(exhaustionHpClamp('2014', { hp: 8, hpMax: 21, exhaustion: 4 })).toEqual({});
  });

  it('lange Rast heilt bis zum Maximum nach dem Abbau', () => {
    const c = {
      templateId: 'dnd5e',
      values: { hp: 3, hpMax: 20, exhaustion: 5, class: 'Kämpfer 1' },
      items: [],
    };
    const { values: v } = restSheet('2014', c, 'long');
    expect(v).toMatchObject({ exhaustion: 4, hp: 10 });
  });

  it('erkennt die Art des Bogenwurfs', () => {
    expect(sheetRollKind({ key: 'saveDex', roll: 'd20+@' })).toBe('save');
    expect(sheetRollKind({ key: 'stealth', roll: 'd20+@' })).toBe('check');
    expect(sheetRollKind({ key: 'san', roll: 'd100' })).toBeUndefined();
  });
});
