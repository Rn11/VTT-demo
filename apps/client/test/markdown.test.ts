import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown, plainText, type Block } from '../src/lib/markdown';

const text = (s: string) => ({ type: 'text' as const, text: s });
const strong = (...children: ReturnType<typeof parseInline>) => ({
  type: 'strong' as const,
  children,
});
const em = (...children: ReturnType<typeof parseInline>) => ({ type: 'em' as const, children });

describe('Formatierung in der Zeile', () => {
  it('erkennt fett, kursiv und beides', () => {
    expect(parseInline('a **b** *c* _d_')).toEqual([
      text('a '),
      strong(text('b')),
      text(' '),
      em(text('c')),
      text(' '),
      em(text('d')),
    ]);
    expect(parseInline('***x***')).toEqual([strong(em(text('x')))]);
    expect(parseInline('**a *b***')).toEqual([strong(text('a '), em(text('b')))]);
    expect(parseInline('*a **b** c*')).toEqual([em(text('a '), strong(text('b')), text(' c'))]);
  });

  it.each(['2 * 3 * 4', '2*3*4', 'datei_mit_strich', '5 * offen', '**offen', '****', '* *'])(
    'lässt „%s“ unverändert',
    (s) => expect(parseInline(s)).toEqual([text(s)]),
  );

  it('erkennt Verweise und Würfel, auch mit Sternen im Namen', () => {
    expect(parseInline('**Zu [[Turm*|dem Turm]]**: [[2W6]]')).toEqual([
      strong(text('Zu '), {
        type: 'ref',
        ref: { kind: 'link', name: 'Turm*', label: 'dem Turm', length: 18 },
      } as never),
      text(': '),
      { type: 'ref', ref: { kind: 'roll', expression: '2W6', label: null, length: 7 } },
    ]);
    expect(parseInline('\\[[Turm]]')).toEqual([text('[[Turm]]')]);
  });

  it('zeigt Bilder aus der Bibliothek, fremde Adressen bleiben Text', () => {
    const image = { id: 'ab_cd_ef', alt: 'Burg', length: 22 };
    expect(parseInline('**Da ![Burg](bild:ab_cd_ef)** _so_')).toEqual([
      strong(text('Da '), { type: 'image', image }),
      text(' '),
      em(text('so')),
    ]);
    for (const s of ['![x](https://example.org/a.png)', '\\![Burg](bild:ab)'])
      expect(parseInline(s)).toEqual([text(s.replace('\\', ''))]);
    expect(plainText('Da: ![Burg](bild:ab)')).toBe('Da: Burg');
  });

  it('achtet auf Umgehungszeichen', () => {
    expect(parseInline('\\*kein\\* C:\\Tisch')).toEqual([text('*kein* C:\\Tisch')]);
    expect(parseInline('*a\\* b*')).toEqual([em(text('a* b'))]);
  });
});

describe('Blöcke', () => {
  it('behält Zeilenumbrüche alter Texte', () => {
    expect(parseMarkdown('Zeile 1\n  Zeile 2\r\n\r\nAbsatz')).toEqual([
      { type: 'paragraph', children: [text('Zeile 1\n  Zeile 2')] },
      { type: 'paragraph', children: [text('Absatz')] },
    ]);
  });

  it('erkennt Überschriften nur mit Leerzeichen', () => {
    expect(parseMarkdown('## Der Turm\n#hashtag')).toEqual([
      { type: 'heading', level: 2, children: [text('Der Turm')] },
      { type: 'paragraph', children: [text('#hashtag')] },
    ]);
  });

  it('liest Listen mit Unterpunkten und Startzahl', () => {
    const [list, numbers] = parseMarkdown('- a\n  - b\n\n- c\n  weiter\n3. d') as Extract<
      Block,
      { type: 'list' }
    >[];
    expect(list!.items).toHaveLength(2);
    expect(list!.items[0]!.sub[0]!.items[0]!.children).toEqual([text('b')]);
    expect(list!.items[1]!.children).toEqual([text('c\nweiter')]);
    expect(numbers).toMatchObject({ ordered: true, start: 3 });
  });

  it('liest Tabellen', () => {
    expect(parseMarkdown('| Name | TP |\n|---|:-:|\n| **Ork** | 15 | zu viel |\nEnde')).toEqual([
      {
        type: 'table',
        head: [[text('Name')], [text('TP')]],
        rows: [[[strong(text('Ork'))], [text('15')]]],
      },
      { type: 'paragraph', children: [text('Ende')] },
    ]);
    expect(parseMarkdown('|a|b|\n|-|-|\n- c | d').map((b) => b.type)).toEqual(['table', 'list']);
    expect(parseMarkdown('a | b')[0]!.type).toBe('paragraph');
  });

  it('trennt Tabellenzellen nicht am Strich eines Verweises', () => {
    const [table] = parseMarkdown('| Wer | Wurf |\n|---|---|\n| [[Ork|er]] | [[1W6|Gift]] |');
    expect(table).toMatchObject({ rows: [[[{ type: 'ref' }], [{ type: 'ref' }]]] });
  });

  it('macht aus > einen Vorlesekasten mit eigenen Blöcken', () => {
    expect(parseMarkdown('> # Halle\n> Es ist *kalt*.\nNur SL')).toEqual([
      {
        type: 'readAloud',
        children: [
          { type: 'heading', level: 1, children: [text('Halle')] },
          { type: 'paragraph', children: [text('Es ist '), em(text('kalt')), text('.')] },
        ],
      },
      { type: 'paragraph', children: [text('Nur SL')] },
    ]);
  });

  it('lässt HTML und Links als Text stehen', () => {
    const s = '<img src=x onerror=alert(1)> [klick](javascript:alert(1))';
    expect(parseMarkdown(s)).toEqual([{ type: 'paragraph', children: [text(s)] }]);
  });

  it.each([
    ['Kästen', '>'.repeat(20_000)],
    ['Sterne', '**a *b '.repeat(3000)],
    ['Unterstriche', '_a '.repeat(6600)],
    ['offene Zeichen', `${'*a '.repeat(6000)}**`],
    ['Verweise', `${'[['.repeat(5000)}${'[[a|'.repeat(2000)}`],
    ['Listen', Array.from({ length: 190 }, (_, i) => `${' '.repeat(i)}- x`).join('\n')],
    ['Tabelle', `${'a|'.repeat(6000)}\n${'-|'.repeat(4000)}`],
    ['Leerzeilen', `- a${'\n'.repeat(19_990)}b`],
  ])('bleibt bei böswilligen Texten schnell: %s', (_name, s) => {
    const start = performance.now();
    parseMarkdown(s);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

it('plainText entfernt die Zeichen', () => {
  expect(
    plainText('# Turm\n> **Kalt**\n- a\n  - b\n\n---\n|x|y|\n|-|-|\n|1|2|\n\n[[A|b]] [[2d6]]'),
  ).toBe('Turm\nKalt\na\nb\nx · y\n1 · 2\nb 2W6');
});
