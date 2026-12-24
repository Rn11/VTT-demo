import { afterEach, describe, expect, it } from 'vitest';
import {
  TEMPLATE_FIELDS_MAX,
  checkFields,
  checkRoll,
  clientMessage,
  fieldRollExpression,
  getTemplate,
  isTemplateId,
  layoutOfDraft,
  lostFields,
  migrateValues,
  normalizeTemplates,
  registerTemplates,
  sheetTemplateSchema,
  rollDice,
  targetOutcome,
  templatesOf,
  type SheetField,
  type SheetTemplate,
  type TemplateDraft,
} from '../src';

const field = (f: Partial<SheetField> = {}): SheetField => ({
  key: 'x_kraft',
  label: 'Kraft',
  type: 'number',
  ...f,
});
const template = (...fields: SheetField[]): SheetTemplate => ({
  id: 'tpl-1',
  name: 'Eigenes System',
  sections: [{ title: 'Werte', fields }],
});
const draft = (...fields: TemplateDraft['sections'][number]['fields']): TemplateDraft => ({
  name: 'Eigenes System',
  sections: [{ title: 'Werte', fields }],
});
const valid = (...fields: SheetField[]) =>
  sheetTemplateSchema.safeParse(template(...fields)).success;

afterEach(() => {
  registerTemplates('a', []);
  registerTemplates('b', []);
});

describe('Aufbau prüfen', () => {
  it('nimmt eigene und verknüpfte Felder an', () => {
    expect(
      valid(
        field({ roll: 'W20+@', mod: true }),
        field({ key: 'x_mut1', roll: '@W6' }),
        field({ key: 'x_wissen', roll: 'd100', under: true }),
        field({ key: 'hp', type: 'bar' }),
        field({ key: 'init', roll: 'd20+@' }),
      ),
    ).toBe(true);
  });

  it.each(['exhaustion', 'darkvision', 'str', 'xp', '__proto__', 'constructor', 'x_', 'X_kraft'])(
    'lehnt den Schlüssel %s ab: keine Regelautomatik aus eigenen Feldern',
    (key) => {
      expect(valid(field({ key }))).toBe(false);
    },
  );

  it('lehnt doppelt belegte Werte ab, auch das Maximum eines Balkens', () => {
    expect(valid(field(), field())).toBe(false);
    expect(valid(field({ key: 'hp', type: 'bar' }), field({ key: 'hpMax' }))).toBe(false);
    expect(valid(field({ key: 'hp' }), field({ key: 'hpMax' }))).toBe(true);
  });

  it.each([
    { roll: 'W20+@+@' },
    { roll: 'quatsch' },
    { roll: 'd20', type: 'text' as const },
    { mod: true },
    { roll: 'd20', mod: true },
    { roll: 'd20+@', mod: true, under: true },
    // Initiative würfelt der Kampf ungefragt: muss auch mit leerem Feld lesbar sein.
    { key: 'init', roll: '@d6' },
    { key: 'init', roll: 'd20', under: true },
    { key: 'ac', type: 'bar' as const },
  ])('lehnt unpassende Würfe und Verknüpfungen ab: %o', (f) => {
    expect(valid(field(f))).toBe(false);
  });

  it('begrenzt die Zahl der Felder über alle Abschnitte', () => {
    const fields = Array.from({ length: TEMPLATE_FIELDS_MAX }, (_, i) =>
      field({ key: `x_feld${i}` }),
    );
    expect(valid(...fields)).toBe(true);
    const more = { ...template(...fields), id: 'tpl-2' };
    const extra = { title: 'Mehr', fields: [field({ key: 'x_eins' })] };
    expect(
      sheetTemplateSchema.safeParse({ ...more, sections: [...more.sections, extra] }).success,
    ).toBe(false);
    expect(valid()).toBe(false);
  });

  it('Speichern-Nachricht mit größter Vorlage passt in die WebSocket-Grenze', () => {
    const fields = Array.from({ length: TEMPLATE_FIELDS_MAX }, (_, i) =>
      field({ key: `x_feld${i}`, label: 'Ä'.repeat(60), roll: 'd20+@'.padEnd(60), mod: true }),
    );
    const msg = { type: 'sheetTemplate.save', id: null, draft: draft(...fields) };
    expect(clientMessage.safeParse(msg).success).toBe(true);
    // Umlaute belegen in UTF-8 zwei Byte.
    const bytes = [...JSON.stringify(msg)].reduce((n, ch) => n + (ch > '\x7f' ? 2 : 1), 0);
    expect(bytes).toBeLessThan(64 * 1024);
  });

  it('liest Gespeichertes und lässt Unbrauchbares weg', () => {
    const good = template(field());
    expect(normalizeTemplates([good, { id: 'kaputt' }, null])).toEqual([good]);
    expect(normalizeTemplates('nein')).toEqual([]);
  });
});

describe('Anmeldung', () => {
  it('getTemplate und Proben kennen eigene Vorlagen; je Abenteuer getrennt', () => {
    const own = template(field({ roll: 'd20+@' }), field({ key: 'x_text1', type: 'text' }));
    registerTemplates('a', [own]);
    expect(getTemplate('tpl-1')).toBe(own);
    expect(templatesOf('b')).toEqual([]);
    expect(isTemplateId('tpl-1')).toBe(false);
    expect(checkFields('tpl-1').map((f) => f.key)).toEqual(['x_kraft']);
    const sheet = { templateId: 'tpl-1', values: { x_kraft: 3 }, items: [] };
    expect(checkRoll('2014', sheet, 'x_kraft')).toEqual({ expression: 'd20+3', target: null });
    registerTemplates('a', []);
    expect(getTemplate('tpl-1').id).toBe('free');
  });

  it('Erfolgsstufen gibt es nur beim W100', () => {
    expect(
      targetOutcome(
        rollDice('d20', () => 2),
        15,
      ),
    ).toBe('regular');
    expect(
      targetOutcome(
        rollDice('d20', () => 16),
        15,
      ),
    ).toBe('failure');
    expect(
      targetOutcome(
        rollDice('d100', () => 2),
        15,
      ),
    ).toBe('extreme');
  });

  it('Minus vor negativem Wert wird Plus', () => {
    expect(fieldRollExpression(field({ roll: '10-@' }), -2)).toBe('10+2');
  });
});

describe('Werte nach einer Änderung', () => {
  const before = template(
    field(),
    field({ key: 'x_leben', type: 'bar' }),
    field({ key: 'x_haken', type: 'check' }),
  );

  it('neue Verknüpfung nimmt Wert und Maximum mit, Gelöschtes fällt weg, Fremdes bleibt', () => {
    const next = draft({ key: 'hp', label: 'LP', type: 'bar', from: 'x_leben' });
    const values = { x_kraft: 3, x_leben: 7, x_lebenMax: 12, x_haken: true, andere: 'bleibt' };
    expect(migrateValues(before, next, values)).toEqual({ hp: 7, hpMax: 12, andere: 'bleibt' });
    expect(lostFields(before, next).map((f) => f.key)).toEqual(['x_kraft', 'x_haken']);
    expect(layoutOfDraft(next).sections[0]!.fields[0]).toEqual({
      key: 'hp',
      label: 'LP',
      type: 'bar',
    });
  });

  it('tauscht Verknüpfungen, ohne Werte zu vermischen', () => {
    const old = template(field({ key: 'hp' }), field({ key: 'x_mana' }));
    const swap = draft(
      { key: 'x_leben', label: 'Leben', type: 'number', from: 'hp' },
      { key: 'hp', label: 'Mana', type: 'number', from: 'x_mana' },
    );
    expect(migrateValues(old, swap, { hp: 9, x_mana: 4 })).toEqual({ x_leben: 9, hp: 4 });
    // Neues Feld auf dem frei gewordenen Schlüssel startet leer.
    const fresh = draft(
      { key: 'x_leben', label: 'Leben', type: 'number', from: 'hp' },
      { key: 'hp', label: 'Neu', type: 'number' },
    );
    expect(migrateValues(old, fresh, { hp: 9, x_mana: 4 })).toEqual({ x_leben: 9 });
  });

  it('LP-Balken und zwei LP-Zahlen lassen sich verlustfrei tauschen', () => {
    const numbers = [field({ key: 'hp' }), field({ key: 'hpMax' })];
    const bar = field({ key: 'hp', type: 'bar' });
    const values = { hp: 5, hpMax: 9 };
    for (const [from, to] of [
      [template(...numbers), draft(bar)],
      [template(bar), draft(...numbers)],
    ] as const) {
      expect(migrateValues(from, to, values)).toEqual(values);
      expect(lostFields(from, to)).toEqual([]);
    }
    // Ohne Feld fürs Maximum geht es verloren: vorher fragen.
    expect(lostFields(template(bar), draft(numbers[0]!))).toEqual([bar]);
  });

  it('Haken und Text vertragen sich nicht', () => {
    const next = draft({ key: 'x_haken', label: 'H', type: 'text' });
    expect(migrateValues(before, next, { x_haken: true })).toEqual({});
    expect(lostFields(before, next).map((f) => f.key)).toContain('x_haken');
  });
});
