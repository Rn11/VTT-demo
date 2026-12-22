import { describe, expect, it } from 'vitest';
import {
  DiceError,
  addDice,
  applyAdvantage,
  attackD20,
  countsSuccesses,
  critExpression,
  withAdvantage,
  expressionAdvantage,
  describeRoll,
  describeTerm,
  germanExpression,
  naturalD20,
  percentileOutcome,
  fieldBonus,
  fieldRollExpression,
  fieldRollTarget,
  getTemplate,
  MAX_EXPLOSIONS,
  parseDice,
  validSanityLoss,
  rollDice,
  type Rng,
} from '../src';

/** Liefert der Reihe nach die angegebenen Werte. */
const seq = (...values: number[]): Rng => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe('parseDice', () => {
  it('versteht einfache Ausdrücke', () => {
    expect(parseDice('2d6+3')).toEqual([
      { type: 'dice', sign: 1, count: 2, sides: 6, keep: null },
      { type: 'number', sign: 1, value: 3 },
    ]);
  });

  it('versteht deutsche Schreibweise, Großbuchstaben und Leerzeichen', () => {
    expect(parseDice(' 2W6 + 1 ')).toEqual(parseDice('2d6+1'));
    expect(parseDice('W20')).toEqual([{ type: 'dice', sign: 1, count: 1, sides: 20, keep: null }]);
  });

  it('versteht Prozentwürfel', () => {
    expect(parseDice('d%')).toEqual(parseDice('d100'));
  });

  it('versteht Behalten-Regeln', () => {
    expect(parseDice('4d6kh3')[0]).toMatchObject({ keep: { mode: 'high', count: 3 } });
    expect(parseDice('2d20kl1')[0]).toMatchObject({ keep: { mode: 'low', count: 1 } });
    expect(parseDice('2d20k1')[0]).toMatchObject({ keep: { mode: 'high', count: 1 } });
  });

  it('versteht mehrere Terme und Minus', () => {
    expect(parseDice('d8+d6-1')).toHaveLength(3);
    expect(parseDice('d20+-2')).toEqual(parseDice('d20-2'));
    expect(parseDice('-1+d4')[0]).toEqual({ type: 'number', sign: -1, value: 1 });
  });

  it.each([
    '',
    'abc',
    '2d',
    'd1',
    'd1001',
    '101d6',
    '2d6+',
    '3d6kh4',
    '2d6kh0',
    '60d6+60d6',
    '1d6;rm',
  ])('lehnt "%s" ab', (expr) => {
    expect(() => parseDice(expr)).toThrow(DiceError);
  });
});

describe('rollDice', () => {
  it('rechnet Summe mit Modifikator', () => {
    const r = rollDice('2d6+3', seq(4, 2));
    expect(r.total).toBe(9);
    expect(describeRoll(r)).toBe('2d6+3 → [4, 2] + 3 = 9');
  });

  it('behält die höchsten Würfel', () => {
    const r = rollDice('4d6kh3', seq(1, 5, 3, 6));
    expect(r.total).toBe(14);
    const t = r.terms[0]!;
    expect(t.type === 'dice' && t.rolls.map((d) => d.kept)).toEqual([false, true, true, true]);
  });

  it('behält bei Gleichstand den ersten Würfel', () => {
    const r = rollDice('2d20kl1', seq(7, 7));
    const t = r.terms[0]!;
    expect(t.type === 'dice' && t.rolls.map((d) => d.kept)).toEqual([true, false]);
    expect(r.total).toBe(7);
  });

  it('zieht Terme ab', () => {
    expect(rollDice('d20-2', seq(10)).total).toBe(8);
    expect(rollDice('d8-d6', seq(5, 2)).total).toBe(3);
  });

  it('bleibt mit echtem Zufall im gültigen Bereich', () => {
    const rng: Rng = (s) => 1 + Math.floor(Math.random() * s);
    for (let i = 0; i < 500; i++) {
      const t = rollDice('3d6', rng).total;
      expect(t).toBeGreaterThanOrEqual(3);
      expect(t).toBeLessThanOrEqual(18);
    }
  });
});

describe('fieldRollExpression', () => {
  it('setzt Werte ein und normalisiert Vorzeichen', () => {
    const field = getTemplate('morkborg').sections[1]!.fields[0]!;
    expect(fieldRollExpression(field, -2)).toBe('d20-2');
    expect(fieldRollExpression(field, 3)).toBe('d20+3');
    expect(fieldRollExpression(field, 'quatsch')).toBe('d20+0');
  });

  it('rechnet Attributswerte in Modifikatoren um (D&D, Shadowdark)', () => {
    const str = getTemplate('dnd5e').sections[1]!.fields[0]!;
    expect(fieldRollExpression(str, 14)).toBe('d20+2');
    expect(fieldRollExpression(str, 9)).toBe('d20-1');
    expect(fieldRollExpression(str, 10)).toBe('d20+0');
    expect(fieldRollExpression(str, '')).toBe('d20+0');
    const sdDex = getTemplate('shadowdark').sections[1]!.fields[1]!;
    expect(fieldRollExpression(sdDex, 18)).toBe('d20+4');
  });

  it('nutzt feste Ausdrücke ohne Platzhalter', () => {
    const field = getTemplate('coc7').sections[1]!.fields[0]!;
    expect(fieldRollExpression(field, 50)).toBe('d100');
    expect(field.under).toBe(true);
  });
});

describe('Attribute und Fertigkeiten', () => {
  const dnd = getTemplate('dnd5e').sections.flatMap((s) => s.fields);
  const f = (key: string) => dnd.find((x) => x.key === key)!;

  it('würfelt Attribute mit Modifikator', () => {
    expect(fieldRollExpression(f('str'), 16)).toBe('d20+3');
    expect(fieldRollExpression(f('str'), 9)).toBe('d20-1');
    expect(fieldRollExpression(f('str'), '')).toBe('d20+0');
    expect(fieldBonus(f('dex'), 10)).toBe(0);
  });

  it('nutzt Grundattribut, solange Fertigkeit leer ist', () => {
    const values = { dex: 14, stealth: '' };
    expect(fieldRollExpression(f('stealth'), '', values)).toBe('d20+2');
    expect(fieldRollExpression(f('stealth'), 5, values)).toBe('d20+5');
    expect(fieldRollExpression(f('init'), undefined, values)).toBe('d20+2');
    expect(fieldRollExpression(f('saveWis'), '', { wis: 8 })).toBe('d20-1');
  });

  it('jede D&D-Fertigkeit verweist auf ein vorhandenes Attribut', () => {
    for (const x of dnd) if (x.base) expect(dnd.some((y) => y.key === x.base && y.mod)).toBe(true);
  });

  it('Delta Green würfelt gegen Wert × 5', () => {
    const str = getTemplate('deltagreen').sections[1]!.fields[0]!;
    expect(fieldRollExpression(str, 12)).toBe('d100');
    expect(fieldRollTarget(str, 12)).toBe(60);
    expect(fieldRollTarget(getTemplate('coc7').sections[1]!.fields[0]!, 55)).toBe(55);
    expect(fieldRollTarget(f('str'), 12)).toBeNull();
  });
});

describe('Klartext fürs Protokoll', () => {
  it('schreibt Ausdrücke auf Deutsch', () => {
    expect(germanExpression('2d6+3')).toBe('2W6+3');
    expect(germanExpression('d%')).toBe('W100');
    expect(germanExpression('4d6kh3')).toBe('4W6kh3');
    expect(germanExpression('2w6+2')).toBe('2W6+2');
  });

  it('beschreibt Behalten-Regeln', () => {
    const t = rollDice('4d6kh3', seq(1, 2, 3, 4)).terms[0]!;
    expect(t.type === 'dice' && describeTerm(t)).toBe('4W6, die 3 höchsten zählen');
    const adv = rollDice('2d20kl1', seq(5, 9)).terms[0]!;
    expect(adv.type === 'dice' && describeTerm(adv)).toBe('2W20, der niedrigste zählt');
    const plain = rollDice('d10', seq(5)).terms[0]!;
    expect(plain.type === 'dice' && describeTerm(plain)).toBe('W10');
  });

  it('bewertet Prozentwürfe', () => {
    expect(percentileOutcome(9, 45)).toBe('extreme');
    expect(percentileOutcome(22, 45)).toBe('hard');
    expect(percentileOutcome(45, 45)).toBe('regular');
    expect(percentileOutcome(46, 45)).toBe('failure');
    expect(percentileOutcome(100, 90)).toBe('fumble');
    expect(percentileOutcome(97, 40)).toBe('fumble');
    expect(percentileOutcome(97, 60)).toBe('failure');
  });

  it('erkennt natürliche 20 und 1', () => {
    expect(naturalD20(rollDice('d20+5', seq(20)))).toBe(20);
    expect(naturalD20(rollDice('W20', seq(1)))).toBe(1);
    expect(naturalD20(rollDice('2d20kh1', seq(3, 20)))).toBe(20);
    expect(naturalD20(rollDice('d20', seq(12)))).toBeNull();
    expect(naturalD20(rollDice('2d20', seq(20, 20)))).toBeNull();
    expect(naturalD20(rollDice('d12', seq(12)))).toBeNull();
  });
});

describe('applyAdvantage', () => {
  it('macht aus dem ersten einzelnen W20 zwei Würfel', () => {
    expect(applyAdvantage('d20+5', 'advantage')).toBe('2d20kh1+5');
    expect(applyAdvantage('W20-1', 'disadvantage')).toBe('2d20kl1-1');
    expect(applyAdvantage('3+1d20', 'advantage')).toBe('3+2d20kh1');
  });
  it('lässt andere Ausdrücke unverändert', () => {
    expect(applyAdvantage('d20+5', 'normal')).toBe('d20+5');
    expect(applyAdvantage('2d20kh1', 'advantage')).toBe('2d20kh1');
    expect(applyAdvantage('d100', 'advantage')).toBe('d100');
    expect(applyAdvantage('d200', 'advantage')).toBe('d200');
    expect(applyAdvantage('2d6+3', 'disadvantage')).toBe('2d6+3');
  });
});

/** Augen je Würfel des ersten Terms, durchgestrichene in Klammern. */
const faces = (r: ReturnType<typeof rollDice>): string => {
  const t = r.terms[0]!;
  return t.type === 'dice' ? t.rolls.map((d) => (d.kept ? d.value : `(${d.value})`)).join(' ') : '';
};

describe('Würfel für mehr Systeme (#117)', () => {
  it('explodierende Würfel werfen bei der höchsten Augenzahl weiter', () => {
    const r = rollDice('3W6!', seq(6, 6, 2, 1, 5));
    expect(faces(r)).toBe('6 6 2 1 5');
    expect(r.total).toBe(20);
  });

  it('begrenzt das Explodieren, auch wenn immer das Höchste fällt', () => {
    const r = rollDice('2d2!+2d2!', (sides) => sides);
    expect(r.total).toBe((4 + MAX_EXPLOSIONS) * 2);
  });

  it('Wiederwurf ersetzt niedrige Augen genau einmal', () => {
    const r = rollDice('2W6r1', seq(1, 1, 4));
    expect(faces(r)).toBe('(1) 1 4');
    expect(r.total).toBe(5);
    expect(rollDice('2d6r2', seq(2, 6, 3)).total).toBe(9);
  });

  it.each([
    ['6d10>=8', 2],
    ['6d10>8', 1],
    ['6d10<=2', 2],
    ['6d10<2', 1],
    ['6d10=8', 1],
    ['6d10≥8+1', 3],
  ])('zählt Erfolge: %s', (expr, total) => {
    expect(rollDice(expr, seq(1, 2, 5, 7, 8, 10)).total).toBe(total);
  });

  it('erkennt Erfolgs-Würfe', () => {
    expect(countsSuccesses(rollDice('6W10>=8+1', seq(9)))).toBe(true);
    expect(countsSuccesses(rollDice('6W10>=8+W6', seq(9)))).toBe(false);
    expect(countsSuccesses(rollDice('7', seq(1)))).toBe(false);
  });

  it('verbindet Regeln in fester Folge, egal wie sie geschrieben sind', () => {
    const values = [1, 6, 3, 5] as const;
    const a = rollDice('2d6r1!kh2>=5', seq(...values));
    const b = rollDice('2d6>=5kh2!r1', seq(...values));
    expect(faces(a)).toBe('(1) 6 3 5');
    expect(a.total).toBe(2);
    expect(b.total).toBe(a.total);
  });

  it('rechnet Klammern und Malnehmen', () => {
    expect(rollDice('(1W8+3)*2', seq(5)).total).toBe(16);
    expect(rollDice('2*(1d8-3)', seq(5)).total).toBe(4);
    expect(rollDice('20-(1d4+1)', seq(3)).total).toBe(16);
    expect(rollDice('-(2-(d6+1))', seq(3)).total).toBe(2);
    expect(rollDice('(1-3)×d6', seq(3)).total).toBe(-6);
    expect(rollDice('2d6*0', seq(3)).total).toBe(0);
  });

  it('behält Klammern im angezeigten Ausdruck', () => {
    const r = rollDice('(1W8 + 3) * 2', seq(5));
    expect(germanExpression(r.expression)).toBe('(1W8+3)*2');
    expect(describeRoll(r)).toBe('(1w8+3)*2 → [5] × 2 + 6 = 16');
  });

  it.each([
    'd6*d6',
    '(d6',
    'd6)',
    '()',
    '2(d6)',
    '(2)d6',
    'd6**2',
    'd6!!',
    'd6r6',
    'd6r0',
    'd6r1r2',
    'd6>=7',
    'd6>=0',
    'd6>=',
    'd6=>5',
    '1000000*2',
    '(60d6)+60d6',
  ])('lehnt "%s" ab', (expr) => {
    expect(() => parseDice(expr)).toThrow(DiceError);
  });

  it('kommt mit tief geschachtelten Klammern zurecht', () => {
    expect(rollDice(`${'('.repeat(98)}d6${')'.repeat(98)}`, seq(4)).total).toBe(4);
  });

  it('natürliche 20/1 trotz Explodieren und Wiederwurf', () => {
    expect(naturalD20(rollDice('d20!+5', seq(20, 7)))).toBe(20);
    expect(naturalD20(rollDice('d20r1', seq(1, 9)))).toBeNull();
    expect(naturalD20(rollDice('d20r1', seq(1, 1)))).toBe(1);
    expect(attackD20(rollDice('d20!', seq(20, 7)))).toBe(20);
  });

  it('Behalten vergleicht Würfel samt ihren Zusatzwürfeln', () => {
    const r = rollDice('2d20kl1!', seq(20, 3, 15));
    expect(faces(r)).toBe('(20) (3) 15');
    expect(r.total).toBe(15);
    expect(attackD20(r)).toBe(15);
  });

  it.each(['1d20>=1+14', '1d20*0+15', '(d20+1)*2'])(
    'kein Angriffswurf, wenn der W20 das Ergebnis nicht trägt: %s',
    (expr) => {
      expect(attackD20(rollDice(expr, seq(9)))).toBeNull();
    },
  );

  it('Vorteil, kritische Treffer und Zauberskalierung lassen die Regeln stehen', () => {
    expect(applyAdvantage('(d20r1+2)*2', 'advantage')).toBe('(2d20kh1r1+2)*2');
    expect(withAdvantage('(2d20kh1+2)*2', 'normal')).toBe('(1d20+2)*2');
    expect(expressionAdvantage('2d20r1kh1')).toBe('advantage');
    expect(withAdvantage('2d20r1!kh1+2', 'disadvantage')).toBe('2d20kl1r1!+2');
    expect(critExpression('2d6r2!+3')).toBe('4d6r2!+3');
    expect(critExpression('(1d8+3)*2')).toBe('2d8*2+6');
    expect(addDice('2d6!', '1d6', 2)).toBe('2d6!+2d6');
  });

  it('beschreibt die Regeln', () => {
    const text = (expr: string) => {
      const t = rollDice(expr, seq(3)).terms[0]!;
      return t.type === 'dice' ? describeTerm(t) : '';
    };
    expect(text('3d6!')).toBe('3W6, 6 würfelt weiter');
    expect(text('2d6r2*2')).toBe('2W6, 1 bis 2 wird einmal neu gewürfelt, mal 2');
    expect(text('6d10>=8')).toBe('6W10, Erfolg ab 8');
  });

  it('Stabilitätsverlust ohne Explodieren und Erfolge', () => {
    expect(validSanityLoss('1d6+1')).toBe(true);
    expect(validSanityLoss('1d6!')).toBe(false);
    expect(validSanityLoss('3d6>=5')).toBe(false);
  });
});
