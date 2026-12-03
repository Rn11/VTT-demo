import { describe, expect, it } from 'vitest';
import {
  adjacent,
  autoCrit,
  combineAdvantage,
  conditionAdvantage,
  expressionAdvantage,
  withAdvantage,
} from '../src/advantage';

describe('conditionAdvantage', () => {
  it('vergifteter Angreifer: Nachteil; unsichtbarer: Vorteil', () => {
    expect(conditionAdvantage(['poisoned'], null)).toEqual([
      { condition: 'poisoned', side: 'attacker', effect: 'disadvantage' },
    ]);
    expect(conditionAdvantage(['invisible'], null)[0]!.effect).toBe('advantage');
  });

  it('gelähmtes Ziel: Vorteil; unsichtbares Ziel: Nachteil', () => {
    const t = (conditions: ('paralyzed' | 'invisible')[]) =>
      conditionAdvantage([], { conditions, close: null }).map((s) => s.effect);
    expect(t(['paralyzed'])).toEqual(['advantage']);
    expect(t(['invisible'])).toEqual(['disadvantage']);
  });

  it('liegendes Ziel: Vorteil aus nächster Nähe, sonst Nachteil, unbekannt nichts', () => {
    const prone = (close: boolean | null) =>
      conditionAdvantage([], { conditions: ['prone'], close }).map((s) => s.effect);
    expect(prone(true)).toEqual(['advantage']);
    expect(prone(false)).toEqual(['disadvantage']);
    expect(prone(null)).toEqual([]);
  });

  it('ignoriert Zustände ohne Wirkung auf Angriffe', () => {
    expect(
      conditionAdvantage(['bleeding', 'blessed'], { conditions: ['burning'], close: true }),
    ).toEqual([]);
  });
});

describe('combineAdvantage', () => {
  const adv = { condition: 'invisible', side: 'attacker', effect: 'advantage' } as const;
  const dis = { condition: 'poisoned', side: 'attacker', effect: 'disadvantage' } as const;
  it('Vorteil und Nachteil heben sich auf, egal wie viele', () => {
    expect(combineAdvantage('normal', [adv])).toBe('advantage');
    expect(combineAdvantage('normal', [dis, dis])).toBe('disadvantage');
    expect(combineAdvantage('normal', [adv, dis, dis])).toBe('normal');
    expect(combineAdvantage('advantage', [dis])).toBe('normal');
    expect(combineAdvantage('disadvantage', [])).toBe('disadvantage');
  });
});

describe('Ausdruck umbauen', () => {
  it('erkennt manuellen Vorteil/Nachteil', () => {
    expect(expressionAdvantage('2d20kh1+5')).toBe('advantage');
    expect(expressionAdvantage('2W20kl1+5')).toBe('disadvantage');
    expect(expressionAdvantage('1d20+5')).toBe('normal');
    expect(expressionAdvantage('4d20kh1')).toBe('normal');
  });

  it('baut auf einen W20 zurück und setzt den neuen Modus', () => {
    expect(withAdvantage('2d20kh1+5', 'disadvantage')).toBe('2d20kl1+5');
    expect(withAdvantage('2d20kh1+5', 'normal')).toBe('1d20+5');
    expect(withAdvantage('d20+3', 'advantage')).toBe('2d20kh1+3');
    expect(withAdvantage('2d6+3', 'advantage')).toBe('2d6+3');
  });
});

describe('Nähe und Auto-Krit', () => {
  const g = 50;
  it('direkt daneben (auch diagonal), zwei Felder weg nicht', () => {
    const a = { x: 0, y: 0, size: 1 };
    expect(adjacent(a, { x: g, y: g, size: 1 }, g)).toBe(true);
    expect(adjacent(a, { x: 2 * g, y: 0, size: 1 }, g)).toBe(false);
    // Große Figur (2×2) reicht weiter.
    expect(adjacent(a, { x: 1.5 * g, y: 0, size: 2 }, g)).toBe(true);
  });

  it('Krit nur aus nächster Nähe gegen gelähmt/bewusstlos', () => {
    expect(autoCrit(['paralyzed'], true)).toBe(true);
    expect(autoCrit(['unconscious'], false)).toBe(false);
    expect(autoCrit(['stunned'], true)).toBe(false);
    expect(autoCrit(['unconscious'], null)).toBe(false);
  });
});
