import { describe, expect, it } from 'vitest';
import type { SheetTemplate } from '@vtt/shared';
import {
  editTemplate,
  fieldProblems,
  targetsOf,
  linksFor,
  moved,
  newField,
  newSection,
  templateProblem,
  toDraft,
  withLink,
  withType,
  type EditField,
} from '../src/lib/templateDraft';
import { readRefs, showRefs } from '../src/lib/templateRefs';

const saved: SheetTemplate = {
  id: 't1',
  name: 'Eigenes',
  sections: [
    {
      title: 'Werte',
      fields: [
        { key: 'x_kraft', label: 'Kraft', type: 'number', roll: 'd20+@', mod: true },
        { key: 'hp', label: 'LP', type: 'bar' },
      ],
    },
  ],
};
const withFields = (...fields: EditField[]) => ({
  name: 'N',
  sections: [newSection('Werte', fields)],
});

describe('Entwurf einer Bogen-Vorlage', () => {
  it('unverändert gespeichert bleibt der Aufbau gleich', () => {
    const { id: _id, ...layout } = saved;
    expect(toDraft(editTemplate(saved))).toEqual(layout);
    expect(templateProblem(editTemplate(saved))).toBeNull();
  });

  it('Kopie bekommt eigene Schlüssel, Verknüpfungen bleiben', () => {
    const [kraft, hp] = toDraft(editTemplate(saved, true)).sections[0]!.fields;
    expect(kraft!.key).not.toBe('x_kraft');
    expect(kraft).not.toHaveProperty('from');
    expect(hp!.key).toBe('hp');
  });

  it('neue Verknüpfung merkt sich die Herkunft, Lösen stellt sie wieder her', () => {
    const [kraft] = editTemplate(saved).sections[0]!.fields;
    const linked = withLink(kraft!, 'ac');
    expect(toDraft(withFields(linked)).sections[0]!.fields[0]).toMatchObject({
      key: 'ac',
      from: 'x_kraft',
    });
    expect(withLink(linked, null).key).toBe('x_kraft');
  });

  it('andere Feldart löst eine unpassende Verknüpfung und verwirft den Wurf', () => {
    const ac = { ...newField('RK', 'number', 'ac'), roll: 'd20' };
    const text = withType(ac, 'text');
    expect(text.key).toMatch(/^x_/);
    expect(toDraft(withFields(text)).sections[0]!.fields[0]).not.toHaveProperty('roll');
    expect(linksFor('bar')).toEqual(['hp']);
    expect(linksFor('check')).toEqual([]);
  });

  it('nennt den ersten Fehler', () => {
    expect(templateProblem({ name: ' ', sections: [] })).toBe('templateNoName');
    expect(templateProblem(withFields())).toBe('templateNoFields');
    expect(templateProblem(withFields(newField()))).toBe('templateNoLabel');
    const hp = newField('LP', 'bar', 'hp');
    expect(templateProblem(withFields(hp, newField('Max', 'number', 'hpMax')))).toBe(
      'templateLinkTwice',
    );
    const roll = (r: string, scoring: EditField['scoring'] = 'plain') =>
      templateProblem(withFields({ ...newField('A'), roll: r, scoring }));
    expect(roll('abc')).toBe('templateRollInvalid');
    expect(roll('d20', 'mod')).toBe('templateRollNeedsValue');
    expect(roll('@W6')).toBeNull();
  });

  it('verschiebt Einträge, am Rand unverändert', () => {
    expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});

describe('Formeln mit Bezeichnungen', () => {
  const computed: SheetTemplate = {
    id: 't2',
    name: 'Rechnen',
    sections: [
      {
        title: 'Werte',
        fields: [
          { key: 'x_kraft', label: 'Kraft', type: 'number' },
          { key: 'hp', label: 'LP', type: 'bar', formula: '@{x_kraft}*2' },
          { key: 'ac', label: 'RK', type: 'number', formula: '@{hpMax}+1', roll: 'd20+@{hp}' },
        ],
      },
    ],
  };
  const draftOf = (kraft: Partial<EditField>, ac: Partial<EditField> = {}) => {
    const edit = editTemplate(computed);
    const [k, hp, a] = edit.sections[0]!.fields;
    return {
      ...edit,
      sections: [{ ...edit.sections[0]!, fields: [{ ...k!, ...kraft }, hp!, { ...a!, ...ac }] }],
    };
  };

  it('zeigt Bezeichnungen und speichert wieder Schlüssel', () => {
    const edit = editTemplate(computed);
    const ac = edit.sections[0]!.fields[2]!;
    expect(showRefs(ac.formula, targetsOf(edit))).toBe('@{LP Maximum}+1');
    expect(showRefs(ac.roll, targetsOf(edit))).toBe('d20+@{LP}');
    const { id: _id, ...layout } = computed;
    expect(toDraft(edit)).toEqual(layout);
  });

  it('Umbenennen und Kopieren lassen Formeln heil', () => {
    const renamed = draftOf({ label: 'Stärke' });
    expect(showRefs(renamed.sections[0]!.fields[1]!.formula, targetsOf(renamed))).toBe(
      '@{Stärke}*2',
    );
    const [kraft, hp] = toDraft(editTemplate(computed, true)).sections[0]!.fields;
    expect(hp!.formula).toBe(`@{${kraft!.key}}*2`);
    expect(templateProblem(editTemplate(computed, true))).toBeNull();
  });

  it('getippte Bezeichnungen gelten auch klein geschrieben', () => {
    const edit = draftOf({}, { formula: readRefs('@{kraft} + 1', targetsOf(draftOf({}))) });
    expect(toDraft(edit).sections[0]!.fields[2]!.formula).toBe('@{x_kraft} + 1');
  });

  it.each([
    [{ type: 'text' as const }, {}, 'formulaUnknown', 'formula'],
    [{ formula: '@{RK}' }, {}, 'formulaCycle', 'formula'],
    [{ formula: '1 +' }, {}, 'formulaInvalid', 'formula'],
    [{ roll: 'd20+@{Nichts}' }, {}, 'formulaUnknown', 'roll'],
    [{ type: 'select' as const, options: '\n' }, {}, 'templateNoOptions', 'options'],
    [{ type: 'select' as const, options: 'A = 1\nA = 2' }, {}, 'templateOptionTwice', 'options'],
  ])('meldet %j', (kraft, ac, text, at) => {
    const edit = draftOf(kraft, ac);
    expect(templateProblem(edit)).toBe(text);
    expect([...fieldProblems(toDraft(edit)).values()]).toContainEqual({ at, text });
  });
});
