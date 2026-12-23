import { describe, expect, it } from 'vitest';
import {
  alignImages,
  autoSides,
  indexForTotal,
  lootFromText,
  MAX_RESULT_LENGTH,
  MAX_TABLE_ROWS,
  missingTables,
  openRows,
  parseRange,
  parseTableText,
  rollOnTable,
  tableLayout,
  type RollTable,
} from '../src/index';

type Source = Pick<RollTable, 'name' | 'rows' | 'dice' | 'images'>;
const table = (name: string, rows: string[], more: Partial<Source> = {}): Source => ({
  name,
  rows,
  dice: '',
  images: rows.map(() => null),
  ...more,
});
/** Liefert die Zahlen der Reihe nach, danach immer 1. */
const seq = (...values: number[]) => {
  const left = [...values];
  return () => left.shift() ?? 1;
};

describe('Bereiche', () => {
  it('liest Bereiche, einzelne Zahlen und 00 als 100', () => {
    expect(parseRange('1–3: Goblins')).toEqual({ from: 1, to: 3, text: 'Goblins' });
    expect(parseRange('4 - 6 : 2W6 Orks')).toEqual({ from: 4, to: 6, text: '2W6 Orks' });
    expect(parseRange('7. Nichts')).toEqual({ from: 7, to: 7, text: 'Nichts' });
    expect(parseRange('96-00: Drache')).toEqual({ from: 96, to: 100, text: 'Drache' });
  });

  it('lässt gewöhnlichen Text in Ruhe', () => {
    for (const row of ['3 Goblins', '10:30 Uhr', '2.5 m Graben', '6–4: falsch', '1:'])
      expect(parseRange(row)).toBeNull();
  });

  it('meldet unvollständige, doppelte und fehlende Zahlen', () => {
    expect(tableLayout(['1: a', 'b'])).toMatchObject({ ranged: false, issue: 'partial' });
    expect(tableLayout(['1–3: a', '3: b'])).toMatchObject({ ranged: true, issue: 'overlap' });
    expect(tableLayout(['1: a', '4: b'])).toMatchObject({ ranged: true, issue: 'gap' });
    expect(tableLayout(['4: b', '1–3: a']).issue).toBeNull();
    expect(tableLayout([])).toMatchObject({ entries: [], issue: null });
  });

  it('wählt außerhalb der Bereiche den nächsten darunter, sonst den niedrigsten', () => {
    const { entries } = tableLayout(['8–9: c', '3–4: a', '6: b']);
    expect([2, 3, 5, 6, 7, 8, 12].map((n) => indexForTotal(entries, n))).toEqual([
      1, 1, 1, 2, 2, 0, 0,
    ]);
  });
});

describe('Würfeln auf Tabellen', () => {
  it('gewichtet nach Bereich und überspringt Lücken', () => {
    const t = table('T', ['1–3: a', '10: b']);
    const sides: number[] = [];
    const roll = (n: number) =>
      rollOnTable(t, [t], (s) => {
        sides.push(s);
        return n;
      });
    expect([1, 3, 4].map((n) => roll(n).text)).toEqual(['a', 'a', 'b']);
    expect(roll(4).steps).toEqual([{ label: 'T', total: 10, dice: false }]);
    expect(new Set(sides)).toEqual(new Set([4]));
  });

  it('zählt überschnittene Zahlen einmal und gibt sie dem oberen Eintrag', () => {
    const t = table('T', ['1-6: a', '4-6: b']);
    const texts = [1, 2, 3, 4, 5, 6].map((n) => rollOnTable(t, [t], seq(n)).text);
    expect(new Set(texts)).toEqual(new Set(['a']));
    expect(autoSides(tableLayout(t.rows).entries)).toBe(6);
  });

  it('würfelt mit eigenem Ausdruck', () => {
    const t = table('T', ['2–6: a', '7: b', '8–12: c'], { dice: '2W6' });
    expect(rollOnTable(t, [t], seq(3, 4))).toMatchObject({ index: 1, text: 'b' });
  });

  it('würfelt Zahlen im Text, aber kein bloßes W20', () => {
    const roll = (row: string, ...n: number[]) =>
      rollOnTable(table('T', [row]), [], seq(1, ...n)).text;
    expect(roll('2W6 Goblins', 3, 4)).toBe('7 Goblins');
    expect(roll('2d6×10 Gold, 1W4+1 Tage', 1, 2, 3)).toBe('30 Gold, 4 Tage');
    expect(roll('[W6] Wölfe', 5)).toBe('5 Wölfe');
    expect(roll('Wirf einen W20 [leise] 999W6 A2W6')).toBe('Wirf einen W20 [leise] 999W6 A2W6');
  });

  it('setzt Untertabellen ein und übernimmt deren Bild', () => {
    const loot = table('Schätze', ['Ring', 'Krone'], { images: ['r', 'k'] });
    const t = table('T', ['Truhe: [schätze]']);
    expect(rollOnTable(t, [t, loot], seq(1, 2))).toEqual({
      drawn: [],
      index: 0,
      text: 'Truhe: Krone',
      image: 'k',
      steps: [
        { label: 'T', total: 1, dice: false },
        { label: 'Schätze', total: 2, dice: false },
      ],
    });
    const own = { ...t, images: ['t'] };
    expect(rollOnTable(own, [own, loot], seq(1, 2)).image).toBe('t');
  });

  it('endet auch bei Tabellen, die sich selbst aufrufen', () => {
    const t = table('T', [`${'[T] '.repeat(60)}${'x'.repeat(250)}`]);
    const out = rollOnTable(t, [t], seq());
    expect(out.steps.length).toBeLessThanOrEqual(50);
    expect(out.text.length).toBeLessThanOrEqual(MAX_RESULT_LENGTH);
  });

  it('nimmt eine fest gewählte Zeile', () => {
    const t = table('T', ['a', '1W6 b']);
    expect(rollOnTable(t, [t], seq(6), 1)).toMatchObject({ index: 1, text: '6 b' });
  });

  it('nennt fehlende Untertabellen', () => {
    expect(missingTables(['[A] [b] [W6]', '[A]'], [{ name: 'B' }])).toEqual(['A']);
  });
});

describe('Bilder nach Textänderung', () => {
  it('folgen ihrem Text, sonst der Stelle', () => {
    expect(alignImages(['a', 'b'], ['1', '2'], ['b', 'a'])).toEqual(['2', '1']);
    expect(alignImages(['a', 'b'], ['1', '2'], ['a', 'neu'])).toEqual(['1', '2']);
    expect(alignImages(['a', 'b'], ['1', '2'], ['neu', 'b', 'c'])).toEqual(['1', '2', null]);
    expect(alignImages(['a', 'b'], ['1', '2'], ['a', 'b!', 'c'])).toEqual(['1', '2', null]);
    expect(alignImages(['a', 'b', 'c'], ['1', '2', '3'], ['neu', 'c'])).toEqual([null, '3']);
  });
});

describe('Text und CSV einfügen', () => {
  it('liest Tabellenspalten mit Kopfzeile', () => {
    expect(parseTableText('W100\tErgebnis\r\n01-95\tNichts\r\n96-00\tDrache\tgroß\r\n')).toEqual({
      rows: ['1–95: Nichts', '96–100: Drache – groß'],
      dice: 'W100',
      dropped: 0,
    });
  });

  it('liest CSV mit Anführungszeichen', () => {
    expect(parseTableText('1-2,"Goblins, ""wütend"""\n3,"Zwei\nZeilen"').rows).toEqual([
      '1–2: Goblins, "wütend"',
      '3: Zwei Zeilen',
    ]);
  });

  it('erkennt lückenlos nummerierten Text, sonst bleibt er wie er ist', () => {
    expect(parseTableText('2W6 Begegnung\n2–6 Wölfe\n7 Nichts\n8-12 3 Orks')).toMatchObject({
      rows: ['2–6: Wölfe', '7: Nichts', '8–12: 3 Orks'],
      dice: '2W6',
    });
    const plain = ['3 Goblins', '2 Orks, müde', '10 Ratten'];
    expect(parseTableText(plain.join('\n')).rows).toEqual(plain);
    expect(parseTableText('1–3: a\n4: b').rows).toEqual(['1–3: a', '4: b']);
  });

  it('lässt den Würfel bei Lücken weg und packt einspaltiges CSV aus', () => {
    expect(parseTableText('W66;Fund\n11-16;a\n21-26;b')).toMatchObject({
      rows: ['11–16: a', '21–26: b'],
      dice: '',
    });
    expect(parseTableText('"Goblins, ""wild"""\nOrks').rows).toEqual(['Goblins, "wild"', 'Orks']);
  });

  it('kürzt auf die Obergrenze und verträgt leeren Text', () => {
    const many = Array.from({ length: MAX_TABLE_ROWS + 3 }, (_, i) => `x${i}`).join('\n');
    expect(parseTableText(many)).toMatchObject({ dropped: 3 });
    expect(parseTableText(' \n')).toEqual({ rows: [], dice: '', dropped: 0 });
  });
});

describe('Ziehen ohne Zurücklegen', () => {
  const once = (name: string, rows: string[], used: boolean[], more: Partial<Source> = {}) => ({
    ...table(name, rows, more),
    once: true,
    used,
  });

  it('zieht nur offene Zeilen und nennt, was abzuhaken ist', () => {
    const t = once('T', ['a', 'b', 'c'], [true, false, false]);
    expect(openRows(t)).toEqual([1, 2]);
    expect(rollOnTable(t, [t], seq(1))).toMatchObject({ index: 1, text: 'b' });
    const last = rollOnTable(t, [t], seq(2));
    expect(last).toMatchObject({ index: 2, text: 'c', drawn: [{ index: 2 }] });
    expect(last.drawn[0]!.table).toBe(t);
  });

  it('beachtet die Haken nur mit Schalter', () => {
    const t = { ...once('T', ['a', 'b'], [true, true]), once: false };
    expect(openRows(t)).toEqual([0, 1]);
    expect(rollOnTable(t, [t], seq(1))).toMatchObject({ text: 'a', drawn: [] });
  });

  it('wiederholt den eigenen Würfel, bis er eine offene Zeile trifft', () => {
    const t = once('T', ['1–3: a', '4–6: b'], [true, false], { dice: 'd6' });
    expect(rollOnTable(t, [t], seq(2, 1, 5))).toMatchObject({ index: 1, text: 'b' });
    // Nie zu treffen: Die offene Zeile kommt trotzdem.
    const far = once('T', ['1: a', '9: b'], [true, false], { dice: 'd6' });
    expect(rollOnTable(far, [far], () => 1)).toMatchObject({ index: 1, text: 'b' });
  });

  it('zieht aus einer Untertabelle in einem Wurf nichts doppelt', () => {
    const sub = once('Schatz', ['Ring', 'Krone'], [false, false]);
    const main = table('Hort', ['[Schatz], [Schatz], [Schatz]']);
    const r = rollOnTable<Source>(main, [main, sub], () => 1);
    expect(r.text).toBe('Ring, Krone, [Schatz]');
    expect(r.drawn.map((d) => d.index)).toEqual([0, 1]);
  });
});

describe('Beute aus Text', () => {
  it('trennt Münzen, Anzahl, Name und Notiz', () => {
    expect(lootFromText('70 GM; 3× Fackel; Dolch (schartig); 5 gp\nSeil')).toEqual({
      coins: 75,
      items: [
        { name: 'Fackel', qty: 3, note: '' },
        { name: 'Dolch', qty: 1, note: 'schartig' },
        { name: 'Seil', qty: 1, note: '' },
      ],
    });
  });

  it('hält Kleingeld und Mengen ohne Malzeichen für Gegenstände, „–“ für nichts', () => {
    expect(lootFromText('12 SM; 2 Heiltränke; –')).toEqual({
      coins: 0,
      items: [
        { name: '12 SM', qty: 1, note: '' },
        { name: '2 Heiltränke', qty: 1, note: '' },
      ],
    });
  });
});
