import { describe, expect, it } from 'vitest';
import { applyFormat, insertImage, type FormatKind } from '../src/lib/formatEdit';
import { parseMarkdown } from '../src/lib/markdown';

/** Auswahl als [ ] im Text. */
const run = (marked: string, kind: FormatKind): string => {
  const start = marked.indexOf('[');
  const end = marked.indexOf(']') - 1;
  const r = applyFormat({ text: marked.replace(/[[\]]/g, ''), start, end }, kind, 'Spalte');
  return `${r.text.slice(0, r.start)}[${r.text.slice(r.start, r.end)}]${r.text.slice(r.end)}`;
};

describe('Bild einfügen', () => {
  it.each([
    ['', 0, 'B\n'],
    ['Text', 4, 'Text\nB\n'],
    ['Eins\nZwei', 4, 'Eins\nB\nZwei'],
    ['Eins\nZwei', 5, 'Eins\nB\nZwei'],
  ])('%j ab %i steht in eigener Zeile', (text, at, out) => {
    const edit = insertImage({ text, start: at, end: at }, 'B');
    expect(edit.text).toBe(out);
    expect(edit.text.slice(0, edit.end).endsWith('B\n')).toBe(true);
  });
});

describe('Formatierungsknöpfe', () => {
  it('fasst die Auswahl ein, Leerraum bleibt außen', () => {
    expect(run('Der [alte ]Turm', 'bold')).toBe('Der **[alte]** Turm');
    expect(run('[]', 'italic')).toBe('*[]*');
  });

  it('nimmt die Auszeichnung beim zweiten Klick zurück', () => {
    expect(run('a **[b]** c', 'bold')).toBe('a [b] c');
    expect(run('**[b]**', 'italic')).toBe('***[b]***');
    expect(run('***[b]***', 'italic')).toBe('**[b]**');
  });

  it('fasst mehrere Zeilen einzeln ein', () => {
    expect(run('[- a\n\n- b]', 'bold')).toBe('[- **a**\n\n- **b**]');
  });

  it('erfasst nur die gemeinten Zeilen', () => {
    expect(run('[a\n]b', 'list')).toBe('[- a]\nb');
    expect(run('[]\nabc', 'heading')).toBe('## []\nabc');
  });

  it('setzt und entfernt Zeilenzeichen', () => {
    expect(run('a\nb[b\nc]c\nd', 'list')).toBe('a\n[- bb\n- cc]\nd');
    expect(run('[> a\n> b]', 'readAloud')).toBe('[a\nb]');
    expect(run('Tu[]rm', 'heading')).toBe('## Turm[]');
  });

  it('fügt eine gültige Tabelle ein', () => {
    const out = run('Text[]', 'table');
    expect(out).toContain('Text\n\n| [Spalte] | Spalte |');
    expect(parseMarkdown(out.replace(/[[\]]/g, '')).map((b) => b.type)).toEqual([
      'paragraph',
      'table',
    ]);
  });
});
