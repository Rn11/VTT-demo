import { afterEach, describe, expect, it } from 'vitest';
import {
  fieldRollExpression,
  formulaIssues,
  migrateValues,
  optionName,
  parseFormula,
  registerTemplates,
  sheetTemplateSchema,
  valueNumber,
  withComputed,
  type SheetField,
  type SheetTemplate,
} from '../src';

const num = (key: string, f: Partial<SheetField> = {}): SheetField => ({
  key,
  label: key,
  type: 'number',
  ...f,
});
const template = (...fields: SheetField[]): SheetTemplate => ({
  id: 'tpl-f',
  name: 'Rechnen',
  sections: [{ title: 'Werte', fields }],
});
const valid = (...fields: SheetField[]) =>
  sheetTemplateSchema.safeParse(template(...fields)).success;
const calc = (source: string, values: Record<string, number> = {}) =>
  parseFormula(source)?.run((key) => values[key] ?? 0);

afterEach(() => registerTemplates('a', []));

describe('Rechner', () => {
  it.each([
    ['1 + 2 * 3', 7],
    ['(1 + 2) × 3', 9],
    ['10 - 2 - 3', 5],
    ['16 / 4 / 2', 2],
    ['-3 + 1', -2],
    ['--2', 2],
    ['5 / 2', 2],
    ['-5 / 2', -3],
    ['0.5 * 3', 1],
    ['aufrunden(5/2)', 3],
    ['Runden(2.5)', 3],
    ['min(4; 2, 3) + max(1; 7)', 9],
    ['7 − 2', 5],
    ['max(2*1,5; 1)', 3],
    ['100 * 1.15', 115],
    ['aufrunden(1.1 * 10)', 11],
  ])('rechnet %s = %d', (source, result) => {
    expect(calc(source)).toBe(result);
  });

  it('nimmt Werte anderer Felder', () => {
    expect(calc('@{x_kraft}/2 + 3', { x_kraft: 15 })).toBe(10);
    expect(parseFormula('@{a} + @{b} * @{a}')!.refs).toEqual(['a', 'b']);
  });

  it.each([
    '',
    '1 +',
    '(1',
    '1 2',
    '@',
    '@{}',
    '2 ** 3',
    'min()',
    'min(1,5)',
    'runden(1; 2)',
    'alert(1)',
  ])('lehnt %j ab', (source) => {
    expect(parseFormula(source)).toBeNull();
  });

  it.each(['constructor(1)', 'toString(1)', 'a.b', 'x[0]', '`1`', '1;2'])(
    'führt keinen Code aus: %s',
    (source) => {
      expect(parseFormula(source)).toBeNull();
    },
  );

  it('liefert nichts bei Teilen durch 0 und zu großen Zahlen', () => {
    expect(calc('1 / 0')).toBeNull();
    expect(calc('0 / 0')).toBeNull();
    expect(calc('999999 * 999999')).toBeNull();
    expect(Object.is(calc('0 * -1'), 0)).toBe(true);
  });

  it('verträgt sehr tiefe Klammern und überlange Formeln', () => {
    expect(calc('('.repeat(149) + '1' + ')'.repeat(149))).toBe(1);
    expect(parseFormula('1+'.repeat(200) + '1')).toBeNull();
  });
});

describe('Werte als Zahl', () => {
  it.each([
    [true, 1],
    [false, 0],
    ['Geübt = 2', 2],
    ['Schwach = -1', -1],
    ['8', 8],
    ['Mensch', 0],
    ['', 0],
    [undefined, 0],
  ])('%j zählt %d', (value, n) => {
    expect(valueNumber(value)).toBe(n);
  });

  it('zeigt Einträge ohne ihre Zahl', () => {
    expect(optionName('Geübt = 2')).toBe('Geübt');
    expect(optionName('Mensch')).toBe('Mensch');
  });
});

describe('Aufbau prüfen', () => {
  it('nimmt Formeln, Verweise in Würfen und Auswahlfelder an', () => {
    expect(
      valid(
        num('x_kraft'),
        { key: 'x_rang', label: 'Rang', type: 'select', options: ['Neu', 'Geübt = 2'] },
        num('x_kampf', { formula: '@{x_kraft}/2 + @{x_rang}', roll: 'W20+@+@{x_kraft}' }),
        { key: 'hp', label: 'LP', type: 'bar', formula: '@{x_kraft}*2' },
        num('ac', { formula: '10 + @{x_kampf} + @{hpMax}' }),
      ),
    ).toBe(true);
  });

  it.each([
    ['LP rechnet niemand aus', [num('hp', { formula: '5' })]],
    ['Text rechnet nicht', [{ ...num('x_text'), type: 'text' as const, formula: '5' }]],
    ['unbekanntes Feld', [num('x_eins', { formula: '@{x_zwei}' })]],
    ['unbekanntes Feld im Wurf', [num('x_eins', { roll: 'd20+@{x_zwei}' })]],
    ['Verweis auf Text', [num('x_eins', { formula: '@{x_text}' }), { ...num('x_text'), type: 'text' as const }]], // prettier-ignore
    ['Auswahl ohne Einträge', [{ ...num('x_rang'), type: 'select' as const }]],
    ['doppelter Eintrag', [{ ...num('x_rang'), type: 'select' as const, options: ['A = 1', 'A = 2'] }]], // prettier-ignore
    ['Einträge ohne Auswahl', [num('x_eins', { options: ['A'] })]],
  ])('lehnt ab: %s', (_, fields) => {
    expect(valid(...fields)).toBe(false);
  });

  it('meldet Kreise nur bei den Feldern, die darin stecken', () => {
    const issues = formulaIssues([
      num('x_eins', { formula: '@{x_zwei}' }),
      num('x_zwei', { formula: '@{x_eins}+1' }),
      num('x_drei', { formula: '@{x_eins}' }),
      num('x_vier', { formula: '@{x_vier}' }),
      { key: 'x_bar1', label: 'B', type: 'bar', formula: '@{x_bar1}' },
    ]);
    expect([...issues]).toEqual([
      ['x_eins', 'cycle'],
      ['x_zwei', 'cycle'],
      ['x_vier', 'cycle'],
    ]);
  });
});

describe('Bogen ausrechnen', () => {
  it('rechnet in der richtigen Reihenfolge und überschreibt Eingetragenes', () => {
    registerTemplates('a', [
      template(
        num('ac', { formula: '10 + @{x_kampf}' }),
        num('x_kampf', { formula: '@{x_kraft}/2 + @{x_rang} + @{x_schild}' }),
        num('x_kraft'),
        { key: 'x_rang', label: 'Rang', type: 'select', options: ['Geübt = 2'] },
        { key: 'x_schild', label: 'Schild', type: 'check' },
        num('x_teil', { formula: '1/@{x_null}' }),
        num('x_null'),
      ),
    ]);
    const values = { x_kraft: 7, x_rang: 'Geübt = 2', x_schild: true, ac: 99 };
    expect(withComputed('tpl-f', values)).toEqual({ ...values, x_kampf: 6, ac: 16, x_teil: '' });
    expect(values.ac).toBe(99);
  });

  it('lässt Bögen ohne Formeln unverändert', () => {
    const values = { str: 10 };
    expect(withComputed('dnd5e', values)).toBe(values);
  });

  it('setzt mehrere Felder in den Wurf ein', () => {
    const field = num('x_kampf', { roll: 'd20 + @ + @{x_kraft} - @{x_last}' });
    const roll = fieldRollExpression(field, 3, { x_kraft: -2, x_last: -1 });
    expect(roll!.replaceAll(' ', '')).toBe('d20+3+-2--1');
  });

  it('eine geänderte Zahl im Eintrag behält die Auswahl', () => {
    const rank = (options: string[]) => ({
      key: 'x_rang',
      label: 'Rang',
      type: 'select' as const,
      options,
    });
    const next = migrateValues(
      template(rank(['Geübt = 2'])),
      { name: 'R', sections: [{ title: 'W', fields: [rank(['Geübt = 3'])] }] },
      { x_rang: 'Geübt = 2' },
    );
    expect(next).toEqual({ x_rang: 'Geübt = 3' });
  });
});
