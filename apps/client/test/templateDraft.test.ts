import { describe, expect, it } from 'vitest';
import type { SheetTemplate } from '@vtt/shared';
import {
  editTemplate,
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
