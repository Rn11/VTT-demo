import { parseDice } from './dice';
import { MAX_ROW_LENGTH, MAX_TABLE_DICE, MAX_TABLE_ROWS } from './tables';
import { parseRange, rangeNumber, tableLayout } from './tableRows';

/** Eingefügter Text oder CSV (Excel, Google Sheets, PDF) als Zeilen einer Zufallstabelle. */
export interface TableImport {
  rows: string[];
  /** Würfel aus der Kopfzeile (`W100;Ergebnis`), sonst leer. */
  dice: string;
  /** Zeilen über der Obergrenze, die wegfallen. */
  dropped: number;
}

const SEPARATORS = ['\t', ';', ','] as const;
const CELL_RANGE = /^(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?[:.)]?$/;
const LEADING_RANGE = /^(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?\s+(\S.*)$/;

/** CSV nach RFC 4180: Anführungszeichen schützen Trenner und Zeilenumbrüche, `""` ist eines. */
export function parseCsv(text: string, separator: string): string[][] {
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    line.push(cell.replace(/\s+/g, ' ').trim());
    cell = '';
  };
  const endLine = () => {
    endCell();
    if (line.some(Boolean)) lines.push(line);
    line = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') cell += text[++i]!;
      else quoted = false;
    } else if (ch === '"' && !cell.trim()) quoted = true;
    else if (ch === separator) endCell();
    else if (ch === '\n') endLine();
    else cell += ch;
  }
  endLine();
  return lines;
}

const formatRow = (from: string, to: string | undefined, text: string): string => {
  const [a, b] = [rangeNumber(from), rangeNumber(to ?? from)];
  return a === b ? `${a}: ${text}` : `${a}–${b}: ${text}`;
};

/** Würfelausdruck einer Kopfzelle, sonst leer. */
function diceOf(cell: string): string {
  const text = cell.trim();
  if (text.length > MAX_TABLE_DICE || !/[dw][\d%]/i.test(text)) return '';
  try {
    parseDice(text);
    return text;
  } catch {
    return ''; // gewöhnliche Überschrift
  }
}

type Parsed = Pick<TableImport, 'rows' | 'dice'>;

/** Tabelle mit Zahlen in der ersten Spalte, wahlweise mit Kopfzeile. */
function fromColumns(lines: readonly string[][]): Parsed | null {
  const isRow = (cells: string[]) =>
    CELL_RANGE.test(cells[0]!) && cells.slice(1).some((c) => c !== '');
  const header = lines[0] && !isRow(lines[0]) ? lines[0] : null;
  const body = header ? lines.slice(1) : lines;
  if (body.length === 0 || !body.every(isRow)) return null;
  const rows = body.map((cells) => {
    const m = CELL_RANGE.exec(cells[0]!)!;
    return formatRow(m[1]!, m[2], cells.slice(1).filter(Boolean).join(' – '));
  });
  return { rows, dice: header ? diceOf(header[0]!) : '' };
}

/** „01–05 Goblins“ ohne Trenner: nur, wenn die Zahlen lückenlos zählen („3 Goblins“ bleibt Text). */
function fromNumberedText(lines: readonly string[]): Parsed | null {
  const header = lines[0] && !LEADING_RANGE.test(lines[0]) ? lines[0] : null;
  const matches = (header ? lines.slice(1) : lines).map((l) => LEADING_RANGE.exec(l));
  if (matches.length < 2) return null;
  let last: number | null = null;
  for (const m of matches) {
    if (!m) return null;
    const from = rangeNumber(m[1]!);
    if (last !== null && from !== last + 1) return null;
    last = rangeNumber(m[2] ?? m[1]!);
    if (last < from) return null;
  }
  return {
    rows: matches.map((m) => formatRow(m![1]!, m![2], m![3]!)),
    dice: header ? diceOf(header.split(/\s+/)[0]!) : '',
  };
}

/** CSV mit nur einer Spalte: ganz in Anführungszeichen stehende Zeilen auspacken. */
const unquote = (line: string): string =>
  /^"(?:[^"]|"")*"$/.test(line) ? line.slice(1, -1).replace(/""/g, '"').trim() : line;

function parse(text: string): Parsed {
  for (const separator of SEPARATORS) {
    const found = fromColumns(parseCsv(text, separator));
    if (found) return found;
  }
  const lines = text
    .split('\n')
    .map((l) => unquote(l.trim()))
    .filter(Boolean);
  if (!lines.every((l) => parseRange(l))) {
    const numbered = fromNumberedText(lines);
    if (numbered) return numbered;
  }
  // Spalten ohne Zahlen: zusammenziehen. Kommas und Strichpunkte können gewöhnlicher Text sein.
  const rows = text.includes('\t')
    ? parseCsv(text, '\t').map((cells) => cells.filter(Boolean).join(' – '))
    : lines;
  return { rows, dice: '' };
}

export function parseTableText(input: string): TableImport {
  const { rows, dice } = parse(input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
  return {
    rows: rows.slice(0, MAX_TABLE_ROWS).map((r) => r.slice(0, MAX_ROW_LENGTH)),
    // Bei Lücken passt der Würfel nicht (W66 meint zwei W6, nicht 66 Seiten): automatisch würfeln.
    dice: tableLayout(rows).issue === 'gap' ? '' : dice,
    dropped: Math.max(0, rows.length - MAX_TABLE_ROWS),
  };
}
